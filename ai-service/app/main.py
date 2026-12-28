"""Internal FAQ runtime. Never connects to the business database or accepts customer JWTs."""

import asyncio
import base64
import binascii
import re
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from time import monotonic

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from app.api.boundary import FoundationBoundary, error_response
from app.diagnostics import Operation, Phase, context, step
from app.indexing import IndexingError
from app.ingestion.docx_parser import DocxParseError, parse_docx
from app.orchestration.continuations import ContinuationNotFoundError
from app.orchestration.faq import Faq
from app.orchestration.verification.artifacts import load_verification_gate
from app.providers.contracts import DependencyError, TurnBudget
from app.providers.gemini import Gemini
from app.retrieval.dynamic_store import DynamicDocumentMeta, DynamicKnowledgeStore
from app.retrieval.hybrid import create_hybrid_index
from app.retrieval.index import KnowledgeIndex
from app.schemas.faq import Probe
from app.schemas.knowledge import (
    DocxPreviewRequest,
    SyncKnowledgeDocumentsRequest,
    UpsertKnowledgeDocumentRequest,
)
from app.schemas.turn import ResumeTurn, TurnPayload
from app.settings import Settings

_DOC_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")


def _decode_docx_base64(encoded: str) -> bytes:
    try:
        return base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise DocxParseError("INVALID_BASE64", "Dữ liệu tệp mã hóa base64 không hợp lệ.") from exc


