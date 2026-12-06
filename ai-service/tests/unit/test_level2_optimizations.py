"""Unit tests for Mức 2 optimizations: local token estimation and verified public FAQ cache."""

from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from app.orchestration.faq import Faq, FaqResponseCache
from app.providers.contracts import DependencyError, TurnBudget
from app.providers.gemini import Gemini
from app.schemas.faq import Intent, Probe


def _json_response(payload: dict, status: int = 200) -> httpx.Response:
    return httpx.Response(status, json=payload)


@pytest.mark.anyio
async def test_gemini_local_token_estimate_skips_remote_count_tokens():
    methods: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit(":", 1)[-1]
        methods.append(method)
        return _json_response(
            {
                "modelVersion": "gemini-3.6-flash",
                "usageMetadata": {"promptTokenCount": 42, "candidatesTokenCount": 7},
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {"parts": [{"text": '{"ok": true}'}]},
                    }
                ],
            }
        )

    provider = Gemini(
        "test-key",
        "gemini-3.6-flash",
        transport=httpx.MockTransport(handler),
        local_token_estimate=True,
    )
    try:
        budget = TurnBudget(remaining_ms=5000, input_limit=2000, output_limit=100)
        result = await provider.generate("Return ok=true.", {"msg": "xin chào"}, Probe, budget)
        assert result.ok is True
        assert methods == ["generateContent"]
        assert budget.input_used == 42
        assert budget.output_used == 7
    finally:
        await provider.close()


@pytest.mark.anyio
async def test_gemini_local_token_estimate_still_enforces_input_budget_fail_closed():
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return _json_response({})

    provider = Gemini(
        "test-key",
        "gemini-3.6-flash",
        transport=httpx.MockTransport(handler),
        local_token_estimate=True,
    )
    try:
        tiny_budget = TurnBudget(remaining_ms=5000, input_limit=5, output_limit=100)
        with pytest.raises(DependencyError) as exc:
            await provider.generate(
                "Long system prompt " * 20, {"msg": "x" * 100}, Probe, tiny_budget
            )
        assert exc.value.code == "BUDGET_EXCEEDED"
        assert called is False
    finally:
        await provider.close()


@pytest.mark.anyio
async def test_faq_cache_reuses_verified_public_answer_and_skips_contextual_queries(monkeypatch):
    now = [100.0]
    cache = FaqResponseCache(ttl_s=300.0, max_entries=16, clock=lambda: now[0])

    provider = SimpleNamespace(
        generate=AsyncMock(return_value=Intent(intent="faq", query="giờ nhận phòng"))
    )
    index = SimpleNamespace(
        snapshot_id="snap-1",
        validate=lambda today: None,
        search=lambda q, today: [],
    )
    gate = SimpleNamespace(catalog=SimpleNamespace(expected_hash="cat-hash-1"))

    verified_calls = 0

    async def fake_verified_faq(
        verification_gate, prov, payload, evidence, query, budget, r_index, mode, cfg
    ):
        nonlocal verified_calls
        verified_calls += 1
        return {
            "requestId": payload.requestId,
            "conversationId": str(payload.conversationId),
            "turnId": str(payload.turnId),
            "kind": "final",
            "continuationId": None,
            "toolCalls": [],
            "final": {
                "status": "answered",
                "answer": "[Azure Bay] Nhận phòng từ 14:00, trả phòng trước 12:00.",
                "missingFields": [],
                "citations": [{"citationId": "c1", "title": "POL-02", "sectionId": "POL-02-U01"}],
                "cards": [],
                "actions": [],
                "corpusMode": mode,
            },
            "evidence": [],
            "usage": {
                "toolCallsUsed": 1,
                "brokerBatchesUsed": 0,
                "inputTokensUsed": 120,
                "outputTokensUsed": 35,
            },
        }

    monkeypatch.setattr(
        "app.orchestration.verification.runtime.verified_faq_answer", fake_verified_faq
    )

    faq = Faq(provider, index, "production", verification_gate=gate, faq_cache=cache)

    def make_payload(req_id: str, msg: str, today: date = date(2026, 12, 6)):
        return SimpleNamespace(
            requestId=req_id,
            conversationId="conv-1",
            turnId=f"turn-{req_id}",
            message=msg,
            history=[],
            allowedTools=["search_knowledge"],
            context=SimpleNamespace(today=today),
            budget=SimpleNamespace(
                remainingMs=8000,
                remainingInputTokens=6000,
                remainingOutputTokens=500,
                remainingToolCalls=2,
            ),
        )

    # First call: miss -> runs classifier + verified FAQ gate
    r1 = await faq.run(make_payload("r1", "Giờ nhận phòng là mấy giờ?"))
    assert r1["final"]["status"] == "answered"
    assert verified_calls == 1
    assert provider.generate.await_count == 1

    # Second call with different casing/spacing/punctuation: cache HIT -> 0 LLM calls!
    r2 = await faq.run(make_payload("r2", "  giờ   nhận phòng là mấy giờ?! "))
    assert r2["requestId"] == "r2"
    assert r2["turnId"] == "turn-r2"
    assert r2["final"]["answer"] == r1["final"]["answer"]
    assert r2["usage"]["inputTokensUsed"] == 0
    assert verified_calls == 1
    assert provider.generate.await_count == 1

    # Date rollover invalidates cache key automatically
    r3 = await faq.run(make_payload("r3", "Giờ nhận phòng là mấy giờ?", today=date(2026, 12, 7)))
    assert r3["final"]["status"] == "answered"
    assert verified_calls == 2

    # TTL expiration invalidates cache
    now[0] += 301.0
    r4 = await faq.run(make_payload("r4", "Giờ nhận phòng là mấy giờ?", today=date(2026, 12, 7)))
    assert r4["final"]["status"] == "answered"
    assert verified_calls == 3

    # Personal / booking / dynamic query is NEVER cached
    assert faq._faq_cache_key(make_payload("r5", "Xem đơn đặt phòng của tôi")) is None
    assert faq._faq_cache_key(make_payload("r6", "Tìm phòng trống ngày mai")) is None
