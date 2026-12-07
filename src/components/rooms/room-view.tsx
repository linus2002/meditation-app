'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Pause, Play, Send, Share2, Square, Volume2 } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { RoomCircle } from '@/components/rooms/room-circle';
import { creatorKey } from '@/components/rooms/rooms-home';
import { GradientButton } from '@/components/shared/gradient-button';
import { SkeletonList } from '@/components/shared/skeleton';
import { meditations } from '@/data/meditations';
import { currentPath, loginHref, useAccountStatus } from '@/hooks/use-account';
import { useRoom, type RoomSession } from '@/hooks/use-room';
import { useSessionTrack } from '@/hooks/use-session-track';
import { currentUserId } from '@/lib/rooms-api';
import {
  cleanDisplayName,
  MAX_CHAT_LENGTH,
  parseRoomInput,
  playbackElapsed,
  roomLink,
  type RoomPlayback,
} from '@/lib/rooms';
import { cn } from '@/lib/utils';
import { useApp } from '@/providers/app-provider';

/** A quiet sit with no recording, for rooms that just want to be still together. */
const SILENT_SITS: RoomSession[] = [5, 10, 20].map((minutes) => ({
  id: `silent-${minutes}`,
  title: `Silent sit · ${minutes} min`,
  durationSeconds: minutes * 60,
}));

/**
 * One meditation room: /room?code=K7QM-4XPA. First a short lobby (your name,
 * and a tap that also lets the phone play sound), then the room itself.
 */
export function RoomView() {
  const params = useSearchParams();
  const code = parseRoomInput(params.get('code') ?? '');
  const account = useAccountStatus();
  const { name: savedName, hydrated } = useApp();
  const [userId, setUserId] = React.useState<string | null | undefined>(undefined);
  const [name, setName] = React.useState('');
  const [joined, setJoined] = React.useState(false);
  const [opener, setOpener] = React.useState<{ creator: boolean; title?: string }>({ creator: false });

  React.useEffect(() => {
    if (account !== 'member') return;
    void currentUserId().then(setUserId);
  }, [account]);

  React.useEffect(() => {
    if (hydrated) setName((current) => current || savedName);
  }, [hydrated, savedName]);

  React.useEffect(() => {
    if (!code || !userId) return;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(creatorKey(code)) ?? 'null') as { userId?: string; title?: string } | null;
      if (saved?.userId === userId) setOpener({ creator: true, title: saved.title });
    } catch {
      // Not the opener, as far as this tab knows.
    }
  }, [code, userId]);

  if (!code) {
    return (
      <div className="pb-6">
        <ScreenHeader title="Room not found" fallbackHref="/rooms" />
        <p className="mt-6 px-5 text-center text-body-sm text-ink-muted">
          That link doesn’t hold a room code.{' '}
          <Link href="/rooms" replace className="font-medium text-ink underline underline-offset-2">
            Go to Rooms
          </Link>
        </p>
      </div>
    );
  }

  if (account === 'guest') {
    return (
      <div className="pb-6">
        <ScreenHeader eyebrow={`Room ${code}`} title="Sign in to join" fallbackHref="/rooms" />
        <p className="mx-auto mt-6 max-w-[320px] px-5 text-center text-body-sm leading-relaxed text-ink-muted">
          Rooms are for members, so everyone in one is a real person with an account.
        </p>
        <div className="mt-5 px-5">
          <GradientButton asChild className="h-12 w-full">
            <Link href={loginHref(currentPath())}>Sign in</Link>
          </GradientButton>
        </div>
      </div>
    );
  }

  if (account === 'loading' || userId === undefined) {
    return (
      <div className="px-5 pt-24">
        <SkeletonList count={3} />
      </div>
    );
  }

  if (!joined || !userId) {
    const clean = cleanDisplayName(name);
    return (
      <div className="pb-6">
        <ScreenHeader eyebrow={`Room ${code}`} title={opener.title ?? 'Join the room'} fallbackHref="/rooms" />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (clean && userId) setJoined(true);
          }}
          className="mx-5 mt-6 rounded-tile bg-surface p-4"
        >
          <label className="block">
            <span className="text-label text-ink-muted">Your name in the room</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={32}
              placeholder="How others will see you"
              autoComplete="given-name"
              className="mt-1.5 h-11 w-full rounded-xl bg-overlay/[0.05] px-3.5 text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            />
          </label>
          <p className="mt-3 text-label leading-relaxed text-ink-faint">
            Everyone in the room sees your name. Serenity records that you attended, with your name and when you joined and left.
          </p>
          <GradientButton type="submit" disabled={!clean || !userId} className="mt-4 h-12 w-full">
            {opener.creator ? 'Open the room' : 'Join'}
          </GradientButton>
        </form>
      </div>
    );
  }

  return <LiveRoom code={code} userId={userId} name={cleanDisplayName(name)} creator={opener.creator} title={opener.title} />;
}

