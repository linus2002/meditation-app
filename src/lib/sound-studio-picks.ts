/**
 * Things done with whole soundscapes: sharing one as a recipe, the soundscape
 * of the day, and suggestions drawn from what the reader actually plays.
 * Pure functions only.
 */
import { MUSIC_SOUND_ID, getStudioSound } from '@/data/sound-library';
import {
  defaultMusic,
  getMusicStyle,
  MUSIC_KEYS,
  MUSIC_LEADS,
  MUSIC_STYLES,
  seededRandom,
} from '@/lib/music-composer';
import {
  cleanDescription,
  cleanLayers,
  cleanName,
  cleanSettings,
  cleanVolume,
  emptyDraft,
  type RecentPlay,
  type Soundscape,
  type SoundscapeDraft,
} from '@/lib/sound-studio';
import { cleanExtras, shareableExtras } from '@/lib/sound-studio-extras';

// ---- Recipes ---------------------------------------------------------------------

/**
 * A soundscape as a short code that someone else can open in their own app.
 * It holds only settings (no audio), and never a voice recording, which stays
 * on the phone it was made on.
 */
export function encodeRecipe(draft: SoundscapeDraft): string {
  const recipe = {
    v: 1,
    n: cleanName(draft.name, 'Shared soundscape'),
    d: cleanDescription(draft.description),
    l: cleanLayers(draft.layers),
    m: draft.master,
    s: cleanSettings(draft.settings),
    x: shareableExtras(cleanExtras(draft.extras)),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(recipe));
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads a recipe from a code or a link containing one; null if it isn't one. */
export function decodeRecipe(input: string): SoundscapeDraft | null {
  const trimmed = input.trim();
  const match = trimmed.match(/[?&]recipe=([A-Za-z0-9_-]+)/);
  const code = match ? match[1] : trimmed;
  if (!/^[A-Za-z0-9_-]{8,}$/.test(code)) return null;
  try {
    const base64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const recipe = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (recipe.v !== 1) return null;
    const layers = cleanLayers(recipe.l);
    if (layers.length === 0) return null;
    return {
      ...emptyDraft(),
      name: cleanName(typeof recipe.n === 'string' ? recipe.n : '', 'Shared soundscape'),
      description: typeof recipe.d === 'string' ? cleanDescription(recipe.d) : '',
      layers,
      master: cleanVolume(recipe.m, 0.8),
      settings: cleanSettings(recipe.s as never),
      extras: shareableExtras(cleanExtras(recipe.x)),
    };
  } catch {
    return null;
  }
}

/** A link to a recipe on the app's website, or null where there is no website to link to. */
export function recipeLink(code: string, siteUrl: string | null): string | null {
  if (!siteUrl) return null;
  return `${siteUrl.replace(/\/+$/, '')}/soundscape-mixer?recipe=${code}`;
}

// ---- The soundscape of the day ------------------------------------------------------

const DAILY_SOUNDS = ['gentle-rain', 'ocean', 'river', 'brook', 'forest', 'lake', 'birds', 'crickets', 'gentle-wind', 'leaves'];

/** A string's hash, for seeding the day's choices. */
function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) || 1;
}

/**
 * A new soundscape every day, the same for everyone on that date: a piece of
 * composed music over one natural sound. `dateKey` is `YYYY-MM-DD`.
 */
export function dailySoundscape(dateKey: string): SoundscapeDraft {
  const random = seededRandom(hash(`serenity-daily-${dateKey}`));
  const choose = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const style = choose(MUSIC_STYLES).id;
  const nature = choose(DAILY_SOUNDS);
  const music = {
    ...defaultMusic(style),
    key: choose(MUSIC_KEYS),
    lead: choose(MUSIC_LEADS.filter((lead) => lead.value !== 'none')).value,
    seed: 1 + Math.floor(random() * 2 ** 30),
  };
  const sound = getStudioSound(nature)!;
  return {
    ...emptyDraft(),
    name: `${getMusicStyle(style).name} & ${sound.name.toLowerCase()}`,
    description: 'Today’s soundscape: new each day.',
    layers: [
      { soundId: MUSIC_SOUND_ID, volume: 0.6, muted: false, music },
      { soundId: nature, volume: Math.min(0.5, sound.defaultVolume), muted: false },
    ],
    settings: cleanSettings({ mode: 'timed', durationMinutes: 15, fadeInSeconds: 15, fadeOutSeconds: 30 }),
    presetId: 'daily',
  };
}

