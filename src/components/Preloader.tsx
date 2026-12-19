import { useEffect, useState } from "react";
import { NOVA_BANK_LOGO_URL } from "./Logo";

/**
 * Brief full-screen preloader shown once on initial site load.
 * Fades out shortly after the app mounts (or on window load, if sooner),
 * with a hard failsafe so it can never block interaction.
 */
export default function Preloader() {
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const minDisplay = 5000;
    const started = performance.now();
    let fadeTimer: number | undefined;
    let removeTimer: number | undefined;

    const beginFade = () => {
      setFading(true);
      removeTimer = window.setTimeout(() => setGone(true), reduced ? 60 : 450);
    };

    const schedule = () => {
      const wait = Math.max(0, minDisplay - (performance.now() - started));
      fadeTimer = window.setTimeout(beginFade, wait);
    };

    if (document.readyState === "complete") {
      schedule();
    } else {
      window.addEventListener("load", schedule, { once: true });
    }
    // Failsafe: never stay up longer than ~6.5s whatever happens.
    const failsafe = window.setTimeout(beginFade, 6500);

    return () => {
      window.removeEventListener("load", schedule);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
      window.clearTimeout(failsafe);
    };
  }, []);

  if (gone) return null;

  return (
    <div
      role="status"
      aria-label="Loading Nova Bank"
      aria-hidden={fading}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-white dark:bg-slate-900 px-6 transition-opacity duration-500 motion-reduce:transition-none ${
        fading ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <span className="nova-preloader-logo inline-flex max-w-[80vw] items-center overflow-hidden rounded-3xl bg-white px-4 py-2 shadow-sm ring-1 ring-slate-200/70">
        <img
          src={NOVA_BANK_LOGO_URL}
          alt="Nova Bank"
          width={1774}
          height={887}
          className="h-auto w-60 max-w-full object-contain sm:w-72"
          loading="eager"
          decoding="async"
        />
      </span>
      <div
        className="h-1.5 w-44 max-w-[60vw] overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
        aria-hidden="true"
      >
        <div className="nova-preloader-bar h-full rounded-full" />
      </div>
      <p className="text-xs font-semibold tracking-widest text-slate-500 dark:text-slate-400 uppercase">
        Loading Nova Bank…
      </p>
    </div>
  );
}
