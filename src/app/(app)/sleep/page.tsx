'use client';

import * as React from 'react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { MeditationCard } from '@/components/shared/meditation-card';
import { SectionTitle } from '@/components/shared/section-title';
import { Skeleton } from '@/components/shared/skeleton';
import { SleepChart } from '@/components/sleep/sleep-chart';
import { SleepLogCard } from '@/components/sleep/sleep-log-card';
import { SleepMixer } from '@/components/sleep/sleep-mixer';
import { SleepTimer } from '@/components/sleep/sleep-timer';
import { StoryCard } from '@/components/stories/story-card';
import { sleepSessions } from '@/data/meditations';
import { sleepStories } from '@/data/stories';
import { useToday } from '@/hooks/use-today';
import { fromDateKey } from '@/lib/date';
import { formatPercent } from '@/lib/format';
import { recentNights, summariseSleep } from '@/lib/sleep-stats';
import { useApp } from '@/providers/app-provider';
import { useAudio } from '@/providers/audio-provider';
import { useSoundStudio } from '@/providers/sound-studio-provider';

/** How long the ambience takes to fall away once the wind-down timer ends. */
const WIND_DOWN_FADE_SECONDS = 20;

const WINDOW_NIGHTS = 7;

export default function SleepPage() {
  const { playing, fadeOutThenStop, stop } = useAudio();
  const { sleepLogs, hydrated } = useApp();

  // The timer ends by fading the sound out rather than cutting it, and never
  // rings a bell — the point is to be asleep by then.
  const studio = useSoundStudio();
  const studioRef = React.useRef(studio);
  studioRef.current = studio;
  const handleTimerComplete = React.useCallback(() => {
    // A Sound Studio mix (its mini player shows here) winds down with the rest.
    const mixer = studioRef.current;
    if (mixer.status === 'running' || mixer.status === 'paused') mixer.endSession(WIND_DOWN_FADE_SECONDS);
    else if (mixer.status === 'previewing') mixer.stopAll();
    if (!playing) return;
    // A sound picked during the fade cancels the stop, rather than being silenced by it.
    fadeOutThenStop(WIND_DOWN_FADE_SECONDS);
  }, [playing, fadeOutThenStop]);

  // Ambience should not follow you off the screen.
  React.useEffect(() => () => stop(1.5), [stop]);

  // Resolved on the client: the window of nights depends on the local clock,
  // and these pages are prerendered at build time.
  const todayKey = useToday();
  const today = React.useMemo(() => (todayKey ? fromDateKey(todayKey) : null), [todayKey]);

  const nights = React.useMemo(
    () => (today ? recentNights(sleepLogs, today, WINDOW_NIGHTS) : []),
    [sleepLogs, today],
  );
  const summary = React.useMemo(
    () => (today ? summariseSleep(sleepLogs, today, WINDOW_NIGHTS) : null),
    [sleepLogs, today],
  );

  const ready = hydrated && Boolean(today);

  /*
   * An em dash where there is no answer yet. The screen previously showed a
   * fixed 7.1h and a 22:48 bedtime whatever the reader had done, which made
   * every other figure in the app harder to believe.
   */
  const summaryTiles = [
    {
      label: 'Avg. sleep',
      value: summary?.averageHours != null ? `${summary.averageHours.toFixed(1)}h` : '—',
    },
    { label: 'Bedtime', value: summary?.bedtime ?? '—' },
    { label: 'Wake time', value: summary?.wakeTime ?? '—' },
    {
      label: 'How rested',
      value: summary?.averageQuality != null ? formatPercent(summary.averageQuality) : '—',
    },
  ];

  return (
    <div className="pb-4">
      <ScreenHeader
        eyebrow={
          ready
            ? `${summary?.nights ?? 0} of last ${WINDOW_NIGHTS} nights logged`
            : `Last ${WINDOW_NIGHTS} nights`
        }
        title="Sleep Analytics"
      />

      <div className="mt-6 px-5">
        <SleepLogCard />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2.5 px-5">
        {summaryTiles.map((tile) => (
          <div key={tile.label} className="rounded-tile bg-surface px-4 py-3.5">
            <p className="text-label leading-none text-ink-muted">{tile.label}</p>
            <p className="mt-2 text-[1.5rem] font-light leading-none tracking-[-0.02em] text-ink">
              {tile.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-5 px-5">
        <SectionTitle>Hours Per Night</SectionTitle>
        <div className="mt-3">
          {ready ? (
            <SleepChart nights={nights} />
          ) : (
            <Skeleton className="h-[196px]" />
          )}
        </div>
      </div>

      <div className="mt-6 px-5">
        <SectionTitle actionHref="/sound-studio" actionLabel="Make your own">
          Sleep Sounds
        </SectionTitle>
        <div className="mt-3">
          <SleepMixer />
        </div>
      </div>

      <div className="mt-6 px-5">
        <SectionTitle>Set A Timer</SectionTitle>
        <div className="mt-3">
          <SleepTimer onComplete={handleTimerComplete} />
        </div>
      </div>

      <div className="mt-6 px-5">
        <SectionTitle actionHref="/stories" actionLabel="All stories">
          Sleep Stories
        </SectionTitle>
        <ul className="mt-3 space-y-2.5">
          {sleepStories.map((story) => (
            <StoryCard key={story.id} story={story} />
          ))}
        </ul>
      </div>

      <div className="mt-6 px-5">
        <SectionTitle actionHref="/discover?category=sleep" actionLabel="See all">
          Sleep Sessions
        </SectionTitle>
        <ul className="mt-3 space-y-2.5">
          {sleepSessions.map((meditation) => (
            <MeditationCard key={meditation.id} meditation={meditation} plain />
          ))}
        </ul>
      </div>
    </div>
  );
}
