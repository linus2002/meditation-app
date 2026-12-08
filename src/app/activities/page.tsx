'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, ChartNoAxesColumn } from 'lucide-react';

import { DateStrip } from '@/components/activities/date-strip';
import { ProgressArc } from '@/components/activities/progress-arc';
import { StatBlock } from '@/components/activities/stat-block';
import { ScreenHeader } from '@/components/layout/screen-header';
import { EdgeCurves, StitchArc } from '@/components/shared/decor';
import { GradientButton } from '@/components/shared/gradient-button';
import { Skeleton } from '@/components/shared/skeleton';
import { ACTIVITY_DAY_COUNT, DAILY_GOAL_MINUTES } from '@/data/stats';
import { monthLabel, toDateKey } from '@/lib/date';
import { formatPercent } from '@/lib/format';
import { recentDays, summariseDay } from '@/lib/session-stats';
import { useApp } from '@/providers/app-provider';
import type { DaySummary } from '@/types';

/** Shown before the local date is known, so the layout never shifts. */
const EMPTY_DAY: DaySummary = {
  date: '',
  day: 0,
  seconds: 0,
  minutes: 0,
  goalMinutes: DAILY_GOAL_MINUTES,
  sessions: 0,
  completion: 0,
  firstSitAt: null,
  totalTime: '00:00',
};

/**
 * The reference shows this as a pushed detail screen — it carries a back
 * control and no bottom navigation, so it owns the full height of the frame.
 * The ring sits hard against the left edge with the three figures stacked
 * down the right-hand column.
 *
 * Every figure is derived from sessions actually recorded on the device.
 */
export default function ActivitiesPage() {
  const { sessions, hydrated, goalMinutes } = useApp();

  // The local date is resolved on the client: these pages are prerendered at
  // build time, so reading the clock during render would bake in the build day.
  const [today, setToday] = React.useState<Date | null>(null);
  const [selectedDate, setSelectedDate] = React.useState<string>('');

  React.useEffect(() => {
    const now = new Date();
    setToday(now);
    setSelectedDate((current) => current || toDateKey(now));
  }, []);

  const days = React.useMemo(
    () => (today ? recentDays(sessions, today, ACTIVITY_DAY_COUNT, goalMinutes) : []),
    [sessions, today, goalMinutes],
  );

  const ready = hydrated && today !== null && selectedDate !== '';

  const day = React.useMemo(
    () =>
      selectedDate && hydrated
        ? summariseDay(sessions, selectedDate, goalMinutes)
        : EMPTY_DAY,
    [sessions, selectedDate, hydrated, goalMinutes],
  );

  return (
    <div className="relative flex min-h-full flex-col">
      <EdgeCurves className="-right-3 top-[34%] h-[340px] w-[110px]" />
      <StitchArc className="-left-16 bottom-[8%] h-[clamp(108px,38vw,150px)] w-[clamp(108px,38vw,150px)]" />

      <ScreenHeader
        eyebrow={selectedDate ? monthLabel(selectedDate) : ''}
        title="Daily Activities"
      />

      {ready ? (
        <DateStrip days={days} selectedDate={selectedDate} onSelect={setSelectedDate} />
      ) : (
        <Skeleton className="mx-5 mt-2 h-[66px]" />
      )}

      <section
        aria-label="Day summary"
        aria-busy={!ready}
        className="relative mt-[clamp(24px,6.6vh,64px)] flex h-[clamp(248px,38vh,320px)] items-center px-5"
      >
        {!ready ? (
          <Skeleton className="-ml-[7vw] aspect-square w-[56vw] max-w-[240px] shrink-0 rounded-full" />
        ) : (
        <div className="relative -ml-[7vw] aspect-square w-[56vw] max-w-[240px] shrink-0">
          <ProgressArc value={day.completion} />
          <p className="absolute left-[13%] top-1/2 -translate-y-1/2 text-[clamp(1.375rem,7.9vw,1.9375rem)] font-semibold leading-none tracking-[-0.02em] text-ink">
            {formatPercent(day.completion)}
          </p>
        </div>
        )}

        <div className="flex h-full min-w-0 flex-1 flex-col justify-between pl-1">
          {!ready ? (
            <>
              <Skeleton className="h-[46px] w-[70%] rounded-xl" />
              <Skeleton className="h-[34px] w-[55%] rounded-xl" />
              <Skeleton className="h-[34px] w-[55%] rounded-xl" />
            </>
          ) : (
            <>
              <StatBlock
                label="Mindful Min"
                value={String(day.minutes)}
                suffix={`/${day.goalMinutes}`}
                size="hero"
              />
              <StatBlock label="First Sit" value={day.firstSitAt ?? '--:--'} />
              <StatBlock label="Total Time" value={day.totalTime} />
            </>
          )}
        </div>
      </section>

      {ready && day.sessions === 0 ? (
        <p className="relative mt-4 px-5 text-label leading-relaxed text-ink-faint">
          Nothing recorded for this day yet. Finish a session and it lands here.
        </p>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-3 pb-[clamp(16px,3.8vh,32px)] pl-5">
        {/* The month as a whole: mood, sleep and habits in plain words. */}
        <Link
          href="/insights"
          className="tap-target flex items-center gap-1.5 rounded-full py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <ChartNoAxesColumn className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          Monthly insights
        </Link>
        <GradientButton tone="analytics" asChild className="-mr-5 h-12 pl-7 pr-12 text-body-sm">
          <Link href="/sleep">
            Sleep Analytics
            <ArrowRight className="ml-3 h-4 w-4" strokeWidth={1.75} />
          </Link>
        </GradientButton>
      </div>
    </div>
  );
}
