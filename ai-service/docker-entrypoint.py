"""Container build-time catalog builder and Railway/Docker runtime entrypoint.

- `python docker-entrypoint.py --build-release`: builds the immutable production BM25
  snapshot and grounding catalog into `.local/`, writes `.local/build-release.json`, and
  runs the offline verification CLI so broken builds fail fast.
- `python docker-entrypoint.py`: loads build-time BM25 release defaults only when
  `AI_INDEX_PATH`/`AI_GROUNDING` are not explicitly overridden, then execs uvicorn bound
  to `0.0.0.0:${PORT:-8006}`.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RELEASE_METADATA = ROOT / ".local" / "build-release.json"


def build_release_env(metadata: dict[str, str | list[str]]) -> dict[str, str]:
    grounding = {
        "catalog_path": metadata["catalog_path"],
        "catalog_sha256": metadata["catalog_sha256"],
        "sources_path": metadata["sources_path"],
        "sources_sha256": metadata["sources_sha256"],
        "authorities": metadata["authorities"],
        "context_input_tokens": 6000,
        "max_evidence": 3,
        "proposal_mode": "fact_selection",
    }
    return {
        "AI_CORPUS_MODE": "production",
        "AI_RETRIEVAL_MODE": "bm25",
        "AI_INDEX_PATH": str(metadata["snapshot_path"]),
        "AI_GROUNDING": json.dumps(grounding, separators=(",", ":"), ensure_ascii=False),
        "GEMINI_LOCAL_TOKEN_ESTIMATE": "true",
        "AI_FAQ_CACHE_TTL_S": "300",
    }


def apply_release_defaults(
    env: dict[str, str],
    metadata_path: Path = RELEASE_METADATA,
) -> dict[str, str]:
    updated = dict(env)
    if updated.get("AI_RETRIEVAL_MODE", "bm25") != "bm25":
        return updated
    if not metadata_path.is_file():
        return updated
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    for key, value in build_release_env(metadata).items():
        if not updated.get(key):
            updated[key] = value
    return updated


def build_release() -> int:
    sys.path.insert(0, str(ROOT))
    from app.orchestration.verification.artifacts import main as verify_artifacts
    from app.orchestration.verification.catalog import digest
    from tests.evaluation.build_production_catalog import (
        AUTHORITY,
        DEFAULT_RELEASE,
        build_production_catalog,
    )

    data, raw_catalog, raw_sources, snapshot_dir = build_production_catalog(
        retrieval_mode="bm25",
        release=DEFAULT_RELEASE,
    )
    if snapshot_dir is None:
        raise RuntimeError("BM25 snapshot directory was not generated.")

    out_dir = ROOT / ".local" / "grounding" / "production" / DEFAULT_RELEASE
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "catalog.json").write_bytes(raw_catalog)
    (out_dir / "sources.json").write_bytes(raw_sources)

    metadata = {
        "mode": "production",
        "retrieval_mode": "bm25",
        "release": DEFAULT_RELEASE,
        "snapshot_id": data["snapshotId"],
        "snapshot_path": snapshot_dir.relative_to(ROOT).as_posix(),
        "catalog_path": f".local/grounding/production/{DEFAULT_RELEASE}/catalog.json",
        "catalog_sha256": digest(raw_catalog),
        "sources_path": f".local/grounding/production/{DEFAULT_RELEASE}/sources.json",
        "sources_sha256": digest(raw_sources),
        "authorities": [AUTHORITY],
    }
    RELEASE_METADATA.parent.mkdir(parents=True, exist_ok=True)
    RELEASE_METADATA.write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    for key, value in build_release_env(metadata).items():
        os.environ[key] = value

    verify_exit = verify_artifacts()
    if verify_exit != 0:
        return verify_exit
    print(json.dumps(metadata, ensure_ascii=False, indent=2))
    return 0


def build_uvicorn_args(env: dict[str, str]) -> list[str]:
    host = env.get("HOST", "0.0.0.0")
    port = env.get("PORT", "8006")
    return [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:create_app",
        "--factory",
        "--host",
        host,
        "--port",
        port,
    ]


def run_server() -> None:
    resolved = apply_release_defaults(dict(os.environ))
    os.environ.update(resolved)
    args = build_uvicorn_args(os.environ)
    if os.name == "nt":
        raise SystemExit(subprocess.call(args))
    os.execvp(sys.executable, args)


def main() -> int:
    if "--build-release" in sys.argv[1:]:
        return build_release()
    run_server()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
