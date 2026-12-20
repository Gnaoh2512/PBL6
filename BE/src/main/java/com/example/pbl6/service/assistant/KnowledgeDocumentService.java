package com.example.pbl6.service.assistant;

import com.example.pbl6.dto.assistant.KnowledgeDocumentDtos.*;
import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.KnowledgeDocument;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.KnowledgeDocumentRepository;
import com.example.pbl6.service.assistant.AssistantKnowledgeClient.AiKnowledgeException;
import com.example.pbl6.service.assistant.AssistantKnowledgeClient.ParseOutcome;
import com.example.pbl6.service.assistant.AssistantKnowledgeClient.SyncOutcome;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class KnowledgeDocumentService {
    private static final Logger log = LoggerFactory.getLogger(KnowledgeDocumentService.class);
    private static final long MAX_DOCX_BYTES = 5L * 1024L * 1024L;
    private static final Set<String> ALLOWED_CATEGORIES = Set.of("policy", "procedure", "faq", "service", "general");
    private static final Set<String> ALLOWED_AUDIENCES = Set.of("guest", "internal");
    private static final DateTimeFormatter CODE_DATE = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final KnowledgeDocumentRepository repository;
    private final AccountRepository accountRepository;
    private final AssistantKnowledgeClient aiClient;
    private final Path storageDir;
    private final ObjectMapper mapper = new ObjectMapper();

    public KnowledgeDocumentService(
            KnowledgeDocumentRepository repository,
            AccountRepository accountRepository,
            AssistantKnowledgeClient aiClient,
            @Value("${assistant.knowledge.storage-dir:.local/knowledge-uploads}") String storageDirPath
    ) {
        this.repository = repository;
        this.accountRepository = accountRepository;
        this.aiClient = aiClient;
        this.storageDir = Paths.get(storageDirPath).toAbsolutePath().normalize();
    }

    @Transactional(readOnly = true)
    public OverviewResponse getOverview(String statusFilter, String categoryFilter, String search) {
        List<KnowledgeDocument> all = repository.findAllByOrderByUpdatedAtDesc();
        long published = 0;
        long draft = 0;
        long archived = 0;
        long publishedChunks = 0;

        for (KnowledgeDocument doc : all) {
            switch (doc.getStatus()) {
                case "PUBLISHED" -> {
                    published++;
                    publishedChunks += doc.getChunkCount() != null ? doc.getChunkCount() : 0;
                }
                case "DRAFT" -> draft++;
                case "ARCHIVED" -> archived++;
                default -> { /* ignore */ }
            }
        }

        String normStatus = statusFilter != null ? statusFilter.trim().toUpperCase(Locale.ROOT) : "";
        String normCategory = categoryFilter != null ? categoryFilter.trim().toLowerCase(Locale.ROOT) : "";
        String normSearch = search != null ? search.trim().toLowerCase(Locale.ROOT) : "";

        List<DocumentSummary> filtered = all.stream()
                .filter(d -> normStatus.isEmpty() || "ALL".equals(normStatus) || normStatus.equalsIgnoreCase(d.getStatus()))
                .filter(d -> normCategory.isEmpty() || "all".equals(normCategory) || normCategory.equalsIgnoreCase(d.getCategory()))
                .filter(d -> normSearch.isEmpty()
                        || containsIgnoreCase(d.getTitle(), normSearch)
                        || containsIgnoreCase(d.getDocCode(), normSearch)
                        || containsIgnoreCase(d.getOriginalFileName(), normSearch)
                        || containsIgnoreCase(d.getDescription(), normSearch))
                .map(this::toSummary)
                .toList();

        OverviewStats stats = new OverviewStats(all.size(), published, draft, archived, publishedChunks);
        AiStatus aiStatus = aiClient.fetchStatus();
        return new OverviewResponse(stats, aiStatus, filtered);
    }

    @Transactional(readOnly = true)
    public DocumentDetail getDetail(Long documentId) {
        KnowledgeDocument doc = findOrThrow(documentId);
        return new DocumentDetail(toSummary(doc), readChunksJson(doc.getChunksJson()));
    }

    @Transactional
    public DocumentDetail uploadDocument(
            MultipartFile file,
            String title,
            String category,
            String version,
            String audience,
            String description,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            boolean publishNow,
            String actorUsername
    ) {
        byte[] bytes = readAndValidateDocx(file);
        String originalFileName = sanitizeFileName(file.getOriginalFilename());
        String cleanTitle = normalizeTitle(title, originalFileName);
        String cleanCategory = normalizeCategory(category);
        String cleanVersion = normalizeVersion(version);
        String cleanAudience = normalizeAudience(audience);
        LocalDate effFrom = effectiveFrom != null ? effectiveFrom : LocalDate.now();
        validateDates(effFrom, effectiveTo);

        String docCode = generateDocCode();
        String sha256 = sha256Hex(bytes);
        String storedName = docCode + "-" + UUID.randomUUID().toString().substring(0, 8) + ".docx";

        Account actor = resolveAccount(actorUsername);
        String actorLabel = actorDisplayName(actor, actorUsername);

        KnowledgeDocument doc = KnowledgeDocument.builder()
                .docCode(docCode)
                .title(cleanTitle)
                .category(cleanCategory)
                .version(cleanVersion)
                .audience(cleanAudience)
                .status(publishNow ? "PUBLISHED" : "DRAFT")
                .description(description != null ? description.trim() : null)
                .effectiveFrom(effFrom)
                .effectiveTo(effectiveTo)
                .originalFileName(originalFileName)
                .storedFileName(storedName)
                .fileSizeBytes((long) bytes.length)
                .contentSha256(sha256)
                .chunkCount(0)
                .totalChars(0)
                .aiSyncStatus("NOT_SYNCED")
                .createdBy(actor)
                .updatedBy(actor)
                .approvedBy(publishNow ? actorLabel : null)
                .publishedAt(publishNow ? LocalDateTime.now() : null)
                .build();

        if (publishNow) {
            try {
                ParseOutcome parsed = aiClient.upsertDocument(doc, bytes);
                applyParseOutcome(doc, parsed, true);
            } catch (AiKnowledgeException ex) {
                if (ex.isClientValidationError()) {
                    throw new IllegalArgumentException(ex.getMessage());
                }
                doc.setAiSyncStatus("FAILED");
                doc.setAiSyncError(truncate(ex.getMessage(), 500));
            }
        } else if (aiClient.isConfigured()) {
            try {
                ParseOutcome preview = aiClient.previewDocx(docCode, cleanTitle, cleanVersion, originalFileName, bytes);
                applyParseOutcome(doc, preview, false);
            } catch (AiKnowledgeException ex) {
                if (ex.isClientValidationError()) {
                    throw new IllegalArgumentException(ex.getMessage());
                }
                doc.setAiSyncStatus("NOT_SYNCED");
                doc.setAiSyncError(truncate("Chưa kết nối AI để tách đoạn trước: " + ex.getMessage(), 500));
            }
        }

        writeStoredFile(storedName, bytes);
        KnowledgeDocument saved = repository.save(doc);
        return new DocumentDetail(toSummary(saved), readChunksJson(saved.getChunksJson()));
    }

    @Transactional
    public DocumentDetail updateDocument(
            Long documentId,
            MultipartFile replacementFile,
            String title,
            String category,
            String version,
            String audience,
            String description,
            LocalDate effectiveFrom,
            LocalDate effectiveTo,
            String actorUsername
    ) {
        KnowledgeDocument doc = findOrThrow(documentId);
        Account actor = resolveAccount(actorUsername);
        String actorLabel = actorDisplayName(actor, actorUsername);

        if (title != null && !title.isBlank()) {
            doc.setTitle(title.trim());
        }
        if (category != null && !category.isBlank()) {
            doc.setCategory(normalizeCategory(category));
        }
        if (version != null && !version.isBlank()) {
            doc.setVersion(normalizeVersion(version));
        }
        if (audience != null && !audience.isBlank()) {
            doc.setAudience(normalizeAudience(audience));
        }
        if (description != null) {
            doc.setDescription(description.trim());
        }
        LocalDate nextFrom = effectiveFrom != null ? effectiveFrom : doc.getEffectiveFrom();
        LocalDate nextTo = effectiveTo;
        validateDates(nextFrom, nextTo);
        doc.setEffectiveFrom(nextFrom);
        doc.setEffectiveTo(nextTo);
        doc.setUpdatedBy(actor);

        byte[] activeBytes;
        String oldStoredName = null;
        if (replacementFile != null && !replacementFile.isEmpty()) {
            activeBytes = readAndValidateDocx(replacementFile);
            String originalFileName = sanitizeFileName(replacementFile.getOriginalFilename());
            String newStoredName = doc.getDocCode() + "-" + UUID.randomUUID().toString().substring(0, 8) + ".docx";
            writeStoredFile(newStoredName, activeBytes);
            oldStoredName = doc.getStoredFileName();
            doc.setOriginalFileName(originalFileName);
            doc.setStoredFileName(newStoredName);
            doc.setFileSizeBytes((long) activeBytes.length);
            doc.setContentSha256(sha256Hex(activeBytes));
        } else {
            activeBytes = readStoredFile(doc.getStoredFileName());
        }

        if ("PUBLISHED".equals(doc.getStatus())) {
            doc.setApprovedBy(actorLabel);
            try {
                ParseOutcome synced = aiClient.upsertDocument(doc, activeBytes);
                applyParseOutcome(doc, synced, true);
            } catch (AiKnowledgeException ex) {
                if (ex.isClientValidationError()) {
                    deleteStoredFileQuietly(oldStoredName != null ? doc.getStoredFileName() : null);
                    throw new IllegalArgumentException(ex.getMessage());
                }
                doc.setAiSyncStatus("FAILED");
                doc.setAiSyncError(truncate(ex.getMessage(), 500));
            }
        } else if (replacementFile != null && !replacementFile.isEmpty() && aiClient.isConfigured()) {
            try {
                ParseOutcome preview = aiClient.previewDocx(
                        doc.getDocCode(), doc.getTitle(), doc.getVersion(), doc.getOriginalFileName(), activeBytes);
                applyParseOutcome(doc, preview, false);
            } catch (AiKnowledgeException ex) {
                if (ex.isClientValidationError()) {
                    deleteStoredFileQuietly(doc.getStoredFileName());
                    throw new IllegalArgumentException(ex.getMessage());
                }
                doc.setAiSyncStatus("NOT_SYNCED");
                doc.setAiSyncError(truncate(ex.getMessage(), 500));
            }
        }

        KnowledgeDocument saved = repository.save(doc);
        if (oldStoredName != null) {
            deleteStoredFileQuietly(oldStoredName);
        }
        return new DocumentDetail(toSummary(saved), readChunksJson(saved.getChunksJson()));
    }

    @Transactional
    public DocumentDetail publishDocument(Long documentId, String actorUsername) {
        KnowledgeDocument doc = findOrThrow(documentId);
        Account actor = resolveAccount(actorUsername);
        String actorLabel = actorDisplayName(actor, actorUsername);
        byte[] bytes = readStoredFile(doc.getStoredFileName());

        doc.setStatus("PUBLISHED");
        doc.setApprovedBy(actorLabel);
        doc.setPublishedAt(LocalDateTime.now());
        doc.setUpdatedBy(actor);

        try {
            ParseOutcome parsed = aiClient.upsertDocument(doc, bytes);
            applyParseOutcome(doc, parsed, true);
        } catch (AiKnowledgeException ex) {
            if (ex.isClientValidationError()) {
                throw new IllegalArgumentException(ex.getMessage());
            }
            doc.setAiSyncStatus("FAILED");
            doc.setAiSyncError(truncate(ex.getMessage(), 500));
        }

        KnowledgeDocument saved = repository.save(doc);
        return new DocumentDetail(toSummary(saved), readChunksJson(saved.getChunksJson()));
    }

    @Transactional
    public DocumentDetail archiveDocument(Long documentId, String actorUsername) {
        KnowledgeDocument doc = findOrThrow(documentId);
        Account actor = resolveAccount(actorUsername);

        doc.setStatus("ARCHIVED");
        doc.setUpdatedBy(actor);

        try {
            aiClient.deleteDocument(doc.getDocCode());
            doc.setAiSyncStatus("NOT_SYNCED");
            doc.setAiSyncError(null);
        } catch (AiKnowledgeException ex) {
            doc.setAiSyncStatus("FAILED");
            doc.setAiSyncError(truncate("Đã chuyển sang Ngưng áp dụng nhưng chưa gỡ khỏi AI: " + ex.getMessage(), 500));
        }

        KnowledgeDocument saved = repository.save(doc);
        return new DocumentDetail(toSummary(saved), readChunksJson(saved.getChunksJson()));
    }

    @Transactional
    public void deleteDocument(Long documentId) {
        KnowledgeDocument doc = findOrThrow(documentId);
        try {
            aiClient.deleteDocument(doc.getDocCode());
        } catch (AiKnowledgeException ex) {
            log.warn("knowledge_delete_ai_warning docCode={} msg={}", doc.getDocCode(), ex.getMessage());
        }
        String storedFileName = doc.getStoredFileName();
        repository.delete(doc);
        deleteStoredFileQuietly(storedFileName);
    }

    @Transactional
    public SyncAllResponse syncAllPublished() {
        List<KnowledgeDocument> published = repository.findByStatusOrderByUpdatedAtDesc("PUBLISHED");
        List<Map.Entry<KnowledgeDocument, byte[]>> payload = new ArrayList<>(published.size());
        for (KnowledgeDocument doc : published) {
            payload.add(Map.entry(doc, readStoredFile(doc.getStoredFileName())));
        }
        try {
            SyncOutcome outcome = aiClient.syncAll(payload);
            LocalDateTime now = LocalDateTime.now();
            for (Map.Entry<KnowledgeDocument, byte[]> entry : payload) {
                KnowledgeDocument doc = entry.getKey();
                doc.setAiSyncStatus("SYNCED");
                doc.setAiSyncedAt(now);
                doc.setAiSyncError(null);
                // Refresh chunk preview if missing
                if (doc.getChunksJson() == null || doc.getChunksJson().isBlank()) {
                    try {
                        ParseOutcome preview = aiClient.previewDocx(
                                doc.getDocCode(), doc.getTitle(), doc.getVersion(),
                                doc.getOriginalFileName(), entry.getValue());
                        applyParseOutcome(doc, preview, true);
                    } catch (Exception ignored) {
                        // already synced in bulk
                    }
                }
            }
            repository.saveAll(published);
            return new SyncAllResponse(
                    published.size(),
                    outcome.documentCount(),
                    outcome.revision(),
                    "Đã đồng bộ thành công " + outcome.documentCount() + " tài liệu (" + outcome.chunkCount() + " đoạn trích) sang AI RAG."
            );
        } catch (AiKnowledgeException ex) {
            for (KnowledgeDocument doc : published) {
                doc.setAiSyncStatus("FAILED");
                doc.setAiSyncError(truncate(ex.getMessage(), 500));
            }
            repository.saveAll(published);
            throw new IllegalStateException(ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public DownloadPayload getDownload(Long documentId) {
        KnowledgeDocument doc = findOrThrow(documentId);
        byte[] bytes = readStoredFile(doc.getStoredFileName());
        return new DownloadPayload(doc.getOriginalFileName(), bytes);
    }

    public record DownloadPayload(String fileName, byte[] bytes) {}

    private KnowledgeDocument findOrThrow(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài liệu tri thức #" + id));
    }

    private void applyParseOutcome(KnowledgeDocument doc, ParseOutcome parsed, boolean syncedToAi) {
        doc.setChunkCount(parsed.chunkCount());
        doc.setTotalChars(parsed.totalChars());
        try {
            doc.setChunksJson(mapper.writeValueAsString(parsed.chunks()));
        } catch (Exception ignored) {
            doc.setChunksJson("[]");
        }
        if (syncedToAi) {
            doc.setAiSyncStatus("SYNCED");
            doc.setAiSyncedAt(LocalDateTime.now());
            doc.setAiSyncError(null);
        } else {
            doc.setAiSyncStatus("NOT_SYNCED");
            doc.setAiSyncError(null);
        }
    }

    private byte[] readAndValidateDocx(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Vui lòng chọn một tệp Word (.docx) để tải lên.");
        }
        if (file.getSize() > MAX_DOCX_BYTES) {
            throw new IllegalArgumentException("Tệp .docx vượt quá giới hạn 5 MB.");
        }
        String name = file.getOriginalFilename();
        if (name == null || !name.toLowerCase(Locale.ROOT).endsWith(".docx")) {
            throw new IllegalArgumentException("Hệ thống chỉ chấp nhận tệp định dạng Word (.docx).");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new IllegalArgumentException("Không thể đọc nội dung tệp tải lên.");
        }
        if (bytes.length < 4
                || bytes[0] != 0x50 || bytes[1] != 0x4B || bytes[2] != 0x03 || bytes[3] != 0x04) {
            throw new IllegalArgumentException("Tệp tải lên không đúng cấu trúc .docx hợp lệ.");
        }
        boolean hasDocumentXml = false;
        int entryCount = 0;
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entryCount++;
                if (entryCount > 512) {
                    throw new IllegalArgumentException("Tệp .docx chứa quá nhiều thành phần nội bộ.");
                }
                String entryName = entry.getName().replace('\\', '/');
                if (entryName.startsWith("/") || Arrays.asList(entryName.split("/")).contains("..")) {
                    throw new IllegalArgumentException("Tệp .docx chứa đường dẫn nội bộ không an toàn.");
                }
                if ("word/document.xml".equals(entryName)) {
                    hasDocumentXml = true;
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (IOException e) {
            throw new IllegalArgumentException("Tệp .docx bị lỗi cấu trúc nén ZIP.");
        }
        if (!hasDocumentXml) {
            throw new IllegalArgumentException("Tệp .docx không hợp lệ (thiếu word/document.xml).");
        }
        return bytes;
    }

    private void writeStoredFile(String storedFileName, byte[] bytes) {
        try {
            Files.createDirectories(storageDir);
            Path target = resolveSafe(storedFileName);
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new IllegalStateException("Không thể lưu trữ tệp tài liệu trên máy chủ.");
        }
    }

    private byte[] readStoredFile(String storedFileName) {
        try {
            Path target = resolveSafe(storedFileName);
            if (!Files.exists(target)) {
                throw new ResourceNotFoundException("Tệp gốc của tài liệu không còn tồn tại trên máy chủ.");
            }
            return Files.readAllBytes(target);
        } catch (ResourceNotFoundException e) {
            throw e;
        } catch (IOException e) {
            throw new IllegalStateException("Không thể đọc tệp tài liệu đã lưu.");
        }
    }

    private void deleteStoredFileQuietly(String storedFileName) {
        if (storedFileName == null || storedFileName.isBlank()) return;
        try {
            Files.deleteIfExists(resolveSafe(storedFileName));
        } catch (Exception ignored) {
            // best effort
        }
    }

    private Path resolveSafe(String storedFileName) {
        Path resolved = storageDir.resolve(storedFileName).normalize();
        if (!resolved.startsWith(storageDir)) {
            throw new IllegalArgumentException("Đường dẫn tệp không hợp lệ.");
        }
        return resolved;
    }

    private List<ChunkPreview> readChunksJson(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return mapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private DocumentSummary toSummary(KnowledgeDocument doc) {
        String createdByName = doc.getCreatedBy() != null
                ? (doc.getCreatedBy().getFullName() != null && !doc.getCreatedBy().getFullName().isBlank()
                ? doc.getCreatedBy().getFullName() : doc.getCreatedBy().getUsername())
                : null;
        return new DocumentSummary(
                doc.getDocumentId(),
                doc.getDocCode(),
                doc.getTitle(),
                doc.getCategory(),
                doc.getVersion(),
                doc.getAudience(),
                doc.getStatus(),
                doc.getDescription(),
                doc.getEffectiveFrom(),
                doc.getEffectiveTo(),
                doc.getOriginalFileName(),
                doc.getFileSizeBytes(),
                doc.getContentSha256(),
                doc.getChunkCount(),
                doc.getTotalChars(),
                doc.getAiSyncStatus(),
                doc.getAiSyncedAt(),
                doc.getAiSyncError(),
                createdByName,
                doc.getApprovedBy(),
                doc.getPublishedAt(),
                doc.getCreatedAt(),
                doc.getUpdatedAt()
        );
    }

    private Account resolveAccount(String username) {
        if (username == null || username.isBlank()) return null;
        return accountRepository.findByUsername(username).orElse(null);
    }

    private static String actorDisplayName(Account account, String fallbackUsername) {
        if (account != null && account.getFullName() != null && !account.getFullName().isBlank()) {
            return account.getFullName();
        }
        return fallbackUsername != null && !fallbackUsername.isBlank() ? fallbackUsername : "admin";
    }

    private String generateDocCode() {
        String datePart = LocalDate.now().format(CODE_DATE);
        for (int i = 0; i < 10; i++) {
            String candidate = "kb-" + datePart + "-" + UUID.randomUUID().toString().substring(0, 6);
            if (!repository.existsByDocCode(candidate)) {
                return candidate;
            }
        }
        return "kb-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    }

    private static String sanitizeFileName(String raw) {
        String name = raw == null ? "document.docx" : Paths.get(raw).getFileName().toString();
        name = name.replaceAll("[\\r\\n\"\\\\/]+", "_").trim();
        if (name.isEmpty()) name = "document.docx";
        if (name.length() > 250) name = name.substring(0, 245) + ".docx";
        return name;
    }

    private static String normalizeTitle(String title, String fallbackFileName) {
        if (title != null && !title.isBlank()) {
            String trimmed = title.trim();
            return trimmed.length() > 256 ? trimmed.substring(0, 256) : trimmed;
        }
        String base = fallbackFileName.replaceFirst("(?i)\\.docx$", "").replace('_', ' ').replace('-', ' ').trim();
        return base.isEmpty() ? "Tài liệu khách sạn" : base;
    }

    private static String normalizeCategory(String category) {
        if (category == null || category.isBlank()) return "policy";
        String lower = category.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_CATEGORIES.contains(lower)) {
            throw new IllegalArgumentException("Danh mục không hợp lệ. Chỉ chấp nhận: policy, procedure, faq, service, general.");
        }
        return lower;
    }

    private static String normalizeVersion(String version) {
        if (version == null || version.isBlank()) return "1.0.0";
        String trimmed = version.trim();
        if (trimmed.length() > 64) {
            throw new IllegalArgumentException("Phiên bản tối đa 64 ký tự.");
        }
        return trimmed;
    }

    private static String normalizeAudience(String audience) {
        if (audience == null || audience.isBlank()) return "guest";
        String lower = audience.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_AUDIENCES.contains(lower)) {
            throw new IllegalArgumentException("Phạm vi áp dụng chỉ chấp nhận: guest hoặc internal.");
        }
        return lower;
    }

    private static void validateDates(LocalDate from, LocalDate to) {
        if (to != null && to.isBefore(from)) {
            throw new IllegalArgumentException("Ngày hết hiệu lực không được nhỏ hơn ngày bắt đầu hiệu lực.");
        }
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable");
        }
    }

    private static boolean containsIgnoreCase(String value, String needleLower) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(needleLower);
    }

    private static String truncate(String text, int maxLen) {
        if (text == null) return null;
        return text.length() <= maxLen ? text : text.substring(0, maxLen);
    }
}
