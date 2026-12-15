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

/**
 * Where an invitation should point: NEXT_PUBLIC_SITE_URL when set; otherwise
 * the web app's own address. In the phone app without a site address there is
 * none to give (its own address, https://localhost, opens nothing for anyone
 * else), so null: share the code alone. Same rule as Sound Studio's share sheet.
 */
export function inviteOrigin({ siteUrl, native, origin }: { siteUrl?: string; native: boolean; origin: string | null }): string | null {
  if (siteUrl) return siteUrl;
  if (native) return null;
  return origin;
}

/** inviteOrigin for this page: reads the environment, the window and the Capacitor bridge. */
export function currentInviteOrigin(): string | null {
  if (typeof window === 'undefined') return process.env.NEXT_PUBLIC_SITE_URL || null;
  const bridge = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return inviteOrigin({
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    native: Boolean(bridge?.isNativePlatform?.()),
    origin: window.location.origin,
  });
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

/**
 * Presence claims are made by each phone about itself, so "I opened this
 * room" can be claimed by anyone. A phone honours the claim only from the
 * first person it saw make it for this room (or from itself, if it opened the
 * room), and ignores later claimers: a latecomer can't take over a room by
 * saying they opened it. `trusted` is that first person's id, kept by the
 * caller for as long as it is in the room.
 *
 * What's left: a phone that arrives while the real opener is away believes the
 * first claimer it sees. Only Realtime Authorization (private channels, see
 * ROOMS.md) keeps strangers out altogether.
 */
export function honourCreator(
  members: readonly RoomMember[],
  trusted: string | null,
): { members: RoomMember[]; trusted: string | null } {
  let first = trusted;
  if (first === null) {
    const claimers = members.filter((member) => member.creator).sort((a, b) => a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId));
    first = claimers[0]?.userId ?? null;
  }
  return {
    members: members.map((member) => (member.creator && member.userId !== first ? { ...member, creator: false } : member)),
    trusted: first,
  };
}

/** A presence entry as it arrives from another phone, checked; null if it isn't one. */
export function readMember(value: unknown): RoomMember | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.userId !== 'string' || !entry.userId) return null;
  const joinedAt = typeof entry.joinedAt === 'number' && Number.isFinite(entry.joinedAt) ? entry.joinedAt : Number.MAX_SAFE_INTEGER;
  const title = typeof entry.title === 'string' ? cleanRoomTitle(entry.title) : '';
  return {
    userId: entry.userId,
    name: (typeof entry.name === 'string' ? cleanDisplayName(entry.name) : '') || 'Someone',
    joinedAt,
    creator: entry.creator === true,
    ...(title ? { title } : {}),
  };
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
  /** Who sent it: phones only follow the host (see acceptPlayback). */
  from: string;
}

/** Versions beyond this are refused, so nobody can push the room's counter past exact numbers. */
const MAX_VERSION = 2 ** 40;

function isVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_VERSION;
}

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A playback message as it arrives, checked for shape; null if it isn't one. */
export function readPlaybackMessage(value: unknown): PlaybackMessage | null {
  if (!value || typeof value !== 'object') return null;
  const message = value as Record<string, unknown>;
  if (!isVersion(message.version) || !isTime(message.sentAt) || typeof message.from !== 'string' || !message.from) return null;
  const raw = message.playback;
  if (raw === null) return { playback: null, sentAt: message.sentAt, version: message.version, from: message.from };
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (
    typeof p.sessionId !== 'string' ||
    typeof p.title !== 'string' ||
    !isTime(p.durationSeconds) ||
    p.durationSeconds <= 0 ||
    p.durationSeconds > 24 * 3600 ||
    !isTime(p.startedAt) ||
    !(p.pausedAt === null || isTime(p.pausedAt))
  ) {
    return null;
  }
  return {
    playback: {
      sessionId: p.sessionId.slice(0, 80),
      title: p.title.slice(0, 120),
      durationSeconds: p.durationSeconds,
      startedAt: p.startedAt,
      pausedAt: p.pausedAt as number | null,
      version: message.version,
    },
    sentAt: message.sentAt,
    version: message.version,
    from: message.from,
  };
}

/**
 * Whether this phone follows a playback message. Only the host leads, so once
 * a phone holds the room's state it takes changes from the host alone
 * (`hostId`, worked out from presence). Before it has any state (just
 * arrived, or just made host and catching up) it takes the newest from
 * anyone, since whoever answers its hello may not be the host. Either way
 * only something newer than what it already follows.
 */
export function acceptPlayback(
  message: PlaybackMessage,
  { hostId, hasState, appliedVersion }: { hostId: string | null; hasState: boolean; appliedVersion: number },
): boolean {
  if (message.version <= appliedVersion) return false;
  return !hasState || (hostId !== null && message.from === hostId);
}

/** Whether a "room closed" message is the host's own; anyone else's is ignored. */
export function acceptClosed(payload: unknown, hostId: string | null): boolean {
  const from = payload && typeof payload === 'object' ? (payload as { from?: unknown }).from : undefined;
  return hostId !== null && typeof from === 'string' && from === hostId;
}

/**
 * The version a new host's change carries: past every version this phone has
 * seen from anyone, so it can never go backwards, whoever led before.
 */
export function nextVersion(maxSeen: number, applied: number): number {
  return Math.max(maxSeen, applied) + 1;
}

/** The highest version a message shows, for nextVersion; ignores anything malformed. */
export function seenVersion(current: number, payload: unknown): number {
  const version = payload && typeof payload === 'object' ? (payload as { version?: unknown }).version : undefined;
  return isVersion(version) ? Math.max(current, version) : current;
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

/**
 * A chat message as it arrives, trusted only as far as presence allows: it must
 * come from someone in the room, and the name shown is the one their phone
 * shows everyone (presence), not one written into the message. Null otherwise.
 */
export function chatFromMember(payload: unknown, members: readonly RoomMember[], receivedAt: number): ChatMessage | null {
  if (!payload || typeof payload !== 'object') return null;
  const message = payload as Record<string, unknown>;
  if (typeof message.userId !== 'string' || typeof message.text !== 'string') return null;
  const sender = members.find((member) => member.userId === message.userId);
  if (!sender) return null;
  const text = cleanChat(message.text);
  if (!text) return null;
  // Made here, never taken from the sender: a repeated or forged id would collide in the list.
  return { id: chatId(sender.userId, receivedAt), userId: sender.userId, name: sender.name, text, at: receivedAt };
}

let chatCount = 0;

/** A chat message's id on this phone: unique, whatever arrives or how fast. */
export function chatId(userId: string, at: number): string {
  chatCount += 1;
  return `${userId}-${at}-${chatCount}`;
}

export function cleanChat(text: string): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH);
  return cleaned || null;
}

export const MAX_NAME_LENGTH = 32;
/** The same as the room-name field and the server allow (studio/api/_lib/rooms.ts). */
export const MAX_TITLE_LENGTH = 48;

export function cleanDisplayName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

/** A room's name, tidied: up to 48 characters, as typed and as the server keeps it. */
export function cleanRoomTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH);
}

/** Initials for a person's circle: "Jade Cruz" → "JC". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
