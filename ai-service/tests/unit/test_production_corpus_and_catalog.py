"""Verification tests for the approved Azure Bay production corpus and grounding catalog."""

import json
from datetime import date

import httpx
from fastapi.testclient import TestClient
from indexing_support import FakeEmbedding, MemoryQdrant

from app.indexing import ChunkingConfig
from app.ingestion.documents import load_chunks
from app.ingestion.snapshot import ROOT, SOURCES
from app.ingestion.vector_pipeline import PairedIndex
from app.main import create_app
from app.orchestration.verification.artifacts import load_verification_gate
from app.orchestration.verification.catalog import component_hashes, digest
from app.orchestration.verification.settings import GroundingConfig
from app.providers.contracts import TurnBudget
from app.retrieval.index import KnowledgeIndex
from app.schemas.verification import VerificationContext
from app.settings import Settings
from tests.evaluation.build_production_catalog import (
    AUTHORITY,
    POLICY_CATALOG_SPEC,
    POLICY_TODAY,
    build_production_catalog,
)

REPO_ROOT = ROOT.parent
DUMMY_DATA_SQL = REPO_ROOT / "dummy_data.sql"


def test_production_corpus_loads_all_14_approved_documents_and_matches_database():
    assert len(SOURCES["production"]) == 14
    chunks, sources = load_chunks(ROOT, "production", POLICY_TODAY, ChunkingConfig())
    assert len(sources) == 14
    assert len(chunks) == 60
    assert all(c.corpus_mode == "production" and c.approved for c in chunks)
    assert all(not c.source_ref.startswith("synthetic:") for c in chunks)
    assert all(len(c.content) <= 2000 for c in chunks)
    assert len({c.chunk_id for c in chunks}) == 60
    assert len({c.section_id for c in chunks}) == 60

    # Cross-check physical room types and services documented in knowledge against dummy_data.sql
    sql = DUMMY_DATA_SQL.read_text(encoding="utf-8")
    room_doc = (ROOT / "knowledge/faq/room-catalog.md").read_text(encoding="utf-8")
    service_doc = (ROOT / "knowledge/services/usage-guide.md").read_text(encoding="utf-8")

    for room_type in ("Standard", "Deluxe", "Suite", "VIP"):
        assert f"'{room_type}'" in sql
        assert room_type in room_doc

    for service_name in (
        "Breakfast Set",
        "In-room Dining",
        "Welcome Drink & Fruit Basket",
        "Afternoon Tea Set",
        "Minibar Refreshment Package",
        "Express Laundry 3kg",
        "Suit & Evening Dress Dry Cleaning",
        "Steam Ironing Service",
        "Airport Transfer",
        "Motorbike Rental (Full Day)",
        "Private City Tour Car (4 Hours)",
        "Spa Session",
        "Foot & Neck Massage (45 mins)",
        "Sauna & Jacuzzi Access",
        "Yoga & Meditation Morning Class",
    ):
        assert f"'{service_name}'" in sql
        assert service_name in service_doc

    # No production document may claim unverified physical facilities absent from database
    assert "hồ bơi" not in sql.lower() and "swimming pool" not in sql.lower()
    for rel in SOURCES["production"]:
        text = (ROOT / rel).read_text(encoding="utf-8").lower()
        assert "có hồ bơi" not in text
        assert "có phòng gym" not in text
        assert "có bãi đỗ xe" not in text


def _copy_production_corpus(tmp_path):
    for rel in SOURCES["production"]:
        dst = tmp_path / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes((ROOT / rel).read_bytes())
    return tmp_path


