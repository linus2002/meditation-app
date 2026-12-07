/**
 * Voice recordings a reader makes for their soundscapes ("I am safe here"),
 * kept in IndexedDB on this phone only: never uploaded, never in a shared
 * recipe. One database per account (named like the other personal stores, see
 * lib/account-scope), and deleted with the account.
 */
import { personalKey, scopedKey } from '@/lib/account-scope';

const BASE = 'serenity.voice-clips';
const STORE = 'clips';

/** Longest recording: long enough for a few sentences, short enough to stay a cue. */
export const MAX_CLIP_SECONDS = 60;

export interface VoiceClip {
  id: string;
  blob: Blob;
  createdAt: number;
  /** Seconds. */
  duration: number;
}

function open(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open(personalKey(BASE));
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export function newClipId(): string {
  return `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function saveClip(clip: VoiceClip): Promise<void> {
  await run('readwrite', (store) => store.put(clip));
}

export async function loadClip(id: string): Promise<VoiceClip | null> {
  try {
    return ((await run('readonly', (store) => store.get(id))) as VoiceClip | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteClip(id: string): Promise<void> {
  try {
    await run('readwrite', (store) => store.delete(id));
  } catch {
    // Nothing kept, or storage blocked: nothing to delete.
  }
}

/** Erases every recording an account made, for deleting the account. */
export function deleteAccountClips(userId: string): void {
  try {
    indexedDB.deleteDatabase(scopedKey(BASE, `user:${userId}`));
  } catch {
    // IndexedDB unavailable: nothing was kept.
  }
}

/** The best audio format this browser can record in, or '' to let it choose. */
export function recordingMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}
