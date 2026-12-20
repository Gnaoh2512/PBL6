package com.example.pbl6.service.assistant;

import com.example.pbl6.dto.assistant.KnowledgeDocumentDtos.AiStatus;
import com.example.pbl6.dto.assistant.KnowledgeDocumentDtos.ChunkPreview;
import com.example.pbl6.entity.KnowledgeDocument;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;

@Component
public class AssistantKnowledgeClient {
    private static final Logger log = LoggerFactory.getLogger(AssistantKnowledgeClient.class);

    private final AssistantConfig config;
    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    public AssistantKnowledgeClient(AssistantConfig config) {
        this.config = config;
    }

    public record ParseOutcome(
            String sha256,
            int chunkCount,
            int totalChars,
            String revision,
            List<ChunkPreview> chunks
    ) {}

    public record SyncOutcome(
            int documentCount,
            int chunkCount,
            String revision
    ) {}

    public static class AiKnowledgeException extends RuntimeException {
        private final boolean clientValidationError;

        public AiKnowledgeException(String message, boolean clientValidationError) {
            super(message);
            this.clientValidationError = clientValidationError;
        }

        public boolean isClientValidationError() {
            return clientValidationError;
        }
    }

    public boolean isConfigured() {
        return config.enabled
                && config.baseUri != null
                && config.serviceToken != null
                && !config.serviceToken.isBlank();
    }

    public AiStatus fetchStatus() {
        if (!isConfigured()) {
            return new AiStatus(
                    false,
                    false,
                    config.mode,
                    0,
                    0,
                    "0",
                    "Trợ lý AI chưa được bật cấu hình trên máy chủ (assistant.enabled=false)."
            );
        }
        String requestId = UUID.randomUUID().toString();
        try {
            HttpRequest req = HttpRequest.newBuilder(resolve("/internal/knowledge/status"))
                    .timeout(Duration.ofSeconds(5))
                    .header("Authorization", "Bearer " + config.serviceToken)
                    .header("X-Request-ID", requestId)
                    .GET()
                    .build();
            HttpResponse<byte[]> res = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (res.statusCode() != 200) {
                log.warn("ai_knowledge_status requestId={} httpStatus={}", requestId, res.statusCode());
                return new AiStatus(true, false, config.mode, 0, 0, "0",
                        "AI Service phản hồi lỗi HTTP " + res.statusCode() + ".");
            }
            JsonNode root = mapper.readTree(res.body());
            return new AiStatus(
                    true,
                    true,
                    root.path("corpusMode").asText(config.mode),
                    root.path("documentCount").asInt(0),
                    root.path("chunkCount").asInt(0),
                    root.path("revision").asText("0"),
                    "Đã kết nối AI Service"
            );
        } catch (Exception ex) {
            log.warn("ai_knowledge_status requestId={} outcome=unreachable", requestId);
            return new AiStatus(true, false, config.mode, 0, 0, "0",
                    "Không thể kết nối tới AI Service (" + config.baseUri + ").");
        }
    }

    public ParseOutcome previewDocx(String docCode, String title, String version, String fileName, byte[] rawBytes) {
        requireConfigured();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("documentId", docCode);
        body.put("title", title);
        body.put("version", version);
        body.put("fileName", fileName);
        body.put("contentBase64", Base64.getEncoder().encodeToString(rawBytes));
        JsonNode root = postJson("/internal/knowledge/preview", body, 15);
        return parseOutcome(root);
    }

    public ParseOutcome upsertDocument(KnowledgeDocument doc, byte[] rawBytes) {
        requireConfigured();
        JsonNode root = postJson("/internal/knowledge/documents", buildUpsertPayload(doc, rawBytes), 20);
        return parseOutcome(root);
    }

    public void deleteDocument(String docCode) {
        if (!isConfigured()) {
            return;
        }
        String requestId = UUID.randomUUID().toString();
        long started = System.nanoTime();
        try {
            HttpRequest req = HttpRequest.newBuilder(resolve("/internal/knowledge/documents/" + docCode))
                    .timeout(Duration.ofSeconds(10))
                    .header("Authorization", "Bearer " + config.serviceToken)
                    .header("X-Request-ID", requestId)
                    .DELETE()
                    .build();
            HttpResponse<byte[]> res = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
            long elapsedMs = (System.nanoTime() - started) / 1_000_000L;
            if (res.statusCode() != 200) {
                log.warn("ai_knowledge_delete requestId={} docCode={} httpStatus={} durationMs={}",
                        requestId, docCode, res.statusCode(), elapsedMs);
                throw new AiKnowledgeException(extractErrorMessage(res.body(),
                        "AI Service không thể gỡ tài liệu (HTTP " + res.statusCode() + ")."), res.statusCode() == 422);
            }
            log.info("ai_knowledge_delete requestId={} docCode={} outcome=ok durationMs={}",
                    requestId, docCode, elapsedMs);
        } catch (AiKnowledgeException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AiKnowledgeException("Quá trình đồng bộ gỡ tài liệu bị gián đoạn.", false);
        } catch (Exception e) {
            log.warn("ai_knowledge_delete requestId={} docCode={} outcome=unreachable", requestId, docCode);
            throw new AiKnowledgeException("Không thể kết nối tới AI Service để gỡ tài liệu.", false);
        }
    }

