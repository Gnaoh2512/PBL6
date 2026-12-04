package com.example.pbl6.service;

import com.example.pbl6.dto.cashier.CashierShiftResponse;
import com.example.pbl6.dto.cashier.CloseCashierShiftRequest;
import com.example.pbl6.dto.cashier.OpenCashierShiftRequest;
import com.example.pbl6.entity.CashierShift;
import com.example.pbl6.security.CustomUserDetails;

import java.util.List;
import java.util.Optional;

public interface CashierShiftService {
    CashierShiftResponse openShift(CustomUserDetails userDetails, OpenCashierShiftRequest request);
    CashierShiftResponse closeShift(Integer cashierShiftId, CustomUserDetails userDetails, CloseCashierShiftRequest request);
    CashierShiftResponse getActiveShift(CustomUserDetails userDetails);
    Optional<CashierShift> findSharedOpenShiftEntity();
    List<CashierShiftResponse> getAllShifts();
    List<java.util.Map<String, Object>> getHandoverCandidates(Integer excludeAccountId);
}
