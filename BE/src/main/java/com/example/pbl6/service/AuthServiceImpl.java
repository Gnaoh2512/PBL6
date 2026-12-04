package com.example.pbl6.service;

import com.example.pbl6.dto.auth.AccountResponse;
import com.example.pbl6.dto.auth.AuthResponse;
import com.example.pbl6.dto.auth.LoginRequest;
import com.example.pbl6.dto.auth.RegisterRequest;
import com.example.pbl6.entity.Account;
import com.example.pbl6.entity.Customer;
import com.example.pbl6.entity.CustomerLoyalty;
import com.example.pbl6.entity.Role;
import com.example.pbl6.exception.ResourceNotFoundException;
import com.example.pbl6.repository.AccountRepository;
import com.example.pbl6.repository.CustomerLoyaltyRepository;
import com.example.pbl6.repository.CustomerRepository;
import com.example.pbl6.repository.LoyaltyTierRepository;
import com.example.pbl6.repository.RoleRepository;
import com.example.pbl6.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final int LOCK_DURATION_MINUTES = 5;

    private record AttemptState(int failures, LocalDateTime lockedUntil) {}
    private final Map<String, AttemptState> loginAttempts = new ConcurrentHashMap<>();

    private final AccountRepository accountRepository;
    private final RoleRepository roleRepository;
    private final CustomerRepository customerRepository;
    private final CustomerLoyaltyRepository customerLoyaltyRepository;
    private final LoyaltyTierRepository loyaltyTierRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final AuditLogService auditLogService;

    @Override
    @Transactional
    public AccountResponse register(RegisterRequest request) {
        String username = request.getUsername().trim();
        if (accountRepository.existsByUsername(username)) {
            throw new IllegalArgumentException("Tên đăng nhập '" + username + "' đã được sử dụng");
        }

        if (StringUtils.hasText(request.getEmail())) {
            String email = request.getEmail().trim();
            if (accountRepository.existsByEmail(email)) {
                throw new IllegalArgumentException("Email '" + email + "' đã được đăng ký cho tài khoản khác");
            }
        }

        // Public self-registration is strictly scoped to ROLE_CUSTOMER.
        Role role = roleRepository.findByRoleCode("ROLE_CUSTOMER").orElse(null);

        Account account = Account.builder()
                .username(username)
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .fullName(request.getFullName().trim())
                .email(StringUtils.hasText(request.getEmail()) ? request.getEmail().trim() : null)
                .phone(StringUtils.hasText(request.getPhone()) ? request.getPhone().trim() : null)
                .role(role)
                .status("ACTIVE")
                .build();

        Account saved = accountRepository.save(account);
        if (role != null && "ROLE_CUSTOMER".equalsIgnoreCase(role.getRoleCode())) {
            // Always create a dedicated Customer row bound to this Account; never hijack an existing Customer by unverified email.
            Customer customer = Customer.builder()
                    .account(saved)
                    .fullName(saved.getFullName())
                    .email(saved.getEmail())
                    .phone(saved.getPhone())
                    .build();
            Customer savedCustomer = customerRepository.save(customer);
            if (customerLoyaltyRepository.findByCustomer_CustomerId(savedCustomer.getCustomerId()).isEmpty()) {
                loyaltyTierRepository.findByTierCode("SEASHELL").ifPresent(tier ->
                        customerLoyaltyRepository.save(CustomerLoyalty.builder()
                                .customer(savedCustomer)
                                .tier(tier)
                                .totalStayDays(0)
                                .totalSpent(java.math.BigDecimal.ZERO)
                                .totalScore(java.math.BigDecimal.ZERO)
                                .build()));
            }
        }
        log.info("Registered new user with username: {}", saved.getUsername());

        auditLogService.log(saved, "XÁC THỰC", "REGISTER", "account", Long.valueOf(saved.getAccountId()),
                "Đăng ký tài khoản khách hàng mới: " + saved.getUsername() + " (Họ tên: " + saved.getFullName() + ")");

        return AccountResponse.fromEntity(saved);
    }

    @Override
    @Transactional
    public AuthResponse login(LoginRequest request) {
        String username = request.getUsername().trim();
        String attemptKey = username.toLowerCase(java.util.Locale.ROOT);

        AttemptState currentAttempt = loginAttempts.get(attemptKey);
        if (currentAttempt != null && currentAttempt.lockedUntil() != null
                && LocalDateTime.now().isBefore(currentAttempt.lockedUntil())) {
            throw new IllegalStateException("Tài khoản tạm thời bị khóa do đăng nhập sai quá " + MAX_FAILED_ATTEMPTS
                    + " lần liên tiếp. Vui lòng thử lại sau " + LOCK_DURATION_MINUTES + " phút!");
        }

        Account account = accountRepository.findByUsername(username).orElse(null);
        if (account == null || !passwordEncoder.matches(request.getPassword(), account.getPasswordHash())) {
            recordFailedLogin(attemptKey);
            throw new IllegalArgumentException("Tên đăng nhập hoặc mật khẩu không chính xác");
        }

        loginAttempts.remove(attemptKey);

        if ("LOCKED".equalsIgnoreCase(account.getStatus())) {
            throw new IllegalArgumentException("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên");
        }

        if ("INACTIVE".equalsIgnoreCase(account.getStatus())) {
            throw new IllegalArgumentException("Tài khoản của bạn hiện đang ngưng hoạt động");
        }

        account.setLastLogin(LocalDateTime.now());
        accountRepository.save(account);

        if (account.getRole() == null || !StringUtils.hasText(account.getRole().getRoleCode())) {
            throw new IllegalStateException("Tài khoản chưa được gán vai trò. Vui lòng liên hệ quản trị viên.");
        }
        String roleStr = account.getRole().getRoleCode().trim().toUpperCase(java.util.Locale.ROOT);
        if (!roleStr.startsWith("ROLE_")) roleStr = "ROLE_" + roleStr;
        String token = jwtTokenProvider.generateToken(account.getUsername(), roleStr, account.getAccountId());

        auditLogService.log(account, "XÁC THỰC", "LOGIN", "account", Long.valueOf(account.getAccountId()),
                "Đăng nhập thành công vào hệ thống (Vai trò: " + (account.getRole() != null ? account.getRole().getRoleCode() : "N/A") + ")");

        return AuthResponse.builder()
                .accessToken(token)
                .tokenType("Bearer")
                .expiresInMs(jwtTokenProvider.getExpirationMs())
                .user(AccountResponse.fromEntity(account))
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public AccountResponse getCurrentUser(String username) {
        Account account = accountRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin tài khoản: " + username));
        return AccountResponse.fromEntity(account);
    }

    private void recordFailedLogin(String attemptKey) {
        loginAttempts.compute(attemptKey, (k, existing) -> {
            int nextFailures = (existing == null || (existing.lockedUntil() != null && LocalDateTime.now().isAfter(existing.lockedUntil())))
                    ? 1 : existing.failures() + 1;
            LocalDateTime lockedUntil = nextFailures >= MAX_FAILED_ATTEMPTS
                    ? LocalDateTime.now().plusMinutes(LOCK_DURATION_MINUTES)
                    : null;
            return new AttemptState(nextFailures, lockedUntil);
        });
    }
}
