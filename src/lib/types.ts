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

export interface Transaction {
  id: string;
  account_id: string;
  user_id: string;
  type: TransactionType;
  amount: number;
  balance_after: number;
  description: string | null;
  counterparty_account_number: string | null;
  created_at: string;
}
