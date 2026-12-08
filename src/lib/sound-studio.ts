/**
 * Sound Studio: soundscapes a reader builds by layering sounds from the
 * library, each at its own level, with a length and fades of their own.
 *
 * Pure functions only, so the rules are tested directly. The store lives in
 * `hooks/use-soundscapes`, the live mix and session in
 * `providers/sound-studio-provider`, and the sounds in `data/sound-library`.
 */
import { getStudioSound, MUSIC_SOUND_ID } from '@/data/sound-library';
import { cleanMusic, defaultMusic, musicLabel, getMusicStyle, type MusicSettings } from '@/lib/music-composer';
import { cleanExtras, DEFAULT_EXTRAS, type StudioExtras } from '@/lib/sound-studio-extras';

/** Most layers in one soundscape: past this a mix muddies, and phones work hard. */
export const MAX_LAYERS = 8;
export const MAX_NAME = 40;
export const MAX_DESCRIPTION = 140;

/** One-tap lengths, in minutes. */
export const DURATION_PRESETS = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const;
/** Bounds for a typed-in length, in minutes: up to four hours. */
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 240;

export const FADE_IN_OPTIONS = [0, 5, 15, 30, 60] as const;
export const FADE_OUT_OPTIONS = [0, 15, 30, 60, 120] as const;

/**
 * `timed` is a session with an end; `continuous` plays until stopped; `sleep`
 * is a timer for drifting off: it fades away and stops without a bell, and is
 * not counted as meditation time.
 */
export type PlaybackMode = 'timed' | 'continuous' | 'sleep';

export interface PlaybackSettings {
  mode: PlaybackMode;
  durationMinutes: number;
  fadeInSeconds: number;
  fadeOutSeconds: number;
  /** Stop every layer when the time is up. Off, the session ends but the sound plays on. */
  autoStop: boolean;
  /** A soft bell when a timed session finishes. */
  endBell: boolean;
}

export const DEFAULT_SETTINGS: PlaybackSettings = {
  mode: 'timed',
  durationMinutes: 15,
  fadeInSeconds: 15,
  fadeOutSeconds: 30,
  autoStop: true,
  endBell: true,
};

/** What switching to the sleep timer starts from: a long, unhurried fade. */
export const SLEEP_SETTINGS: Pick<PlaybackSettings, 'durationMinutes' | 'fadeInSeconds' | 'fadeOutSeconds'> = {
  durationMinutes: 45,
  fadeInSeconds: 30,
  fadeOutSeconds: 120,
};

export interface StudioLayer {
  /** A sound from the library; one layer per sound. */
  soundId: string;
  /** 0-1, the slider. */
  volume: number;
  muted: boolean;
  /** The composition, for the composed-music layer only. */
  music?: MusicSettings;
  /** Where it sits between the ears: -1 left, 0 centre, 1 right. Centre when absent. */
  pan?: number;
}

export function isMusicLayer(layer: Pick<StudioLayer, 'soundId'>): boolean {
  return layer.soundId === MUSIC_SOUND_ID;
}

/** A layer's display name: the library name, or the composed music's style. */
export function layerName(layer: StudioLayer): string {
  if (isMusicLayer(layer)) return `${getMusicStyle(cleanMusic(layer.music).style).name} music`;
  return getStudioSound(layer.soundId)?.name ?? 'Sound';
}

/** The line under a layer's name: its category, or for music its key and tuning. */
export function layerDetail(layer: StudioLayer): string | null {
  return isMusicLayer(layer) ? musicLabel(cleanMusic(layer.music)).split(' · ').slice(1).join(' · ') : null;
}

/** What the mixer works on: a saved soundscape, a preset or a new one. */
export interface SoundscapeDraft {
  name: string;
  description: string;
  layers: StudioLayer[];
  /** The soundscape's own master, 0-1. */
  master: number;
  settings: PlaybackSettings;
  /** Journey, breathing, bells, voice, space and scene. */
  extras: StudioExtras;
  /** The saved soundscape this edits, if it has been saved. */
  savedId: string | null;
  /** The preset it began from, if any. */
  presetId: string | null;
}

export interface Soundscape {
  id: string;
  name: string;
  description: string;
  layers: StudioLayer[];
  master: number;
  settings: PlaybackSettings;
  extras: StudioExtras;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
  playCount: number;
  lastPlayedAt: number | null;
}

