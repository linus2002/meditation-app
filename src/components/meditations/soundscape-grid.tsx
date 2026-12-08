'use client';

import { SOUNDSCAPE_ICONS } from '@/components/shared/soundscape-card';
import { soundscapeList } from '@/lib/audio/soundscapes';
import { cn } from '@/lib/utils';
import { useRequireAccount } from '@/hooks/use-account';
import { useAudio } from '@/providers/audio-provider';

/**
 * Every synthesised bed the app can make, playable on their own. Selecting one
 * crossfades to it; selecting the one already sounding stops it — the same
 * contract as the sleep mixer, which offers a subset of these.
 */
export function SoundscapeGrid({ limit }: { limit?: number }) {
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

  const shown = limit ? soundscapeList.slice(0, limit) : soundscapeList;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        {shown.map((meta) => {
          const Icon = SOUNDSCAPE_ICONS[meta.id];
          const active = playing === meta.id;

          return (
            <button
              key={meta.id}
              type="button"
              onClick={() => (active ? stop(1.5) : requireAccount(() => void play(meta.id)) && void play(meta.id))}
              aria-pressed={active}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                active ? 'bg-aurora-blue-strong text-white' : 'bg-surface text-ink hover:bg-overlay/[0.1]',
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
                    'mt-0.5 block truncate text-label leading-tight',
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
