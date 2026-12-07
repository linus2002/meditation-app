'use client';

import * as React from 'react';
import { Crown } from 'lucide-react';

import { formatClock } from '@/lib/format';
import { initials, playbackElapsed, type RoomMember, type RoomPlayback } from '@/lib/rooms';
import { cn } from '@/lib/utils';

/**
 * The room as a place: a softly lit sphere in the middle for the session
 * everyone shares, and the people in the room seated around it, with small
 * coloured dots drifting between them. Always on a dark field, in both themes,
 * so it reads as a space you are inside.
 */

/** The four colours of the dots and avatars. */
const PALETTE = ['#0A84FF', '#FFC107', '#FF3D1F', '#12A574'] as const;
/** Dark text on yellow; white on the rest. */
const INK = ['#FFFFFF', '#1A1400', '#FFFFFF', '#FFFFFF'] as const;
/** Dot sizes along each arc, in px: small and large mixed, as in a scattered ring. */
const DOT_SIZES = [4, 9, 14, 6, 12, 5, 10];
/** Above this, the circle shows this many people and a "+N". */
const MAX_SEATS = 14;
/** The circle's usual width on a phone, in px, for judging how many dots fit. */
const TYPICAL_SIZE = 350;

/** The same colour for a person every time, from their account id. */
export function seatColour(userId: string): number {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % PALETTE.length;
}

/** A point on the ring, in % of the square. Rounded so the server and browser write it the same way. */
const polar = (angle: number, radius: number) => ({
  left: `${(50 + radius * Math.cos(angle)).toFixed(3)}%`,
  top: `${(50 + radius * Math.sin(angle)).toFixed(3)}%`,
});

