import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

export default function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5">
      <span className="nova-gradient flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-lg shadow-violet-600/25">
        <Sparkles className="h-5 w-5" strokeWidth={2.4} />
      </span>
      <span
        className={`text-xl font-extrabold tracking-tight ${dark ? "text-white" : "text-slate-900"}`}
      >
        Nova<span className="nova-gradient-text">Bank</span>
      </span>
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-800 uppercase">
        Demo
      </span>
    </Link>
  );
}
