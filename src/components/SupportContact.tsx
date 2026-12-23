import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, LifeBuoy, Mail } from "lucide-react";
import { supportMailto, useSupportEmail } from "../lib/supportEmail";

/**
 * Contact support button backed by the admin-set support email.
 * When an email is set, the button opens the user's email app
 * addressed to it with a prefilled subject and body, and the email
 * is displayed below with a copy button for manual copying. When no
 * email is set, the button falls back to the in-app support page.
 */
export default function SupportContact({
  subject,
  body,
  buttonClassName,
}: {
  subject: string;
  body: string;
  buttonClassName: string;
}) {
  const supportEmail = useSupportEmail();
  const [copied, setCopied] = useState(false);

  async function copyEmail() {
    if (!supportEmail) return;
    try {
      await navigator.clipboard.writeText(supportEmail);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!supportEmail) {
    return (
      <Link to="/app/support" className={buttonClassName}>
        <LifeBuoy className="h-5 w-5" aria-hidden="true" /> Contact support
      </Link>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <a
        href={supportMailto(supportEmail, subject, body)}
        className={buttonClassName}
      >
        <Mail className="h-5 w-5" aria-hidden="true" /> Contact support
      </a>
      <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <span>
          Or email us at{" "}
          <span className="break-all font-bold text-slate-900 dark:text-slate-100">
            {supportEmail}
          </span>
        </span>
        <button
          type="button"
          onClick={() => void copyEmail()}
          aria-label={`Copy support email ${supportEmail}`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </p>
    </div>
  );
}
