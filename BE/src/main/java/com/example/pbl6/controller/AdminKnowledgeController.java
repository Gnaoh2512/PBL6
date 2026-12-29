package com.example.pbl6.controller;

import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.assistant.KnowledgeDocumentDtos.*;
import com.example.pbl6.security.Roles;
import com.example.pbl6.service.assistant.KnowledgeDocumentService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

@RestController
@RequestMapping("/api/admin/knowledge-documents")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'MANAGER')")
public class AdminKnowledgeController {

    private final KnowledgeDocumentService service;

    @GetMapping
    public ResponseEntity<ApiResponse<OverviewResponse>> listDocuments(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                "Lấy danh sách tài liệu tri thức AI thành công",
                service.getOverview(status, category, search)
        ));
    }

    @GetMapping("/{documentId}")
    public ResponseEntity<ApiResponse<DocumentDetail>> getDocumentDetail(@PathVariable Long documentId) {
        return ResponseEntity.ok(ApiResponse.ok(
                "Lấy chi tiết tài liệu thành công",
                service.getDetail(documentId)
        ));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<DocumentDetail>> uploadDocument(
            @RequestPart("file") MultipartFile file,
            @RequestParam(required = false) String title,
            @RequestParam(defaultValue = "policy") String category,
            @RequestParam(defaultValue = "1.0.0") String version,
            @RequestParam(defaultValue = "guest") String audience,
            @RequestParam(required = false) String description,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveTo,
            @RequestParam(defaultValue = "true") boolean publishNow,
            Authentication authentication
    ) {
        String actor = authentication != null ? authentication.getName() : "admin";
        DocumentDetail created = service.uploadDocument(
                file, title, category, version, audience, description,
                effectiveFrom, effectiveTo, publishNow, actor
        );
        String msg = publishNow
                ? ("SYNCED".equals(created.document().aiSyncStatus())
                        ? "Đã tải lên và nạp tài liệu vào AI RAG thành công."
                        : "Đã lưu tài liệu ở trạng thái Đang áp dụng (chờ đồng bộ AI Service).")
                : "Đã lưu bản nháp tài liệu DOCX thành công.";
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(msg, created));
    }

    @PutMapping(value = "/{documentId}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<DocumentDetail>> updateDocument(
            @PathVariable Long documentId,
            @RequestPart(value = "file", required = false) MultipartFile file,
            @RequestParam(required = false) String title,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String version,
            @RequestParam(required = false) String audience,
            @RequestParam(required = false) String description,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate effectiveTo,
            Authentication authentication
    ) {
        String actor = authentication != null ? authentication.getName() : "admin";
        DocumentDetail updated = service.updateDocument(
                documentId, file, title, category, version, audience, description,
                effectiveFrom, effectiveTo, actor
        );
        return ResponseEntity.ok(ApiResponse.ok("Cập nhật tài liệu thành công", updated));
    }

    @PatchMapping("/{documentId}/publish")
    public ResponseEntity<ApiResponse<DocumentDetail>> publishDocument(
            @PathVariable Long documentId,
            Authentication authentication
    ) {
        String actor = authentication != null ? authentication.getName() : "admin";
        DocumentDetail published = service.publishDocument(documentId, actor);
        String msg = "SYNCED".equals(published.document().aiSyncStatus())
                ? "Đã xuất bản và đồng bộ tài liệu vào AI RAG."
                : "Đã chuyển sang Đang áp dụng nhưng chưa thể đồng bộ sang AI Service.";
        return ResponseEntity.ok(ApiResponse.ok(msg, published));
    }

    @PatchMapping("/{documentId}/archive")
    public ResponseEntity<ApiResponse<DocumentDetail>> archiveDocument(
            @PathVariable Long documentId,
            Authentication authentication
    ) {
        String actor = authentication != null ? authentication.getName() : "admin";
        DocumentDetail archived = service.archiveDocument(documentId, actor);
        return ResponseEntity.ok(ApiResponse.ok("Đã ngừng áp dụng tài liệu trong AI RAG.", archived));
    }

    @PostMapping("/sync-all")
    public ResponseEntity<ApiResponse<SyncAllResponse>> syncAllPublished() {
        SyncAllResponse result = service.syncAllPublished();
        return ResponseEntity.ok(ApiResponse.ok(result.message(), result));
    }

    @GetMapping("/{documentId}/download")
    public ResponseEntity<byte[]> downloadOriginal(@PathVariable Long documentId) {
        KnowledgeDocumentService.DownloadPayload payload = service.getDownload(documentId);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(payload.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(MediaType.parseMediaType(
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
                .contentLength(payload.bytes().length)
                .body(payload.bytes());
    }

    @DeleteMapping("/{documentId}")
    public ResponseEntity<ApiResponse<Void>> deleteDocument(@PathVariable Long documentId) {
        service.deleteDocument(documentId);
        return ResponseEntity.ok(ApiResponse.ok("Đã xóa tài liệu khỏi hệ thống và AI RAG.", null));
    }
}
