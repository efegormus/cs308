import { Navigate, useLocation } from "react-router";
import { useAuth } from "../auth/AuthProvider.jsx";
import { loginHref } from "../lib/auth-utils.js";
import NoAccess from "./NoAccess.jsx";
import { ErrorState, LoadingState } from "./RequestStates.js";

// heading: "h2" on a page that shows its own title above this, so the "No access" heading sits under it (SCRUM-243).
export default function PurchaseAccess({ role, heading = "h1", children }) {
  const { account, authReady, cartMergeError, restoreGuestCart, cartMergeBusy } = useAuth();
  const location = useLocation();
  if (!authReady) return <LoadingState label="Checking your session…" />;
  if (!account) return <Navigate replace to={loginHref(location)} />;
  const roles = [].concat(role);
  if (!roles.includes(account.role)) return <NoAccess roles={roles} role={account.role} as={heading} />;
  if (account.role === "Customer" && cartMergeError)
    return <ErrorState error={cartMergeError} onRetry={restoreGuestCart} retrying={cartMergeBusy} />;
  return children(account);
}
