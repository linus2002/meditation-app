/**
 * Serenity Rooms: meditating together, live. A room is a Supabase Realtime
 * channel named after its code; nothing about it is stored while it runs.
 * Presence says who is here, and broadcast carries the host's session
 * (start, pause, resume, end) and chat. Every phone plays the session from its
 * own copy, so no audio travels between them; only the clock is shared.
 *
 * Afterwards the Studio keeps a record of who attended (studio/api/_lib/rooms.ts),
 * sent from each phone through lib/rooms-api.
 *
 * Everything here is pure, so the rules can be tested without a network.
 */

/** Letters and digits that can't be mistaken for each other when read aloud or typed: no I, O, 0 or 1. */
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** The same as the server checks (studio/api/_lib/rooms.ts). */
export const ROOM_CODE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

/**
 * A new room code, like `K7QM-4XPA`: 32⁸, about a trillion, so a code can't
 * be guessed. Drawn from the system's secure random numbers.
 */
export function newRoomCode(random: (bytes: Uint8Array) => Uint8Array = (bytes) => crypto.getRandomValues(bytes)): string {
  // 32 letters divide 256 exactly, so taking each byte modulo 32 is unbiased.
  const bytes = random(new Uint8Array(8));
  const chars = Array.from(bytes, (byte) => ROOM_ALPHABET[byte % ROOM_ALPHABET.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

/**
 * A room code from whatever was typed or pasted: the code in any case, with or
 * without its dash or spaces, or a whole invitation link. Null if it isn't one.
 */
export function parseRoomInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  const fromLink = trimmed.match(/[?&]code=([^&#\s]+)/i);
  if (fromLink) candidate = decodeURIComponent(fromLink[1]);
  const letters = candidate.toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(letters)) return null;
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** The invitation link for a room. */
export function roomLink(code: string, origin: string): string {
  return `${origin.replace(/\/$/, '')}/room?code=${encodeURIComponent(code)}`;
}

// ---- Who is here ----------------------------------------------------------

/** What each phone tells the room about itself (Realtime presence). */
export interface RoomMember {
  userId: string;
  name: string;
  /** When they joined, by their own clock. Only used to order people. */
  joinedAt: number;
  /** The person who opened the room. They lead it whenever they're here. */
  creator: boolean;
  /** The room's name, known to the person who opened it. */
  title?: string;
}

/**
 * Who leads the room: the person who opened it while they're here; otherwise
 * whoever has been here longest. Every phone works this out the same way from
 * the same list, so they agree without asking each other.
 */
export function pickHost(members: readonly RoomMember[]): string | null {
  if (members.length === 0) return null;
  const order = [...members].sort(
    (a, b) => Number(b.creator) - Number(a.creator) || a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId),
  );
  return order[0].userId;
}

/** One entry a person, however many tabs or phones they have in the room. */
export function uniqueMembers(members: readonly RoomMember[]): RoomMember[] {
  const byId = new Map<string, RoomMember>();
  for (const member of members) {
    const seen = byId.get(member.userId);
    if (!seen || member.joinedAt < seen.joinedAt) byId.set(member.userId, { ...member, creator: member.creator || Boolean(seen?.creator) });
    else if (member.creator) byId.set(member.userId, { ...seen, creator: true });
  }
  return [...byId.values()].sort((a, b) => a.joinedAt - b.joinedAt);
}

// ---- The shared session ---------------------------------------------------

/**
 * The session everyone is in, held by each phone in its own clock's terms.
 * The host sends it with the time on its clock; each phone moves the times
 * onto its own clock when it arrives (`fromHost`), so phones whose clocks
 * disagree still play the same moment.
 */
export interface RoomPlayback {
  sessionId: string;
  title: string;
  durationSeconds: number;
  /** When second 0 was (or would have been), on this phone's clock, in ms. */
  startedAt: number;
  /** While paused, how far in it stopped, in seconds; null while playing. */
  pausedAt: number | null;
  /** Bumped on every change, so a late copy never undoes a newer one. */
  version: number;
}

/** How far into the session the room is, in seconds. */
export function playbackElapsed(playback: RoomPlayback, now: number): number {
  const elapsed = playback.pausedAt ?? (now - playback.startedAt) / 1000;
  return Math.min(playback.durationSeconds, Math.max(0, elapsed));
}

export function playbackFinished(playback: RoomPlayback, now: number): boolean {
  return playbackElapsed(playback, now) >= playback.durationSeconds;
}

export function startPlayback(
  session: { id: string; title: string; durationSeconds: number },
  now: number,
  previous: RoomPlayback | null,
): RoomPlayback {
  return {
    sessionId: session.id,
    title: session.title,
    durationSeconds: session.durationSeconds,
    // A beat of lead-in, so every phone has the message before second 0.
    startedAt: now + 1500,
    pausedAt: null,
    version: (previous?.version ?? 0) + 1,
  };
}

export function pausePlayback(playback: RoomPlayback, now: number): RoomPlayback {
  if (playback.pausedAt !== null) return playback;
  return { ...playback, pausedAt: playbackElapsed(playback, now), version: playback.version + 1 };
}

export function resumePlayback(playback: RoomPlayback, now: number): RoomPlayback {
  if (playback.pausedAt === null) return playback;
  return { ...playback, startedAt: now - playback.pausedAt * 1000, pausedAt: null, version: playback.version + 1 };
}

/** The host's playback as sent: its times are on the host's clock, `sentAt` too. */
export interface PlaybackMessage {
  playback: RoomPlayback | null;
  sentAt: number;
  version: number;
}

/**
 * The host's playback moved onto this phone's clock. The message takes a
 * moment to arrive, so this phone runs that moment behind: well under a second
 * on a working connection, which the recording's drift allowance absorbs.
 */
export function fromHost(message: PlaybackMessage, receivedAt: number): RoomPlayback | null {
  if (!message.playback) return null;
  const shift = receivedAt - message.sentAt;
  return { ...message.playback, startedAt: message.playback.startedAt + shift };
}

/** Whether a copy from the host is newer than the one this phone holds. */
export function isNewer(incoming: { version: number }, current: { version: number } | null): boolean {
  return !current || incoming.version > current.version;
}

// ---- Chat -----------------------------------------------------------------

export const MAX_CHAT_LENGTH = 280;
/** Kept on screen; the chat is never stored, so this is all there is. */
export const MAX_CHAT_MESSAGES = 100;

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  at: number;
}

export function cleanChat(text: string): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH);
  return cleaned || null;
}

export function cleanDisplayName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, 32);
}

/** Initials for a person's circle: "Jade Cruz" → "JC". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
