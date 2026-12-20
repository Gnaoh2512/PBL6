"""Unit and API tests for pure-stdlib DOCX parser, dynamic FTS5 store, and 2-tier FAQ RAG."""

from __future__ import annotations

import base64
import io
import zipfile
from datetime import date
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.ingestion.docx_parser import DocxParseError, parse_docx
from app.main import create_app
from app.orchestration.faq import Faq
from app.retrieval.dynamic_store import DynamicDocumentMeta, DynamicKnowledgeStore
from app.schemas.faq import GroundedAnswer, Intent
from app.schemas.turn import StartTurn
from app.settings import Settings

_W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _make_docx(
    paragraphs: list[tuple[str, dict | None]], tables: list[list[list[str]]] | None = None
) -> bytes:
    """Build a valid minimal .docx archive in memory for deterministic testing."""
    body_parts: list[str] = []
    for text, opts in paragraphs:
        opts = opts or {}
        ppr_parts = []
        if opts.get("style"):
            ppr_parts.append(f'<w:pStyle w:val="{opts["style"]}"/>')
        if opts.get("list"):
            ppr_parts.append('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')
        ppr = f"<w:pPr>{''.join(ppr_parts)}</w:pPr>" if ppr_parts else ""
        rpr = "<w:rPr><w:b/></w:rPr>" if opts.get("bold") else ""
        escaped = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        body_parts.append(f"<w:p>{ppr}<w:r>{rpr}<w:t>{escaped}</w:t></w:r></w:p>")

    for table in tables or []:
        rows_xml = []
        for row in table:
            cells_xml = []
            for cell in row:
                escaped = cell.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                cells_xml.append(f"<w:tc><w:p><w:r><w:t>{escaped}</w:t></w:r></w:p></w:tc>")
            rows_xml.append(f"<w:tr>{''.join(cells_xml)}</w:tr>")
        body_parts.append(f"<w:tbl>{''.join(rows_xml)}</w:tbl>")

    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:document xmlns:w="{_W_NS}">'
        f"<w:body>{''.join(body_parts)}</w:body>"
        "</w:document>"
    ).encode("utf-8")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types/>')
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()


def test_parse_docx_extracts_vietnamese_headings_bullets_and_tables():
    docx_bytes = _make_docx(
        [
            ("1. Quy trình huỷ đặt phòng cho khách có đảm bảo:", {"bold": True}),
            ("Quy trình: 6 Bước", {"bold": True}),
            ("Bước 1. Tiếp nhận yêu cầu hủy phòng:", {"bold": True}),
            (
                "Nhân viên lễ tân nhận thông tin hủy phòng từ khách hàng qua điện thoại, email hoặc trực tiếp.",
                {"list": True},
            ),
            (
                "Xác nhận thông tin khách hàng: tên, số đặt phòng, ngày đặt phòng và ngày đến.",
                {"list": True},
            ),
            ("Bước 2. Kiểm tra điều khoản hủy phòng:", {"bold": True}),
            (
                "Kiểm tra chính sách hủy phòng trong hệ thống (có áp dụng phí hủy hay không).",
                {"list": True},
            ),
            ("2. Bảng phí dịch vụ đưa đón sân bay:", {"style": "Heading1"}),
            ("Áp dụng cho khách lưu trú tại Azure Bay.", None),
        ],
        tables=[
            [
                ["Loại xe", "Phí một chiều"],
                ["Sedan 4 chỗ", "450.000 VND"],
                ["SUV 7 chỗ", "650.000 VND"],
            ]
        ],
    )
    parsed = parse_docx(
        docx_bytes, document_id="kb-cancel-sop", title="Quy trình hủy đặt phòng", version="1.0.0"
    )
    assert len(parsed.chunks) == 2
    assert parsed.chunks[0].section_id == "sec-01"
    assert "Bước 1. Tiếp nhận yêu cầu hủy phòng" in parsed.chunks[0].excerpt
    assert "- Nhân viên lễ tân" in parsed.chunks[0].excerpt
    assert parsed.chunks[1].section_id == "sec-02"
    assert "| Sedan 4 chỗ | 450.000 VND |" in parsed.chunks[1].excerpt
    assert all(c.char_count <= 2000 for c in parsed.chunks)


def test_parse_docx_rejects_invalid_non_zip_or_missing_document_xml():
    with pytest.raises(DocxParseError) as exc_info:
        parse_docx(b"%PDF-1.7 fake pdf bytes")
    assert exc_info.value.code == "INVALID_DOCX"

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("hello.txt", "not a docx")
    with pytest.raises(DocxParseError) as exc_info2:
        parse_docx(buf.getvalue())
    assert exc_info2.value.code == "INVALID_DOCX"


