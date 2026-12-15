import { isThisReader } from '@/lib/account-scope';
import { getSupabase } from '@/lib/supabase/client';
import { isDeviceOnly, onResumeChange, RESUME_TTL_MS, type ResumeEntry, type ResumeMap } from '@/lib/resume';
import type { SessionRecord } from '@/types';

/*
 * Keeps a signed-in reader's practice in their account
 * (supabase/migrations/…_practice_sync.sql): every sitting, and the place each
 * session was left. The phone is always written first, so the app works the
 * same offline; this follows behind, and a full sync on sign-in and on each
 * launch sends up anything that missed the network and brings down what
 * another phone added.
 *
 * Every call fails quietly. Without keys, offline, signed out, or on any
 * server error, the phone's copy simply stays the only one for now.
 */

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
const KEY_PATTERN = /^[a-z0-9][a-z0-9:-]{0,119}$/;

/**
 * The signed-in account's id, or null for a guest, an anonymous account, or
 * an account this page does not belong to.
 */
export async function memberId(): Promise<string | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  const user = data.session?.user;
  return user && !user.is_anonymous && user.email && isThisReader(user) ? user.id : null;
}

// ---- Sittings -------------------------------------------------------------

interface SessionRow {
  user_id: string;
  id: string;
  meditation_id: string;
  day: string;
  seconds: number;
  completed: boolean;
  started_at: string;
}

function toRow(userId: string, record: SessionRecord): SessionRow | null {
  if (!ID_PATTERN.test(record.meditationId)) return null;
  return {
    user_id: userId,
    id: record.id,
    meditation_id: record.meditationId,
    day: record.date,
    seconds: Math.max(0, Math.min(86400, Math.round(record.seconds))),
    completed: record.completed,
    started_at: new Date(record.startedAt).toISOString(),
  };
}

function fromRow(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    meditationId: row.meditation_id,
    date: row.day,
    seconds: row.seconds,
    completed: row.completed,
    startedAt: new Date(row.started_at).getTime(),
  };
}

async function upsertSessions(userId: string, records: SessionRecord[]): Promise<void> {
  const client = getSupabase();
  if (!client || records.length === 0) return;
  const rows = records.map((record) => toRow(userId, record)).filter((row) => row !== null);
  for (let i = 0; i < rows.length; i += 500) {
    await client
      .from('practice_sessions')
      .upsert(
        rows.slice(i, i + 500).map((row) => ({ ...row, updated_at: new Date().toISOString() })),
        { onConflict: 'user_id,id' },
      );
  }
}

/** Sends one sitting up, as it is recorded. */
export async function pushSession(record: SessionRecord): Promise<void> {
  try {
    const userId = await memberId();
    if (userId) await upsertSessions(userId, [record]);
  } catch {
    // The full sync on next launch sends it again.
  }
}

/**
 * The same sitting can exist on both sides: keep the longer one, and once
 * either side saw it to the end it stays finished.
 */
export function mergeSessionLists(local: SessionRecord[], remote: SessionRecord[]): SessionRecord[] {
  const byId = new Map<string, SessionRecord>();
  for (const record of [...local, ...remote]) {
    const existing = byId.get(record.id);
    if (!existing) {
      byId.set(record.id, record);
      continue;
    }
    byId.set(record.id, {
      ...(record.seconds > existing.seconds ? record : existing),
      completed: existing.completed || record.completed,
    });
  }
  return [...byId.values()].sort((a, b) => b.startedAt - a.startedAt);
}

/** Sittings on this phone the account lacks, or holds a shorter copy of. */
export function sessionsToSend(local: SessionRecord[], remote: SessionRecord[]): SessionRecord[] {
  const remoteById = new Map(remote.map((record) => [record.id, record]));
  return local.filter((record) => {
    const theirs = remoteById.get(record.id);
    return !theirs || theirs.seconds < record.seconds || (record.completed && !theirs.completed);
  });
}

