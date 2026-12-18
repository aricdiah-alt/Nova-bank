import { Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import Preloader from "./components/Preloader";
import ProtectedRoute from "./components/ProtectedRoute";
import Accounts from "./pages/Accounts";
import Admin from "./pages/Admin";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";
import History from "./pages/History";
import Landing from "./pages/Landing";
import Placeholder from "./pages/Placeholder";
import Transfer from "./pages/Transfer";

export default function App() {
  return (
    <>
      <Preloader />
      <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="transfer" element={<Transfer />} />
          <Route
            path="cards"
            element={
              <Placeholder
                title="Cards"
                description="Phase 3 will add virtual and physical-style cards with freeze/unfreeze, spending limits and secure detail reveal."
              />
            }
          />
          <Route
            path="loans"
            element={
              <Placeholder
                title="Loans"
                description="Phase 3 will add loan applications, approval status, repayment schedules and repayments from your checking account."
              />
            }
          />
          <Route path="history" element={<History />} />
          <Route
            path="settings"
            element={
              <Placeholder
                title="Settings"
                description="Profile, notifications and security settings will live here."
              />
            }
          />
        </Route>
        <Route path="/admin" element={<Admin />} />
      </Route>

      <Route
        path="*"
        element={
          <Placeholder
            title="Page not found"
            description="That page doesn't exist. Head back to the home page or your dashboard."
          />
        }
      />
      </Routes>
    </>
  );
}
