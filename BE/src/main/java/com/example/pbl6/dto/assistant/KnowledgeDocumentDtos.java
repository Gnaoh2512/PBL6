package com.example.pbl6.dto.assistant;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class KnowledgeDocumentDtos {

    private KnowledgeDocumentDtos() {
    }

    public record ChunkPreview(
            String sectionId,
            String heading,
            String excerpt,
            int charCount,
            String chunkId
    ) {}

    public record DocumentSummary(
            Long documentId,
            String docCode,
            String title,
            String category,
            String version,
            String audience,
            String status,
            String description,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            String originalFileName,
            Long fileSizeBytes,
            String contentSha256,
            Integer chunkCount,
            Integer totalChars,
            String aiSyncStatus,
            LocalDateTime aiSyncedAt,
            String aiSyncError,
            String createdByName,
            String approvedBy,
            LocalDateTime publishedAt,
            LocalDateTime createdAt,
            LocalDateTime updatedAt
    ) {}

    public record DocumentDetail(
            DocumentSummary document,
            List<ChunkPreview> chunks
    ) {}

    public record AiStatus(
            boolean configured,
            boolean reachable,
            String corpusMode,
            int indexedDocumentCount,
            int indexedChunkCount,
            String revision,
            String message
    ) {}

    public record OverviewStats(
            long totalDocuments,
            long publishedDocuments,
            long draftDocuments,
            long archivedDocuments,
            long totalPublishedChunks
    ) {}

    public record OverviewResponse(
            OverviewStats stats,
            AiStatus aiStatus,
            List<DocumentSummary> documents
    ) {}

    public record SyncAllResponse(
            int totalPublished,
            int syncedCount,
            String revision,
            String message
    ) {}
}
