package com.example.pbl6.controller;

import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.adminroom.RoomRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.entity.Room;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.entity.BookingRoom;
import com.example.pbl6.repository.BookingRoomRepository;
import com.example.pbl6.service.CustomerBillingService;
import org.springframework.security.core.Authentication;
import com.example.pbl6.service.RoomAdminService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import com.example.pbl6.security.Roles;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminRoomController {

    private final RoomAdminService roomAdminService;
    private final CustomerBillingService billingService;
    private final com.example.pbl6.service.CashierShiftService cashierShiftService;
    private final BookingRoomRepository bookingRoomRepository;

    @GetMapping("/rooms")
    @PreAuthorize(Roles.OPERATIONS_STAFF)
    public ApiResponse<java.util.List<Room>> getAllRooms(@RequestParam(required = false) String status) {
        return ApiResponse.ok(roomAdminService.getAllRooms(status));
    }

    @GetMapping("/rooms/{roomId}/bookings")
    @PreAuthorize(Roles.SUPERVISORS)
    public ApiResponse<java.util.List<BookingDetailResponse>> getRoomBookings(@PathVariable Integer roomId) {
        return ApiResponse.ok(roomAdminService.getRoomBookings(roomId));
    }

    @PostMapping("/rooms")
    @PreAuthorize(Roles.ADMIN_MANAGER)
    public ApiResponse<Room> createRoom(@Valid @RequestBody RoomRequest request) {
        return ApiResponse.ok("Room created successfully", roomAdminService.createRoom(request));
    }

    @PutMapping("/rooms/{id}")
    @PreAuthorize(Roles.ADMIN_MANAGER)
    public ApiResponse<Room> updateRoom(@PathVariable Integer id, @Valid @RequestBody RoomRequest request) {
        return ApiResponse.ok("Room updated successfully", roomAdminService.updateRoom(id, request));
    }

    /**
     * Quyết toán & trả phòng ngay lập tức cho khách đang ở trong phòng:
     * thu toàn bộ số dư còn lại, xuất hóa đơn, đơn chuyển CHECKED_OUT (khách không thể gọi thêm dịch vụ)
     * và phòng chuyển sang CLEANING.
     */
    @PostMapping("/rooms/{roomId}/force-checkout")
    @PreAuthorize(Roles.ADMIN_MANAGER)
    public ApiResponse<LiveFolioResponse> forceCheckout(
            @PathVariable Integer roomId,
            @RequestBody(required = false) SettlementRequest request,
            Authentication authentication) {
        // Checkout collects cash, so a cashier shift must be open
        if (cashierShiftService.findSharedOpenShiftEntity().isEmpty()) {
            throw new IllegalStateException("Chưa mở ca thu ngân. Vui lòng mở ca thu ngân trước khi thực hiện check-out.");
        }
        BookingRoom stay = bookingRoomRepository.findByRoom_RoomId(roomId).stream()
                .filter(br -> br.getBooking() != null && "CHECKED_IN".equalsIgnoreCase(br.getBooking().getStatus()))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Phòng này hiện không có khách đang lưu trú"));

        SettlementRequest settlement = request != null ? request : new SettlementRequest();
        settlement.setPaymentMethod("CASH");
        if (settlement.getNote() == null || settlement.getNote().isBlank()) {
            settlement.setNote("Quản lý quyết toán & trả phòng cưỡng chế");
        }
        // Collect the full outstanding balance
        settlement.setAmount(null);

        String username = authentication != null ? authentication.getName() : "admin";
        LiveFolioResponse folio = billingService.settleCheckout(stay.getBooking().getBookingCode(), settlement, username);
        return ApiResponse.ok("Đã quyết toán và trả phòng cho khách. Phòng chuyển sang trạng thái dọn dẹp.", folio);
    }

    @PatchMapping("/rooms/{id}/status")
    @PreAuthorize(Roles.SUPERVISORS)
    public ApiResponse<Room> updateRoomStatus(@PathVariable Integer id, @RequestParam String status) {
        return ApiResponse.ok("Room status updated successfully", roomAdminService.updateRoomStatus(id, status));
    }
}
