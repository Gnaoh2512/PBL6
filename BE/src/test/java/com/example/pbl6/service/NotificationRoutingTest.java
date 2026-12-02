package com.example.pbl6.service;

import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.NotificationRecord;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.NotificationRepository;
import com.example.pbl6.security.CustomUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Edge cases of the routing rule implemented by {@link NotificationService#notifyCircle}:
 * circle + admin/manager, never anybody else, never the actor, one copy per account.
 */
@ExtendWith(MockitoExtension.class)
class NotificationRoutingTest {

    private static final Account ADMIN = account(1, "admin");
    private static final Account MANAGER = account(2, "manager");
    private static final Account GUEST = account(10, "customer1");
    private static final Account HOUSEKEEPER = account(11, "housekeeper");
    private static final Account TECHNICIAN = account(12, "technician");

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private AccountRepository accountRepository;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private NotificationService notificationService;

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void circleMemberWhoIsAlsoSupervisorReceivesExactlyOneCopy() {
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("Booking canceled", "BK-1", "BOOKING", 5L, MANAGER, GUEST);

        assertThat(recipients(3)).containsExactlyInAnyOrder(1, 2, 10);
    }

    @Test
    void sameAccountListedTwiceInCircleIsDeduplicatedEvenAsDifferentInstances() {
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("t", "b", "SERVICE_REQUEST", 5L, GUEST, account(10, "customer1-copy"));

        assertThat(recipients(3)).containsExactlyInAnyOrder(1, 2, 10);
    }

    @Test
    void nullAndUnsavedCircleMembersAreIgnoredInsteadOfFailing() {
        supervisorsAre(ADMIN, MANAGER);
        Account unsaved = Account.builder().username("ghost").build();

        notificationService.notifyCircle("t", "b", "CLEANING", 5L, (Account) null, unsaved);

        assertThat(recipients(2)).containsExactlyInAnyOrder(1, 2);
    }

    @Test
    void nullCircleArrayStillReachesSupervisors() {
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("t", "b", "CASHIER", 5L, (Account[]) null);

        assertThat(recipients(2)).containsExactlyInAnyOrder(1, 2);
    }

    @Test
    void emptyCircleReachesOnlySupervisorsNeverOtherStaff() {
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("Cashier shift opened", "Shift #1", "CASHIER", 1L);

        assertThat(recipients(2)).containsExactlyInAnyOrder(1, 2)
                .doesNotContain(HOUSEKEEPER.getAccountId(), TECHNICIAN.getAccountId(), GUEST.getAccountId());
    }

    @Test
    void onlyAdminAndManagerRoleCodesAreEverQueriedAsSupervisors() {
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("t", "b", "BOOKING", 1L);

        verify(accountRepository).findActiveByRoleCodes(List.of("ROLE_ADMIN", "ROLE_MANAGER"));
    }

    @Test
    void noSupervisorsAtAllMeansOnlyTheCircleIsNotified() {
        supervisorsAre();

        notificationService.notifyCircle("t", "b", "MAINTENANCE", 7L, TECHNICIAN, HOUSEKEEPER);

        assertThat(recipients(2)).containsExactlyInAnyOrder(11, 12);
    }

    @Test
    void noSupervisorsAndNoCircleSendsNothing() {
        supervisorsAre();

        notificationService.notifyCircle("t", "b", "MAINTENANCE", 7L);

        verify(notificationRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any(Object.class));
    }

    @Test
    void adminActingIsNotNotifiedAboutOwnActionButManagerAndCircleAre() {
        actingAs(ADMIN);
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("Maintenance task assigned", "Leak", "MAINTENANCE", 7L, TECHNICIAN);

        assertThat(recipients(2)).containsExactlyInAnyOrder(2, 12);
    }

    @Test
    void staffActingInsideTheirOwnCircleIsSkippedButSupervisorsAndGuestAreNotified() {
        actingAs(HOUSEKEEPER);
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("Cleaning completed", "Room 101", "CLEANING", 3L, HOUSEKEEPER, GUEST);

        assertThat(recipients(3)).containsExactlyInAnyOrder(1, 2, 10);
    }

    @Test
    void guestActingIsNotToldAboutOwnBookingButSupervisorsAre() {
        actingAs(GUEST);
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("New booking", "BK-9", "BOOKING", 9L, GUEST);

        assertThat(recipients(2)).containsExactlyInAnyOrder(1, 2);
    }

    @Test
    void withoutLoggedInUserEveryoneInTheCircleIsNotified() {
        // webhook / scheduled job: nobody is "the actor", so even the guest must hear about it
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("Booking confirmed", "BK-1", "BOOKING", 5L, GUEST);

        assertThat(recipients(3)).containsExactlyInAnyOrder(1, 2, 10);
    }

    @Test
    void anonymousStringPrincipalIsNotMistakenForAnActor() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("anonymousUser", null, List.of()));
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("t", "b", "BOOKING", 5L, GUEST);

        assertThat(recipients(3)).containsExactlyInAnyOrder(1, 2, 10);
    }

    @Test
    void actorWithoutPersistedIdDoesNotRemoveAnybody() {
        actingAs(Account.builder().username("unsaved").build());
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("t", "b", "BOOKING", 5L, GUEST);

        assertThat(recipients(3)).containsExactlyInAnyOrder(1, 2, 10);
    }

    @Test
    void everyRecipientGetsItsOwnRecordAndCreatedEventWithIdenticalContent() {
        supervisorsAre(ADMIN, MANAGER);

        notificationService.notifyCircle("Booking canceled", "BK-1 was canceled", "BOOKING", null, GUEST);

        ArgumentCaptor<NotificationRecord> saved = ArgumentCaptor.forClass(NotificationRecord.class);
        verify(notificationRepository, times(3)).save(saved.capture());
        assertThat(saved.getAllValues()).allSatisfy(record -> {
            assertThat(record.getTitle()).isEqualTo("Booking canceled");
            assertThat(record.getBody()).isEqualTo("BK-1 was canceled");
            assertThat(record.getType()).isEqualTo("BOOKING");
            assertThat(record.getTargetId()).isNull();
            assertThat(record.getIsRead()).isFalse();
            assertThat(record.getCreatedAt()).isNotNull();
        });
        verify(eventPublisher, times(3)).publishEvent(any(NotificationCreatedEvent.class));
    }

    // ------------------------------------------------------------------ helpers

    private void supervisorsAre(Account... supervisors) {
        when(accountRepository.findActiveByRoleCodes(any())).thenReturn(List.of(supervisors));
    }

    private void actingAs(Account actor) {
        CustomUserDetails details = new CustomUserDetails(actor);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(details, null, details.getAuthorities()));
    }

    private Set<Integer> recipients(int expectedRecords) {
        ArgumentCaptor<NotificationRecord> saved = ArgumentCaptor.forClass(NotificationRecord.class);
        verify(notificationRepository, times(expectedRecords)).save(saved.capture());
        Set<Integer> ids = saved.getAllValues().stream()
                .map(NotificationRecord::getAccountId)
                .collect(Collectors.toSet());
        // one record per account: no duplicates slipped through
        assertThat(ids).hasSize(expectedRecords);
        return ids;
    }

    private static Account account(int id, String username) {
        return Account.builder().accountId(id).username(username).build();
    }
}
