import { Link } from "react-router-dom";

export const NOVA_BANK_LOGO_URL =
  "https://res.cloudinary.com/icermkml/image/upload/f_auto,q_auto/1007111888";

export default function Logo() {
  return (
    <Link
      to="/"
      aria-label="Nova Bank home"
      className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
    >
      {/* The supplied logo is navy/gold on white, so it sits in a white
          rounded container — clean on the white header/footer and with no
          hard box edges if it ever sits on the gradient. */}
      <span className="inline-flex shrink-0 items-center overflow-hidden rounded-xl bg-white px-1.5 py-0.5 shadow-sm ring-1 ring-slate-200/70">
        <img
          src={NOVA_BANK_LOGO_URL}
          alt="Nova Bank"
          width={1774}
          height={887}
          className="h-9 w-auto max-w-[7.5rem] object-contain min-[430px]:h-10 sm:h-12 sm:max-w-none"
          loading="eager"
          decoding="async"
        />
      </span>
      <span className="hidden shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-800 uppercase min-[400px]:inline-block">
        Demo
      </span>
    </Link>
  );
}
