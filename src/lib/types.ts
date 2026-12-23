export type AccountType = "checking" | "savings";
export type AccountStatus = "active" | "frozen" | "closed";

export type UserAccountStatus = "active" | "frozen" | "suspended";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  /** Admin-managed user status (Phase 16). Missing before that SQL runs. */
  account_status?: UserAccountStatus | null;
  /** Admin transfer on/off switch (Phase 16). Missing means on. */
  transfers_enabled?: boolean | null;
  avatar_url?: string | null;
  phone?: string | null;
  referral_code?: string | null;
  referred_by?: string | null;
  preferences?: Record<string, unknown> | null;
  transaction_pin_hash?: string | null;
  created_at: string;
}

export interface Account {
  id: string;
  user_id: string;
  account_number: string;
  account_type: AccountType;
  currency: string;
  balance: number;
  interest_rate: number;
  status: AccountStatus;
  created_at: string;
}

export type AppRole = "admin" | "customer";

export interface UserRole {
  id: string;
  user_id: string;
  role: AppRole;
  created_at: string;
}

export interface Beneficiary {
  id: string;
  user_id: string;
  nickname: string;
  account_number: string;
  created_at: string;
}

export type TransactionType =
  | "deposit"
  | "withdrawal"
  | "transfer_in"
  | "transfer_out"
  | "loan_disbursement"
  | "loan_repayment"
  | "interest"
  | "fee";

export type CardType = "virtual" | "physical";
export type CardStatus = "active" | "frozen" | "cancelled";

export interface BankCard {
  id: string;
  user_id: string;
  account_id: string;
  card_type: CardType;
  card_number: string;
  expiry_month: number;
  expiry_year: number;
  cvv: string;
  status: CardStatus;
  spending_limit: number;
  created_at: string;
}

export type LoanStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "active"
  | "paid_off"
  | "defaulted";

export interface Loan {
  id: string;
  user_id: string;
  account_id: string;
  principal: number;
  interest_rate: number;
  term_months: number;
  monthly_payment: number;
  outstanding_balance: number;
  purpose: string | null;
  status: LoanStatus;
  approved_at: string | null;
  next_due_date: string | null;
  created_at: string;
}

export interface Transaction {
  id: string;
  account_id: string;
  user_id: string;
  type: TransactionType;
  amount: number;
  balance_after: number;
  description: string | null;
  counterparty_account_number: string | null;
  reference?: string;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  is_read: boolean;
  created_at: string;
}

