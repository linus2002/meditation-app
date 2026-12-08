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
export const PALETTE = ['#0A84FF', '#FFC107', '#FF3D1F', '#12A574'] as const;
/** Dark text on yellow; white on the rest. */
export const INK = ['#FFFFFF', '#1A1400', '#FFFFFF', '#FFFFFF'] as const;
/** Dot sizes along each arc, in px: small and large mixed, as in a scattered ring. */
const DOT_SIZES = [4, 9, 14, 6, 12, 5, 10];
/** Above this, the circle shows this many people and a "+N". */
const MAX_SEATS = 14;
/** How many dots circle the sphere. */
const DOT_COUNT = 10;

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

  // A ring of dots, evenly spaced, a little in and out of the ring so it reads
  // as scattered; the whole ring slowly circles the sphere.
  const dots = React.useMemo(
    () =>
      Array.from({ length: DOT_COUNT }, (_, i) => ({
        key: String(i),
        angle: -Math.PI / 2 + ((i + 0.5) / DOT_COUNT) * Math.PI * 2,
        radius: RING + (i % 3 === 0 ? 3 : i % 3 === 1 ? -2.5 : 0.5),
        size: DOT_SIZES[(i * 3) % DOT_SIZES.length],
        colour: PALETTE[(i * 2 + (i >> 1)) % PALETTE.length],
      })),
    [],
  );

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
      {/* The dots, circling the sphere. */}
      <div aria-hidden="true" className="absolute inset-0 motion-safe:animate-[room-orbit_60s_linear_infinite]">
        {dots.map((dot) => (
          <span
            key={dot.key}
            className="absolute rounded-full"
            style={{
              ...polar(dot.angle, dot.radius),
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
              <span className="text-label leading-none text-white/70">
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
                className="relative flex items-center justify-center rounded-full font-medium"
                style={{ width: avatar, height: avatar, backgroundColor: PALETTE[colour], color: INK[colour], fontSize: Math.round(avatar * 0.34) }}
              >
                {initials(member.name)}
                {isHost ? (
                  <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-black">
                    <Crown className="h-3 w-3" strokeWidth={2.2} role="img" aria-label="Host" />
                  </span>
                ) : null}
              </span>
              <span className="mt-2 max-w-[72px] truncate text-label leading-tight text-white/80">{isYou ? 'You' : firstName}</span>
            </li>
          );
        })}
        {extra > 0 ? (
          <li
            className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-caption font-medium text-white"
            style={{ ...polar(angleOf(shown.length), RING), width: avatar, height: avatar }}
          >
            <span aria-hidden="true">+{extra}</span>
            <span className="sr-only">and {extra} more</span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