def test_dynamic_store_upsert_search_audience_dates_and_delete(tmp_path):
    store = DynamicKnowledgeStore(tmp_path / "dyn", mode="production")
    docx_guest = _make_docx(
        [
            ("1. Chính sách xe đưa đón sân bay", {"style": "Heading1"}),
            ("Khách đặt trước 24 giờ được miễn phí xe đưa đón sân bay cho hạng Suite.", None),
        ]
    )
    docx_internal = _make_docx(
        [
            ("1. Quy trình nội bộ bàn giao két sắt", {"style": "Heading1"}),
            ("Mật khẩu két sắt chỉ bàn giao giữa hai trưởng ca.", None),
        ]
    )
    meta_guest = DynamicDocumentMeta(
        document_id="kb-airport-01",
        title="Chính sách đưa đón sân bay",
        category="policy",
        version="1.0.0",
        source_ref="docx:kb-airport-01:v1.0.0",
        effective_from=date(2026, 1, 1),
        effective_to=date(2026, 12, 31),
        audience="guest",
        approved_by="admin",
        file_name="airport.docx",
    )
    meta_internal = DynamicDocumentMeta(
        document_id="kb-internal-01",
        title="Quy trình két sắt nội bộ",
        category="procedure",
        version="1.0.0",
        source_ref="docx:kb-internal-01:v1.0.0",
        effective_from=date(2026, 1, 1),
        effective_to=None,
        audience="internal",
        approved_by="admin",
        file_name="safe.docx",
    )

    res = store.upsert_docx(meta_guest, docx_guest)
    assert res["chunkCount"] == 1
    assert res["revision"] == "1"
    store.upsert_docx(meta_internal, docx_internal)

    hits = store.search("xe dua don san bay hang Suite", date(2026, 6, 1))
    assert len(hits) == 1
    assert hits[0].documentId == "kb-airport-01"
    assert hits[0].corpusMode == "production"

    # Internal docs must never leak into guest searches.
    assert store.search("mat khau ket sat", date(2026, 6, 1), audience="guest") == []

    # Outside effective dates returns empty.
    assert store.search("xe dua don san bay", date(2027, 1, 5)) == []

    deleted = store.delete_document("kb-airport-01")
    assert deleted["deleted"] is True
    assert store.search("xe dua don san bay", date(2026, 6, 1)) == []


@pytest.mark.anyio
async def test_faq_falls_back_to_tier2_dynamic_docx_when_core_gate_abstains(tmp_path):
    store = DynamicKnowledgeStore(tmp_path / "dyn", mode="production")
    docx_bytes = _make_docx(
        [
            ("1. Chính sách thuê phòng hội nghị Azure Bay", {"style": "Heading1"}),
            (
                "Khách sạn cung cấp phòng hội nghị sức chứa tối đa 120 khách, đặt trước tối thiểu 7 ngày.",
                None,
            ),
        ]
    )
    upserted = store.upsert_docx(
        DynamicDocumentMeta(
            document_id="kb-conference-01",
            title="Chính sách phòng hội nghị",
            category="policy",
            version="1.0.0",
            source_ref="docx:kb-conference-01:v1.0.0",
            effective_from=date(2026, 1, 1),
            effective_to=None,
            audience="guest",
            approved_by="manager",
            file_name="conference.docx",
        ),
        docx_bytes,
    )
    chunk_id = upserted["chunks"][0]["chunkId"]

    class FakeProvider:
        def __init__(self):
            self.calls = 0

        async def generate(self, instruction, data, schema, budget):
            self.calls += 1
            budget.calls += 1
            budget.input_used += 100
            budget.output_used += 40
            if schema is Intent:
                return Intent(intent="faq", query="chính sách thuê phòng hội nghị sức chứa")
            if schema is GroundedAnswer:
                return GroundedAnswer(
                    supported=True,
                    answer="Phòng hội nghị Azure Bay có sức chứa tối đa 120 khách và cần đặt trước tối thiểu 7 ngày.",
                    citationIds=[chunk_id],
                )
            raise AssertionError(f"Unexpected schema {schema}")

    class StubIndex:
        snapshot_id = "0" * 64

        def validate(self, today):
            return None

        def search(self, query, today):
            return []

    class StubGate:
        catalog = SimpleNamespace(
            expected_hash="a" * 64,
            data=SimpleNamespace(snapshotId="0" * 64),
        )

    # Patch verified_faq_answer via minimal gate/assembly behavior: empty core evidence -> abstain.
    # Instead of running full catalog verification, monkeypatch verified_faq_answer for a focused Tier-2 test.
    from app.orchestration.verification import runtime as verification_runtime

    original = verification_runtime.verified_faq_answer

    async def fake_core_abstain(
        gate, provider, payload, evidence, query, budget, index, mode, config=None
    ):
        return {
            "requestId": payload.requestId,
            "conversationId": str(payload.conversationId),
            "turnId": str(payload.turnId),
            "kind": "final",
            "continuationId": None,
            "toolCalls": [],
            "final": {
                "status": "insufficient_evidence",
                "answer": "Chưa có đủ nguồn để trả lời câu hỏi này.",
                "missingFields": [],
                "citations": [],
                "cards": [],
                "actions": [],
                "corpusMode": mode,
            },
            "evidence": [],
            "usage": {
                "toolCallsUsed": 1,
                "brokerBatchesUsed": 0,
                "inputTokensUsed": budget.input_used,
                "outputTokensUsed": budget.output_used,
            },
        }

    verification_runtime.verified_faq_answer = fake_core_abstain
    try:
        faq = Faq(
            FakeProvider(),
            StubIndex(),
            "production",
            verification_gate=StubGate(),
            dynamic_store=store,
        )
        payload = StartTurn.model_validate(
            {
                "phase": "start",
                "requestId": "req-docx-1",
                "conversationId": str(uuid4()),
                "turnId": str(uuid4()),
                "message": "Khách sạn có chính sách thuê phòng hội nghị không?",
                "history": [],
                "allowedTools": ["search_knowledge"],
                "budget": {
                    "remainingMs": 15000,
                    "remainingToolCalls": 2,
                    "remainingBrokerBatches": 0,
                    "remainingInputTokens": 8000,
                    "remainingOutputTokens": 2000,
                },
                "context": {
                    "today": "2026-06-15",
                    "locale": "vi-VN",
                    "timeZone": "Asia/Ho_Chi_Minh",
                    "currency": "VND",
                },
            }
        )
        res = await faq.run(payload)
        assert res["final"]["status"] == "answered"
        assert "120 khách" in res["final"]["answer"]
        assert len(res["final"]["citations"]) == 1
        assert res["final"]["citations"][0]["documentId"] == "kb-conference-01"
        assert res["final"]["citations"][0]["citationId"] == chunk_id
    finally:
        verification_runtime.verified_faq_answer = original


