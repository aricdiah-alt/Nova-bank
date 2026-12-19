import { Database } from "lucide-react";

export default function NotConfigured() {
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-6 text-center shadow-sm">
      <Database className="mx-auto h-10 w-10 text-amber-600 dark:text-amber-300" />
      <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
        Supabase not configured yet
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Create a new Supabase project, run <code className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-xs">db/schema.sql</code> in
        its SQL editor, then copy <code className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-xs">.env.example</code> to{" "}
        <code className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-xs">.env</code> and add your project URL and
        publishable key. See the README for the full steps.
      </p>
    </div>
  );
}