def create_app(
    settings: Settings | None = None,
    *,
    faq=None,
    dynamic_store: DynamicKnowledgeStore | None = None,
) -> FastAPI:
    settings = settings if settings is not None else Settings()
    store = (
        dynamic_store
        if dynamic_store is not None
        else DynamicKnowledgeStore(mode=settings.corpus_mode)
    )
    state = {
        "faq": faq,
        "provider": None,
        "dependency_failed": False,
        "dependency_failed_at": None,
        "retrieval": None,
        "dynamic_store": store,
    }

    def dependency_latched() -> bool:
        if not state["dependency_failed"]:
            return False
        cooldown = settings.dependency_latch_cooldown_s
        failed_at = state["dependency_failed_at"]
        if cooldown > 0 and failed_at is not None and monotonic() - failed_at >= cooldown:
            state["dependency_failed"] = False
            state["dependency_failed_at"] = None
            return False
        return True

    async def initialize():
        if (
            state["faq"] is None
            and settings.gemini_key
            and (settings.index_path or settings.retrieval_mode == "hybrid")
            and settings.service_token
        ):
            try:
                today = datetime.now(timezone(timedelta(hours=7))).date()
                if settings.retrieval_mode == "hybrid":
                    index = await create_hybrid_index(settings)
                    state["retrieval"] = index
                    await index.ready_async(today)
                else:
                    index = KnowledgeIndex(
                        settings.index_path,
                        settings.corpus_mode,
                        today,
                        source_pack=settings.demo_source_pack,
                    )
                gate = await asyncio.to_thread(load_verification_gate, settings, index, today)
                gemini_kwargs = (
                    {"thinking_level": settings.gemini_thinking_level}
                    if settings.gemini_thinking_level is not None
                    else {}
                )
                if settings.gemini_transient_retries:
                    gemini_kwargs["transient_retries"] = settings.gemini_transient_retries
                    gemini_kwargs["retry_backoff_ms"] = settings.gemini_retry_backoff_ms
                if settings.gemini_local_token_estimate:
                    gemini_kwargs["local_token_estimate"] = True
                provider = Gemini(
                    settings.gemini_key.get_secret_value(),
                    settings.gemini_model,
                    **gemini_kwargs,
                )
                state["provider"] = provider
                budget = TurnBudget(remaining_ms=settings.startup_probe_timeout_ms, output_limit=100)
                with (
                    context(operation=Operation.PROBE, budget=budget, new=True),
                    step(Phase.APPLICATION),
                ):
                    probe = await provider.generate("Return ok=true.", {}, Probe, budget)
                    if not probe.ok:
                        raise DependencyError()
                state["faq"] = Faq(
                    provider,
                    index,
                    settings.corpus_mode,
                    verification_gate=gate,
                    grounding_config=settings.grounding,
                    faq_cache_ttl_s=settings.faq_cache_ttl_s,
                    dynamic_store=store,
                )
            except (DependencyError, IndexingError, OSError, ValueError):
                state["faq"] = None

    @asynccontextmanager
    async def lifespan(app):
        try:
            await initialize()
            yield
        finally:
            try:
                if state["provider"]:
                    await state["provider"].close()
            finally:
                if state["retrieval"]:
                    await state["retrieval"].close()

    application = FastAPI(
        title="Hotel Assistant Foundation",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        redirect_slashes=False,
        lifespan=lifespan,
    )
    application.add_middleware(FoundationBoundary, settings=settings)

    @application.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exception: RequestValidationError):
        invalid_json = any(item["type"] == "json_invalid" for item in exception.errors())
        return error_response(
            request.state.request_id,
            400 if invalid_json else 422,
            "INVALID_JSON" if invalid_json else "VALIDATION_ERROR",
        )

    @application.exception_handler(HTTPException)
    async def http_error(request: Request, exception: HTTPException):
        code = {
            400: "INVALID_JSON",
            404: "NOT_FOUND",
            405: "METHOD_NOT_ALLOWED",
        }.get(exception.status_code, "HTTP_ERROR")
        return error_response(request.state.request_id, exception.status_code, code)

    @application.get("/health")
    async def health():
        return {"status": "alive"}

    @application.get("/ready")
    async def ready():
        retrieval = state["faq"] is not None
        if retrieval:
            try:
                today = datetime.now(timezone(timedelta(hours=7))).date()
                if state["faq"].verification_gate is None:
                    raise DependencyError()
                if hasattr(state["faq"].index, "ready_async"):
                    await state["faq"].index.ready_async(today)
                else:
                    await asyncio.to_thread(state["faq"].index.validate, today)
                await asyncio.to_thread(state["faq"].verification_gate.catalog.check_current)
            except DependencyError:
                retrieval = False
        llm = state["faq"] is not None and not dependency_latched()
        ready = llm and retrieval and settings.service_token is not None
        return JSONResponse(
            {
                "status": "ready" if ready else "not_ready",
                "profile": "faq",
                "corpusMode": settings.corpus_mode,
                "checks": {
                    "configuration": settings.service_token is not None,
                    "llm": llm,
                    "retrieval": retrieval,
                },
            },
            status_code=200 if ready else 503,
        )

    @application.post("/internal/assistant/turn")
    async def turn(payload: TurnPayload, request: Request):
        if payload.requestId != request.state.request_id:
            return error_response(request.state.request_id, 422, "VALIDATION_ERROR")
        if isinstance(payload, ResumeTurn):
            if state["faq"] is None:
                return error_response(request.state.request_id, 409, "CONTINUATION_NOT_FOUND")
            try:
                return await state["faq"].resume(payload)
            except ContinuationNotFoundError:
                return error_response(request.state.request_id, 409, "CONTINUATION_NOT_FOUND")
            except TimeoutError:
                return error_response(
                    request.state.request_id, 504, "DEADLINE_EXCEEDED", retryable=True
                )
            except DependencyError as error:
                if error.code == "DEPENDENCY_UNAVAILABLE":
                    state["dependency_failed"] = True
                    state["dependency_failed_at"] = monotonic()
                status = {"DEADLINE_EXCEEDED": 504, "AI_PROTOCOL_ERROR": 502}.get(error.code, 503)
                retryable = error.code not in {"AI_PROTOCOL_ERROR", "BUDGET_EXCEEDED"}
                return error_response(
                    request.state.request_id, status, error.code, retryable=retryable
                )
        if state["faq"] is not None and not dependency_latched():
            try:
                return await state["faq"].run(payload)
            except TimeoutError:
                return error_response(
                    request.state.request_id, 504, "DEADLINE_EXCEEDED", retryable=True
                )
            except DependencyError as error:
                if error.code == "DEPENDENCY_UNAVAILABLE":
                    state["dependency_failed"] = True
                    state["dependency_failed_at"] = monotonic()
                status = {"DEADLINE_EXCEEDED": 504, "AI_PROTOCOL_ERROR": 502}.get(error.code, 503)
                retryable = error.code not in {"AI_PROTOCOL_ERROR", "BUDGET_EXCEEDED"}
                return error_response(
                    request.state.request_id, status, error.code, retryable=retryable
                )
        return error_response(
            request.state.request_id, 503, "DEPENDENCY_UNAVAILABLE", retryable=True
        )

    def _clear_faq_cache():
        active_faq = state["faq"]
        if active_faq is not None and hasattr(active_faq, "faq_cache"):
            active_faq.faq_cache.clear()

    def _docx_error(request_id: str, error: DocxParseError):
        return JSONResponse(
            {
                "requestId": request_id,
                "error": {
                    "code": error.code,
                    "message": error.message,
                    "retryable": False,
                },
            },
            status_code=422,
            headers={"X-Request-ID": request_id},
        )

    @application.get("/internal/knowledge/status")
    async def knowledge_status():
        return await asyncio.to_thread(state["dynamic_store"].status)

    @application.post("/internal/knowledge/preview")
    async def knowledge_preview(payload: DocxPreviewRequest, request: Request):
        try:
            raw = _decode_docx_base64(payload.contentBase64)
            parsed = await asyncio.to_thread(
                parse_docx,
                raw,
                document_id=payload.documentId,
                title=payload.title,
                version=payload.version,
            )
        except DocxParseError as exc:
            return _docx_error(request.state.request_id, exc)
        return {
            "sha256": parsed.sha256,
            "chunkCount": len(parsed.chunks),
            "totalChars": parsed.total_chars,
            "chunks": [
                {
                    "sectionId": c.section_id,
                    "heading": c.heading,
                    "excerpt": c.excerpt,
                    "charCount": c.char_count,
                    "chunkId": c.chunk_id,
                }
                for c in parsed.chunks
            ],
        }

    @application.post("/internal/knowledge/documents")
    async def knowledge_upsert(payload: UpsertKnowledgeDocumentRequest, request: Request):
        try:
            raw = _decode_docx_base64(payload.contentBase64)
            meta = DynamicDocumentMeta(
                document_id=payload.documentId,
                title=payload.title,
                category=payload.category,
                version=payload.version,
                source_ref=payload.sourceRef,
                effective_from=payload.effectiveFrom,
                effective_to=payload.effectiveTo,
                audience=payload.audience,
                approved_by=payload.approvedBy,
                file_name=payload.fileName,
            )
            result = await asyncio.to_thread(state["dynamic_store"].upsert_docx, meta, raw)
            _clear_faq_cache()
            return result
        except DocxParseError as exc:
            return _docx_error(request.state.request_id, exc)

    @application.delete("/internal/knowledge/documents/{document_id}")
    async def knowledge_delete(document_id: str, request: Request):
        if not _DOC_ID_RE.fullmatch(document_id):
            return error_response(request.state.request_id, 422, "VALIDATION_ERROR")
        result = await asyncio.to_thread(state["dynamic_store"].delete_document, document_id)
        _clear_faq_cache()
        return result

    @application.post("/internal/knowledge/sync")
    async def knowledge_sync(payload: SyncKnowledgeDocumentsRequest, request: Request):
        try:
            entries = []
            for item in payload.documents:
                raw = _decode_docx_base64(item.contentBase64)
                meta = DynamicDocumentMeta(
                    document_id=item.documentId,
                    title=item.title,
                    category=item.category,
                    version=item.version,
                    source_ref=item.sourceRef,
                    effective_from=item.effectiveFrom,
                    effective_to=item.effectiveTo,
                    audience=item.audience,
                    approved_by=item.approvedBy,
                    file_name=item.fileName,
                )
                entries.append((meta, raw))
            result = await asyncio.to_thread(state["dynamic_store"].replace_all, entries)
            _clear_faq_cache()
            return result
        except DocxParseError as exc:
            return _docx_error(request.state.request_id, exc)

    return application
