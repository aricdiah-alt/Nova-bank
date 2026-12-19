/**
 * Safe post-auth redirect handling.
 *
 * A destination such as a payment link (/pay/:slug) can be carried through
 * log in / sign up via a `next` query parameter or router state, and is
 * persisted in localStorage so it also survives email confirmation.
 * Only internal relative paths are ever accepted.
 */

const NEXT_STORAGE_KEY = "nova-bank-next";

/**
 * Returns the path if it is a safe internal relative path, otherwise null.
 * Rejects external URLs, protocol-relative URLs (//host), backslash tricks,
 * schemes such as javascript:, and control characters.
 */
export function safeInternalPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const path = raw.trim();
  if (!path.startsWith("/")) return null;
  if (path.startsWith("//") || path.startsWith("/\\")) return null;
  if (path.includes("\\")) return null;
  if (path.includes("://")) return null;
  // No whitespace or control characters anywhere in the path.
  if (/[\s\u0000-\u001f\u007f]/.test(path)) return null;
  // Never bounce back into the auth pages themselves.
  const pathname = path.split(/[?#]/)[0];
  if (pathname === "/login" || pathname === "/signup") return null;
  return path;
}

export function storePendingNext(path: string): void {
  const safe = safeInternalPath(path);
  if (!safe) return;
  try {
    localStorage.setItem(NEXT_STORAGE_KEY, safe);
  } catch {
    // Storage may be unavailable; the query parameter still carries it.
  }
}

export function readPendingNext(): string | null {
  try {
    return safeInternalPath(localStorage.getItem(NEXT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearPendingNext(): void {
  try {
    localStorage.removeItem(NEXT_STORAGE_KEY);
  } catch {
    // Ignore; a stale value is validated again before any use.
  }
}
