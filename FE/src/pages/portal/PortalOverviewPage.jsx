import { useAuth } from "../../contexts/AuthContext";
import AdminOverview from "./AdminOverview";
import FieldStaffOverview from "./FieldStaffOverview";
import ManagerOverview from "./ManagerOverview";
import ReceptionOverview from "./ReceptionOverview";
import "./PortalOverview.css";

/**
 * One entry point, four audiences:
 *  - admin portal, ADMIN                   -> AdminOverview (accounts, roles, audit log: system management)
 *  - admin portal, MANAGER                 -> ManagerOverview (tabbed hotel-operations analytics)
 *  - staff portal, reception/manager       -> ReceptionOverview (today's front-desk work)
 *  - staff portal, field roles             -> FieldStaffOverview (only "what do I do now")
 */
export default function PortalOverviewPage({ type }) {
  const { hasRole } = useAuth();
  if (type === "admin") return hasRole(["ADMIN"]) ? <AdminOverview /> : <ManagerOverview />;
  if (hasRole(["RECEPTIONIST", "MANAGER"])) return <ReceptionOverview />;
  return <FieldStaffOverview />;
}
