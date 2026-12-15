'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, ChevronsLeft, Crown, ListMusic, MessageCircle, Pause, Play, Send, Share2, Square, Users, Volume2 } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { INK, PALETTE, RoomCircle, seatColour } from '@/components/rooms/room-circle';
import { creatorKey } from '@/components/rooms/rooms-home';
import { GradientButton } from '@/components/shared/gradient-button';
import { SkeletonList } from '@/components/shared/skeleton';
import { Sheet, SheetContent, SheetDescription, SheetHandle, SheetTitle } from '@/components/ui/sheet';
import { meditations } from '@/data/meditations';
import { currentPath, loginHref, useAccountStatus } from '@/hooks/use-account';
import { useBack } from '@/hooks/use-back';
import { useBackgroundHold } from '@/hooks/use-background-hold';
import { useRoom, type RoomSession } from '@/hooks/use-room';
import { useSessionTrack } from '@/hooks/use-session-track';
import { currentUserId } from '@/lib/rooms-api';
import {
  cleanDisplayName,
  currentInviteOrigin,
  initials,
  MAX_CHAT_LENGTH,
  parseRoomInput,
  playbackElapsed,
  roomLink,
  type RoomPlayback,
} from '@/lib/rooms';
import { unlockAudio } from '@/lib/unlock-audio';
import { cn } from '@/lib/utils';
import { useApp } from '@/providers/app-provider';
import { useAudio } from '@/providers/audio-provider';
import { useSoundStudio } from '@/providers/sound-studio-provider';

/** How long "Tap again to end" waits for the second tap. */
const END_CONFIRM_MS = 4000;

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
  /** `opened`: this tab has opened the room already, so coming back needs no session picked. */
  const [opener, setOpener] = React.useState<{ creator: boolean; title?: string; opened?: boolean }>({ creator: false });
  // The opener chooses what the room hears here, with their name; it starts as the room opens.
  const [session, setSession] = React.useState<RoomSession | null>(null);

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
      const saved = JSON.parse(window.sessionStorage.getItem(creatorKey(code)) ?? 'null') as {
        userId?: string;
        title?: string;
        opened?: boolean;
      } | null;
      if (saved?.userId === userId) setOpener({ creator: true, title: saved.title, opened: saved.opened === true });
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

  // Signed in on this phone, but Supabase has no live sign-in to join with.
  if (userId === null) {
    return <SignInExpired code={code} />;
  }

  if (!joined) {
    const clean = cleanDisplayName(name);
    // Only opening the room needs a session chosen; the opener coming back can pick one, or not.
    const needsSession = opener.creator && !opener.opened && !session;
    return (
      <div className="pb-6">
        <ScreenHeader eyebrow={`Room ${code}`} title={opener.title ?? 'Join the room'} fallbackHref="/rooms" />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!clean || needsSession) return;
            // This tap is the phone's permission to play the room's sound later.
            unlockAudio();
            if (opener.creator && !opener.opened) {
              try {
                const key = creatorKey(code);
                const saved = JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as Record<string, unknown> | null;
                if (saved) window.sessionStorage.setItem(key, JSON.stringify({ ...saved, opened: true }));
              } catch {
                // Coming back will ask for a session again; nothing worse.
              }
            }
            setJoined(true);
          }}
          className="mx-5 mt-6"
        >
          <div className="rounded-tile bg-surface p-4">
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
          </div>
          {opener.creator ? (
            <div className="mt-4 rounded-tile bg-surface p-4">
              <SessionPicker selectedId={session?.id} onPick={setSession} />
            </div>
          ) : null}
          <GradientButton type="submit" disabled={!clean || needsSession} className="mt-4 h-12 w-full">
            {opener.creator ? (opener.opened ? 'Back to the room' : 'Open the room') : 'Join'}
          </GradientButton>
        </form>
      </div>
    );
  }

  return (
    <LiveRoom
      code={code}
      userId={userId}
      name={cleanDisplayName(name)}
      creator={opener.creator}
      title={opener.title}
      firstSession={opener.creator ? session : null}
    />
  );
}

