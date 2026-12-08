'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Check, Flame } from 'lucide-react';

import { AfterMood } from '@/components/mood/session-mood';
import { ReflectionCard } from '@/components/reflections/reflection-card';
import { GradientButton } from '@/components/shared/gradient-button';
import { RatingStars } from '@/components/shared/rating-stars';
import { toDateKey } from '@/lib/date';
import { formatMinutesLabel } from '@/lib/format';
import { streakDetail, summariseDay, weekLine, weekProgress } from '@/lib/session-stats';
import { cn } from '@/lib/utils';
import { useApp } from '@/providers/app-provider';
import type { Meditation } from '@/types';

interface SessionCompleteProps {
  /** Seconds credited to today: time actually heard, not the session's length. */
  seconds: number;
  /** Most of it was skipped, so it was not counted as finished. */
  skipped?: boolean;
  againLabel: string;
  onAgain: () => void;
  /** Offered as the next thing to do, if there is one worth offering. */
  nextUp?: Meditation | null;
  /** The session just finished, when there is one — the timer has none. */
  rated?: Meditation | null;
  /** The sitting's before/after pair, to ask how the reader feels now. */
  mood?: { pairId: string; meditationId?: string } | null;
  className?: string;
}

/**
 * The moment after a sitting ends. Three jobs, in order: say what was just
 * added, offer the day's reflection while it is still fresh, and point
 * somewhere next. Shared by the guided player and the unguided timer.
 *
 * Deliberately calm — no confetti, no score, no streak warning. The reflection
 * only appears if today's has not been written, so it never reads as a chore.
 */
export function SessionComplete({
  seconds,
  skipped = false,
  againLabel,
  onAgain,
  nextUp,
  rated,
  mood,
  className,
}: SessionCompleteProps) {
  const minutes = Math.round(seconds / 60);
  const { sessions, reflections, ratings, rateMeditation, hydrated, goalMinutes, weeklyGoalDays } = useApp();

  // The local date is resolved on the client; these pages are prerendered.
  const [today, setToday] = React.useState<string | null>(null);
  React.useEffect(() => setToday(toDateKey(new Date())), []);

  const day = React.useMemo(
    () => (today ? summariseDay(sessions, today, goalMinutes) : null),
    [sessions, today, goalMinutes],
  );
  const streak = React.useMemo(
    () => (today ? streakDetail(sessions, new Date()).days : 0),
    [sessions, today],
  );
  const week = React.useMemo(
    () => (today ? weekProgress(sessions, new Date(), weeklyGoalDays) : null),
    [sessions, today, weeklyGoalDays],
  );

  const reflectionWritten = today ? reflections.some((entry) => entry.date === today) : true;
  const goalMet = (day?.minutes ?? 0) >= goalMinutes;
  const percent = day ? Math.min(100, Math.round((day.minutes / day.goalMinutes) * 100)) : 0;

  return (
    <div className={cn('animate-rise-in', className)}>
      <div className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-action-pill">
          <Check className="h-7 w-7 text-white" strokeWidth={2.4} />
        </span>

        <p className="mt-4 text-[clamp(1.625rem,8vw,2rem)] font-semibold leading-none tracking-[-0.02em] text-ink">
          {minutes >= 1 ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : skipped ? 'Skipped ahead' : 'Under a minute'}
        </p>
        <p className="mt-2 text-caption leading-none text-ink-muted">
          {!skipped ? 'added to today' : minutes >= 1 ? 'added to today · skipped parts don’t count' : 'Only the time you listen counts'}
        </p>
      </div>

      {/* Where the day now stands. */}
      {hydrated && day ? (
        <div className="mt-6 rounded-tile bg-surface p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-caption leading-none text-ink-muted">Today</p>
            <p className="text-caption leading-none text-ink-soft">
              {day.minutes} / {day.goalMinutes} min
            </p>
          </div>

          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-overlay/10">
            <div
              className="h-full rounded-full bg-action-pill transition-[width] duration-700 ease-out"
              style={{ width: `${percent}%` }}
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-label leading-none text-ink-faint">
              {goalMet ? "That's the day's goal met." : `${day.goalMinutes - day.minutes} min to go.`}
            </p>
            {streak >= 2 ? (
              <p className="flex items-center gap-1.5 text-label leading-none text-ink-soft">
                <Flame className="h-3.5 w-3.5 text-aurora-pink" strokeWidth={1.9} />
                {streak} days
              </p>
            ) : null}
          </div>

          {week ? (
            <p className="mt-3 border-t border-overlay/[0.08] pt-3 text-label leading-snug text-ink-muted">
              {weekLine(week).replace(/^./, (first) => first.toUpperCase())}
              {week.met ? '. Weekly goal met.' : '.'}
            </p>
          ) : null}
        </div>
      ) : null}

      {hydrated && mood ? <AfterMood pairId={mood.pairId} meditationId={mood.meditationId} className="mt-6" /> : null}

      {/*
        * The only place a rating is asked for, and only for a guided session —
        * the unguided timer has nothing to rate. Ratings are the reader's own
        * and go nowhere; the library shelf is built from exactly these.
        */}
      {hydrated && rated ? (
        <div className="mt-6 rounded-tile bg-surface p-4">
          <div className="flex flex-col items-start gap-2">
            <div className="min-w-0">
              <p className="text-caption font-medium leading-tight text-ink">How was that?</p>
              <p className="mt-0.5 text-label leading-tight text-ink-faint">
                {ratings[rated.id] ? 'Tap the same star to clear it.' : 'Only you ever see this.'}
              </p>
            </div>
            <RatingStars
              value={ratings[rated.id]}
              onChange={(score) => rateMeditation(rated.id, score)}
              label={`Rate ${rated.title}`}
              className="-ml-2.5"
            />
          </div>
        </div>
      ) : null}

      {/* The reflection, only while it is still unwritten. */}
      {hydrated && !reflectionWritten ? (
        <div className="mt-6">
          <p className="mb-3 text-caption leading-none text-ink-muted">While it is still fresh</p>
          <ReflectionCard />
        </div>
      ) : null}

      {nextUp ? (
        <div className="mt-6">
          <p className="mb-3 text-caption leading-none text-ink-muted">If you want to keep going</p>
          <Link
            href={`/player/${nextUp.id}`}
            // In place of the finished session, so Back leads to where it was started from.
            replace
            className="flex items-center gap-3.5 rounded-tile bg-surface p-3 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl">
              <Image
                src={nextUp.image}
                alt=""
                fill
                sizes="48px"
                placeholder="blur"
                className="object-cover"
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body-sm font-semibold leading-tight text-ink">
                {nextUp.title}
              </span>
              <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">
                {formatMinutesLabel(nextUp.durationSeconds)} · {nextUp.narrator}
              </span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} />
          </Link>
        </div>
      ) : null}

      <GradientButton onClick={onAgain} className="mt-7 h-[clamp(52px,7.2vh,58px)] w-full">
        {againLabel}
      </GradientButton>

      {/* In place of the finished session: Back from progress would otherwise
          reopen the player at its start, not this screen. */}
      <Link
        href="/activities"
        replace
        className="mt-3 block w-full rounded-full py-2 text-center text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
      >
        See your progress
      </Link>
    </div>
  );
}
