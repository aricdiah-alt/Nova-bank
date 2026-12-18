import { DatabaseZap } from "lucide-react";

export default function NotConfigured() {
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm">
      <DatabaseZap className="mx-auto h-10 w-10 text-amber-600" />
      <h2 className="mt-3 text-lg font-bold text-slate-900">
        Supabase not configured yet
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Create a new Supabase project, run <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs">db/schema.sql</code> in
        its SQL editor, then copy <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs">.env.example</code> to{" "}
        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs">.env</code> and add your project URL and
        publishable key. See the README for the full steps.
      </p>
    </div>
  );
}
