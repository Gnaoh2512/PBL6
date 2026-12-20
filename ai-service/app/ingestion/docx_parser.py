"""Pure-stdlib, hardened DOCX extractor and smart Vietnamese section chunker.

Parses Office Open XML (`word/document.xml`) without third-party dependencies,
preserving headings, numbered procedure steps, bullet lists, and Markdown tables.
"""

from __future__ import annotations

import hashlib
import io
import re
import unicodedata
import zipfile
from dataclasses import dataclass
from xml.etree import ElementTree as ET

MAX_DOCX_BYTES = 5 * 1024 * 1024  # 5 MiB raw archive limit
MAX_XML_BYTES = 10 * 1024 * 1024  # 10 MiB decompressed document.xml cap (ZIP-bomb guard)
MAX_ZIP_ENTRIES = 512
DEFAULT_MAX_CHUNK_CHARS = 1800  # Strictly below Spring Evidence excerpt cap (2000)
MAX_CHUNKS_PER_DOCUMENT = 256

_W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
_W = f"{{{_W_NS}}}"

# Recognize Vietnamese / English structural headings even when authors use manual bold/numbering.
_MAJOR_HEADING_RE = re.compile(
    r"^(?:"
    r"(?:chương|phần|điều|mục|quy\s+trình|chính\s+sách|quy\s+định)\s+[0-9ivxlcdm]+[\s.:–-]|"
    r"[ivxlcdm]+\.\s+\S|"
    r"\d+(?:\.\d+)?\.\s+\S"
    r")",
    re.IGNORECASE,
)
_SUB_HEADING_RE = re.compile(
    r"^(?:bước\s+\d+[\s.:–-]|[a-z]\)\s+\S|\d+\.\d+\.\d+\s+\S)",
    re.IGNORECASE,
)
_HEADING_STYLE_RE = re.compile(r"^(?:heading\s*[1-6]|title|subtitle|tieu\s*de)", re.IGNORECASE)


