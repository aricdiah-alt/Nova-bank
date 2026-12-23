import { Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import Preloader from "./components/Preloader";
import ProtectedRoute from "./components/ProtectedRoute";
import Accounts from "./pages/Accounts";
import AdminWalletSetup from "./pages/AdminWalletSetup";
import WalletAdd from "./pages/WalletAdd";
import DepositPending from "./pages/DepositPending";
import WalletSend from "./pages/WalletSend";
import ActionSettings from "./pages/ActionSettings";
import AddFund from "./pages/AddFund";
import Admin from "./pages/Admin";
import AdminUserDetail from "./pages/AdminUserDetail";
import BulkPayment from "./pages/BulkPayment";
import BusinessAccount from "./pages/BusinessAccount";
import AuthPage from "./pages/AuthPage";
import ChangePassword from "./pages/ChangePassword";
import Dashboard from "./pages/Dashboard";
import Cards from "./pages/Cards";
import Dps from "./pages/Dps";
import Fdr from "./pages/Fdr";
import {
  GrowPayChoose,
  GrowPayMethod,
  GrowPaySuccess,
} from "./pages/GrowPay";
import FxTools from "./pages/FxTools";
import History from "./pages/History";
import IdVerification from "./pages/IdVerification";
import Loans from "./pages/Loans";
import Notifications from "./pages/Notifications";
import Landing from "./pages/Landing";
import PayBill from "./pages/PayBill";
import PaymentLinks from "./pages/PaymentLinks";
import PaymentMade from "./pages/PaymentMade";
import Placeholder from "./pages/Placeholder";
import Portfolio from "./pages/Portfolio";
import ProfileSettings from "./pages/ProfileSettings";
import PublicPay from "./pages/PublicPay";
import Referral from "./pages/Referral";
import Reward from "./pages/Reward";
import ScanToPay from "./pages/ScanToPay";
import SecuritySettings from "./pages/SecuritySettings";
import SettingsIndex from "./pages/SettingsIndex";
import Statement from "./pages/Statement";
import Support from "./pages/Support";
import Transfer from "./pages/Transfer";
import TransferFailed from "./pages/TransferFailed";
import Withdraw from "./pages/Withdraw";
import InfoPage from "./pages/InfoPage";

export default function App() {
  return (
    <>
      <Preloader />
      <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />
      <Route path="/pay/:slug" element={<PublicPay />} />
      <Route path="/blog" element={<InfoPage kind="blog" />} />
      <Route path="/privacy" element={<InfoPage kind="privacy" />} />
      <Route path="/terms" element={<InfoPage kind="terms" />} />
      <Route path="/about" element={<InfoPage kind="about" />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="wallet" element={<Accounts />} />
          <Route path="wallet/deposit-pending" element={<DepositPending />} />
          <Route path="wallet/:code/add" element={<WalletAdd />} />
          <Route path="wallet/:code/send" element={<WalletSend />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="transactions" element={<History />} />
          <Route path="history" element={<History />} />
          <Route path="statement" element={<Statement />} />
          <Route path="portfolio" element={<Portfolio />} />
          <Route path="transfer" element={<Transfer />} />
          <Route path="transfer-failed" element={<TransferFailed />} />
          <Route path="add-fund" element={<AddFund />} />
          <Route path="withdraw" element={<Withdraw />} />
          <Route path="bulk-payment" element={<BulkPayment />} />
          <Route path="fx-tools" element={<FxTools />} />
          <Route path="cards" element={<Cards />} />
          <Route path="pay-bill" element={<PayBill />} />
          <Route path="scan-to-pay" element={<ScanToPay />} />
          <Route path="payment-links" element={<PaymentLinks />} />
          <Route path="payment-made" element={<PaymentMade />} />
          <Route path="dps" element={<Dps />} />
          <Route path="fdr" element={<Fdr />} />
          <Route path="loans" element={<Loans />} />
          <Route path="grow/pay" element={<GrowPayChoose />} />
          <Route path="grow/pay/success" element={<GrowPaySuccess />} />
          <Route path="grow/pay/:method" element={<GrowPayMethod />} />
          <Route path="referral" element={<Referral />} />
          <Route path="reward" element={<Reward />} />
          <Route path="business-account" element={<BusinessAccount />} />
          <Route path="support" element={<Support />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<SettingsIndex />} />
          <Route path="settings/profile" element={<ProfileSettings />} />
          <Route path="settings/password" element={<ChangePassword />} />
          <Route path="settings/security" element={<SecuritySettings />} />
          <Route path="settings/id-verification" element={<IdVerification />} />
          <Route path="settings/actions" element={<ActionSettings />} />
          <Route path="settings/notifications" element={<Notifications />} />
        </Route>
        <Route path="/admin" element={<Admin />} />
        <Route path="/admin/users/:userId" element={<AdminUserDetail />} />
        <Route path="/admin/wallets/new" element={<AdminWalletSetup />} />
        <Route
          path="/admin/wallets/:code/edit"
          element={<AdminWalletSetup />}
        />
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
