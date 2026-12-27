"""Regression tests for casual Vietnamese queries, BM25 title/stopword fixes, and PLAN_TURN context."""

from __future__ import annotations

import io
import zipfile
from datetime import date
from uuid import uuid4

import pytest

from app.ingestion.snapshot import ROOT, SOURCES
from app.orchestration.faq import Faq
from app.orchestration.verification.artifacts import load_verification_gate
from app.orchestration.verification.catalog import component_hashes, digest
from app.orchestration.verification.settings import GroundingConfig
from app.providers.contracts import TurnBudget
from app.retrieval.dynamic_store import DynamicDocumentMeta, DynamicKnowledgeStore, _fts_expression
from app.retrieval.index import KnowledgeIndex, _extract_query_tokens
from app.schemas.turn import StartTurn
from app.schemas.verification import VerificationContext
from app.settings import Settings
from app.tools.schemas import TurnPlan
from tests.evaluation.build_production_catalog import (
    AUTHORITY,
    POLICY_TODAY,
    build_production_catalog,
)


def _copy_production_corpus(tmp_path):
    for rel in SOURCES["production"]:
        dst = tmp_path / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes((ROOT / rel).read_bytes())
    return tmp_path


def _minimal_docx(title: str, body: str) -> bytes:
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>{title}</w:t></w:r></w:p>'
        f"<w:p><w:r><w:t>{body}</w:t></w:r></w:p></w:body></w:document>"
    ).encode("utf-8")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types/>')
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()


def test_stopword_filtering_preserves_accented_dog_and_canonicalizes_casual_terms():
    # Preposition "cho" is filtered, while accented "chó" maps to "thu cung".
    assert "thu" in _extract_query_tokens("mang chó theo được không bạn")
    assert "cung" in _extract_query_tokens("mang chó theo được không bạn")
    assert "cho" not in _extract_query_tokens("cho tôi hỏi giá phòng")
    # "check in" maps to "nhan phong" without leaking "in" into FTS5 queries.
    checkin_tokens = _extract_query_tokens("check in sớm đc ko")
    assert "nhan" in checkin_tokens and "phong" in checkin_tokens and "som" in checkin_tokens
    assert "in" not in checkin_tokens
    # Dynamic store FTS expression also preserves accented "chó" (does not strip via "cho").
    dyn_expr = _fts_expression("mang chó theo")
    assert dyn_expr is not None and '"cho"' in dyn_expr


def test_casual_vietnamese_and_cancellation_pass_production_bm25_and_gate(tmp_path):
    isolated_root = _copy_production_corpus(tmp_path)
    _, raw_catalog, raw_sources, snap_dir = build_production_catalog(
        retrieval_mode="bm25", root=isolated_root, today=POLICY_TODAY
    )
    assert snap_dir is not None
    rel_dir = isolated_root / ".local/grounding/production/azure-bay-production-casual-check"
    rel_dir.mkdir(parents=True, exist_ok=True)
    (rel_dir / "catalog.json").write_bytes(raw_catalog)
    (rel_dir / "sources.json").write_bytes(raw_sources)

    index = KnowledgeIndex(snap_dir, "production", POLICY_TODAY, root=isolated_root)
    settings = Settings(
        _env_file=None,
        service_token="casual-test-token",
        corpus_mode="production",
        retrieval_mode="bm25",
        index_path=snap_dir,
        grounding=GroundingConfig(
            catalog_path=rel_dir / "catalog.json",
            catalog_sha256=digest(raw_catalog),
            sources_path=rel_dir / "sources.json",
            sources_sha256=digest(raw_sources),
            authorities=frozenset({AUTHORITY}),
            proposal_mode="fact_selection",
        ),
    )
    gate = load_verification_gate(settings, index, POLICY_TODAY)
    vocab_hash, rules_hash, renderer_hash = component_hashes(gate.catalog.data)

    def make_ctx(evidence):
        return VerificationContext(
            requestId="req-casual-1",
            conversationId="00000000-0000-4000-8000-000000000099",
            turnId="00000000-0000-4000-8000-000000000100",
            diagnosticId="diag-casual-1",
            registryTurnId="00000000-0000-4000-8000-000000000100",
            mode="production",
            asOfDate=POLICY_TODAY.isoformat(),
            snapshotId=index.snapshot_id,
            registryHash=digest([e.model_dump(mode="json") for e in evidence]),
            catalogHash=gate.catalog.expected_hash,
            vocabularyHash=vocab_hash,
            questionRulesHash=rules_hash,
            rendererHash=renderer_hash,
        )

    for question, expected_rule in (
        ("Chính sách hủy đặt phòng hoàn cọc thế nào?", "q-pol04-cancellation"),
        ("hủy phòng mất phí ko", "q-pol04-cancellation"),
        ("check in sớm đc ko", "q-pol02-early-checkin"),
        ("mang chó theo được không bạn", "q-pol07-pets"),
    ):
        evidence = index.search(question, POLICY_TODAY)
        turn = gate.prepare(make_ctx(evidence), question, evidence, TurnBudget())
        assert turn.binding.key == expected_rule, (
            f"Expected {expected_rule} for {question!r}, got {turn.binding}"
        )
        assert turn.needs_candidate, (
            f"Gate abstained for {question!r}: preflight={turn.preflight}, "
            f"evidence={[(e.documentId, e.sectionId) for e in evidence]}"
        )

    # Safety: preposition "cho" must never falsely bind to pet policy.
    false_q = "Khách sạn có cho mang hành lý không?"
    false_ev = index.search(false_q, POLICY_TODAY)
    false_turn = gate.prepare(make_ctx(false_ev), false_q, false_ev, TurnBudget())
    assert false_turn.binding.status == "unknown"


