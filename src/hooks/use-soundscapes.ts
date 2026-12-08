'use client';

import * as React from 'react';

import { journeyDayOf } from '@/data/sound-journey';
import { personalKey } from '@/lib/account-scope';
import { toDateKey } from '@/lib/date';
import { scheduleStudioBackup, syncStudio, type StudioSyncResult } from '@/lib/sound-studio-sync';
import {
  applyDraft,
  createSoundscape,
  draftFromSoundscape,
  duplicateSoundscape,
  EMPTY_STORE,
  isStudioRecordId,
  parseStore,
  pruneRemoved,
  soundscapeIdOfRecord,
  withRecent,
  type RecentPlay,
  type Soundscape,
  type SoundscapeDraft,
  type StudioStore,
} from '@/lib/sound-studio';

/**
 * The reader's Sound Studio, kept on this device under their own account's
 * key: saved soundscapes, favourite sounds and what they played recently. One
 * shared store, so the studio, the mixer and the history all update together
 * the moment one of them changes it (and another tab's changes come through).
 *
 * Everything goes through `save`, and a member's studio is backed up to
 * their account a few seconds after each change (lib/sound-studio-sync), so
 * it follows them to another phone.
 */

const STORAGE_KEY = 'serenity.soundstudio.v1';

let cache: StudioStore | null = null;
const listeners = new Set<() => void>();

function load(): StudioStore {
  if (cache) return cache;
  try {
    cache = parseStore(window.localStorage.getItem(personalKey(STORAGE_KEY)));
  } catch {
    cache = EMPTY_STORE;
  }
  return cache;
}

function save(next: StudioStore, fromBackup = false) {
  cache = next;
  try {
    window.localStorage.setItem(personalKey(STORAGE_KEY), JSON.stringify(next));
  } catch {
    // Kept for this visit even if storage is blocked or full.
  }
  listeners.forEach((listener) => listener());
  // What the backup just brought down is already in the account.
  if (!fromBackup) scheduleStudioBackup(load, saveFromBackup);
}

function saveFromBackup(next: StudioStore) {
  save(next, true);
}

/** Notes that something was removed, so the backup doesn't bring it back from another phone. */
function withRemoval(store: StudioStore, id: string, now: number): StudioStore['removed'] {
  // Kept for months (REMOVED_TTL_MS), so a phone away that long still learns of it.
  return pruneRemoved([{ id, at: now }, ...store.removed.filter((entry) => entry.id !== id)], now);
}

/** Brings this phone's studio and the account's backup level. On launch and on signing in. */
export function syncStudioWithAccount(): Promise<StudioSyncResult> {
  return syncStudio(load, saveFromBackup);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== personalKey(STORAGE_KEY)) return;
    cache = null;
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function change(edit: (store: StudioStore, now: number) => StudioStore) {
  save(edit(load(), Date.now()));
}

function editSoundscape(id: string, edit: (soundscape: Soundscape, now: number) => Soundscape) {
  change((store, now) => ({
    ...store,
    soundscapes: store.soundscapes.map((item) => (item.id === id ? edit(item, now) : item)),
  }));
}

