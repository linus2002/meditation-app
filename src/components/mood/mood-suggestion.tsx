'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { getMeditationsByCategory } from '@/data/meditations';
import { MOOD_CATEGORIES } from '@/data/moods';
import { formatMinutesLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Meditation } from '@/types';

/** A suggestion is meant to be easy to say yes to: a few minutes, not a long sit. */
const SHORT_SESSION_SECONDS = 12 * 60;

/**
 * A session to match a mood: the first fitting category with a short one in
 * it, shortest first; failing that, the shortest in the first category.
 */
export function sessionForMood(score: number): Meditation | null {
  const categories = MOOD_CATEGORIES[score] ?? [];
  const shortestIn = (category: string, limit = Infinity) =>
    getMeditationsByCategory(category)
      .filter((meditation) => !meditation.isSleep && meditation.durationSeconds <= limit)
      .sort((a, b) => a.durationSeconds - b.durationSeconds)[0];

  for (const category of categories) {
    const short = shortestIn(category, SHORT_SESSION_SECONDS);
    if (short) return short;
  }
  for (const category of categories) {
    const any = shortestIn(category);
    if (any) return any;
  }
  return null;
}

/** The session suggested for a mood, as one tappable row. */
export function MoodSuggestion({
  meditation,
  className,
  onOpen,
}: {
  meditation: Meditation;
  className?: string;
  /** Called as it opens, e.g. to close the sheet it sits in. */
  onOpen?: () => void;
}) {
  return (
    <Link
      href={`/player/${meditation.id}`}
      onClick={onOpen}
      className={cn(
        'flex items-center gap-3 rounded-xl bg-overlay/[0.04] p-2.5 transition-colors hover:bg-overlay/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
        className,
      )}
    >
      <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg">
        <Image src={meditation.image} alt="" fill sizes="40px" placeholder="blur" className="object-cover" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption font-semibold leading-tight text-ink">{meditation.title}</span>
        <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">
          {formatMinutesLabel(meditation.durationSeconds)} · suggested for now
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} />
    </Link>
  );
}