def test_internal_knowledge_endpoints_auth_preview_upsert_sync_delete(tmp_path):
    store = DynamicKnowledgeStore(tmp_path / "api_dyn", mode="production")
    settings = Settings(
        AI_SERVICE_AUTH_TOKEN="test-secret-token",
        AI_CORPUS_MODE="production",
    )
    app = create_app(settings=settings, dynamic_store=store)
    client = TestClient(app)

    # Unauthorized request must be rejected with 401.
    unauth = client.get("/internal/knowledge/status")
    assert unauth.status_code == 401

    headers = {"Authorization": "Bearer test-secret-token"}
    status_0 = client.get("/internal/knowledge/status", headers=headers)
    assert status_0.status_code == 200
    assert status_0.json()["documentCount"] == 0

    docx_b64 = base64.b64encode(
        _make_docx(
            [
                ("1. Quy định hồ bơi vô cực", {"style": "Heading1"}),
                ("Hồ bơi mở cửa từ 06:00 đến 21:00 hằng ngày, miễn phí cho khách lưu trú.", None),
            ]
        )
    ).decode("ascii")

    preview = client.post(
        "/internal/knowledge/preview",
        headers=headers,
        json={"fileName": "pool.docx", "title": "Quy định hồ bơi", "contentBase64": docx_b64},
    )
    assert preview.status_code == 200
    assert preview.json()["chunkCount"] == 1

    upsert = client.post(
        "/internal/knowledge/documents",
        headers=headers,
        json={
            "documentId": "kb-pool-01",
            "title": "Quy định hồ bơi vô cực",
            "category": "policy",
            "version": "1.0.0",
            "sourceRef": "docx:kb-pool-01:v1.0.0",
            "effectiveFrom": "2026-01-01",
            "effectiveTo": None,
            "audience": "guest",
            "approvedBy": "admin",
            "fileName": "pool.docx",
            "contentBase64": docx_b64,
        },
    )
    assert upsert.status_code == 200
    assert upsert.json()["chunkCount"] == 1

    status_1 = client.get("/internal/knowledge/status", headers=headers)
    assert status_1.status_code == 200
    assert status_1.json()["documentCount"] == 1

    deleted = client.delete("/internal/knowledge/documents/kb-pool-01", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True

    # Sync back via /sync
    synced = client.post(
        "/internal/knowledge/sync",
        headers=headers,
        json={
            "documents": [
                {
                    "documentId": "kb-pool-01",
                    "title": "Quy định hồ bơi vô cực",
                    "category": "policy",
                    "version": "1.0.0",
                    "sourceRef": "docx:kb-pool-01:v1.0.0",
                    "effectiveFrom": "2026-01-01",
                    "effectiveTo": None,
                    "audience": "guest",
                    "approvedBy": "admin",
                    "fileName": "pool.docx",
                    "contentBase64": docx_b64,
                }
            ]
        },
    )
    assert synced.status_code == 200
    assert synced.json()["documentCount"] == 1
