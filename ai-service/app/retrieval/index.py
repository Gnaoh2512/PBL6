"""Immutable local FTS5 search. Approval and source checks are repeated before each query."""

import json
import re
import sqlite3
import unicodedata
from contextlib import closing
from datetime import date
from pathlib import Path

from app.diagnostics import Category, Operation, Phase, step
from app.ingestion.snapshot import ALGORITHM, ROOT, digest, document, normalize, sources_for
from app.providers.contracts import DependencyError, Evidence

# Filter Vietnamese glue words BEFORE diacritic stripping so accented domain nouns
# like "chó" (dog) are never deleted by the preposition "cho" (for/give).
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
        "duoc",
        "được",
        "dc",
        "đc",
        "bạn",
        "ạ",
        "nhé",
    }
)
_ACCENTED_PET_RE = re.compile(r"(?<!\w)(?:chó|mèo)(?!\w)")
_CHECKIN_SYNONYM_RE = re.compile(r"(?<!\w)check[\s-]?in(?!\w)")
_CHECKOUT_SYNONYM_RE = re.compile(r"(?<!\w)check[\s-]?out(?!\w)")
_MAT_PHI_RE = re.compile(r"(?<!\w)mất\s+phí(?!\w)")
_HUY_PHONG_RE = re.compile(r"(?<!\w)hủy\s+phòng(?!\w)")
_EARLY_CHECKIN_RE = re.compile(r"(?<!\w)nhận\s+phòng\s+sớm(?!\w)")
_LATE_CHECKOUT_RE = re.compile(r"(?<!\w)trả\s+phòng\s+muộn(?!\w)")


def _extract_query_tokens(query: str) -> list[str]:
    nfc_lower = unicodedata.normalize("NFC", query).casefold()
    nfc_lower = re.sub(r"\bwi[ -]?fi\b", "wifi", nfc_lower)
    # Canonicalize common spoken/English hotel terms before tokenization so
    # "check in" doesn't spuriously match English "In-room" / "CHECKED_IN",
    # "chó"/"mèo" maps cleanly to "thú cưng" instead of colliding with preposition "cho",
    # and "hủy phòng mất phí" doesn't collide with "mật khẩu" via folded "mat".
    nfc_lower = _CHECKIN_SYNONYM_RE.sub("nhận phòng", nfc_lower)
    nfc_lower = _CHECKOUT_SYNONYM_RE.sub("trả phòng", nfc_lower)
    nfc_lower = _ACCENTED_PET_RE.sub("thú cưng", nfc_lower)
    nfc_lower = _MAT_PHI_RE.sub("phí", nfc_lower)
    nfc_lower = _HUY_PHONG_RE.sub("hủy đặt phòng", nfc_lower)
    nfc_lower = _EARLY_CHECKIN_RE.sub("nhận phòng nhận sớm phí nhận sớm", nfc_lower)
    nfc_lower = _LATE_CHECKOUT_RE.sub("trả phòng trả muộn phí trả muộn", nfc_lower)
    raw_tokens = re.findall(r"[^\W_]+", nfc_lower)
    ordered: list[str] = []
    for raw in raw_tokens:
        if raw in _VN_STOPWORDS_RAW:
            continue
        folded = normalize(raw)
        for part in re.findall(r"[a-z0-9]+", folded):
            ordered.append(part)
    return ordered[:64]


