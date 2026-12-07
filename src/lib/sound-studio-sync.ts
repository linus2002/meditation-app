import { memberId } from '@/lib/cloud-sync';
import { getSupabase } from '@/lib/supabase/client';
import {
  EMPTY_STORE,
  MAX_RECENT,
  MAX_REMOVED,
  parseStore,
  type RecentPlay,
  type Soundscape,
  type StudioStore,
} from '@/lib/sound-studio';

/*
 * Sound Studio's backup in the reader's account
 * (supabase/migrations/…_studio_backup.sql): saved soundscapes, favourite
 * sounds, Recently Played and the Sound Journey, as one object per account.
 *
 * The phone stays the first copy, as with the practice history. A sync reads
 * the account's copy, merges it with the phone's, and writes back whichever
 * side was missing something, so two phones end up with the same studio.
 * Writes carry a version number, so two phones syncing at once can't
 * overwrite each other: the one that loses reads again and merges again.
 *
 * Voice recordings are not part of it. They stay on the phone that made
 * them (lib/voice-clips); elsewhere a soundscape that uses one plays without it.
 *
 * Every call fails quietly. Without keys, offline, signed out or on any
 * server error, the phone's copy stays the only one until the next try.
 */

// ---- Merging (pure) -------------------------------------------------------

function mergeRemoved(a: StudioStore['removed'], b: StudioStore['removed']): StudioStore['removed'] {
  const byId = new Map<string, number>();
  for (const { id, at } of [...a, ...b]) byId.set(id, Math.max(at, byId.get(id) ?? 0));
  return [...byId.entries()]
    .map(([id, at]) => ({ id, at }))
    .sort((x, y) => y.at - x.at)
    .slice(0, MAX_REMOVED);
}

function mergeSoundscape(mine: Soundscape, theirs: Soundscape): Soundscape {
  // The later edit wins; plays are counted on both phones, so keep the higher count.
  const newer = theirs.updatedAt > mine.updatedAt ? theirs : mine;
  const lastPlayed = Math.max(mine.lastPlayedAt ?? 0, theirs.lastPlayedAt ?? 0);
  return {
    ...newer,
    playCount: Math.max(mine.playCount, theirs.playCount),
    lastPlayedAt: lastPlayed > 0 ? lastPlayed : null,
  };
}

function mergeRecentPlay(mine: RecentPlay, theirs: RecentPlay): RecentPlay {
  const longer = theirs.seconds > mine.seconds ? theirs : mine;
  return { ...longer, status: mine.status === 'completed' || theirs.status === 'completed' ? 'completed' : longer.status };
}

/**
 * Two copies of a studio made one. `mine` is this phone's: where nothing
 * else decides, its order and its version are kept.
 *
 * - A soundscape is kept unless it was deleted after its last edit.
 * - Favourite sounds: the list changed last wins.
 * - Recently Played: every listen from both, less those cleared or dropped.
 * - Sound Journey: every finished day, with the earliest date it was finished.
 */
export function mergeStudioStores(mine: StudioStore, theirs: StudioStore): StudioStore {
  const removed = mergeRemoved(mine.removed, theirs.removed);
  const removedAt = new Map(removed.map(({ id, at }) => [id, at]));

  const theirById = new Map(theirs.soundscapes.map((item) => [item.id, item]));
  const mineIds = new Set(mine.soundscapes.map((item) => item.id));
  const soundscapes = [
    // New on the other phone: listed first, as a soundscape just made would be.
    ...theirs.soundscapes.filter((item) => !mineIds.has(item.id)),
    ...mine.soundscapes.map((item) => {
      const other = theirById.get(item.id);
      return other ? mergeSoundscape(item, other) : item;
    }),
  ].filter((item) => (removedAt.get(item.id) ?? -Infinity) < item.updatedAt);
  // A soundscape edited after it was deleted elsewhere is back: forget that removal.
  const kept = new Set(soundscapes.map((item) => item.id));
  const stillRemoved = removed.filter(({ id }) => !kept.has(id));

  const recentClearedAt = Math.max(mine.recentClearedAt, theirs.recentClearedAt);
  const recentById = new Map<string, RecentPlay>();
  for (const play of [...mine.recent, ...theirs.recent]) {
    const existing = recentById.get(play.id);
    recentById.set(play.id, existing ? mergeRecentPlay(existing, play) : play);
  }
  const recent = [...recentById.values()]
    .filter((play) => play.startedAt > recentClearedAt && !removedAt.has(play.id))
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_RECENT);

  const favoriteSounds =
    mine.favoritesChangedAt > theirs.favoritesChangedAt
      ? mine.favoriteSounds
      : theirs.favoritesChangedAt > mine.favoritesChangedAt
        ? theirs.favoriteSounds
        : [...new Set([...mine.favoriteSounds, ...theirs.favoriteSounds])];

  const journeyByDay = new Map<number, string>();
  for (const { day, date } of [...mine.journeyDone, ...theirs.journeyDone]) {
    const existing = journeyByDay.get(day);
    if (!existing || date < existing) journeyByDay.set(day, date);
  }
  const journeyDone = [...journeyByDay.entries()].map(([day, date]) => ({ day, date })).sort((a, b) => a.day - b.day);

  return {
    soundscapes,
    favoriteSounds,
    recent,
    journeyDone,
    removed: stillRemoved,
    favoritesChangedAt: Math.max(mine.favoritesChangedAt, theirs.favoritesChangedAt),
    recentClearedAt,
  };
}

