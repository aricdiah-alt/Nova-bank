import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  SLIDE_APP_DATA_URI,
  SLIDE_CARD_DATA_URI,
  SLIDE_LOAN_DATA_URI,
  SLIDE_TRANSACTION_DATA_URI,
  SLIDE_TRADING_DATA_URI,
} from "../assets/slides";

const SLIDES = [
  {
    src: SLIDE_CARD_DATA_URI,
    title: "Nova Bank Card",
    alt: "Nova Bank navy and gold bank card with a chip and contactless symbol",
  },
  {
    src: SLIDE_TRANSACTION_DATA_URI,
    title: "Transaction Successful",
    alt: "Phone showing a successful Nova Bank transaction with a green check mark",
  },
  {
    src: SLIDE_TRADING_DATA_URI,
    title: "Stock Trading",
    alt: "Stock trading charts rising on a Nova Bank dashboard screen",
  },
  {
    src: SLIDE_LOAN_DATA_URI,
    title: "Loan Application",
    alt: "Nova Bank loan application form with an approval check mark",
  },
  {
    src: SLIDE_APP_DATA_URI,
    title: "Banking App",
    alt: "Nova Bank mobile banking app interface in a phone mock-up",
  },
];

/* Each slide holds for about 1.5 seconds, plus the 700ms slide
   transition, so the auto-advance interval is 2200ms. */
const AUTO_ADVANCE_MS = 2200;
const TRANSITION_MS = 700;

export default function HeroSlides() {
  /* index runs 0..SLIDES.length; the extra position is a clone of the
     first slide so the loop wraps seamlessly right to left. */
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const activeDot = index % SLIDES.length;

  const goTo = useCallback((target: number) => {
    setAnimate(true);
    setIndex(target);
  }, []);

  const next = useCallback(() => {
    setAnimate(true);
    setIndex((current) => (current >= SLIDES.length ? 1 : current + 1));
  }, []);

  const previous = useCallback(() => {
    setAnimate(true);
    setIndex((current) =>
      current <= 0 ? SLIDES.length - 1 : current - 1,
    );
  }, []);

  /* When the cloned first slide finishes sliding in, jump back to the
     real first slide with no transition so there is no visible rewind. */
  useEffect(() => {
    if (index !== SLIDES.length) return;
    const timer = window.setTimeout(() => {
      setAnimate(false);
      setIndex(0);
    }, TRANSITION_MS + 50);
    return () => window.clearTimeout(timer);
  }, [index]);

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(next, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [paused, next]);

  const trackSlides = [...SLIDES, SLIDES[0]];

  return (
    <section className="bg-white dark:bg-slate-950">
      <div className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-5 sm:pt-14 lg:px-8">
        <div
          className="group relative overflow-hidden rounded-[2rem] border border-slate-200 shadow-xl shadow-slate-900/10 dark:border-slate-800"
          role="region"
          aria-roledescription="carousel"
          aria-label="Nova Bank highlights"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          onTouchStart={(event) => {
            setPaused(true);
            touchStartX.current = event.touches[0].clientX;
          }}
          onTouchEnd={(event) => {
            const startX = touchStartX.current;
            touchStartX.current = null;
            window.setTimeout(() => setPaused(false), 2500);
            if (startX === null) return;
            const delta = event.changedTouches[0].clientX - startX;
            if (delta < -40) next();
            if (delta > 40) previous();
          }}
        >
          <div
            className="flex"
            style={{
              transform: `translateX(-${index * 100}%)`,
              transition: animate
                ? `transform ${TRANSITION_MS}ms ease`
                : "none",
            }}
          >
            {trackSlides.map((slide, slideIndex) => (
              <div
                key={`${slide.title}-${slideIndex}`}
                className="relative w-full shrink-0"
                aria-hidden={slideIndex === SLIDES.length || undefined}
              >
                <img
                  src={slide.src}
                  alt={slideIndex === SLIDES.length ? "" : slide.alt}
                  loading={slideIndex === 0 ? "eager" : "lazy"}
                  draggable={false}
                  className="aspect-[4/3] w-full object-cover select-none sm:aspect-[16/10]"
                />
                <span className="absolute bottom-4 left-4 rounded-full border border-white/60 bg-white/85 px-3.5 py-1.5 text-sm font-bold text-slate-900 shadow-lg backdrop-blur-md sm:bottom-5 sm:left-5">
                  {slide.title}
                </span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={previous}
            aria-label="Previous slide"
            className="absolute top-1/2 left-3 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-white/85 text-slate-900 shadow-lg backdrop-blur-md transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next slide"
            className="absolute top-1/2 right-3 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-white/85 text-slate-900 shadow-lg backdrop-blur-md transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div className="absolute right-4 bottom-4 flex items-center gap-1 sm:right-5 sm:bottom-5">
            {SLIDES.map((slide, dotIndex) => (
              <button
                key={slide.title}
                type="button"
                onClick={() => goTo(dotIndex)}
                aria-label={`Show slide ${dotIndex + 1}: ${slide.title}`}
                aria-current={activeDot === dotIndex || undefined}
                className="flex h-11 items-center justify-center px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                <span
                  className={
                    activeDot === dotIndex
                      ? "h-2.5 w-7 rounded-full bg-orange-500 shadow transition-all duration-300"
                      : "h-2.5 w-2.5 rounded-full bg-white/80 shadow transition-all duration-300 hover:bg-white"
                  }
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
