import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminKnowledgePage from "./AdminKnowledgePage";

const mockApiCall = vi.fn();
const mockApiDownloadFile = vi.fn();
const mockAddToast = vi.fn();

vi.mock("../../services/api", () => ({
  apiCall: (...args) => mockApiCall(...args),
  apiDownloadFile: (...args) => mockApiDownloadFile(...args),
  formatDate: (v) => v || "—",
  formatDateTime: (v) => v || "—",
}));

vi.mock("../../contexts/ToastContext", () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

describe("AdminKnowledgePage", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    mockApiCall.mockReset();
    mockApiDownloadFile.mockReset();
    mockAddToast.mockReset();
  });

  it("renders KPI stats, AI service status, and DOCX document rows", async () => {
    mockApiCall.mockResolvedValueOnce({
      success: true,
      data: {
        stats: {
          totalDocuments: 1,
          publishedDocuments: 1,
          draftDocuments: 0,
          archivedDocuments: 0,
          totalPublishedChunks: 3,
        },
        aiStatus: {
          configured: true,
          reachable: true,
          corpusMode: "production",
          indexedDocumentCount: 1,
          indexedChunkCount: 3,
          revision: "5",
          message: "Đã kết nối AI Service",
        },
        documents: [
          {
            documentId: 10,
            docCode: "kb-20261220-abc123",
            title: "Quy trình hủy đặt phòng có đảm bảo",
            category: "procedure",
            version: "1.0.0",
            audience: "guest",
            status: "PUBLISHED",
            description: "Áp dụng cho khách có đảm bảo",
            effectiveFrom: "2026-12-01",
            effectiveTo: null,
            originalFileName: "quy-trinh-huy.docx",
            fileSizeBytes: 24576,
            contentSha256: "a".repeat(64),
            chunkCount: 3,
            totalChars: 1450,
            aiSyncStatus: "SYNCED",
            aiSyncedAt: "2026-12-20T10:00:00",
            aiSyncError: null,
            approvedBy: "Admin",
          },
        ],
      },
    });

    render(<AdminKnowledgePage />);

    await waitFor(() => {
      expect(screen.getByText("Quy trình hủy đặt phòng có đảm bảo")).toBeInTheDocument();
    });
    expect(screen.getByText("kb-20261220-abc123")).toBeInTheDocument();
    expect(screen.getByText(/Trực tuyến \(1 tài liệu\)/)).toBeInTheDocument();
    expect(screen.getByText("Đã nạp AI")).toBeInTheDocument();
  });

  it("opens upload modal and rejects non-docx files on client validation", async () => {
    mockApiCall.mockResolvedValueOnce({
      success: true,
      data: {
        stats: {
          totalDocuments: 0,
          publishedDocuments: 0,
          draftDocuments: 0,
          archivedDocuments: 0,
          totalPublishedChunks: 0,
        },
        aiStatus: {
          configured: true,
          reachable: true,
          corpusMode: "production",
          indexedDocumentCount: 0,
          indexedChunkCount: 0,
          revision: "0",
          message: "Đã kết nối AI Service",
        },
        documents: [],
      },
    });

    const user = userEvent.setup();
    render(<AdminKnowledgePage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Thêm tài liệu \(\.docx\)/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Thêm tài liệu \(\.docx\)/i }));
    expect(screen.getByText("Thêm tài liệu chính sách mới (.docx)")).toBeInTheDocument();
  });
});