@pytest.mark.anyio
async def test_plan_turn_receives_weekday_and_active_guest_dynamic_topics(tmp_path):
    isolated_root = _copy_production_corpus(tmp_path)
    _, raw_catalog, raw_sources, snap_dir = build_production_catalog(
        retrieval_mode="bm25", root=isolated_root, today=POLICY_TODAY
    )
    assert snap_dir is not None
    rel_dir = isolated_root / ".local/grounding/production/azure-bay-production-plan-check"
    rel_dir.mkdir(parents=True, exist_ok=True)
    (rel_dir / "catalog.json").write_bytes(raw_catalog)
    (rel_dir / "sources.json").write_bytes(raw_sources)
    index = KnowledgeIndex(snap_dir, "production", POLICY_TODAY, root=isolated_root)
    settings = Settings(
        _env_file=None,
        service_token="plan-test-token",
        corpus_mode="production",
        retrieval_mode="bm25",
        index_path=snap_dir,
        grounding=GroundingConfig(
            catalog_path=rel_dir / "catalog.json",
            catalog_sha256=digest(raw_catalog),
            sources_path=rel_dir / "sources.json",
            sources_sha256=digest(raw_sources),
            authorities=frozenset({AUTHORITY}),
            proposal_mode="fact_selection",
        ),
    )
    gate = load_verification_gate(settings, index, POLICY_TODAY)

    store = DynamicKnowledgeStore(tmp_path / "dyn", mode="production")
    store.upsert_docx(
        DynamicDocumentMeta(
            document_id="kb-pool-01",
            title="Chính sách Hồ bơi vô cực",
            category="policy",
            version="1.0.0",
            source_ref="docx:kb-pool-01:v1.0.0",
            effective_from=date(2026, 12, 1),
            effective_to=None,
            audience="guest",
            approved_by="admin",
            file_name="pool.docx",
        ),
        _minimal_docx("Hồ bơi vô cực", "Mở cửa từ 06:00 đến 21:30."),
    )
    store.upsert_docx(
        DynamicDocumentMeta(
            document_id="kb-internal-secret",
            title="Nội bộ két sắt",
            category="procedure",
            version="1.0.0",
            source_ref="docx:kb-internal-secret:v1.0.0",
            effective_from=date(2026, 12, 1),
            effective_to=None,
            audience="internal",
            approved_by="admin",
            file_name="internal.docx",
        ),
        _minimal_docx("Nội bộ", "Chỉ dành cho quản lý."),
    )

    captured_inputs: list[dict] = []

    class CapturingProvider:
        async def generate(self, system, data, schema, budget):
            captured_inputs.append(data)
            return TurnPlan(intent="search_rooms", query="phòng trống cuối tuần", guestCount=2)

    faq = Faq(
        CapturingProvider(),
        index,
        "production",
        verification_gate=gate,
        grounding_config=settings.grounding,
        dynamic_store=store,
    )
    payload = StartTurn.model_validate(
        {
            "phase": "start",
            "requestId": "req-plan-weekday-1",
            "conversationId": str(uuid4()),
            "turnId": str(uuid4()),
            "message": "cuối tuần này còn phòng 2 người ko",
            "history": [],
            "context": {
                "locale": "vi-VN",
                "today": "2026-12-27",
                "timeZone": "Asia/Ho_Chi_Minh",
                "currency": "VND",
            },
            "allowedTools": ["search_knowledge", "search_rooms", "list_services"],
            "budget": {
                "remainingMs": 15000,
                "remainingToolCalls": 4,
                "remainingBrokerBatches": 2,
                "remainingInputTokens": 8000,
                "remainingOutputTokens": 2000,
            },
        }
    )
    res = await faq.run(payload)
    assert res["final"]["status"] == "needs_clarification"
    assert len(captured_inputs) == 1
    assert captured_inputs[0]["today"] == "2026-12-27"
    assert captured_inputs[0]["todayWeekday"] == "Chủ Nhật (Sunday)"
    assert captured_inputs[0]["dynamicKnowledgeTopics"] == ["Chính sách Hồ bơi vô cực"]
