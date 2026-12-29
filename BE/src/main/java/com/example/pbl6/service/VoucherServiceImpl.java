package com.example.pbl6.service;

import com.example.pbl6.config.BankConfig;
import com.example.pbl6.dto.voucher.VoucherApplyRequest;
import com.example.pbl6.dto.voucher.VoucherApplyResponse;
import com.example.pbl6.dto.voucher.VoucherCreateRequest;
import com.example.pbl6.dto.voucher.VoucherResponse;
import com.example.pbl6.entity.Voucher;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.BookingRepository;
import com.example.pbl6.repository.VoucherRepository;
import com.example.pbl6.service.financial.FinancialCalculator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class VoucherServiceImpl implements VoucherService {

    private final VoucherRepository voucherRepository;
    private final BookingRepository bookingRepository;
    private final FinancialCalculator financialCalculator;
    private final BankConfig bankConfig;
    private final AuditLogService auditLogService;

    @Override
    @Transactional(readOnly = true)
    public List<VoucherResponse> getAllVouchers() {
        return voucherRepository.findAll().stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public VoucherApplyResponse previewVoucher(VoucherApplyRequest request) {
        String code = request.getCode() != null ? request.getCode().trim().toUpperCase() : "";
        BigDecimal orderAmount = request.getOrderAmount() != null ? request.getOrderAmount() : BigDecimal.ZERO;

        Optional<Voucher> optVoucher = voucherRepository.findByCodeIgnoreCase(code);
        if (optVoucher.isEmpty()) {
            return VoucherApplyResponse.builder()
                    .isValid(false)
                    .code(code)
                    .originalAmount(orderAmount)
                    .discountAmount(BigDecimal.ZERO)
                    .finalAmount(orderAmount)
                    .newDepositRequired(financialCalculator.calculateDeposit(orderAmount, bankConfig.getDepositPercentage()))
                    .message("Mã voucher không tồn tại trên hệ thống")
                    .build();
        }

        Voucher voucher = optVoucher.get();
        String validationError = checkVoucherValidity(voucher, orderAmount);
        if (validationError != null) {
            return VoucherApplyResponse.builder()
                    .isValid(false)
                    .code(code)
                    .voucherName(voucher.getVoucherName())
                    .originalAmount(orderAmount)
                    .discountAmount(BigDecimal.ZERO)
                    .finalAmount(orderAmount)
                    .newDepositRequired(financialCalculator.calculateDeposit(orderAmount, bankConfig.getDepositPercentage()))
                    .message(validationError)
                    .build();
        }

        BigDecimal discountAmount = financialCalculator.calculateVoucherDiscount(voucher, orderAmount);
        BigDecimal finalAmount = orderAmount.subtract(discountAmount);
        if (finalAmount.compareTo(BigDecimal.ZERO) < 0) {
            finalAmount = BigDecimal.ZERO;
        }
        BigDecimal newDepositRequired = financialCalculator.calculateDeposit(finalAmount, bankConfig.getDepositPercentage());

        return VoucherApplyResponse.builder()
                .isValid(true)
                .code(voucher.getCode())
                .voucherName(voucher.getVoucherName())
                .originalAmount(orderAmount)
                .discountAmount(discountAmount)
                .finalAmount(finalAmount)
                .newDepositRequired(newDepositRequired)
                .message("Áp dụng mã ưu đãi thành công! Bạn được giảm " + discountAmount.longValue() + "đ.")
                .build();
    }

    @Override
    @Transactional
    public Voucher validateAndUseVoucher(String code, BigDecimal orderAmount) {
        return validateAndUseVoucher(code, orderAmount, null);
    }

    @Override
    @Transactional
    public Voucher validateAndUseVoucher(String code, BigDecimal orderAmount, Integer customerId) {
        if (!StringUtils.hasText(code)) {
            return null;
        }

        String cleanCode = code.trim().toUpperCase();
        // Khóa dòng voucher (PESSIMISTIC_WRITE) để chống vượt usageLimit khi nhiều người áp mã cùng lúc
        Voucher voucher = voucherRepository.findByVoucherCodeForUpdate(cleanCode)
                .orElseThrow(() -> new IllegalArgumentException("Mã voucher không hợp lệ: " + cleanCode));

        String error = checkVoucherValidity(voucher, orderAmount);
        if (error != null) {
            throw new IllegalArgumentException(error);
        }
        // Voucher bảo lưu cọc (VCH-RF-<mã đơn>) chỉ dành cho chủ đơn đã hủy
        if (cleanCode.startsWith("VCH-RF-")) {
            String source = cleanCode.substring(7);
            boolean owner = customerId != null && bookingRepository.findByBookingCode(source)
                    .or(() -> bookingRepository.findByBookingCode(source.replaceFirst("-\\d{1,4}$", "")))
                    .map(b -> b.getCustomer() != null && customerId.equals(b.getCustomer().getCustomerId()))
                    .orElse(false);
            if (!owner) {
                throw new IllegalArgumentException("Voucher bảo lưu chỉ dành cho khách sở hữu đơn gốc");
            }
        }
        if (customerId!= null && voucher.getUsageLimitPerCustomer() != null && voucher.getUsageLimitPerCustomer() > 0) {
            long customerUsed = bookingRepository.countActiveVoucherUsageByCustomer(customerId, voucher.getVoucherId());
            if (customerUsed >= voucher.getUsageLimitPerCustomer()) {
                throw new IllegalArgumentException("Bạn đã sử dụng hết lượt áp dụng mã voucher '" + cleanCode
                        + "' (tối đa " + voucher.getUsageLimitPerCustomer() + " lượt/khách)");
            }
        }

        int currentUsed = voucher.getUsedCount() != null ? voucher.getUsedCount() : 0;
        voucher.setUsedCount(currentUsed + 1);
        Voucher saved = voucherRepository.save(voucher);

        auditLogService.log("ƯU ĐÃI & VOUCHER", "USE_VOUCHER", "voucher", Long.valueOf(saved.getVoucherId()),
                "Sử dụng mã ưu đãi: " + saved.getCode() + " cho đơn hàng " + orderAmount + " VNĐ");

        return saved;
    }

    @Override
    @Transactional
    public void releaseVoucher(Integer voucherId) {
        if (voucherId == null) {
            return;
        }
        voucherRepository.findByIdForUpdate(voucherId).ifPresent(voucher -> {
            int currentUsed = voucher.getUsedCount() != null ? voucher.getUsedCount() : 0;
            if (currentUsed > 0) {
                voucher.setUsedCount(currentUsed - 1);
                voucherRepository.save(voucher);
                auditLogService.log("ƯU ĐÃI & VOUCHER", "RELEASE_VOUCHER", "voucher", Long.valueOf(voucher.getVoucherId()),
                        "Hoàn trả 1 lượt sử dụng mã ưu đãi " + voucher.getCode() + " do đơn đặt phòng bị hủy/hết hạn");
            }
        });
    }

    @Override
    @Transactional
    public VoucherResponse createVoucher(VoucherCreateRequest request) {
        validateVoucherRequest(request);
        String code = request.getCode().trim().toUpperCase();
        if (voucherRepository.existsByCodeIgnoreCase(code)) {
            throw new IllegalArgumentException("Mã voucher '" + code + "' đã tồn tại");
        }

        Voucher voucher = Voucher.builder()
                .code(code)
                .voucherName(request.getVoucherName().trim())
                .discountType(request.getDiscountType().trim().toUpperCase())
                .discountValue(request.getDiscountValue())
                .maxDiscountAmount(request.getMaxDiscountAmount())
                .minOrderAmount(request.getMinOrderAmount())
                .startDate(request.getStartDate())
                .endDate(request.getEndDate())
                .usageLimit(request.getUsageLimit())
                .usageLimitPerCustomer(request.getUsageLimitPerCustomer())
                .usedCount(0)
                .isActive(true)
                .build();

        Voucher saved = voucherRepository.save(voucher);
        log.info("Đã tạo mới voucher khuyến mãi: {}", saved.getCode());

        auditLogService.log("ƯU ĐÃI & VOUCHER", "CREATE", "voucher", Long.valueOf(saved.getVoucherId()),
                "Tạo mới mã ưu đãi: " + saved.getCode() + " - " + saved.getVoucherName());

        return mapToResponse(saved);
    }

    @Override
    @Transactional
    public VoucherResponse toggleVoucher(Integer voucherId) {
        Voucher voucher = voucherRepository.findById(voucherId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy voucher với ID: " + voucherId));

        voucher.setIsActive(!Boolean.TRUE.equals(voucher.getIsActive()));
        Voucher updated = voucherRepository.save(voucher);
        log.info("Voucher {} đổi trạng thái sang: {}", voucher.getCode(), updated.getIsActive() ? "ACTIVE" : "INACTIVE");

        auditLogService.log("ƯU ĐÃI & VOUCHER", Boolean.TRUE.equals(updated.getIsActive()) ? "ACTIVATE" : "DEACTIVATE",
                "voucher", Long.valueOf(updated.getVoucherId()),
                (Boolean.TRUE.equals(updated.getIsActive()) ? "Kích hoạt" : "Tạm ngưng") + " voucher " + updated.getCode());

        return mapToResponse(updated);
    }

    @Override
    @Transactional
    public VoucherResponse updateVoucher(Integer voucherId, VoucherCreateRequest request) {
        validateVoucherRequest(request);
        Voucher voucher = voucherRepository.findById(voucherId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy voucher với ID: " + voucherId));

        String code = request.getCode().trim().toUpperCase();
        if (!code.equalsIgnoreCase(voucher.getVoucherCode()) && voucherRepository.existsByCodeIgnoreCase(code)) {
            throw new IllegalArgumentException("Mã voucher '" + code + "' đã tồn tại");
        }
        if (request.getUsageLimit() != null && voucher.getUsedCount() != null
                && request.getUsageLimit() < voucher.getUsedCount()) {
            throw new IllegalArgumentException("Giới hạn lượt dùng không được nhỏ hơn số lượt đã dùng (" + voucher.getUsedCount() + ")");
        }

        voucher.setCode(code);
        voucher.setVoucherName(request.getVoucherName().trim());
        voucher.setDiscountType(request.getDiscountType().trim().toUpperCase());
        voucher.setDiscountValue(request.getDiscountValue());
        voucher.setMaxDiscountAmount(request.getMaxDiscountAmount());
        voucher.setMinOrderAmount(request.getMinOrderAmount());
        voucher.setStartDate(request.getStartDate());
        voucher.setEndDate(request.getEndDate());
        voucher.setUsageLimit(request.getUsageLimit());
        if (request.getUsageLimitPerCustomer() != null) {
            voucher.setUsageLimitPerCustomer(request.getUsageLimitPerCustomer());
        }

        Voucher saved = voucherRepository.save(voucher);
        auditLogService.log("ƯU ĐÃI & VOUCHER", "UPDATE", "voucher", Long.valueOf(saved.getVoucherId()),
                "Cập nhật mã ưu đãi: " + saved.getCode() + " - " + saved.getVoucherName());
        return mapToResponse(saved);
    }

    private void validateVoucherRequest(VoucherCreateRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Thông tin voucher không được để trống");
        }
        if (!StringUtils.hasText(request.getCode())) {
            throw new IllegalArgumentException("Mã voucher không được để trống");
        }
        if (!StringUtils.hasText(request.getVoucherName())) {
            throw new IllegalArgumentException("Tên voucher không được để trống");
        }
        String type = request.getDiscountType() != null ? request.getDiscountType().trim().toUpperCase() : "";
        boolean isPercent = "PERCENTAGE".equals(type) || "PERCENT".equals(type);
        boolean isFixed = "FIXED_AMOUNT".equals(type) || "FIXED".equals(type);
        if (!isPercent && !isFixed) {
            throw new IllegalArgumentException("Loại giảm giá không hợp lệ (chỉ chấp nhận PERCENTAGE hoặc FIXED_AMOUNT)");
        }
        if (request.getDiscountValue() == null || request.getDiscountValue().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Giá trị giảm phải lớn hơn 0");
        }
        if (isPercent && request.getDiscountValue().compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new IllegalArgumentException("Phần trăm giảm giá không được vượt quá 100%");
        }
        if (request.getMaxDiscountAmount() != null && request.getMaxDiscountAmount().compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Mức giảm tối đa không được âm");
        }
        if (request.getMinOrderAmount() != null && request.getMinOrderAmount().compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Giá trị đơn tối thiểu không được âm");
        }
        if (request.getStartDate() != null && request.getEndDate() != null
                && request.getEndDate().isBefore(request.getStartDate())) {
            throw new IllegalArgumentException("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu");
        }
        if (request.getUsageLimit() != null && request.getUsageLimit() < 1) {
            throw new IllegalArgumentException("Giới hạn tổng lượt dùng phải tối thiểu là 1");
        }
        if (request.getUsageLimitPerCustomer() != null && request.getUsageLimitPerCustomer() < 1) {
            throw new IllegalArgumentException("Giới hạn lượt dùng mỗi khách hàng phải tối thiểu là 1");
        }
    }

    private String checkVoucherValidity(Voucher voucher, BigDecimal orderAmount) {
        if (!Boolean.TRUE.equals(voucher.getIsActive())) {
            return "Mã voucher này hiện đang tạm ngưng sử dụng";
        }
        LocalDate today = LocalDate.now();
        if (voucher.getStartDate() != null && today.isBefore(voucher.getStartDate())) {
            return "Chương trình ưu đãi này chưa bắt đầu (hiệu lực từ " + voucher.getStartDate() + ")";
        }
        if (voucher.getEndDate() != null && today.isAfter(voucher.getEndDate())) {
            return "Mã voucher đã hết hạn sử dụng (hết hạn ngày " + voucher.getEndDate() + ")";
        }
        int currentUsed = voucher.getUsedCount() != null ? voucher.getUsedCount() : 0;
        if (voucher.getUsageLimit() != null && currentUsed >= voucher.getUsageLimit()) {
            return "Mã voucher đã hết số lượt sử dụng";
        }
        if (voucher.getMinOrderAmount() != null && orderAmount.compareTo(voucher.getMinOrderAmount()) < 0) {
            return "Đơn đặt phòng tối thiểu phải từ " + voucher.getMinOrderAmount().longValue() + "đ để áp dụng voucher này";
        }
        return null;
    }

    private VoucherResponse mapToResponse(Voucher v) {
        return VoucherResponse.builder()
                .voucherId(v.getVoucherId())
                .code(v.getCode())
                .voucherName(v.getVoucherName())
                .discountType(v.getDiscountType())
                .discountValue(v.getDiscountValue())
                .maxDiscountAmount(v.getMaxDiscountAmount())
                .minOrderAmount(v.getMinOrderAmount())
                .startDate(v.getStartDate())
                .endDate(v.getEndDate())
                .usageLimit(v.getUsageLimit())
                .usedCount(v.getUsedCount())
                .isActive(v.getIsActive())
                .build();
    }
}
