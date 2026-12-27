"""Turn orchestration: D1 verified FAQ + D2/D3 business/booking tools + D4 combined policy."""

import asyncio
import copy
import re
from collections import OrderedDict
from time import monotonic
from types import SimpleNamespace

from app.diagnostics import Category, Operation, Phase, bind_budget, context, deadline, step
from app.orchestration.continuations import ContinuationStore
from app.orchestration.tools import (
    compose_combined_booking_policy,
    compose_combined_room_policy,
    plan_business_turn,
    render_resume,
)
from app.orchestration.verification.settings import GroundingConfig
from app.prompts.faq import CLASSIFY, DYNAMIC_DOCX_ANSWER
from app.prompts.tools import PLAN_TURN
from app.providers.contracts import DependencyError, TurnBudget
from app.schemas.faq import GroundedAnswer, Intent
from app.schemas.turn import BookingList, ResumeTurn
from app.tools.schemas import TurnPlan

_BUSINESS_TOOLS = frozenset({"search_rooms", "list_services", "list_my_bookings", "get_my_booking"})
_VI_WEEKDAYS = (
    "Thứ Hai (Monday)",
    "Thứ Ba (Tuesday)",
    "Thứ Tư (Wednesday)",
    "Thứ Năm (Thursday)",
    "Thứ Sáu (Friday)",
    "Thứ Bảy (Saturday)",
    "Chủ Nhật (Sunday)",
)
_PHONE_RE = re.compile(
    r"(?<!\w)(?!\d{4}-\d{2}-\d{2}(?!\w))(?!\d{2}-\d{2}-\d{4}(?!\w))\+?\d[\d ()-]{8,}\d(?!\w)"
)


def public_text(text: str) -> str:
    text = re.sub(r"(?i)bearer\s+\S+|[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}", "[credential]", text)
    text = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", "[contact]", text)
    return _PHONE_RE.sub("[contact]", text)


_FORMULA_TOKEN_RE = re.compile(
    r"(?i)\b(?:a_room|a_other|a_bill|d_held|d_new|pol-\d{2}(?:-u\d{2})?)\b"
)


def _merge_retrieval_query(rewritten: str, original_redacted: str) -> str:
    """Preserve policy/formula identifiers from the redacted message if classifier dropped them."""
    if not rewritten.strip() or len(rewritten) > 1900:
        return rewritten
    rewritten_lower = rewritten.casefold()
    missing = [
        tok
        for tok in dict.fromkeys(_FORMULA_TOKEN_RE.findall(original_redacted))
        if tok.casefold() not in rewritten_lower
    ]
    if not missing:
        return rewritten
    return f"{rewritten} {' '.join(missing)}"


_CONTEXTUAL_CACHE_SKIP_RE = re.compile(
    r"(?i)(?:\b(?:booking|bk-[a-z0-9-]+)\b|đơn\s+đặt|đơn\s+của\s+tôi|đơn\s+này|đơn\s+đó|"
    r"của\s+tôi|của\s+mình|phòng\s+đó|phòng\s+này|vừa\s+rồi|ở\s+trên|phía\s+trên|"
    r"tìm\s+phòng|phòng\s+trống|còn\s+phòng|dịch\s+vụ\s+nào|giá\s+phòng\s+hiện\s+tại)"
)


