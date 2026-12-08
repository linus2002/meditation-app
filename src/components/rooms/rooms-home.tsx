'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogIn, Users } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { GradientButton } from '@/components/shared/gradient-button';
import { currentPath, loginHref, useRequireAccount } from '@/hooks/use-account';
import { currentUserId, recordRoom } from '@/lib/rooms-api';
import { cleanDisplayName, cleanRoomTitle, newRoomCode, parseRoomInput } from '@/lib/rooms';
import { useApp } from '@/providers/app-provider';

/** Marks this tab's user as the one who opened a room, for the room screen to read. */
export function creatorKey(code: string): string {
  return `serenity.room.${code}`;
}

/**
 * Rooms: start a meditation room and invite people, or join one with a code
 * or a link. Members only, since each person's attendance is recorded under
 * their account.
 */
export function RoomsHome() {
  const router = useRouter();
  const requireAccount = useRequireAccount();
  const { name } = useApp();
  const [title, setTitle] = React.useState('');
  const [joinInput, setJoinInput] = React.useState('');
  const [joinError, setJoinError] = React.useState<string | null>(null);
  const [starting, setStarting] = React.useState(false);
  /** Signed in as far as the app knows, but Supabase has no live sign-in to open a room with. */
  const [expired, setExpired] = React.useState(false);

  const start = async () => {
    if (!requireAccount()) return;
    setStarting(true);
    setExpired(false);
    const userId = await currentUserId();
    if (!userId) {
      setStarting(false);
      setExpired(true);
      return;
    }
    const code = newRoomCode();
    const roomTitle = cleanRoomTitle(title) || 'Meditation room';
    try {
      window.sessionStorage.setItem(creatorKey(code), JSON.stringify({ userId, title: roomTitle }));
    } catch {
      // Without storage the room still works; it just won't know who opened it after a reload.
    }
    // Recorded for the history; the room opens whether or not this arrives.
    void recordRoom({ action: 'open', code, title: roomTitle, name: cleanDisplayName(name) || 'Host' });
    router.push(`/room?code=${code}`);
  };

  const join = (event: React.FormEvent) => {
    event.preventDefault();
    const code = parseRoomInput(joinInput);
    if (!code) {
      setJoinError('That doesn’t look like a room code. It’s 8 letters and numbers, like K7QM-4XPA.');
      return;
    }
    if (!requireAccount()) return;
    router.push(`/room?code=${code}`);
  };

  return (
    <div className="pb-6">
      <ScreenHeader eyebrow="Meditate together" title="Rooms" fallbackHref="/home" />
      <p className="mx-auto mt-3 max-w-[330px] px-5 text-center text-caption leading-relaxed text-ink-muted">
        Sit with friends, family or your group, wherever each of you is. One person leads; everyone hears the same session at the same moment.
      </p>

      <section aria-labelledby="start-room" className="mx-5 mt-6 rounded-tile bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-aurora-blue/15 text-aurora-blue">
            <Users className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 id="start-room" className="text-body-sm font-medium leading-tight text-ink">
              Start a room
            </h2>
            <p className="mt-0.5 text-label leading-snug text-ink-muted">You’ll get a code and a link to send.</p>
          </div>
        </div>
        <label className="mt-4 block">
          <span className="text-label text-ink-muted">Room name</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={48}
            placeholder="Morning sit with friends"
            className="mt-1.5 h-11 w-full rounded-xl bg-overlay/[0.05] px-3.5 text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
        </label>
        <GradientButton onClick={() => void start()} disabled={starting} className="mt-4 h-12 w-full">
          {starting ? 'Opening…' : 'Start a room'}
        </GradientButton>
        {expired ? (
          <p role="alert" className="mt-2 text-label leading-snug text-destructive">
            Your sign-in has expired —{' '}
            <Link href={loginHref(currentPath())} className="font-medium underline underline-offset-2">
              sign in again
            </Link>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="join-room" className="mx-5 mt-3 rounded-tile bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-overlay/[0.06] text-ink">
            <LogIn className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 id="join-room" className="text-body-sm font-medium leading-tight text-ink">
              Join a room
            </h2>
            <p className="mt-0.5 text-label leading-snug text-ink-muted">Type the code, or paste the link you were sent.</p>
          </div>
        </div>
        <form onSubmit={join} className="mt-4 flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Room code or link</span>
            <input
              value={joinInput}
              onChange={(event) => {
                setJoinInput(event.target.value);
                setJoinError(null);
              }}
              placeholder="K7QM-4XPA"
              autoCapitalize="characters"
              autoComplete="off"
              aria-invalid={joinError !== null}
              aria-describedby={joinError ? 'join-error' : undefined}
              className="h-11 w-full rounded-xl bg-overlay/[0.05] px-3.5 text-body-sm uppercase tracking-wider text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            />
          </label>
          <button
            type="submit"
            className="solid-button h-11 shrink-0 rounded-xl px-5 text-caption font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            Join
          </button>
        </form>
        {joinError ? (
          <p id="join-error" role="alert" className="mt-2 text-label leading-snug text-destructive">
            {joinError}
          </p>
        ) : null}
      </section>

      <p className="mx-5 mt-5 text-label leading-relaxed text-ink-faint">
        Rooms are live: the chat isn’t kept, and a room closes when everyone leaves. Serenity records each room, the session played and who
        attended (names and times), so the team can see how rooms are used.
      </p>
    </div>
  );
}
