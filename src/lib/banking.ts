import { requireSupabase } from "./supabase";
import type { Account, TransactionType, WalletCurrency } from "./types";

/**
 * Load the signed-in user's accounts. Explicitly filtered by user_id:
 * RLS alone is not enough because admin policies can read every row, and
 * the customer UI must only ever show the signed-in user's own accounts.
 */
export async function fetchAccounts(): Promise<Account[]> {
  const supabase = requireSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("accounts")
    .select("*")
    .eq("user_id", user.id)
    .order("account_type");
  if (error) throw error;
  return (data as Account[] | null) ?? [];
}

/**
 * Parse a user-typed amount. Returns null when the value is not a
 * positive amount with at most two decimal places.
 */
export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Parse a wallet amount. Fiat wallets allow two decimal places, the BTC
 * crypto wallet allows up to eight. Returns null when invalid.
 */
export function parseWalletAmount(
  raw: string,
  currency: WalletCurrency,
): number | null {
  const cleaned = raw.replace(/[$€£₿,\s]/g, "");
  const pattern =
    currency === "BTC" ? /^\d+(\.\d{1,8})?$/ : /^\d+(\.\d{1,2})?$/;
  if (!pattern.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  const factor = currency === "BTC" ? 100000000 : 100;
  return Math.round(value * factor) / factor;
}

/** Turn a Supabase/Postgres error into a friendly message. */
export function friendlyError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (lower.includes("insufficient funds")) {
    return "Insufficient funds for this amount. Check your balance and try a smaller amount.";
  }
  if (lower.includes("no nova bank account found")) {
    return "No Nova Bank account found with that account number. Check the number and try again.";
  }
  if (lower.includes("same account")) {
    return "You cannot transfer to the same account. Choose a different destination.";
  }
  if (lower.includes("must be between")) {
    return "Amounts must be between $0.01 and $100,000.";
  }
  if (lower.includes("greater than zero")) {
    return "Enter an amount greater than zero.";
  }
  if (lower.includes("account is frozen") || lower.includes("is frozen")) {
    return "This account is frozen, so money cannot move right now.";
  }
  if (lower.includes("account is closed") || lower.includes("is closed")) {
    return "This account is closed, so money cannot move.";
  }
  if (lower.includes("duplicate") || lower.includes("unique")) {
    return "That account number is already saved in your beneficiaries.";
  }
  if (lower.includes("no nova bank customer found")) {
    return "No Nova Bank customer found with that email address. Check the email and try again.";
  }
  if (lower.includes("your own wallet")) {
    return "You cannot send money to your own wallet. Enter another customer's email.";
  }
  if (lower.includes("no more than")) {
    return message;
  }
  if (
    lower.includes("ensure_wallets") ||
    lower.includes("add_wallet_funds") ||
    lower.includes("send_wallet_funds") ||
    lower.includes("wallets") ||
    lower.includes("wallet_transactions")
  ) {
    return "Euro, Pounds and Crypto wallets are being set up. Please try again soon.";
  }
  if (lower.includes("permission denied")) {
    return "Permission denied. Make sure db/schema.sql has been run in your Supabase project.";
  }
  return message;
}

export const TRANSACTION_LABELS: Record<TransactionType, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  transfer_in: "Transfer received",
  transfer_out: "Transfer sent",
  loan_disbursement: "Loan received",
  loan_repayment: "Loan repayment",
  interest: "Interest",
  fee: "Fee",
};

export function formatTxDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatTxDateTime(iso: string): string {
  const date = new Date(iso);
  return `${formatTxDate(iso)}, ${date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

export function accountLabel(account: Account): string {
  const name = account.account_type === "checking" ? "Checking" : "Savings";
  return `${name} account •• ${account.account_number.slice(-4)}`;
}