/** One listen, newest first in the Recently Played list. */
export interface RecentPlay {
  id: string;
  /** The saved soundscape, if it was one. */
  soundscapeId: string | null;
  presetId: string | null;
  name: string;
  layers: StudioLayer[];
  master: number;
  settings: PlaybackSettings;
  extras: StudioExtras;
  startedAt: number;
  /** Seconds actually heard, pauses left out. */
  seconds: number;
  status: 'completed' | 'interrupted';
}

export interface StudioStore {
  soundscapes: Soundscape[];
  favoriteSounds: string[];
  recent: RecentPlay[];
  /** Sound Journey days finished, and the local date of each. */
  journeyDone: { day: number; date: string }[];
  /*
   * What the account backup (lib/sound-studio-sync) needs to merge two phones
   * without bringing back what one of them removed.
   */
  /** Soundscapes deleted and listens dropped, by id, with when. */
  removed: { id: string; at: number }[];
  /**
   * When the favourite sounds were last changed. Older app versions merge by
   * it (the later list wins); this one uses `favoriteMarks`.
   */
  favoritesChangedAt: number;
  /**
   * Each favourite sound's last add or remove, and when, so two phones merge
   * per sound rather than one whole list replacing the other. Absent in
   * studios saved by older versions; sounds without a mark merge as a union.
   */
  favoriteMarks?: FavoriteMark[];
  /** When Recently Played was last cleared; older listens stay cleared. */
  recentClearedAt: number;
}

export interface FavoriteMark {
  id: string;
  on: boolean;
  at: number;
}

export const EMPTY_STORE: StudioStore = {
  soundscapes: [],
  favoriteSounds: [],
  recent: [],
  journeyDone: [],
  removed: [],
  favoritesChangedAt: 0,
  recentClearedAt: 0,
};
export const MAX_RECENT = 20;
/**
 * Removals remembered for the backup, newest first. Kept by age, so a phone
 * that was away for months still learns what was deleted; the count is only a
 * generous safety cap.
 */
export const MAX_REMOVED = 5000;
export const REMOVED_TTL_MS = 180 * 24 * 60 * 60 * 1000;

/** Removals younger than REMOVED_TTL_MS, one per id (the latest), newest first, within MAX_REMOVED. */
export function pruneRemoved(removed: StudioStore['removed'], now: number): StudioStore['removed'] {
  const byId = new Map<string, number>();
  for (const { id, at } of removed) {
    if (now - at > REMOVED_TTL_MS) continue;
    byId.set(id, Math.max(at, byId.get(id) ?? -Infinity));
  }
  return [...byId.entries()]
    .map(([id, at]) => ({ id, at }))
    .sort((x, y) => y.at - x.at)
    .slice(0, MAX_REMOVED);
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function cleanVolume(value: unknown, fallback = 0.6): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
}

export function cleanName(name: string, fallback = 'My soundscape'): string {
  const trimmed = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return trimmed || fallback;
}

export function cleanDescription(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION);
}

/**
 * A typed-in length, in whole minutes within bounds, or null if it is not a
 * number at all. "90", " 45 ", "12.6" (13) all work.
 */
export function parseMinutes(input: string): number | null {
  const value = Number(input.trim());
  if (!input.trim() || !Number.isFinite(value)) return null;
  return clamp(Math.round(value), MIN_MINUTES, MAX_MINUTES);
}