export function RoomCircle({
  members,
  hostId,
  userId,
  playback,
  now,
  className,
}: {
  members: readonly { userId: string; name: string }[] | readonly RoomMember[];
  hostId: string | null;
  userId: string;
  playback: RoomPlayback | null;
  now: number;
  className?: string;
}) {
  const shown = members.slice(0, MAX_SEATS);
  const extra = members.length - shown.length;
  const seats = shown.length + (extra > 0 ? 1 : 0);
  // Avatars shrink a little as the circle fills.
  const avatar = seats <= 6 ? 52 : seats <= 10 ? 44 : 38;
  const RING = 37;

  const angleOf = (index: number) => -Math.PI / 2 + (index / Math.max(1, seats)) * Math.PI * 2;

  // Arcs of dots in the gaps between people (or all round, before anyone arrives),
  // only as many as fit between two avatars, so a full room has few or none.
  const gaps = seats > 0 ? seats : 8;
  const dots = React.useMemo(() => {
    const ringPx = (RING / 100) * TYPICAL_SIZE;
    const span = (Math.PI * 2) / gaps;
    // Clear of each avatar by half its width, the sway and a little air.
    const margin = seats > 0 ? (avatar / 2 + 12) / ringPx : 0;
    const room = Math.max(0, span - 2 * margin);
    const count = Math.min(7, Math.floor((room * ringPx) / 15));
    const out: { key: string; angle: number; size: number; colour: string }[] = [];
    for (let gap = 0; gap < gaps; gap++) {
      const from = -Math.PI / 2 + gap * span + margin;
      for (let i = 0; i < count; i++) {
        out.push({
          key: `${gap}-${i}`,
          angle: from + (room * (i + 0.5)) / count,
          // Few dots in a gap: small ones, so a crowded circle stays calm.
          size: count <= 2 ? 5 : DOT_SIZES[(gap * 5 + i * 3) % DOT_SIZES.length],
          colour: PALETTE[(gap + i * 2) % PALETTE.length],
        });
      }
    }
    return out;
  }, [gaps, seats, avatar]);

  const elapsed = playback ? playbackElapsed(playback, now) : 0;
  const progress = playback ? elapsed / playback.durationSeconds : 0;
  const startingIn = playback ? Math.ceil((playback.startedAt - now) / 1000) : 0;
  const finished = playback ? elapsed >= playback.durationSeconds : false;
  const paused = playback?.pausedAt != null;
  const breathing = Boolean(playback) && !paused && !finished && startingIn <= 0;

  return (
    <div
      className={cn('relative mx-auto aspect-square w-full max-w-[400px] overflow-hidden rounded-card bg-black', className)}
      role="group"
      aria-label={`${members.length} ${members.length === 1 ? 'person' : 'people'} in the room`}
    >
      {/* The dots, swaying gently back and forth within their gaps. */}
      <div aria-hidden="true" className="absolute inset-0 motion-safe:animate-[room-sway_24s_ease-in-out_infinite_alternate]">
        {dots.map((dot) => (
          <span
            key={dot.key}
            className="absolute rounded-full"
            style={{
              ...polar(dot.angle, RING),
              width: dot.size,
              height: dot.size,
              backgroundColor: dot.colour,
              transform: 'translate(-50%, -50%)',
            }}
          />
        ))}
      </div>

      {/* The sphere: the session everyone shares. */}
      <div className="absolute left-1/2 top-1/2 aspect-square w-[42%] -translate-x-1/2 -translate-y-1/2">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute -inset-[7%] h-[114%] w-[114%] -rotate-90">
          <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.8" />
          {playback ? (
            <circle
              cx="50"
              cy="50"
              r="48"
              fill="none"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="0.8"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={`${Math.min(1, progress)} 1`}
            />
          ) : null}
        </svg>
        <div
          className={cn(
            'room-sphere flex h-full w-full flex-col items-center justify-center rounded-full px-[12%] text-center text-white',
            breathing && 'motion-safe:animate-[room-breathe_8s_ease-in-out_infinite]',
          )}
        >
          {playback ? (
            <>
              <span className="text-[0.625rem] leading-none text-white/60">
                {finished ? 'Finished' : paused ? 'Paused' : startingIn > 0 ? `Starting in ${startingIn}` : 'Together now'}
              </span>
              <span className="mt-1.5 line-clamp-2 text-caption font-medium leading-tight">{playback.title}</span>
              <span className="mt-1 text-label tabular-nums text-white/75">
                {finished ? formatClock(playback.durationSeconds) : `${formatClock(playback.durationSeconds - elapsed)} left`}
              </span>
            </>
          ) : (
            <span className="text-label leading-snug text-white/60">
              {members.length <= 1 ? 'Waiting for others' : 'Waiting for a session'}
            </span>
          )}
        </div>
      </div>

      {/* The people, seated round it. */}
      <ul>
        {shown.map((member, index) => {
          const colour = seatColour(member.userId);
          const isHost = member.userId === hostId;
          const isYou = member.userId === userId;
          const firstName = member.name.split(/\s+/)[0] ?? member.name;
          return (
            <li
              key={member.userId}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center animate-fade-in"
              style={polar(angleOf(index), RING)}
            >
              <span
                className={cn('relative flex items-center justify-center rounded-full font-medium', isYou && 'ring-2 ring-white ring-offset-2 ring-offset-black')}
                style={{ width: avatar, height: avatar, backgroundColor: PALETTE[colour], color: INK[colour], fontSize: Math.round(avatar * 0.34) }}
              >
                {initials(member.name)}
                {isHost ? (
                  <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-black">
                    <Crown className="h-3 w-3" strokeWidth={2.2} aria-label="Host" />
                  </span>
                ) : null}
              </span>
              <span className="mt-1 max-w-[72px] truncate text-[0.625rem] leading-none text-white/80">{isYou ? 'You' : firstName}</span>
            </li>
          );
        })}
        {extra > 0 ? (
          <li
            className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-caption font-medium text-white"
            style={{ ...polar(angleOf(shown.length), RING), width: avatar, height: avatar }}
            aria-label={`and ${extra} more`}
          >
            +{extra}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
