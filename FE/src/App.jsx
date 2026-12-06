import React from "react";
import AssistantWidget from "./components/assistant/AssistantWidget";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ToastProvider } from "./contexts/ToastContext";
import { NotificationsProvider } from "./contexts/NotificationsContext";
import NotificationInboxPage from "./pages/notifications/NotificationInboxPage";

// Public Pages
import HomePage from "./pages/public/HomePage";
import BookingPage from "./pages/public/BookingPage";
import ServicesPage from "./pages/public/ServicesPage";
import GuestBookingsPage from "./pages/public/HistoryPage";
import LoginPage from "./pages/auth/LoginPage";
import RegisterPage from "./pages/auth/RegisterPage";
import GuestLayout from "./pages/guest/GuestLayout";
import GuestDashboardPage from "./pages/guest/GuestDashboardPage";
import GuestLoyaltyPage from "./pages/guest/GuestLoyaltyPage";
import PortalOverviewPage from "./pages/portal/PortalOverviewPage";
import StaffBookingsPage from "./pages/staff/StaffBookingsPage";
import StaffRequestsPage from "./pages/staff/StaffRequestsPage";
import StaffMaintenancePage from "./pages/staff/StaffMaintenancePage";
import ProfilePage from "./pages/guest/ProfilePage";
import "./styles/redesign.css";

// Staff Section
import StaffLayout from "./pages/staff/StaffLayout";
import StaffShiftsPage from "./pages/staff/StaffShiftsPage";
import StaffSchedulesPage from "./pages/staff/StaffSchedulesPage";
import StaffRoomsPage from "./pages/staff/StaffRoomsPage";
import StaffWalkInPage from "./pages/staff/StaffWalkInPage";

// Admin Section
import AdminLayout from "./pages/admin/AdminLayout";
import AdminAccountsPage from "./pages/admin/AdminAccountsPage";
import AdminActivityLogPage from "./pages/admin/AdminActivityLogPage";
import AdminRoomsPage from "./pages/admin/AdminRoomsPage";
import AdminServicesPage from "./pages/admin/AdminServicesPage";
import AdminSchedulesPage from "./pages/admin/AdminSchedulesPage";
import AdminVouchersPage from "./pages/admin/AdminVouchersPage";
import AdminEquipmentPage from "./pages/admin/AdminEquipmentPage";
import AdminLoyaltyPage from "./pages/admin/AdminLoyaltyPage";
import AdminReportsPage from "./pages/admin/AdminReportsPage";

const STAFF_ROLES = ["RECEPTIONIST", "HOUSEKEEPING", "SERVICE_STAFF", "MAINTENANCE", "MANAGER"];

function ProtectedRoute({ allowedRoles = [], children }) {
  const { isAuthenticated, authReady, hasRole } = useAuth();

  if (!authReady) {
    return (
      <div className="auth-loading" role="status">
        Checking your account…
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles.length > 0 && !hasRole(allowedRoles)) {
    return <Navigate to="/" replace />;
  }

  return children;
}

function StaffPortalIndex() {
  return <Navigate to="/staff/overview" replace />;
}

function AdminPortalIndex() {
  const { hasRole } = useAuth();
  return <Navigate to={hasRole(["ADMIN"]) ? "/admin/accounts" : "/admin/overview"} replace />;
}

function StaffHistoryRedirect() {
  const { hasRole } = useAuth();
  const destination = hasRole(["HOUSEKEEPING"]) ? "/staff/rooms?status=CLEANING" : hasRole(["MAINTENANCE"]) ? "/staff/maintenance" : hasRole(["SERVICE_STAFF"]) ? "/staff/requests" : "/staff/bookings";
  return <Navigate to={destination} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <NotificationsProvider>
          <Routes>
            {/* Public Customer Routes */}
            <Route path="/" element={<HomePage />} />
            <Route path="/booking" element={<BookingPage />} />
            <Route
              path="/services"
              element={
                <ProtectedRoute allowedRoles={STAFF_ROLES}>
                  <ServicesPage />
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/notifications" element={<ProtectedRoute><NotificationInboxPage /></ProtectedRoute>} />

            {/* Authenticated guest portal */}
            <Route
              path="/guest"
              element={
                <ProtectedRoute allowedRoles={["CUSTOMER"]}>
                  <GuestLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<GuestDashboardPage />} />
              <Route path="loyalty" element={<GuestLoyaltyPage />} />
              <Route path="bookings" element={<GuestBookingsPage portal />} />
              <Route path="services" element={<ServicesPage portal />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>

            {/* Staff / Receptionist Routes */}
            <Route
              path="/staff"
              element={
                <ProtectedRoute allowedRoles={STAFF_ROLES}>
                  <StaffLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<StaffPortalIndex />} />
              <Route
                path="profile"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER", "RECEPTIONIST", "HOUSEKEEPING", "SERVICE_STAFF", "MAINTENANCE"]}>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="overview"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER", "RECEPTIONIST", "HOUSEKEEPING", "MAINTENANCE", "SERVICE_STAFF"]}>
                    <PortalOverviewPage type="staff" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="shifts"
                element={
                  <ProtectedRoute allowedRoles={["RECEPTIONIST", "MANAGER"]}>
                    <StaffShiftsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="schedules"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER", "RECEPTIONIST", "HOUSEKEEPING", "SERVICE_STAFF", "MAINTENANCE"]}>
                    <StaffSchedulesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="rooms"
                element={
                  <ProtectedRoute allowedRoles={["RECEPTIONIST", "HOUSEKEEPING", "MANAGER"]}>
                    <StaffRoomsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="bookings"
                element={
                  <ProtectedRoute allowedRoles={["RECEPTIONIST", "MANAGER"]}>
                    <StaffBookingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="walkin"
                element={
                  <ProtectedRoute allowedRoles={["RECEPTIONIST", "MANAGER"]}>
                    <StaffWalkInPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="requests"
                element={
                  <ProtectedRoute allowedRoles={["SERVICE_STAFF", "RECEPTIONIST", "MANAGER"]}>
                    <StaffRequestsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="maintenance"
                element={
                  <ProtectedRoute allowedRoles={["MAINTENANCE", "HOUSEKEEPING", "RECEPTIONIST", "MANAGER"]}>
                    <StaffMaintenancePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="equipment"
                element={
                  <ProtectedRoute allowedRoles={["RECEPTIONIST", "MAINTENANCE"]}>
                    <AdminEquipmentPage />
                  </ProtectedRoute>
                }
              />
              <Route path="history" element={<StaffHistoryRedirect />} />
            </Route>

            {/* Admin / Manager Portal Routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["MANAGER", "ADMIN"]}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminPortalIndex />} />
              <Route
                path="overview"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <PortalOverviewPage type="admin" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="reports"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="profile"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="history"
                element={
                  <ProtectedRoute allowedRoles={["ADMIN"]}>
                    <AdminActivityLogPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="accounts"
                element={
                  <ProtectedRoute allowedRoles={["ADMIN"]}>
                    <AdminAccountsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="rooms"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminRoomsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="services"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminServicesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="schedules"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminSchedulesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="vouchers"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminVouchersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="equipment"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminEquipmentPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="loyalty"
                element={
                  <ProtectedRoute allowedRoles={["MANAGER"]}>
                    <AdminLoyaltyPage />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <AssistantWidget />
          </NotificationsProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