// ---- Made for you -----------------------------------------------------------------------

export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export function partOfDay(hour: number): PartOfDay {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export interface Suggestion {
  /** A saved soundscape's id, or a preset's. */
  kind: 'saved' | 'preset';
  id: string;
  reason: string;
}

/**
 * Up to `limit` soundscapes the reader is likely to want now, from what they
 * have played: finishing counts for more than starting, recent plays for more
 * than old ones, and plays at this time of day for more again.
 */
export function madeForYou(
  recent: readonly RecentPlay[],
  saved: readonly Soundscape[],
  now: Date,
  limit = 3,
): Suggestion[] {
  const part = partOfDay(now.getHours());
  const scores = new Map<string, { kind: Suggestion['kind']; id: string; score: number; atThisTime: number; finished: number }>();
  const savedIds = new Set(saved.map((item) => item.id));

  for (const play of recent) {
    const kind = play.soundscapeId && savedIds.has(play.soundscapeId) ? 'saved' : play.presetId && play.presetId !== 'daily' ? 'preset' : null;
    if (!kind) continue;
    const id = kind === 'saved' ? play.soundscapeId! : play.presetId!;
    const key = `${kind}:${id}`;
    const days = Math.max(0, (now.getTime() - play.startedAt) / 86_400_000);
    const sameTime = partOfDay(new Date(play.startedAt).getHours()) === part;
    const weight = (play.status === 'completed' ? 2 : 1) * (sameTime ? 1.5 : 1) * Math.exp(-days / 14);
    const entry = scores.get(key) ?? { kind, id, score: 0, atThisTime: 0, finished: 0 };
    entry.score += weight;
    if (sameTime) entry.atThisTime += 1;
    if (play.status === 'completed') entry.finished += 1;
    scores.set(key, entry);
  }

  return [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => ({
      kind: entry.kind,
      id: entry.id,
      reason:
        entry.atThisTime >= 2
          ? `You often play this in the ${part}`
          : entry.finished >= 2
            ? `You've finished this ${entry.finished} times`
            : 'You played this recently',
    }));
}

// ---- What helps me sleep --------------------------------------------------------------

/** Least nights with one soundscape, and logged nights in all, before saying anything. */
export const MIN_NIGHTS_EACH = 3;
export const MIN_NIGHTS_LOGGED = 7;

export interface SleepFinding {
  name: string;
  nights: number;
  /** Average "how rested" (1-5) on mornings after it. */
  average: number;
}

/**
 * Which soundscapes came before the most rested mornings. A listen started in
 * the evening or night (6 pm to 4 am) belongs to the next morning's sleep log.
 * Only soundscapes heard on at least `MIN_NIGHTS_EACH` logged nights count, and
 * nothing is said until `MIN_NIGHTS_LOGGED` nights are logged, so a single good
 * night never reads as a pattern. It shows what went together, not what caused it.
 */
export function sleepFindings(
  recent: readonly RecentPlay[],
  logs: readonly { date: string; quality: number }[],
): { findings: SleepFinding[]; overall: number } | null {
  if (logs.length < MIN_NIGHTS_LOGGED) return null;
  const byDate = new Map(logs.map((log) => [log.date, log.quality]));
  const overall = logs.reduce((sum, log) => sum + log.quality, 0) / logs.length;
  const groups = new Map<string, { name: string; nights: Map<string, number> }>();

  for (const play of recent) {
    const started = new Date(play.startedAt);
    const hour = started.getHours();
    if (hour >= 4 && hour < 18) continue;
    const morning = new Date(started);
    if (hour >= 18) morning.setDate(morning.getDate() + 1);
    const key = `${morning.getFullYear()}-${String(morning.getMonth() + 1).padStart(2, '0')}-${String(morning.getDate()).padStart(2, '0')}`;
    const quality = byDate.get(key);
    if (quality === undefined) continue;
    const id = play.soundscapeId ?? play.presetId ?? play.name;
    const group = groups.get(id) ?? { name: play.name, nights: new Map<string, number>() };
    group.nights.set(key, quality);
    groups.set(id, group);
  }

  const findings = [...groups.values()]
    .filter((group) => group.nights.size >= MIN_NIGHTS_EACH)
    .map((group) => ({
      name: group.name,
      nights: group.nights.size,
      average: [...group.nights.values()].reduce((sum, value) => sum + value, 0) / group.nights.size,
    }))
    .sort((a, b) => b.average - a.average);
  return { findings, overall };
}