class KnowledgeIndex:
    def __init__(
        self,
        path: Path,
        mode: str,
        today: date,
        root: Path = ROOT,
        *,
        source_pack: str = "d1_fixture",
    ):
        self.path, self.mode, self.root = path.resolve(), mode, root.resolve()
        self.source_pack = source_pack
        self.snapshot_id = self.path.name
        self.validate(today)

    def validate(self, today: date):
        with step(Phase.INDEX, operation=Operation.INDEX_VALIDATE):
            self._validate(today)

    def _validate(self, today):
        try:
            allowed = sources_for(self.mode, self.source_pack)
            expected = (self.root / ".local/assistant-index" / self.mode).resolve()
            if self.path.parent != expected or not re.fullmatch(r"[a-f0-9]{64}", self.snapshot_id):
                raise ValueError()
            manifest = json.loads((self.path / "manifest.json").read_text(encoding="utf8"))
            identity = {
                key: value
                for key, value in manifest.items()
                if key not in {"snapshotId", "databaseChecksum"}
            }
            if (
                digest(json.dumps(identity, sort_keys=True).encode()) != self.snapshot_id
                or identity.get("format") != 1
                or identity.get("algorithm") != ALGORITHM
            ):
                raise ValueError()
            if manifest["corpusMode"] != self.mode or manifest["snapshotId"] != self.snapshot_id:
                raise ValueError()
            if set(manifest["sources"]) != set(allowed):
                raise ValueError()
            for name, sha in manifest["sources"].items():
                if (
                    document(self.root, name, self.mode, today, source_pack=self.source_pack)[2]
                    != sha
                ):
                    raise ValueError()
            if digest((self.path / "index.sqlite").read_bytes()) != manifest["databaseChecksum"]:
                raise ValueError()
        except OSError:
            raise DependencyError(diagnostic_category=Category.INDEX_IO) from None
        except (KeyError, TypeError, ValueError):
            raise DependencyError(diagnostic_category=Category.INDEX_VALIDATION) from None

    def search(
        self, query: str, today: date, top_k: int = 3, category: str | None = None
    ) -> list[Evidence]:
        with step(Phase.INDEX, operation=Operation.RETRIEVAL):
            return self._search(query, today, top_k, category)

    def _search(self, query, today, top_k, category):
        self.validate(today)
        ordered = _extract_query_tokens(query)
        if not ordered:
            return []
        unigrams = list(dict.fromkeys(ordered))
        bigrams = list(
            dict.fromkeys(
                f"{ordered[i]} {ordered[i + 1]}"
                for i in range(len(ordered) - 1)
                if ordered[i] != ordered[i + 1]
            )
        )[:48]
        expression = " OR ".join([*(f'"{t}"' for t in unigrams), *(f'"{p}"' for p in bigrams)])
        try:
            with closing(
                sqlite3.connect((self.path / "index.sqlite").as_uri() + "?mode=ro", uri=True)
            ) as db:
                rows = db.execute(
                    "SELECT bm25(chunks), metadata FROM chunks WHERE chunks MATCH ? "
                    "ORDER BY bm25(chunks), rowid LIMIT 32",
                    (expression,),
                ).fetchall()
            query_terms = set(unigrams)
            query_bigrams = set(bigrams)
            scored: list[tuple[float, int, Evidence]] = []
            for rank_idx, (bm25_score, text) in enumerate(rows):
                data = json.loads(text)
                group = data.pop("category")
                if category is not None and group != category:
                    continue
                ev = Evidence.model_validate(data)
                norm_title = normalize(ev.title)
                norm_body = normalize(ev.excerpt)
                title_terms = set(re.findall(r"[a-z0-9]+", norm_title))
                body_terms = set(re.findall(r"[a-z0-9]+", norm_body))
                combined_text = f"{norm_title} {norm_body}"
                total_hits = len(query_terms & (title_terms | body_terms))
                title_hits = len(query_terms & title_terms)
                bigram_hits = sum(1 for bg in query_bigrams if bg in combined_text)
                # Lower score is better (SQLite bm25 is negative): reward distinct query-term
                # coverage, phrase matches, and title alignment without dropping exact rare hits.
                adjusted = (
                    float(bm25_score)
                    - (2.0 * total_hits)
                    - (1.2 * title_hits)
                    - (1.0 * bigram_hits)
                )
                scored.append((adjusted, rank_idx, ev))
            scored.sort(key=lambda item: (item[0], item[1]))
            limit = min(3, max(1, top_k))
            return [ev for _, _, ev in scored[:limit]]
        except sqlite3.Error:
            raise DependencyError(diagnostic_category=Category.INDEX_QUERY) from None
        except (ValueError, KeyError, TypeError):
            raise DependencyError(diagnostic_category=Category.INDEX_VALIDATION) from None
