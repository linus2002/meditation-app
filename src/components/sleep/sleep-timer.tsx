'use client';

import * as React from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

import { ChipGroup } from '@/components/shared/chip';
import { Progress } from '@/components/ui/progress';
import { formatClock } from '@/lib/format';

const PRESETS = [5, 10, 15, 30, 60];

/**
 * A wind-down countdown. Like the session player it measures wall-clock time
 * rather than counting ticks, so a backgrounded tab stays accurate.
 */
export function SleepTimer({ onComplete }: { onComplete?: () => void }) {
  const [minutes, setMinutes] = React.useState(15);
  const [remaining, setRemaining] = React.useState(15 * 60);
  const [running, setRunning] = React.useState(false);
  const deadlineRef = React.useRef(0);
  const completeRef = React.useRef(onComplete);

  React.useEffect(() => {
    completeRef.current = onComplete;
  }, [onComplete]);

  React.useEffect(() => {
    if (!running) return undefined;

    deadlineRef.current = Date.now() + remaining * 1000;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) {
        setRunning(false);
        completeRef.current?.();
      }
    }, 250);

    return () => window.clearInterval(id);
    // `remaining` is intentionally read once per start rather than tracked here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const choosePreset = (value: number) => {
    setRunning(false);
    setMinutes(value);
    setRemaining(value * 60);
  };

  const total = minutes * 60;
  const elapsed = total - remaining;

  return (
    <div className="rounded-tile bg-surface p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-label leading-none text-ink-muted">Wind down timer</p>
          <p className="mt-2 text-[2.125rem] font-light leading-none tabular-nums tracking-[-0.02em] text-ink">
            {formatClock(remaining)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => choosePreset(minutes)}
            aria-label="Reset timer"
            className="flex h-10 w-10 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-overlay/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.7} />
          </button>
          <button
            type="button"
            onClick={() => setRunning((current) => !current)}
            disabled={remaining === 0}
            aria-label={running ? 'Pause timer' : 'Start timer'}
            className="flex h-12 w-12 items-center justify-center play-button rounded-full transition-transform duration-200 hover:scale-105 active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {running ? (
              <Pause className="h-[18px] w-[18px] fill-current" />
            ) : (
              <Play className="h-[18px] w-[18px] translate-x-[1px] fill-current" />
            )}
          </button>
        </div>
      </div>

      <Progress value={total > 0 ? (elapsed / total) * 100 : 0} className="mt-4" />

      <ChipGroup
        label="Timer length"
        className="mt-4"
        options={PRESETS.map((preset) => ({ value: preset, label: `${preset} min` }))}
        value={minutes}
        onChange={choosePreset}
      />
    </div>
  );
}
