package com.example.pbl6.service;

import com.example.pbl6.common.enums.*;
import com.example.pbl6.config.BankConfig;
import com.example.pbl6.dto.billing.CancelBookingRequest;
import com.example.pbl6.dto.billing.CancellationRefundResponse;
import com.example.pbl6.dto.billing.ExtendBookingRequest;
import com.example.pbl6.dto.billing.LiveFolioResponse;
import com.example.pbl6.dto.billing.ReconcilePaymentRequest;
import com.example.pbl6.dto.billing.SettlementRequest;
import com.example.pbl6.dto.billing.TransferRoomRequest;
import com.example.pbl6.dto.billing.UnmatchedPaymentResponse;
import com.example.pbl6.dto.booking.BankTransferQrResponse;
import com.example.pbl6.dto.service.ServiceOrderRequest;
import com.example.pbl6.dto.service.ServiceResponse;
import com.example.pbl6.dto.service.ServiceUsageResponse;
import com.example.pbl6.entity.*;
import com.example.pbl6.exception.ConflictException;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.*;
import com.example.pbl6.service.financial.FinancialCalculator;
import com.example.pbl6.service.financial.VietQrService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerBillingServiceImpl implements CustomerBillingService {

    private final ServiceRepository serviceRepository;
    private final ServiceUsageRepository serviceUsageRepository;
    private final BookingRepository bookingRepository;
    private final BookingRoomRepository bookingRoomRepository;
    private final RoomRepository roomRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final AccountRepository accountRepository;
    private final FinancialCalculator financialCalculator;
    private final VietQrService vietQrService;
    private final LoyaltyService loyaltyService;
    private final VoucherRepository voucherRepository;
    private final CustomerLoyaltyRepository customerLoyaltyRepository;
    private final TierBenefitRepository tierBenefitRepository;
    private final LoyaltyTransactionRepository loyaltyTransactionRepository;
    private final LoyaltyTierRepository loyaltyTierRepository;
    private final ServiceRequestRepository serviceRequestRepository;
    private final CustomerRepository customerRepository;
    private final CashierShiftService cashierShiftService;
    private final RoomCleaningRequestRepository roomCleaningRequestRepository;
    private final AuditLogService auditLogService;
    private final AuditLogRepository auditLogRepository;
    private final BankConfig bankConfig;
    private final NotificationService notificationService;
    private final LoyaltyBenefitSupport loyaltyBenefitSupport;
    @org.springframework.context.annotation.Lazy
    private final VoucherService voucherService;

    @Override
    @Transactional(readOnly = true)
    public List<ServiceResponse> getActiveServices(Integer categoryId) {
        List<com.example.pbl6.entity.Service> services;
        if (categoryId != null && categoryId > 0) {
            services = serviceRepository.findByCategory_CategoryIdAndIsActiveTrue(categoryId);
        } else {
            services = serviceRepository.findByIsActiveTrue();
        }

        return services.stream()
                .map(s -> ServiceResponse.builder()
                        .serviceId(s.getServiceId())
                        .categoryName(s.getCategory() != null ? s.getCategory().getCategoryName() : "Khác")
                        .serviceName(s.getServiceName())
                        .unitPrice(s.getUnitPrice())
                        .unit(s.getUnit())
                        .isActive(s.getIsActive())
                        .build())
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public ServiceUsageResponse orderInStayService(ServiceOrderRequest request, String username) {
        // Khóa dòng booking để chống Lost Update trên Invoice.serviceCharge khi gọi nhiều dịch vụ đồng thời
        Booking booking = bookingRepository.findByBookingCodeForUpdate(request.getBookingCode())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + request.getBookingCode()));

        if (!BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Chỉ có thể gọi dịch vụ khi khách đang lưu trú (CHECKED_IN). Hiện tại: " + booking.getStatus());
        }

        Account recordedByAccount = null;
        if (StringUtils.hasText(username)) {
            recordedByAccount = accountRepository.findByUsername(username).orElse(null);
        }

        // Kiểm tra quyền sở hữu booking nếu người gọi là tài khoản khách hàng (chống IDOR gọi dịch vụ vào phòng khách khác)
        if (recordedByAccount != null && recordedByAccount.getRole() != null) {
            String roleCode = recordedByAccount.getRole().getRoleCode();
            boolean isCustomerRole = "ROLE_CUSTOMER".equalsIgnoreCase(roleCode) || "CUSTOMER".equalsIgnoreCase(roleCode);
            if (isCustomerRole) {
                Customer bookingCustomer = booking.getCustomer();
                boolean ownsBooking = bookingCustomer != null
                        && bookingCustomer.getAccount() != null
                        && recordedByAccount.getAccountId().equals(bookingCustomer.getAccount().getAccountId());
                if (!ownsBooking) {
                    throw new AccessDeniedException("Bạn không có quyền gọi dịch vụ cho đơn đặt phòng của khách khác");
                }
            }
        }

        com.example.pbl6.entity.Service serviceEntity = serviceRepository.findById(request.getServiceId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dịch vụ với ID: " + request.getServiceId()));

        if (Boolean.FALSE.equals(serviceEntity.getIsActive())) {
            throw new IllegalArgumentException("Dịch vụ này hiện đang tạm ngưng cung cấp");
        }

        int quantity = request.getQuantity() != null && request.getQuantity() > 0 ? request.getQuantity() : 1;
        BigDecimal unitPrice = serviceEntity.getUnitPrice() != null ? serviceEntity.getUnitPrice() : BigDecimal.ZERO;
        BigDecimal totalPrice = unitPrice.multiply(BigDecimal.valueOf(quantity)).setScale(2, RoundingMode.HALF_UP);

        // Tìm hóa đơn DRAFT liên kết với đơn nếu có
        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        Invoice activeInvoice = invoices.stream()
                .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(null);

        ServiceUsage usage = ServiceUsage.builder()
                .booking(booking)
                .service(serviceEntity)
                .invoice(activeInvoice)
                .quantity(quantity)
                .unitPriceApplied(unitPrice)
                .discountAmount(BigDecimal.ZERO)
                .totalPrice(totalPrice)
                .status("PENDING")
                .recordedBy(recordedByAccount)
                .build();

        ServiceUsage savedUsage = serviceUsageRepository.save(usage);

        // Đăng ký ServiceRequest gắn trực tiếp serviceUsage (ưu tiên phòng đang hoạt động, bỏ qua chặng đã đổi/hủy)
        try {
            List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
            Room room = bookingRooms.stream()
                    .filter(br -> br.getRoom() != null && "CHECKED_IN".equalsIgnoreCase(br.getStatus()))
                    .reduce((first, second) -> second)
                    .map(BookingRoom::getRoom)
                    .orElseGet(() -> bookingRooms.stream()
                            .filter(br -> br.getRoom() != null
                                    && !"TRANSFERRED".equalsIgnoreCase(br.getStatus())
                                    && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                            .reduce((first, second) -> second)
                            .map(BookingRoom::getRoom)
                            .orElseGet(() -> bookingRooms.stream()
                                    .filter(br -> br.getRoom() != null)
                                    .reduce((first, second) -> second)
                                    .map(BookingRoom::getRoom)
                                    .orElse(null)));

            Customer customer = booking.getCustomer();
            if (room != null && customer != null) {
                ServiceRequest serviceReq = ServiceRequest.builder()
                        .booking(booking)
                        .room(room)
                        .service(serviceEntity)
                        .customer(customer)
                        .serviceUsage(savedUsage)
                        .quantity(quantity)
                        .feeAmount(totalPrice)
                        .status("PENDING")
                        .note(request.getNote())
                        .invoice(activeInvoice)
                        .requestedAt(LocalDateTime.now())
                        .build();
                ServiceRequest savedReq = serviceRequestRepository.save(serviceReq);
                log.info("Đã tạo ServiceRequest #{} cho phòng {} (Đơn {})",
                        savedReq.getServiceRequestId(), room.getRoomNumber(), booking.getBookingCode());
            } else {
                log.warn("Bỏ qua tạo ServiceRequest cho đơn {} do thiếu phòng hoặc hồ sơ khách hàng", booking.getBookingCode());
            }
        } catch (Exception e) {
            log.warn("Không thể tạo ServiceRequest đồng bộ: {}", e.getMessage());
        }

        // Nếu đã có Invoice, tính lại tổng serviceCharge từ DB để tránh Lost Update
        if (activeInvoice != null) {
            BigDecimal newServiceCharge = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                    .filter(u -> !"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus()))
                    .map(u -> u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            activeInvoice.setServiceCharge(newServiceCharge);

            BigDecimal roomCharge = activeInvoice.getRoomCharge() != null ? activeInvoice.getRoomCharge() : BigDecimal.ZERO;
            BigDecimal subtotal = roomCharge.add(newServiceCharge);
            BigDecimal tax = financialCalculator.calculateTax(subtotal);
            activeInvoice.setTaxAmount(tax);

            BigDecimal depositApplied = activeInvoice.getDepositApplied() != null ? activeInvoice.getDepositApplied() : BigDecimal.ZERO;
            BigDecimal manualDiscount = resolveBookingVoucherDiscount(booking, activeInvoice, roomCharge);
            activeInvoice.setDiscountAmount(manualDiscount);
            BigDecimal loyaltyDiscount = calculateLoyaltyRoomDiscount(booking, roomCharge);
            activeInvoice.setLoyaltyDiscountAmount(loyaltyDiscount);
            BigDecimal finalTotal = subtotal.add(tax).subtract(manualDiscount).subtract(loyaltyDiscount).subtract(depositApplied);
            activeInvoice.setTotalAmount(finalTotal.compareTo(BigDecimal.ZERO) > 0 ? finalTotal : BigDecimal.ZERO);

            invoiceRepository.save(activeInvoice);
        }

        log.info("Đơn {} đã order {} x {} (Tổng: {}đ)",
                booking.getBookingCode(), serviceEntity.getServiceName(), quantity, totalPrice);

        Customer orderingGuest = booking.getCustomer();
        notificationService.notifyCircle("New service order",
                serviceEntity.getServiceName() + " x" + quantity + " (Booking " + booking.getBookingCode() + ")",
                "SERVICE_REQUEST", Long.valueOf(booking.getBookingId()),
                orderingGuest != null ? orderingGuest.getAccount() : null);

        return mapToServiceUsageResponse(savedUsage);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isBookingOwnedBy(String bookingCode, String username) {
        return bookingRepository.findByBookingCode(bookingCode)
                .map(Booking::getCustomer)
                .map(Customer::getAccount)
                .map(a -> a.getUsername().equalsIgnoreCase(username))
                .orElse(false);
    }

    @Override
    @Transactional(readOnly = true)
    public LiveFolioResponse getLiveFolio(String bookingCode) {
        Booking booking = bookingRepository.findByBookingCode(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        List<BookingRoom> activeBookingRooms = bookingRooms.stream()
                .filter(br -> !"TRANSFERRED".equalsIgnoreCase(br.getStatus()) && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                .toList();
        List<BookingRoom> displayBookingRooms = activeBookingRooms.isEmpty() ? bookingRooms : activeBookingRooms;

        BookingRoom firstBookingRoom = displayBookingRooms.isEmpty() ? null : displayBookingRooms.get(0);
        Room primaryRoom = (firstBookingRoom != null && firstBookingRoom.getRoom() != null) ? firstBookingRoom.getRoom() : null;

        String roomNumber = displayBookingRooms.stream()
                .map(BookingRoom::getRoom)
                .filter(java.util.Objects::nonNull)
                .map(Room::getRoomNumber)
                .filter(StringUtils::hasText)
                .collect(Collectors.joining(", "));
        if (!StringUtils.hasText(roomNumber)) {
            roomNumber = primaryRoom != null ? primaryRoom.getRoomNumber() : "N/A";
        }
        String roomTypeName = displayBookingRooms.stream()
                .map(BookingRoom::getRoom)
                .filter(java.util.Objects::nonNull)
                .map(Room::getRoomType)
                .filter(java.util.Objects::nonNull)
                .map(RoomType::getTypeName)
                .filter(StringUtils::hasText)
                .distinct()
                .collect(Collectors.joining(", "));
        if (!StringUtils.hasText(roomTypeName)) {
            roomTypeName = "N/A";
        }

        long nights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());
        // Cộng dồn tiền phòng theo từng chặng BookingRoom (hỗ trợ cả đơn nhiều phòng và đổi phòng giữa kỳ)
        BigDecimal pricePerNight = BigDecimal.ZERO;
        BigDecimal roomCharge = BigDecimal.ZERO;
        for (BookingRoom br : bookingRooms) {
            if ("CANCELED".equalsIgnoreCase(br.getStatus())) continue;
            BigDecimal segPrice = resolveBookingRoomPrice(br);
            long segNights = resolveSegmentNights(br, nights);
            roomCharge = roomCharge.add(financialCalculator.calculateTotalRoomCharge(segPrice, segNights));
            if (!"TRANSFERRED".equalsIgnoreCase(br.getStatus())) {
                pricePerNight = pricePerNight.add(segPrice);
            }
        }

        // Lấy danh sách dịch vụ đã dùng
        List<ServiceUsage> usages = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId());
        List<ServiceUsageResponse> usageResponses = usages.stream()
                .map(this::mapToServiceUsageResponse)
                .collect(Collectors.toList());

        BigDecimal serviceCharge = usages.stream()
                .filter(u -> !"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus()))
                .map(u -> u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        Invoice activeInvoice = invoices.stream()
                .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(null);

        BigDecimal subtotal = roomCharge.add(serviceCharge);
        BigDecimal taxAmount = financialCalculator.calculateTax(subtotal);
        BigDecimal manualDiscountAmount = resolveBookingVoucherDiscount(booking, activeInvoice, roomCharge);
        BigDecimal loyaltyDiscountAmount;
        if (activeInvoice != null && InvoiceStatus.PAID.name().equalsIgnoreCase(activeInvoice.getStatus())) {
            loyaltyDiscountAmount = activeInvoice.getLoyaltyDiscountAmount() != null
                    ? activeInvoice.getLoyaltyDiscountAmount() : BigDecimal.ZERO;
        } else {
            loyaltyDiscountAmount = calculateLoyaltyRoomDiscount(booking, roomCharge);
        }
        BigDecimal discountAmount = manualDiscountAmount.add(loyaltyDiscountAmount);
        BigDecimal totalAmount = subtotal.add(taxAmount).subtract(discountAmount).max(BigDecimal.ZERO);

        // A PAID invoice is the immutable checkout snapshot. Historical bookings
        // must not be recalculated using current room rates, service prices, tax,
        // or loyalty-tier benefits.
        boolean invoiceAlreadyPaid = activeInvoice != null
                && InvoiceStatus.PAID.name().equalsIgnoreCase(activeInvoice.getStatus());
        if (invoiceAlreadyPaid) {
            roomCharge = activeInvoice.getRoomCharge() != null ? activeInvoice.getRoomCharge() : BigDecimal.ZERO;
            serviceCharge = activeInvoice.getServiceCharge() != null ? activeInvoice.getServiceCharge() : BigDecimal.ZERO;
            subtotal = roomCharge.add(serviceCharge);
            taxAmount = activeInvoice.getTaxAmount() != null ? activeInvoice.getTaxAmount() : BigDecimal.ZERO;
            manualDiscountAmount = activeInvoice.getDiscountAmount() != null
                    ? activeInvoice.getDiscountAmount() : BigDecimal.ZERO;
            loyaltyDiscountAmount = activeInvoice.getLoyaltyDiscountAmount() != null
                    ? activeInvoice.getLoyaltyDiscountAmount() : BigDecimal.ZERO;
            discountAmount = manualDiscountAmount.add(loyaltyDiscountAmount);
            // totalAmount is the finalized invoice amount before deposit payments.
            totalAmount = activeInvoice.getTotalAmount() != null
                    ? activeInvoice.getTotalAmount()
                    : subtotal.add(taxAmount).subtract(discountAmount).max(BigDecimal.ZERO);
        }

        // Tiền cọc đã nộp và tiền tất toán đã nộp
        List<Payment> payments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        BigDecimal depositPaid = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (depositPaid.compareTo(BigDecimal.ZERO) == 0 && activeInvoice != null && activeInvoice.getDepositApplied() != null && activeInvoice.getDepositApplied().compareTo(BigDecimal.ZERO) > 0) {
            depositPaid = activeInvoice.getDepositApplied();
        }

        if (depositPaid.compareTo(BigDecimal.ZERO) == 0 &&
                (BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus()))) {
            if (booking.getDepositRequired() != null && booking.getDepositRequired().compareTo(BigDecimal.ZERO) > 0) {
                depositPaid = booking.getDepositRequired();
            }
        }

        BigDecimal settlementPaid = payments.stream()
                .filter(p -> PaymentType.SETTLEMENT.name().equalsIgnoreCase(p.getType()) || "PAYMENT".equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalPaidAll = depositPaid.add(settlementPaid);
        BigDecimal rawBalance = totalAmount.subtract(totalPaidAll);
        BigDecimal overpaidAmount = rawBalance.compareTo(BigDecimal.ZERO) < 0
                ? rawBalance.abs().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        BigDecimal remainingBalance = rawBalance;
        if (remainingBalance.compareTo(BigDecimal.ZERO) < 0 || BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus())) {
            remainingBalance = BigDecimal.ZERO;
        }

        boolean isFullySettled = remainingBalance.compareTo(BigDecimal.ZERO) <= 0;

        // Thống kê quá hạn trả phòng, trả phòng sớm (ước tính phí 50%) & yêu cầu dịch vụ đang mở
        LocalDate today = LocalDate.now();
        boolean isCheckedIn = BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus());
        long overdueNights = (isCheckedIn && booking.getCheckOutDate() != null && today.isAfter(booking.getCheckOutDate()))
                ? java.time.temporal.ChronoUnit.DAYS.between(booking.getCheckOutDate(), today)
                : 0L;
        boolean earlyCheckoutEligible = isCheckedIn && booking.getCheckOutDate() != null && today.isBefore(booking.getCheckOutDate());
        BigDecimal earlyCheckoutFeeEstimate = BigDecimal.ZERO;
        BigDecimal earlyCheckoutRoomChargeEstimate = roomCharge;
        if (earlyCheckoutEligible) {
            EarlyCheckoutCalculation earlyCalc = calculateEarlyCheckoutRoomCharge(booking, bookingRooms, today);
            earlyCheckoutFeeEstimate = earlyCalc.fee();
            earlyCheckoutRoomChargeEstimate = earlyCalc.totalRoomCharge();
        }

        List<ServiceRequest> openRequests = serviceRequestRepository.findByBooking_BookingIdAndStatusIn(
                booking.getBookingId(), List.of("PENDING", "IN_PROGRESS", "DELIVERING"));
        List<String> openRequestSummaries = openRequests.stream()
                .map(sr -> "#" + sr.getServiceRequestId() + " (" + sr.getStatus() + "): "
                        + (sr.getService() != null ? sr.getService().getServiceName() : "Dịch vụ")
                        + " x" + (sr.getQuantity() != null ? sr.getQuantity() : 1))
                .toList();

        BankTransferQrResponse settlementQr = null;
        if (!isFullySettled && !BookingStatus.CANCELED.name().equalsIgnoreCase(booking.getStatus())) {
            settlementQr = vietQrService.generateSettlementQr(booking.getBookingCode(), remainingBalance);
        }

        Customer customer = booking.getCustomer();

        return LiveFolioResponse.builder()
                .bookingCode(booking.getBookingCode())
                .bookingStatus(booking.getStatus())
                .customerName(customer != null ? customer.getFullName() : "N/A")
                .customerPhone(customer != null ? customer.getPhone() : "N/A")
                .roomNumber(roomNumber)
                .roomTypeName(roomTypeName)
                .checkInDate(booking.getCheckInDate())
                .checkOutDate(booking.getCheckOutDate())
                .nights(nights)
                .pricePerNight(pricePerNight)
                .roomCharge(roomCharge)
                .serviceCharge(serviceCharge)
                .subtotal(subtotal)
                .taxRate(BigDecimal.valueOf(10.0))
                .taxAmount(taxAmount)
                .discountAmount(discountAmount)
                .totalAmount(totalAmount)
                .depositPaid(depositPaid)
                .remainingBalance(remainingBalance)
                .overpaidAmount(overpaidAmount)
                .overdueNights(overdueNights)
                .earlyCheckoutEligible(earlyCheckoutEligible)
                .earlyCheckoutFeeEstimate(earlyCheckoutFeeEstimate)
                .earlyCheckoutRoomChargeEstimate(earlyCheckoutRoomChargeEstimate)
                .openServiceRequestsCount(openRequests.size())
                .openServiceRequestSummaries(openRequestSummaries)
                .isFullySettled(isFullySettled)
                .services(loyaltyBenefitSupport.withBillLines(usageResponses, booking.getBookingId()))
                .settlementQr(settlementQr)
                .build();
    }

    @Override
    @Transactional
    public void checkInGuest(String bookingCode, String staffUsername) {
        // Khóa trực tiếp theo bookingCode (không SELECT trước để tránh Hibernate L1 cache giữ status cũ)
        Booking booking = bookingRepository.findByBookingCodeForUpdate(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        if (!BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Đơn đặt phòng chỉ có thể Check-in khi đã được xác nhận cọc (CONFIRMED). Hiện tại: " + booking.getStatus());
        }

        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(br -> !"TRANSFERRED".equalsIgnoreCase(br.getStatus()) && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                .sorted(java.util.Comparator.comparing(br -> br.getRoom() != null ? br.getRoom().getRoomId() : Integer.MAX_VALUE))
                .toList();
        for (BookingRoom br : bookingRooms) {
            if (br.getRoom() != null) {
                Room lockedRoom = roomRepository.findByIdForUpdate(br.getRoom().getRoomId())
                        .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng với ID: " + br.getRoom().getRoomId()));
                if (!RoomStatus.AVAILABLE.name().equalsIgnoreCase(lockedRoom.getStatus())) {
                    throw new ConflictException("Phòng " + lockedRoom.getRoomNumber()
                            + " hiện đang ở trạng thái [" + lockedRoom.getStatus()
                            + "], chưa sẵn sàng để Check-in! Vui lòng hoàn tất dọn phòng/trả phòng trước hoặc đổi sang phòng khác.");
                }
            }
        }

        booking.setStatus(BookingStatus.CHECKED_IN.name());
        bookingRepository.save(booking);

        for (BookingRoom br : bookingRooms) {
            br.setStatus(BookingStatus.CHECKED_IN.name());
            br.setActualCheckin(LocalDateTime.now());
            bookingRoomRepository.save(br);

            Room room = br.getRoom();
            if (room != null) {
                room.setStatus(RoomStatus.OCCUPIED.name());
                roomRepository.save(room);
            }
        }

        log.info("Check-in thành công cho khách đơn {}. Phòng chuyển sang OCCUPIED.", bookingCode);
        auditLogService.log("ĐẶT PHÒNG", "CHECK_IN", "booking", Long.valueOf(booking.getBookingId()),
                "Lễ tân " + staffUsername + " thực hiện Check-in nhận phòng cho đơn đặt phòng " + bookingCode);

        Customer checkedInGuest = booking.getCustomer();
        notificationService.notifyCircle("Guest checked in", "Booking " + bookingCode + " checked in", "BOOKING",
                Long.valueOf(booking.getBookingId()), checkedInGuest != null ? checkedInGuest.getAccount() : null);
    }

    @Override
    @Transactional
    public LiveFolioResponse settleCheckout(String bookingCode, SettlementRequest request, String cashierUsername) {
        // Khóa trực tiếp theo bookingCode để tránh Hibernate L1 cache đọc status cũ khi 2 request chạy song song
        Booking booking = bookingRepository.findByBookingCodeForUpdate(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        if (BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Đơn đặt phòng này đã hoàn tất thủ tục Check-out trước đó");
        }

        if (!BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Chỉ có thể Check-out và tất toán cho đơn đang ở trạng thái CHECKED_IN. Hiện tại: " + booking.getStatus());
        }

        Account cashierAccount = null;
        if (StringUtils.hasText(cashierUsername)) {
            cashierAccount = accountRepository.findByUsername(cashierUsername).orElse(null);
        }

        // Kiểm tra các yêu cầu dịch vụ đang mở (PENDING / IN_PROGRESS / DELIVERING) trước khi chốt hóa đơn Check-out
        List<ServiceRequest> openServiceRequests = serviceRequestRepository.findByBooking_BookingIdAndStatusIn(
                booking.getBookingId(), List.of("PENDING", "IN_PROGRESS", "DELIVERING"));
        boolean isWebhookCall = "SYSTEM_WEBHOOK".equalsIgnoreCase(cashierUsername);
        boolean autoCancelOpen = request != null && Boolean.TRUE.equals(request.getCancelOpenServiceRequests());
        if (!openServiceRequests.isEmpty() && !autoCancelOpen && !isWebhookCall) {
            String listStr = openServiceRequests.stream()
                    .map(sr -> "#" + sr.getServiceRequestId() + " (" + sr.getStatus() + " - "
                            + (sr.getService() != null ? sr.getService().getServiceName() : "Dịch vụ") + ")")
                    .collect(Collectors.joining(", "));
            throw new ConflictException("Không thể Check-out vì vẫn còn " + openServiceRequests.size()
                    + " yêu cầu dịch vụ chưa hoàn tất: " + listStr
                    + ". Vui lòng hoàn tất hoặc xác nhận hủy các phiếu đang mở trước khi quyết toán.");
        }
        if (!openServiceRequests.isEmpty() && autoCancelOpen) {
            for (ServiceRequest sr : openServiceRequests) {
                sr.setStatus("CANCELED");
                sr.setNote((StringUtils.hasText(sr.getNote()) ? sr.getNote() + " | " : "")
                        + "Tự động hủy khi Check-out đơn " + booking.getBookingCode());
                serviceRequestRepository.save(sr);
                if (sr.getServiceUsage() != null
                        && !"BILLED".equalsIgnoreCase(sr.getServiceUsage().getStatus())
                        && !"CANCELED".equalsIgnoreCase(sr.getServiceUsage().getStatus())) {
                    sr.getServiceUsage().setStatus("CANCELED");
                    serviceUsageRepository.save(sr.getServiceUsage());
                }
            }
            auditLogService.log(cashierAccount, "DỊCH VỤ", "AUTO_CANCEL_ON_CHECKOUT", "booking", Long.valueOf(booking.getBookingId()),
                    "Tự động hủy " + openServiceRequests.size() + " yêu cầu dịch vụ đang mở khi Check-out đơn " + booking.getBookingCode());
            notificationService.notifyCircle("Service requests canceled on checkout",
                    openServiceRequests.size() + " open service request(s) for " + booking.getBookingCode() + " were canceled at check-out",
                    "SERVICE", Long.valueOf(booking.getBookingId()));
        }

        List<BookingRoom> allBookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        LiveFolioResponse folio = getLiveFolio(bookingCode);

        // Áp dụng chính sách trả phòng sớm (ACTUAL_PLUS_FEE: đêm thực tế + 50% phí các đêm còn lại) hoặc quá hạn trả phòng
        LocalDate today = LocalDate.now();
        String earlyPolicy = (request != null && StringUtils.hasText(request.getEarlyCheckoutPolicy()))
                ? request.getEarlyCheckoutPolicy().trim().toUpperCase()
                : "FULL_STAY";
        BigDecimal finalRoomCharge = folio.getRoomCharge();
        String policyAuditSuffix = "";

        if ("ACTUAL_PLUS_FEE".equals(earlyPolicy) && booking.getCheckOutDate() != null && today.isBefore(booking.getCheckOutDate())) {
            EarlyCheckoutCalculation earlyCalc = calculateEarlyCheckoutRoomCharge(booking, allBookingRooms, today);
            finalRoomCharge = earlyCalc.totalRoomCharge();
            policyAuditSuffix = " [Trả sớm - Phí 50% đêm còn lại: " + earlyCalc.fee() + " VNĐ]";
        } else if (request != null && Boolean.TRUE.equals(request.getChargeOverstayNights())
                && booking.getCheckOutDate() != null && today.isAfter(booking.getCheckOutDate())) {
            long overdueNights = java.time.temporal.ChronoUnit.DAYS.between(booking.getCheckOutDate(), today);
            BigDecimal activeNightlyRate = allBookingRooms.stream()
                    .filter(br -> !"TRANSFERRED".equalsIgnoreCase(br.getStatus()) && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                    .map(this::resolveBookingRoomPrice)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal overstayCharge = financialCalculator.calculateTotalRoomCharge(activeNightlyRate, overdueNights);
            finalRoomCharge = finalRoomCharge.add(overstayCharge);
            policyAuditSuffix = " [Quá hạn " + overdueNights + " đêm: +" + overstayCharge + " VNĐ]";
        }

        // Tìm hoặc tạo Invoice
        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        Invoice invoice = invoices.stream()
                .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(null);

        if (invoice == null) {
            invoice = Invoice.builder()
                    .invoiceNumber("INV-" + booking.getBookingCode())
                    .booking(booking)
                    .build();
        }

        BigDecimal finalServiceCharge = folio.getServiceCharge() != null ? folio.getServiceCharge() : BigDecimal.ZERO;
        BigDecimal finalSubtotal = finalRoomCharge.add(finalServiceCharge);
        BigDecimal finalTaxAmount = financialCalculator.calculateTax(finalSubtotal);
        BigDecimal storedManualDiscount = resolveBookingVoucherDiscount(booking, invoice, finalRoomCharge);
        BigDecimal storedLoyaltyDiscount = calculateLoyaltyRoomDiscount(booking, finalRoomCharge);
        BigDecimal finalDiscountAmount = storedManualDiscount.add(storedLoyaltyDiscount);
        BigDecimal finalTotalAmount = finalSubtotal.add(finalTaxAmount).subtract(finalDiscountAmount).max(BigDecimal.ZERO);

        List<Payment> existingPayments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        BigDecimal existingSettlementPaid = existingPayments.stream()
                .filter(p -> PaymentType.SETTLEMENT.name().equalsIgnoreCase(p.getType()) || "PAYMENT".equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalAlreadyPaid = (folio.getDepositPaid() != null ? folio.getDepositPaid() : BigDecimal.ZERO)
                .add(existingSettlementPaid);
        BigDecimal remaining = finalTotalAmount.subtract(totalAlreadyPaid).max(BigDecimal.ZERO);

        if (request != null && request.getAmount() != null && request.getAmount().signum() < 0) {
            throw new IllegalArgumentException("Số tiền thanh toán không được âm");
        }

        BigDecimal paymentAmount = (request != null && request.getAmount() != null && request.getAmount().compareTo(BigDecimal.ZERO) > 0)
                ? request.getAmount()
                : remaining;
        // Cho phép lệch dưới 1 VNĐ do làm tròn
        if (remaining.subtract(paymentAmount).compareTo(BigDecimal.ONE) >= 0) {
            throw new IllegalArgumentException("Số tiền thanh toán (" + paymentAmount.toPlainString()
                    + " VNĐ) nhỏ hơn số dư cần tất toán (" + remaining.toPlainString()
                    + " VNĐ). Không thể chốt Check-out khi chưa thanh toán đủ.");
        }

        // Cash can only be collected while a shared cashier shift is open (checked before anything is changed)
        if (paymentAmount.compareTo(BigDecimal.ZERO) > 0) {
            String settleMethod = (request != null && StringUtils.hasText(request.getPaymentMethod()))
                    ? request.getPaymentMethod()
                    : PaymentMethod.CASH.name();
            if ("CASH".equalsIgnoreCase(settleMethod) && cashierShiftService.findSharedOpenShiftEntity().isEmpty()) {
                throw new IllegalArgumentException("Hiện chưa có Ca thu ngân chung (Cashier Shift) nào đang mở. Vui lòng mở ca trước khi thu tiền mặt tất toán tại quầy!");
            }
        }

        // Cập nhật Invoice sang PAID
        invoice.setRoomCharge(finalRoomCharge);
        invoice.setServiceCharge(finalServiceCharge);
        invoice.setTaxAmount(finalTaxAmount);
        invoice.setDiscountAmount(storedManualDiscount);
        invoice.setLoyaltyDiscountAmount(storedLoyaltyDiscount);
        invoice.setDepositApplied(folio.getDepositPaid());
        invoice.setTotalAmount(finalTotalAmount);
        invoice.setStatus(InvoiceStatus.PAID.name());
        invoice.setIssuedBy(cashierAccount);
        invoice.setIssuedAt(LocalDateTime.now());
        invoice = invoiceRepository.save(invoice);

        // Kiểm tra chuyển khoản/thanh toán dư (Overpayment) -> ghi cảnh báo hoàn tiền thừa
        BigDecimal totalPaidIncludingNow = totalAlreadyPaid.add(paymentAmount);
        if (totalPaidIncludingNow.compareTo(finalTotalAmount) > 0) {
            BigDecimal overpaid = totalPaidIncludingNow.subtract(finalTotalAmount).setScale(2, RoundingMode.HALF_UP);
            auditLogService.log(cashierAccount, "CẢNH BÁO HOÀN TIỀN", "OVERPAYMENT_NEEDS_REFUND", "booking", Long.valueOf(booking.getBookingId()),
                    "Đơn " + booking.getBookingCode() + " thanh toán DƯ " + overpaid + " VNĐ (Đã thu: "
                            + totalPaidIncludingNow + " VNĐ / Tổng hóa đơn: " + finalTotalAmount + " VNĐ). Cần hoàn tiền thừa cho khách.");
            notificationService.notifyCircle("Overpayment refund needed",
                    "Booking " + booking.getBookingCode() + " overpaid by " + overpaid + " VND — refund due",
                    "PAYMENT", Long.valueOf(booking.getBookingId()));
        }

        // Payment must be saved after the Invoice is persisted (Invoice may be newly created above)
        // Tạo bản ghi Payment SETTLEMENT nếu có số tiền thanh toán
        if (paymentAmount.compareTo(BigDecimal.ZERO) > 0) {
            String method = (request != null && StringUtils.hasText(request.getPaymentMethod()))
                    ? request.getPaymentMethod()
                    : PaymentMethod.CASH.name();

            CashierShift openShift = cashierShiftService.findSharedOpenShiftEntity().orElse(null);

            Payment payment = Payment.builder()
                    .booking(booking)
                    .invoice(invoice)
                    .cashierShift("CASH".equalsIgnoreCase(method) ? openShift : null)
                    .type(PaymentType.SETTLEMENT.name())
                    .method(method)
                    .amount(paymentAmount)
                    .receivedBy(cashierAccount)
                    .approvedBy(cashierAccount)
                    .note((request != null && StringUtils.hasText(request.getNote()))
                            ? request.getNote()
                            : "Thanh toán tất toán khi trả phòng")
                    .paidAt(LocalDateTime.now())
                    .build();
            paymentRepository.save(payment);
        }

        // Cập nhật trạng thái tất cả ServiceUsage sang BILLED
        List<ServiceUsage> usages = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId());
        for (ServiceUsage u : usages) {
            if (!"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus())) {
                u.setInvoice(invoice);
                u.setStatus("BILLED");
                serviceUsageRepository.save(u);
            }
        }

        // Cập nhật Booking sang CHECKED_OUT
        booking.setStatus(BookingStatus.CHECKED_OUT.name());
        bookingRepository.save(booking);

        // Cập nhật các BookingRoom đang ở sang CHECKED_OUT, Room sang CLEANING và tạo RoomCleaningRequest (bỏ qua phòng đã TRANSFERRED/CANCELED)
        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        for (BookingRoom br : bookingRooms) {
            if ("TRANSFERRED".equalsIgnoreCase(br.getStatus()) || "CANCELED".equalsIgnoreCase(br.getStatus())) {
                continue;
            }
            br.setStatus(BookingStatus.CHECKED_OUT.name());
            br.setActualCheckout(LocalDateTime.now());
            bookingRoomRepository.save(br);

            Room room = br.getRoom();
            if (room != null) {
                room.setStatus(RoomStatus.CLEANING.name());
                roomRepository.save(room);

                RoomCleaningRequest cleaningReq = RoomCleaningRequest.builder()
                        .room(room)
                        .booking(booking)
                        .requestedBy(cashierAccount)
                        .priority("HIGH")
                        .status("PENDING")
                        .note("Khách trả phòng (Check-out đơn " + booking.getBookingCode() + ") - Cần dọn phòng đón khách mới")
                        .build();
                roomCleaningRequestRepository.save(cleaningReq);
            }
        }

        log.info("Đã tất toán hóa đơn và Check-out thành công cho đơn {}. Phòng chuyển sang CLEANING để dọn dẹp.", bookingCode);
        auditLogService.log(cashierAccount, "ĐẶT PHÒNG", "CHECK_OUT", "booking", Long.valueOf(booking.getBookingId()),
                "Tất toán hóa đơn & Check-out phòng cho đơn " + bookingCode + " (Thu ngân: " + (cashierAccount != null ? cashierAccount.getUsername() : cashierUsername) +
                        ", Phương thức: " + (request != null ? request.getPaymentMethod() : "CASH") + ", Tổng hóa đơn: " + finalTotalAmount + " VNĐ)" + policyAuditSuffix);

        Customer checkedOutGuest = booking.getCustomer();
        notificationService.notifyCircle("Guest checked out", "Booking " + bookingCode + " settled and checked out",
                "BOOKING", Long.valueOf(booking.getBookingId()),
                checkedOutGuest != null ? checkedOutGuest.getAccount() : null);

        // Tự động tích điểm và nâng hạng hội viên Coastal Bay Club
        try {
            loyaltyService.recordStayAndEarnPoints(invoice);
        } catch (Exception e) {
            log.error("Lỗi khi tích điểm khách hàng thân thiết cho hóa đơn #{}: {}", invoice.getInvoiceId(), e.getMessage());
            auditLogService.log("CẢNH BÁO LOYALTY", "LOYALTY_EARN_FAILED", "invoice", Long.valueOf(invoice.getInvoiceId()),
                    "Không thể tự động cộng điểm Loyalty cho đơn " + bookingCode + " (HĐ #" + invoice.getInvoiceId() + "): " + e.getMessage());
        }

        return getLiveFolio(bookingCode);
    }

    @Override
    @Transactional
    public boolean processSettlementWebhook(String bookingCode, BigDecimal amount, String referenceCode) {
        log.info("Xử lý webhook tất toán SePay: bookingCode={}, amount={}, ref={}", bookingCode, amount, referenceCode);
        Optional<Booking> optBooking = bookingRepository.findByBookingCodeForUpdate(bookingCode);
        if (optBooking.isEmpty()) {
            log.warn("Không tìm thấy đơn khi xử lý webhook tất toán: {}", bookingCode);
            return false;
        }

        Booking booking = optBooking.get();
        BigDecimal transferAmount = amount != null ? amount : BigDecimal.ZERO;

        // Chỉ chấp nhận tất toán cho đơn đang CHECKED_IN; các trạng thái khác ghi nhận CẦN HOÀN TIỀN
        if (!BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())) {
            Payment lateSettlement = Payment.builder()
                    .booking(booking)
                    .cashierShift(null) // digital payment: not part of the cashier shift
                    .type(PaymentType.SETTLEMENT.name())
                    .method(PaymentMethod.BANK_TRANSFER.name())
                    .amount(transferAmount)
                    .note("[CẦN HOÀN TIỀN - TẤT TOÁN ĐƠN ĐÃ " + booking.getStatus() + "] Ref: " + referenceCode)
                    .paidAt(LocalDateTime.now())
                    .build();
            paymentRepository.save(lateSettlement);
            auditLogService.log("CẢNH BÁO HOÀN TIỀN", "LATE_SETTLEMENT_NEEDS_REFUND", "booking", Long.valueOf(booking.getBookingId()),
                    "Nhận webhook tất toán " + transferAmount + " VNĐ cho đơn " + booking.getBookingCode()
                            + " đang ở trạng thái " + booking.getStatus() + " (Ref: " + referenceCode + "). Cần liên hệ hoàn tiền.");
            log.warn("Webhook tất toán đến cho đơn {} đang ở trạng thái {}, đánh dấu CẦN HOÀN TIỀN.", booking.getBookingCode(), booking.getStatus());
            return true;
        }

        LiveFolioResponse folio = getLiveFolio(booking.getBookingCode());
        BigDecimal remaining = folio.getRemainingBalance() != null ? folio.getRemainingBalance() : BigDecimal.ZERO;

        // Kiểm tra khớp số tiền: Nếu số tiền chuyển vào nhỏ hơn số dư cần thanh toán thì chỉ ghi nhận Payment một phần, chưa tự động Check-out
        if (transferAmount.compareTo(remaining) < 0) {
            CashierShift openShift = cashierShiftService.findSharedOpenShiftEntity().orElse(null);
            Invoice activeInvoice = invoiceRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                    .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                    .findFirst()
                    .orElse(null);

            Payment partialPayment = Payment.builder()
                    .booking(booking)
                    .invoice(activeInvoice)
                    .cashierShift(null) // digital payment: not part of the cashier shift
                    .type(PaymentType.SETTLEMENT.name())
                    .method(PaymentMethod.BANK_TRANSFER.name())
                    .amount(transferAmount)
                    .note("Thanh toán một phần qua SePay Webhook (Ref: " + referenceCode + ")")
                    .paidAt(LocalDateTime.now())
                    .build();
            paymentRepository.save(partialPayment);

            log.warn("Đơn {} nhận tất toán {}đ qua SePay nhưng số dư cần trả là {}đ. Đã ghi nhận thanh toán một phần, chờ trả đủ.",
                    booking.getBookingCode(), transferAmount, remaining);
            return true;
        }

        if (transferAmount.compareTo(remaining) > 0) {
            BigDecimal excess = transferAmount.subtract(remaining);
            auditLogService.log("CẢNH BÁO HOÀN TIỀN", "OVERPAYMENT_NEEDS_REFUND", "booking", Long.valueOf(booking.getBookingId()),
                    "Khách chuyển khoản tất toán thừa " + excess + " VNĐ cho đơn " + booking.getBookingCode()
                            + " (Đã chuyển: " + transferAmount + " VNĐ, Cần trả: " + remaining + " VNĐ, Ref: " + referenceCode + ").");
            log.warn("Đơn {} chuyển thừa {} VNĐ khi tất toán (Ref: {}).", booking.getBookingCode(), excess, referenceCode);
        }

        SettlementRequest request = SettlementRequest.builder()
                .paymentMethod(PaymentMethod.BANK_TRANSFER.name())
                .amount(transferAmount)
                .note("Tất toán tự động qua SePay Webhook (Ref: " + referenceCode + ")")
                .build();

        settleCheckout(booking.getBookingCode(), request, "SYSTEM_WEBHOOK");
        return true;
    }

    @Override
    @Transactional
    public CancellationRefundResponse cancelWithFlexibleOptions(String bookingCode, CancelBookingRequest request, String username) {
        if (request == null) {
            request = CancelBookingRequest.builder().build();
        }
        String reason = StringUtils.hasText(request.getReason()) ? request.getReason() : "Khách hàng yêu cầu hủy phòng";
        String option = StringUtils.hasText(request.getRefundOption()) ? request.getRefundOption().trim().toUpperCase() : "CASH_REFUND";

        // Khóa trực tiếp theo bookingCode để tránh Hibernate L1 cache giữ trạng thái cũ khi hủy đồng thời
        Booking booking = bookingRepository.findByBookingCodeForUpdate(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        if (BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus()) ||
                BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus()) ||
                BookingStatus.CANCELED.name().equalsIgnoreCase(booking.getStatus()) ||
                BookingStatus.EXPIRED.name().equalsIgnoreCase(booking.getStatus()) ||
                BookingStatus.NO_SHOW.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Không thể hủy đơn đặt phòng ở trạng thái: " + booking.getStatus());
        }

        Account userAccount = null;
        if (StringUtils.hasText(username)) {
            userAccount = accountRepository.findByUsername(username).orElse(null);
        }

        // Kiểm tra phân quyền: Nếu là Khách hàng thì chỉ được hủy đơn của chính mình
        if (userAccount != null) {
            String roleCode = userAccount.getRole() != null ? userAccount.getRole().getRoleCode() : "";
            boolean isOperationalStaff = roleCode.toUpperCase().contains("STAFF")
                    || roleCode.toUpperCase().contains("RECEPTIONIST")
                    || roleCode.toUpperCase().contains("MANAGER");
            if (!isOperationalStaff) {
                Customer bookingCustomer = booking.getCustomer();
                boolean isOwner = false;
                if (bookingCustomer != null) {
                    if (bookingCustomer.getAccount() != null && bookingCustomer.getAccount().getUsername().equalsIgnoreCase(username)) {
                        isOwner = true;
                    } else if (bookingCustomer.getEmail() != null && bookingCustomer.getEmail().equalsIgnoreCase(userAccount.getEmail())) {
                        isOwner = true;
                    }
                }
                if (!isOwner) {
                    throw new AccessDeniedException("Bạn không có quyền thao tác hủy đơn đặt phòng này");
                }
            }
        }

        // Tính tổng tiền cọc đã nộp
        List<Payment> payments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        BigDecimal depositPaid = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (depositPaid.compareTo(BigDecimal.ZERO) == 0 &&
                (BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus()))) {
            if (booking.getDepositRequired() != null && booking.getDepositRequired().compareTo(BigDecimal.ZERO) > 0) {
                depositPaid = booking.getDepositRequired();
            }
        }

        int refundPercentage = 0;
        BigDecimal refundAmount = BigDecimal.ZERO;
        BigDecimal penaltyFee = BigDecimal.ZERO;
        String creditVoucherCode = null;
        BigDecimal loyaltyPointsCredited = BigDecimal.ZERO;
        String messageDetail;

        if (depositPaid.compareTo(BigDecimal.ZERO) <= 0) {
            messageDetail = "Đơn chưa thanh toán tiền cọc, hủy phòng thành công mà không phát sinh hoàn tiền/bảo lưu.";
        } else if ("CREDIT_VOUCHER".equalsIgnoreCase(option)) {
            refundPercentage = financialCalculator.calculateRefundPercentage(booking.getCheckInDate(), LocalDate.now());
            refundAmount = depositPaid.multiply(BigDecimal.valueOf(refundPercentage))
                    .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
            penaltyFee = depositPaid.subtract(refundAmount);
            if (refundAmount.signum() <= 0) {
                throw new IllegalStateException("Đơn hủy sát giờ không còn tiền cọc được bảo lưu");
            }
            creditVoucherCode= "VCH-RF-" + booking.getBookingCode().toUpperCase();
            if (voucherRepository.existsByCodeIgnoreCase(creditVoucherCode)) {
                creditVoucherCode = "VCH-RF-" + booking.getBookingCode().toUpperCase() + "-" + (System.currentTimeMillis() % 10000);
            }

            Voucher creditVoucher = Voucher.builder()
                    .voucherCode(creditVoucherCode)
                    .voucherName("Voucher bảo lưu cọc đơn " + booking.getBookingCode())
                    .description("Bảo lưu " + refundPercentage + "% cọc (" + refundAmount + "đ) từ đơn hủy " + booking.getBookingCode() + ". Có giá trị trong 6 tháng.")
                    .discountType("FIXED_AMOUNT")
                    .discountValue(refundAmount)
                    .minOrderAmount(BigDecimal.ZERO)
                    .maxDiscountAmount(refundAmount)
                    .validFrom(LocalDateTime.now())
                    .validTo(LocalDateTime.now().plusMonths(6))
                    .usageLimit(1)
                    .usageLimitPerCustomer(1)
                    .isActive(true)
                    .createdBy(userAccount)
                    .build();
            voucherRepository.save(creditVoucher);

            messageDetail = String.format("Đã bảo lưu %d%% tiền cọc (%sđ) thành Voucher ưu đãi mã [%s] có thời hạn sử dụng 6 tháng.",
                    refundPercentage, refundAmount, creditVoucherCode);

        } else if ("LOYALTY_POINTS".equalsIgnoreCase(option)) {
            refundPercentage = financialCalculator.calculateRefundPercentage(booking.getCheckInDate(), LocalDate.now());
            refundAmount = depositPaid.multiply(BigDecimal.valueOf(refundPercentage))
                    .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
            penaltyFee = depositPaid.subtract(refundAmount);
            if (refundAmount.signum() <= 0) {
                throw new IllegalStateException("Đơn hủy sát giờ không còn tiền cọc được quy đổi");
            }
            Customer customer= booking.getCustomer();
            if (customer == null) {
                throw new IllegalArgumentException("Đơn đặt phòng này không liên kết với hồ sơ hội viên để quy đổi điểm thưởng");
            }

            loyaltyPointsCredited = refundAmount.divide(BigDecimal.valueOf(100_000), 2, RoundingMode.HALF_UP);

            CustomerLoyalty loyalty = customerLoyaltyRepository.findByCustomerIdForUpdate(customer.getCustomerId())
                    .orElseGet(() -> {
                        LoyaltyTier defaultTier = loyaltyTierRepository.findByTierCode("SEASHELL")
                                .orElseGet(() -> loyaltyTierRepository.findAll().get(0));
                        return customerLoyaltyRepository.save(CustomerLoyalty.builder()
                                .customer(customer)
                                .tier(defaultTier)
                                .totalStayDays(0)
                                .totalSpent(BigDecimal.ZERO)
                                .totalScore(BigDecimal.ZERO)
                                .build());
                    });

            LoyaltyTransaction txn = LoyaltyTransaction.builder()
                    .customer(customer)
                    .createdBy(userAccount)
                    .txnType("ADJUST")
                    .amountSpent(refundAmount)
                    .scoreEarned(loyaltyPointsCredited)
                    .note("Bảo lưu " + refundPercentage + "% cọc đơn " + booking.getBookingCode() + " quy đổi thành điểm thưởng hội viên Coastal Bay Club")
                    .build();
            loyaltyTransactionRepository.save(txn);

            loyalty.setTotalScore(loyalty.getTotalScore().add(loyaltyPointsCredited));

            List<LoyaltyTier> tiers = loyaltyTierRepository.findAll();
            tiers.sort((a, b) -> b.getTierLevel().compareTo(a.getTierLevel()));
            for (LoyaltyTier tier : tiers) {
                if (loyalty.getTotalScore().compareTo(tier.getMinScore()) >= 0) {
                    if (!tier.getTierId().equals(loyalty.getTier().getTierId()) && tier.getTierLevel() > loyalty.getTier().getTierLevel()) {
                        loyalty.setTier(tier);
                        loyalty.setTierUpdatedAt(LocalDateTime.now());
                        log.info("Khách hàng {} được nâng hạng lên {} khi quy đổi cọc hủy phòng", customer.getCustomerId(), tier.getTierName());
                    }
                    break;
                }
            }
            customerLoyaltyRepository.save(loyalty);

            messageDetail = String.format("Đã quy đổi %d%% tiền cọc (%sđ) thành %s điểm thưởng Coastal Bay Club cộng trực tiếp vào tài khoản hội viên.",
                    refundPercentage, refundAmount, loyaltyPointsCredited);

        } else {
            option = "CASH_REFUND";
            refundPercentage = financialCalculator.calculateRefundPercentage(booking.getCheckInDate(), LocalDate.now());
            refundAmount = depositPaid.multiply(BigDecimal.valueOf(refundPercentage))
                    .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
            penaltyFee = depositPaid.subtract(refundAmount);

            if (refundAmount.compareTo(BigDecimal.ZERO) > 0) {
                CashierShift openShift = cashierShiftService.findSharedOpenShiftEntity().orElse(null);
                Payment refundPayment = Payment.builder()
                        .booking(booking)
                        .cashierShift(null) // digital refund: not part of the cashier shift
                        .type(PaymentType.REFUND.name())
                        .method(PaymentMethod.BANK_TRANSFER.name())
                        .amount(refundAmount)
                        .receivedBy(userAccount)
                        .approvedBy(userAccount)
                        .note("Hoàn cọc hủy phòng (" + refundPercentage + "%) do: " + reason)
                        .paidAt(LocalDateTime.now())
                        .build();
                paymentRepository.save(refundPayment);
            }

            messageDetail = String.format("Tỷ lệ hoàn tiền: %d%% (Hoàn lại: %sđ, Phí phạt hủy muộn: %sđ).",
                    refundPercentage, refundAmount, penaltyFee);
        }

        booking.setStatus(BookingStatus.CANCELED.name());
        booking.setCancelReason(reason + " [Chính sách: " + option + "]");
        booking.setCanceledBy(userAccount);
        booking.setCanceledAt(LocalDateTime.now());
        bookingRepository.save(booking);

        if (booking.getVoucher() != null) {
            voucherService.releaseVoucher(booking.getVoucher().getVoucherId());
        }

        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        for (BookingRoom br : bookingRooms) {
            br.setStatus(BookingStatus.CANCELED.name());
            bookingRoomRepository.save(br);

            Room room = br.getRoom();
            if (room != null && RoomStatus.OCCUPIED.name().equalsIgnoreCase(room.getStatus())) {
                room.setStatus(RoomStatus.AVAILABLE.name());
                roomRepository.save(room);
            }
        }

        // Chỉ hủy hóa đơn chưa thanh toán (không bao giờ hủy hóa đơn đã PAID)
        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        for (Invoice inv : invoices) {
            if (!InvoiceStatus.PAID.name().equalsIgnoreCase(inv.getStatus())) {
                inv.setStatus(InvoiceStatus.CANCELED.name());
                inv.setCancelReason(reason);
                inv.setCanceledBy(userAccount);
                inv.setCanceledAt(LocalDateTime.now());
                invoiceRepository.save(inv);
            }
        }

        Customer customer = booking.getCustomer();
        Account guestAccount = customer != null ? customer.getAccount() : null;
        notificationService.notifyCircle("Booking canceled",
                "Booking " + booking.getBookingCode() + " was canceled", "BOOKING",
                Long.valueOf(booking.getBookingId()), guestAccount);

        String finalMessage = "Hủy đơn đặt phòng thành công. " + messageDetail;
        log.info("Đơn {}: {}", bookingCode, finalMessage);

        return CancellationRefundResponse.builder()
                .bookingCode(bookingCode)
                .depositPaid(depositPaid)
                .refundPercentage(refundPercentage)
                .refundAmount(refundAmount)
                .penaltyFee(penaltyFee)
                .refundOption(option)
                .creditVoucherCode(creditVoucherCode)
                .loyaltyPointsCredited(loyaltyPointsCredited)
                .status("CANCELED")
                .message(finalMessage)
                .build();
    }

    private void recalculateActiveInvoice(Booking booking) {
        if (booking == null) return;
        try {
            List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
            Invoice activeInvoice = invoices.stream()
                    .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                    .findFirst()
                    .orElse(null);
            if (activeInvoice != null) {
                List<ServiceUsage> usages = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId());
                BigDecimal activeServiceCharge = usages.stream()
                        .filter(u -> !"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus()))
                        .map(u -> u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);

                activeInvoice.setServiceCharge(activeServiceCharge);
                BigDecimal roomCharge = activeInvoice.getRoomCharge() != null ? activeInvoice.getRoomCharge() : BigDecimal.ZERO;
                BigDecimal subtotal = roomCharge.add(activeServiceCharge);
                BigDecimal tax = financialCalculator.calculateTax(subtotal);
                activeInvoice.setTaxAmount(tax);

                BigDecimal depositApplied = activeInvoice.getDepositApplied() != null ? activeInvoice.getDepositApplied() : BigDecimal.ZERO;
                BigDecimal manualDiscount = activeInvoice.getDiscountAmount() != null ? activeInvoice.getDiscountAmount() : BigDecimal.ZERO;
                BigDecimal loyaltyDiscount = calculateLoyaltyRoomDiscount(booking, roomCharge);
                activeInvoice.setLoyaltyDiscountAmount(loyaltyDiscount);
                BigDecimal finalTotal = subtotal.add(tax).subtract(manualDiscount).subtract(loyaltyDiscount).subtract(depositApplied);
                activeInvoice.setTotalAmount(finalTotal.compareTo(BigDecimal.ZERO) > 0 ? finalTotal : BigDecimal.ZERO);
                invoiceRepository.save(activeInvoice);
                log.info("Đã tính lại Invoice #{} sau khi cập nhật dịch vụ. Phí dịch vụ: {}", activeInvoice.getInvoiceNumber(), activeServiceCharge);
            }
        } catch (Exception e) {
            log.warn("Lỗi tính lại Invoice: {}", e.getMessage());
        }
    }

    /**
     * Calculates the highest active ROOM_DISCOUNT for the customer's exact current tier.
     * The discount is applied only to the room charge, never to service charges or tax.
     */
    private BigDecimal calculateLoyaltyRoomDiscount(Booking booking, BigDecimal roomCharge) {
        if (booking == null || booking.getCustomer() == null || roomCharge == null
                || roomCharge.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }

        CustomerLoyalty loyalty = customerLoyaltyRepository
                .findByCustomer_CustomerId(booking.getCustomer().getCustomerId())
                .orElse(null);
        if (loyalty == null || loyalty.getTier() == null || loyalty.getTier().getTierId() == null) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }

        BigDecimal highestPercent = tierBenefitRepository
                .findByTier_TierIdAndIsActiveTrue(loyalty.getTier().getTierId()).stream()
                .filter(b -> "ROOM_DISCOUNT".equalsIgnoreCase(b.getBenefitType()))
                .filter(b -> b.getDiscountPercent() != null
                        && b.getDiscountPercent().compareTo(BigDecimal.ZERO) > 0)
                .map(TierBenefit::getDiscountPercent)
                .max(BigDecimal::compareTo)
                .orElse(BigDecimal.ZERO);

        if (highestPercent.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return roomCharge.multiply(highestPercent)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
    }

    private ServiceUsageResponse mapToServiceUsageResponse(ServiceUsage u) {
        return ServiceUsageResponse.builder()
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
                .build();
    }

    @Override
    @Transactional
    public LiveFolioResponse extendBooking(String bookingCode, ExtendBookingRequest request, String staffUsername) {
        if (request == null || request.getNewCheckOutDate() == null) {
            throw new IllegalArgumentException("Ngày trả phòng mới không được để trống");
        }

        Booking booking = bookingRepository.findByBookingCodeForUpdate(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        if (!BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus())
                && !BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Chỉ có thể gia hạn cho đơn CONFIRMED hoặc CHECKED_IN. Hiện tại: " + booking.getStatus());
        }

        LocalDate oldCheckOut = booking.getCheckOutDate();
        LocalDate newCheckOut = request.getNewCheckOutDate();
        if (oldCheckOut == null || !newCheckOut.isAfter(oldCheckOut)) {
            throw new IllegalArgumentException("Ngày trả phòng mới (" + newCheckOut + ") phải sau ngày trả phòng hiện tại (" + oldCheckOut + ")");
        }

        List<BookingRoom> activeRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(br -> !"TRANSFERRED".equalsIgnoreCase(br.getStatus()) && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                .sorted(java.util.Comparator.comparing(br -> br.getRoom() != null ? br.getRoom().getRoomId() : Integer.MAX_VALUE))
                .toList();

        LocalDateTime pendingExpiryThreshold = LocalDateTime.now().minusMinutes(bankConfig.getPaymentTimeoutMinutes());
        for (BookingRoom br : activeRooms) {
            if (br.getRoom() == null) continue;
            Room lockedRoom = roomRepository.findByIdForUpdate(br.getRoom().getRoomId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng với ID: " + br.getRoom().getRoomId()));
            if ("MAINTENANCE".equalsIgnoreCase(lockedRoom.getStatus())) {
                throw new ConflictException("Phòng " + lockedRoom.getRoomNumber() + " đang bảo trì, không thể gia hạn.");
            }
            boolean conflict = bookingRoomRepository.existsOverlappingActiveBookingExcludingBooking(
                    lockedRoom.getRoomId(), booking.getBookingId(), oldCheckOut, newCheckOut, pendingExpiryThreshold);
            if (conflict) {
                throw new ConflictException("Không thể gia hạn: Phòng " + lockedRoom.getRoomNumber()
                        + " đã có khách khác đặt trong khoảng " + oldCheckOut + " ➔ " + newCheckOut + ".");
            }
        }

        booking.setCheckOutDate(newCheckOut);
        if (StringUtils.hasText(request.getNote())) {
            booking.setNote((StringUtils.hasText(booking.getNote()) ? booking.getNote() + " | " : "")
                    + "Gia hạn đến " + newCheckOut + ": " + request.getNote().trim());
        }
        bookingRepository.save(booking);

        for (BookingRoom br : activeRooms) {
            br.setPlannedCheckout(newCheckOut);
            bookingRoomRepository.save(br);
        }

        syncDraftInvoiceRoomCharge(booking);

        Account staffAccount = StringUtils.hasText(staffUsername)
                ? accountRepository.findByUsername(staffUsername).orElse(null) : null;
        auditLogService.log(staffAccount, "ĐẶT PHÒNG", "EXTEND_STAY", "booking", Long.valueOf(booking.getBookingId()),
                "Gia hạn đơn " + booking.getBookingCode() + " từ " + oldCheckOut + " ➔ " + newCheckOut
                        + (StringUtils.hasText(request.getNote()) ? " (" + request.getNote().trim() + ")" : ""));

        Customer guest = booking.getCustomer();
        notificationService.notifyCircle("Stay extended",
                "Booking " + booking.getBookingCode() + " extended to " + newCheckOut,
                "BOOKING", Long.valueOf(booking.getBookingId()),
                guest != null ? guest.getAccount() : null);

        return getLiveFolio(bookingCode);
    }

    @Override
    @Transactional
    public LiveFolioResponse transferRoom(String bookingCode, TransferRoomRequest request, String staffUsername) {
        if (request == null || request.getTargetRoomId() == null) {
            throw new IllegalArgumentException("Vui lòng chọn phòng đích để chuyển");
        }

        Booking booking = bookingRepository.findByBookingCodeForUpdate(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        if (!BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())) {
            throw new IllegalStateException("Chỉ có thể đổi phòng khi khách đang lưu trú (CHECKED_IN). Hiện tại: " + booking.getStatus());
        }

        List<BookingRoom> activeBookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(br -> !"TRANSFERRED".equalsIgnoreCase(br.getStatus())
                        && !"CANCELED".equalsIgnoreCase(br.getStatus())
                        && !"CHECKED_OUT".equalsIgnoreCase(br.getStatus()))
                .toList();

        BookingRoom oldBr;
        if (request.getFromRoomId() != null) {
            oldBr = activeBookingRooms.stream()
                    .filter(br -> br.getRoom() != null && request.getFromRoomId().equals(br.getRoom().getRoomId()))
                    .findFirst()
                    .orElseThrow(() -> new ResourceNotFoundException("Đơn không có phòng đang ở với ID: " + request.getFromRoomId()));
        } else {
            if (activeBookingRooms.isEmpty()) {
                throw new IllegalStateException("Không tìm thấy phòng đang hoạt động trong đơn " + bookingCode);
            }
            oldBr = activeBookingRooms.get(0);
        }

        Integer oldRoomId = oldBr.getRoom().getRoomId();
        Integer targetRoomId = request.getTargetRoomId();
        if (oldRoomId.equals(targetRoomId)) {
            throw new IllegalArgumentException("Phòng đích phải khác phòng hiện tại");
        }

        // Khóa 2 phòng theo thứ tự roomId tăng dần để chống deadlock
        Integer firstLockId = Math.min(oldRoomId, targetRoomId);
        Integer secondLockId = Math.max(oldRoomId, targetRoomId);
        Room firstLocked = roomRepository.findByIdForUpdate(firstLockId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng với ID: " + firstLockId));
        Room secondLocked = roomRepository.findByIdForUpdate(secondLockId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phòng với ID: " + secondLockId));

        Room oldRoom = oldRoomId.equals(firstLockId) ? firstLocked : secondLocked;
        Room targetRoom = targetRoomId.equals(firstLockId) ? firstLocked : secondLocked;

        if (!RoomStatus.AVAILABLE.name().equalsIgnoreCase(targetRoom.getStatus())) {
            throw new ConflictException("Phòng đích " + targetRoom.getRoomNumber()
                    + " đang ở trạng thái [" + targetRoom.getStatus() + "], chưa sẵn sàng để chuyển khách vào.");
        }

        LocalDate today = LocalDate.now();
        LocalDate plannedCheckout = oldBr.getPlannedCheckout() != null ? oldBr.getPlannedCheckout() : booking.getCheckOutDate();
        LocalDate overlapEnd = (plannedCheckout != null && plannedCheckout.isAfter(today)) ? plannedCheckout : today.plusDays(1);
        LocalDateTime pendingExpiryThreshold = LocalDateTime.now().minusMinutes(bankConfig.getPaymentTimeoutMinutes());
        boolean busy = bookingRoomRepository.existsOverlappingActiveBookingExcludingBooking(
                targetRoomId, booking.getBookingId(), today, overlapEnd, pendingExpiryThreshold);
        if (busy) {
            throw new ConflictException("Phòng đích " + targetRoom.getRoomNumber()
                    + " đã có khách đặt trong khoảng thời gian lưu trú còn lại (" + today + " ➔ " + overlapEnd + ").");
        }

        Account staffAccount = StringUtils.hasText(staffUsername)
                ? accountRepository.findByUsername(staffUsername).orElse(null) : null;

        // Đóng chặng phòng cũ & tạo phiếu dọn phòng
        LocalDate oldSegmentEnd = (oldBr.getPlannedCheckin() != null && today.isBefore(oldBr.getPlannedCheckin()))
                ? oldBr.getPlannedCheckin()
                : today;
        oldBr.setStatus("TRANSFERRED");
        oldBr.setPlannedCheckout(oldSegmentEnd);
        oldBr.setActualCheckout(LocalDateTime.now());
        bookingRoomRepository.save(oldBr);

        oldRoom.setStatus(RoomStatus.CLEANING.name());
        roomRepository.save(oldRoom);
        roomCleaningRequestRepository.save(RoomCleaningRequest.builder()
                .room(oldRoom)
                .booking(booking)
                .requestedBy(staffAccount)
                .priority("HIGH")
                .status("PENDING")
                .note("Khách đổi từ phòng " + oldRoom.getRoomNumber() + " sang phòng " + targetRoom.getRoomNumber()
                        + " (Đơn " + booking.getBookingCode() + ") - Cần dọn phòng")
                .build());

        // Mở chặng phòng mới (nếu khách đổi phòng đúng ngày trả/đang ở lố ngày thì kéo chặng mới tối thiểu tới ngày mai để không bị tính 0 đêm)
        LocalDate effectiveNewCheckout = (plannedCheckout != null && plannedCheckout.isAfter(today))
                ? plannedCheckout
                : overlapEnd;
        if (booking.getCheckOutDate() == null || !booking.getCheckOutDate().isAfter(today)) {
            booking.setCheckOutDate(effectiveNewCheckout);
            bookingRepository.save(booking);
        }
        BigDecimal targetPrice = (targetRoom.getRoomType() != null && targetRoom.getRoomType().getBasePrice() != null)
                ? targetRoom.getRoomType().getBasePrice()
                : BigDecimal.ZERO;
        BookingRoom newBr = BookingRoom.builder()
                .booking(booking)
                .room(targetRoom)
                .plannedCheckin(today)
                .plannedCheckout(effectiveNewCheckout)
                .actualCheckin(LocalDateTime.now())
                .status(BookingStatus.CHECKED_IN.name())
                .priceApplied(targetPrice)
                .build();
        bookingRoomRepository.save(newBr);

        targetRoom.setStatus(RoomStatus.OCCUPIED.name());
        roomRepository.save(targetRoom);

        // Chuyển các yêu cầu dịch vụ đang mở từ phòng cũ sang phòng mới để nhân viên phục vụ đúng phòng
        List<ServiceRequest> openRequests = serviceRequestRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(sr -> sr.getRoom() != null && oldRoomId.equals(sr.getRoom().getRoomId()))
                .filter(sr -> {
                    String st = sr.getStatus() != null ? sr.getStatus().toUpperCase() : "";
                    return "PENDING".equals(st) || "DELIVERING".equals(st) || "IN_PROGRESS".equals(st);
                })
                .toList();
        if (!openRequests.isEmpty()) {
            openRequests.forEach(sr -> sr.setRoom(targetRoom));
            serviceRequestRepository.saveAll(openRequests);
        }

        syncDraftInvoiceRoomCharge(booking);

        String reasonStr = StringUtils.hasText(request.getReason()) ? request.getReason().trim() : "Khách yêu cầu đổi phòng";
        auditLogService.log(staffAccount, "ĐẶT PHÒNG", "TRANSFER_ROOM", "booking", Long.valueOf(booking.getBookingId()),
                "Đổi phòng đơn " + booking.getBookingCode() + ": Phòng " + oldRoom.getRoomNumber()
                        + " ➔ Phòng " + targetRoom.getRoomNumber() + " (Lý do: " + reasonStr + ")");

        Customer guest = booking.getCustomer();
        notificationService.notifyCircle("Room transferred",
                "Booking " + booking.getBookingCode() + " moved from Room " + oldRoom.getRoomNumber()
                        + " to Room " + targetRoom.getRoomNumber(),
                "BOOKING", Long.valueOf(booking.getBookingId()),
                guest != null ? guest.getAccount() : null);

        return getLiveFolio(bookingCode);
    }

    @Override
    @Transactional(readOnly = true)
    public List<UnmatchedPaymentResponse> getUnmatchedSePayPayments() {
        List<AuditLog> openLogs = auditLogRepository.findByModuleNameAndActionTypeOrderByLoggedAtDesc("ĐỐI SOÁT SEPAY", "UNMATCHED_PAYMENT");
        List<AuditLog> reconciledLogs = auditLogRepository.findByModuleNameAndActionTypeOrderByLoggedAtDesc("ĐỐI SOÁT SEPAY", "RECONCILED_PAYMENT");

        List<AuditLog> combined = new java.util.ArrayList<>();
        combined.addAll(openLogs);
        combined.addAll(reconciledLogs);
        combined.sort((a, b) -> {
            if (a.getLoggedAt() == null && b.getLoggedAt() == null) return 0;
            if (a.getLoggedAt() == null) return 1;
            if (b.getLoggedAt() == null) return -1;
            return b.getLoggedAt().compareTo(a.getLoggedAt());
        });

        return combined.stream().map(logEntry -> {
            java.util.Map<String, String> kv = parseAuditKv(logEntry.getNewValue());
            BigDecimal amt = BigDecimal.ZERO;
            try {
                if (kv.containsKey("amount")) amt = new BigDecimal(kv.get("amount"));
            } catch (Exception ignored) {}
            boolean isReconciled = "RECONCILED_PAYMENT".equalsIgnoreCase(logEntry.getActionType());
            return UnmatchedPaymentResponse.builder()
                    .auditLogId(logEntry.getLogId())
                    .referenceCode(kv.getOrDefault("ref", "N/A"))
                    .amount(amt)
                    .content(kv.getOrDefault("content", logEntry.getNewValue()))
                    .status(isReconciled ? "RECONCILED" : "OPEN")
                    .reconciledBookingCode(kv.get("reconciledBooking"))
                    .loggedAt(logEntry.getLoggedAt())
                    .build();
        }).toList();
    }

    @Override
    @Transactional
    public LiveFolioResponse reconcileUnmatchedPayment(Long auditLogId, ReconcilePaymentRequest request, String staffUsername) {
        if (request == null || !StringUtils.hasText(request.getBookingCode())) {
            throw new IllegalArgumentException("Mã đơn đặt phòng cần gán không được để trống");
        }

        AuditLog logEntry = auditLogRepository.findById(auditLogId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy bản ghi giao dịch cần đối soát #" + auditLogId));

        if (!"ĐỐI SOÁT SEPAY".equals(logEntry.getModuleName()) || !"UNMATCHED_PAYMENT".equals(logEntry.getActionType())) {
            throw new IllegalStateException("Giao dịch #" + auditLogId + " đã được đối soát trước đó hoặc không hợp lệ.");
        }

        java.util.Map<String, String> kv = parseAuditKv(logEntry.getNewValue());
        String txRef = kv.getOrDefault("ref", "SEPAY-RECON-" + auditLogId);
        BigDecimal amount = new BigDecimal(kv.getOrDefault("amount", "0"));
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Số tiền giao dịch không hợp lệ để đối soát");
        }

        String bookingCode = request.getBookingCode().trim().toUpperCase();
        Booking booking = bookingRepository.findByBookingCodeForUpdate(bookingCode)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode));

        Account staffAccount = StringUtils.hasText(staffUsername)
                ? accountRepository.findByUsername(staffUsername).orElse(null) : null;

        String paymentType = StringUtils.hasText(request.getPaymentType())
                ? request.getPaymentType().trim().toUpperCase()
                : (BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(booking.getStatus()) ? "DEPOSIT" : "SETTLEMENT");

        if ("SETTLEMENT".equals(paymentType) && BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus())) {
            processSettlementWebhook(booking.getBookingCode(), amount, txRef);
        } else {
            // Ghi nhận thanh toán DEPOSIT chuyển khoản vào đơn (tự chuyển CONFIRMED nếu đủ cọc)
            List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
            Invoice activeInvoice = invoices.stream()
                    .filter(inv -> !InvoiceStatus.CANCELED.name().equalsIgnoreCase(inv.getStatus()))
                    .findFirst()
                    .orElse(null);

            Payment payment = Payment.builder()
                    .booking(booking)
                    .invoice(activeInvoice)
                    .type(PaymentType.DEPOSIT.name())
                    .method(PaymentMethod.BANK_TRANSFER.name())
                    .amount(amount)
                    .receivedBy(staffAccount)
                    .approvedBy(staffAccount)
                    .note("Đối soát thủ công SePay [" + txRef + "]"
                            + (StringUtils.hasText(request.getNote()) ? " - " + request.getNote().trim() : ""))
                    .paidAt(LocalDateTime.now())
                    .build();
            paymentRepository.save(payment);

            BigDecimal totalDeposit = paymentRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                    .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                    .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);

            BigDecimal required = booking.getDepositRequired() != null ? booking.getDepositRequired() : BigDecimal.ZERO;
            if (BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(booking.getStatus())
                    && totalDeposit.compareTo(required) >= 0) {
                booking.setStatus(BookingStatus.CONFIRMED.name());
                booking.setCancelReason(null);
                bookingRepository.save(booking);
                for (BookingRoom br : bookingRoomRepository.findByBooking_BookingId(booking.getBookingId())) {
                    if ("RESERVED".equalsIgnoreCase(br.getStatus())) {
                        br.setStatus(BookingStatus.CONFIRMED.name());
                        bookingRoomRepository.save(br);
                    }
                }
            }
        }

        // Đánh dấu bản ghi đối soát đã xử lý (chống đối soát trùng 2 lần)
        logEntry.setActionType("RECONCILED_PAYMENT");
        logEntry.setTargetId(Long.valueOf(booking.getBookingId()));
        logEntry.setNewValue(logEntry.getNewValue() + "|reconciledBooking=" + booking.getBookingCode()
                + "|by=" + (staffUsername != null ? staffUsername : "staff"));
        auditLogRepository.save(logEntry);

        auditLogService.log(staffAccount, "ĐẶT PHÒNG", "RECONCILE_SEPAY", "booking", Long.valueOf(booking.getBookingId()),
                "Đối soát giao dịch SePay sai nội dung [" + txRef + "] (" + amount + " VNĐ) vào đơn " + booking.getBookingCode());

        return getLiveFolio(booking.getBookingCode());
    }

    private BigDecimal resolveBookingVoucherDiscount(Booking booking, Invoice invoice, BigDecimal roomCharge) {
        if (invoice != null && InvoiceStatus.PAID.name().equalsIgnoreCase(invoice.getStatus())) {
            return invoice.getDiscountAmount() != null ? invoice.getDiscountAmount() : BigDecimal.ZERO;
        }
        // Với hóa đơn chưa chốt PAID có gắn Voucher: luôn tính lại theo roomCharge hiện tại
        // để phản ánh đúng thay đổi khi gia hạn, đổi phòng hoặc trả phòng sớm (ACTUAL_PLUS_FEE)
        if (booking != null && booking.getVoucher() != null) {
            if (roomCharge == null || roomCharge.compareTo(BigDecimal.ZERO) <= 0) {
                return BigDecimal.ZERO;
            }
            return financialCalculator.calculateVoucherDiscount(booking.getVoucher(), roomCharge);
        }
        if (invoice != null && invoice.getDiscountAmount() != null && invoice.getDiscountAmount().compareTo(BigDecimal.ZERO) > 0) {
            return invoice.getDiscountAmount();
        }
        return BigDecimal.ZERO;
    }

    private void syncDraftInvoiceRoomCharge(Booking booking) {
        if (booking == null) return;
        Invoice draftInvoice = invoiceRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(inv -> InvoiceStatus.DRAFT.name().equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(null);
        if (draftInvoice == null) return;

        List<BookingRoom> allRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        long fallbackNights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());
        BigDecimal updatedRoomCharge = BigDecimal.ZERO;
        for (BookingRoom br : allRooms) {
            if ("CANCELED".equalsIgnoreCase(br.getStatus())) continue;
            BigDecimal segPrice = resolveBookingRoomPrice(br);
            long segNights = resolveSegmentNights(br, fallbackNights);
            updatedRoomCharge = updatedRoomCharge.add(financialCalculator.calculateTotalRoomCharge(segPrice, segNights));
        }

        BigDecimal serviceCharge = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId()).stream()
                .filter(u -> !"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus()))
                .map(u -> u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal subtotal = updatedRoomCharge.add(serviceCharge);
        BigDecimal tax = financialCalculator.calculateTax(subtotal);
        BigDecimal voucherDiscount = resolveBookingVoucherDiscount(booking, draftInvoice, updatedRoomCharge);
        BigDecimal loyaltyDiscount = calculateLoyaltyRoomDiscount(booking, updatedRoomCharge);
        BigDecimal depositApplied = draftInvoice.getDepositApplied() != null ? draftInvoice.getDepositApplied() : BigDecimal.ZERO;
        BigDecimal balance = subtotal.add(tax).subtract(voucherDiscount).subtract(loyaltyDiscount).subtract(depositApplied);

        draftInvoice.setRoomCharge(updatedRoomCharge);
        draftInvoice.setServiceCharge(serviceCharge);
        draftInvoice.setTaxAmount(tax);
        draftInvoice.setDiscountAmount(voucherDiscount);
        draftInvoice.setLoyaltyDiscountAmount(loyaltyDiscount);
        draftInvoice.setTotalAmount(balance.compareTo(BigDecimal.ZERO) > 0 ? balance : BigDecimal.ZERO);
        invoiceRepository.save(draftInvoice);
    }

    private BigDecimal resolveBookingRoomPrice(BookingRoom br) {
        if (br == null) return BigDecimal.ZERO;
        if (br.getPriceApplied() != null) return br.getPriceApplied();
        if (br.getRoom() != null && br.getRoom().getRoomType() != null && br.getRoom().getRoomType().getBasePrice() != null) {
            return br.getRoom().getRoomType().getBasePrice();
        }
        return BigDecimal.ZERO;
    }

    private long resolveSegmentNights(BookingRoom br, long fallbackBookingNights) {
        if (br != null && br.getPlannedCheckin() != null && br.getPlannedCheckout() != null) {
            if (!br.getPlannedCheckout().isAfter(br.getPlannedCheckin())) {
                return 0L;
            }
            return financialCalculator.calculateNights(br.getPlannedCheckin(), br.getPlannedCheckout());
        }
        return fallbackBookingNights;
    }

    private record EarlyCheckoutCalculation(BigDecimal totalRoomCharge, BigDecimal fee) {}

    private EarlyCheckoutCalculation calculateEarlyCheckoutRoomCharge(Booking booking, List<BookingRoom> bookingRooms, LocalDate today) {
        BigDecimal total = BigDecimal.ZERO;
        BigDecimal totalFee = BigDecimal.ZERO;
        long fallbackNights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());

        for (BookingRoom br : bookingRooms) {
            if ("CANCELED".equalsIgnoreCase(br.getStatus())) continue;
            BigDecimal segPrice = resolveBookingRoomPrice(br);
            if ("TRANSFERRED".equalsIgnoreCase(br.getStatus())) {
                long segNights = resolveSegmentNights(br, fallbackNights);
                total = total.add(financialCalculator.calculateTotalRoomCharge(segPrice, segNights));
                continue;
            }
            LocalDate segStart = br.getPlannedCheckin() != null ? br.getPlannedCheckin() : booking.getCheckInDate();
            LocalDate segEnd = br.getPlannedCheckout() != null ? br.getPlannedCheckout() : booking.getCheckOutDate();
            long plannedNights = (segStart != null && segEnd != null && segEnd.isAfter(segStart))
                    ? java.time.temporal.ChronoUnit.DAYS.between(segStart, segEnd)
                    : fallbackNights;
            long stayedNights = (segStart != null && today.isAfter(segStart))
                    ? Math.min(plannedNights, java.time.temporal.ChronoUnit.DAYS.between(segStart, today))
                    : Math.min(plannedNights, 1L);
            long unusedNights = Math.max(0L, plannedNights - stayedNights);

            BigDecimal stayedCharge = financialCalculator.calculateTotalRoomCharge(segPrice, stayedNights);
            BigDecimal fee = financialCalculator.calculateTotalRoomCharge(segPrice, unusedNights)
                    .multiply(BigDecimal.valueOf(50))
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            total = total.add(stayedCharge).add(fee);
            totalFee = totalFee.add(fee);
        }
        return new EarlyCheckoutCalculation(total.setScale(2, RoundingMode.HALF_UP), totalFee.setScale(2, RoundingMode.HALF_UP));
    }

    private java.util.Map<String, String> parseAuditKv(String raw) {
        java.util.Map<String, String> map = new java.util.LinkedHashMap<>();
        if (!StringUtils.hasText(raw)) return map;
        for (String part : raw.split("\\|")) {
            int eq = part.indexOf('=');
            if (eq > 0) {
                map.put(part.substring(0, eq).trim(), part.substring(eq + 1).trim());
            }
        }
        return map;
    }
}
