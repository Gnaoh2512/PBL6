package com.example.pbl6.config;

import com.example.pbl6.entity.*;
import com.example.pbl6.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalTime;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Component
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {

    private final RoleRepository roleRepository;
    private final AccountRepository accountRepository;
    private final LoyaltyTierRepository loyaltyTierRepository;
    private final BookingRepository bookingRepository;
    private final ShiftRepository shiftRepository;
    private final DataSource dataSource;

    /** Đặt HOTEL_SEED_DEMO_DATA=false khi chạy thật. */
    @Value("${hotel.demo.seed-data:true}")
    private boolean seedDemoData;

    @Override
    public void run(String... args) throws Exception {
        // Dữ liệu demo nằm trong một file duy nhất (dummy_data.sql), chỉ nạp vào CSDL còn trống
        if (seedDemoData && roleRepository.count() == 0 && accountRepository.count() == 0
                && bookingRepository.count() == 0) {
            loadDemoData();
        }
        initRoles();
        ensureLoyaltyTiers();
        mergeLegacyCashierRole();
        ensureShiftNames();
    }

    private void loadDemoData() throws IOException, SQLException {
        String sql = new String(new ClassPathResource("dummy_data.sql").getInputStream().readAllBytes(),
                StandardCharsets.UTF_8);
        // Bỏ các lệnh chỉ dành cho mysql client; giao dịch do Java quản lý
        String portable = sql.lines()
                .filter(l -> !(l.startsWith("USE ") || l.startsWith("SET NAMES")
                        || l.startsWith("START TRANSACTION") || l.startsWith("COMMIT")))
                .collect(Collectors.joining("\n"));
        try (Connection connection = dataSource.getConnection()) {
            boolean autoCommit = connection.getAutoCommit();
            connection.setAutoCommit(false);
            try {
                ScriptUtils.executeSqlScript(connection, new EncodedResource(
                        new ByteArrayResource(portable.getBytes(StandardCharsets.UTF_8)), StandardCharsets.UTF_8));
                connection.commit();
            } catch (RuntimeException e) {
                connection.rollback();
                throw e;
            } finally {
                connection.setAutoCommit(autoCommit);
            }
            if ("H2".equalsIgnoreCase(connection.getMetaData().getDatabaseProductName())) {
                restartH2Identities(connection);
            }
        }
        log.info("Đã nạp dữ liệu demo từ dummy_data.sql (mật khẩu mặc định: 123456)");
    }

    /** H2 không tự tăng bộ đếm IDENTITY khi INSERT có sẵn ID. */
    private void restartH2Identities(Connection connection) throws SQLException {
        List<String> alters = new java.util.ArrayList<>();
        try (Statement st = connection.createStatement();
             ResultSet rs = st.executeQuery("SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
                     + "WHERE IS_IDENTITY = 'YES'")) {
            while (rs.next()) {
                alters.add("ALTER TABLE \"" + rs.getString(1) + "\" ALTER COLUMN \"" + rs.getString(2)
                        + "\" RESTART WITH 10000");
            }
        }
        try (Statement st = connection.createStatement()) {
            for (String alter : alters) st.execute(alter);
        }
        if (!connection.getAutoCommit()) connection.commit();
    }

    private void initRoles() {
        List<Role> roles = List.of(
                Role.builder().roleCode("ROLE_ADMIN").roleName("Quản trị viên hệ thống").description("Quản trị hệ thống: tài khoản & vai trò, nhật ký hoạt động, truy cập hệ thống, cấu hình kỹ thuật").build(),
                Role.builder().roleCode("ROLE_MANAGER").roleName("Quản lý khách sạn").description("Quản lý vận hành: lịch làm việc, báo cáo công suất & doanh thu, giám sát đặt phòng/trạng thái phòng, phân công dọn phòng & bảo trì, yêu cầu dịch vụ, ưu đãi & chính sách loyalty").build(),
                Role.builder().roleCode("ROLE_RECEPTIONIST").roleName("Nhân viên lễ tân").description("Tiếp tân và đặt phòng").build(),
                Role.builder().roleCode("ROLE_HOUSEKEEPING").roleName("Nhân viên buồng phòng").description("Dọn phòng và kiểm tra phòng").build(),
                Role.builder().roleCode("ROLE_MAINTENANCE").roleName("Nhân viên bảo trì").description("Sửa chữa cơ sở vật chất").build(),
                Role.builder().roleCode("ROLE_SERVICE_STAFF").roleName("Nhân viên dịch vụ").description("Phục vụ đồ ăn và dịch vụ buồng").build(),
                Role.builder().roleCode("ROLE_CUSTOMER").roleName("Khách hàng").description("Tài khoản khách hàng trực tuyến").build()
        );
        List<Role> missingRoles = roles.stream()
                .filter(role -> roleRepository.findByRoleCode(role.getRoleCode()).isEmpty())
                .toList();
        if (!missingRoles.isEmpty()) {
            roleRepository.saveAll(missingRoles);
            log.info("Đã khởi tạo {} vai trò hệ thống còn thiếu (RBAC)", missingRoles.size());
        }
    }

    private void ensureLoyaltyTiers() {
        List<LoyaltyTier> tiers = List.of(
                LoyaltyTier.builder().tierCode("SEASHELL").tierName("Hạng Sò Biển (Seashell)").tierLevel(1).minScore(BigDecimal.ZERO).description("Hạng khởi đầu cho khách hàng đăng ký mới.").build(),
                LoyaltyTier.builder().tierCode("STARFISH").tierName("Hạng Sao Biển (Starfish)").tierLevel(2).minScore(BigDecimal.TEN).description("Đạt từ 10 điểm tích lũy.").build(),
                LoyaltyTier.builder().tierCode("CORAL").tierName("Hạng San Hô (Coral)").tierLevel(3).minScore(BigDecimal.valueOf(30)).description("Đạt từ 30 điểm tích lũy.").build(),
                LoyaltyTier.builder().tierCode("PEARL").tierName("Hạng Ngọc Trai (Pearl)").tierLevel(4).minScore(BigDecimal.valueOf(80)).description("Đạt từ 80 điểm tích lũy.").build()
        );
        List<LoyaltyTier> missing = tiers.stream()
                .filter(tier -> loyaltyTierRepository.findByTierCode(tier.getTierCode()).isEmpty())
                .toList();
        if (!missing.isEmpty()) loyaltyTierRepository.saveAll(missing);
    }

    /** Move accounts from the retired cashier role to the unified receptionist role. */
    private void mergeLegacyCashierRole() {
        Role receptionistRole = roleRepository.findByRoleCode("ROLE_RECEPTIONIST").orElse(null);
        Role cashierRole = roleRepository.findByRoleCode("ROLE_CASHIER").orElse(null);
        if (receptionistRole == null) return;

        List<Account> legacyCashiers = accountRepository.findAll().stream()
                .filter(account -> (account.getRole() != null
                        && "ROLE_CASHIER".equalsIgnoreCase(account.getRole().getRoleCode()))
                        || "cashier".equalsIgnoreCase(account.getUsername()))
                .toList();
        legacyCashiers.forEach(account -> {
            if (account.getRole() != null && "ROLE_CASHIER".equalsIgnoreCase(account.getRole().getRoleCode())) {
                account.setRole(receptionistRole);
            }
            if ("cashier".equalsIgnoreCase(account.getUsername())) account.setStatus("INACTIVE");
        });
        accountRepository.saveAll(legacyCashiers);
        if (cashierRole != null) roleRepository.delete(cashierRole);
        if (!legacyCashiers.isEmpty()) log.info("Retired legacy cashier role and demo account");
    }

    /** Older databases were seeded with unnamed shifts, which the calendar cannot label. */
    private void ensureShiftNames() {
        List<Shift> unnamed = shiftRepository.findAll().stream()
                .filter(shift -> shift.getShiftName() == null || shift.getShiftName().isBlank())
                .toList();
        if (unnamed.isEmpty()) return;
        unnamed.forEach(shift -> shift.setShiftName(defaultShiftName(shift)));
        shiftRepository.saveAll(unnamed);
        log.info("Đã đặt tên cho {} ca làm việc chưa có tên", unnamed.size());
    }

    private String defaultShiftName(Shift shift) {
        LocalTime start = shift.getStartTime();
        LocalTime end = shift.getEndTime();
        if (LocalTime.of(6, 0).equals(start) && LocalTime.of(14, 0).equals(end)) return "Ca sáng";
        if (LocalTime.of(14, 0).equals(start) && LocalTime.of(22, 0).equals(end)) return "Ca chiều";
        if (LocalTime.of(22, 0).equals(start) && LocalTime.of(6, 0).equals(end)) return "Ca đêm";
        return "Ca " + start + "-" + end;
    }
}