def _normalize_cache_query(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", text.strip()).casefold()
    return cleaned.rstrip(" ?!.,;:")


class FaqResponseCache:
    """Bounded LRU/TTL cache for verified, public, zero-PII FAQ answers only."""

    def __init__(self, ttl_s: float = 0.0, max_entries: int = 256, *, clock=monotonic):
        self.ttl_s = max(0.0, float(ttl_s))
        self.max_entries = max(1, int(max_entries))
        self._clock = clock
        self._entries: OrderedDict[tuple[str, ...], tuple[float, dict]] = OrderedDict()

    @property
    def enabled(self) -> bool:
        return self.ttl_s > 0.0

    def get(self, key: tuple[str, ...]) -> dict | None:
        if not self.enabled:
            return None
        entry = self._entries.get(key)
        if entry is None:
            return None
        expires_at, template = entry
        if self._clock() >= expires_at:
            self._entries.pop(key, None)
            return None
        self._entries.move_to_end(key)
        return copy.deepcopy(template)

    def put(self, key: tuple[str, ...], response: dict) -> None:
        if not self.enabled:
            return
        now = self._clock()
        self._entries[key] = (now + self.ttl_s, copy.deepcopy(response))
        self._entries.move_to_end(key)
        while len(self._entries) > self.max_entries:
            self._entries.popitem(last=False)

    def clear(self) -> None:
        self._entries.clear()


class Faq:
    def __init__(
        self,
        provider,
        index,
        mode,
        *,
        verification_gate=None,
        grounding_config=None,
        continuations: ContinuationStore | None = None,
        faq_cache_ttl_s: float = 0.0,
        faq_cache: FaqResponseCache | None = None,
        dynamic_store=None,
    ):
        self.provider, self.index, self.mode = provider, index, mode
        self.verification_gate = verification_gate
        self.grounding_config = grounding_config or GroundingConfig()
        self.continuations = continuations or ContinuationStore()
        self.dynamic_store = dynamic_store
        self.faq_cache = (
            faq_cache if faq_cache is not None else FaqResponseCache(ttl_s=faq_cache_ttl_s)
        )

    def _faq_cache_key(self, payload) -> tuple[str, ...] | None:
        if not self.faq_cache.enabled:
            return None
        if "search_knowledge" not in payload.allowedTools or payload.budget.remainingToolCalls < 1:
            return None
        redacted = public_text(payload.message)
        norm = _normalize_cache_query(redacted)
        if not norm or len(norm) > 240 or _CONTEXTUAL_CACHE_SKIP_RE.search(norm):
            return None
        snapshot_id = str(getattr(self.index, "snapshot_id", "") or "")
        catalog_hash = str(
            getattr(getattr(self.verification_gate, "catalog", None), "expected_hash", "")
            or getattr(self.grounding_config, "catalog_sha256", "")
            or ""
        )
        dynamic_rev = str(getattr(self.dynamic_store, "revision", "0") or "0")
        return (
            norm,
            str(self.mode),
            snapshot_id,
            catalog_hash,
            dynamic_rev,
            payload.context.today.isoformat(),
        )

    async def _answer_from_dynamic_store(self, payload, query: str, budget: TurnBudget, today):
        """Tier 2 grounded RAG for admin-published DOCX documents outside the closed core catalog."""
        if self.dynamic_store is None:
            return None
        if budget.calls >= 2:
            return None
        has_docs = await asyncio.to_thread(self.dynamic_store.has_guest_documents, today)
        if not has_docs:
            return None

        redacted_msg = public_text(payload.message)
        clean_query = public_text(query).strip()
        search_text = (
            f"{clean_query} {redacted_msg}".strip()
            if clean_query and clean_query.casefold() != redacted_msg.casefold()
            else redacted_msg
        )
        dynamic_evidence = await asyncio.to_thread(
            self.dynamic_store.search,
            search_text[:2000],
            today,
            top_k=min(3, self.grounding_config.max_evidence),
        )
        if not dynamic_evidence:
            return None

        registry = {e.citationId: e for e in dynamic_evidence}
        with context(operation=Operation.ANSWER):
            previous = budget.per_call_input_limit
            budget.per_call_input_limit = min(
                self.grounding_config.context_input_tokens,
                budget.input_limit - budget.input_used,
            )
            try:
                draft = await self.provider.generate(
                    DYNAMIC_DOCX_ANSWER,
                    {
                        "message": redacted_msg,
                        "query": clean_query or redacted_msg,
                        "evidence": [e.model_dump(mode="json") for e in dynamic_evidence],
                    },
                    GroundedAnswer,
                    budget,
                )
            finally:
                budget.per_call_input_limit = previous

        if not draft.supported:
            return None

        if (
            not draft.citationIds
            or len(draft.citationIds) > 3
            or len(set(draft.citationIds)) != len(draft.citationIds)
            or any(cid not in registry for cid in draft.citationIds)
        ):
            raise DependencyError("AI_PROTOCOL_ERROR", diagnostic_category=Category.RESPONSE_SCHEMA)

        answer_text = draft.answer.strip()
        if (
            not answer_text
            or len(answer_text) > 4000
            or len(answer_text.encode("utf-16-le")) // 2 > 4000
        ):
            return None

        citations = [
            {
                "citationId": registry[cid].citationId,
                "documentId": registry[cid].documentId,
                "version": registry[cid].version,
                "chunkId": registry[cid].chunkId,
                "sectionId": registry[cid].sectionId,
                "title": registry[cid].title,
                "sourceRef": registry[cid].sourceRef,
            }
            for cid in draft.citationIds
        ]
        return {
            "requestId": payload.requestId,
            "conversationId": str(payload.conversationId),
            "turnId": str(payload.turnId),
            "kind": "final",
            "continuationId": None,
            "toolCalls": [],
            "final": {
                "status": "answered",
                "answer": answer_text,
                "missingFields": [],
                "citations": citations,
                "cards": [],
                "actions": [],
                "corpusMode": self.mode,
            },
            "evidence": [e.model_dump(mode="json") for e in dynamic_evidence],
            "usage": {
                "toolCallsUsed": 1,
                "brokerBatchesUsed": 0,
                "inputTokensUsed": budget.input_used,
                "outputTokensUsed": budget.output_used,
            },
        }

    @staticmethod
    def _is_cacheable_public_faq(result: dict) -> bool:
        if result.get("kind") != "final" or result.get("toolCalls"):
            return False
        final = result.get("final") or {}
        return (
            final.get("status") == "answered"
            and bool(final.get("citations"))
            and not final.get("cards")
            and not final.get("actions")
        )

    async def run(self, payload):
        with context(operation=Operation.TURN, new=True), step(Phase.APPLICATION):
            return await self._run(payload)

    async def resume(self, payload: ResumeTurn):
        with context(operation=Operation.TURN, new=True), step(Phase.APPLICATION):
            budget = TurnBudget(
                remaining_ms=payload.budget.remainingMs,
                input_limit=payload.budget.remainingInputTokens,
                output_limit=payload.budget.remainingOutputTokens,
            )
            bind_budget(budget)
            budget.seconds()
            entry = self.continuations.consume(
                continuation_id=payload.continuationId,
                conversation_id=payload.conversationId,
                turn_id=payload.turnId,
                tool_results=payload.toolResults,
            )
            if entry.policy_context is None:
                return render_resume(payload, self.mode, followup=entry.followup)

            # Fail closed / short-circuit before policy retrieval if tool lookup failed or returned empty.
            if any(res.status == "error" for res in payload.toolResults):
                return render_resume(payload, self.mode, followup=entry.followup)
            primary = payload.toolResults[0]
            if isinstance(primary.data, BookingList) and not primary.data.items:
                return render_resume(payload, self.mode)

            policy_ctx = entry.policy_context
            if self.verification_gate is None:
                raise DependencyError()
            if (
                "search_knowledge" not in policy_ctx.allowed_tools
                or payload.budget.remainingToolCalls < 1
            ):
                raise DependencyError("BUDGET_EXCEEDED", diagnostic_category=Category.BUDGET_LIMIT)

            await asyncio.to_thread(self.index.validate, policy_ctx.today)
            combined_policy_query = _merge_retrieval_query(
                public_text(policy_ctx.policy_query),
                public_text(policy_ctx.original_message),
            )
            async with deadline(budget.seconds()):
                retrieval_index = self.index
                if hasattr(self.index, "retrieve"):
                    batch = await self.index.retrieve(
                        combined_policy_query, policy_ctx.today, budget
                    )
                    evidence = list(batch.evidence)
                    retrieval_index = batch
                else:
                    evidence = await asyncio.to_thread(
                        self.index.search, combined_policy_query, policy_ctx.today
                    )
                from app.orchestration.verification.runtime import verified_faq_answer

                host_policy_payload = SimpleNamespace(
                    requestId=payload.requestId,
                    conversationId=payload.conversationId,
                    turnId=payload.turnId,
                    message=policy_ctx.original_message,
                    context=SimpleNamespace(today=policy_ctx.today),
                )
                policy_result = await verified_faq_answer(
                    self.verification_gate,
                    self.provider,
                    host_policy_payload,
                    evidence,
                    policy_ctx.policy_query,
                    budget,
                    retrieval_index,
                    self.mode,
                    self.grounding_config,
                )
                if (policy_result.get("final") or {}).get("status") != "answered":
                    dynamic_policy = await self._answer_from_dynamic_store(
                        host_policy_payload, policy_ctx.policy_query, budget, policy_ctx.today
                    )
                    if dynamic_policy is not None:
                        policy_result = dynamic_policy
            if primary.name == "search_rooms":
                return compose_combined_room_policy(primary, policy_result, payload, self.mode)
            return compose_combined_booking_policy(primary, policy_result, payload, self.mode)

    async def _run(self, payload):
        if self.verification_gate is None:
            raise DependencyError()
        await asyncio.to_thread(self.index.validate, payload.context.today)
        cache_key = self._faq_cache_key(payload)
        if cache_key is not None:
            cached = self.faq_cache.get(cache_key)
            if cached is not None:
                cached["requestId"] = payload.requestId
                cached["conversationId"] = str(payload.conversationId)
                cached["turnId"] = str(payload.turnId)
                cached["usage"] = {
                    "toolCallsUsed": 0,
                    "brokerBatchesUsed": 0,
                    "inputTokensUsed": 0,
                    "outputTokensUsed": 0,
                }
                return cached
        budget = TurnBudget(
            remaining_ms=payload.budget.remainingMs,
            input_limit=payload.budget.remainingInputTokens,
            output_limit=payload.budget.remainingOutputTokens,
        )
        bind_budget(budget)
        evidence, selected = [], []
        status, answer = "capability_unavailable", "Chức năng này chưa được hỗ trợ trong D1."
        has_d2_tools = any(tool in _BUSINESS_TOOLS for tool in payload.allowedTools)
        redacted_history = [
            {"role": m.role, "content": public_text(m.content)} for m in payload.history
        ]
        async with deadline(budget.seconds()):
            with context(operation=Operation.CLASSIFY):
                if has_d2_tools:
                    plan_input = {
                        "message": public_text(payload.message),
                        "history": redacted_history,
                        "today": payload.context.today.isoformat(),
                        "todayWeekday": _VI_WEEKDAYS[payload.context.today.weekday()],
                        "allowedTools": list(payload.allowedTools),
                    }
                    if self.dynamic_store is not None and hasattr(
                        self.dynamic_store, "guest_document_titles"
                    ):
                        dynamic_topics = await asyncio.to_thread(
                            self.dynamic_store.guest_document_titles,
                            payload.context.today,
                        )
                        if dynamic_topics:
                            plan_input["dynamicKnowledgeTopics"] = dynamic_topics
                    plan = await self.provider.generate(
                        PLAN_TURN,
                        plan_input,
                        TurnPlan,
                        budget,
                    )
                    intent_kind = plan.intent
                    query = plan.query
                else:
                    plan = None
                    intent = await self.provider.generate(
                        CLASSIFY,
                        {
                            "message": public_text(payload.message),
                            "history": redacted_history,
                        },
                        Intent,
                        budget,
                    )
                    intent_kind = intent.intent
                    query = intent.query

            if intent_kind == "faq":
                if (
                    "search_knowledge" not in payload.allowedTools
                    or payload.budget.remainingToolCalls < 1
                ):
                    raise DependencyError(
                        "BUDGET_EXCEEDED", diagnostic_category=Category.BUDGET_LIMIT
                    )
                retrieval_index = self.index
                retrieval_query = _merge_retrieval_query(
                    public_text(query), public_text(payload.message)
                )
                if hasattr(self.index, "retrieve"):
                    batch = await self.index.retrieve(
                        retrieval_query, payload.context.today, budget
                    )
                    evidence = list(batch.evidence)
                    retrieval_index = batch
                else:
                    evidence = await asyncio.to_thread(
                        self.index.search, retrieval_query, payload.context.today
                    )
                from app.orchestration.verification.runtime import verified_faq_answer

                faq_result = await verified_faq_answer(
                    self.verification_gate,
                    self.provider,
                    payload,
                    evidence,
                    query,
                    budget,
                    retrieval_index,
                    self.mode,
                    self.grounding_config,
                )
                if (faq_result.get("final") or {}).get("status") != "answered":
                    dynamic_result = await self._answer_from_dynamic_store(
                        payload, query, budget, payload.context.today
                    )
                    if dynamic_result is not None:
                        faq_result = dynamic_result
                if cache_key is not None and self._is_cacheable_public_faq(faq_result):
                    self.faq_cache.put(cache_key, faq_result)
                return faq_result

            if plan is not None and plan.intent == "policy_and_rooms":
                from app.tools.schemas import validate_room_search_plan

                room_args, missing, clarification = (
                    validate_room_search_plan(plan, payload.context.today)
                    if "search_rooms" in payload.allowedTools
                    else (None, [], None)
                )
                if room_args is not None and "search_knowledge" in payload.allowedTools:
                    return plan_business_turn(plan, payload, budget, self.continuations, self.mode)
                # Room dates/guests missing: try answering the policy part right away and append
                # a helpful room-price clarification so the guest gets actionable guidance.
                policy_q = (plan.policyQuery or plan.query).strip() or plan.query.strip()
                policy_answer_text = ""
                policy_citations: list = []
                policy_evidence: list = []
                policy_retrieval_ran = False
                if (
                    "search_knowledge" in payload.allowedTools
                    and payload.budget.remainingToolCalls >= 1
                ):
                    policy_retrieval_ran = True
                    retrieval_index = self.index
                    retrieval_query = _merge_retrieval_query(
                        public_text(policy_q), public_text(payload.message)
                    )
                    if hasattr(self.index, "retrieve"):
                        batch = await self.index.retrieve(
                            retrieval_query, payload.context.today, budget
                        )
                        evidence = list(batch.evidence)
                        retrieval_index = batch
                    else:
                        evidence = await asyncio.to_thread(
                            self.index.search, retrieval_query, payload.context.today
                        )
                    from app.orchestration.verification.runtime import verified_faq_answer

                    policy_payload = SimpleNamespace(
                        requestId=payload.requestId,
                        conversationId=payload.conversationId,
                        turnId=payload.turnId,
                        message=payload.message,
                        context=payload.context,
                    )
                    policy_res = await verified_faq_answer(
                        self.verification_gate,
                        self.provider,
                        policy_payload,
                        evidence,
                        policy_q,
                        budget,
                        retrieval_index,
                        self.mode,
                        self.grounding_config,
                    )
                    if (policy_res.get("final") or {}).get("status") != "answered":
                        dynamic_policy = await self._answer_from_dynamic_store(
                            policy_payload, policy_q, budget, payload.context.today
                        )
                        if dynamic_policy is not None:
                            policy_res = dynamic_policy
                    p_final = policy_res.get("final") or {}
                    if p_final.get("status") == "answered" and p_final.get("citations"):
                        policy_answer_text = str(p_final.get("answer") or "").strip()
                        policy_citations = list(p_final.get("citations") or [])
                        policy_evidence = list(policy_res.get("evidence") or [])

                room_note = (
                    f"Về giá phòng trống: {clarification}"
                    if clarification
                    else "Về giá phòng trống: Bạn vui lòng cho biết ngày nhận phòng, ngày trả phòng và số lượng khách để tôi báo giá chính xác nhé."
                )
                combined_candidate = (
                    f"{policy_answer_text}\n\n{room_note}" if policy_answer_text else ""
                )
                if (
                    combined_candidate
                    and len(combined_candidate) <= 4000
                    and len(combined_candidate.encode("utf-16-le")) // 2 <= 4000
                ):
                    full_answer = combined_candidate
                    resp_status = "answered"
                else:
                    policy_citations = []
                    full_answer = (
                        f"{room_note}\n\n"
                        "Về chính sách khách sạn, bạn có thể hỏi cụ thể mục bạn quan tâm "
                        "(ví dụ: giờ nhận/trả phòng, tỷ lệ đặt cọc & giữ chỗ 15 phút, "
                        "chính sách hủy phòng hoàn cọc, hoặc quy định thú cưng/trẻ em)."
                    )
                    resp_status = "needs_clarification"
                return {
                    "requestId": payload.requestId,
                    "conversationId": str(payload.conversationId),
                    "turnId": str(payload.turnId),
                    "kind": "final",
                    "continuationId": None,
                    "toolCalls": [],
                    "final": {
                        "status": resp_status,
                        "answer": full_answer,
                        "missingFields": missing,
                        "citations": policy_citations,
                        "cards": [],
                        "actions": [
                            {
                                "type": "open_room_search",
                                "label": "Mở trang tìm & đặt phòng",
                                "targetId": None,
                            }
                        ],
                        "corpusMode": self.mode,
                    },
                    "evidence": policy_evidence,
                    "usage": {
                        "toolCallsUsed": 1 if policy_retrieval_ran else 0,
                        "brokerBatchesUsed": 0,
                        "inputTokensUsed": budget.input_used,
                        "outputTokensUsed": budget.output_used,
                    },
                }

            if plan is not None:
                return plan_business_turn(plan, payload, budget, self.continuations, self.mode)

        return {
            "requestId": payload.requestId,
            "conversationId": str(payload.conversationId),
            "turnId": str(payload.turnId),
            "kind": "final",
            "continuationId": None,
            "toolCalls": [],
            "final": {
                "status": status,
                "answer": answer,
                "missingFields": [],
                "citations": selected,
                "cards": [],
                "actions": [],
                "corpusMode": self.mode,
            },
            "evidence": [e.model_dump() for e in evidence],
            "usage": {
                "toolCallsUsed": int(intent_kind == "faq"),
                "brokerBatchesUsed": 0,
                "inputTokensUsed": budget.input_used,
                "outputTokensUsed": budget.output_used,
            },
        }