export function newSoundscapeId(): string {
  return `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** A saved soundscape, read outside React (the practice history names them). */
export function findSavedSoundscape(id: string): Soundscape | undefined {
  if (typeof window === 'undefined') return undefined;
  return load().soundscapes.find((item) => item.id === id);
}

/**
 * How the practice history names a Sound Studio session: the saved
 * soundscape's name, or "Sound Studio" for one never saved or since deleted.
 * Null for anything that isn't a studio session.
 */
export function studioSessionTitle(recordId: string): string | null {
  if (!isStudioRecordId(recordId)) return null;
  const savedId = soundscapeIdOfRecord(recordId);
  const saved = savedId ? findSavedSoundscape(savedId) : undefined;
  return saved ? `${saved.name} · Sound Studio` : 'Sound Studio';
}

/** Every saved soundscape, read outside React (the calendar lists them). */
export function savedSoundscapes(): Soundscape[] {
  if (typeof window === 'undefined') return [];
  return load().soundscapes;
}

/** Notes a listen in Recently Played, and on the saved soundscape it was. */
export function recordStudioPlay(play: RecentPlay) {
  const journeyDay = play.status === 'completed' ? journeyDayOf(play.presetId) : null;
  change((store) => ({
    ...store,
    recent: withRecent(store.recent, play),
    // Finishing a Sound Journey day's session completes the day.
    journeyDone:
      journeyDay !== null && !store.journeyDone.some((entry) => entry.day === journeyDay)
        ? [...store.journeyDone, { day: journeyDay, date: toDateKey(new Date(play.startedAt)) }]
        : store.journeyDone,
    soundscapes: play.soundscapeId
      ? store.soundscapes.map((item) =>
          item.id === play.soundscapeId
            ? {
                ...item,
                // One listen counts once, however many times it is saved along the way.
                playCount: store.recent.some((entry) => entry.id === play.id) ? item.playCount : item.playCount + 1,
                lastPlayedAt: play.startedAt,
              }
            : item,
        )
      : store.soundscapes,
  }));
}

/** Drops a listen from Recently Played: one stopped as soon as it began. */
export function forgetStudioPlay(id: string) {
  change((store, now) =>
    store.recent.some((entry) => entry.id === id)
      ? { ...store, recent: store.recent.filter((entry) => entry.id !== id), removed: withRemoval(store, id, now) }
      : store,
  );
}

export interface SoundscapesApi extends StudioStore {
  /** False until read from storage, so screens can avoid flashing "nothing saved". */
  ready: boolean;
  get: (id: string) => Soundscape | undefined;
  /** Saves the draft as a new soundscape. */
  create: (draft: SoundscapeDraft) => Soundscape;
  /** Writes the draft over the saved soundscape it came from. */
  update: (id: string, draft: SoundscapeDraft) => void;
  rename: (id: string, name: string) => void;
  duplicate: (id: string) => Soundscape | undefined;
  remove: (id: string) => void;
  /** Puts a deleted soundscape back where it was. */
  restore: (soundscape: Soundscape, index: number) => void;
  toggleFavorite: (id: string) => void;
  toggleFavoriteSound: (soundId: string) => void;
  clearRecent: () => void;
}

export function useSoundscapes(): SoundscapesApi {
  const store = React.useSyncExternalStore(subscribe, load, () => EMPTY_STORE);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => setReady(true), []);

  return React.useMemo<SoundscapesApi>(
    () => ({
      ...store,
      ready,
      get: (id) => store.soundscapes.find((item) => item.id === id),
      create: (draft) => {
        const soundscape = createSoundscape(draft, newSoundscapeId(), Date.now());
        change((current) => ({ ...current, soundscapes: [soundscape, ...current.soundscapes] }));
        return soundscape;
      },
      update: (id, draft) => editSoundscape(id, (item, now) => applyDraft(item, draft, now)),
      rename: (id, name) =>
        editSoundscape(id, (item, now) => applyDraft(item, { ...draftFromSoundscape(item), name }, now)),
      duplicate: (id) => {
        const original = load().soundscapes.find((item) => item.id === id);
        if (!original) return undefined;
        const copy = duplicateSoundscape(original, newSoundscapeId(), Date.now());
        change((current) => {
          const at = current.soundscapes.findIndex((item) => item.id === id);
          const soundscapes = [...current.soundscapes];
          soundscapes.splice(at + 1, 0, copy);
          return { ...current, soundscapes };
        });
        return copy;
      },
      remove: (id) =>
        change((current, now) => ({
          ...current,
          soundscapes: current.soundscapes.filter((item) => item.id !== id),
          removed: withRemoval(current, id, now),
        })),
      restore: (soundscape, index) =>
        change((current, now) => {
          if (current.soundscapes.some((item) => item.id === soundscape.id)) return current;
          const soundscapes = [...current.soundscapes];
          // Edited after its removal, so the backup keeps it rather than the deletion.
          soundscapes.splice(Math.min(Math.max(0, index), soundscapes.length), 0, { ...soundscape, updatedAt: now });
          return { ...current, soundscapes, removed: current.removed.filter((entry) => entry.id !== soundscape.id) };
        }),
      // Dated like any edit, so the backup knows which phone's choice is the latest.
      toggleFavorite: (id) => editSoundscape(id, (item, now) => ({ ...item, favorite: !item.favorite, updatedAt: now })),
      // Marked per sound, so the backup merges each sound's latest choice
      // rather than one phone's whole list replacing the other's.
      toggleFavoriteSound: (soundId) =>
        change((current, now) => {
          const on = !current.favoriteSounds.includes(soundId);
          return {
            ...current,
            favoriteSounds: on
              ? [...current.favoriteSounds, soundId]
              : current.favoriteSounds.filter((id) => id !== soundId),
            favoritesChangedAt: now,
            favoriteMarks: [
              ...(current.favoriteMarks ?? []).filter((mark) => mark.id !== soundId),
              { id: soundId, on, at: now },
            ],
          };
        }),
      clearRecent: () => change((current, now) => ({ ...current, recent: [], recentClearedAt: now })),
    }),
    [store, ready],
  );
}