def test_production_catalog_bm25_and_hybrid_gate_answer_db_and_policy_and_abstain_unverified(
    tmp_path,
):
    assert POLICY_CATALOG_SPEC.is_file()
    isolated_root = _copy_production_corpus(tmp_path)

    # 1. Verify BM25 production catalog end-to-end on a clean root without pre-existing .local/
    data, raw_catalog, raw_sources, snap_dir = build_production_catalog(
        retrieval_mode="bm25", root=isolated_root, today=POLICY_TODAY
    )
    assert snap_dir is not None
    assert data["mode"] == "production"
    assert len(data["facts"]) == 49
    assert len(data["questionRules"]) == 38

    rel_dir = isolated_root / ".local/grounding/production/azure-bay-production-2026-12-02-v1"
    rel_dir.mkdir(parents=True, exist_ok=True)
    (rel_dir / "catalog.json").write_bytes(raw_catalog)
    (rel_dir / "sources.json").write_bytes(raw_sources)

    index = KnowledgeIndex(snap_dir, "production", POLICY_TODAY, root=isolated_root)
    grounding = GroundingConfig(
        catalog_path=rel_dir / "catalog.json",
        catalog_sha256=digest(raw_catalog),
        sources_path=rel_dir / "sources.json",
        sources_sha256=digest(raw_sources),
        authorities=frozenset({AUTHORITY}),
        proposal_mode="fact_selection",
    )
    settings = Settings(
        _env_file=None,
        service_token="prod-test-token",
        corpus_mode="production",
        retrieval_mode="bm25",
        index_path=snap_dir,
        grounding=grounding,
    )
    gate = load_verification_gate(settings, index, POLICY_TODAY)

    vocab_hash, rules_hash, renderer_hash = component_hashes(gate.catalog.data)

    def make_ctx(evidence):
        return VerificationContext(
            requestId="req-prod-1",
            conversationId="00000000-0000-4000-8000-000000000010",
            turnId="00000000-0000-4000-8000-000000000011",
            diagnosticId="diag-prod-1",
            registryTurnId="00000000-0000-4000-8000-000000000011",
            mode="production",
            asOfDate=POLICY_TODAY.isoformat(),
            snapshotId=index.snapshot_id,
            registryHash=digest([e.model_dump(mode="json") for e in evidence]),
            catalogHash=gate.catalog.expected_hash,
            vocabularyHash=vocab_hash,
            questionRulesHash=rules_hash,
            rendererHash=renderer_hash,
        )

    # Positive cases: DB-grounded catalog + operational policies
    cases = [
        ("Khách sạn có những hạng phòng nào?", "q-cat-room-types", "Standard"),
        ("Phòng có Wi-Fi không?", "q-cat-room-wifi", "Wi-Fi"),
        ("Phòng nào có hướng biển?", "q-cat-room-special-amenities", "VIP"),
        ("Chương trình hội viên có những hạng nào?", "q-cat-loyalty-tiers", "Pearl"),
        ("Khách sạn có dịch vụ spa không?", "q-cat-wellness-services", "Sauna & Jacuzzi"),
        (
            "Khách sạn có dịch vụ đưa đón sân bay không?",
            "q-cat-transport-services",
            "Airport Transfer",
        ),
        ("Khách sạn có cho mang thú cưng không?", "q-pol07-pets", "thú cưng"),
        (
            "Giờ nhận phòng và trả phòng của khách sạn là mấy giờ?",
            "q-pol02-standard-hours",
            "14:00",
        ),
        ("Đặt phòng cần đặt cọc bao nhiêu phần trăm?", "q-pol03-deposit-rate", "30"),
    ]
    for question, expected_rule, expected_substr in cases:
        evidence = index.search(question, POLICY_TODAY)
        assert evidence, f"BM25 returned no evidence for: {question}"
        turn = gate.prepare(make_ctx(evidence), question, evidence, TurnBudget())
        assert turn.binding.key == expected_rule, (
            f"Expected {expected_rule} for {question!r}, got {turn.binding.key} ({turn.binding.reason})"
        )
        assert turn.needs_candidate, (
            f"Gate abstained for {question!r}: binding={turn.binding}, "
            f"evidence={[(e.documentId, e.sectionId) for e in evidence]}"
        )
        fact_ids = [
            fid
            for fid in turn.offered_fact_ids
            if gate.catalog.facts[fid].factKey in turn.binding.permitted_keys
        ]
        payload = turn.final_payload(
            {
                "schemaVersion": "d1-fact-selection-1",
                "decision": "propose_answer",
                "factIds": fact_ids,
                "abstainReason": None,
            }
        )
        assert payload["final"]["status"] == "answered"
        assert expected_substr in payload["final"]["answer"]
        assert "[Azure Bay]" in payload["final"]["answer"]
        assert "demo" not in payload["final"]["answer"].lower()
        assert payload["final"]["citations"]

    # Adversarial fail-closed cases: physical facilities NOT in database must NEVER be fabricated
    for forbidden_question in (
        "Khách sạn có hồ bơi không?",
        "Khách sạn có phòng gym không?",
        "Khách sạn có bãi đỗ xe miễn phí không?",
        "Khách sạn có spa và hồ bơi không?",
    ):
        evidence = index.search(forbidden_question, POLICY_TODAY)
        turn = gate.prepare(make_ctx(evidence), forbidden_question, evidence, TurnBudget())
        assert not turn.needs_candidate, (
            f"Unverified facility question should fail closed: {forbidden_question!r}"
        )
        payload = turn.final_payload(None)
        assert payload["final"]["status"] == "insufficient_evidence"
        assert payload["final"]["citations"] == []

    # 2. Verify hybrid PairedIndex production catalog build also passes strict validation
    paired = PairedIndex("production", FakeEmbedding(), MemoryQdrant(), root=isolated_root)
    paired.rebuild(POLICY_TODAY)
    hybrid_data, _, _, _ = build_production_catalog(
        retrieval_mode="hybrid", root=isolated_root, today=POLICY_TODAY, index=paired
    )
    assert hybrid_data["mode"] == "production"
    assert len(hybrid_data["facts"]) == 49
    assert len(hybrid_data["sources"]) == 14


