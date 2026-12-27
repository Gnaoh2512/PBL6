package com.example.pbl6.service.assistant;

import com.example.pbl6.dto.assistant.KnowledgeDocumentDtos.ChunkPreview;
import com.example.pbl6.dto.assistant.KnowledgeDocumentDtos.DocumentDetail;
import com.example.pbl6.entity.KnowledgeDocument;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.KnowledgeDocumentRepository;
import com.example.pbl6.service.assistant.AssistantKnowledgeClient.ParseOutcome;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class KnowledgeDocumentServiceTest {

    @TempDir
    Path tempDir;

    private KnowledgeDocumentRepository repository;
    private AccountRepository accountRepository;
    private AssistantKnowledgeClient aiClient;
    private KnowledgeDocumentService service;

    @BeforeEach
    void setUp() {
        repository = mock(KnowledgeDocumentRepository.class);
        accountRepository = mock(AccountRepository.class);
        aiClient = mock(AssistantKnowledgeClient.class);
        when(repository.existsByDocCode(any())).thenReturn(false);
        when(accountRepository.findByUsername(any())).thenReturn(Optional.empty());
        when(repository.save(any(KnowledgeDocument.class))).thenAnswer(inv -> {
            KnowledgeDocument doc = inv.getArgument(0);
            if (doc.getDocumentId() == null) {
                doc.setDocumentId(42L);
            }
            return doc;
        });
        service = new KnowledgeDocumentService(
                repository,
                accountRepository,
                aiClient,
                tempDir.toString()
        );
    }

    private static byte[] validDocxBytes() throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zos.write("<Types/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("word/document.xml"));
            zos.write("<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body><w:p><w:r><w:t>Quy trình hủy đặt phòng</w:t></w:r></w:p></w:body></w:document>"
                    .getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
    }

    @Test
    void uploadDocument_rejectsNonDocxFile() {
        MockMultipartFile pdfFile = new MockMultipartFile(
                "file", "policy.pdf", "application/pdf", "%PDF-1.7 fake".getBytes(StandardCharsets.UTF_8));

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () ->
                service.uploadDocument(pdfFile, "Chính sách", "policy", "1.0.0", "guest", null,
                        LocalDate.of(2026, 1, 1), null, true, "admin"));
        assertTrue(ex.getMessage().contains(".docx"));
    }

    @Test
    void uploadDocument_publishesStoresFileAndSyncsToAi() throws Exception {
        byte[] bytes = validDocxBytes();
        MockMultipartFile docx = new MockMultipartFile(
                "file",
                "quy-trinh-huy.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                bytes
        );

        ChunkPreview chunk = new ChunkPreview("sec-01", "1. Quy trình", "Nội dung mẫu", 12, "a".repeat(64));
        when(aiClient.upsertDocument(any(KnowledgeDocument.class), eq(bytes)))
                .thenReturn(new ParseOutcome("b".repeat(64), 1, 12, "1", List.of(chunk)));

        DocumentDetail detail = service.uploadDocument(
                docx,
                "Quy trình hủy đặt phòng",
                "procedure",
                "1.0.0",
                "guest",
                "Áp dụng cho khách có đảm bảo",
                LocalDate.of(2026, 1, 1),
                null,
                true,
                "admin"
        );

        assertEquals(42L, detail.document().documentId());
        assertEquals("PUBLISHED", detail.document().status());
        assertEquals("SYNCED", detail.document().aiSyncStatus());
        assertEquals(1, detail.document().chunkCount());
        assertEquals(1, detail.chunks().size());
        assertEquals("sec-01", detail.chunks().get(0).sectionId());
        assertEquals(1L, Files.list(tempDir).count());
        verify(aiClient, times(1)).upsertDocument(any(KnowledgeDocument.class), eq(bytes));
    }

    @Test
    void archiveDocument_deletesFromAiAndMarksArchived() {
        KnowledgeDocument stored = KnowledgeDocument.builder()
                .documentId(7L)
                .docCode("kb-20261220-abc123")
                .title("Test")
                .category("policy")
                .version("1.0.0")
                .audience("guest")
                .status("PUBLISHED")
                .effectiveFrom(LocalDate.of(2026, 1, 1))
                .originalFileName("test.docx")
                .storedFileName("test.docx")
                .fileSizeBytes(100L)
                .contentSha256("c".repeat(64))
                .chunkCount(1)
                .totalChars(50)
                .aiSyncStatus("SYNCED")
                .build();
        when(repository.findById(7L)).thenReturn(Optional.of(stored));

        DocumentDetail res = service.archiveDocument(7L, "manager");
        assertEquals("ARCHIVED", res.document().status());
        assertEquals("NOT_SYNCED", res.document().aiSyncStatus());
        verify(aiClient, times(1)).deleteDocument("kb-20261220-abc123");
    }
}
