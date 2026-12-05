package com.example.pbl6.controller;

import com.example.pbl6.common.ApiResponse;
import com.example.pbl6.dto.cashier.CashierShiftResponse;
import com.example.pbl6.dto.cashier.CloseCashierShiftRequest;
import com.example.pbl6.dto.cashier.OpenCashierShiftRequest;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.security.CustomUserDetails;
import com.example.pbl6.service.CashierShiftService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import com.example.pbl6.security.Roles;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/staff/cashier-shifts")
@RequiredArgsConstructor
@PreAuthorize(Roles.SUPERVISORS)
public class StaffCashierShiftController {

    private final CashierShiftService cashierShiftService;

    @GetMapping
    public ApiResponse<List<CashierShiftResponse>> getAllShifts() {
        return ApiResponse.ok(cashierShiftService.getAllShifts());
    }

    @PostMapping("/open")
    public ApiResponse<CashierShiftResponse> openShift(
            @AuthenticationPrincipal CustomUserDetails userDetails,
            @Valid @RequestBody OpenCashierShiftRequest request) {
        return ApiResponse.ok("Cashier shift opened successfully", cashierShiftService.openShift(userDetails, request));
    }

    @PostMapping("/{id}/close")
    public ApiResponse<CashierShiftResponse> closeShift(
            @PathVariable Integer id,
            @AuthenticationPrincipal CustomUserDetails userDetails,
            @Valid @RequestBody CloseCashierShiftRequest request) {
        return ApiResponse.ok("Cashier shift closed successfully", cashierShiftService.closeShift(id, userDetails, request));
    }

    /** Staff who may receive the cashier shift: reception, manager, admin. */
    @GetMapping("/handover-candidates")
    public ApiResponse<List<java.util.Map<String, Object>>> getHandoverCandidates(
            @AuthenticationPrincipal CustomUserDetails userDetails) {
        Integer self = userDetails != null && userDetails.getAccount() != null ? userDetails.getAccount().getAccountId() : null;
        return ApiResponse.ok(cashierShiftService.getHandoverCandidates(self));
    }

    /**
     * Same lookup as /me, but "no open shift" is a normal answer here (success, data = null)
     * instead of a 404, so dashboards can poll it without error noise in the browser console.
     */
    @GetMapping("/current")
    public ApiResponse<CashierShiftResponse> getCurrentShift(
            @AuthenticationPrincipal CustomUserDetails userDetails) {
        try {
            return ApiResponse.ok(cashierShiftService.getActiveShift(userDetails));
        } catch (ResourceNotFoundException ex) {
            return ApiResponse.ok("Không có ca thu ngân đang mở", (CashierShiftResponse) null);
        }
    }

    @GetMapping("/me")
    public ApiResponse<CashierShiftResponse> getActiveShift(
            @AuthenticationPrincipal CustomUserDetails userDetails) {
        return ApiResponse.ok(cashierShiftService.getActiveShift(userDetails));
    }
}