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

    /** Any hotel staff account (admin is a system role, not hotel staff) */
    public static final String ALL_STAFF = "hasAnyRole('HOUSEKEEPING', 'MAINTENANCE', 'MANAGER', 'RECEPTIONIST', 'SERVICE_STAFF')";

    /** Guest-facing endpoints (customer) plus admin */
    public static final String CUSTOMER_OR_ADMIN = "hasAnyRole('ADMIN', 'CUSTOMER')";

    /** Equipment register: supervisors + maintenance */
    public static final String EQUIPMENT_VIEW = "hasAnyRole('MAINTENANCE', 'MANAGER', 'RECEPTIONIST')";

    /** Room cleaning: housekeeping + supervisors */
    public static final String HOUSEKEEPING_DESK = "hasAnyRole('HOUSEKEEPING', 'MANAGER', 'RECEPTIONIST')";

    /** Completing / managing maintenance work: maintenance, manager */
    public static final String MAINTENANCE_DESK = "hasAnyRole('MAINTENANCE', 'MANAGER')";

    /** Everyone except service staff: supervisors, housekeeping, maintenance (room list, maintenance requests — results scoped by StaffScope) */
    public static final String OPERATIONS_STAFF = "hasAnyRole('HOUSEKEEPING', 'MAINTENANCE', 'MANAGER', 'RECEPTIONIST')";

    /** Service requests: service staff + supervisors */
    public static final String SERVICE_DESK = "hasAnyRole('MANAGER', 'RECEPTIONIST', 'SERVICE_STAFF')";

    /** Service staff only */
    public static final String SERVICE_STAFF_ONLY = "hasRole('SERVICE_STAFF')";

    /** Front-desk supervisors: manager, receptionist */
    public static final String SUPERVISORS = "hasAnyRole('MANAGER', 'RECEPTIONIST')";
}
