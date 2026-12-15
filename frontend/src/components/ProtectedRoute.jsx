/**
 * Route guards.
 *
 * Two jobs, both client-side conveniences:
 *   1. no session  → /login
 *   2. wrong role  → the user's own dashboard (never a blank page)
 *
 * The real authorisation happens on the server: every API route re-checks the
 * JWT and the role claim. Hiding a menu item is never the security boundary.
 */
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { HOME_BY_ROLE } from "../lib/format.js";
import { PageLoader } from "./ui.jsx";

export default function ProtectedRoute({ role, children }) {
  const { isAuthenticated, role: currentRole, booting } = useAuth();
  const location = useLocation();

  // Wait for the stored token to be re-validated before redirecting,
  // otherwise a refresh would bounce the user to /login for a moment.
  if (booting) return <PageLoader label="Restoring session…" />;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (role && currentRole !== role) {
    return <Navigate to={HOME_BY_ROLE[currentRole] || "/login"} replace />;
  }

  return children;
}
