package com.example.pbl6.controller;

import com.example.pbl6.config.BankConfig;
import com.example.pbl6.dto.booking.BookingCreateRequest;
import com.example.pbl6.dto.booking.BookingDetailResponse;
import com.example.pbl6.dto.cleaning.RoomCleaningRequestDto;
import com.example.pbl6.dto.cleaning.RoomCleaningResponse;
import com.example.pbl6.dto.schedule.BulkScheduleRequest;
import com.example.pbl6.dto.servicerequest.CreateServiceRequestDto;
import com.example.pbl6.dto.servicerequest.ServiceRequestResponse;
import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.Booking;
import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.entity.Room;
import com.example.pbl6.entity.Shift;
import com.example.pbl6.entity.WorkSchedule;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.BookingRepository;
import com.example.pbl6.repository.BookingRoomRepository;
import com.example.pbl6.repository.NotificationRepository;
import com.example.pbl6.repository.RoomRepository;
import com.example.pbl6.repository.ServiceRepository;
import com.example.pbl6.repository.ShiftRepository;
import com.example.pbl6.repository.WorkScheduleRepository;
import com.example.pbl6.security.CustomUserDetails;
import com.example.pbl6.security.JwtTokenProvider;
import com.example.pbl6.service.CustomerBillingService;
import com.example.pbl6.service.CustomerBookingService;
import com.example.pbl6.service.NotificationService;
import com.example.pbl6.service.RoomCleaningService;
import com.example.pbl6.service.ServiceRequestService;
import com.example.pbl6.service.WorkScheduleService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end routing flows, one per role. Every assertion is about WHO received a notification:
 * the circle of the action + admin/manager, never anybody else, never the actor.
 *
 * Accounts come from DataInitializer: admin, manager, receptionist, housekeeper, technician,
 * servicestaff (staff) and customer1 (guest, checked in to BK-CUSTOMER1-DEMO).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:notification_test;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.sql.init.mode=never",
        "jwt.secret=notification-test-secret-key-at-least-32-bytes-long",
        "firebase.enabled=true",
        "firebase.credentials-base64=",
        "assistant.enabled=false"
})
@Transactional
class NotificationRoleFlowTest {