/** Whether two copies hold the same studio, whatever order the merge put things in. */
export function sameStudio(a: StudioStore, b: StudioStore): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function canonical(store: StudioStore) {
  const byId = <T extends { id: string }>(items: T[]) => [...items].sort((x, y) => x.id.localeCompare(y.id));
  return {
    ...store,
    soundscapes: byId(store.soundscapes),
    recent: byId(store.recent),
    removed: byId(store.removed),
    favoriteSounds: [...store.favoriteSounds].sort(),
    journeyDone: [...store.journeyDone].sort((x, y) => x.day - y.day),
  };
}

// ---- The account's copy ---------------------------------------------------

const TABLE = 'studio_backups';

interface BackupRow {
  data: unknown;
  version: number;
}

/** What the account holds: its studio and version, an empty one at version 0, or null if it couldn't be read. */
async function readBackup(userId: string): Promise<{ store: StudioStore; version: number } | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data, error } = await client.from(TABLE).select('data,version').eq('user_id', userId).maybeSingle();
  if (error) return null;
  const row = data as BackupRow | null;
  if (!row) return { store: EMPTY_STORE, version: 0 };
  return { store: parseStore(JSON.stringify(row.data)), version: row.version };
}

/** Writes over version `version`, or creates the backup at 0. False when another phone wrote first. */
async function writeBackup(userId: string, store: StudioStore, version: number): Promise<boolean> {
  const client = getSupabase();
  if (!client) return false;
  const updated_at = new Date().toISOString();
  if (version === 0) {
    const { error } = await client.from(TABLE).insert({ user_id: userId, data: store, version: 1, updated_at });
    return !error;
  }
  const { data, error } = await client
    .from(TABLE)
    .update({ data: store, version: version + 1, updated_at })
    .eq('user_id', userId)
    .eq('version', version)
    .select('version');
  return !error && Array.isArray(data) && data.length === 1;
}

export type StudioSyncResult = 'synced' | 'skipped' | 'failed';

/**
 * Brings this phone and the account level. `readLocal` is read only once the
 * account has answered, so nothing saved while waiting is left out, and
 * `writeLocal` is given the merged studio when the account added anything.
 */
export async function syncStudio(
  readLocal: () => StudioStore,
  writeLocal: (store: StudioStore) => void,
): Promise<StudioSyncResult> {
  try {
    const userId = await memberId();
    if (!userId || !getSupabase()) return 'skipped';

    // Two tries: if another phone writes between our read and write, read again and merge again.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remote = await readBackup(userId);
      // The account can change while waiting; then this answer is someone else's.
      if (!remote || (await memberId()) !== userId) return 'failed';

      const local = readLocal();
      const merged = mergeStudioStores(local, remote.store);
      if (!sameStudio(merged, local)) writeLocal(merged);
      // Nothing new for the account, or nothing at all yet: no need to write.
      if (sameStudio(merged, remote.store)) return 'synced';
      if (await writeBackup(userId, merged, remote.version)) return 'synced';
    }
    return 'failed';
  } catch {
    return 'failed';
  }
}

/*
 * Changes are sent a few seconds after they're made, so a run of slider moves
 * or a rename goes up as one write, and straight away when the app goes to
 * the background.
 */
const PUSH_DELAY_MS = 5_000;
let timer: ReturnType<typeof setTimeout> | null = null;
let pending: { read: () => StudioStore; write: (store: StudioStore) => void } | null = null;
let running: Promise<StudioSyncResult> | null = null;
let listening = false;

function flush() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const job = pending;
  if (!job) return;
  // One sync at a time; a change made during one is sent by the next.
  if (running) {
    timer = setTimeout(flush, PUSH_DELAY_MS);
    return;
  }
  pending = null;
  running = syncStudio(job.read, job.write).finally(() => {
    running = null;
  });
}

/** Sends this phone's studio to the account shortly. Safe to call on every change. */
export function scheduleStudioBackup(read: () => StudioStore, write: (store: StudioStore) => void): void {
  if (typeof window === 'undefined') return;
  pending = { read, write };
  if (timer === null) timer = setTimeout(flush, PUSH_DELAY_MS);
  if (!listening) {
    listening = true;
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }
}
