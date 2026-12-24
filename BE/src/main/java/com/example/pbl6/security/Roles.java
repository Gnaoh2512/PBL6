package com.example.pbl6.security;

/**
 * Single source of truth for {@code @PreAuthorize} role expressions.
 * Own-task scoping for field staff (service / housekeeping / maintenance) lives in
 * {@link com.example.pbl6.common.StaffScope}.
 */
public final class Roles {

    private Roles() {
    }

    /**
     * Admin only: system management - accounts and roles, audit logs, system access and
     * technical configuration. Admin does NOT run hotel operations.
     */
    public static final String ADMIN_ONLY = "hasRole('ADMIN')";

    /**
     * Manager only: hotel operations - staff schedules, occupancy / revenue reports,
     * booking and room status oversight, cleaning and maintenance assignments, service
     * requests, vouchers and loyalty policies.
     */
    public static final String MANAGER_ONLY = "hasRole('MANAGER')";

    /** Any operational staff account (excludes system ADMIN) */
    public static final String ALL_STAFF = "hasAnyRole('HOUSEKEEPING', 'MAINTENANCE', 'MANAGER', 'RECEPTIONIST', 'SERVICE_STAFF')";

    /** Guest-facing endpoints (customer only) */
    public static final String CUSTOMER_ONLY = "hasRole('CUSTOMER')";

    /** Equipment register: operational supervisors + maintenance */
    public static final String EQUIPMENT_VIEW = "hasAnyRole('MAINTENANCE', 'MANAGER', 'RECEPTIONIST')";

    /** Room cleaning: housekeeping + operational supervisors */
    public static final String HOUSEKEEPING_DESK = "hasAnyRole('HOUSEKEEPING', 'MANAGER', 'RECEPTIONIST')";

    /** Completing / managing maintenance work: maintenance + manager */
    public static final String MAINTENANCE_DESK = "hasAnyRole('MAINTENANCE', 'MANAGER')";

    /** Operational staff excluding service staff: manager, receptionist, housekeeping, maintenance (scoped by StaffScope) */
    public static final String OPERATIONS_STAFF = "hasAnyRole('HOUSEKEEPING', 'MAINTENANCE', 'MANAGER', 'RECEPTIONIST')";

    /** Service requests: service staff + operational supervisors */
    public static final String SERVICE_DESK = "hasAnyRole('MANAGER', 'RECEPTIONIST', 'SERVICE_STAFF')";

    /** Service staff only */
    public static final String SERVICE_STAFF_ONLY = "hasRole('SERVICE_STAFF')";

    /** Front-desk operational supervisors: manager, receptionist */
    public static final String SUPERVISORS = "hasAnyRole('MANAGER', 'RECEPTIONIST')";
}