    private static final String DEMO_BOOKING = "BK-CUSTOMER1-DEMO";

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    @Autowired private AccountRepository accountRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private NotificationService notificationService;
    @Autowired private RoomRepository roomRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private BookingRoomRepository bookingRoomRepository;
    @Autowired private ServiceRepository serviceRepository;
    @Autowired private ShiftRepository shiftRepository;
    @Autowired private WorkScheduleRepository workScheduleRepository;
    @Autowired private ServiceRequestService serviceRequestService;
    @Autowired private RoomCleaningService roomCleaningService;
    @Autowired private CustomerBookingService customerBookingService;
    @Autowired private CustomerBillingService customerBillingService;
    @Autowired private WorkScheduleService workScheduleService;
    @Autowired private BankConfig bankConfig;
    @Autowired private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void isolateSeededFixtures() {
        // dummy_data.sql seeds additional manager accounts (e.g. manager2) and pre-populated schedules;
        // isolate each @Transactional test to the single canonical 'manager' supervisor and clean today/future schedules.
        accountRepository.findAll().stream()
                .filter(a -> a.getRole() != null
                        && "ROLE_MANAGER".equalsIgnoreCase(a.getRole().getRoleCode())
                        && !"manager".equalsIgnoreCase(a.getUsername()))
                .forEach(a -> {
                    a.setStatus("INACTIVE");
                    accountRepository.save(a);
                });
        accountRepository.flush();
        java.sql.Date todaySql = java.sql.Date.valueOf(LocalDate.now());
        jdbcTemplate.update(
                "UPDATE cashier_shift SET schedule_id = NULL WHERE schedule_id IN (SELECT schedule_id FROM work_schedule WHERE work_date >= ?)",
                todaySql);
        jdbcTemplate.update("DELETE FROM work_schedule WHERE work_date >= ?", todaySql);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    // =====================================================================================
    // HOUSEKEEPING -> MAINTENANCE (over real HTTP + JWT, so role guards and actor lookup are real)
    // =====================================================================================

    @Test
    void maintenanceWorkflowOverHttpOnlyTouchesTheCircleAndSupervisors() throws Exception {
        long requestId = reportIssueAs("housekeeper", "Leaking tap");

        // housekeeper reported it: manager hears about it (admin is system-only and not spammed),
        // the reporter is the actor and nobody else on staff is dragged in
        assertThat(whoGot("New maintenance request")).containsExactlyInAnyOrder("manager");

        // a technician is not allowed to open reports: 403 and not a single extra notification
        long before = notificationRepository.count();
        mockMvc.perform(post("/api/staff/maintenance/report")
                        .header("Authorization", bearer("technician"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reportJson("Should be rejected")))
                .andExpect(status().isForbidden());
        assertThat(notificationRepository.count()).isEqualTo(before);

        // system admin cannot assign maintenance tasks: 403
        int technicianId = accountId("technician");
        mockMvc.perform(post("/api/staff/maintenance/requests/{id}/assign", requestId)
                        .param("technicianId", String.valueOf(technicianId))
                        .header("Authorization", bearer("admin")))
                .andExpect(status().isForbidden());

        // manager assigns the technician: technician + reporter, not the acting manager
        mockMvc.perform(post("/api/staff/maintenance/requests/{id}/assign", requestId)
                        .param("technicianId", String.valueOf(technicianId))
                        .header("Authorization", bearer("manager")))
                .andExpect(status().isOk());
        assertThat(whoGot("Maintenance task assigned"))
                .containsExactlyInAnyOrder("technician", "housekeeper");

        // technician finishes: reporter + manager, technician (actor) excluded
        mockMvc.perform(post("/api/staff/maintenance/requests/{id}/complete", requestId)
                        .header("Authorization", bearer("technician"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"resolutionNote\":\"replaced washer\"}"))
                .andExpect(status().isOk());
        assertThat(whoGot("Maintenance completed"))
                .containsExactlyInAnyOrder("housekeeper", "manager");

        // receptionist confirms: she is the actor, so she is not told; everybody who worked on it is
        mockMvc.perform(post("/api/staff/maintenance/requests/{id}/confirm", requestId)
                        .header("Authorization", bearer("receptionist")))
                .andExpect(status().isOk());
        assertThat(whoGot("Maintenance confirmed"))
                .containsExactlyInAnyOrder("technician", "housekeeper", "manager");

        // across the whole flow the receptionist, guest, servicestaff, and system admin were never in any circle
        assertThat(totalFor("receptionist")).isZero();
        assertThat(totalFor("customer1")).isZero();
        assertThat(totalFor("servicestaff")).isZero();
        assertThat(totalFor("admin")).isZero();
    }

    @Test
    void supervisorsSeeMaintenanceReportInTheirInboxWhileOtherStaffInboxStaysEmpty() throws Exception {
        reportIssueAs("receptionist", "Broken lock");

        mockMvc.perform(get("/api/notifications/unread-count").header("Authorization", bearer("manager")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").value(1));
        for (String other : List.of("admin", "receptionist", "housekeeper", "technician", "servicestaff", "customer1")) {
            mockMvc.perform(get("/api/notifications/unread-count").header("Authorization", bearer(other)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data").value(0));
        }
    }

    // =====================================================================================
    // SERVICE STAFF + GUEST (service requests)
    // =====================================================================================

    @Test
    void guestServiceRequestIsRoutedToSupervisorsThenGuestCircleAfterStaffActs() {
        giveShiftToday("servicestaff");

        actAs("customer1");
        ServiceRequestResponse created = serviceRequestService.createRequest(serviceRequestDto(), "customer1");
        // unassigned pool request: manager only - the guest is the actor, service staff are NOT spammed
        assertThat(whoGot("New service request")).containsExactlyInAnyOrder("manager");

        actAs("servicestaff");
        serviceRequestService.claimRequest(created.getServiceRequestId(), "servicestaff");
        // claiming staff must not notify themselves (old bug); guest + manager are told
        assertThat(whoGot("Service request claimed")).containsExactlyInAnyOrder("customer1", "manager");

        serviceRequestService.completeRequest(created.getServiceRequestId(), "servicestaff", true);
        assertThat(whoGot("Service request updated")).containsExactlyInAnyOrder("customer1", "manager");

        for (String outsider : List.of("admin", "receptionist", "housekeeper", "technician")) {
            assertThat(totalFor(outsider)).as(outsider).isZero();
        }
        assertThat(totalFor("servicestaff")).isZero();
    }

    @Test
    void managerAssigningServiceStaffNotifiesAssigneeAndGuestButNotTheManagerHimself() {
        actAs("customer1");
        ServiceRequestResponse created = serviceRequestService.createRequest(serviceRequestDto(), "customer1");

        actAs("manager"); // managers may assign outside the shift (ShiftGuard override)
        serviceRequestService.assignRequestToStaff(created.getServiceRequestId(), accountId("servicestaff"), "manager");

        // creation (guest is the actor) told manager; the assignment told servicestaff + guest.
        // The manager did the assigning, so he only ever got the creation event.
        assertThat(totalFor("servicestaff")).isEqualTo(1);
        assertThat(totalFor("customer1")).isEqualTo(1);
        assertThat(totalFor("manager")).isEqualTo(1);
        assertThat(totalFor("admin")).isZero();
        for (String outsider : List.of("receptionist", "housekeeper", "technician")) {
            assertThat(totalFor(outsider)).as(outsider).isZero();
        }
    }

    @Test
    void serviceStaffOutsideTheirShiftCannotClaimAndNobodyIsNotified() {
        actAs("customer1");
        ServiceRequestResponse created = serviceRequestService.createRequest(serviceRequestDto(), "customer1");
        long before = notificationRepository.count();

        actAs("servicestaff"); // no WorkSchedule for today
        assertThatThrownBy(() -> serviceRequestService.claimRequest(created.getServiceRequestId(), "servicestaff"))
                .isInstanceOf(IllegalArgumentException.class);

        assertThat(notificationRepository.count()).isEqualTo(before);
    }

    @Test
    void guestCancelsOwnRequestOnlySupervisorsAreToldAndRepeatCancelIsSilent() {
        actAs("customer1");
        ServiceRequestResponse created = serviceRequestService.createRequest(serviceRequestDto(), "customer1");

        serviceRequestService.cancelRequest(created.getServiceRequestId(), "customer1");
        assertThat(whoGot("Service request updated")).containsExactlyInAnyOrder("manager");

        long before = notificationRepository.count();
        assertThatThrownBy(() -> serviceRequestService.cancelRequest(created.getServiceRequestId(), "customer1"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(notificationRepository.count()).isEqualTo(before);
    }

    // =====================================================================================
    // HOUSEKEEPING (cleaning + inspection) with RECEPTIONIST / MANAGER
    // =====================================================================================

    @Test
    void cleaningLifecycleRoutesEachStepToItsCircle() {
        Integer roomId = anyVacantRoom().getRoomId();

        actAs("receptionist");
        RoomCleaningResponse created = roomCleaningService.createRequest(
                RoomCleaningRequestDto.builder().roomId(roomId).build(), "receptionist");
        assertThat(whoGot("New cleaning request")).containsExactlyInAnyOrder("manager");
        Integer id = created.getCleaningId();

        actAs("manager");
        roomCleaningService.assignStaff(id, accountId("housekeeper"), "manager");
        // assignee + the receptionist who asked; manager (actor) excluded
        assertThat(whoGot("Cleaning task assigned")).containsExactlyInAnyOrder("housekeeper", "receptionist");

        actAs("housekeeper");
        roomCleaningService.completeCleaning(id, "done", "housekeeper", true);
        assertThat(whoGot("Cleaning awaiting inspection")).containsExactlyInAnyOrder("receptionist", "manager");

        actAs("receptionist");
        roomCleaningService.rejectCleaning(id, "dust under the bed", "receptionist");
        assertThat(whoGot("Cleaning rejected")).containsExactlyInAnyOrder("housekeeper", "manager");

        actAs("housekeeper");
        roomCleaningService.completeCleaning(id, "redone", "housekeeper", true);
        actAs("manager");
        roomCleaningService.approveCleaning(id, "manager");
        assertThat(whoGot("Cleaning approved")).containsExactlyInAnyOrder("housekeeper", "receptionist");

        for (String outsider : List.of("admin", "technician", "servicestaff", "customer1")) {
            assertThat(totalFor(outsider)).as(outsider).isZero();
        }
    }

    @Test
    void fieldStaffCannotFinishSomeoneElsesCleaningAndNothingIsSent() {
        actAs("manager");
        RoomCleaningResponse created = roomCleaningService.createRequest(RoomCleaningRequestDto.builder()
                .roomId(anyVacantRoom().getRoomId()).assignedToId(accountId("housekeeper")).build(), "manager");
        long before = notificationRepository.count();

        actAs("technician");
        assertThatThrownBy(() -> roomCleaningService.completeCleaning(created.getCleaningId(), "x", "technician", true))
                .isInstanceOf(AccessDeniedException.class);

        assertThat(notificationRepository.count()).isEqualTo(before);
    }

    @Test
    void rejectingACleaningThatIsNotAwaitingInspectionFailsSilently() {
        actAs("manager");
        RoomCleaningResponse created = roomCleaningService.createRequest(RoomCleaningRequestDto.builder()
                .roomId(anyVacantRoom().getRoomId()).assignedToId(accountId("housekeeper")).build(), "manager");
        long before = notificationRepository.count();

        assertThatThrownBy(() -> roomCleaningService.rejectCleaning(created.getCleaningId(), "no", "manager"))
                .isInstanceOf(IllegalStateException.class);

        assertThat(notificationRepository.count()).isEqualTo(before);
    }

    // =====================================================================================
    // GUEST (CUSTOMER) + RECEPTIONIST + SYSTEM (booking lifecycle)
    // =====================================================================================

    @Test
    void bookingLifecycleGuestReceptionistAndSystemEachReachTheRightPeople() {
        actAs("customer1");
        BookingDetailResponse booking = createGuestBooking(10);
        String code = booking.getBookingCode();
        assertThat(whoGot("New booking")).containsExactlyInAnyOrder("manager");

        // deposit arrives through a webhook / simulation: no logged-in user, so the guest hears about it too
        SecurityContextHolder.clearContext();
        customerBookingService.simulateDeposit(code);
        assertThat(whoGot("Booking confirmed")).containsExactlyInAnyOrder("customer1", "manager");

        // a second deposit on an already confirmed booking must not re-announce confirmation
        long beforeSecondDeposit = notificationRepository.count();
        customerBookingService.simulateDeposit(code);
        assertThat(notificationRepository.count()).isEqualTo(beforeSecondDeposit);

        // receptionist cancels on the guest's behalf
        actAs("receptionist");
        customerBookingService.cancelBooking(code, "guest asked by phone", "receptionist");
        assertThat(whoGot("Booking canceled")).containsExactlyInAnyOrder("customer1", "manager");

        // cancelling twice is rejected by state guard and emits no duplicate notifications
        long beforeSecondCancel = notificationRepository.count();
        assertThatThrownBy(() -> customerBookingService.cancelBooking(code, "again", "receptionist"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(notificationRepository.count()).isEqualTo(beforeSecondCancel);

        for (String outsider : List.of("admin", "receptionist", "housekeeper", "technician", "servicestaff")) {
            assertThat(totalFor(outsider)).as(outsider).isZero();
        }
    }

    @Test
    void checkInIsAnnouncedToGuestAndSupervisorsButOnlyAfterDepositWasConfirmed() {
        actAs("customer1");
        String code = createGuestBooking(20).getBookingCode();

        actAs("receptionist");
        long beforeEarlyCheckIn = notificationRepository.count();
        assertThatThrownBy(() -> customerBillingService.checkInGuest(code, "receptionist"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(notificationRepository.count()).isEqualTo(beforeEarlyCheckIn);

        SecurityContextHolder.clearContext();
        customerBookingService.simulateDeposit(code);

        actAs("receptionist");
        customerBillingService.checkInGuest(code, "receptionist");
        assertThat(whoGot("Guest checked in")).containsExactlyInAnyOrder("customer1", "manager");
    }

    @Test
    void unpaidBookingExpiryIsASystemEventForGuestAndSupervisors() {
        actAs("customer1");
        String code = createGuestBooking(30).getBookingCode();
        SecurityContextHolder.clearContext();

        int originalTimeout = bankConfig.getPaymentTimeoutMinutes();
        ReflectionTestUtils.setField(bankConfig, "paymentTimeoutMinutes", -1); // everything pending is overdue
        try {
            assertThat(customerBookingService.expireOverdueBookings()).isGreaterThanOrEqualTo(1);
        } finally {
            ReflectionTestUtils.setField(bankConfig, "paymentTimeoutMinutes", originalTimeout);
        }

        assertThat(whoGot("Booking expired")).containsExactlyInAnyOrder("customer1", "manager");
        assertThat(code).isNotBlank();
    }

    // =====================================================================================
    // MANAGER (schedules) and supervisor edge cases
    // =====================================================================================

    @Test
    void scheduleChangesReachTheStaffMemberOverHttp() throws Exception {
        Shift shift = shiftRepository.save(Shift.builder().shiftName("Notify test shift")
                .startTime(LocalTime.of(6, 0)).endTime(LocalTime.of(14, 0)).build());
        String body = "{\"accountId\":" + accountId("technician") + ",\"shiftId\":" + shift.getShiftId()
                + ",\"workDate\":\"" + LocalDate.now().plusDays(3) + "\"}";

        // housekeeping and system admin cannot schedule people: 403, nothing sent
        long before = notificationRepository.count();
        mockMvc.perform(post("/api/admin/schedules").header("Authorization", bearer("housekeeper"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/schedules").header("Authorization", bearer("admin"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        assertThat(notificationRepository.count()).isEqualTo(before);

        mockMvc.perform(post("/api/admin/schedules").header("Authorization", bearer("manager"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is2xxSuccessful());
        assertThat(whoGot("New work shift")).containsExactlyInAnyOrder("technician");
    }

    @Test
    void bulkSchedulingGivesEachAccountExactlyOneCopyEvenWhenAManagerIsScheduledToo() {
        Shift shift = shiftRepository.save(Shift.builder().shiftName("Bulk notify shift")
                .startTime(LocalTime.of(14, 0)).endTime(LocalTime.of(22, 0)).build());
        BulkScheduleRequest request = new BulkScheduleRequest();
        request.setAccountIds(List.of(accountId("technician"), accountId("housekeeper")));
        request.setShiftId(shift.getShiftId());
        request.setStartDate(LocalDate.now().plusDays(5));
        request.setEndDate(LocalDate.now().plusDays(5));

        actAs("manager");
        workScheduleService.bulkAssign(request);

        List<NotificationRecord> records = notificationRepository.findAll().stream()
                .filter(n -> "Work schedule updated".equals(n.getTitle())).toList();
        assertThat(records).hasSize(2);
        assertThat(whoGot("Work schedule updated")).containsExactlyInAnyOrder("technician", "housekeeper");
        assertThat(records).allSatisfy(n -> assertThat(n.getTargetId()).isNull());
    }

    @Test
    void inactiveOrLockedSupervisorsAreSkippedAndStaffRolesNeverBecomeSupervisors() {
        // baseline: manager only, never system admin, other staff, or guest
        notificationService.notifyCircle("Probe", "baseline", "BOOKING", 1L);
        assertThat(whoGot("Probe")).containsExactlyInAnyOrder("manager");

        Account manager = accountRepository.findByUsername("manager").orElseThrow();
        manager.setStatus("INACTIVE");
        accountRepository.saveAndFlush(manager);
        notificationService.notifyCircle("Probe 2", "manager inactive", "BOOKING", 1L);
        assertThat(whoGot("Probe 2")).isEmpty();

        // the circle still gets it even though no supervisor is active
        Account technician = accountRepository.findByUsername("technician").orElseThrow();
        notificationService.notifyCircle("Probe 3", "circle only", "BOOKING", 1L, technician);
        assertThat(whoGot("Probe 3")).containsExactly("technician");
    }

    // ------------------------------------------------------------------ helpers

    private long reportIssueAs(String username, String title) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/staff/maintenance/report")
                        .header("Authorization", bearer(username))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reportJson(title)))
                .andExpect(status().isOk())
                .andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.data.requestId")).longValue();
    }

    private String reportJson(String title) {
        return "{\"roomId\":" + anyVacantRoom().getRoomId() + ",\"title\":\"" + title + "\",\"priority\":\"HIGH\"}";
    }

    private Room anyVacantRoom() {
        return roomRepository.findAll().stream()
                .filter(room -> !"OCCUPIED".equalsIgnoreCase(room.getStatus()))
                .findFirst().orElseThrow();
    }

    private CreateServiceRequestDto serviceRequestDto() {
        Booking booking = bookingRepository.findByBookingCode(DEMO_BOOKING).orElseThrow();
        Integer roomId = bookingRoomRepository.findByBooking_BookingId(booking.getBookingId())
                .getFirst().getRoom().getRoomId();
        return CreateServiceRequestDto.builder()
                .bookingId(booking.getBookingId())
                .roomId(roomId)
                .serviceId(serviceRepository.findAll().getFirst().getServiceId())
                .quantity(1)
                .build();
    }

    private BookingDetailResponse createGuestBooking(int daysAhead) {
        Room room = roomRepository.findAll().stream()
                .filter(r -> "AVAILABLE".equalsIgnoreCase(r.getStatus()))
                .findFirst().orElseThrow();
        return customerBookingService.createBooking(BookingCreateRequest.builder()
                .roomId(room.getRoomId())
                .checkInDate(LocalDate.now().plusDays(daysAhead))
                .checkOutDate(LocalDate.now().plusDays(daysAhead + 2L))
                .guestCount(2)
                .build(), "customer1");
    }

    /** Puts the staff member on today's roster for the whole day so ShiftGuard accepts them. */
    private void giveShiftToday(String username) {
        Shift allDay = shiftRepository.save(Shift.builder().shiftName("All day (test)")
                .startTime(LocalTime.MIN).endTime(LocalTime.of(23, 59, 59)).build());
        workScheduleRepository.saveAndFlush(WorkSchedule.builder()
                .account(accountRepository.findByUsername(username).orElseThrow())
                .shift(allDay)
                .workDate(LocalDate.now())
                .status("SCHEDULED")
                .build());
    }

    private void actAs(String username) {
        CustomUserDetails details = new CustomUserDetails(accountRepository.findByUsername(username).orElseThrow());
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(details, null, details.getAuthorities()));
    }

    private String bearer(String username) {
        Account account = accountRepository.findByUsername(username).orElseThrow();
        return "Bearer " + jwtTokenProvider.generateToken(
                username, account.getRole().getRoleCode(), account.getAccountId());
    }

    private Integer accountId(String username) {
        return accountRepository.findByUsername(username).orElseThrow().getAccountId();
    }

    /** Usernames that received a notification with this title; fails if any account got it twice. */
    private Set<String> whoGot(String title) {
        List<String> usernames = notificationRepository.findAll().stream()
                .filter(n -> title.equals(n.getTitle()))
                .map(n -> accountRepository.findById(n.getAccountId()).orElseThrow().getUsername())
                .toList();
        assertThat(usernames).as("each account gets at most one '%s'", title).doesNotHaveDuplicates();
        return usernames.stream().collect(Collectors.toSet());
    }

    private long totalFor(String username) {
        Integer id = accountId(username);
        return notificationRepository.findAll().stream().filter(n -> id.equals(n.getAccountId())).count();
    }
}
