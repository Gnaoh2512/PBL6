import { useAuth } from "../../contexts/AuthContext";
import FieldStaffOverview from "./FieldStaffOverview";
import ManagerOverview from "./ManagerOverview";
import ReceptionOverview from "./ReceptionOverview";
import "./PortalOverview.css";

/**
 * One entry point, three audiences:
 *  - admin portal                          -> ManagerOverview (tabbed analytics)
 *  - staff portal, reception/manager/admin -> ReceptionOverview (today's front-desk work)
 *  - staff portal, field roles             -> FieldStaffOverview (only "what do I do now")
 */
export default function PortalOverviewPage({ type }) {
  const { hasRole } = useAuth();
  if (type === "admin") return <ManagerOverview />;
  if (hasRole(["RECEPTIONIST", "MANAGER", "ADMIN"])) return <ReceptionOverview />;
  return <FieldStaffOverview />;
}