function pickFrom<T extends number>(options: readonly T[], value: unknown, fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/** Settings read from storage or a preset, with anything out of bounds put right. */
export function cleanSettings(raw: Partial<PlaybackSettings> | null | undefined): PlaybackSettings {
  const value = raw ?? {};
  const mode: PlaybackMode =
    value.mode === 'continuous' || value.mode === 'sleep' || value.mode === 'timed' ? value.mode : 'timed';
  const minutes =
    typeof value.durationMinutes === 'number' && Number.isFinite(value.durationMinutes)
      ? clamp(Math.round(value.durationMinutes), MIN_MINUTES, MAX_MINUTES)
      : DEFAULT_SETTINGS.durationMinutes;
  return {
    mode,
    durationMinutes: minutes,
    fadeInSeconds: pickFrom(FADE_IN_OPTIONS, value.fadeInSeconds, DEFAULT_SETTINGS.fadeInSeconds),
    fadeOutSeconds: pickFrom(FADE_OUT_OPTIONS, value.fadeOutSeconds, DEFAULT_SETTINGS.fadeOutSeconds),
    autoStop: typeof value.autoStop === 'boolean' ? value.autoStop : true,
    endBell: typeof value.endBell === 'boolean' ? value.endBell : true,
  };
}

/** Changing mode; the sleep timer brings its own gentler defaults with it. */
export function withMode(settings: PlaybackSettings, mode: PlaybackMode): PlaybackSettings {
  if (mode === settings.mode) return settings;
  if (mode === 'sleep') return { ...settings, ...SLEEP_SETTINGS, mode, autoStop: true };
  return { ...settings, mode };
}

/** Layers that name real sounds, once each, at most MAX_LAYERS. */
export function cleanLayers(raw: unknown): StudioLayer[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const layers: StudioLayer[] = [];
  for (const value of raw) {
    if (!value || typeof value !== 'object') continue;
    const layer = value as Partial<StudioLayer>;
    if (typeof layer.soundId !== 'string' || !getStudioSound(layer.soundId) || seen.has(layer.soundId)) continue;
    seen.add(layer.soundId);
    layers.push({
      soundId: layer.soundId,
      volume: cleanVolume(layer.volume),
      muted: layer.muted === true,
      ...(layer.soundId === MUSIC_SOUND_ID ? { music: cleanMusic(layer.music) } : {}),
      ...(typeof layer.pan === 'number' && Number.isFinite(layer.pan) && layer.pan !== 0
        ? { pan: Math.round(Math.min(1, Math.max(-1, layer.pan)) * 100) / 100 }
        : {}),
    });
    if (layers.length >= MAX_LAYERS) break;
  }
  return layers;
}

export function emptyDraft(): SoundscapeDraft {
  return {
    name: '',
    description: '',
    layers: [],
    master: 0.8,
    settings: { ...DEFAULT_SETTINGS },
    extras: cleanExtras(DEFAULT_EXTRAS),
    savedId: null,
    presetId: null,
  };
}

export function draftFromSoundscape(soundscape: Soundscape): SoundscapeDraft {
  return {
    name: soundscape.name,
    description: soundscape.description,
    layers: soundscape.layers.map((layer) => ({ ...layer })),
    master: soundscape.master,
    settings: { ...soundscape.settings },
    extras: cleanExtras(soundscape.extras),
    savedId: soundscape.id,
    presetId: null,
  };
}

/** A listen from Recently Played, as a draft: the saved soundscape if it still exists. */
export function draftFromRecent(play: RecentPlay, saved?: Soundscape): SoundscapeDraft {
  if (saved) return draftFromSoundscape(saved);
  return {
    ...emptyDraft(),
    name: play.name,
    layers: play.layers.map((layer) => ({ ...layer })),
    master: play.master,
    settings: { ...play.settings },
    extras: cleanExtras(play.extras),
    presetId: play.presetId,
  };
}

/** Adds a sound at its own starting level. A sound already in, or a full mix, is left as it is. */
export function addLayer(draft: SoundscapeDraft, soundId: string, volume?: number): SoundscapeDraft {
  const sound = getStudioSound(soundId);
  if (!sound || draft.layers.length >= MAX_LAYERS) return draft;
  if (draft.layers.some((layer) => layer.soundId === soundId)) return draft;
  return {
    ...draft,
    layers: [
      ...draft.layers,
      {
        soundId,
        volume: cleanVolume(volume, sound.defaultVolume),
        muted: false,
        ...(soundId === MUSIC_SOUND_ID ? { music: defaultMusic() } : {}),
      },
    ],
  };
}

export function removeLayer(draft: SoundscapeDraft, soundId: string): SoundscapeDraft {
  return { ...draft, layers: draft.layers.filter((layer) => layer.soundId !== soundId) };
}

export function updateLayer(
  draft: SoundscapeDraft,
  soundId: string,
  change: Partial<Pick<StudioLayer, 'volume' | 'muted' | 'music' | 'pan'>>,
): SoundscapeDraft {
  return {
    ...draft,
    layers: draft.layers.map((layer) =>
      layer.soundId === soundId
        ? {
            ...layer,
            volume: change.volume === undefined ? layer.volume : cleanVolume(change.volume, layer.volume),
            muted: change.muted ?? layer.muted,
            ...(isMusicLayer(layer) && change.music ? { music: cleanMusic(change.music) } : {}),
            ...(change.pan !== undefined ? { pan: Math.min(1, Math.max(-1, change.pan)) } : {}),
          }
        : layer,
    ),
  };
}

/** A new saved soundscape from the draft. */
export function createSoundscape(draft: SoundscapeDraft, id: string, now: number): Soundscape {
  return {
    id,
    name: cleanName(draft.name),
    description: cleanDescription(draft.description),
    layers: cleanLayers(draft.layers),
    master: cleanVolume(draft.master, 0.8),
    settings: cleanSettings(draft.settings),
    extras: cleanExtras(draft.extras),
    favorite: false,
    createdAt: now,
    updatedAt: now,
    playCount: 0,
    lastPlayedAt: null,
  };
}

/** The saved soundscape with the draft's content written over it. */
export function applyDraft(soundscape: Soundscape, draft: SoundscapeDraft, now: number): Soundscape {
  return {
    ...soundscape,
    name: cleanName(draft.name, soundscape.name),
    description: cleanDescription(draft.description),
    layers: cleanLayers(draft.layers),
    master: cleanVolume(draft.master, soundscape.master),
    settings: cleanSettings(draft.settings),
    extras: cleanExtras(draft.extras),
    updatedAt: now,
  };
}

export function duplicateSoundscape(soundscape: Soundscape, id: string, now: number): Soundscape {
  return {
    ...soundscape,
    id,
    name: cleanName(`${soundscape.name} copy`),
    layers: soundscape.layers.map((layer) => ({ ...layer })),
    settings: { ...soundscape.settings },
    extras: cleanExtras(soundscape.extras),
    favorite: false,
    createdAt: now,
    updatedAt: now,
    playCount: 0,
    lastPlayedAt: null,
  };
}

/** Whether the draft differs from what is saved, for "Save changes". */
export function hasChanges(draft: SoundscapeDraft, saved: Soundscape | undefined): boolean {
  if (!saved) return draft.layers.length > 0;
  const content = (value: Pick<SoundscapeDraft, 'name' | 'description' | 'layers' | 'master' | 'settings' | 'extras'>) =>
    JSON.stringify([
      cleanName(value.name),
      cleanDescription(value.description),
      value.layers.map((layer) => [
        layer.soundId,
        Math.round(layer.volume * 100),
        layer.muted,
        isMusicLayer(layer) ? cleanMusic(layer.music) : null,
        Math.round((layer.pan ?? 0) * 100),
      ]),
      Math.round(value.master * 100),
      cleanSettings(value.settings),
      cleanExtras(value.extras),
    ]);
  return content(draft) !== content(saved);
}

/** "Ocean waves, Soft piano and 2 more" */
export function layersSummary(layers: readonly StudioLayer[], shown = 2): string {
  const names = layers.filter((layer) => getStudioSound(layer.soundId)).map(layerName);
  if (names.length === 0) return 'No sounds yet';
  if (names.length <= shown + 1) {
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  }
  return `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`;
}

/** "30 min", "1 hr 30 min", "Continuous", "Sleep · 45 min" */
export function durationLabel(settings: Pick<PlaybackSettings, 'mode' | 'durationMinutes'>): string {
  if (settings.mode === 'continuous') return 'Continuous';
  const hours = Math.floor(settings.durationMinutes / 60);
  const minutes = settings.durationMinutes % 60;
  const length =
    hours === 0 ? `${minutes} min` : minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
  return settings.mode === 'sleep' ? `Sleep · ${length}` : length;
}

/** The session length in seconds, or null when it plays until stopped. */
export function sessionSeconds(settings: Pick<PlaybackSettings, 'mode' | 'durationMinutes'>): number | null {
  return settings.mode === 'continuous' ? null : settings.durationMinutes * 60;
}

/** The fade-out actually applied: only a session that stops on its own fades away. */
export function effectiveFadeOut(settings: PlaybackSettings): number {
  if (settings.mode === 'continuous') return 0;
  if (settings.mode === 'timed' && !settings.autoStop) return 0;
  return settings.fadeOutSeconds;
}

/**
 * The id a studio sitting is recorded under in the practice history: one per
 * saved soundscape, so "your most played" can name it. Matches the pattern the
 * account sync accepts (lowercase letters, digits and dashes).
 */
export const STUDIO_RECORD_PREFIX = 'studio-';
export const UNSAVED_RECORD_ID = 'studio-soundscape';

export function studioRecordId(savedId: string | null): string {
  return savedId ? `${STUDIO_RECORD_PREFIX}${savedId}`.slice(0, 80) : UNSAVED_RECORD_ID;
}

export function isStudioRecordId(id: string): boolean {
  return id.startsWith(STUDIO_RECORD_PREFIX);
}

/** The saved soundscape a studio record names, or null for an unsaved one. */
export function soundscapeIdOfRecord(id: string): string | null {
  if (!isStudioRecordId(id) || id === UNSAVED_RECORD_ID) return null;
  return id.slice(STUDIO_RECORD_PREFIX.length);
}

export function withRecent(recent: readonly RecentPlay[], play: RecentPlay): RecentPlay[] {
  return [play, ...recent.filter((item) => item.id !== play.id)].slice(0, MAX_RECENT);
}

/** Reads the stored studio defensively: anything malformed is dropped, not thrown. */
export function parseStore(raw: string | null): StudioStore {
  if (!raw) return EMPTY_STORE;
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof StudioStore, unknown>>;
    if (!data || typeof data !== 'object') return EMPTY_STORE;

    const soundscapes = (Array.isArray(data.soundscapes) ? data.soundscapes : []).flatMap((value): Soundscape[] => {
      if (!value || typeof value !== 'object') return [];
      const item = value as Partial<Soundscape>;
      if (typeof item.id !== 'string' || typeof item.name !== 'string') return [];
      return [
        {
          id: item.id,
          name: cleanName(item.name),
          description: typeof item.description === 'string' ? cleanDescription(item.description) : '',
          layers: cleanLayers(item.layers),
          master: cleanVolume(item.master, 0.8),
          settings: cleanSettings(item.settings),
          extras: cleanExtras(item.extras),
          favorite: item.favorite === true,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0,
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0,
          playCount: typeof item.playCount === 'number' && item.playCount >= 0 ? Math.floor(item.playCount) : 0,
          lastPlayedAt: typeof item.lastPlayedAt === 'number' ? item.lastPlayedAt : null,
        },
      ];
    });

    const favoriteSounds = (Array.isArray(data.favoriteSounds) ? data.favoriteSounds : []).filter(
      (id): id is string => typeof id === 'string' && !!getStudioSound(id),
    );

    const recent = (Array.isArray(data.recent) ? data.recent : [])
      .flatMap((value): RecentPlay[] => {
        if (!value || typeof value !== 'object') return [];
        const item = value as Partial<RecentPlay>;
        if (typeof item.id !== 'string' || typeof item.startedAt !== 'number') return [];
        const layers = cleanLayers(item.layers);
        if (layers.length === 0) return [];
        return [
          {
            id: item.id,
            soundscapeId: typeof item.soundscapeId === 'string' ? item.soundscapeId : null,
            presetId: typeof item.presetId === 'string' ? item.presetId : null,
            name: typeof item.name === 'string' ? cleanName(item.name, 'Soundscape') : 'Soundscape',
            layers,
            master: cleanVolume(item.master, 0.8),
            settings: cleanSettings(item.settings),
            extras: cleanExtras(item.extras),
            startedAt: item.startedAt,
            seconds: typeof item.seconds === 'number' && item.seconds > 0 ? Math.round(item.seconds) : 0,
            status: item.status === 'completed' ? 'completed' : 'interrupted',
          },
        ];
      })
      .slice(0, MAX_RECENT);

    const journeyDone = (Array.isArray(data.journeyDone) ? data.journeyDone : []).flatMap((value): StudioStore['journeyDone'] => {
      const item = value as { day?: unknown; date?: unknown } | null;
      return item && Number.isInteger(item.day) && (item.day as number) >= 1 && (item.day as number) <= 7 &&
        typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
        ? [{ day: item.day as number, date: item.date }]
        : [];
    });

    const removed = (Array.isArray(data.removed) ? data.removed : [])
      .flatMap((value): StudioStore['removed'] => {
        const item = value as { id?: unknown; at?: unknown } | null;
        return item && typeof item.id === 'string' && item.id.length <= 160 && typeof item.at === 'number' && Number.isFinite(item.at)
          ? [{ id: item.id, at: item.at }]
          : [];
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_REMOVED);
    const stamp = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

    const marks = new Map<string, FavoriteMark>();
    for (const value of Array.isArray(data.favoriteMarks) ? data.favoriteMarks : []) {
      const item = value as Partial<FavoriteMark> | null;
      if (!item || typeof item.id !== 'string' || !getStudioSound(item.id)) continue;
      if (typeof item.on !== 'boolean' || typeof item.at !== 'number' || !Number.isFinite(item.at)) continue;
      const existing = marks.get(item.id);
      if (!existing || item.at > existing.at) marks.set(item.id, { id: item.id, on: item.on, at: item.at });
    }

    return {
      soundscapes,
      favoriteSounds: [...new Set(favoriteSounds)],
      recent,
      journeyDone,
      removed,
      favoritesChangedAt: stamp(data.favoritesChangedAt),
      recentClearedAt: stamp(data.recentClearedAt),
      // Left out when there are none, as in studios from older versions.
      ...(marks.size > 0 ? { favoriteMarks: [...marks.values()] } : {}),
    };
  } catch {
    return EMPTY_STORE;
  }
}