class DocxParseError(ValueError):
    """Raised when uploaded bytes are not a safe, readable DOCX document."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class ParsedBlock:
    kind: str  # "heading" | "subheading" | "paragraph" | "list_item" | "table"
    text: str


@dataclass(frozen=True)
class DocxChunk:
    section_id: str
    heading: str
    excerpt: str
    char_count: int
    chunk_id: str


@dataclass(frozen=True)
class ParsedDocx:
    sha256: str
    blocks: tuple[ParsedBlock, ...]
    chunks: tuple[DocxChunk, ...]
    total_chars: int


def _clean_line(text: str) -> str:
    text = unicodedata.normalize("NFC", text)
    text = text.replace("\u00a0", " ").replace("\r", "")
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def _extract_paragraph_text(p_elem: ET.Element) -> str:
    parts: list[str] = []
    for node in p_elem.iter():
        tag = node.tag
        if tag == f"{_W}t" and node.text:
            parts.append(node.text)
        elif tag == f"{_W}tab":
            parts.append(" ")
        elif tag in (f"{_W}br", f"{_W}cr"):
            parts.append("\n")
    joined = "".join(parts)
    lines = [_clean_line(line) for line in joined.split("\n")]
    return "\n".join(line for line in lines if line)


def _is_fully_bold_paragraph(p_elem: ET.Element) -> bool:
    """Detect manually bolded heading lines (common in Word docs without Heading styles)."""
    text_runs = 0
    bold_runs = 0
    for run in p_elem.findall(f".//{_W}r"):
        run_text = "".join(t.text or "" for t in run.findall(f"{_W}t")).strip()
        if not run_text:
            continue
        text_runs += 1
        rpr = run.find(f"{_W}rPr")
        if rpr is not None:
            b_elem = rpr.find(f"{_W}b")
            if b_elem is not None:
                val = (b_elem.attrib.get(f"{_W}val") or "true").strip().lower()
                if val not in {"0", "false", "off"}:
                    bold_runs += 1
    return text_runs > 0 and bold_runs == text_runs


def _paragraph_style_name(p_elem: ET.Element) -> str:
    ppr = p_elem.find(f"{_W}pPr")
    if ppr is None:
        return ""
    pstyle = ppr.find(f"{_W}pStyle")
    if pstyle is None:
        return ""
    return (pstyle.attrib.get(f"{_W}val") or "").strip()


def _is_list_paragraph(p_elem: ET.Element) -> bool:
    ppr = p_elem.find(f"{_W}pPr")
    return ppr is not None and ppr.find(f"{_W}numPr") is not None


def _extract_table(tbl_elem: ET.Element) -> str:
    rows: list[list[str]] = []
    for tr in tbl_elem.findall(f"{_W}tr"):
        cells: list[str] = []
        for tc in tr.findall(f"{_W}tc"):
            cell_paras = [_extract_paragraph_text(p) for p in tc.findall(f".//{_W}p")]
            cell_text = " / ".join(p.replace("\n", " ") for p in cell_paras if p).strip()
            cell_text = cell_text.replace("|", "\\|")
            cells.append(cell_text)
        if any(cells):
            rows.append(cells)
    if not rows:
        return ""
    col_count = max(len(r) for r in rows)
    normalized = [r + [""] * (col_count - len(r)) for r in rows]
    lines = ["| " + " | ".join(normalized[0]) + " |"]
    if len(normalized) > 1:
        lines.append("| " + " | ".join("---" for _ in range(col_count)) + " |")
        for row in normalized[1:]:
            lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def extract_blocks(raw_bytes: bytes) -> tuple[str, tuple[ParsedBlock, ...]]:
    """Safely open a DOCX ZIP archive and extract ordered semantic blocks."""
    if not isinstance(raw_bytes, (bytes, bytearray)) or not raw_bytes:
        raise DocxParseError("EMPTY_FILE", "Tệp DOCX trống.")
    data = bytes(raw_bytes)
    if len(data) > MAX_DOCX_BYTES:
        raise DocxParseError("FILE_TOO_LARGE", "Tệp DOCX vượt quá giới hạn 5 MB.")
    if not data.startswith(b"PK\x03\x04"):
        raise DocxParseError("INVALID_DOCX", "Tệp tải lên không đúng định dạng .docx hợp lệ.")

    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise DocxParseError(
            "INVALID_DOCX", "Không thể mở tệp .docx (tệp bị lỗi cấu trúc ZIP)."
        ) from exc

    with archive:
        infos = archive.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise DocxParseError("INVALID_DOCX", "Tệp .docx chứa quá nhiều thành phần bên trong.")
        doc_info = None
        for info in infos:
            normalized_name = info.filename.replace("\\", "/")
            if normalized_name.startswith("/") or ".." in normalized_name.split("/"):
                raise DocxParseError(
                    "INVALID_DOCX", "Tệp .docx chứa đường dẫn nội bộ không an toàn."
                )
            if normalized_name == "word/document.xml":
                doc_info = info
        if doc_info is None:
            raise DocxParseError(
                "INVALID_DOCX", "Tệp .docx không chứa nội dung văn bản (thiếu word/document.xml)."
            )
        if doc_info.file_size > MAX_XML_BYTES:
            raise DocxParseError("FILE_TOO_LARGE", "Nội dung XML bên trong tệp .docx quá lớn.")
        with archive.open(doc_info) as stream:
            xml_bytes = stream.read(MAX_XML_BYTES + 1)
        if len(xml_bytes) > MAX_XML_BYTES:
            raise DocxParseError(
                "FILE_TOO_LARGE", "Nội dung XML bên trong tệp .docx vượt quá giới hạn."
            )

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError as exc:
        raise DocxParseError("INVALID_DOCX", "Không thể phân tích XML của tệp .docx.") from exc

    body = root.find(f"{_W}body")
    if body is None:
        raise DocxParseError("EMPTY_CONTENT", "Tệp .docx không có phần nội dung chính.")

    blocks: list[ParsedBlock] = []
    for child in body:
        if child.tag == f"{_W}p":
            text = _extract_paragraph_text(child)
            if not text:
                continue
            style = _paragraph_style_name(child)
            is_bold = _is_fully_bold_paragraph(child)
            is_list = _is_list_paragraph(child)

            if _HEADING_STYLE_RE.match(style):
                kind = "subheading" if style.lower().endswith(("3", "4", "5", "6")) else "heading"
                blocks.append(ParsedBlock(kind, text))
            elif is_bold and len(text) <= 140 and _SUB_HEADING_RE.match(text):
                blocks.append(ParsedBlock("subheading", text))
            elif (
                is_bold
                and len(text) <= 140
                and (_MAJOR_HEADING_RE.match(text) or text.endswith(":"))
            ):
                blocks.append(ParsedBlock("heading", text))
            elif _SUB_HEADING_RE.match(text) and len(text) <= 120:
                blocks.append(ParsedBlock("subheading", text))
            elif is_list or text.startswith(("-", "•", "*")):
                cleaned = re.sub(r"^[•*]\s*", "- ", text)
                if not cleaned.startswith("- "):
                    cleaned = f"- {cleaned}"
                blocks.append(ParsedBlock("list_item", cleaned))
            else:
                blocks.append(ParsedBlock("paragraph", text))
        elif child.tag == f"{_W}tbl":
            table_md = _extract_table(child)
            if table_md:
                blocks.append(ParsedBlock("table", table_md))

    if not blocks:
        raise DocxParseError(
            "EMPTY_CONTENT",
            "Không tìm thấy nội dung văn bản trong tệp .docx (tệp có thể chỉ chứa hình ảnh).",
        )

    sha256 = hashlib.sha256(data).hexdigest()
    return sha256, tuple(blocks)


def _split_oversized_text(text: str, limit: int) -> list[str]:
    """Split an unusually long single paragraph or table cleanly on line/sentence boundaries."""
    if len(text) <= limit:
        return [text]
    parts: list[str] = []
    current_lines: list[str] = []
    current_len = 0

    for line in text.split("\n"):
        if len(line) > limit:
            if current_lines:
                parts.append("\n".join(current_lines))
                current_lines = []
                current_len = 0
            # Split long single line by sentence or word boundary.
            remaining = line
            while len(remaining) > limit:
                cut = remaining.rfind(". ", 0, limit)
                if cut < limit // 2:
                    cut = remaining.rfind(" ", 0, limit)
                if cut < limit // 3:
                    cut = limit
                else:
                    cut += 1
                parts.append(remaining[:cut].strip())
                remaining = remaining[cut:].strip()
            if remaining:
                current_lines = [remaining]
                current_len = len(remaining)
            continue

        added = len(line) + (1 if current_lines else 0)
        if current_lines and current_len + added > limit:
            parts.append("\n".join(current_lines))
            current_lines = [line]
            current_len = len(line)
        else:
            current_lines.append(line)
            current_len += added

    if current_lines:
        parts.append("\n".join(current_lines))
    return [p for p in parts if p]


def chunk_blocks(
    blocks: tuple[ParsedBlock, ...],
    *,
    document_id: str,
    title: str,
    version: str,
    max_chars: int = DEFAULT_MAX_CHUNK_CHARS,
) -> tuple[DocxChunk, ...]:
    """Group semantic blocks into complete, context-preserving sections <= max_chars."""
    safe_limit = max(400, min(int(max_chars), 1950))
    doc_title = _clean_line(title) or "Tài liệu khách sạn"

    # First pass: group blocks into logical sections separated by top-level headings.
    sections: list[tuple[str, list[ParsedBlock]]] = []
    current_heading = doc_title
    current_items: list[ParsedBlock] = []

    for block in blocks:
        if block.kind == "heading":
            if current_items:
                sections.append((current_heading, current_items))
                current_items = []
            current_heading = block.text
        else:
            current_items.append(block)

    if current_items:
        sections.append((current_heading, current_items))
    elif not sections:
        # Document only had headings without body text; treat headings as content.
        sections.append((doc_title, [ParsedBlock("paragraph", b.text) for b in blocks]))

    chunks: list[DocxChunk] = []
    for sec_idx, (heading, items) in enumerate(sections, start=1):
        header_prefix = (
            f"{doc_title}\n## {heading}"
            if heading.casefold() != doc_title.casefold()
            else f"## {heading}"
        )
        # Keep header reasonably compact so body always has generous space.
        if len(header_prefix) > 320:
            header_prefix = header_prefix[:317].rstrip() + "..."
        body_budget = safe_limit - len(header_prefix) - 2  # "\n\n"

        # Assemble paragraphs into chunks, preferring breaks right before subheadings ("Bước X.").
        section_bodies: list[str] = []
        buf: list[str] = []
        buf_len = 0

        def flush_buf():
            nonlocal buf, buf_len
            if buf:
                section_bodies.append("\n".join(buf))
                buf = []
                buf_len = 0

        for item in items:
            item_text = item.text
            if len(item_text) > body_budget:
                flush_buf()
                for piece in _split_oversized_text(item_text, body_budget):
                    section_bodies.append(piece)
                continue

            sep_len = 1 if buf else 0
            if buf and (buf_len + sep_len + len(item_text) > body_budget):
                flush_buf()
            buf.append(item_text)
            buf_len += (1 if len(buf) > 1 else 0) + len(item_text)

        flush_buf()

        for part_idx, body_text in enumerate(section_bodies, start=1):
            section_id = (
                f"sec-{sec_idx:02d}"
                if len(section_bodies) == 1
                else f"sec-{sec_idx:02d}-p{part_idx}"
            )
            excerpt = f"{header_prefix}\n\n{body_text}".strip()
            if len(excerpt) > 2000:
                excerpt = excerpt[:1997].rstrip() + "..."
            chunk_id = hashlib.sha256(
                f"{document_id}:{version}:{section_id}:{excerpt}".encode("utf-8")
            ).hexdigest()
            chunks.append(
                DocxChunk(
                    section_id=section_id,
                    heading=heading,
                    excerpt=excerpt,
                    char_count=len(excerpt),
                    chunk_id=chunk_id,
                )
            )
            if len(chunks) > MAX_CHUNKS_PER_DOCUMENT:
                raise DocxParseError(
                    "TOO_MANY_CHUNKS",
                    f"Tài liệu quá dài (vượt quá {MAX_CHUNKS_PER_DOCUMENT} đoạn trích). Vui lòng tách thành nhiều tệp nhỏ hơn.",
                )

    return tuple(chunks)


def parse_docx(
    raw_bytes: bytes,
    *,
    document_id: str = "preview",
    title: str = "Tài liệu khách sạn",
    version: str = "1.0.0",
    max_chars: int = DEFAULT_MAX_CHUNK_CHARS,
) -> ParsedDocx:
    """Full pipeline: validate DOCX bytes, extract semantic blocks, and produce chunks."""
    sha256, blocks = extract_blocks(raw_bytes)
    chunks = chunk_blocks(
        blocks,
        document_id=document_id,
        title=title,
        version=version,
        max_chars=max_chars,
    )
    total_chars = sum(c.char_count for c in chunks)
    return ParsedDocx(
        sha256=sha256,
        blocks=blocks,
        chunks=chunks,
        total_chars=total_chars,
    )
