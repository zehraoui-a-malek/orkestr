/**
 * Route table.
 *
 * Each role owns a URL prefix and its own layout instance. The prefixes never
 * overlap, and ProtectedRoute redirects a role away from someone else's area —
 * but the real boundary is still the API's role checks.
 */
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import Login from "./pages/Login.jsx";
import Landing from "./pages/Landing.jsx";

import AdminDashboard from "./pages/admin/Dashboard.jsx";
import AdminOrders from "./pages/admin/Orders.jsx";
import AdminPlan from "./pages/admin/Plan.jsx";
import AdminDrivers from "./pages/admin/Drivers.jsx";
import AdminVehicles from "./pages/admin/Vehicles.jsx";
import AdminUsers from "./pages/admin/Users.jsx";
import AdminSettings from "./pages/admin/Settings.jsx";
import AdminProviders from "./pages/admin/Providers.jsx";
import AdminRewards from "./pages/admin/Rewards.jsx";

import DispatcherDashboard from "./pages/dispatcher/Dashboard.jsx";
import DispatcherOrders from "./pages/dispatcher/Orders.jsx";
import DispatcherPlan from "./pages/dispatcher/Plan.jsx";

import LiveOps from "./pages/LiveOps.jsx";
import Issues from "./pages/Issues.jsx";
import DriverHome from "./pages/driver/DriverHome.jsx";

/** "/" is the public landing page; unknown paths return there. */
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Landing />} />

      {/* ------------------------------------------------------------- admin */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute role="admin">
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="live" element={<LiveOps />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="plan" element={<AdminPlan />} />
        <Route path="issues" element={<Issues />} />
        <Route path="drivers" element={<AdminDrivers />} />
        <Route path="vehicles" element={<AdminVehicles />} />
        <Route path="rewards" element={<AdminRewards />} />
        <Route path="providers" element={<AdminProviders />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="settings" element={<AdminSettings />} />
      </Route>

      {/* -------------------------------------------------------- dispatcher */}
      <Route
        path="/dispatcher"
        element={
          <ProtectedRoute role="dispatcher">
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DispatcherDashboard />} />
        <Route path="live" element={<LiveOps />} />
        <Route path="orders" element={<DispatcherOrders />} />
        <Route path="plan" element={<DispatcherPlan />} />
        <Route path="issues" element={<Issues />} />
      </Route>

      {/* ------------------------------------------------------------ driver */}
      <Route
        path="/driver"
        element={
          <ProtectedRoute role="driver">
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DriverHome />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
