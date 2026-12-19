import { Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import Preloader from "./components/Preloader";
import ProtectedRoute from "./components/ProtectedRoute";
import Accounts from "./pages/Accounts";
import AddFund from "./pages/AddFund";
import Admin from "./pages/Admin";
import BulkPayment from "./pages/BulkPayment";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";
import Cards from "./pages/Cards";
import FxTools from "./pages/FxTools";
import History from "./pages/History";
import Loans from "./pages/Loans";
import Notifications from "./pages/Notifications";
import Landing from "./pages/Landing";
import Placeholder from "./pages/Placeholder";
import Portfolio from "./pages/Portfolio";
import Statement from "./pages/Statement";
import Transfer from "./pages/Transfer";
import Withdraw from "./pages/Withdraw";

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
          <Route path="wallet" element={<Accounts />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="transactions" element={<History />} />
          <Route path="history" element={<History />} />
          <Route path="statement" element={<Statement />} />
          <Route path="portfolio" element={<Portfolio />} />
          <Route path="transfer" element={<Transfer />} />
          <Route path="add-fund" element={<AddFund />} />
          <Route path="withdraw" element={<Withdraw />} />
          <Route path="bulk-payment" element={<BulkPayment />} />
          <Route path="fx-tools" element={<FxTools />} />
          <Route path="cards" element={<Cards />} />
          <Route path="loans" element={<Loans />} />
          <Route path="notifications" element={<Notifications />} />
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