function LiveRoom({ code, userId, name, creator, title }: { code: string; userId: string; name: string; creator: boolean; title?: string }) {
  const router = useRouter();
  const room = useRoom({ code, userId, name, creator, title });
  const [notice, setNotice] = React.useState<string | null>(null);
  const now = useNow(250);
  const hostName = room.members.find((member) => member.userId === room.hostId)?.name;
  const [confirmEnd, setConfirmEnd] = React.useState(false);

  const share = async () => {
    const link = roomLink(code, process.env.NEXT_PUBLIC_SITE_URL || window.location.origin);
    const text = `Join my meditation room on Serenity. Code ${code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: room.title ?? 'Meditation room', text, url: link });
        return;
      }
      await navigator.clipboard.writeText(`${text}: ${link}`);
      setNotice('Link copied');
    } catch {
      setNotice(`Room code ${code}`);
    }
    window.setTimeout(() => setNotice(null), 2500);
  };

  if (room.status === 'ended') {
    return (
      <div className="pb-6">
        <ScreenHeader eyebrow={`Room ${code}`} title="This room has ended" fallbackHref="/rooms" />
        <p className="mx-auto mt-6 max-w-[320px] px-5 text-center text-body-sm leading-relaxed text-ink-muted">
          Thank you for sitting together.
        </p>
        <div className="mt-5 px-5">
          <GradientButton onClick={() => router.replace('/rooms')} className="h-12 w-full">
            Back to Rooms
          </GradientButton>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-[calc(env(safe-area-inset-bottom,0px)+24px)]">
      <ScreenHeader
        eyebrow={`Room ${code}`}
        title={room.title ?? 'Meditation room'}
        fallbackHref="/rooms"
        action={
          <button
            type="button"
            onClick={() => void share()}
            aria-label="Invite people"
            className="tap-target flex h-10 w-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-overlay/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <Share2 className="h-5 w-5" strokeWidth={1.8} />
          </button>
        }
      />

      {notice ? (
        <p role="status" className="mx-5 mt-3 rounded-xl bg-overlay/[0.06] px-3.5 py-2 text-center text-caption text-ink">
          {notice}
        </p>
      ) : null}

      {room.status === 'connecting' ? (
        <p role="status" className="mx-5 mt-4 text-center text-caption text-ink-muted">
          Connecting to the room…
        </p>
      ) : room.status === 'unavailable' || room.status === 'error' ? (
        <div role="alert" className="mx-5 mt-4 rounded-xl bg-overlay/[0.06] px-3.5 py-3 text-caption leading-relaxed text-ink">
          {room.status === 'unavailable'
            ? 'Rooms aren’t available in this version of the app.'
            : 'The room’s connection dropped. Check your internet, then try again.'}
          {room.status === 'error' ? (
            <button type="button" onClick={() => window.location.reload()} className="ml-1 font-medium underline underline-offset-2">
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 px-5">
        <RoomCircle members={room.members} hostId={room.hostId} userId={userId} playback={room.playback} now={now} />
      </div>
      <p className="mt-2.5 text-center text-label text-ink-muted">
        {room.members.length} {room.members.length === 1 ? 'person' : 'people'} here
        {hostName && room.hostId !== userId ? ` · ${hostName} is leading` : room.isHost ? ' · you’re leading' : ''}
      </p>

      <SessionPanel room={room} now={now} />

      <Chat room={room} userId={userId} />

      <div className="mx-5 mt-8 flex gap-2.5">
        <button
          type="button"
          onClick={() => router.push('/rooms')}
          className="h-12 flex-1 rounded-full border border-overlay/20 text-[0.9375rem] font-medium text-ink transition-colors hover:border-overlay/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          Leave
        </button>
        {room.isHost ? (
          <button
            type="button"
            onClick={() => (confirmEnd ? room.endRoom() : setConfirmEnd(true))}
            className="h-12 flex-1 rounded-full bg-destructive/10 text-[0.9375rem] font-medium text-destructive transition-colors hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {confirmEnd ? 'Tap again to end' : 'End for everyone'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

type Room = ReturnType<typeof useRoom>;

/** A clock that ticks, for anything shown against the room's time. */
function useNow(intervalMs: number): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * Below the circle: what can be done about the session. The host picks one,
 * then pauses or stops it; anyone whose phone wouldn't start the sound gets a
 * button to. Where, and how far in, the circle itself shows.
 */
function SessionPanel({ room, now }: { room: Room; now: number }) {
  if (room.playback) return <SessionControls playback={room.playback} now={now} room={room} />;
  if (!room.isHost) return null;
  return (
    <section aria-label="Choose a session" className="mx-5 mt-5 rounded-tile bg-surface p-4">
      <SessionPicker onPick={room.start} />
    </section>
  );
}

function SessionControls({ playback, now, room }: { playback: RoomPlayback; now: number; room: Room }) {
  const elapsed = playbackElapsed(playback, now);
  const startingIn = Math.ceil((playback.startedAt - now) / 1000);
  const finished = elapsed >= playback.durationSeconds;
  const paused = playback.pausedAt !== null;
  const playing = !paused && !finished && startingIn <= 0;
  const track = meditations.find((meditation) => meditation.id === playback.sessionId)?.track;
  const [needsTap, setNeedsTap] = React.useState(false);

  // Each phone plays its own copy, held to the room's clock.
  const { start } = useSessionTrack(track, {
    isPlaying: playing,
    elapsed,
    // The phone wouldn't start sound without a tap of its own (iPhones, mostly).
    onFailed: () => setNeedsTap(true),
  });

  const tap = needsTap && playing && track;
  const silent = !track && !finished;
  if (!tap && !silent && !room.isHost) return null;

  return (
    <section aria-label="Session" className="mx-5 mt-4 space-y-3">
      {tap ? (
        <button
          type="button"
          onClick={() => {
            setNeedsTap(false);
            start(elapsed);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-aurora-blue py-3 text-caption font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <Volume2 className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          Tap to listen
        </button>
      ) : null}
      {silent ? <p className="text-center text-label leading-snug text-ink-faint">A silent sit: no sound, just the time together.</p> : null}

      {room.isHost ? (
        <div className="flex gap-2">
          {!finished ? (
            <button
              type="button"
              onClick={paused ? room.resume : room.pause}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-surface text-caption font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              {paused ? <Play className="h-4 w-4 fill-current" aria-hidden="true" /> : <Pause className="h-4 w-4 fill-current" aria-hidden="true" />}
              {paused ? 'Resume for everyone' : 'Pause for everyone'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={room.stopSession}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-surface text-caption font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {finished ? 'Choose another' : 'Stop session'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** The host chooses what the room hears: a recorded session, or a silent sit. */
function SessionPicker({ onPick }: { onPick: (session: RoomSession) => void }) {
  const recorded = React.useMemo(
    () =>
      meditations
        .filter((meditation) => meditation.track)
        .map((meditation) => ({ id: meditation.id, title: meditation.title, durationSeconds: meditation.durationSeconds })),
    [],
  );
  return (
    <div>
      <p className="text-body-sm font-medium leading-tight text-ink">Choose a session for the room</p>
      <p className="mt-1 text-label leading-snug text-ink-muted">Everyone hears it from the same moment. You can pause it for the room.</p>
      <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto">
        {[...SILENT_SITS, ...recorded].map((session) => (
          <li key={session.id}>
            <button
              type="button"
              onClick={() => onPick(session)}
              className="flex w-full items-center gap-3 rounded-xl bg-overlay/[0.04] px-3 py-2.5 text-left transition-colors hover:bg-overlay/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <Play className="h-3.5 w-3.5 shrink-0 fill-current text-ink-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-caption text-ink">{session.title}</span>
              <span className="shrink-0 text-label tabular-nums text-ink-faint">{Math.round(session.durationSeconds / 60)} min</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Live chat: seen by whoever is in the room now, and never stored. */
function Chat({ room, userId }: { room: Room; userId: string }) {
  const [draft, setDraft] = React.useState('');
  const listRef = React.useRef<HTMLUListElement>(null);
  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [room.messages.length]);

  return (
    <section aria-labelledby="room-chat" className="mx-5 mt-6">
      <h2 id="room-chat" className="text-[0.9375rem] font-semibold leading-none text-ink-soft">
        Chat
      </h2>
      <p className="mt-1.5 text-label text-ink-faint">Only people here now see it, and it isn’t kept.</p>
      {room.messages.length > 0 ? (
        <ul ref={listRef} aria-live="polite" className="mt-3 max-h-60 space-y-2 overflow-y-auto">
          {room.messages.map((message) => (
            <li key={message.id} className={cn('flex flex-col', message.userId === userId ? 'items-end' : 'items-start')}>
              <span className="text-label text-ink-faint">
                {message.userId === userId ? 'You' : message.name} ·{' '}
                {new Date(message.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </span>
              <span
                className={cn(
                  'mt-0.5 max-w-[85%] rounded-2xl px-3 py-2 text-caption leading-snug',
                  message.userId === userId ? 'bg-aurora-blue text-white' : 'bg-surface text-ink',
                )}
              >
                {message.text}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          room.send(draft);
          setDraft('');
        }}
        className="mt-3 flex gap-2"
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message the room</span>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={MAX_CHAT_LENGTH}
            placeholder="Say something to the room"
            className="h-11 w-full rounded-xl bg-surface px-3.5 text-caption text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
        </label>
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-aurora-blue text-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <Send className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </form>
    </section>
  );
}
