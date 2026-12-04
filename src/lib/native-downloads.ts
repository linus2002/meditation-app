/**
 * Saving sessions for offline play inside the Android/iOS app.
 *
 * On the web, the service worker keeps a saved session's page, code, artwork
 * and recording (lib/offline-downloads). The native app has no worker and needs
 * none for the first three: its pages and code ship inside it, and artwork is
 * kept by the WebView once seen. What it lacked was the recording, which
 * streams from Sanity's CDN. Here it is kept in the WebView's Cache Storage
 * (the app runs at https://localhost, a secure context, and the CDN allows that
 * origin), and the player plays that copy through a blob URL when there is one.
 *
 * The truth is the cache itself: an index stored beside the recordings says
 * which sessions are saved and what each cost, so the two cannot drift apart.
 */

export const NATIVE_CACHE = 'serenity-recordings-v1';
const INDEX_KEY = '/__serenity/saved-recordings.json';

export interface NativeEntry {
  /** The recording, or null for a session that has none (it plays from sound made on the phone). */
  url: string | null;
  bytes: number;
  savedAt: number;
}

export interface NativeIndex {
  sessions: Record<string, NativeEntry>;
}

export const emptyIndex = (): NativeIndex => ({ sessions: {} });

/* ------------------------------------------------------------------ *
 * The bookkeeping, kept pure for tests
 * ------------------------------------------------------------------ */

export function withSaved(index: NativeIndex, id: string, entry: NativeEntry): NativeIndex {
  return { sessions: { ...index.sessions, [id]: entry } };
}

/** The index without `id`, and the recordings no other saved session still uses. */
export function withoutSaved(index: NativeIndex, id: string): { index: NativeIndex; unused: string[] } {
  const removed = index.sessions[id];
  if (!removed) return { index, unused: [] };
  const sessions = { ...index.sessions };
  delete sessions[id];
  const stillUsed = Object.values(sessions).some((entry) => entry.url === removed.url);
  return { index: { sessions }, unused: removed.url && !stillUsed ? [removed.url] : [] };
}

/** What the Downloads screen shows: each session, and the space on the phone, shared files counted once. */
export function statusOf(index: NativeIndex): { sessions: { id: string; bytes: number; savedAt: number }[]; bytes: number } {
  const sessions = Object.entries(index.sessions)
    .map(([id, entry]) => ({ id, bytes: entry.bytes, savedAt: entry.savedAt }))
    .sort((a, b) => b.savedAt - a.savedAt);
  const perFile = new Map<string, number>();
  for (const entry of Object.values(index.sessions)) if (entry.url) perFile.set(entry.url, entry.bytes);
  let bytes = 0;
  for (const size of perFile.values()) bytes += size;
  return { sessions, bytes };
}

/** The recording among the addresses a save is handed: a file on Sanity's CDN, not artwork. */
export function recordingIn(media: string[]): string | null {
  return media.find((url) => /^https:\/\/cdn\.sanity\.io\/files\//.test(url)) ?? null;
}

/* ------------------------------------------------------------------ *
 * The cache
 * ------------------------------------------------------------------ */

export function nativeCacheAvailable(): boolean {
  return typeof window !== 'undefined' && 'caches' in window;
}

async function readIndex(cache: Cache): Promise<NativeIndex> {
  try {
    const response = await cache.match(INDEX_KEY);
    if (!response) return emptyIndex();
    const value = (await response.json()) as NativeIndex;
    return value && typeof value.sessions === 'object' ? value : emptyIndex();
  } catch {
    return emptyIndex();
  }
}

async function writeIndex(cache: Cache, index: NativeIndex): Promise<void> {
  await cache.put(INDEX_KEY, new Response(JSON.stringify(index), { headers: { 'Content-Type': 'application/json' } }));
}

/** Room for `bytes` more, when the WebView will say; otherwise assume there is. */
async function hasRoomFor(bytes: number): Promise<boolean> {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (!quota) return true;
    return quota - (usage ?? 0) > bytes * 1.1;
  } catch {
    return true;
  }
}

/**
 * Saves a session: its recording, when it has one, fetched whole and kept.
 * Fails rather than claim a copy that won't play.
 */
export async function saveNative(id: string, media: string[]): Promise<void> {
  const cache = await caches.open(NATIVE_CACHE);
  const url = recordingIn(media);
  let bytes = 0;

  if (url) {
    const kept = await cache.match(url);
    if (kept) {
      bytes = Number(kept.headers.get('Content-Length')) || (await kept.clone().blob()).size;
    } else {
      let response: Response;
      try {
        response = await fetch(url, { mode: 'cors', cache: 'no-store' });
      } catch {
        throw new Error('Couldn’t download it. Check your connection and try again.');
      }
      if (!response.ok) throw new Error('Couldn’t download it. Try again in a moment.');
      const expected = Number(response.headers.get('Content-Length')) || 0;
      if (expected && !(await hasRoomFor(expected))) {
        throw new Error('Not enough space on your phone to save this one.');
      }
      const blob = await response.blob();
      if (expected && blob.size !== expected) throw new Error('The download was cut short. Try again.');
      bytes = blob.size;
      await cache.put(
        url,
        new Response(blob, {
          headers: {
            'Content-Type': response.headers.get('Content-Type') ?? 'audio/mpeg',
            'Content-Length': String(bytes),
          },
        }),
      );
    }
  }

  const index = await readIndex(cache);
  await writeIndex(cache, withSaved(index, id, { url, bytes, savedAt: Date.now() }));
}

export async function removeNative(id: string): Promise<void> {
  const cache = await caches.open(NATIVE_CACHE);
  const { index, unused } = withoutSaved(await readIndex(cache), id);
  for (const url of unused) await cache.delete(url);
  await writeIndex(cache, index);
}

export async function nativeStatus() {
  if (!nativeCacheAvailable()) return statusOf(emptyIndex());
  return statusOf(await readIndex(await caches.open(NATIVE_CACHE)));
}

/**
 * A playable address for a saved recording: a blob URL the caller must revoke,
 * or null when it isn't saved here. Blob URLs answer the byte-range requests an
 * audio element makes, so seeking works offline too.
 */
export async function savedRecordingUrl(url: string): Promise<string | null> {
  if (!nativeCacheAvailable()) return null;
  try {
    const cache = await caches.open(NATIVE_CACHE);
    const response = await cache.match(url);
    if (!response) return null;
    return URL.createObjectURL(await response.blob());
  } catch {
    return null;
  }
}