/** PostgREST answers at most this many rows at a time, whatever the query asks for. */
export const PAGE_SIZE = 1000;
/** The most sittings brought down from the account. */
export const MAX_SESSIONS = 2000;

/**
 * Reads rows a page at a time (`fetchPage(from, to)`, both inclusive, as
 * PostgREST's range) until a short page or `max` rows. Null on any error,
 * so a half-read list is never taken for the whole one.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  max: number,
  pageSize: number = PAGE_SIZE,
): Promise<T[] | null> {
  const rows: T[] = [];
  while (rows.length < max) {
    const from = rows.length;
    const to = Math.min(from + pageSize, max) - 1;
    const { data, error } = await fetchPage(from, to);
    if (error || !Array.isArray(data)) return null;
    rows.push(...data);
    if (data.length < to - from + 1) break;
  }
  return rows.slice(0, max);
}

/**
 * Brings the account and this phone level. Returns the merged list for the
 * phone to fold in, or null when there was nothing to sync with.
 *
 * `readLocal` is read once the account answers: a sitting saved while waiting
 * would otherwise be left out, or sent up over its own newer copy.
 */
export async function syncSessions(readLocal: () => SessionRecord[]): Promise<SessionRecord[] | null> {
  try {
    const client = getSupabase();
    const userId = await memberId();
    if (!client || !userId) return null;

    // Newest first; `id` breaks ties so pages never overlap or skip a row.
    const data = await fetchAllPages<SessionRow>(
      (from, to) =>
        client
          .from('practice_sessions')
          .select('user_id,id,meditation_id,day,seconds,completed,started_at')
          .order('started_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      MAX_SESSIONS,
    );
    // The session can change during the request; then this answer is someone else's.
    if (!data || (await memberId()) !== userId) return null;
    const remote = data.map(fromRow);
    const local = readLocal();

    await upsertSessions(userId, sessionsToSend(local, remote));
    // Not trimmed here: the provider trims, and counts what it lets go (lib/session-store).
    return mergeSessionLists(local, remote);
  } catch {
    return null;
  }
}

// ---- Places left part-way ---------------------------------------------------

/*
 * A place cleared on a phone (finished, or started over) is kept in the
 * account as a marker, position 0 with `cleared_at` set, rather than deleted:
 * a deleted row would come back from another phone that still had it. Before
 * the column exists (supabase/migrations/…_resume_cleared_at.sql) markers are
 * sent as deletions, as before.
 */
let clearedColumn: boolean | null = null;

interface ResumeRow {
  user_id: string;
  item_key: string;
  position: number;
  saved_at: string;
  cleared_at?: string | null;
}

export function resumeRow(userId: string, key: string, entry: ResumeEntry): ResumeRow | null {
  if (isDeviceOnly(key) || !KEY_PATTERN.test(key)) return null;
  const savedAt = new Date(entry.savedAt).toISOString();
  return {
    user_id: userId,
    item_key: key,
    position: entry.cleared ? 0 : Math.max(0, Math.floor(entry.seconds)),
    saved_at: savedAt,
    cleared_at: entry.cleared ? savedAt : null,
  };
}

/** A stored row as this phone keeps it: a place, or a cleared marker. */
export function fromResumeRow(row: { position: number; saved_at: string; cleared_at?: string | null }): ResumeEntry {
  const savedAt = new Date(row.saved_at).getTime();
  return row.cleared_at ? { seconds: 0, savedAt, cleared: true } : { seconds: row.position, savedAt };
}

/** The error PostgREST gives when a column (here cleared_at) is not in the table. */
function missingColumn(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return code === 'PGRST204' || code === '42703' || /cleared_at/.test(message ?? '');
}

async function upsertResume(userId: string, entries: ResumeMap): Promise<void> {
  const client = getSupabase();
  if (!client) return;
  const rows = Object.entries(entries)
    .map(([key, entry]) => resumeRow(userId, key, entry))
    .filter((row) => row !== null);
  if (rows.length === 0) return;
  if (clearedColumn !== false) {
    const { error } = await client.from('resume_points').upsert(rows, { onConflict: 'user_id,item_key' });
    if (!error) {
      clearedColumn = true;
      return;
    }
    if (!missingColumn(error)) return;
    clearedColumn = false;
  }
  // The account has no cleared_at yet: places as before, markers as deletions.
  const places = rows.filter((row) => !row.cleared_at).map(({ cleared_at: _cleared, ...row }) => row);
  const cleared = rows.filter((row) => row.cleared_at).map((row) => row.item_key);
  if (places.length > 0) await client.from('resume_points').upsert(places, { onConflict: 'user_id,item_key' });
  if (cleared.length > 0) await client.from('resume_points').delete().in('item_key', cleared);
}

/** The most places an account can hold (supabase/migrations/…_storage_limits.sql). */
const MAX_RESUME_ROWS = 2000;

/**
 * All places kept in the account, cleared markers included. Read a page at a
 * time, since PostgREST answers at most 1,000 rows at once; and rows past
 * RESUME_TTL_MS are deleted on the way, as nothing would ever use them. Left
 * there, they would fill the account's allowance until new places failed.
 */
export async function fetchResume(): Promise<ResumeMap | null> {
  try {
    const client = getSupabase();
    const userId = await memberId();
    if (!client || !userId) return null;
    const staleBefore = new Date(Date.now() - RESUME_TTL_MS).toISOString();
    // Best effort: a failed prune leaves the rows for the next sync.
    await client.from('resume_points').delete().eq('user_id', userId).lt('saved_at', staleBefore);
    // `*`: cleared_at only exists once its migration has run. Newest first, `item_key` to keep pages apart.
    const data = await fetchAllPages<ResumeRow>(
      (from, to) =>
        client
          .from('resume_points')
          .select('*')
          .order('saved_at', { ascending: false })
          .order('item_key', { ascending: true })
          .range(from, to),
      MAX_RESUME_ROWS,
    );
    if (!data || (await memberId()) !== userId) return null;
    const map: ResumeMap = {};
    for (const row of data) map[row.item_key] = fromResumeRow(row);
    return map;
  } catch {
    return null;
  }
}

/** Sends places newer on this phone up to the account. */
export async function pushResume(entries: ResumeMap): Promise<void> {
  try {
    const userId = await memberId();
    if (userId) await upsertResume(userId, entries);
  } catch {
    // Sent again by the next full sync.
  }
}

/*
 * A player saves its place every few seconds while playing. The account only
 * needs the latest, so writes for each session are held back and sent at most
 * every 20 seconds, and straight away when the app goes to the background.
 */
const RESUME_PUSH_INTERVAL_MS = 20_000;
const pending: ResumeMap = {};
const lastSent = new Map<string, number>();
let timer: number | null = null;

function flush() {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  const batch = { ...pending };
  for (const key of Object.keys(pending)) {
    delete pending[key];
    lastSent.set(key, Date.now());
  }
  if (Object.keys(batch).length > 0) void pushResume(batch);
}


let watching = false;

/** Starts sending place changes to the account. Safe to call repeatedly. */
export function watchResumeChanges(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  onResumeChange({
    saved: (key, entry) => {
      pending[key] = entry;
      const since = Date.now() - (lastSent.get(key) ?? 0);
      if (since >= RESUME_PUSH_INTERVAL_MS) flush();
      else if (timer === null) timer = window.setTimeout(flush, RESUME_PUSH_INTERVAL_MS - since);
    },
    cleared: (key, marker) => {
      // Sent straight away: the marker must reach the account before another
      // phone's older place can be pushed back up.
      delete pending[key];
      void pushResume({ [key]: marker });
    },
  });
  const onHidden = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onHidden);
}
