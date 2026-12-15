'use client';

import * as React from 'react';

import { useToday } from '@/hooks/use-today';
import { Check, PencilLine, Trash2 } from 'lucide-react';

import { useUndo } from '@/components/layout/undo-toast';

import { GradientButton } from '@/components/shared/gradient-button';
import { Skeleton } from '@/components/shared/skeleton';
import { minutesAsleep, nightProblem } from '@/lib/sleep-stats';
import { handleRovingKey } from '@/lib/roving';
import { cn } from '@/lib/utils';
import { useApp } from '@/providers/app-provider';

/** 1-5, worded as how rested you felt rather than as a score out of five. */
const QUALITY_LABELS = ['Rough', 'Broken', 'Fair', 'Good', 'Deep'];

const DEFAULT_BEDTIME = '23:00';
const DEFAULT_WAKE = '07:00';


/**
 * Last night, written down.
 *
 * Everything on the sleep screen is derived from these entries, and nothing on
 * it is measured — a phone on a bedside table knows nothing about your sleep.
 * So the card asks only for the three things a person can actually answer, and
 * the screen reports exactly those back.
 */
export function SleepLogCard() {
  const { sleepLogs, saveSleepLog, removeSleepLog, hydrated } = useApp();
  const offerUndo = useUndo();

  // Resolved on the client, and kept current: left open overnight, "last night"
  // must move on rather than overwrite the night before.
  const today = useToday();

  const existing = today ? sleepLogs.find((entry) => entry.date === today) : undefined;

  const [editing, setEditing] = React.useState(false);
  const [bedtime, setBedtime] = React.useState(DEFAULT_BEDTIME);
  const [wakeTime, setWakeTime] = React.useState(DEFAULT_WAKE);
  const [quality, setQuality] = React.useState<number | null>(null);
  const [justSaved, setJustSaved] = React.useState(false);

  const isOpen = editing || (hydrated && Boolean(today) && !existing);

  // Seed the form from the stored night whenever editing starts.
  React.useEffect(() => {
    if (!editing) return;
    setBedtime(existing?.bedtime ?? DEFAULT_BEDTIME);
    setWakeTime(existing?.wakeTime ?? DEFAULT_WAKE);
    setQuality(existing?.quality ?? null);
  }, [editing, existing]);

  const minutes = minutesAsleep(bedtime, wakeTime);
  const duration =
    minutes === null ? null : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

  const problem = nightProblem(minutes);

  const handleSave = () => {
    if (!today || quality === null || minutes === null || problem) return;
    saveSleepLog({ date: today, bedtime, wakeTime, quality, updatedAt: Date.now() });
    setEditing(false);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2600);
  };

  const handleDelete = () => {
    if (!existing) return;
    const night = existing;
    removeSleepLog(night.date);
    setEditing(false);
    offerUndo({ message: 'Last night’s entry deleted', undo: () => saveSleepLog(night) });
  };

  if (!hydrated) {
    return <Skeleton className="h-[132px]" />;
  }

  if (!isOpen && existing) {
    const slept = minutesAsleep(existing.bedtime, existing.wakeTime) ?? 0;
    return (
      <div className="rounded-tile bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-label leading-none text-ink-muted">Last night</p>
            <p className="mt-2 text-[1.5rem] font-light leading-none tracking-[-0.02em] text-ink">
              {Math.floor(slept / 60)}h {String(slept % 60).padStart(2, '0')}m
            </p>
            <p className="mt-2 text-label leading-none text-ink-faint">
              {existing.bedtime} – {existing.wakeTime} · {QUALITY_LABELS[existing.quality - 1]}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="tap-target flex items-center gap-1.5 rounded-full bg-overlay/[0.06] px-3 py-1.5 text-label font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <PencilLine className="h-3.5 w-3.5" strokeWidth={1.8} />
            Edit
          </button>
        </div>


        {justSaved ? (
          <p className="mt-3 flex items-center gap-1.5 text-label leading-none text-ink-muted">
            <Check className="h-3.5 w-3.5 text-success" strokeWidth={2.2} />
            Saved to this device.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-tile bg-surface p-4">
      <p className="text-body-sm font-medium leading-tight text-ink">How did you sleep?</p>
      <p className="mt-1 text-label leading-snug text-ink-muted">
        Everything on this screen comes from what you enter here, and stays on this device.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="block text-label leading-none text-ink-muted">Bedtime</span>
          <input
            type="time"
            value={bedtime}
            onChange={(event) => setBedtime(event.target.value)}
            className="mt-1.5 h-11 w-full min-w-0 rounded-xl bg-overlay/[0.06] px-2.5 text-[clamp(0.8125rem,4.1vw,0.9375rem)] tabular-nums text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
        </label>
        <label className="block">
          <span className="block text-label leading-none text-ink-muted">Woke</span>
          <input
            type="time"
            value={wakeTime}
            onChange={(event) => setWakeTime(event.target.value)}
            className="mt-1.5 h-11 w-full min-w-0 rounded-xl bg-overlay/[0.06] px-2.5 text-[clamp(0.8125rem,4.1vw,0.9375rem)] tabular-nums text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
        </label>
      </div>

      {problem ? (
        <p role="status" className="mt-2.5 text-label leading-snug text-ink-muted">
          {problem}
        </p>
      ) : duration ? (
        <p className="mt-2.5 text-label leading-none text-ink-faint">
          That is {duration} in bed.
        </p>
      ) : null}

      <p id="sleep-quality-label" className="mt-4 text-label leading-none text-ink-muted">
        How rested did you feel?
      </p>
      <div
        role="radiogroup"
        aria-labelledby="sleep-quality-label"
        className="mt-2.5 flex items-center justify-between gap-1"
      >
        {QUALITY_LABELS.map((word, index) => {
          const score = index + 1;
          const selected = quality === score;
          return (
            <button
              key={word}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={word}
              tabIndex={selected || (quality === null && index === 0) ? 0 : -1}
              onClick={() => setQuality(score)}
              onKeyDown={(event) =>
                handleRovingKey(event, index, QUALITY_LABELS.length, (next) => setQuality(next + 1))
              }
              className="group flex flex-1 flex-col items-center gap-1.5 rounded-xl py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <span
                className={cn(
                  'h-3.5 w-3.5 rounded-full transition-all duration-150',
                  selected ? 'scale-110 bg-aurora-blue' : 'bg-overlay/15 group-hover:bg-overlay/30',
                )}
              />
              <span
                className={cn(
                  'text-label leading-none transition-colors',
                  selected ? 'text-ink' : 'text-ink-faint',
                )}
              >
                {word}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex items-center gap-2.5">
        <GradientButton
          onClick={handleSave}
          disabled={quality === null || problem !== null}
          className="h-11 flex-1 text-body-sm"
        >
          {existing ? 'Update night' : 'Save night'}
        </GradientButton>
        {existing ? (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="h-11 rounded-full px-4 text-body-sm font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            Cancel
          </button>
        ) : null}
      </div>
      {existing ? (
        <button
          type="button"
          onClick={handleDelete}
          className="mt-1 flex min-h-11 items-center gap-1.5 rounded-full px-1 text-label font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          Delete this night
        </button>
      ) : null}
    </div>
  );
}
