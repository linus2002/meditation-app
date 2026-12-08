import { neon } from '@neondatabase/serverless';

/**
 * Serenity Rooms' records: which rooms were held, who hosted, what was played
 * and who attended. The rooms themselves run live between phones on Supabase
 * Realtime and need none of this; it is the history afterwards, for the team's
 * Rooms tab in the Studio.
 *
 * It lives in its own Neon database, apart from support's, so neither can use
 * up the other's free allowance. Only server code reaches it, through:
 *
 *   - api/rooms.ts        the app. Each request carries the person's Supabase
 *                         sign-in, checked with Supabase. People record only
 *                         their own attendance; only a room's host records the
 *                         room, its session and its end. Attendance is
 *                         self-reported by each phone, so it is taken only
 *                         while the room is open (see attendanceOpen).
 *   - api/rooms-admin.ts  the Studio's Rooms tab, for members of the Sanity
 *                         project only.
 *
 * Environment (Vercel project settings, or studio/.env.local for `sanity dev`):
 *   ROOMS_DATABASE_URL         the rooms database's connection string. Connect
 *                              a Neon database from the Vercel project's Storage
 *                              tab with the prefix ROOMS to set it.
 *   SUPABASE_URL               the app's Supabase project address
 *   SUPABASE_SERVICE_ROLE_KEY  used only to ask Supabase who a sign-in belongs to
 *
 * The tables are created on first use, so there is no migration to run.
 * Without ROOMS_DATABASE_URL every call answers 503 and the app carries on:
 * rooms work, they just aren't recorded.
 */