/** The app thinks this person is signed in, but there's no live sign-in to join a room with. */
function SignInExpired({ code }: { code: string }) {
  return (
    <div className="pb-6">
      <ScreenHeader eyebrow={`Room ${code}`} title="Sign in again" fallbackHref="/rooms" />
      <p role="alert" className="mx-auto mt-6 max-w-[320px] px-5 text-center text-body-sm leading-relaxed text-ink-muted">
        Your sign-in has expired — sign in again to join rooms.
      </p>
      <div className="mt-5 px-5">
        <GradientButton asChild className="h-12 w-full">
          <Link href={loginHref(currentPath())}>Sign in</Link>
        </GradientButton>
      </div>
    </div>
  );
}

function LiveRoom({
  code,
  userId,
  name,
  creator,
  title,
  firstSession,
}: {
  code: string;
  userId: string;
  name: string;
  creator: boolean;
  title?: string;
  firstSession: RoomSession | null;
}) {
  const router = useRouter();
  const goBack = useBack('/rooms');
  const room = useRoom({ code, userId, name, creator, title });
  const [notice, setNotice] = React.useState<string | null>(null);
  const now = useNow(250);
  const [confirmEnd, setConfirmEnd] = React.useState(false);
  // The second tap has to follow the first: after a few seconds it asks afresh.
  React.useEffect(() => {
    if (!confirmEnd) return undefined;
    const timer = window.setTimeout(() => setConfirmEnd(false), END_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [confirmEnd]);
  const [chatOpen, setChatOpen] = React.useState(false);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [peopleOpen, setPeopleOpen] = React.useState(false);
  const [seen, setSeen] = React.useState(0);
  // A running count, so the badge keeps counting once the chat holds its last 100.
  const unread = chatOpen ? 0 : room.messageCount - seen;

  React.useEffect(() => {
    if (chatOpen) setSeen(room.messageCount);
  }, [chatOpen, room.messageCount]);

  // The native app keeps running with the screen off while the room is live, as the player does.
  useBackgroundHold(room.status === 'live');

  // The session the opener chose with their name starts once the room is live
  // and this phone has caught up with it (anything already playing there wins).
  const pendingRef = React.useRef(firstSession);
  const { status, isHost, ready, playback, start } = room;
  React.useEffect(() => {
    if (status !== 'live' || !isHost || !ready || !pendingRef.current) return;
    const session = pendingRef.current;
    pendingRef.current = null;
    if (!playback) start(session);
  }, [status, isHost, ready, playback, start]);

  const share = async () => {
    // The phone app's own address opens nothing for anyone else: without a website, share the code alone.
    const origin = currentInviteOrigin();
    const link = origin ? roomLink(code, origin) : null;
    const text = `Join my meditation room on Serenity. Code ${code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: room.title ?? 'Meditation room', text, ...(link ? { url: link } : {}) });
        return;
      }
      await navigator.clipboard.writeText(link ? `${text}: ${link}` : text);
      setNotice(link ? 'Link copied' : 'Code copied');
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

  const people = (
    <PeopleSummary members={room.members} userId={userId} onOpen={room.isHost ? () => setPeopleOpen(true) : undefined} />
  );

  const iconButton =
    'tap-target flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

  return (
    // The room fills the screen: a dark space you are inside, in both themes.
    <div data-theme="dark" className="fixed inset-0 z-40 mx-auto flex max-w-[430px] flex-col overflow-hidden bg-black text-white">
      <header className="flex items-start gap-2 px-4 pt-[calc(env(safe-area-inset-top,0px)+14px)]">
        <button type="button" onClick={goBack} aria-label="Go back" className={iconButton}>
          <ChevronsLeft className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-[5px] pt-1 text-center">
          <p className="max-w-full truncate text-label leading-none text-white/55">Room {code}</p>
          <h1 className="max-w-full truncate text-[clamp(1rem,4.8vw,1.1875rem)] font-medium leading-tight text-white">
            {room.title ?? 'Meditation room'}
          </h1>
        </div>
        <button type="button" onClick={() => void share()} aria-label="Invite people" className={iconButton}>
          <Share2 className="h-5 w-5" strokeWidth={1.8} />
        </button>
      </header>

      <div className="px-5">
        {notice ? (
          <p role="status" className="mt-3 rounded-xl bg-white/10 px-3.5 py-2 text-center text-caption text-white">
            {notice}
          </p>
        ) : null}
        {room.status === 'connecting' ? (
          <p role="status" className="mt-3 text-center text-caption text-white/60">
            Connecting to the room…
          </p>
        ) : room.status === 'unavailable' || room.status === 'error' ? (
          <div role="alert" className="mt-3 rounded-xl bg-white/10 px-3.5 py-3 text-caption leading-relaxed text-white">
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
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
        <RoomCircle
          members={room.members}
          hostId={room.hostId}
          userId={userId}
          playback={room.playback}
          now={now}
          className="max-w-none rounded-none"
        />
      </div>

      <div className="space-y-3 px-5 pb-5">
        {room.playback ? (
          <SessionControls playback={room.playback} now={now} room={room} onChoose={() => setPickerOpen(true)}>
            {people}
          </SessionControls>
        ) : (
          <ControlsRow
            controls={
              room.isHost && !pendingRef.current ? (
                <IconControl label="Choose a session" onClick={() => setPickerOpen(true)}>
                  <ListMusic className="h-5 w-5" strokeWidth={1.8} />
                </IconControl>
              ) : null
            }
          >
            {people}
          </ControlsRow>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-label={unread > 0 ? `Chat, ${unread} new` : 'Chat'}
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.8} />
            {unread > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-aurora-blue-strong px-1 text-label font-medium tabular-nums text-white">
                {unread > 9 ? '9+' : unread}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => router.replace('/rooms')}
            className="h-10 flex-1 rounded-xl border border-white/20 text-caption font-medium text-white transition-colors hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            Leave
          </button>
          {room.isHost ? (
            <button
              type="button"
              onClick={() => (confirmEnd ? room.endRoom() : setConfirmEnd(true))}
              className="h-10 flex-1 rounded-xl bg-destructive/15 text-caption font-medium text-destructive transition-colors hover:bg-destructive/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              {confirmEnd ? 'Tap again to end' : 'End for everyone'}
            </button>
          ) : null}
        </div>
      </div>

      <Sheet open={chatOpen} onOpenChange={setChatOpen}>
        <SheetContent data-theme="dark" className="max-h-[80dvh]">
          <SheetHandle />
          <SheetTitle>Chat</SheetTitle>
          <SheetDescription className="mt-1 text-label text-ink-faint">Only people here now see it, and it isn’t kept.</SheetDescription>
          <Chat room={room} userId={userId} />
        </SheetContent>
      </Sheet>

      <Sheet open={peopleOpen && room.isHost} onOpenChange={setPeopleOpen}>
        <SheetContent data-theme="dark" className="max-h-[80dvh]">
          <SheetHandle />
          <SheetTitle>In the room · {room.members.length}</SheetTitle>
          <SheetDescription className="mt-1 text-label text-ink-faint">Everyone here right now.</SheetDescription>
          <ul className="mt-4 max-h-[60dvh] space-y-1 overflow-y-auto">
            {room.members.map((member) => {
              const colour = seatColour(member.userId);
              return (
                <li key={member.userId} className="flex items-center gap-3 rounded-xl px-1 py-2">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-label font-medium"
                    style={{ backgroundColor: PALETTE[colour], color: INK[colour] }}
                    aria-hidden="true"
                  >
                    {initials(member.name)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-caption text-ink">
                    {member.name}
                    {member.userId === userId ? <span className="text-ink-faint"> (You)</span> : null}
                  </span>
                  {member.userId === room.hostId ? (
                    <span className="flex shrink-0 items-center gap-1 text-label text-ink-muted">
                      <Crown className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      Host
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </SheetContent>
      </Sheet>

      <Sheet open={pickerOpen && room.isHost} onOpenChange={setPickerOpen}>
        <SheetContent data-theme="dark" className="max-h-[80dvh]">
          <SheetHandle />
          <SheetTitle className="sr-only">Choose a session</SheetTitle>
          <SheetDescription className="sr-only">Everyone hears it from the same moment.</SheetDescription>
          <SessionPicker
            onPick={(session) => {
              room.start(session);
              setPickerOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>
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

function SessionControls({
  playback,
  now,
  room,
  onChoose,
  children,
}: {
  playback: RoomPlayback;
  now: number;
  room: Room;
  onChoose: () => void;
  /** Who is here, beside the controls. */
  children: React.ReactNode;
}) {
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
    // A call, another app or the system took the sound: a tap brings it back.
    onInterrupted: () => setNeedsTap(true),
  });
  useQuietOtherSound(playing, playback.version);

  const tap = needsTap && playing && track;
  const silent = !track && !finished;
  return (
    <section aria-label="Session" className="space-y-3">
      {tap ? (
        <button
          type="button"
          onClick={() => {
            setNeedsTap(false);
            start(elapsed);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-aurora-blue-strong py-2.5 text-caption font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <Volume2 className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          Tap to listen
        </button>
      ) : null}
      {silent ? <p className="text-center text-label leading-snug text-white/50">A silent sit: no sound, just the time together.</p> : null}

      <ControlsRow
        controls={
          room.isHost ? (
            <>
              {!finished ? (
                <IconControl label={paused ? 'Resume for everyone' : 'Pause for everyone'} onClick={paused ? room.resume : room.pause}>
                  {paused ? <Play className="h-5 w-5 fill-current" /> : <Pause className="h-5 w-5 fill-current" />}
                </IconControl>
              ) : null}
              {finished ? (
                <IconControl label="Choose another session" onClick={onChoose}>
                  <ListMusic className="h-5 w-5" strokeWidth={1.8} />
                </IconControl>
              ) : (
                <IconControl label="Stop session" onClick={room.stopSession}>
                  <Square className="h-[18px] w-[18px] fill-current" />
                </IconControl>
              )}
            </>
          ) : null
        }
      >
        {children}
      </ControlsRow>
    </section>
  );
}

/**
 * While the room's session plays, nothing else of the app's should: Sound
 * Studio's mix and the audio engine's soundscape and music stop when it starts
 * (or resumes). Only once per change, so the person can start them again.
 */
function useQuietOtherSound(playing: boolean, version: number) {
  const studio = useSoundStudio();
  const audio = useAudio();
  const latest = React.useRef({ studio, audio });
  latest.current = { studio, audio };
  React.useEffect(() => {
    if (!playing) return;
    const { studio: mixer, audio: engine } = latest.current;
    if (mixer.status === 'running' || mixer.status === 'paused' || mixer.status === 'previewing') mixer.stopAll();
    else if (mixer.auditioning) mixer.stopAudition();
    if (engine.playing) engine.stop(0.6);
    engine.stopMusic(0.6);
  }, [playing, version]);
}

/** Who is here on the left, the host's session controls on the right. */
function ControlsRow({ children, controls }: { children: React.ReactNode; controls: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-center gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      {controls ? <div className="flex shrink-0 items-center gap-1">{controls}</div> : null}
    </div>
  );
}

/** A bare icon the host taps: no background, no words. */
function IconControl({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="tap-target flex h-10 w-10 items-center justify-center rounded-full text-white/85 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70 [&_svg]:pointer-events-none"
    >
      {children}
    </button>
  );
}

/**
 * Who is here, in a line: "Waiting for others", then "Jade Madigal and You",
 * then "Jade Madigal, You and 3 others". The count beside it opens the full
 * list for the host.
 */
function PeopleSummary({
  members,
  userId,
  onOpen,
}: {
  members: readonly { userId: string; name: string }[];
  userId: string;
  onOpen?: () => void;
}) {
  const others = members.filter((member) => member.userId !== userId);
  const rest = others.length - 1;
  const text =
    others.length === 0
      ? 'Waiting for others'
      : others.length === 1
        ? `${others[0].name} and You`
        : `${others[0].name}, You and ${rest} ${rest === 1 ? 'other' : 'others'}`;
  const count = Math.max(1, members.length);
  const body = (
    <>
      <span className="flex shrink-0 items-center gap-1 text-label tabular-nums text-white">
        <Users className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        {count}
      </span>
      <span className="min-w-0 truncate text-caption text-white/75">{text}</span>
    </>
  );
  return onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${count} in the room: ${text}. Show everyone`}
      className="flex max-w-full items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
    >
      {body}
    </button>
  ) : (
    <div className="flex max-w-full items-center gap-2">
      <span aria-hidden="true" className="contents">
        {body}
      </span>
      <span className="sr-only">{`${count} in the room: ${text}`}</span>
    </div>
  );
}

/** The host chooses what the room hears: a recorded session, or a silent sit. */
function SessionPicker({ onPick, selectedId }: { onPick: (session: RoomSession) => void; selectedId?: string }) {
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
        {[...SILENT_SITS, ...recorded].map((session) => {
          const selected = session.id === selectedId;
          return (
            <li key={session.id}>
              <button
                type="button"
                onClick={() => onPick(session)}
                aria-pressed={selectedId === undefined ? undefined : selected}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                  selected ? 'bg-aurora-blue/15 ring-1 ring-aurora-blue/60' : 'bg-overlay/[0.04] hover:bg-overlay/[0.08]',
                )}
              >
                {selected ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-accent-text" strokeWidth={2.4} aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5 shrink-0 fill-current text-ink-muted" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 truncate text-caption text-ink">{session.title}</span>
                <span className="shrink-0 text-label tabular-nums text-ink-faint">{Math.round(session.durationSeconds / 60)} min</span>
              </button>
            </li>
          );
        })}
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
    <section aria-label="Chat" className="mt-3">
      {room.messages.length > 0 ? (
        <ul ref={listRef} aria-live="polite" className="max-h-[50dvh] space-y-2 overflow-y-auto">
          {room.messages.map((message) => (
            <li key={message.id} className={cn('flex flex-col', message.userId === userId ? 'items-end' : 'items-start')}>
              <span className="text-label text-ink-faint">
                {message.userId === userId ? 'You' : message.name} ·{' '}
                {new Date(message.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </span>
              <span
                className={cn(
                  'mt-0.5 max-w-[85%] rounded-2xl px-3 py-2 text-caption leading-snug',
                  message.userId === userId ? 'bg-aurora-blue-strong text-white' : 'bg-surface text-ink',
                )}
              >
                {message.text}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-caption text-ink-faint">No messages yet. Say hello.</p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Kept in the box when it can't go yet, so nothing typed is lost.
          if (room.send(draft)) setDraft('');
        }}
        className="mt-3 flex gap-2"
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message the room</span>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={MAX_CHAT_LENGTH}
            placeholder={room.status === 'live' ? 'Say something to the room' : 'Connecting…'}
            className="h-11 w-full rounded-xl bg-surface px-3.5 text-caption text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
        </label>
        <button
          type="submit"
          disabled={!draft.trim() || room.status !== 'live'}
          aria-label="Send"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-aurora-blue-strong text-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <Send className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </form>
    </section>
  );
}