export interface PaymentLink {
  id: string;
  user_id: string;
  slug: string;
  account_id: string | null;
  account_number: string;
  payee_name: string;
  amount: number | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DpsPlan {
  id: string;
  user_id: string;
  account_id: string;
  monthly_amount: number;
  tenure_months: number;
  interest_rate: number;
  installments_paid: number;
  accumulated: number;
  status: "pending_payment" | "active" | "completed" | "cancelled";
  next_due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface FdrDeposit {
  id: string;
  user_id: string;
  account_id: string;
  principal: number;
  interest_rate: number;
  term_months: number;
  maturity_date: string;
  maturity_value: number;
  status: "pending_payment" | "active" | "closed";
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RewardEntry {
  id: string;
  user_id: string;
  points: number;
  reason: string;
  reference: string | null;
  created_at: string;
}

export interface BusinessAccount {
  id: string;
  user_id: string;
  business_name: string;
  business_type: string;
  registration_number: string | null;
  monthly_volume: string | null;
  status: "active" | "pending" | "suspended";
  account_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportTicket {
  id: string;
  user_id: string;
  subject: string;
  category: string;
  message: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  /** Phase 15 admin reply. Null or undefined until an admin replies. */
  admin_reply?: string | null;
  replied_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type LoanCalculationMethod = "flat" | "amortized";

/**
 * Admin-managed loan plan shown in the public loan calculator.
 * interest_rate is a percentage: 10 means 10%. It is read from the
 * database on every page load, never hardcoded in the frontend.
 */
export interface LoanPlan {
  id: string;
  name: string;
  description: string | null;
  interest_rate: number;
  calculation_method: LoanCalculationMethod;
  duration_months: number;
  min_amount: number;
  max_amount: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type SavingsPlanCategory = "dps" | "fdr";

/**
 * Admin-managed DPS or FDR product shown in the public Our Plans section.
 * This is the catalogue; a customer's own subscriptions live in dps_plans
 * and fdr_deposits. interest_rate is a percentage: 6 means 6%. For DPS,
 * amount is the per-installment amount; for FDR it is the deposit amount.
 */
export interface SavingsPlan {
  id: string;
  category: SavingsPlanCategory;
  name: string;
  description: string | null;
  amount: number;
  currency: string;
  interest_rate: number;
  duration_days: number;
  installments: number | null;
  installment_frequency: string | null;
  installment_slice: number | null;
  min_amount: number | null;
  max_amount: number | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface IdVerification {
  id: string;
  user_id: string;
  id_type: string;
  id_number: string;
  legal_name: string;
  date_of_birth: string;
  status: "pending" | "approved" | "rejected";
  /** Phase 15 admin review note. Null or undefined until reviewed. */
  admin_note?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Admin-managed FAQ shown in the public FAQ Questions section.
 * Only active FAQs are returned to visitors (enforced by RLS).
 */
export interface Faq {
  id: string;
  question: string;
  answer: string;
  category: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/**
 * Admin-managed wallet type shown as a card on the All wallet page.
 * The admin adds, edits, activates, deactivates and deletes these from
 * the Admin Dashboard; the frontend renders whatever active types the
 * database returns, never a hardcoded list. The USD wallet is the
 * existing checking and savings accounts, so USD is reserved and has
 * no row here.
 */
export type WalletKind = "fiat" | "crypto";

export type WalletAccountFormat =
  | "standard"
  | "numeric10"
  | "iban"
  | "crypto";

export interface WalletType {
  id: string;
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  gradient: string;
  icon: string | null;
  sort_order: number;
  is_active: boolean;
  max_add_amount: number | null;
  /**
   * Phase 14 fields. Null or undefined until
   * db/phase14-wallet-upgrade.sql has run, so the UI must infer safely.
   */
  kind?: WalletKind | null;
  /** Crypto network, for example TRC20, BEP20 or Bitcoin. */
  network?: string | null;
  /** Admin-set crypto deposit address shown to customers. */
  deposit_address?: string | null;
  account_format?: WalletAccountFormat | null;
  instructions?: string | null;
  created_at: string;
  updated_at: string;
}

/** A crypto deposit waiting for admin approval before it is credited. */
export interface DepositRequest {
  id: string;
  user_id: string;
  currency: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  reference: string;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

/**
 * One customer's wallet of an admin-managed type, keyed by type code.
 * Balances change only through the add_wallet_funds, send_wallet_funds
 * and admin_adjust_wallet database functions.
 */
export interface Wallet {
  id: string;
  user_id: string;
  currency: string;
  balance: number;
  wallet_ref: string;
  created_at: string;
  updated_at: string;
}

export type WalletTransactionType =
  | "add"
  | "send"
  | "receive"
  | "adjustment"
  | "convert_in"
  | "convert_out"
  | "external"
  | "deposit_request";

/** One wallet movement. Amount is signed. History is kept even if the
 * wallet type is later deleted, so currency is a plain code. */
export interface WalletTransaction {
  id: string;
  user_id: string;
  currency: string;
  type: WalletTransactionType;
  amount: number;
  counterparty: string | null;
  description: string | null;
  reference: string;
  balance_after: number;
  created_at: string;
}

/**
 * Newsletter subscriber collected from the website footer. The public
 * can only insert; only admins can read the list (enforced by RLS).
 */
export interface NewsletterSubscriber {
  id: string;
  email: string;
  is_active: boolean;
  created_at: string;
}

/** Phase 17: DPS/FDR external payment awaiting admin approval. */
export interface PaymentRequest {
  id: string;
  user_id: string;
  kind: "dps" | "fdr";
  plan_id: string;
  method: "bank" | "crypto";
  crypto_code: string | null;
  amount: number;
  reference: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Phase 17: admin-set bank details shown for plan payments. */
export interface PaymentBankDetails {
  bank_name: string;
  account_name: string;
  account_number: string;
  instructions: string;
}
