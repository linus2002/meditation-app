'use client';

import * as React from 'react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { Pause, Play } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface HeroSlide {
  key: string;
  href: string;
  image: StaticImageData;
  /** CSS object-position, for artwork whose subject is off-centre. */
  focus?: string;
  /** The small line above the title, e.g. "Sleep story". */
  eyebrow: string;
  title: string;
  /**
   * Whether to set the title over the artwork. Off for artwork that already
   * has the title printed on it, so it isn't shown twice.
   */
  showTitle: boolean;
}

const AUTOPLAY_MS = 5000;

/**
 * The full-width slider at the top of search: big artwork, a small line and a
 * large title over its foot, and dots underneath. It swipes like any rail and
 * moves on by itself every few seconds, but never while it is out of view or
 * the app is in the background, never once someone has touched or focused it,
 * and never at all when the device asks for reduced motion. The button beside
 * the dots pauses and resumes it.
 */
export function SearchHero({ slides }: { slides: HeroSlide[] }) {
  const sectionRef = React.useRef<HTMLElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(0);
  const activeRef = React.useRef(0);
  const [paused, setPaused] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);
  const [onScreen, setOnScreen] = React.useState(true);
  const [appVisible, setAppVisible] = React.useState(true);

  React.useEffect(() => {
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), {
      threshold: 0.4,
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const onVisibility = () => setAppVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // The dot follows whichever slide is mostly in view; state only changes when the slide does.
  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const index = Math.round(track.scrollLeft / track.clientWidth);
    if (index !== activeRef.current) {
      activeRef.current = index;
      setActive(index);
    }
  };

  const goTo = React.useCallback((index: number) => {
    const track = trackRef.current;
    track?.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' });
  }, []);

  const playing = !paused && !reducedMotion && onScreen && appVisible && slides.length > 1;

  React.useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      goTo((activeRef.current + 1) % slides.length);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [playing, slides.length, goTo]);

  if (!slides.length) return null;

  const stop = () => setPaused(true);

  return (
    <section ref={sectionRef} aria-roledescription="carousel" aria-label="Featured">
      <div
        ref={trackRef}
        onScroll={onScroll}
        onPointerDown={stop}
        onTouchStart={stop}
        onFocus={stop}
        className="rail flex snap-x snap-mandatory overflow-x-auto"
      >
        {slides.map((slide, index) => (
          <Link
            key={slide.key}
            href={slide.href}
            aria-roledescription="slide"
            aria-label={`${slide.eyebrow}: ${slide.title}`}
            className="relative block aspect-square max-h-[460px] w-full shrink-0 snap-start overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus/70"
          >
            <Image
              src={slide.image}
              alt=""
              fill
              sizes="100vw"
              placeholder="blur"
              priority={index === 0}
              className="object-cover"
              style={slide.focus ? { objectPosition: slide.focus } : undefined}
            />
            {/* Keeps the phone's clock and battery icons, and the search bar, readable on bright art. */}
            <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent" />
            {slide.showTitle ? (
              <>
                {/* Darkens the foot of the artwork so the title reads on any picture. */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 px-5 pb-6">
                  <p className="text-body-sm font-medium text-white/85">{slide.eyebrow}</p>
                  <p className="mt-1.5 line-clamp-2 text-[1.875rem] font-medium leading-[1.12] text-white">
                    {slide.title}
                  </p>
                </div>
              </>
            ) : (
              // The artwork carries the title; only the kind is labelled.
              <span className="absolute bottom-4 left-4 rounded-full bg-black/70 px-3 py-1.5 text-label font-medium leading-none text-white backdrop-blur-sm">
                {slide.eyebrow}
              </span>
            )}
          </Link>
        ))}
      </div>

      {slides.length > 1 ? (
        <div className="relative mt-2 flex items-center justify-center">
          <div className="flex">
            {slides.map((slide, index) => (
              <button
                key={slide.key}
                type="button"
                onClick={() => {
                  stop();
                  goTo(index);
                }}
                aria-label={`Show slide ${index + 1} of ${slides.length}`}
                aria-current={index === active}
                // A 28px target around a 10px dot.
                className="flex h-7 w-7 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
              >
                <span
                  className={cn(
                    'h-2.5 w-2.5 rounded-full transition-colors',
                    index === active ? 'bg-ink' : 'bg-ink/30',
                  )}
                />
              </button>
            ))}
          </div>

          {reducedMotion ? null : (
            <button
              type="button"
              onClick={() => setPaused((value) => !value)}
              aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
              className="absolute right-4 flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              {paused ? (
                <Play className="h-4 w-4" strokeWidth={2} />
              ) : (
                <Pause className="h-4 w-4" strokeWidth={2} />
              )}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
