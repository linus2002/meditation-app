'use client';

import { CloudMoon, CloudRain, Waves, Wind } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { sleepSoundscapeIds, soundscapes, type SoundscapeId } from '@/lib/audio/soundscapes';
import { cn } from '@/lib/utils';
import { useRequireAccount } from '@/hooks/use-account';
import { useAudio } from '@/providers/audio-provider';

/** Only the scapes offered in the mixer need an icon. */
const ICONS: Partial<Record<SoundscapeId, LucideIcon>> = {
  rain: CloudRain,
  ocean: Waves,
  night: CloudMoon,
  drone: Wind,
};

/**
 * Ambient sound picker for the sleep screen. Selecting a sound crossfades to
 * it; selecting the one already playing stops it. The wind-down timer fades
 * whatever is playing out to silence when it finishes.
 */
export function SleepMixer() {
  const { playing, play, stop, supported } = useAudio();
  // Guests can see the soundscapes; playing one asks them to sign in.
  const requireAccount = useRequireAccount();

  if (!supported) {
    return (
      <div className="rounded-tile bg-surface p-4">
        <p className="text-caption leading-relaxed text-ink-muted">
          This browser does not support the Web Audio API, so ambient sound is unavailable.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-tile bg-surface p-4">
      <div className="grid grid-cols-2 gap-2.5">
        {sleepSoundscapeIds.map((id) => {
          const meta = soundscapes[id];
          const Icon = ICONS[id] ?? Wind;
          const active = playing === id;

          return (
            <button
              key={id}
              type="button"
              onClick={() => (active ? stop(1.5) : requireAccount(() => void play(id)) && void play(id))}
              aria-pressed={active}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                active ? 'bg-aurora-blue-strong text-white' : 'bg-overlay/[0.06] text-ink hover:bg-overlay/[0.1]',
              )}
            >
              <Icon
                className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-white' : 'text-ink-soft')}
                strokeWidth={1.7}
              />
              <span className="min-w-0">
                <span className="block truncate text-body-sm font-medium leading-tight">
                  {meta.name}
                </span>
                <span
                  className={cn(
                    'mt-0.5 block text-label leading-tight',
                    active ? 'text-white' : 'text-ink-faint',
                  )}
                >
                  {active ? 'Playing' : 'Tap to play'}
                </span>
              </span>
            </button>
          );
        })}
      </div>

    </div>
  );
}
