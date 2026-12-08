import { memberId } from '@/lib/cloud-sync';
import { getSupabase } from '@/lib/supabase/client';
import {
  EMPTY_STORE,
  MAX_RECENT,
  parseStore,
  pruneRemoved,
  type FavoriteMark,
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

function mergeRemoved(a: StudioStore['removed'], b: StudioStore['removed'], now: number): StudioStore['removed'] {
  return pruneRemoved([...a, ...b], now);
}

/**
 * Favourite sounds, merged per sound: every sound either phone lists, less
 * those whose latest mark (from either phone) is a removal. Sounds with no
 * mark (studios from older versions) are simply joined. On a tie, adding wins.
 */
export function mergeFavorites(
  mine: Pick<StudioStore, 'favoriteSounds' | 'favoriteMarks'>,
  theirs: Pick<StudioStore, 'favoriteSounds' | 'favoriteMarks'>,
): { favoriteSounds: string[]; favoriteMarks: FavoriteMark[] } {
  const marks = new Map<string, FavoriteMark>();
  for (const mark of [...(mine.favoriteMarks ?? []), ...(theirs.favoriteMarks ?? [])]) {
    const existing = marks.get(mark.id);
    if (!existing || mark.at > existing.at || (mark.at === existing.at && mark.on && !existing.on)) {
      marks.set(mark.id, mark);
    }
  }
  const favoriteSounds = [...new Set([...mine.favoriteSounds, ...theirs.favoriteSounds])].filter(
    (id) => marks.get(id)?.on !== false,
  );
  for (const mark of marks.values()) if (mark.on && !favoriteSounds.includes(mark.id)) favoriteSounds.push(mark.id);
  return { favoriteSounds, favoriteMarks: [...marks.values()] };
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
 * - Favourite sounds: per sound, its latest add or remove (mergeFavorites).
 * - Recently Played: every listen from both, less those cleared or dropped.
 * - Sound Journey: every finished day, with the earliest date it was finished.
 */
export function mergeStudioStores(mine: StudioStore, theirs: StudioStore, now: number = Date.now()): StudioStore {
  const removed = mergeRemoved(mine.removed, theirs.removed, now);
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

  const { favoriteSounds, favoriteMarks } = mergeFavorites(mine, theirs);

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
    ...(favoriteMarks.length > 0 ? { favoriteMarks } : {}),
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
    favoriteMarks: byId(store.favoriteMarks ?? []),
    journeyDone: [...store.journeyDone].sort((x, y) => x.day - y.day),
  };
}

// ---- The account's copy ---------------------------------------------------

const TABLE = 'studio_backups';

interface BackupRow {
  data: unknown;
  version: number;
}

/**
 * Set once the account answers that the backup table doesn't exist (its
 * migration hasn't been run): no more tries for the rest of this visit.
 */
let tableMissing = false;

/** Whether an error says the table isn't there, rather than a passing failure. */
export function isMissingTable(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /relation .* does not exist/i.test(message ?? '') ||
    /could not find the table/i.test(message ?? '')
  );
}

/** For tests: forget that the table was missing. */
export function resetStudioSync(): void {
  tableMissing = false;
}

/** What the account holds: its studio and version, an empty one at version 0, or null if it couldn't be read. */
async function readBackup(userId: string): Promise<{ store: StudioStore; version: number } | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data, error } = await client.from(TABLE).select('data,version').eq('user_id', userId).maybeSingle();
  if (error) {
    if (isMissingTable(error)) tableMissing = true;
    return null;
  }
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
    if (tableMissing) return 'skipped';
    const userId = await memberId();
    if (!userId || !getSupabase()) return 'skipped';

    // Two tries: if another phone writes between our read and write, read again and merge again.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remote = await readBackup(userId);
      if (tableMissing) return 'skipped';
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
