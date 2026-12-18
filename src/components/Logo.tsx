import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";

export default function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link
      to="/"
      className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 sm:gap-2.5"
    >
      <span className="nova-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg shadow-violet-600/25 sm:h-10 sm:w-10">
        <Sparkles className="h-5 w-5" strokeWidth={2.4} />
      </span>
      <span
        className={`text-lg font-extrabold tracking-tight whitespace-nowrap sm:text-xl ${dark ? "text-white" : "text-slate-900"}`}
      >
        Nova<span className="nova-gradient-text">Bank</span>
      </span>
      <span className="hidden shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-800 uppercase min-[400px]:inline-block">
        Demo
      </span>
    </Link>
  );
}
