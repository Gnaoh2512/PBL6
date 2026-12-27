"""Thread-safe dynamic DOCX knowledge store backed by SQLite FTS5.

Supports instant hot-reload (upsert/delete/sync) triggered by Spring Admin APIs
without restarting ai-service or touching the static verified core snapshot.
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import threading
import unicodedata
from contextlib import closing
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from app.ingestion.docx_parser import DocxChunk, parse_docx
from app.ingestion.snapshot import ROOT, normalize
from app.providers.contracts import Evidence

_VN_STOPWORDS_RAW = frozenset(
    {
        "co",
        "có",
        "khong",
        "không",
        "ko",
        "k",
        "la",
        "là",
        "gi",
        "gì",
        "toi",
        "tôi",
        "cho",
        "hoi",
        "hỏi",
        "cua",
        "của",
        "va",
        "và",
        "the",
        "thế",
        "nao",
        "nào",
        "o",
        "ở",
        "may",
        "mấy",
        "bao",
        "nhieu",
        "nhiêu",
        "thi",
        "thì",
        "phai",
        "phải",
        "luc",
        "lúc",
        "nhu",
        "như",
        "ra",
        "sao",
        "duoc",
        "được",
        "dc",
        "đc",
        "khach",
        "khách",
        "san",
        "sạn",
        "ben",
        "bên",
        "minh",
        "mình",
        "em",
        "anh",
        "chi",
        "chị",
        "bạn",
        "ạ",
        "nhé",
        "cac",
        "các",
        "nhung",
        "những",
        "mot",
        "một",
        "de",
        "để",
        "khi",
        "neu",
        "nếu",
        "ve",
        "về",
    }
)


def _vietnam_now_iso() -> str:
    return datetime.now(timezone(timedelta(hours=7))).isoformat(timespec="seconds")


def _fts_expression(query: str) -> str | None:
    nfc_lower = unicodedata.normalize("NFC", query).casefold()
    nfc_lower = re.sub(r"\bwi[ -]?fi\b", "wifi", nfc_lower)
    ordered: list[str] = []
    for raw in re.findall(r"[^\W_]+", nfc_lower):
        if raw in _VN_STOPWORDS_RAW:
            continue
        for token in re.findall(r"[a-z0-9]+", normalize(raw)):
            if len(token) >= 2:
                ordered.append(token)
    ordered = ordered[:64]
    if not ordered:
        # Fall back to all alphanumeric tokens if every token was a stopword (e.g. short acronyms).
        ordered = re.findall(r"[a-z0-9]+", normalize(query))[:64]
    if not ordered:
        return None
    unigrams = list(dict.fromkeys(ordered))
    bigrams = list(
        dict.fromkeys(
            f"{ordered[i]} {ordered[i + 1]}"
            for i in range(len(ordered) - 1)
            if ordered[i] != ordered[i + 1]
        )
    )[:48]
    return " OR ".join([*(f'"{t}"' for t in unigrams), *(f'"{p}"' for p in bigrams)])


@dataclass(frozen=True)
class DynamicDocumentMeta:
    document_id: str
    title: str
    category: str
    version: str
    source_ref: str
    effective_from: date
    effective_to: date | None
    audience: str  # "guest" | "internal"
    approved_by: str
    file_name: str


class DynamicKnowledgeStore:
    """Persistent, thread-safe FTS5 index for admin-uploaded DOCX policies."""

    def __init__(self, directory: Path | None = None, *, mode: str = "production"):
        self.mode = mode
        self.directory = (
            directory.resolve()
            if directory is not None
            else (ROOT / ".local/dynamic-knowledge" / mode).resolve()
        )
        self.db_path = self.directory / "dynamic.sqlite"
        self._lock = threading.RLock()
        self._ensure_schema()

    def _connect(self) -> sqlite3.Connection:
        self.directory.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _ensure_schema(self) -> None:
        with self._lock, closing(self._connect()) as db:
            db.executescript(
                """
                CREATE TABLE IF NOT EXISTS meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS documents (
                    document_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL,
                    version TEXT NOT NULL,
                    source_ref TEXT NOT NULL,
                    effective_from TEXT NOT NULL,
                    effective_to TEXT,
                    audience TEXT NOT NULL,
                    approved_by TEXT NOT NULL,
                    file_name TEXT NOT NULL,
                    sha256 TEXT NOT NULL,
                    chunk_count INTEGER NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE VIRTUAL TABLE IF NOT EXISTS chunks USING fts5(
                    search,
                    document_id UNINDEXED,
                    audience UNINDEXED,
                    effective_from UNINDEXED,
                    effective_to UNINDEXED,
                    category UNINDEXED,
                    metadata UNINDEXED
                );
                INSERT OR IGNORE INTO meta(key, value) VALUES ('revision', '0');
                """
            )
            db.commit()

    def _bump_revision(self, db: sqlite3.Connection) -> str:
        row = db.execute("SELECT value FROM meta WHERE key = 'revision'").fetchone()
        current = int(row["value"]) if row else 0
        next_rev = str(current + 1)
        db.execute(
            "INSERT INTO meta(key, value) VALUES ('revision', ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (next_rev,),
        )
        return next_rev

    @property
    def revision(self) -> str:
        with self._lock, closing(self._connect()) as db:
            row = db.execute("SELECT value FROM meta WHERE key = 'revision'").fetchone()
            return str(row["value"]) if row else "0"

    def upsert_docx(self, meta: DynamicDocumentMeta, raw_bytes: bytes) -> dict:
        """Parse a DOCX file and atomically replace its chunks in the FTS5 store."""
        parsed = parse_docx(
            raw_bytes,
            document_id=meta.document_id,
            title=meta.title,
            version=meta.version,
        )
        updated_at = _vietnam_now_iso()
        with self._lock, closing(self._connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                db.execute("DELETE FROM chunks WHERE document_id = ?", (meta.document_id,))
                db.execute(
                    """
                    INSERT INTO documents (
                        document_id, title, category, version, source_ref,
                        effective_from, effective_to, audience, approved_by,
                        file_name, sha256, chunk_count, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(document_id) DO UPDATE SET
                        title = excluded.title,
                        category = excluded.category,
                        version = excluded.version,
                        source_ref = excluded.source_ref,
                        effective_from = excluded.effective_from,
                        effective_to = excluded.effective_to,
                        audience = excluded.audience,
                        approved_by = excluded.approved_by,
                        file_name = excluded.file_name,
                        sha256 = excluded.sha256,
                        chunk_count = excluded.chunk_count,
                        updated_at = excluded.updated_at
                    """,
                    (
                        meta.document_id,
                        meta.title,
                        meta.category,
                        meta.version,
                        meta.source_ref,
                        meta.effective_from.isoformat(),
                        meta.effective_to.isoformat() if meta.effective_to else None,
                        meta.audience,
                        meta.approved_by,
                        meta.file_name,
                        parsed.sha256,
                        len(parsed.chunks),
                        updated_at,
                    ),
                )
                self._insert_chunks(db, meta, parsed.chunks)
                rev = self._bump_revision(db)
                db.commit()
            except Exception:
                db.rollback()
                raise

        return {
            "documentId": meta.document_id,
            "sha256": parsed.sha256,
            "chunkCount": len(parsed.chunks),
            "totalChars": parsed.total_chars,
            "revision": rev,
            "updatedAt": updated_at,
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

    def _insert_chunks(
        self,
        db: sqlite3.Connection,
        meta: DynamicDocumentMeta,
        chunks: tuple[DocxChunk, ...],
    ) -> None:
        eff_from = meta.effective_from.isoformat()
        eff_to = meta.effective_to.isoformat() if meta.effective_to else ""
        for chunk in chunks:
            evidence_row = {
                "citationId": chunk.chunk_id,
                "documentId": meta.document_id,
                "version": meta.version,
                "chunkId": chunk.chunk_id,
                "sectionId": chunk.section_id,
                "title": meta.title,
                "sourceRef": meta.source_ref,
                "excerpt": chunk.excerpt,
                "corpusMode": self.mode,
            }
            # Validate strictly against runtime Evidence contract before persisting.
            validated = Evidence.model_validate(evidence_row)
            searchable = normalize(f"{meta.title}\n{chunk.heading}\n{chunk.excerpt}")
            db.execute(
                """
                INSERT INTO chunks(
                    search, document_id, audience, effective_from, effective_to, category, metadata
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    searchable,
                    meta.document_id,
                    meta.audience,
                    eff_from,
                    eff_to,
                    meta.category,
                    json.dumps(validated.model_dump(mode="json"), ensure_ascii=False),
                ),
            )

    def delete_document(self, document_id: str) -> dict:
        with self._lock, closing(self._connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                cur = db.execute("DELETE FROM documents WHERE document_id = ?", (document_id,))
                db.execute("DELETE FROM chunks WHERE document_id = ?", (document_id,))
                rev = self._bump_revision(db)
                db.commit()
                return {
                    "documentId": document_id,
                    "deleted": cur.rowcount > 0,
                    "revision": rev,
                }
            except Exception:
                db.rollback()
                raise

    def replace_all(self, entries: list[tuple[DynamicDocumentMeta, bytes]]) -> dict:
        """Atomically reconcile the store with the full authoritative list from Spring."""
        parsed_entries = [
            (
                meta,
                parse_docx(
                    raw,
                    document_id=meta.document_id,
                    title=meta.title,
                    version=meta.version,
                ),
            )
            for meta, raw in entries
        ]
        updated_at = _vietnam_now_iso()
        with self._lock, closing(self._connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                db.execute("DELETE FROM chunks")
                db.execute("DELETE FROM documents")
                total_chunks = 0
                for meta, parsed in parsed_entries:
                    db.execute(
                        """
                        INSERT INTO documents (
                            document_id, title, category, version, source_ref,
                            effective_from, effective_to, audience, approved_by,
                            file_name, sha256, chunk_count, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            meta.document_id,
                            meta.title,
                            meta.category,
                            meta.version,
                            meta.source_ref,
                            meta.effective_from.isoformat(),
                            meta.effective_to.isoformat() if meta.effective_to else None,
                            meta.audience,
                            meta.approved_by,
                            meta.file_name,
                            parsed.sha256,
                            len(parsed.chunks),
                            updated_at,
                        ),
                    )
                    self._insert_chunks(db, meta, parsed.chunks)
                    total_chunks += len(parsed.chunks)
                rev = self._bump_revision(db)
                db.commit()
            except Exception:
                db.rollback()
                raise
        return {
            "corpusMode": self.mode,
            "documentCount": len(parsed_entries),
            "chunkCount": total_chunks,
            "revision": rev,
            "updatedAt": updated_at,
        }

    def status(self) -> dict:
        with self._lock, closing(self._connect()) as db:
            rev_row = db.execute("SELECT value FROM meta WHERE key = 'revision'").fetchone()
            docs = db.execute(
                """
                SELECT document_id, title, category, version, audience,
                       effective_from, effective_to, file_name, sha256, chunk_count, updated_at
                FROM documents
                ORDER BY updated_at DESC, document_id ASC
                """
            ).fetchall()
            total_chunks = sum(int(row["chunk_count"]) for row in docs)
            return {
                "corpusMode": self.mode,
                "documentCount": len(docs),
                "chunkCount": total_chunks,
                "revision": str(rev_row["value"]) if rev_row else "0",
                "documents": [
                    {
                        "documentId": row["document_id"],
                        "title": row["title"],
                        "category": row["category"],
                        "version": row["version"],
                        "audience": row["audience"],
                        "effectiveFrom": row["effective_from"],
                        "effectiveTo": row["effective_to"],
                        "fileName": row["file_name"],
                        "sha256": row["sha256"],
                        "chunkCount": int(row["chunk_count"]),
                        "updatedAt": row["updated_at"],
                    }
                    for row in docs
                ],
            }

    def has_guest_documents(self, today: date) -> bool:
        today_iso = today.isoformat()
        with self._lock, closing(self._connect()) as db:
            row = db.execute(
                """
                SELECT 1 FROM documents
                WHERE audience = 'guest'
                  AND effective_from <= ?
                  AND (effective_to IS NULL OR effective_to = '' OR effective_to >= ?)
                LIMIT 1
                """,
                (today_iso, today_iso),
            ).fetchone()
            return row is not None

    def guest_document_titles(self, today: date, *, limit: int = 10) -> list[str]:
        """Return titles of active guest-facing dynamic DOCX docs for intent-routing awareness."""
        today_iso = today.isoformat()
        capped = max(1, min(int(limit), 20))
        with self._lock, closing(self._connect()) as db:
            rows = db.execute(
                """
                SELECT title FROM documents
                WHERE audience = 'guest'
                  AND effective_from <= ?
                  AND (effective_to IS NULL OR effective_to = '' OR effective_to >= ?)
                ORDER BY updated_at DESC, document_id ASC
                LIMIT ?
                """,
                (today_iso, today_iso, capped),
            ).fetchall()
            return [str(row["title"]).strip()[:120] for row in rows if str(row["title"]).strip()]

    def search(
        self,
        query: str,
        today: date,
        *,
        top_k: int = 3,
        audience: str = "guest",
        category: str | None = None,
    ) -> list[Evidence]:
        """Search active dynamic DOCX chunks using normalized Vietnamese FTS5 BM25."""
        if not isinstance(query, str) or not query.strip():
            return []
        expression = _fts_expression(query[:2000])
        if not expression:
            return []
        today_iso = today.isoformat()
        limit = max(1, min(int(top_k), 3))
        with self._lock, closing(self._connect()) as db:
            rows = db.execute(
                """
                SELECT metadata, audience, effective_from, effective_to, category
                FROM chunks
                WHERE chunks MATCH ?
                ORDER BY bm25(chunks), rowid
                LIMIT 24
                """,
                (expression,),
            ).fetchall()

        results: list[Evidence] = []
        seen_ids: set[str] = set()
        for row in rows:
            if row["audience"] != audience:
                continue
            eff_from = row["effective_from"] or ""
            eff_to = row["effective_to"] or ""
            if eff_from and eff_from > today_iso:
                continue
            if eff_to and eff_to < today_iso:
                continue
            if category is not None and row["category"] != category:
                continue
            evidence = Evidence.model_validate_json(row["metadata"])
            if evidence.corpusMode != self.mode or evidence.citationId in seen_ids:
                continue
            seen_ids.add(evidence.citationId)
            results.append(evidence)
            if len(results) >= limit:
                break
        return results

    def digest_state(self) -> str:
        return hashlib.sha256(f"{self.mode}:{self.revision}".encode()).hexdigest()[:16]
