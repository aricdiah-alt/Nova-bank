import { Construction } from "lucide-react";

export default function Placeholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div>
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
        {title}
      </h1>
      <div className="mt-6 rounded-3xl border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 p-10 text-center shadow-sm">
        <span className="nova-gradient mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white">
          <Construction className="h-7 w-7" />
        </span>
        <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
          Coming in the next phase
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {description}
        </p>
      </div>
    </div>
  );
}