    public SyncOutcome syncAll(List<Map.Entry<KnowledgeDocument, byte[]>> entries) {
        requireConfigured();
        List<Map<String, Object>> docs = new ArrayList<>(entries.size());
        for (Map.Entry<KnowledgeDocument, byte[]> entry : entries) {
            docs.add(buildUpsertPayload(entry.getKey(), entry.getValue()));
        }
        Map<String, Object> payload = Map.of("documents", docs);
        JsonNode root = postJson("/internal/knowledge/sync", payload, 30);
        return new SyncOutcome(
                root.path("documentCount").asInt(0),
                root.path("chunkCount").asInt(0),
                root.path("revision").asText("0")
        );
    }

    private Map<String, Object> buildUpsertPayload(KnowledgeDocument doc, byte[] rawBytes) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("documentId", doc.getDocCode());
        payload.put("title", doc.getTitle());
        payload.put("category", normalizeCategory(doc.getCategory()));
        payload.put("version", doc.getVersion());
        payload.put("sourceRef", "docx:" + doc.getDocCode() + ":v" + doc.getVersion());
        payload.put("effectiveFrom", doc.getEffectiveFrom().toString());
        payload.put("effectiveTo", doc.getEffectiveTo() != null ? doc.getEffectiveTo().toString() : null);
        payload.put("audience", normalizeAudience(doc.getAudience()));
        payload.put("approvedBy", doc.getApprovedBy() != null && !doc.getApprovedBy().isBlank()
                ? doc.getApprovedBy() : "admin");
        payload.put("fileName", doc.getOriginalFileName());
        payload.put("contentBase64", Base64.getEncoder().encodeToString(rawBytes));
        return payload;
    }

    private JsonNode postJson(String path, Map<String, Object> payload, int timeoutSeconds) {
        String requestId = UUID.randomUUID().toString();
        long started = System.nanoTime();
        try {
            byte[] jsonBytes = mapper.writeValueAsBytes(payload);
            HttpRequest req = HttpRequest.newBuilder(resolve(path))
                    .timeout(Duration.ofSeconds(timeoutSeconds))
                    .header("Authorization", "Bearer " + config.serviceToken)
                    .header("X-Request-ID", requestId)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofByteArray(jsonBytes))
                    .build();
            HttpResponse<byte[]> res = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
            long elapsedMs = (System.nanoTime() - started) / 1_000_000L;
            if (res.statusCode() != 200) {
                log.warn("ai_knowledge_post requestId={} path={} httpStatus={} durationMs={}",
                        requestId, path, res.statusCode(), elapsedMs);
                boolean validationErr = res.statusCode() == 422 || res.statusCode() == 400;
                throw new AiKnowledgeException(
                        extractErrorMessage(res.body(), "AI Service trả về lỗi HTTP " + res.statusCode() + "."),
                        validationErr
                );
            }
            log.info("ai_knowledge_post requestId={} path={} outcome=ok durationMs={}",
                    requestId, path, elapsedMs);
            return mapper.readTree(res.body());
        } catch (AiKnowledgeException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AiKnowledgeException("Quá trình gửi tài liệu sang AI Service bị gián đoạn.", false);
        } catch (Exception e) {
            log.warn("ai_knowledge_post requestId={} path={} outcome=unreachable", requestId, path);
            throw new AiKnowledgeException("Không thể kết nối tới AI Service để xử lý tài liệu.", false);
        }
    }

    private ParseOutcome parseOutcome(JsonNode root) {
        List<ChunkPreview> chunks = new ArrayList<>();
        JsonNode chunksNode = root.path("chunks");
        if (chunksNode.isArray()) {
            for (JsonNode item : chunksNode) {
                chunks.add(new ChunkPreview(
                        item.path("sectionId").asText(""),
                        item.path("heading").asText(""),
                        item.path("excerpt").asText(""),
                        item.path("charCount").asInt(0),
                        item.path("chunkId").asText("")
                ));
            }
        }
        return new ParseOutcome(
                root.path("sha256").asText(""),
                root.path("chunkCount").asInt(chunks.size()),
                root.path("totalChars").asInt(0),
                root.path("revision").asText("0"),
                List.copyOf(chunks)
        );
    }

    private String extractErrorMessage(byte[] body, String fallback) {
        try {
            JsonNode node = mapper.readTree(body);
            JsonNode msg = node.path("error").path("message");
            if (msg.isTextual() && !msg.asText().isBlank()) {
                return msg.asText();
            }
        } catch (Exception ignored) {
            // fallback
        }
        return fallback;
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new AiKnowledgeException(
                    "Trợ lý AI chưa được kích hoạt cấu hình trên Backend (AI_ASSISTANT_ENABLED=false).",
                    false
            );
        }
    }

    private URI resolve(String path) {
        return URI.create(config.baseUri.toString() + path);
    }

    private static String normalizeCategory(String category) {
        if (category == null) return "policy";
        return switch (category.trim().toLowerCase(Locale.ROOT)) {
            case "policy", "procedure", "faq", "service", "general" -> category.trim().toLowerCase(Locale.ROOT);
            default -> "policy";
        };
    }

    private static String normalizeAudience(String audience) {
        if (audience == null) return "guest";
        return "internal".equalsIgnoreCase(audience.trim()) ? "internal" : "guest";
    }
}
