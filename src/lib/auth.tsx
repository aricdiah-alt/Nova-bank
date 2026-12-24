import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, requireSupabase, supabase } from "./supabase";
import { sendTransactionalEmail } from "./email";
import { DEFAULT_AVATAR_COLOUR, isAvatarColourId } from "./avatar";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  isAdmin: boolean;
  /** Admin-managed status: active, frozen or suspended (Phase 16). */
  accountStatus: "active" | "frozen" | "suspended";
  /** Admin transfer on/off switch (Phase 16). */
  transfersEnabled: boolean;
  /** Uploaded profile picture URL from the profile row, when set. */
  avatarUrl: string | null;
  /** Saved initials placeholder colour id. */
  avatarColour: string;
  /** Update shared avatar state after upload, removal or colour change. */
  setAvatarState: (url: string | null, colourId?: string) => void;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    nextPath?: string | null,
  ) => Promise<{ hasSession: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accountStatus, setAccountStatus] =
    useState<"active" | "frozen" | "suspended">("active");
  const [transfersEnabled, setTransfersEnabled] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarColour, setAvatarColour] = useState(DEFAULT_AVATAR_COLOUR);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setLoading(false);
      },
    );
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !user) {
      setIsAdmin(false);
      return;
    }
    // Admin status is decided in the database (has_role), never in the UI.
    supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data }) => setIsAdmin(Boolean(data)));
  }, [user]);

  // Profile picture + placeholder colour, shared by the header, drawer and
  // dashboard so an upload in Profile settings shows everywhere at once.
  useEffect(() => {
    if (!supabase || !user) {
      setAvatarUrl(null);
      setAvatarColour(DEFAULT_AVATAR_COLOUR);
      setAccountStatus("active");
      setTransfersEnabled(true);
      return;
    }
    let cancelled = false;
    const metadataUrl =
      typeof user.user_metadata?.avatar_url === "string"
        ? user.user_metadata.avatar_url
        : null;
    (async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("avatar_url, preferences, account_status, transfers_enabled")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      if (!error && data) {
        const row = data as {
          avatar_url: string | null;
          preferences: Record<string, unknown> | null;
          account_status: string | null;
          transfers_enabled: boolean | null;
        };
        setAccountStatus(
          row.account_status === "frozen" ||
            row.account_status === "suspended"
            ? row.account_status
            : "active",
        );
        setTransfersEnabled(row.transfers_enabled !== false);
        setAvatarUrl(row.avatar_url ?? metadataUrl);
        if (isAvatarColourId(row.preferences?.avatar_color)) {
          setAvatarColour(row.preferences.avatar_color);
        }
        return;
      }
      // Phase 11 SQL may not have run yet, so avatar_url may not exist.
      // Fall back to preferences only and keep the initials placeholder.
      const fallback = await supabase
        .from("profiles")
        .select("preferences")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      setAvatarUrl(metadataUrl);
      const prefs = (
        fallback.data as { preferences: Record<string, unknown> | null } | null
      )?.preferences;
      if (isAvatarColourId(prefs?.avatar_color)) {
        setAvatarColour(prefs.avatar_color);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  function setAvatarState(url: string | null, colourId?: string) {
    setAvatarUrl(url);
    if (colourId && isAvatarColourId(colourId)) setAvatarColour(colourId);
  }

  async function signUp(
    email: string,
    password: string,
    fullName: string,
    nextPath?: string | null,
  ): Promise<{ hasSession: boolean }> {
    // When email confirmation is enabled, ask Supabase to send the user
    // back to the log in page carrying their intended destination (for
    // example a payment link). The destination is also kept in
    // localStorage by the caller, so it survives either way.
    const emailRedirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}/login${
            nextPath ? `?next=${encodeURIComponent(nextPath)}` : ""
          }`
        : undefined;
    const { data, error } = await requireSupabase().auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName }, emailRedirectTo },
    });
    if (error) throw error;
    if (data.session) {
      void sendTransactionalEmail("welcome", { name: fullName });
    }
    return { hasSession: Boolean(data.session) };
  }

  async function signIn(email: string, password: string) {
    const { error } = await requireSupabase().auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        configured: isSupabaseConfigured,
        isAdmin,
        accountStatus,
        transfersEnabled,
        avatarUrl,
        avatarColour,
        setAvatarState,
        signUp,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