export interface RoomsEnv {
  ROOMS_DATABASE_URL?: string;
  ROOMS_POSTGRES_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

const ENV_KEYS = ['ROOMS_DATABASE_URL', 'ROOMS_POSTGRES_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;

/** The variables rooms reads, from wherever they are set. */
export function pickRoomsEnv(...sources: Record<string, string | undefined>[]): RoomsEnv {
  const env: RoomsEnv = {};
  for (const source of sources) {
    for (const key of ENV_KEYS) {
      // Pasted values often bring spaces, line breaks or quotes along.
      const value = source[key]?.trim().replace(/^(["'])(.*)$/, '$2').trim();
      if (value && !env[key]) env[key] = value;
    }
  }
  return env;
}

/** A tagged-template query function: Neon's, or a stand-in for tests. */
type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, any>[]>;
export interface Reply {
  status: number;
  body: unknown;
}
export interface RoomsUser {
  id: string;
}

const ok = (body: unknown): Reply => ({ status: 200, body });
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

/** Room codes as the app makes them (src/lib/rooms.ts): eight letters and digits, no look-alikes. */
export const ROOM_CODE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const SESSION_ID = /^[a-z0-9][a-z0-9:-]{0,79}$/;
/** Rooms one person may open in an hour, against scripts filling the table. */
export const ROOMS_PER_HOUR = 12;
/** How long after opening a room attendance can still be recorded for it. */
const ATTEND_WINDOW_HOURS = 24;
/** How long after a room ends people can still record attendance (a late "left" from a closing phone). */
export const ATTEND_AFTER_END_MS = 10 * 60_000;
/** How long a checked sign-in is remembered, and how many at most. */
const SIGN_IN_CACHE_MS = 60_000;
export const SIGN_IN_CACHE_MAX = 500;

/**
 * Whether a person may record attendance for a room now. Attendance is
 * self-reported (each phone says when it joined and left; nothing on the
 * server sees who was really in the live room), so it is only taken while the
 * room is open: not ended, or ended in the last 10 minutes so a closing
 * phone's "left" still counts. The room's host may always record theirs.
 */
export function attendanceOpen(room: { host_id: string | null; ended_at: Date | string | null }, userId: string, now: number): boolean {
  if (room.host_id !== null && room.host_id === userId) return true;
  if (room.ended_at === null || room.ended_at === undefined) return true;
  const ended = new Date(room.ended_at).getTime();
  return Number.isFinite(ended) && now - ended <= ATTEND_AFTER_END_MS;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function code(value: unknown): string | null {
  return typeof value === 'string' && ROOM_CODE.test(value) ? value : null;
}

/** A time the phone sends, if it's a real one near now; otherwise now. */
function when(value: unknown, now: number): Date {
  if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value - now) < 2 * 86_400_000) return new Date(value);
  return new Date(now);
}

export function createRooms(env: RoomsEnv, overrides: { sql?: Sql; fetch?: typeof fetch; now?: () => number } = {}) {
  const url = env.ROOMS_DATABASE_URL || env.ROOMS_POSTGRES_URL;
  const sql: Sql | null = overrides.sql ?? (url ? (neon(url) as unknown as Sql) : null);
  const http = overrides.fetch ?? fetch;
  const now = overrides.now ?? Date.now;
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  let ready: Promise<void> | null = null;
  /** Creates the tables once per process. Safe to run against an existing database. */
  function ensureSchema(): Promise<void> {
    if (!sql) return Promise.reject(new Error('not-configured'));
    const create = async () => {
      await sql`create table if not exists rooms (
        code text primary key,
        title text not null,
        host_id text,
        host_name text,
        created_at timestamptz not null default now(),
        session_id text,
        session_title text,
        started_at timestamptz,
        ended_at timestamptz
      )`;
      await sql`create table if not exists room_attendees (
        code text not null references rooms(code) on delete cascade,
        user_id text not null,
        display_name text not null,
        joined_at timestamptz not null,
        left_at timestamptz,
        primary key (code, user_id)
      )`;
      await sql`create index if not exists rooms_created on rooms (created_at desc)`;
      await sql`create index if not exists rooms_host on rooms (host_id, created_at desc)`;
      await sql`create index if not exists room_attendees_user on room_attendees (user_id)`;
    };
    ready ??= create().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  }

  /** Sign-ins checked in the last minute, oldest first (a Map keeps insertion order). */
  const known = new Map<string, { at: number; user: RoomsUser }>();
  function forgetStale(at: number) {
    for (const [token, entry] of known) {
      if (at - entry.at < SIGN_IN_CACHE_MS) break;
      known.delete(token);
    }
  }
  /** Who a Supabase access token belongs to, or null for no account, or an anonymous one. */
  async function whoIs(accessToken: string): Promise<RoomsUser | null> {
    forgetStale(now());
    const hit = known.get(accessToken);
    if (hit) return hit.user;
    if (!supabaseUrl || !serviceKey) throw new Error('not-configured');
    const res = await http(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error(`Supabase answered ${res.status}`);
    const data = (await res.json()) as { id?: string; email?: string; is_anonymous?: boolean };
    if (!data.id || data.is_anonymous || !data.email) return null;
    const user = { id: data.id };
    known.delete(accessToken);
    // Full: the oldest goes first.
    while (known.size >= SIGN_IN_CACHE_MAX) {
      const oldest = known.keys().next().value;
      if (oldest === undefined) break;
      known.delete(oldest);
    }
    known.set(accessToken, { at: now(), user });
    return user;
  }

  /**
   * The app's requests: { action: 'open' | 'attend' | 'session' | 'close', code, ... }.
   * Nobody can record anything for anyone else: attendance is always the
   * caller's own, and a room's details only its host's.
   */
  async function forUser(user: RoomsUser, payload: Record<string, unknown>): Promise<Reply> {
    await ensureSchema();
    const db = sql!;
    const room = code(payload.code);
    if (!room) return fail(400, 'That isn’t a room code.');
    const at = now();

    if (payload.action === 'open') {
      const title = text(payload.title, 48) ?? 'Meditation room';
      const hostName = text(payload.name, 32);
      const [recent] = await db`
        select count(*)::int as n from rooms
        where host_id = ${user.id} and created_at > now() - interval '1 hour'`;
      if ((recent?.n ?? 0) >= ROOMS_PER_HOUR) return fail(429, 'You’ve opened a lot of rooms in the last hour. Try again a little later.');
      const [created] = await db`
        insert into rooms (code, title, host_id, host_name, created_at)
        values (${room}, ${title}, ${user.id}, ${hostName}, ${new Date(at)})
        on conflict (code) do nothing
        returning code`;
      if (created) return ok({ code: room });
      const [existing] = await db`select host_id from rooms where code = ${room}`;
      return existing?.host_id === user.id ? ok({ code: room }) : fail(409, 'That room code is taken.');
    }

    if (payload.action === 'attend') {
      const name = text(payload.name, 32) ?? 'Someone';
      const [open] = await db`
        select code, host_id, ended_at from rooms
        where code = ${room} and created_at > now() - make_interval(hours => ${ATTEND_WINDOW_HOURS}::int)`;
      if (!open) return fail(404, 'That room isn’t open.');
      if (!attendanceOpen({ host_id: open.host_id ?? null, ended_at: open.ended_at ?? null }, user.id, at)) {
        return fail(409, 'That room has ended.');
      }
      const joined = when(payload.joinedAt, at);
      const left = payload.leftAt === undefined ? null : when(payload.leftAt, at);
      // One row a person: the earliest join and the latest leave across rejoins.
      await db`
        insert into room_attendees (code, user_id, display_name, joined_at, left_at)
        values (${room}, ${user.id}, ${name}, ${joined}, ${left})
        on conflict (code, user_id) do update set
          display_name = excluded.display_name,
          joined_at = least(room_attendees.joined_at, excluded.joined_at),
          left_at = case
            when excluded.left_at is null then room_attendees.left_at
            when room_attendees.left_at is null then excluded.left_at
            else greatest(room_attendees.left_at, excluded.left_at)
          end`;
      return ok({ code: room });
    }

    if (payload.action === 'session' || payload.action === 'close') {
      const [owned] = await db`select host_id from rooms where code = ${room}`;
      if (!owned) return fail(404, 'That room isn’t open.');
      if (owned.host_id !== user.id) return fail(403, 'Only the room’s host can do that.');
      if (payload.action === 'close') {
        await db`update rooms set ended_at = coalesce(ended_at, ${new Date(at)}) where code = ${room}`;
        return ok({ code: room });
      }
      const sessionId = typeof payload.sessionId === 'string' && SESSION_ID.test(payload.sessionId) ? payload.sessionId : null;
      if (!sessionId) return fail(400, 'Unknown session.');
      const sessionTitle = text(payload.sessionTitle, 80);
      await db`
        update rooms set session_id = ${sessionId}, session_title = ${sessionTitle},
          started_at = ${when(payload.startedAt, at)}
        where code = ${room}`;
      return ok({ code: room });
    }

    return fail(400, 'Unknown request.');
  }

  /** The Studio's Rooms tab: { action: 'list', before? } or { action: 'get', code }. */
  async function forAdmin(payload: Record<string, unknown>): Promise<Reply> {
    await ensureSchema();
    const db = sql!;
    if (payload.action === 'list') {
      const before = typeof payload.before === 'string' && !Number.isNaN(Date.parse(payload.before)) ? new Date(payload.before) : new Date(now() + 60_000);
      const rows = await db`
        select r.code, r.title, r.host_name, r.created_at, r.session_title, r.started_at, r.ended_at,
          (select count(*)::int from room_attendees a where a.code = r.code) as attendees
        from rooms r
        where r.created_at < ${before}
        order by r.created_at desc
        limit 50`;
      return ok({ rooms: rows });
    }
    if (payload.action === 'get') {
      const room = code(payload.code);
      if (!room) return fail(400, 'That isn’t a room code.');
      const [found] = await db`select * from rooms where code = ${room}`;
      if (!found) return fail(404, 'Unknown room.');
      const attendees = await db`
        select display_name, joined_at, left_at, (user_id = ${found.host_id ?? ''}) as is_host
        from room_attendees where code = ${room} order by joined_at`;
      const { host_id: _hostId, ...room_ } = found;
      return ok({ room: room_, attendees });
    }
    return fail(400, 'Unknown request.');
  }

  /**
   * Deleting an account: their attendance goes, and rooms they hosted keep the
   * other people's attendance but lose the host's name and id.
   */
  async function eraseUser(userId: string): Promise<void> {
    if (!sql) return;
    await ensureSchema();
    await sql`delete from room_attendees where user_id = ${userId}`;
    await sql`update rooms set host_id = null, host_name = null where host_id = ${userId}`;
  }

  /** Runs a handler, turning setup and database problems into readable answers. */
  async function safely(run: () => Promise<Reply>, detailed = false): Promise<Reply> {
    if (!sql) return fail(503, 'Room history isn’t set up yet: ROOMS_DATABASE_URL is missing from this deployment.');
    try {
      return await run();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'not-configured') return fail(503, 'Room history isn’t set up yet: Supabase keys are missing.');
      console.error('[rooms]', message);
      return fail(500, detailed ? `The rooms database answered: ${message}` : 'Something went wrong. Please try again.');
    }
  }

  return { whoIs, forUser, forAdmin, eraseUser, safely, configured: Boolean(sql), cachedSignIns: () => known.size };
}
