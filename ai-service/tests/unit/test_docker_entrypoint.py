"""Unit tests for the Railway/Docker build-time catalog builder and runtime entrypoint."""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("docker_entrypoint", ROOT / "docker-entrypoint.py")
ENTRYPOINT = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(ENTRYPOINT)


def _sample_metadata(tmp_path: Path) -> Path:
    path = tmp_path / "build-release.json"
    path.write_text(
        json.dumps(
            {
                "mode": "production",
                "retrieval_mode": "bm25",
                "release": "azure-bay-production-2026-12-02-v1",
                "snapshot_id": "a" * 64,
                "snapshot_path": f".local/assistant-index/production/{'a' * 64}",
                "catalog_path": ".local/grounding/production/azure-bay-production-2026-12-02-v1/catalog.json",
                "catalog_sha256": "b" * 64,
                "sources_path": ".local/grounding/production/azure-bay-production-2026-12-02-v1/sources.json",
                "sources_sha256": "c" * 64,
                "authorities": ["user-azure-bay"],
            }
        ),
        encoding="utf-8",
    )
    return path


def test_apply_release_defaults_populates_bm25_env_when_unset(tmp_path):
    meta = _sample_metadata(tmp_path)
    resolved = ENTRYPOINT.apply_release_defaults({"GEMINI_API_KEY": "secret"}, metadata_path=meta)

    assert resolved["AI_CORPUS_MODE"] == "production"
    assert resolved["AI_RETRIEVAL_MODE"] == "bm25"
    assert resolved["AI_INDEX_PATH"].endswith("a" * 64)
    grounding = json.loads(resolved["AI_GROUNDING"])
    assert grounding["catalog_sha256"] == "b" * 64
    assert grounding["sources_sha256"] == "c" * 64
    assert grounding["authorities"] == ["user-azure-bay"]
    assert grounding["proposal_mode"] == "fact_selection"


def test_apply_release_defaults_preserves_explicit_overrides_and_hybrid_mode(tmp_path):
    meta = _sample_metadata(tmp_path)
    custom = ENTRYPOINT.apply_release_defaults(
        {"AI_INDEX_PATH": ".local/custom/snap", "AI_GROUNDING": '{"custom":true}'},
        metadata_path=meta,
    )
    assert custom["AI_INDEX_PATH"] == ".local/custom/snap"
    assert custom["AI_GROUNDING"] == '{"custom":true}'

    hybrid = ENTRYPOINT.apply_release_defaults({"AI_RETRIEVAL_MODE": "hybrid"}, metadata_path=meta)
    assert "AI_INDEX_PATH" not in hybrid
    assert "AI_GROUNDING" not in hybrid


def test_build_uvicorn_args_uses_factory_and_railway_port():
    args = ENTRYPOINT.build_uvicorn_args({"PORT": "9123"})
    assert "app.main:create_app" in args
    assert "--factory" in args
    assert "--host" in args and "0.0.0.0" in args
    assert "--port" in args and "9123" in args
