"""Strict internal schemas for admin-managed DOCX knowledge endpoints."""

from typing import Literal

from pydantic import Field

from app.schemas.turn import StrictModel, WireDate


class DocxPreviewRequest(StrictModel):
    fileName: str = Field(min_length=1, max_length=255)
    title: str = Field(default="Tài liệu khách sạn", min_length=1, max_length=256)
    version: str = Field(default="1.0.0", min_length=1, max_length=64)
    documentId: str = Field(
        default="preview",
        pattern=r"^[A-Za-z0-9_-]{1,128}$",
    )
    contentBase64: str = Field(min_length=1, max_length=7_500_000)


class UpsertKnowledgeDocumentRequest(StrictModel):
    documentId: str = Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")
    title: str = Field(min_length=1, max_length=256)
    category: Literal["policy", "procedure", "faq", "service", "general"] = "policy"
    version: str = Field(min_length=1, max_length=64)
    sourceRef: str = Field(min_length=1, max_length=256)
    effectiveFrom: WireDate
    effectiveTo: WireDate | None = None
    audience: Literal["guest", "internal"] = "guest"
    approvedBy: str = Field(min_length=1, max_length=256)
    fileName: str = Field(min_length=1, max_length=255)
    contentBase64: str = Field(min_length=1, max_length=7_500_000)


class SyncKnowledgeDocumentsRequest(StrictModel):
    documents: list[UpsertKnowledgeDocumentRequest] = Field(max_length=100)
