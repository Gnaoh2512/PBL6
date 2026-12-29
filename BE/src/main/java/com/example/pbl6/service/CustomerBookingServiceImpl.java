package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.InvoiceStatus;
import com.example.pbl6.common.enums.PaymentMethod;
import com.example.pbl6.common.enums.PaymentType;
import com.example.pbl6.config.BankConfig;
import com.example.pbl6.dto.booking.*;
import com.example.pbl6.dto.room.RoomTypeResponse;
import com.example.pbl6.dto.service.ServiceUsageResponse;
import com.example.pbl6.dto.servicerequest.ServiceRequestResponse;
import com.example.pbl6.entity.*;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.*;
import com.example.pbl6.service.financial.FinancialCalculator;
import com.example.pbl6.service.financial.VietQrService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerBookingServiceImpl implements CustomerBookingService {

    private final LoyaltyBenefitSupport loyaltyBenefitSupport;
    private final BookingRepository bookingRepository;
    private final BookingRoomRepository bookingRoomRepository;
    private final RoomRepository roomRepository;
    private final CustomerRepository customerRepository;
    private final AccountRepository accountRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final ServiceUsageRepository serviceUsageRepository;
    private final ServiceRequestRepository serviceRequestRepository;
    private final CashierShiftService cashierShiftService;

    private final FinancialCalculator financialCalculator;
    private final VietQrService vietQrService;
    private final BankConfig bankConfig;
    @org.springframework.context.annotation.Lazy
    private final CustomerBillingService customerBillingService;
    @org.springframework.context.annotation.Lazy
    private final VoucherService voucherService;
    private final AuditLogService auditLogService;
    private final AuditLogRepository auditLogRepository;
    private final NotificationService notificationService;

    @PersistenceContext
    private EntityManager entityManager;

    @Override
    @Transactional
    public BookingDetailResponse createBooking(BookingCreateRequest request, String currentUsername) {
        return createBooking(request, currentUsername, null);
    }

    @Override
    @Transactional
    public BookingDetailResponse createBooking(BookingCreateRequest request, String currentUsername, String idempotencyKey) {
        String cleanIdemKey = StringUtils.hasText(idempotencyKey) ? idempotencyKey.trim() : null;
        if (cleanIdemKey != null) {
            Optional<Booking> existingByKey = bookingRepository.findByIdempotencyKey(cleanIdemKey);
            if (existingByKey.isPresent()) {
                log.info("Idempotency-Key [{}] đã được xử lý trước đó -> trả về đơn cũ {}",
                        cleanIdemKey, existingByKey.get().getBookingCode());
                return getBookingByCode(existingByKey.get().getBookingCode());
            }
        }

        LocalDate checkInDate = request.getCheckInDate();
        LocalDate checkOutDate = request.getCheckOutDate();

        if (checkInDate == null || checkOutDate == null) {
            throw new IllegalArgumentException("Ngày nhận phòng và trả phòng không được để trống");
        }

        if (checkInDate.isBefore(LocalDate.now())) {
            throw new IllegalArgumentException("Ngày nhận phòng không được ở trong quá khứ");
        }

        if (!checkOutDate.isAfter(checkInDate)) {
            throw new IllegalArgumentException("Ngày trả phòng phải sau ngày nhận phòng");
        }

        // Xác định danh sách phòng cần đặt (hỗ trợ cả 1 phòng roomId và nhiều phòng roomIds)
        List<Integer> targetRoomIds = new java.util.ArrayList<>();
        if (request.getRoomIds() != null && !request.getRoomIds().isEmpty()) {
            request.getRoomIds().stream()
                    .filter(java.util.Objects::nonNull)
                    .distinct()
                    .sorted() // Sắp xếp tăng dần trước khi khóa PESSIMISTIC_WRITE để chống deadlock
                    .forEach(targetRoomIds::add);
        } else if (request.getRoomId() != null) {
            targetRoomIds.add(request.getRoomId());
        }
        if (targetRoomIds.isEmpty()) {
            throw new IllegalArgumentException("Vui lòng chọn ít nhất một phòng để đặt");
        }

        // Khóa dòng từng phòng theo thứ tự roomId tăng dần (PESSIMISTIC_WRITE) để chống race condition & deadlock
        List<Room> lockedRooms = new java.util.ArrayList<>();
        for (Integer rid : targetRoomIds) {
            Room locked = roomRepository.findByIdForUpdate(rid)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng với ID: " + rid));
            if ("MAINTENANCE".equalsIgnoreCase(locked.getStatus())) {
                throw new IllegalArgumentException("Phòng " + locked.getRoomNumber() + " hiện đang bảo trì (MAINTENANCE), không khả dụng để đặt");
            }
            lockedRooms.add(locked);
        }

        int totalCapacity = lockedRooms.stream()
                .mapToInt(r -> (r.getRoomType() != null && r.getRoomType().getCapacity() != null) ? r.getRoomType().getCapacity() : 0)
                .sum();
        if (request.getGuestCount() != null && totalCapacity > 0 && request.getGuestCount() > totalCapacity) {
            String roomLabels = lockedRooms.stream().map(Room::getRoomNumber).collect(Collectors.joining(", "));
            throw new IllegalArgumentException("Số lượng khách (" + request.getGuestCount()
                    + ") vượt quá tổng sức chứa tối đa của phòng " + roomLabels
                    + " (" + totalCapacity + " khách)");
        }

        // Kiểm tra chống trùng lịch đặt phòng (Double booking check + Lazy Expiry sau timeout cọc) sau khi đã giữ khóa phòng
        LocalDateTime pendingExpiryThreshold = LocalDateTime.now().minusMinutes(bankConfig.getPaymentTimeoutMinutes());
        for (Room r : lockedRooms) {
            boolean isRoomBusy = bookingRoomRepository.existsOverlappingActiveBooking(
                    r.getRoomId(), checkInDate, checkOutDate, pendingExpiryThreshold);
            if (isRoomBusy) {
                throw new ConflictException("Phòng " + r.getRoomNumber() + " đã có người đặt trong khoảng thời gian này. Vui lòng chọn phòng khác!");
            }
        }

        // Tìm hoặc khởi tạo hồ sơ Khách hàng (ưu tiên hồ sơ gắn FK account nếu khách đang đăng nhập)
        Customer customer = findOrCreateCustomer(request, currentUsername);

        // Tính toán số đêm và tổng tiền phòng cho toàn bộ danh sách phòng đã chọn
        long nights = financialCalculator.calculateNights(checkInDate, checkOutDate);
        BigDecimal totalRoomCharge = BigDecimal.ZERO;
        for (Room r : lockedRooms) {
            BigDecimal basePrice = r.getRoomType() != null && r.getRoomType().getBasePrice() != null
                    ? r.getRoomType().getBasePrice()
                    : BigDecimal.ZERO;
            totalRoomCharge = totalRoomCharge.add(financialCalculator.calculateTotalRoomCharge(basePrice, nights));
        }

        BigDecimal discountAmount = BigDecimal.ZERO;
        Voucher appliedVoucher = null;
        String appliedNote = request.getNote();
        if (StringUtils.hasText(request.getVoucherCode())) {
            appliedVoucher = voucherService.validateAndUseVoucher(request.getVoucherCode(), totalRoomCharge, customer.getCustomerId());
            if (appliedVoucher != null) {
                discountAmount = financialCalculator.calculateVoucherDiscount(appliedVoucher, totalRoomCharge);
                appliedNote = (StringUtils.hasText(appliedNote) ? appliedNote + " | " : "") +
                        "Áp dụng voucher " + appliedVoucher.getCode() + " (Giảm " + discountAmount.longValue() + "đ)";
            }
        }

        BigDecimal discountedCharge = totalRoomCharge.subtract(discountAmount);
        if (discountedCharge.compareTo(BigDecimal.ZERO) < 0) {
            discountedCharge = BigDecimal.ZERO;
        }

        BigDecimal depositRequired = financialCalculator.calculateDeposit(discountedCharge, bankConfig.getDepositPercentage());

        // Sinh mã booking duy nhất
        String bookingCode = generateUniqueBookingCode();

        Account createdByAccount = null;
        if (StringUtils.hasText(currentUsername)) {
            createdByAccount = accountRepository.findByUsername(currentUsername).orElse(null);
        }

        Booking booking = Booking.builder()
                .bookingCode(bookingCode)
                .customer(customer)
                .createdBy(createdByAccount)
                .voucher(appliedVoucher)
                .idempotencyKey(cleanIdemKey)
                .checkInDate(checkInDate)
                .checkOutDate(checkOutDate)
                .guestCount(request.getGuestCount())
                .status(BookingStatus.PENDING_DEPOSIT.name())
                .depositRequired(depositRequired)
                .source("ONLINE_WEBSITE")
                .note(appliedNote)
                .build();

        Booking savedBooking = bookingRepository.save(booking);

        List<BookingRoom> savedBookingRooms = new java.util.ArrayList<>();
        for (Room r : lockedRooms) {
            BigDecimal rPrice = r.getRoomType() != null && r.getRoomType().getBasePrice() != null
                    ? r.getRoomType().getBasePrice()
                    : BigDecimal.ZERO;
            BookingRoom bookingRoom = BookingRoom.builder()
                    .booking(savedBooking)
                    .room(r)
                    .plannedCheckin(checkInDate)
                    .plannedCheckout(checkOutDate)
                    .status("RESERVED")
                    .priceApplied(rPrice)
                    .build();
            savedBookingRooms.add(bookingRoomRepository.save(bookingRoom));
        }

        // Sinh mã VietQR cho khoản tiền cọc
        BankTransferQrResponse qrInfo = vietQrService.generateDepositQr(bookingCode, depositRequired);
        String roomNumbersJoined = lockedRooms.stream().map(Room::getRoomNumber).collect(Collectors.joining(", "));

        log.info("Khởi tạo đơn đặt phòng thành công: Mã đơn: {}, Phòng: {}, Tiền cọc: {}", bookingCode, roomNumbersJoined, depositRequired);
        auditLogService.log("ĐẶT PHÒNG", "CREATE", "booking", Long.valueOf(savedBooking.getBookingId()),
                "Đặt phòng trực tuyến: " + bookingCode + " (Phòng " + roomNumbersJoined + ", " + checkInDate + " ➔ " + checkOutDate +
                        ", Cọc: " + depositRequired + " VNĐ, Tiền phòng: " + discountedCharge + " VNĐ)");

        notificationService.notifyCircle("New booking",
                "Booking " + bookingCode + " (Room " + roomNumbersJoined + ")",
                "BOOKING", Long.valueOf(savedBooking.getBookingId()), customer.getAccount());

        return mapToDetailResponse(savedBooking, savedBookingRooms, qrInfo);
    }

    @Override
    @Transactional(readOnly = true)
    public BookingDetailResponse getBookingByCode(String bookingCode) {
        Booking booking = findBookingFlexible(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng với mã: " + bookingCode));

        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());

        BankTransferQrResponse qrInfo = null;
        if (BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(booking.getStatus())) {
            qrInfo = vietQrService.generateDepositQr(booking.getBookingCode(), booking.getDepositRequired());
        }

        return mapToDetailResponse(booking, bookingRooms, qrInfo);
    }

    @Override
    @Transactional
    public PaymentStatusResponse getPaymentStatus(String bookingCode) {
        Booking booking = findBookingFlexible(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng với mã: " + bookingCode));

        // Kiểm tra nếu đơn PENDING_DEPOSIT đã quá 15 phút thì khóa dòng (PESSIMISTIC_WRITE) rồi mới chuyển EXPIRED & hoàn lượt voucher
        if (BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(booking.getStatus())) {
            LocalDateTime timeoutThreshold = booking.getCreatedAt().plusMinutes(bankConfig.getPaymentTimeoutMinutes());
            if (LocalDateTime.now().isAfter(timeoutThreshold)) {
                entityManager.refresh(booking, LockModeType.PESSIMISTIC_WRITE);
                if (BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(booking.getStatus())) {
                    booking.setStatus(BookingStatus.EXPIRED.name());
                    booking.setCancelReason("Quá thời hạn " + bankConfig.getPaymentTimeoutMinutes() + " phút không thanh toán tiền cọc");
                    bookingRepository.save(booking);

                    List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
                    for (BookingRoom br : bookingRooms) {
                        br.setStatus(BookingStatus.EXPIRED.name());
                        bookingRoomRepository.save(br);
                    }
                    if (booking.getVoucher() != null) {
                        voucherService.releaseVoucher(booking.getVoucher().getVoucherId());
                    }

                    return PaymentStatusResponse.builder()
                            .bookingCode(booking.getBookingCode())
                            .bookingStatus(BookingStatus.EXPIRED.name())
                            .isPaid(false)
                            .depositAmount(booking.getDepositRequired())
                            .message("Đơn đặt phòng đã hết hạn thanh toán cọc và phòng đã được mở lại cho khách khác.")
                            .build();
                }
            }
        }

        boolean isConfirmed = BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus());

        List<Payment> payments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        Payment depositPayment = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .findFirst()
                .orElse(null);

        BigDecimal totalDepositPaid = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return PaymentStatusResponse.builder()
                .bookingCode(booking.getBookingCode())
                .bookingStatus(booking.getStatus())
                .isPaid(isConfirmed)
                .depositAmount(totalDepositPaid.compareTo(BigDecimal.ZERO) > 0 ? totalDepositPaid : booking.getDepositRequired())
                .paidAt(depositPayment != null ? depositPayment.getPaidAt() : null)
                .message(isConfirmed ? "Đã thanh toán tiền cọc thành công!" : "Đang chờ thanh toán tiền cọc qua ngân hàng.")
                .build();
    }

    @Override
    @Transactional
    public BookingDetailResponse confirmDepositManual(String bookingCode, String staffUsername) {
        Booking booking = findBookingFlexible(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        // Refresh + PESSIMISTIC_WRITE để loại bỏ hoàn toàn bản sao cũ trong Hibernate L1 Cache
        entityManager.refresh(booking, LockModeType.PESSIMISTIC_WRITE);

        Account staffAccount = null;
        if (StringUtils.hasText(staffUsername)) {
            staffAccount = accountRepository.findByUsername(staffUsername).orElse(null);
        }

        confirmDepositInternal(
                booking,
                booking.getDepositRequired(),
                PaymentMethod.BANK_TRANSFER.name(),
                "Duyệt cọc thủ công bởi: " + (staffAccount != null ? staffAccount.getFullName() : "Nhân viên"),
                staffAccount,
                false
        );

        auditLogService.log(staffAccount, "ĐẶT PHÒNG", "CONFIRM_DEPOSIT", "booking", Long.valueOf(booking.getBookingId()),
                "Xác nhận cọc cho đơn đặt phòng " + booking.getBookingCode() + " bởi " + (staffAccount != null ? staffAccount.getFullName() : staffUsername));

        return getBookingByCode(booking.getBookingCode());
    }

    @Override
    @Transactional
    public boolean processSePayWebhook(SePayWebhookPayload payload, String apiKeyHeader) {
        if (payload == null) {
            return false;
        }
        log.info("Nhận Webhook từ SePay: id={}, content={}, amount={}, transferType={}, ref={}",
                payload.getId(), payload.getContent(), payload.getTransferAmount(), payload.getTransferType(), payload.getReferenceCode());

        // 1. Xác thực API Key nếu có cấu hình bảo mật
        if (StringUtils.hasText(bankConfig.getSepayApiKey())) {
            String key = bankConfig.getSepayApiKey().trim();
            String provided = apiKeyHeader == null ? "" : apiKeyHeader.trim();
            if (provided.regionMatches(true, 0, "Apikey ", 0, 7) || provided.regionMatches(true, 0, "Bearer ", 0, 7)) {
                provided = provided.substring(7);
            }
            if (!java.security.MessageDigest.isEqual(key.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                    provided.getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
                return false;
            }
        } else if (bankConfig.isSepayRequireApiKey()) {
            return false;
        }

        if (payload.getTransferType() != null && !"in".equalsIgnoreCase(payload.getTransferType().trim())) {
            log.info("Bỏ qua giao dịch không phải tiền vào (transferType != 'in')");
            return true;
        }

        // 3. Gộp nội dung từ content, code và description để không bỏ sót mã đơn
        String combinedContent = ((payload.getContent() != null ? payload.getContent() : "") + " "
                + (payload.getCode() != null ? payload.getCode() : "") + " "
                + (payload.getDescription() != null ? payload.getDescription() : "")).trim();

        if (!StringUtils.hasText(combinedContent)) {
            log.warn("Nội dung chuyển khoản rỗng trong webhook SePay!");
            return false;
        }

        // 4. Bóc tách và tìm đơn đặt phòng (hỗ trợ cả khi ngân hàng tự xóa dấu gạch ngang '-')
        Optional<Booking> optBooking = extractAndFindBooking(combinedContent);
        if (optBooking.isEmpty()) {
            BigDecimal rawAmount = payload.getTransferAmount() != null ? payload.getTransferAmount() : BigDecimal.ZERO;
            String rawTxRef = StringUtils.hasText(payload.getReferenceCode())
                    ? payload.getReferenceCode().trim()
                    : (payload.getId() != null ? "SEPAY-" + payload.getId() : "SEPAY-UNMATCHED-" + System.currentTimeMillis());

            boolean alreadyLogged = auditLogRepository
                    .findByModuleNameAndActionTypeOrderByLoggedAtDesc("ĐỐI SOÁT SEPAY", "UNMATCHED_PAYMENT")
                    .stream()
                    .anyMatch(l -> l.getNewValue() != null && l.getNewValue().contains("ref=" + rawTxRef + "|"));

            if (!alreadyLogged && rawAmount.compareTo(BigDecimal.ZERO) > 0) {
                String sanitizedContent = combinedContent.replace("|", " ").replace("\n", " ").trim();
                String logPayload = "ref=" + rawTxRef + "|amount=" + rawAmount.toPlainString() + "|content=" + sanitizedContent;
                auditLogService.log("ĐỐI SOÁT SEPAY", "UNMATCHED_PAYMENT", "payment", null, logPayload);
                notificationService.notifyCircle(
                        "Unmatched SePay transfer",
                        "Received " + rawAmount.toPlainString() + " VND (ref " + rawTxRef + ") with unmatched content: " + sanitizedContent,
                        "PAYMENT",
                        null
                );
            }
            log.warn("Không tìm thấy đơn đặt phòng khớp với nội dung chuyển khoản: {} (đã lưu nhật ký đối soát ref={})", combinedContent, rawTxRef);
            return false;
        }

        Booking booking = optBooking.get();
        // Refresh + PESSIMISTIC_WRITE để chống trùng lặp webhook và tránh L1 Cache giữ status cũ
        entityManager.refresh(booking, LockModeType.PESSIMISTIC_WRITE);
        String bookingCode = booking.getBookingCode();
        BigDecimal transferAmount = payload.getTransferAmount() != null ? payload.getTransferAmount() : BigDecimal.ZERO;

        if (transferAmount.compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Số tiền chuyển khoản trong webhook SePay không hợp lệ ({}) cho đơn {}", transferAmount, bookingCode);
            return false;
        }

        // 5. Chống trùng lặp giao dịch (Idempotency check theo referenceCode hoặc SePay id, chạy sau khi giữ khóa booking)
        String txRef = StringUtils.hasText(payload.getReferenceCode())
                ? payload.getReferenceCode().trim()
                : (payload.getId() != null ? "SEPAY-" + payload.getId() : null);

        if (txRef != null) {
            List<Payment> existingPayments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
            boolean alreadyProcessed = existingPayments.stream()
                    .anyMatch(p -> p.getNote() != null && p.getNote().contains(txRef));
            if (alreadyProcessed) {
                log.info("Giao dịch SePay [{}] của đơn {} đã được xử lý trước đó, bỏ qua chống trùng.", txRef, bookingCode);
                return true;
            }
        }

        // 6. Phân nhánh nếu là giao dịch tất toán hóa đơn (SETTLE)
        if (combinedContent.toUpperCase().contains("SETTLE")) {
            log.info("Phát hiện từ khóa SETTLE trong nội dung chuyển khoản: {}. Thực hiện đối chiếu tất toán check-out...", combinedContent);
            return customerBillingService.processSettlementWebhook(bookingCode, transferAmount, txRef != null ? txRef : "SEPAY");
        }

        // 7. Xử lý thanh toán tiền cọc (DEPOSIT): Kiểm tra khớp nội dung VÀ số tiền
        confirmDepositInternal(
                booking,
                transferAmount,
                PaymentMethod.BANK_TRANSFER.name(),
                "Mã GD SePay: " + (txRef != null ? txRef : "AUTO"),
                null,
                true
        );

        auditLogService.log("THANH TOÁN", "SEPAY_WEBHOOK", "booking", Long.valueOf(booking.getBookingId()),
                "Nhận chuyển khoản tự động qua SePay cho đơn " + bookingCode + ": " + transferAmount + " VNĐ (Mã GD: " + txRef + ")");

        log.info("Đã xử lý Webhook SePay thành công cho đơn: {}, số tiền: {}, trạng thái hiện tại: {}",
                bookingCode, transferAmount, booking.getStatus());
        return true;
    }

    @Override
    @Transactional
    public PaymentStatusResponse simulateDeposit(String bookingCode) {
        Booking booking = findBookingFlexible(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        entityManager.refresh(booking, LockModeType.PESSIMISTIC_WRITE);

        confirmDepositInternal(
                booking,
                booking.getDepositRequired(),
                PaymentMethod.BANK_TRANSFER.name(),
                "GIẢ LẬP TEST THÀNH CÔNG (SIMULATED)",
                null,
                false
        );

        return getPaymentStatus(booking.getBookingCode());
    }

    @Override
    @Transactional
    public void cancelBooking(String bookingCode, String cancelReason, String canceledByUsername) {
        Booking booking = findBookingFlexible(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        entityManager.refresh(booking, LockModeType.PESSIMISTIC_WRITE);

        if (BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.CANCELED.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.EXPIRED.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.NO_SHOW.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Không thể hủy đơn đặt phòng đang ở trạng thái: " + booking.getStatus());
        }

        Account canceledByAccount = null;
        if (StringUtils.hasText(canceledByUsername)) {
            canceledByAccount = accountRepository.findByUsername(canceledByUsername).orElse(null);
        }

        BigDecimal deposit = paymentRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (deposit.signum() > 0) {
            BigDecimal refund = deposit.multiply(BigDecimal.valueOf(
                            financialCalculator.calculateRefundPercentage(booking.getCheckInDate(), LocalDate.now())))
                    .divide(BigDecimal.valueOf(100), 0, java.math.RoundingMode.HALF_UP);
            if (refund.signum() > 0) {
                paymentRepository.save(Payment.builder()
                        .booking(booking)
                        .type(PaymentType.REFUND.name())
                        .method(com.example.pbl6.common.enums.PaymentMethod.BANK_TRANSFER.name())
                        .amount(refund)
                        .receivedBy(canceledByAccount)
                        .approvedBy(canceledByAccount)
                        .note("Hoàn cọc hủy phòng: " + cancelReason)
                        .paidAt(LocalDateTime.now())
                        .build());
            }
        }
        boolean wasCanceled = BookingStatus.CANCELED.name().equalsIgnoreCase(booking.getStatus());
        booking.setStatus(BookingStatus.CANCELED.name());
        booking.setCancelReason(cancelReason);
        booking.setCanceledBy(canceledByAccount);
        booking.setCanceledAt(LocalDateTime.now());
        auditLogService.log(canceledByAccount, "ĐẶT PHÒNG", "CANCEL", "booking", Long.valueOf(booking.getBookingId()),
                "Hủy đơn đặt phòng " + booking.getBookingCode() + " (Lý do: " + cancelReason + ", Người hủy: " + (canceledByAccount != null ? canceledByAccount.getFullName() : canceledByUsername) + ")");
        bookingRepository.save(booking);

        if (booking.getVoucher() != null) {
            voucherService.releaseVoucher(booking.getVoucher().getVoucherId());
        }

        List<BookingRoom> rooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        for (BookingRoom br : rooms) {
            br.setStatus(BookingStatus.CANCELED.name());
            bookingRoomRepository.save(br);
        }

        // Chỉ hủy hóa đơn DRAFT (không bao giờ hủy hóa đơn đã PAID)
        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        for (Invoice inv : invoices) {
            if (!InvoiceStatus.PAID.name().equalsIgnoreCase(inv.getStatus())) {
                inv.setStatus(InvoiceStatus.CANCELED.name());
                inv.setCancelReason(cancelReason);
                inv.setCanceledBy(canceledByAccount);
                inv.setCanceledAt(LocalDateTime.now());
                invoiceRepository.save(inv);
            }
        }
        Customer customer = booking.getCustomer();
        Account guestAccount = customer != null ? customer.getAccount() : null;
        if (!wasCanceled) {
            notificationService.notifyCircle("Booking canceled",
                    "Booking " + booking.getBookingCode() + " was canceled", "BOOKING",
                    Long.valueOf(booking.getBookingId()), guestAccount);
        }
    }

    @Override
    @Transactional
    @Scheduled(fixedRate = 60000) // Chạy ngầm định kỳ mỗi 1 phút
    public int expireOverdueBookings() {
        LocalDateTime threshold = LocalDateTime.now().minusMinutes(bankConfig.getPaymentTimeoutMinutes());
        List<Booking> overdueBookings = bookingRepository.findByStatusAndCreatedAtBefore(BookingStatus.PENDING_DEPOSIT.name(), threshold);

        if (overdueBookings.isEmpty()) {
            return 0;
        }

        log.info("Phát hiện {} đơn đặt phòng quá hạn thanh toán cọc ({} phút). Bắt đầu giải phóng phòng...",
                overdueBookings.size(), bankConfig.getPaymentTimeoutMinutes());

        int expiredCount = 0;
        for (Booking b : overdueBookings) {
            entityManager.refresh(b, LockModeType.PESSIMISTIC_WRITE);
            if (!BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(b.getStatus())) {
                continue;
            }
            b.setStatus(BookingStatus.EXPIRED.name());
            b.setCancelReason("Tự động hủy do quá thời hạn nộp cọc " + bankConfig.getPaymentTimeoutMinutes() + " phút");
            bookingRepository.save(b);

            if (b.getVoucher() != null) {
                voucherService.releaseVoucher(b.getVoucher().getVoucherId());
            }

            List<BookingRoom> rooms = bookingRoomRepository.findByBooking_BookingId(b.getBookingId());
            for (BookingRoom br : rooms) {
                br.setStatus(BookingStatus.EXPIRED.name());
                bookingRoomRepository.save(br);
            }

            Customer expiredCustomer = b.getCustomer();
            notificationService.notifyCircle("Booking expired",
                    "Booking " + b.getBookingCode() + " expired: deposit not received in time", "BOOKING",
                    Long.valueOf(b.getBookingId()), expiredCustomer != null ? expiredCustomer.getAccount() : null);
            expiredCount++;
        }

        return expiredCount;
    }

    @Override
    @Transactional
    @Scheduled(cron = "0 5 0 * * *") // Chạy hàng ngày lúc 00:05 để đánh dấu NO_SHOW các đơn quá ngày nhận phòng
    public int markNoShowBookings() {
        List<Booking> overdueConfirmed = bookingRepository.findByStatusAndCheckInDateBefore(
                BookingStatus.CONFIRMED.name(), LocalDate.now());
        if (overdueConfirmed.isEmpty()) {
            return 0;
        }

        int noShowCount = 0;
        for (Booking b : overdueConfirmed) {
            entityManager.refresh(b, LockModeType.PESSIMISTIC_WRITE);
            if (!BookingStatus.CONFIRMED.name().equalsIgnoreCase(b.getStatus())) {
                continue;
            }
            b.setStatus(BookingStatus.NO_SHOW.name());
            b.setCancelReason("Khách không đến nhận phòng (tự động đánh dấu NO_SHOW sau ngày nhận phòng)");
            bookingRepository.save(b);

            List<BookingRoom> rooms = bookingRoomRepository.findByBooking_BookingId(b.getBookingId());
            for (BookingRoom br : rooms) {
                br.setStatus(BookingStatus.NO_SHOW.name());
                bookingRoomRepository.save(br);
            }
            // Hủy hóa đơn DRAFT còn treo (không bao giờ hủy hóa đơn đã PAID)
            List<Invoice> draftInvoices = invoiceRepository.findByBooking_BookingId(b.getBookingId());
            for (Invoice inv : draftInvoices) {
                if (!InvoiceStatus.PAID.name().equalsIgnoreCase(inv.getStatus())
                        && !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus())) {
                    inv.setStatus(InvoiceStatus.CANCELED.name());
                    inv.setCancelReason("Tự động hủy hóa đơn dự thảo do khách không đến (NO_SHOW)");
                    inv.setCanceledAt(LocalDateTime.now());
                    invoiceRepository.save(inv);
                }
            }
            auditLogService.log("ĐẶT PHÒNG", "NO_SHOW", "booking", Long.valueOf(b.getBookingId()),
                    "Tự động đánh dấu NO_SHOW và giải phóng phòng cho đơn " + b.getBookingCode() + " (Ngày nhận phòng: " + b.getCheckInDate() + ")");
            noShowCount++;
        }
        return noShowCount;
    }

    // ==========================================
    // LOGIC DÙNG CHUNG KHI TIỀN VỀ (WEBHOOK HOẶC DUYỆT TAY)
    // ==========================================

    private void confirmDepositInternal(Booking booking, BigDecimal incomingAmount, String method, String note, Account staffAccount, boolean fromPaymentWebhook) {
        if (BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus())) {
            log.info("Đơn đặt phòng {} đang ở trạng thái {}, bỏ qua xác nhận cọc", booking.getBookingCode(), booking.getStatus());
            return;
        }

        // Chặn hồi sinh đơn đã hết hạn (EXPIRED) hoặc đã hủy (CANCELED) để tránh Zombie Double-Booking
        if (BookingStatus.EXPIRED.name().equalsIgnoreCase(booking.getStatus())
                || BookingStatus.CANCELED.name().equalsIgnoreCase(booking.getStatus())) {
            if (!fromPaymentWebhook) {
                throw new ConflictException("Đơn đặt phòng " + booking.getBookingCode()
                        + " đã ở trạng thái [" + booking.getStatus() + "], không thể xác nhận cọc!");
            }

            BigDecimal paidLate = incomingAmount != null ? incomingAmount : BigDecimal.ZERO;
            CashierShift openShift = "CASH".equalsIgnoreCase(method)
                    ? cashierShiftService.findSharedOpenShiftEntity().orElse(null)
                    : null;
            Payment latePayment = Payment.builder()
                    .booking(booking)
                    .cashierShift(openShift)
                    .type(PaymentType.DEPOSIT.name())
                    .method(method)
                    .amount(paidLate)
                    .receivedBy(staffAccount)
                    .approvedBy(staffAccount)
                    .note("[CẦN HOÀN TIỀN - ĐƠN ĐÃ " + booking.getStatus() + "] " + (note != null ? note : ""))
                    .paidAt(LocalDateTime.now())
                    .build();
            paymentRepository.save(latePayment);

            log.warn("Nhận chuyển khoản muộn {} VNĐ cho đơn {} đã ở trạng thái {}. Giữ nguyên trạng thái đơn (không hồi sinh) và đánh dấu CẦN HOÀN TIỀN.",
                    paidLate, booking.getBookingCode(), booking.getStatus());
            auditLogService.log("CẢNH BÁO HOÀN TIỀN", "LATE_PAYMENT_NEEDS_REFUND", "booking", Long.valueOf(booking.getBookingId()),
                    "Đơn " + booking.getBookingCode() + " đã " + booking.getStatus() + " nhưng nhận chuyển khoản muộn "
                            + paidLate + " VNĐ (" + note + "). Cần lễ tân/kế toán liên hệ hoàn tiền.");
            return;
        }

        BigDecimal depositRequired = booking.getDepositRequired() != null ? booking.getDepositRequired() : BigDecimal.ZERO;
        BigDecimal paidNow = incomingAmount != null ? incomingAmount : depositRequired;

        // Tính tổng tiền cọc đã nộp trước đó (nếu khách chuyển khoản nhiều lần)
        List<Payment> existingPayments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        BigDecimal previousDepositPaid = existingPayments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal cumulativeDepositPaid = previousDepositPaid.add(paidNow);

        // Tìm hoặc khởi tạo Hóa đơn dự thảo (Invoice - DRAFT), cộng dồn tiền phòng cho cả đơn nhiều phòng
        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());

        long nights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());
        BigDecimal totalRoomCharge = BigDecimal.ZERO;
        for (BookingRoom br : bookingRooms) {
            if ("CANCELED".equalsIgnoreCase(br.getStatus())) continue;
            long segNights = (br.getPlannedCheckin() != null && br.getPlannedCheckout() != null
                    && br.getPlannedCheckout().isAfter(br.getPlannedCheckin()))
                    ? financialCalculator.calculateNights(br.getPlannedCheckin(), br.getPlannedCheckout())
                    : nights;
            BigDecimal segPrice = br.getPriceApplied() != null ? br.getPriceApplied() : BigDecimal.ZERO;
            totalRoomCharge = totalRoomCharge.add(financialCalculator.calculateTotalRoomCharge(segPrice, segNights));
        }
        BigDecimal taxAmount = financialCalculator.calculateTax(totalRoomCharge);
        BigDecimal voucherDiscount = booking.getVoucher() != null
                ? financialCalculator.calculateVoucherDiscount(booking.getVoucher(), totalRoomCharge)
                : BigDecimal.ZERO;

        List<Invoice> existingInvoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        Invoice activeInvoice = existingInvoices.stream()
                .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(null);

        if (activeInvoice == null) {
            String invoiceNumber = "INV-" + booking.getBookingCode().replace("BK-", "");
            BigDecimal finalBalance = financialCalculator.calculateFinalTotal(totalRoomCharge, taxAmount, voucherDiscount, cumulativeDepositPaid);
            activeInvoice = Invoice.builder()
                    .invoiceNumber(invoiceNumber)
                    .booking(booking)
                    .roomCharge(totalRoomCharge)
                    .serviceCharge(BigDecimal.ZERO)
                    .taxAmount(taxAmount)
                    .discountAmount(voucherDiscount)
                    .depositApplied(cumulativeDepositPaid)
                    .totalAmount(finalBalance)
                    .status(InvoiceStatus.DRAFT.name())
                    .build();
        } else {
            activeInvoice.setRoomCharge(totalRoomCharge);
            activeInvoice.setDepositApplied(cumulativeDepositPaid);
            BigDecimal discount = activeInvoice.getDiscountAmount() != null && activeInvoice.getDiscountAmount().compareTo(BigDecimal.ZERO) > 0
                    ? activeInvoice.getDiscountAmount()
                    : voucherDiscount;
            activeInvoice.setDiscountAmount(discount);
            BigDecimal srvCharge = activeInvoice.getServiceCharge() != null ? activeInvoice.getServiceCharge() : BigDecimal.ZERO;
            BigDecimal sub = totalRoomCharge.add(srvCharge);
            BigDecimal tax = financialCalculator.calculateTax(sub);
            activeInvoice.setTaxAmount(tax);
            BigDecimal finalBalance = sub.add(tax).subtract(discount).subtract(cumulativeDepositPaid);
            activeInvoice.setTotalAmount(finalBalance.compareTo(BigDecimal.ZERO) > 0 ? finalBalance : BigDecimal.ZERO);
        }
        Invoice savedInvoice = invoiceRepository.save(activeInvoice);

        // Chèn bản ghi lịch sử Payment (gắn với ca thu ngân đang mở nếu có)
        CashierShift openShift = cashierShiftService.findSharedOpenShiftEntity().orElse(null);
        Payment payment = Payment.builder()
                .booking(booking)
                .invoice(savedInvoice)
                .cashierShift("CASH".equalsIgnoreCase(method) ? openShift : null)
                .type(PaymentType.DEPOSIT.name())
                .method(method)
                .amount(paidNow)
                .receivedBy(staffAccount)
                .approvedBy(staffAccount)
                .note(note)
                .paidAt(LocalDateTime.now())
                .build();
        paymentRepository.save(payment);

        BigDecimal estimatedGrandTotal = totalRoomCharge.add(taxAmount).subtract(voucherDiscount).max(BigDecimal.ZERO);
        if (cumulativeDepositPaid.compareTo(estimatedGrandTotal) > 0) {
            BigDecimal overpaid = cumulativeDepositPaid.subtract(estimatedGrandTotal);
            auditLogService.log(staffAccount, "CẢNH BÁO HOÀN TIỀN", "OVERPAYMENT_NEEDS_REFUND", "booking", Long.valueOf(booking.getBookingId()),
                    "Khách chuyển khoản DƯ " + overpaid + " VNĐ cho đơn " + booking.getBookingCode()
                            + " (Đã nhận: " + cumulativeDepositPaid + " VNĐ / Tổng dự kiến: " + estimatedGrandTotal + " VNĐ). Cần hoàn tiền thừa cho khách.");
            notificationService.notifyCircle(
                    "Overpayment detected",
                    "Booking " + booking.getBookingCode() + " overpaid by " + overpaid + " VND — refund required",
                    "PAYMENT",
                    Long.valueOf(booking.getBookingId())
            );
        }

        boolean wasConfirmed = BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus());
        // Chỉ cập nhật booking.status = 'CONFIRMED' khi tổng tiền đã chuyển >= tiền cọc yêu cầu (khớp số tiền)
        if (cumulativeDepositPaid.compareTo(depositRequired) >= 0) {
            booking.setStatus(BookingStatus.CONFIRMED.name());
            booking.setCancelReason(null);
            bookingRepository.save(booking);

            for (BookingRoom br : bookingRooms) {
                br.setStatus(BookingStatus.CONFIRMED.name());
                bookingRoomRepository.save(br);
            }
            Customer customer = booking.getCustomer();
            Account guestAccount = customer != null ? customer.getAccount() : null;
            if (!wasConfirmed) {
                notificationService.notifyCircle("Booking confirmed",
                        "Booking " + booking.getBookingCode() + " is confirmed", "BOOKING",
                        Long.valueOf(booking.getBookingId()), guestAccount);
            }
            log.info("Xác nhận tiền cọc thành công cho đơn {}: Tổng cọc đã nhận {} >= Yêu cầu {}. Đã chuyển trạng thái CONFIRMED.",
                    booking.getBookingCode(), cumulativeDepositPaid, depositRequired);
        } else {
            log.warn("Đơn {} nhận được {}đ (tổng {}đ), chưa đủ mức cọc yêu cầu {}đ. Giữ trạng thái {}",
                    booking.getBookingCode(), paidNow, cumulativeDepositPaid, depositRequired, booking.getStatus());
        }
    }

    private Customer findOrCreateCustomer(BookingCreateRequest request, String currentUsername) {
        if (StringUtils.hasText(currentUsername)) {
            Account account = accountRepository.findByUsername(currentUsername.trim()).orElse(null);
            boolean isCustomerAccount = account != null && account.getRole() != null
                    && ("ROLE_CUSTOMER".equalsIgnoreCase(account.getRole().getRoleCode())
                    || "CUSTOMER".equalsIgnoreCase(account.getRole().getRoleCode()));
            if (isCustomerAccount) {
                Optional<Customer> linked = customerRepository.findByAccount_AccountId(account.getAccountId());
                if (linked.isPresent()) {
                    Customer customer = linked.get();
                    boolean changed = false;
                    if (StringUtils.hasText(request.getIdNumber()) && !StringUtils.hasText(customer.getIdNumber())) {
                        customer.setIdNumber(request.getIdNumber().trim());
                        changed = true;
                    }
                    if (StringUtils.hasText(request.getIdType()) && !StringUtils.hasText(customer.getIdType())) {
                        customer.setIdType(request.getIdType().trim());
                        changed = true;
                    }
                    if (StringUtils.hasText(request.getNationality()) && !StringUtils.hasText(customer.getNationality())) {
                        customer.setNationality(request.getNationality().trim());
                        changed = true;
                    }
                    return changed ? customerRepository.save(customer) : customer;
                }
                return customerRepository.save(Customer.builder()
                        .account(account)
                        .fullName(StringUtils.hasText(request.getFullName()) ? request.getFullName().trim() : account.getFullName())
                        .phone(StringUtils.hasText(request.getPhone()) ? request.getPhone().trim() : account.getPhone())
                        .email(StringUtils.hasText(request.getEmail()) ? request.getEmail().trim() : account.getEmail())
                        .idType(StringUtils.hasText(request.getIdType()) ? request.getIdType().trim() : "CCCD")
                        .idNumber(StringUtils.hasText(request.getIdNumber()) ? request.getIdNumber().trim() : null)
                        .nationality(StringUtils.hasText(request.getNationality()) ? request.getNationality().trim() : "Việt Nam")
                        .build());
            }
        }

        Customer customer = null;

        if (StringUtils.hasText(request.getIdNumber())) {
            customer = customerRepository.findByIdNumber(request.getIdNumber().trim()).orElse(null);
        }

        if (customer == null && StringUtils.hasText(request.getPhone())) {
            customer = customerRepository.findByPhone(request.getPhone().trim()).orElse(null);
        }

        if (customer == null) {
            customer = Customer.builder()
                    .fullName(request.getFullName().trim())
                    .phone(request.getPhone().trim())
                    .email(StringUtils.hasText(request.getEmail()) ? request.getEmail().trim() : null)
                    .idType(StringUtils.hasText(request.getIdType()) ? request.getIdType().trim() : "CCCD")
                    .idNumber(StringUtils.hasText(request.getIdNumber()) ? request.getIdNumber().trim() : null)
                    .nationality(StringUtils.hasText(request.getNationality()) ? request.getNationality().trim() : "Việt Nam")
                    .build();
            customer = customerRepository.save(customer);
        } else {
            boolean changed = false;
            if (StringUtils.hasText(request.getFullName()) && !request.getFullName().equals(customer.getFullName())) {
                customer.setFullName(request.getFullName().trim());
                changed = true;
            }
            if (StringUtils.hasText(request.getEmail()) && customer.getEmail() == null) {
                customer.setEmail(request.getEmail().trim());
                changed = true;
            }
            if (changed) {
                customer = customerRepository.save(customer);
            }
        }

        return customer;
    }

    private String generateUniqueBookingCode() {
        String datePrefix = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String randomSuffix = UUID.randomUUID().toString().substring(0, 4).toUpperCase();
        String code = "BK-" + datePrefix + "-" + randomSuffix;

        while (bookingRepository.existsByBookingCode(code)) {
            randomSuffix = UUID.randomUUID().toString().substring(0, 4).toUpperCase();
            code = "BK-" + datePrefix + "-" + randomSuffix;
        }
        return code;
    }

    /**
     * Tìm kiếm đơn đặt phòng linh hoạt: hỗ trợ cả mã chuẩn "BK-20261113-A1B2"
     * lẫn mã bị ngân hàng xóa dấu gạch ngang "BK20261113A1B2".
     */
    private Optional<Booking> findBookingFlexible(String rawCode) {
        if (!StringUtils.hasText(rawCode)) {
            return Optional.empty();
        }
        String clean = rawCode.trim().toUpperCase();
        Optional<Booking> direct = bookingRepository.findByBookingCode(clean);
        if (direct.isPresent()) {
            return direct;
        }
        // Nếu dạng BK20261113A1B2 -> chuyển thành BK-20261113-A1B2
        Pattern compactPattern = Pattern.compile("^BK[-\\s]*(\\d{8})[-\\s]*([A-Z0-9]{4})$", Pattern.CASE_INSENSITIVE);
        Matcher m = compactPattern.matcher(clean);
        if (m.find()) {
            String normalized = "BK-" + m.group(1) + "-" + m.group(2).toUpperCase();
            Optional<Booking> normOpt = bookingRepository.findByBookingCode(normalized);
            if (normOpt.isPresent()) {
                return normOpt;
            }
        }
        String strippedTarget = clean.replaceAll("[^A-Z0-9]", "");
        return bookingRepository.findAll().stream()
                .filter(b -> b.getBookingCode() != null && b.getBookingCode().replaceAll("[^A-Za-z0-9]", "").equalsIgnoreCase(strippedTarget))
                .findFirst();
    }

    /**
     * Bóc tách mã đơn đặt phòng từ nội dung chuyển khoản ngân hàng SePay (kể cả khi mất dấu '-' hoặc có khoảng trắng)
     */
    private Optional<Booking> extractAndFindBooking(String content) {
        if (!StringUtils.hasText(content)) {
            return Optional.empty();
        }
        String upper = content.toUpperCase();

        // 1. Khớp pattern chuẩn: BK-20261113-XXXX hoặc BK 20261113 XXXX hoặc BK20261113XXXX
        Pattern stdPattern = Pattern.compile("BK[-\\s]*(\\d{8})[-\\s]*([A-Z0-9]{4})");
        Matcher stdMatcher = stdPattern.matcher(upper);
        if (stdMatcher.find()) {
            String normalizedCode = "BK-" + stdMatcher.group(1) + "-" + stdMatcher.group(2);
            Optional<Booking> found = bookingRepository.findByBookingCode(normalizedCode);
            if (found.isPresent()) {
                return found;
            }
        }

        // 2. Khớp mọi chuỗi bắt đầu bằng BK...
        Pattern genericPattern = Pattern.compile("BK[-A-Z0-9]{4,}");
        Matcher genericMatcher = genericPattern.matcher(upper);
        while (genericMatcher.find()) {
            String candidate = genericMatcher.group();
            Optional<Booking> found = findBookingFlexible(candidate);
            if (found.isPresent()) {
                return found;
            }
        }

        // 3. Fallback đối chiếu chuỗi đã loại bỏ ký tự đặc biệt với các đơn đang hoạt động
        String compactContent = upper.replaceAll("[^A-Z0-9]", "");
        return bookingRepository.findAll().stream()
                .filter(b -> b.getBookingCode() != null)
                .filter(b -> {
                    String compactCode = b.getBookingCode().toUpperCase().replaceAll("[^A-Z0-9]", "");
                    return compactCode.length() >= 6 && compactContent.contains(compactCode);
                })
                .findFirst();
    }

    private BookingDetailResponse mapToDetailResponse(Booking booking, List<BookingRoom> bookingRooms, BankTransferQrResponse qrInfo) {
        List<BookingRoom> safeRooms = bookingRooms != null ? bookingRooms : List.of();
        List<BookingRoom> activeRooms = safeRooms.stream()
                .filter(br -> !"TRANSFERRED".equalsIgnoreCase(br.getStatus()) && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                .toList();
        List<BookingRoom> displayRooms = activeRooms.isEmpty() ? safeRooms : activeRooms;

        BookingRoom primaryBr = displayRooms.isEmpty() ? null : displayRooms.get(0);
        Room primaryRoom = primaryBr != null ? primaryBr.getRoom() : null;
        Customer customer = booking.getCustomer();

        long nights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());
        BigDecimal pricePerNight = BigDecimal.ZERO;
        BigDecimal totalRoomCharge = BigDecimal.ZERO;
        for (BookingRoom br : safeRooms) {
            if ("CANCELED".equalsIgnoreCase(br.getStatus())) continue;
            Room r = br.getRoom();
            BigDecimal brPrice = br.getPriceApplied() != null
                    ? br.getPriceApplied()
                    : (r != null && r.getRoomType() != null && r.getRoomType().getBasePrice() != null
                        ? r.getRoomType().getBasePrice()
                        : BigDecimal.ZERO);
            long segNights;
            if (br.getPlannedCheckin() != null && br.getPlannedCheckout() != null) {
                segNights = br.getPlannedCheckout().isAfter(br.getPlannedCheckin())
                        ? financialCalculator.calculateNights(br.getPlannedCheckin(), br.getPlannedCheckout())
                        : 0L;
            } else {
                segNights = nights;
            }
            totalRoomCharge = totalRoomCharge.add(financialCalculator.calculateTotalRoomCharge(brPrice, segNights));
            if (!"TRANSFERRED".equalsIgnoreCase(br.getStatus())) {
                pricePerNight = pricePerNight.add(brPrice);
            }
        }

        String roomNumbersJoined = displayRooms.stream()
                .map(BookingRoom::getRoom)
                .filter(java.util.Objects::nonNull)
                .map(Room::getRoomNumber)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.joining(", "));
        if (roomNumbersJoined.isEmpty()) {
            roomNumbersJoined = primaryRoom != null ? primaryRoom.getRoomNumber() : null;
        }

        List<BookingDetailResponse.BookingRoomItem> roomItems = safeRooms.stream()
                .map(br -> {
                    Room r = br.getRoom();
                    return BookingDetailResponse.BookingRoomItem.builder()
                            .bookingRoomId(br.getBookingRoomId())
                            .roomId(r != null ? r.getRoomId() : null)
                            .roomNumber(r != null ? r.getRoomNumber() : null)
                            .floor(r != null ? r.getFloor() : null)
                            .roomTypeName(r != null && r.getRoomType() != null ? r.getRoomType().getTypeName() : null)
                            .priceApplied(br.getPriceApplied())
                            .plannedCheckin(br.getPlannedCheckin())
                            .plannedCheckout(br.getPlannedCheckout())
                            .status(br.getStatus())
                            .build();
                })
                .toList();

        List<Payment> payments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        BigDecimal depositPaid = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(Payment::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        LocalDateTime expiredAt = booking.getCreatedAt() != null
                ? booking.getCreatedAt().plusMinutes(bankConfig.getPaymentTimeoutMinutes())
                : null;

        // Lấy danh sách dịch vụ gắn liền với lượt đặt phòng (Module 7)
        List<ServiceUsageResponse> servicesUsed = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId())
                .stream()
                .map(u -> ServiceUsageResponse.builder()
                        .usageId(u.getUsageId())
                        .serviceId(u.getService() != null ? u.getService().getServiceId() : null)
                        .serviceName(u.getService() != null ? u.getService().getServiceName() : "Dịch vụ")
                        .categoryName((u.getService() != null && u.getService().getCategory() != null)
                                ? u.getService().getCategory().getCategoryName()
                                : "Khác")
                        .quantity(u.getQuantity())
                        .unit(u.getService() != null ? u.getService().getUnit() : "")
                        .unitPriceApplied(u.getUnitPriceApplied())
                        .discountAmount(u.getDiscountAmount())
                        .totalPrice(u.getTotalPrice())
                        .status(u.getStatus())
                        .usedAt(u.getUsedAt())
                        .build())
                .collect(Collectors.collectingAndThen(Collectors.toList(),
                        billLines -> loyaltyBenefitSupport.withBillLines(billLines, booking.getBookingId())));

        List<ServiceRequestResponse> serviceRequests = serviceRequestRepository.findByBooking_BookingId(booking.getBookingId())
                .stream()
                .collect(Collectors.collectingAndThen(Collectors.toList(), loyaltyBenefitSupport::toResponses));

        return BookingDetailResponse.builder()
                .bookingId(booking.getBookingId())
                .bookingCode(booking.getBookingCode())
                .status(booking.getStatus())
                .customerId(customer != null ? customer.getCustomerId() : null)
                .customerName(customer != null ? customer.getFullName() : null)
                .customerPhone(customer != null ? customer.getPhone() : null)
                .customerEmail(customer != null ? customer.getEmail() : null)
                .idNumber(customer != null ? customer.getIdNumber() : null)
                .roomId(primaryRoom != null ? primaryRoom.getRoomId() : null)
                .roomNumber(roomNumbersJoined)
                .floor(primaryRoom != null ? primaryRoom.getFloor() : null)
                .roomType(primaryRoom != null ? RoomTypeResponse.fromEntity(primaryRoom.getRoomType()) : null)
                .rooms(roomItems)
                .checkInDate(booking.getCheckInDate())
                .checkOutDate(booking.getCheckOutDate())
                .nights(nights)
                .guestCount(booking.getGuestCount())
                .note(booking.getNote())
                .priceAppliedPerNight(pricePerNight)
                .totalRoomCharge(totalRoomCharge)
                .depositRequired(booking.getDepositRequired())
                .depositPaid(depositPaid)
                .servicesUsed(servicesUsed)
                .serviceRequests(serviceRequests)
                .qrInfo(qrInfo)
                .createdAt(booking.getCreatedAt())
                .expiredAt(expiredAt)
                .build();
    }
}
