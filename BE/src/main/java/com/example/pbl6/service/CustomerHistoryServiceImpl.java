package com.example.pbl6.service;

import com.example.pbl6.common.enums.BookingStatus;
import com.example.pbl6.common.enums.PaymentType;
import com.example.pbl6.dto.booking.BankTransferQrResponse;
import com.example.pbl6.dto.history.CustomerBookingHistoryDetailResponse;
import com.example.pbl6.dto.history.CustomerBookingHistorySummaryResponse;
import com.example.pbl6.dto.history.PaymentHistoryResponse;
import com.example.pbl6.dto.service.ServiceUsageResponse;
import com.example.pbl6.dto.servicerequest.ServiceRequestResponse;
import com.example.pbl6.entity.*;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.*;
import com.example.pbl6.service.financial.FinancialCalculator;
import com.example.pbl6.service.financial.VietQrService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class CustomerHistoryServiceImpl implements CustomerHistoryService {

    private final LoyaltyBenefitSupport loyaltyBenefitSupport;
    private final BookingRepository bookingRepository;
    private final BookingRoomRepository bookingRoomRepository;
    private final CustomerRepository customerRepository;
    private final AccountRepository accountRepository;
    private final InvoiceRepository invoiceRepository;
    private final PaymentRepository paymentRepository;
    private final ServiceUsageRepository serviceUsageRepository;
    private final ServiceRequestRepository serviceRequestRepository;
    private final CustomerLoyaltyRepository customerLoyaltyRepository;
    private final TierBenefitRepository tierBenefitRepository;
    private final FinancialCalculator financialCalculator;
    private final VietQrService vietQrService;

    @Override
    @Transactional(readOnly = true)
    public List<CustomerBookingHistorySummaryResponse> getMemberHistory(String username, String status) {
        Account account = accountRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + username));

        Integer customerId = resolveOwnedCustomerId(account);
        if (customerId == null) {
            return Collections.emptyList();
        }

        List<Booking> bookings;
        boolean hasStatusFilter = StringUtils.hasText(status) && !"ALL".equalsIgnoreCase(status.trim());
        if (hasStatusFilter) {
            bookings = bookingRepository.findByCustomer_CustomerIdAndStatusOrderByCreatedAtDesc(customerId, status.trim().toUpperCase());
        } else {
            bookings = bookingRepository.findByCustomer_CustomerIdOrderByCreatedAtDesc(customerId);
        }

        return bookings.stream().map(this::mapToSummaryResponse).collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public CustomerBookingHistoryDetailResponse getMemberBookingDetail(String username, String bookingCode) {
        Account account = accountRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản: " + username));

        Integer customerId = resolveOwnedCustomerId(account);
        String normalizedCode = StringUtils.hasText(bookingCode) ? bookingCode.trim().toUpperCase() : "";
        Booking booking = StringUtils.hasText(normalizedCode)
                ? bookingRepository.findByBookingCode(normalizedCode).orElse(null)
                : null;

        // Ownership is strictly bound to Customer.account.accountId; missing and foreign bookings return identical NOT_FOUND.
        if (customerId == null
                || booking == null
                || booking.getCustomer() == null
                || !customerId.equals(booking.getCustomer().getCustomerId())) {
            throw new ResourceNotFoundException("Không tìm thấy đơn đặt phòng: " + bookingCode);
        }

        return buildDetailResponse(booking);
    }

    @Override
    @Transactional(readOnly = true)
    public List<CustomerBookingHistorySummaryResponse> lookupPublicHistoryByPhone(String phone, String status) {
        if (!StringUtils.hasText(phone)) {
            throw new IllegalArgumentException("Số điện thoại không được để trống khi tra cứu lịch sử");
        }

        String cleanPhone = phone.trim();
        List<Booking> bookings;
        boolean hasStatusFilter = StringUtils.hasText(status) && !"ALL".equalsIgnoreCase(status.trim());
        if (hasStatusFilter) {
            bookings = bookingRepository.findByCustomer_PhoneAndStatusOrderByCreatedAtDesc(cleanPhone, status.trim().toUpperCase());
        } else {
            bookings = bookingRepository.findByCustomer_PhoneOrderByCreatedAtDesc(cleanPhone);
        }

        return bookings.stream().map(this::mapToSummaryResponse).collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public CustomerBookingHistoryDetailResponse lookupPublicBookingDetail(String bookingCode, String phone) {
        if (!StringUtils.hasText(bookingCode) || !StringUtils.hasText(phone)) {
            throw new IllegalArgumentException("Vui lòng cung cấp cả Mã đơn và Số điện thoại để tra cứu");
        }

        Booking booking = bookingRepository.findByBookingCode(bookingCode.trim().toUpperCase())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt phòng với mã: " + bookingCode));

        Customer customer = booking.getCustomer();
        if (customer == null || !phone.trim().equals(customer.getPhone() != null ? customer.getPhone().trim() : "")) {
            throw new IllegalArgumentException("Số điện thoại không trùng khớp với thông tin đơn đặt phòng");
        }

        return buildDetailResponse(booking);
    }

    private Integer resolveOwnedCustomerId(Account account) {
        if (account == null || account.getAccountId() == null) {
            return null;
        }
        return customerRepository.findByAccount_AccountId(account.getAccountId())
                .map(Customer::getCustomerId)
                .orElse(null);
    }

    private BookingRoom resolvePrimaryBookingRoom(List<BookingRoom> bookingRooms) {
        if (bookingRooms == null || bookingRooms.isEmpty()) {
            return null;
        }
        return bookingRooms.stream()
                .filter(br -> br.getRoom() != null && "CHECKED_IN".equalsIgnoreCase(br.getStatus()))
                .reduce((first, second) -> second)
                .orElseGet(() -> bookingRooms.stream()
                        .filter(br -> br.getRoom() != null
                                && !"TRANSFERRED".equalsIgnoreCase(br.getStatus())
                                && !"CANCELED".equalsIgnoreCase(br.getStatus()))
                        .reduce((first, second) -> second)
                        .orElseGet(() -> bookingRooms.get(bookingRooms.size() - 1)));
    }

    private BigDecimal resolveBookingRoomPrice(BookingRoom br) {
        if (br == null) return BigDecimal.ZERO;
        if (br.getPriceApplied() != null) return br.getPriceApplied();
        if (br.getRoom() != null && br.getRoom().getRoomType() != null && br.getRoom().getRoomType().getBasePrice() != null) {
            return br.getRoom().getRoomType().getBasePrice();
        }
        return BigDecimal.ZERO;
    }

    private BigDecimal calculateTotalRoomCharge(Booking booking, List<BookingRoom> bookingRooms, long fallbackNights) {
        if (bookingRooms == null || bookingRooms.isEmpty()) {
            return BigDecimal.ZERO;
        }
        BigDecimal total = BigDecimal.ZERO;
        for (BookingRoom br : bookingRooms) {
            if ("CANCELED".equalsIgnoreCase(br.getStatus())) continue;
            BigDecimal segPrice = resolveBookingRoomPrice(br);
            long segNights;
            if (br.getPlannedCheckin() != null && br.getPlannedCheckout() != null) {
                segNights = br.getPlannedCheckout().isAfter(br.getPlannedCheckin())
                        ? financialCalculator.calculateNights(br.getPlannedCheckin(), br.getPlannedCheckout())
                        : 0L;
            } else {
                segNights = fallbackNights;
            }
            total = total.add(financialCalculator.calculateTotalRoomCharge(segPrice, segNights));
        }
        return total;
    }

    private BigDecimal resolveLoyaltyRoomDiscount(Booking booking, Invoice invoice, BigDecimal roomCharge) {
        if (invoice != null && "PAID".equalsIgnoreCase(invoice.getStatus())) {
            return invoice.getLoyaltyDiscountAmount() != null ? invoice.getLoyaltyDiscountAmount() : BigDecimal.ZERO;
        }
        if (invoice != null && invoice.getLoyaltyDiscountAmount() != null
                && invoice.getLoyaltyDiscountAmount().compareTo(BigDecimal.ZERO) > 0) {
            return invoice.getLoyaltyDiscountAmount();
        }
        if (booking == null || booking.getCustomer() == null || booking.getCustomer().getCustomerId() == null
                || roomCharge == null || roomCharge.compareTo(BigDecimal.ZERO) <= 0
                || customerLoyaltyRepository == null || tierBenefitRepository == null) {
            return BigDecimal.ZERO;
        }
        CustomerLoyalty loyalty = customerLoyaltyRepository
                .findByCustomer_CustomerId(booking.getCustomer().getCustomerId())
                .orElse(null);
        if (loyalty == null || loyalty.getTier() == null || loyalty.getTier().getTierId() == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal highestPercent = tierBenefitRepository
                .findByTier_TierIdAndIsActiveTrue(loyalty.getTier().getTierId()).stream()
                .filter(b -> "ROOM_DISCOUNT".equalsIgnoreCase(b.getBenefitType()))
                .filter(b -> b.getDiscountPercent() != null && b.getDiscountPercent().compareTo(BigDecimal.ZERO) > 0)
                .map(TierBenefit::getDiscountPercent)
                .max(BigDecimal::compareTo)
                .orElse(BigDecimal.ZERO);
        if (highestPercent.compareTo(BigDecimal.ZERO) <= 0) {
            return BigDecimal.ZERO;
        }
        return roomCharge.multiply(highestPercent)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
    }

    private CustomerBookingHistorySummaryResponse mapToSummaryResponse(Booking booking) {
        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        BookingRoom primaryBr = resolvePrimaryBookingRoom(bookingRooms);
        Room room = (primaryBr != null && primaryBr.getRoom() != null) ? primaryBr.getRoom() : null;

        String roomNumber = room != null ? room.getRoomNumber() : "N/A";
        String roomTypeName = (room != null && room.getRoomType() != null) ? room.getRoomType().getTypeName() : "N/A";

        long nights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());
        BigDecimal totalRoomCharge = calculateTotalRoomCharge(booking, bookingRooms, nights);

        List<ServiceUsage> usages = serviceUsageRepository != null
                ? serviceUsageRepository.findByBooking_BookingId(booking.getBookingId())
                : Collections.emptyList();
        BigDecimal serviceCharge = usages == null ? BigDecimal.ZERO : usages.stream()
                .filter(u -> !"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus()))
                .map(u -> u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<Invoice> invoices = invoiceRepository != null
                ? invoiceRepository.findByBooking_BookingId(booking.getBookingId())
                : Collections.emptyList();
        Invoice invoice = (invoices == null || invoices.isEmpty()) ? null : invoices.stream()
                .filter(inv -> !"CANCELED".equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(invoices.get(0));

        if (invoice != null && "PAID".equalsIgnoreCase(invoice.getStatus()) && invoice.getRoomCharge() != null) {
            totalRoomCharge = invoice.getRoomCharge();
        }

        BigDecimal subtotal = totalRoomCharge.add(serviceCharge);
        BigDecimal tax = financialCalculator.calculateTax(subtotal);
        BigDecimal voucherDiscount;
        if (invoice != null && "PAID".equalsIgnoreCase(invoice.getStatus())) {
            voucherDiscount = invoice.getDiscountAmount() != null ? invoice.getDiscountAmount() : BigDecimal.ZERO;
        } else if (invoice != null && invoice.getDiscountAmount() != null && invoice.getDiscountAmount().compareTo(BigDecimal.ZERO) > 0) {
            voucherDiscount = invoice.getDiscountAmount();
        } else if (booking.getVoucher() != null) {
            voucherDiscount = financialCalculator.calculateVoucherDiscount(booking.getVoucher(), totalRoomCharge);
        } else {
            voucherDiscount = BigDecimal.ZERO;
        }
        BigDecimal loyaltyDiscount = resolveLoyaltyRoomDiscount(booking, invoice, totalRoomCharge);
        BigDecimal estimatedTotal = subtotal.add(tax).subtract(voucherDiscount).subtract(loyaltyDiscount).max(BigDecimal.ZERO);

        List<Payment> payments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        BigDecimal depositPaid = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (depositPaid.compareTo(BigDecimal.ZERO) == 0 &&
                (BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus()))) {
            if (booking.getDepositRequired() != null && booking.getDepositRequired().compareTo(BigDecimal.ZERO) > 0) {
                depositPaid = booking.getDepositRequired();
            }
        }

        BigDecimal settlementPaid = payments.stream()
                .filter(p -> PaymentType.SETTLEMENT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        boolean isPaidFull = BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus()) ||
                (depositPaid.add(settlementPaid).compareTo(estimatedTotal) >= 0 && estimatedTotal.compareTo(BigDecimal.ZERO) > 0);

        return CustomerBookingHistorySummaryResponse.builder()
                .bookingCode(booking.getBookingCode())
                .roomNumber(roomNumber)
                .roomTypeName(roomTypeName)
                .checkInDate(booking.getCheckInDate())
                .checkOutDate(booking.getCheckOutDate())
                .nights(nights)
                .guestCount(booking.getGuestCount())
                .bookingStatus(booking.getStatus())
                .depositRequired(booking.getDepositRequired())
                .depositPaid(depositPaid)
                .totalAmount(estimatedTotal)
                .isPaidFull(isPaidFull)
                .createdAt(booking.getCreatedAt())
                .build();
    }

    private CustomerBookingHistoryDetailResponse buildDetailResponse(Booking booking) {
        List<BookingRoom> bookingRooms = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId());
        BookingRoom primaryBr = resolvePrimaryBookingRoom(bookingRooms);
        Room room = (primaryBr != null && primaryBr.getRoom() != null) ? primaryBr.getRoom() : null;
        RoomType roomType = room != null ? room.getRoomType() : null;

        String roomNumber = room != null ? room.getRoomNumber() : "N/A";
        Integer floor = room != null ? room.getFloor() : null;
        String roomTypeName = roomType != null ? roomType.getTypeName() : "N/A";
        BigDecimal basePrice = resolveBookingRoomPrice(primaryBr);
        String amenities = roomType != null ? roomType.getAmenities() : "";

        long nights = financialCalculator.calculateNights(booking.getCheckInDate(), booking.getCheckOutDate());
        BigDecimal roomCharge = calculateTotalRoomCharge(booking, bookingRooms, nights);

        // Lấy dịch vụ đã sử dụng (service_usage & service_request)
        List<ServiceUsage> usages = serviceUsageRepository.findByBooking_BookingId(booking.getBookingId());
        List<ServiceUsageResponse> servicesUsed = usages.stream().map(u -> ServiceUsageResponse.builder()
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
                .build()).collect(Collectors.collectingAndThen(Collectors.toList(),
                        billLines -> loyaltyBenefitSupport.withBillLines(billLines, booking.getBookingId())));

        List<ServiceRequestResponse> serviceRequests = serviceRequestRepository.findByBooking_BookingId(booking.getBookingId())
                .stream()
                .collect(Collectors.collectingAndThen(Collectors.toList(), loyaltyBenefitSupport::toResponses));

        BigDecimal serviceCharge = usages.stream()
                .filter(u -> !"CANCELED".equalsIgnoreCase(u.getStatus()) && !"CANCELLED".equalsIgnoreCase(u.getStatus()))
                .map(u -> u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        // Lấy hóa đơn hợp lệ (lọc bỏ hóa đơn CANCELED) và bao gồm giảm giá hội viên
        List<Invoice> invoices = invoiceRepository.findByBooking_BookingId(booking.getBookingId());
        Invoice invoice = invoices.stream()
                .filter(inv -> !"CANCELED".equalsIgnoreCase(inv.getStatus()))
                .findFirst()
                .orElse(invoices.isEmpty() ? null : invoices.get(0));

        BigDecimal subtotal = roomCharge.add(serviceCharge);
        BigDecimal taxAmount = financialCalculator.calculateTax(subtotal);
        BigDecimal manualDiscount;
        if (invoice != null && "PAID".equalsIgnoreCase(invoice.getStatus())) {
            manualDiscount = invoice.getDiscountAmount() != null ? invoice.getDiscountAmount() : BigDecimal.ZERO;
        } else if (invoice != null && invoice.getDiscountAmount() != null && invoice.getDiscountAmount().compareTo(BigDecimal.ZERO) > 0) {
            manualDiscount = invoice.getDiscountAmount();
        } else if (booking.getVoucher() != null) {
            manualDiscount = financialCalculator.calculateVoucherDiscount(booking.getVoucher(), roomCharge);
        } else {
            manualDiscount = BigDecimal.ZERO;
        }
        BigDecimal loyaltyDiscount = resolveLoyaltyRoomDiscount(booking, invoice, roomCharge);
        BigDecimal discountAmount = manualDiscount.add(loyaltyDiscount);
        BigDecimal totalAmount = subtotal.add(taxAmount).subtract(discountAmount).max(BigDecimal.ZERO);

        // Lấy lịch sử giao dịch thanh toán
        List<Payment> payments = paymentRepository.findByBooking_BookingId(booking.getBookingId());
        List<PaymentHistoryResponse> paymentTransactions = payments.stream().map(p -> PaymentHistoryResponse.builder()
                .paymentId(p.getPaymentId())
                .type(p.getType())
                .method(p.getMethod())
                .amount(p.getAmount())
                .note(p.getNote())
                .paidAt(p.getPaidAt())
                .build()).collect(Collectors.toList());

        BigDecimal depositPaid = payments.stream()
                .filter(p -> PaymentType.DEPOSIT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        if (depositPaid.compareTo(BigDecimal.ZERO) == 0 &&
                (BookingStatus.CONFIRMED.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus()) ||
                 BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus()))) {
            if (booking.getDepositRequired() != null && booking.getDepositRequired().compareTo(BigDecimal.ZERO) > 0) {
                depositPaid = booking.getDepositRequired();
            }
        }

        BigDecimal settlementPaid = payments.stream()
                .filter(p -> PaymentType.SETTLEMENT.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal refundPaid = payments.stream()
                .filter(p -> PaymentType.REFUND.name().equalsIgnoreCase(p.getType()))
                .map(p -> p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal remainingBalance = totalAmount.subtract(depositPaid).subtract(settlementPaid);
        if (remainingBalance.compareTo(BigDecimal.ZERO) < 0) {
            remainingBalance = BigDecimal.ZERO;
        }

        boolean isFullySettled = BookingStatus.CHECKED_OUT.name().equalsIgnoreCase(booking.getStatus()) ||
                remainingBalance.compareTo(BigDecimal.ZERO) <= 0;

        // Mã VietQR nếu đơn còn cần thanh toán
        BankTransferQrResponse qrCode = null;
        if (BookingStatus.PENDING_DEPOSIT.name().equalsIgnoreCase(booking.getStatus())) {
            qrCode = vietQrService.generateDepositQr(booking.getBookingCode(), booking.getDepositRequired());
        } else if (BookingStatus.CHECKED_IN.name().equalsIgnoreCase(booking.getStatus()) && !isFullySettled) {
            qrCode = vietQrService.generateSettlementQr(booking.getBookingCode(), remainingBalance);
        }

        Customer customer = booking.getCustomer();
        String customerPhone = "N/A";
        String customerEmail = "N/A";
        if (customer != null) {
            if (StringUtils.hasText(customer.getPhone())) {
                customerPhone = customer.getPhone();
            } else if (customer.getAccount() != null && StringUtils.hasText(customer.getAccount().getPhone())) {
                customerPhone = customer.getAccount().getPhone();
            }
            if (StringUtils.hasText(customer.getEmail())) {
                customerEmail = customer.getEmail();
            } else if (customer.getAccount() != null && StringUtils.hasText(customer.getAccount().getEmail())) {
                customerEmail = customer.getAccount().getEmail();
            }
        }

        return CustomerBookingHistoryDetailResponse.builder()
                .bookingId(booking.getBookingId())
                .bookingCode(booking.getBookingCode())
                .bookingStatus(booking.getStatus())
                .createdAt(booking.getCreatedAt())
                .customerName(customer != null ? customer.getFullName() : "N/A")
                .customerPhone(customerPhone)
                .customerEmail(customerEmail)
                .roomNumber(roomNumber)
                .floor(floor)
                .roomTypeName(roomTypeName)
                .pricePerNight(basePrice)
                .amenities(amenities)
                .checkInDate(booking.getCheckInDate())
                .checkOutDate(booking.getCheckOutDate())
                .nights(nights)
                .guestCount(booking.getGuestCount())
                .note(booking.getNote())
                .roomCharge(roomCharge)
                .serviceCharge(serviceCharge)
                .subtotal(subtotal)
                .taxRate(BigDecimal.valueOf(10.0))
                .taxAmount(taxAmount)
                .discountAmount(discountAmount)
                .totalAmount(totalAmount)
                .depositRequired(booking.getDepositRequired())
                .depositPaid(depositPaid)
                .settlementPaid(settlementPaid)
                .remainingBalance(remainingBalance)
                .isFullySettled(isFullySettled)
                .servicesUsed(servicesUsed)
                .serviceRequests(serviceRequests)
                .paymentTransactions(paymentTransactions)
                .invoiceNumber(invoice != null ? invoice.getInvoiceNumber() : null)
                .invoiceStatus(invoice != null ? invoice.getStatus() : null)
                .invoiceIssuedAt(invoice != null ? invoice.getIssuedAt() : null)
                .canceledAt(booking.getCanceledAt())
                .cancelReason(booking.getCancelReason())
                .refundAmount(refundPaid)
                .qrCode(qrCode)
                .build();
    }
}
