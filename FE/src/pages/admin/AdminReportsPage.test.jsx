import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

const mocks = vi.hoisted(() => ({
  apiCall: vi.fn(),
}));

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    apiCall: mocks.apiCall,
  };
});

import AdminReportsPage from "./AdminReportsPage";

const SAMPLE_REPORT = {
  fromDate: "2026-11-01",
  toDate: "2026-11-10",
  previousFromDate: "2026-10-22",
  previousToDate: "2026-10-31",
  periodDays: 10,
  granularity: "DAY",
  kpis: {
    netCashRevenue: 4500000,
    grossCashInflow: 5000000,
    totalRefund: 500000,
    netCashRevenueChangePct: 50.0,
    invoicedRevenue: 4900000,
    roomChargeTotal: 4000000,
    serviceChargeTotal: 800000,
    taxTotal: 400000,
    voucherDiscountTotal: 200000,
    loyaltyDiscountTotal: 100000,
    totalDiscount: 300000,
    totalDiscountChangePct: 0.0,
    totalBookings: 3,
    totalBookingsChangePct: 50.0,
    canceledBookings: 1,
    cancellationRatePct: 33.3,
    activeRoomCount: 2,
    soldRoomNights: 4,
    availableRoomNights: 20,
    occupancyRatePct: 20.0,
    occupancyRateChangePts: 5.0,
    adr: 1200000,
    revPar: 240000,
  },
  revenueSeries: [
    {
      bucketKey: "2026-11-02",
      label: "02/11",
      netCash: 3000000,
      refund: 0,
      roomRevenue: 3000000,
      serviceRevenue: 0,
      invoicedTotal: 3000000,
      bookingCount: 1,
    },
    {
      bucketKey: "2026-11-05",
      label: "05/11",
      netCash: 1500000,
      refund: 500000,
      roomRevenue: 1000000,
      serviceRevenue: 800000,
      invoicedTotal: 1900000,
      bookingCount: 2,
    },
  ],
  paymentMethods: [
    { method: "VIETQR", label: "VietQR", inflowAmount: 3000000, refundAmount: 0, netAmount: 3000000, transactionCount: 1, sharePct: 60.0 },
    { method: "CASH", label: "Tiền mặt", inflowAmount: 2000000, refundAmount: 500000, netAmount: 1500000, transactionCount: 2, sharePct: 40.0 },
  ],
  bookingStatuses: [
    { code: "CHECKED_OUT", label: "Đã trả phòng", count: 2, sharePct: 66.7 },
    { code: "CANCELED", label: "Đã hủy", count: 1, sharePct: 33.3 },
  ],
  bookingSources: [
    { code: "ONLINE", label: "Trực tuyến (Online)", count: 2, sharePct: 66.7 },
    { code: "WALK_IN", label: "Tại quầy (Walk-in)", count: 1, sharePct: 33.3 },
  ],
  topRoomTypes: [
    { roomTypeId: 1, typeName: "Deluxe Ocean", soldNights: 4, bookingCount: 2, estimatedRoomRevenue: 4800000, sharePct: 100.0 },
  ],
  topServices: [
    { serviceId: 7, serviceName: "Massage toàn thân", categoryName: "Spa", usageCount: 1, totalQuantity: 2, totalRevenue: 800000 },
  ],
  operations: {
    cleaning: { total: 2, completed: 1, pendingOrActive: 1, canceled: 0, completionRatePct: 50.0, avgResolutionMinutes: 30.0 },
    maintenance: { total: 1, completed: 1, pendingOrActive: 0, canceled: 0, completionRatePct: 100.0, avgResolutionMinutes: 45.0 },
    serviceRequests: { total: 3, completed: 2, pendingOrActive: 1, canceled: 0, completionRatePct: 66.7, avgResolutionMinutes: 15.0 },
    cashierShifts: { totalShifts: 2, closedShifts: 1, openShifts: 1, shiftsWithDiscrepancy: 1, totalDiscrepancy: -100000 },
  },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("renders KPIs, charts, rankings, and operations summary from the report API", async () => {
  mocks.apiCall.mockResolvedValue({ success: true, data: SAMPLE_REPORT });

  render(<AdminReportsPage />);

  await waitFor(() => {
    expect(screen.getByText("Deluxe Ocean")).toBeTruthy();
  });

  expect(screen.getByText("20.0%")).toBeTruthy();
  expect(screen.getByText("Massage toàn thân")).toBeTruthy();
  expect(screen.getByText("VietQR")).toBeTruthy();
  expect(screen.getByText("1/2 đã chốt")).toBeTruthy();

  // Switch donut tab to booking status
  fireEvent.click(screen.getByRole("button", { name: "Đặt phòng" }));
  expect(screen.getByText("Đã trả phòng")).toBeTruthy();
  expect(screen.getByText("Đã hủy")).toBeTruthy();

  // Clicking preset triggers a new API request
  fireEvent.click(screen.getByRole("button", { name: "7 ngày qua" }));
  await waitFor(() => {
    expect(mocks.apiCall).toHaveBeenCalledTimes(2);
  });
});

it("displays an error alert when the backend rejects the request", async () => {
  mocks.apiCall.mockRejectedValue(new Error("Bạn không có quyền thực hiện thao tác này (403 Forbidden)"));

  render(<AdminReportsPage />);

  await waitFor(() => {
    expect(screen.getByRole("alert").textContent).toContain("403 Forbidden");
  });
});

it("blocks inverted custom date range locally without calling backend", async () => {
  mocks.apiCall.mockResolvedValue({ success: true, data: SAMPLE_REPORT });

  render(<AdminReportsPage />);
  await waitFor(() => {
    expect(screen.getByText("Deluxe Ocean")).toBeTruthy();
  });

  const fromInput = screen.getByLabelText("Từ ngày");
  const toInput = screen.getByLabelText("Đến ngày");
  fireEvent.change(fromInput, { target: { value: "2026-11-25" } });
  fireEvent.change(toInput, { target: { value: "2026-11-05" } });
  fireEvent.submit(fromInput.closest("form"));

  expect(screen.getByRole("alert").textContent).toContain("Ngày bắt đầu không được sau ngày kết thúc");
  expect(mocks.apiCall).toHaveBeenCalledTimes(1);
});

it("renders zero-data period cleanly without crashing", async () => {
  mocks.apiCall.mockResolvedValue({
    success: true,
    data: {
      ...SAMPLE_REPORT,
      kpis: {
        ...SAMPLE_REPORT.kpis,
        netCashRevenue: 0,
        grossCashInflow: 0,
        totalRefund: 0,
        netCashRevenueChangePct: null,
        totalBookings: 0,
        occupancyRatePct: 0,
      },
      revenueSeries: [],
      paymentMethods: [],
      bookingStatuses: [],
      bookingSources: [],
      topRoomTypes: [],
      topServices: [],
    },
  });

  render(<AdminReportsPage />);
  await waitFor(() => {
    expect(screen.getByText("Chưa có đêm phòng nào được bán trong kỳ.")).toBeTruthy();
  });
  expect(screen.getByText("Chưa có dịch vụ nào được sử dụng trong kỳ.")).toBeTruthy();
});