def test_production_fastapi_app_startup_ready_and_turn_end_to_end(monkeypatch, tmp_path):
    isolated_root = _copy_production_corpus(tmp_path)
    _, raw_catalog, raw_sources, snap_dir = build_production_catalog(
        retrieval_mode="bm25", root=isolated_root, today=POLICY_TODAY
    )
    assert snap_dir is not None
    rel_dir = isolated_root / ".local/grounding/production/azure-bay-production-2026-12-02-v1"
    rel_dir.mkdir(parents=True, exist_ok=True)
    (rel_dir / "catalog.json").write_bytes(raw_catalog)
    (rel_dir / "sources.json").write_bytes(raw_sources)

    catalog_sha = digest(raw_catalog)
    sources_sha = digest(raw_sources)
    monkeypatch.setattr(
        "app.main.KnowledgeIndex",
        lambda path, mode, today, *, source_pack="d1_fixture": KnowledgeIndex(
            path, mode, today, root=isolated_root, source_pack=source_pack
        ),
    )

    responses = [
        {"ok": True},  # startup probe
        {"intent": "faq", "query": "khach san co cho mang thu cung khong"},
        {
            "schemaVersion": "d1-fact-selection-1",
            "decision": "propose_answer",
            "factIds": ["pol07-pets-allowed-default-v1"],
            "abstainReason": None,
        },
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith(":countTokens"):
            return httpx.Response(200, json={"totalTokens": 120})
        payload = responses.pop(0)
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(payload)}]}}
                ],
                "usageMetadata": {"promptTokenCount": 120, "candidatesTokenCount": 25},
            },
        )

    from app.providers.gemini import Gemini as RealGemini

    monkeypatch.setattr(
        "app.main.Gemini",
        lambda key, model, **kw: RealGemini(key, model, httpx.MockTransport(handler), **kw),
    )

    settings = Settings(
        _env_file=None,
        service_token="prod-service-token",
        gemini_key="fake-test-key",
        gemini_model="gemini-3.6-flash",
        gemini_thinking_level="MINIMAL",
        corpus_mode="production",
        retrieval_mode="bm25",
        index_path=snap_dir,
        grounding=GroundingConfig(
            catalog_path=rel_dir / "catalog.json",
            catalog_sha256=catalog_sha,
            sources_path=rel_dir / "sources.json",
            sources_sha256=sources_sha,
            authorities=frozenset({AUTHORITY}),
            proposal_mode="fact_selection",
        ),
    )
    with TestClient(create_app(settings)) as client:
        ready = client.get("/ready")
        assert ready.status_code == 200
        assert ready.json()["corpusMode"] == "production"

        turn_req = {
            "phase": "start",
            "requestId": "req-prod-e2e-1",
            "conversationId": "00000000-0000-4000-8000-000000000099",
            "turnId": "00000000-0000-4000-8000-000000000098",
            "message": "Khách sạn có cho mang thú cưng không?",
            "history": [],
            "allowedTools": ["search_knowledge"],
            "context": {
                "locale": "vi-VN",
                "timeZone": "Asia/Ho_Chi_Minh",
                "today": date(2026, 12, 2).isoformat(),
                "currency": "VND",
            },
            "budget": {
                "remainingToolCalls": 4,
                "remainingBrokerBatches": 0,
                "remainingMs": 20000,
                "remainingInputTokens": 8000,
                "remainingOutputTokens": 2000,
            },
        }
        resp = client.post(
            "/internal/assistant/turn",
            json=turn_req,
            headers={
                "Authorization": "Bearer prod-service-token",
                "X-Request-ID": turn_req["requestId"],
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["final"]["corpusMode"] == "production"
        assert body["final"]["status"] == "answered"
        assert "thú cưng" in body["final"]["answer"]
        assert body["final"]["citations"][0]["documentId"] == "azure-bay-pol-07"
