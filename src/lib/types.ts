export type AccountType = "checking" | "savings";
export type AccountStatus = "active" | "frozen" | "closed";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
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
