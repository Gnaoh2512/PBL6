package com.example.pbl6.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "knowledge_document")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeDocument {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "document_id")
    private Long documentId;

    @Column(name = "doc_code", unique = true, nullable = false, length = 128)
    private String docCode;

    @Column(name = "title", nullable = false, length = 256)
    private String title;

    /** policy | procedure | faq | service | general */
    @Column(name = "category", nullable = false, length = 32)
    @Builder.Default
    private String category = "policy";

    @Column(name = "version", nullable = false, length = 64)
    @Builder.Default
    private String version = "1.0.0";

    /** guest | internal */
    @Column(name = "audience", nullable = false, length = 32)
    @Builder.Default
    private String audience = "guest";

    /** DRAFT | PUBLISHED | ARCHIVED */
    @Column(name = "status", nullable = false, length = 32)
    @Builder.Default
    private String status = "DRAFT";

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @Column(name = "effective_to")
    private LocalDate effectiveTo;

    @Column(name = "original_file_name", nullable = false, length = 255)
    private String originalFileName;

    @Column(name = "stored_file_name", nullable = false, length = 255)
    private String storedFileName;

    @Column(name = "file_size_bytes", nullable = false)
    private Long fileSizeBytes;

    @Column(name = "content_sha256", nullable = false, length = 64)
    private String contentSha256;

    @Column(name = "chunk_count", nullable = false)
    @Builder.Default
    private Integer chunkCount = 0;

    @Column(name = "total_chars", nullable = false)
    @Builder.Default
    private Integer totalChars = 0;

    @Column(name = "chunks_json", columnDefinition = "LONGTEXT")
    private String chunksJson;

    /** NOT_SYNCED | SYNCED | PENDING | FAILED */
    @Column(name = "ai_sync_status", nullable = false, length = 32)
    @Builder.Default
    private String aiSyncStatus = "NOT_SYNCED";

    @Column(name = "ai_synced_at")
    private LocalDateTime aiSyncedAt;

    @Column(name = "ai_sync_error", length = 500)
    private String aiSyncError;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private Account createdBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "updated_by")
    private Account updatedBy;

    @Column(name = "approved_by", length = 150)
    private String approvedBy;

    @Column(name = "published_at")
    private LocalDateTime publishedAt;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
