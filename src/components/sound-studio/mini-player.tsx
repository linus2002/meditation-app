'use client';

import * as React from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Pause, Play, X } from 'lucide-react';

import { SoundscapeArt } from '@/components/sound-studio/sound-art';
import { normalizePath } from '@/hooks/use-back';
import { formatClock } from '@/lib/format';
import { useSoundStudio } from '@/providers/sound-studio-provider';

/** Screens with their own controls for the sound, or a message box where the bar would sit. */
const HIDDEN_ON = ['/sound-studio', '/kapwa', '/help'];

/**
 * A slim bar above the tabs while a soundscape plays, so it can be paused or
 * reopened from anywhere in the app.
 */
export function StudioMiniPlayer() {
  const pathname = normalizePath(usePathname() ?? '');
  const studio = useSoundStudio();
  const { status, draft } = studio;

  const visible = (status === 'running' || status === 'paused' || status === 'previewing') && !HIDDEN_ON.includes(pathname);
  // Toasts read this to sit above the bar rather than over its pause button.
  React.useEffect(() => {
    if (!visible) return undefined;
    document.documentElement.setAttribute('data-mini-player', '');
    return () => document.documentElement.removeAttribute('data-mini-player');
  }, [visible]);

  if (!visible) return null;

  const inSession = status !== 'previewing';
  const detail =
    status === 'paused'
      ? 'Paused'
      : studio.remaining !== null
        ? `${formatClock(studio.remaining)} left`
        : inSession
          ? formatClock(studio.elapsed)
          : 'Previewing';

  return (
    // Clear of the Kapwa button, which rises above the bar (as ChatDock leaves room for it).
    // The gap lets taps through to the page behind.
    <div className="pointer-events-none sticky bottom-[var(--nav-h,76px)] z-20 px-3 pb-7">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-overlay/10 bg-canvas-raised/95 p-2 shadow-tile backdrop-blur animate-rise-in">
        <Link
          href={inSession ? '/soundscape-player' : '/soundscape-mixer'}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <SoundscapeArt layers={draft.layers} className="h-10 w-10 rounded-lg" iconClassName="h-4 w-4" icons={1} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-caption font-medium leading-tight text-ink">
              {draft.name.trim() || 'Untitled soundscape'}
            </span>
            <span className="mt-0.5 block truncate text-label tabular-nums leading-tight text-ink-muted">
              Sound Studio · {detail}
            </span>
          </span>
        </Link>
        {inSession ? (
          <button
            type="button"
            onClick={() => (status === 'running' ? studio.pause() : void studio.resume())}
            aria-label={status === 'running' ? 'Pause soundscape' : 'Resume soundscape'}
            className="play-button flex h-9 w-9 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {status === 'running' ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void studio.togglePreview()}
            aria-label="Stop preview"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-overlay/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        )}
      </div>
    </div>
  );
}
