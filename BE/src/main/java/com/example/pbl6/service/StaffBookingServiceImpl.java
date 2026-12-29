package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.PaymentType;
import com.example.pbl6.config.BankConfig;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.booking.WalkInBookingRequest;
import com.example.pbl6.entity.*;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.*;
import com.example.pbl6.service.financial.FinancialCalculator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class StaffBookingServiceImpl implements StaffBookingService {

    private static final int MIN_PASSWORD_LENGTH = 6;
    private static final int MAX_USERNAME_LENGTH = 50;

    private final BookingRepository bookingRepository;
    private final BookingRoomRepository bookingRoomRepository;
    private final RoomRepository roomRepository;
    private final CustomerRepository customerRepository;
    private final AccountRepository accountRepository;
    private final RoleRepository roleRepository;
    private final CustomerLoyaltyRepository customerLoyaltyRepository;
    private final LoyaltyTierRepository loyaltyTierRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final CashierShiftService cashierShiftService;

    private final PasswordEncoder passwordEncoder;
    private final FinancialCalculator financialCalculator;
    private final BankConfig bankConfig;
    private final CustomerBookingService customerBookingService;
    private final VoucherService voucherService;
    private final AuditLogService auditLogService;
    private final NotificationService notificationService;

    @Override
    @Transactional
    public BookingDetailResponse createWalkInBooking(WalkInBookingRequest request, String staffUsername) {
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

        // Khóa dòng phòng (PESSIMISTIC_WRITE) để tuần tự hóa các giao dịch đặt cùng 1 phòng đồng thời
        Room room = roomRepository.findByIdForUpdate(request.getRoomId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng với ID: " + request.getRoomId()));

        if (request.getGuestCount() != null && room.getRoomType() != null
                && room.getRoomType().getCapacity() != null
                && request.getGuestCount() > room.getRoomType().getCapacity()) {
            throw new IllegalArgumentException("Số lượng khách (" + request.getGuestCount()
                    + ") vượt quá sức chứa tối đa của phòng " + room.getRoomNumber()
                    + " (" + room.getRoomType().getCapacity() + " khách)");
        }

        boolean checkInImmediately = Boolean.TRUE.equals(request.getCheckInImmediately());
        boolean createAccount = Boolean.TRUE.equals(request.getCreateAccount());

        if (checkInImmediately && checkInDate.isAfter(LocalDate.now())) {
            throw new IllegalArgumentException("Không thể nhận phòng ngay cho ngày nhận phòng trong tương lai");
        }
        if (request.getAmountPaid() != null && request.getAmountPaid().signum() < 0) {
            throw new IllegalArgumentException("Số tiền đã thanh toán không được âm");
        }

        // Kiểm tra sớm điều kiện tạo tài khoản (trước khi ghi bất kỳ dữ liệu nào)
        if (createAccount) {
            if (!StringUtils.hasText(request.getEmail())) {
                throw new IllegalArgumentException("Cần nhập email để tạo tài khoản cho khách");
            }
            if (request.getEmail().trim().length() > MAX_USERNAME_LENGTH) {
                throw new IllegalArgumentException("Email quá dài (tối đa " + MAX_USERNAME_LENGTH + " ký tự) để dùng làm tên đăng nhập");
            }
            if (request.getPhone().trim().length() < MIN_PASSWORD_LENGTH) {
                throw new IllegalArgumentException("Số điện thoại phải có ít nhất " + MIN_PASSWORD_LENGTH + " ký tự để làm mật khẩu mặc định");
            }
        }

        if ("MAINTENANCE".equalsIgnoreCase(room.getStatus())) {
            throw new IllegalArgumentException("Phòng " + room.getRoomNumber() + " hiện đang bảo trì (MAINTENANCE), không thể đặt phòng.");
        }

        if (checkInImmediately && checkInDate.isAfter(LocalDate.now())) {
            throw new IllegalArgumentException("Chỉ có thể nhận phòng ngay (Check-in ngay) khi ngày nhận phòng là hôm nay (" + LocalDate.now() + ")");
        }

        if (checkInImmediately && !"AVAILABLE".equalsIgnoreCase(room.getStatus())) {
            throw new IllegalArgumentException("Phòng " + room.getRoomNumber() + " hiện đang có trạng thái [" 
                    + room.getStatus() + "], không thể nhận phòng ngay lúc này.");
        }

        // Kiểm tra chống trùng lịch đặt phòng (Double booking check + Lazy Expiry sau timeout cọc) sau khi đã giữ khóa phòng
        LocalDateTime pendingExpiryThreshold = LocalDateTime.now().minusMinutes(bankConfig.getPaymentTimeoutMinutes());
        boolean isRoomBusy = bookingRoomRepository.existsOverlappingActiveBooking(
                room.getRoomId(), checkInDate, checkOutDate, pendingExpiryThreshold);

        if (isRoomBusy) {
            throw new ConflictException("Phòng " + room.getRoomNumber() + " đã có khách đặt trong khoảng thời gian này. Vui lòng chọn phòng khác!");
        }

        // Lấy thông tin tài khoản nhân viên lễ tân
        Account staffAccount = null;
        if (StringUtils.hasText(staffUsername)) {
            staffAccount = accountRepository.findByUsername(staffUsername).orElse(null);
        }

        BigDecimal amountPaid = request.getAmountPaid() != null ? request.getAmountPaid() : BigDecimal.ZERO;
        if (amountPaid.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Số tiền thanh toán tại quầy không được âm");
        }
        String paymentMethod = StringUtils.hasText(request.getPaymentMethod()) ? request.getPaymentMethod().toUpperCase() : "CASH";

        // Kiểm tra ca thu ngân chung (OPEN) của ngày/ca hôm nay nếu thu tiền mặt tại quầy
        CashierShift activeShift = cashierShiftService.findSharedOpenShiftEntity().orElse(null);
        if (amountPaid.compareTo(BigDecimal.ZERO) > 0 && "CASH".equalsIgnoreCase(paymentMethod) && activeShift == null) {
            throw new IllegalArgumentException("Hiện chưa có Ca thu ngân chung (Cashier Shift) nào đang mở. Vui lòng mở ca trước khi nhận tiền mặt tại quầy!");
        }

        // Tìm hoặc tạo hồ sơ khách hàng
        Customer customer = findOrCreateCustomer(request);

        // Tạo tài khoản đăng nhập cho khách (username = email, mật khẩu = số điện thoại)
        Account guestAccount = null;
        boolean accountCreated = false;
        if (createAccount && customer.getAccount() == null) {
            guestAccount = createGuestAccount(request);
            customer.setAccount(guestAccount);
            customer = customerRepository.save(customer);
            createLoyaltyIfMissing(customer);
            accountCreated = true;
        }

        // Tính toán tài chính
        long nights = financialCalculator.calculateNights(checkInDate, checkOutDate);
        BigDecimal basePrice = room.getRoomType() != null && room.getRoomType().getBasePrice() != null
                ? room.getRoomType().getBasePrice()
                : BigDecimal.ZERO;

        BigDecimal totalRoomCharge = financialCalculator.calculateTotalRoomCharge(basePrice, nights);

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

        // Xác định trạng thái ban đầu của đơn
        String bookingStatus;
        if (checkInImmediately) {
            bookingStatus = BookingStatus.CHECKED_IN.name();
        } else if (amountPaid.compareTo(depositRequired) >= 0) {
            bookingStatus = BookingStatus.CONFIRMED.name();
        } else {
            bookingStatus = BookingStatus.PENDING_DEPOSIT.name();
        }

        Booking booking = Booking.builder()
                .bookingCode(bookingCode)
                .customer(customer)
                .createdBy(staffAccount)
                .voucher(appliedVoucher)
                .checkInDate(checkInDate)
                .checkOutDate(checkOutDate)
                .guestCount(request.getGuestCount())
                .status(bookingStatus)
                .depositRequired(depositRequired)
                .source("WALK_IN")
                .note(appliedNote)
                .build();

        Booking savedBooking = bookingRepository.save(booking);

        BookingRoom bookingRoom = BookingRoom.builder()
                .booking(savedBooking)
                .room(room)
                .plannedCheckin(checkInDate)
                .plannedCheckout(checkOutDate)
                .actualCheckin(checkInImmediately ? LocalDateTime.now() : null)
                .status(checkInImmediately ? "OCCUPIED" : "RESERVED")
                .priceApplied(basePrice)
                .build();

        bookingRoomRepository.save(bookingRoom);

        // Nếu nhận phòng ngay, đổi trạng thái phòng sang OCCUPIED
        if (checkInImmediately) {
            room.setStatus("OCCUPIED");
            roomRepository.save(room);
        }

        // Tạo hóa đơn lưu trú ban đầu (DRAFT) — lưu roomCharge gốc và discountAmount riêng để tránh trừ trùng ở LiveFolio/ServiceOrder
        String invoiceNumber = "INV-" + bookingCode.replace("BK-", "");
        BigDecimal initialTax = financialCalculator.calculateTax(totalRoomCharge);
        BigDecimal estimatedGrandTotal = totalRoomCharge.add(initialTax).subtract(discountAmount).max(BigDecimal.ZERO);
        BigDecimal initialBalance = estimatedGrandTotal.subtract(amountPaid).max(BigDecimal.ZERO);
        Invoice invoice = Invoice.builder()
                .invoiceNumber(invoiceNumber)
                .booking(savedBooking)
                .roomCharge(totalRoomCharge)
                .serviceCharge(BigDecimal.ZERO)
                .taxAmount(initialTax)
                .discountAmount(discountAmount)
                .depositApplied(amountPaid)
                .totalAmount(initialBalance)
                .status("DRAFT")
                .issuedBy(staffAccount)
                .build();

        Invoice savedInvoice = invoiceRepository.save(invoice);

        if (amountPaid.compareTo(estimatedGrandTotal) > 0) {
            BigDecimal overpaid = amountPaid.subtract(estimatedGrandTotal);
            auditLogService.log(staffAccount, "CẢNH BÁO HOÀN TIỀN", "OVERPAYMENT_NEEDS_REFUND", "booking", Long.valueOf(savedBooking.getBookingId()),
                    "Khách Walk-in thanh toán DƯ " + overpaid + " VNĐ cho đơn " + bookingCode
                            + " (Đã thu: " + amountPaid + " VNĐ / Tổng dự kiến: " + estimatedGrandTotal + " VNĐ). Cần hoàn tiền thừa cho khách.");
            notificationService.notifyCircle(
                    "Overpayment detected",
                    "Walk-in booking " + bookingCode + " overpaid by " + overpaid + " VND — refund required",
                    "PAYMENT",
                    Long.valueOf(savedBooking.getBookingId())
            );
        }

        // Ghi nhận phiếu thu tiền tại quầy nếu có thanh toán
        if (amountPaid.compareTo(BigDecimal.ZERO) > 0) {
            Payment payment = Payment.builder()
                    .booking(savedBooking)
                    .invoice(savedInvoice)
                    .cashierShift("CASH".equalsIgnoreCase(paymentMethod) ? activeShift : null)
                    .type(PaymentType.DEPOSIT.name())
                    .method(paymentMethod)
                    .amount(amountPaid)
                    .receivedBy(staffAccount)
                    .note("Thu tiền tại quầy Lễ tân (Đơn Walk-in)")
                    .paidAt(LocalDateTime.now())
                    .build();

            paymentRepository.save(payment);
            log.info("Đã tạo phiếu thu tiền tại quầy: {} đ, phương thức: {}, Ca trực: {}", 
                    amountPaid, paymentMethod, activeShift != null ? activeShift.getCashierShiftId() : "Không gắn ca");
        }

        log.info("Nhân viên {} đã tạo thành công đơn đặt phòng tại quầy (Walk-in): {}, Phòng: {}, Check-in ngay: {}, Tạo tài khoản: {}", 
                staffUsername, bookingCode, room.getRoomNumber(), checkInImmediately, accountCreated);

        auditLogService.log(staffAccount, "ĐẶT PHÒNG", "WALKIN", "booking", Long.valueOf(savedBooking.getBookingId()),
                "Tạo đơn đặt phòng Walk-in mã " + bookingCode + " cho khách " + customer.getFullName() +
                        " (Phòng " + room.getRoomNumber() + ", " + checkInDate + " ➔ " + checkOutDate +
                        ", Thu tiền: " + amountPaid + " VNĐ, Check-in ngay: " + (checkInImmediately ? "Có" : "Không") +
                        ", Tạo tài khoản: " + (accountCreated ? "Có" : "Không") + ")");

        notificationService.notifyCircle("Walk-in booking created",
                "Booking " + bookingCode + " for " + customer.getFullName() + " (Room " + room.getRoomNumber() + ")",
                "BOOKING", Long.valueOf(savedBooking.getBookingId()), guestAccount);

        if (accountCreated && guestAccount != null) {
            auditLogService.log(staffAccount, "TÀI KHOẢN", "CREATE_GUEST_ACCOUNT", "account",
                    Long.valueOf(guestAccount.getAccountId()),
                    "Lễ tân tạo tài khoản khách hàng " + guestAccount.getUsername() + " từ đơn Walk-in " + bookingCode);
        }

        return customerBookingService.getBookingByCode(bookingCode);
    }

    @Override
    @Transactional(readOnly = true)
    public List<BookingDetailResponse> getAllBookings(String status, String keyword) {
        List<Booking> bookings;
        if (StringUtils.hasText(status)) {
            bookings = bookingRepository.findByStatus(status.trim().toUpperCase());
        } else {
            bookings = bookingRepository.findAll();
        }

        bookings.sort((a, b) -> {
            if (a.getCreatedAt() == null || b.getCreatedAt() == null) return 0;
            return b.getCreatedAt().compareTo(a.getCreatedAt());
        });

        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim().toLowerCase();
            bookings = bookings.stream()
                    .filter(b -> (b.getBookingCode() != null && b.getBookingCode().toLowerCase().contains(kw))
                            || (b.getCustomer() != null && b.getCustomer().getFullName() != null && b.getCustomer().getFullName().toLowerCase().contains(kw))
                            || (b.getCustomer() != null && b.getCustomer().getPhone() != null && b.getCustomer().getPhone().contains(kw)))
                    .collect(java.util.stream.Collectors.toList());
        }

        return bookings.stream()
                .map(b -> customerBookingService.getBookingByCode(b.getBookingCode()))
                .collect(java.util.stream.Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public BookingDetailResponse getBookingByCode(String bookingCode) {
        return customerBookingService.getBookingByCode(bookingCode);
    }

    @Override
    @Transactional
    public BookingDetailResponse confirmDepositManual(String bookingCode, String staffUsername) {
        return customerBookingService.confirmDepositManual(bookingCode, staffUsername);
    }

    @Override
    @Transactional
    public void cancelBooking(String bookingCode, String cancelReason, String staffUsername) {
        customerBookingService.cancelBooking(bookingCode, cancelReason, staffUsername);
    }

    /**
     * Tạo tài khoản đăng nhập cho khách: username = email, mật khẩu = số điện thoại (đã băm).
     * Không bao giờ ghi đè tài khoản đã tồn tại.
     */
    private Account createGuestAccount(WalkInBookingRequest request) {
        String email = request.getEmail().trim();
        String phone = request.getPhone().trim();

        if (accountRepository.existsByUsername(email) || accountRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("Email '" + email + "' đã có tài khoản trong hệ thống. "
                    + "Vui lòng bỏ chọn \"Tạo tài khoản cho khách\" hoặc dùng email khác.");
        }

        Role role = roleRepository.findByRoleCode("ROLE_CUSTOMER")
                .orElseThrow(() -> new IllegalStateException("Chưa cấu hình vai trò ROLE_CUSTOMER trong hệ thống"));

        Account account = Account.builder()
                .username(email)
                .passwordHash(passwordEncoder.encode(phone))
                .fullName(request.getFullName().trim())
                .email(email)
                .phone(phone)
                .role(role)
                .status("ACTIVE")
                .build();

        return accountRepository.save(account);
    }

    private void createLoyaltyIfMissing(Customer customer) {
        if (customerLoyaltyRepository.findByCustomer_CustomerId(customer.getCustomerId()).isEmpty()) {
            loyaltyTierRepository.findByTierCode("SEASHELL").ifPresent(tier ->
                    customerLoyaltyRepository.save(CustomerLoyalty.builder()
                            .customer(customer)
                            .tier(tier)
                            .totalStayDays(0)
                            .totalSpent(BigDecimal.ZERO)
                            .totalScore(BigDecimal.ZERO)
                            .build()));
        }
    }

    private Customer findOrCreateCustomer(WalkInBookingRequest request) {
        Customer customer = null;
        if (StringUtils.hasText(request.getIdNumber())) {
            customer = customerRepository.findByIdNumber(request.getIdNumber().trim()).orElse(null);
        }
        if (customer == null && StringUtils.hasText(request.getPhone())) {
            customer = customerRepository.findByPhone(request.getPhone().trim()).orElse(null);
        }

        if (customer != null) {
            customer.setFullName(request.getFullName().trim());
            if (StringUtils.hasText(request.getEmail())) {
                customer.setEmail(request.getEmail().trim());
            }
            if (StringUtils.hasText(request.getNationality())) {
                customer.setNationality(request.getNationality().trim());
            }
            if (StringUtils.hasText(request.getIdType())) {
                customer.setIdType(request.getIdType().trim());
            }
            return customerRepository.save(customer);
        }

        Customer newCustomer = Customer.builder()
                .fullName(request.getFullName().trim())
                .phone(request.getPhone().trim())
                .email(StringUtils.hasText(request.getEmail()) ? request.getEmail().trim() : null)
                .idType(StringUtils.hasText(request.getIdType()) ? request.getIdType().trim() : "CCCD")
                .idNumber(StringUtils.hasText(request.getIdNumber()) ? request.getIdNumber().trim() : null)
                .nationality(StringUtils.hasText(request.getNationality()) ? request.getNationality().trim() : "Vietnam")
                .build();

        return customerRepository.save(newCustomer);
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
}