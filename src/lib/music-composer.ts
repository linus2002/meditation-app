/**
 * Meditation music a reader composes in Sound Studio: soft sustained chords,
 * a slow bass, an optional lead instrument wandering over them, and an
 * optional brainwave tone, in the manner of the Quiet Hours sessions.
 *
 * This file is the music theory, kept pure so it can be tested: which chords a
 * style moves through, in which key and tuning, and how fast. The sound
 * itself is made live in `lib/audio/composer.ts`, so the music never repeats
 * and needs no file. The voicings come from the app's own story-music
 * composer (`scripts/music/compose.mjs`).
 */

export type MusicStyle = 'stillness' | 'deep-sleep' | 'alpha-calm' | 'open-heart' | 'morning-light';
export type MusicKey = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'Bb';
/** Concert pitch: the A above middle C, in Hz. */
export type MusicTuning = 432 | 440;
export type MusicPace = 'very-slow' | 'slow' | 'flowing';
export type MusicLead = 'none' | 'piano' | 'harp' | 'flute' | 'bells';
/** A binaural beat under the music: delta for sleep, theta for deep calm, alpha for relaxed focus. */
export type Brainwave = 'none' | 'delta' | 'theta' | 'alpha';
/** The chords' feel; `style` keeps the style's own. */
export type ChordMood = 'style' | 'warm' | 'bittersweet' | 'floating' | 'earthy';
export type NoteDensity = 'sparse' | 'balanced' | 'more';
export type LeadRegister = 'low' | 'middle' | 'high';
/** A steady tone at a fixed frequency under the music, as in "solfeggio" meditation music. */
export type HealingTone = 'none' | '174' | '396' | '417' | '528' | '639' | '741' | '852';
/** What the chords are played on. */
export type PadVoice = 'organ' | 'strings' | 'choir' | 'glass';
export type Warmth = 'warm' | 'balanced' | 'bright';
/** A very gentle pulse at a resting heart rate. */
export type Rhythm = 'none' | 'frame-drum' | 'shaker' | 'ocean-drum';
/** A chord the reader can put in their own progression, named for how it feels. */
export type ChordChoice = 'home' | 'rest' | 'lift' | 'longing' | 'glow' | 'open' | 'drift' | 'dawn';

export interface MusicSettings {
  style: MusicStyle;
  key: MusicKey;
  tuning: MusicTuning;
  pace: MusicPace;
  lead: MusicLead;
  bass: boolean;
  brainwave: Brainwave;
  mood: ChordMood;
  /** A second instrument answering the first. */
  lead2: MusicLead;
  density: NoteDensity;
  register: LeadRegister;
  tone: HealingTone;
  /** Picks the melody: the same seed and settings play the same notes. */
  seed: number;
  pad: PadVoice;
  warmth: Warmth;
  rhythm: Rhythm;
  /** The reader's own chords, 2-6 of them, in order; empty for the style's. */
  progression: ChordChoice[];
  /** A short phrase the reader tapped in, as steps of the lead scale (0-6); woven through the piece. */
  motif: number[];
}

/** The settings a style chooses; the rest start the same for every style. */
type StyleDefaults = Pick<MusicSettings, 'key' | 'tuning' | 'pace' | 'lead' | 'bass' | 'brainwave'>;

const COMMON: Omit<MusicSettings, 'style' | keyof StyleDefaults> = {
  mood: 'style',
  lead2: 'none',
  density: 'balanced',
  register: 'middle',
  tone: 'none',
  seed: 1,
  pad: 'organ',
  warmth: 'balanced',
  rhythm: 'none',
  progression: [],
  motif: [],
};

export const PAD_VOICES: { value: PadVoice; label: string }[] = [
  { value: 'organ', label: 'Soft organ' },
  { value: 'strings', label: 'Strings' },
  { value: 'choir', label: 'Airy choir' },
  { value: 'glass', label: 'Glass' },
];
export const WARMTHS: { value: Warmth; label: string; factor: number }[] = [
  { value: 'warm', label: 'Warm', factor: 0.65 },
  { value: 'balanced', label: 'Balanced', factor: 1 },
  { value: 'bright', label: 'Bright', factor: 1.6 },
];
export const RHYTHMS: { value: Rhythm; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'frame-drum', label: 'Frame drum' },
  { value: 'shaker', label: 'Shaker' },
  { value: 'ocean-drum', label: 'Ocean drum' },
];

export const MAX_PROGRESSION = 6;
export const MAX_MOTIF = 8;

/** A chord as semitones from the key's root: the bass note, and the pad's notes above it. */
interface ChordShape {
  bass: number;
  notes: number[];
}

export interface MusicStyleInfo {
  id: MusicStyle;
  name: string;
  description: string;
  chords: ChordShape[];
  /** Semitones from the root that the lead may play: a major pentatonic, two octaves up. */
  scale: number[];
  /** Pad brightness: the low-pass cutoff in Hz. */
  cutoff: number;
  /** Seconds between lead notes, on average, at the "slow" pace. */
  noteEvery: number;
  /** A second bass an octave lower, felt more than heard. */
  subBass: boolean;
  defaults: StyleDefaults;
}

// Voicings from scripts/music/compose.mjs, as semitones from the root.
const WARM: ChordShape[] = [
  { bass: 0, notes: [16, 19, 23, 26] }, // I maj9
  { bass: -3, notes: [12, 16, 19, 23] }, // vi m9
  { bass: 5, notes: [16, 19, 21, 24] }, // IV maj9
  { bass: 7, notes: [14, 16, 21, 23] }, // V 6/9
];
const LOW: ChordShape[] = [
  { bass: 0, notes: [16, 19, 23, 26] }, // I maj9
  { bass: -3, notes: [16, 19, 23, 24] }, // vi m9
  { bass: 5, notes: [16, 19, 21, 24] }, // IV maj9
  { bass: 7, notes: [14, 19, 21, 24] }, // V sus
];
const BRIGHT: ChordShape[] = [
  { bass: 0, notes: [16, 19, 23, 26] }, // I maj9
  { bass: -3, notes: [12, 16, 19, 23] }, // vi m11
  { bass: -7, notes: [9, 12, 16, 23] }, // IV maj7#11
  { bass: -5, notes: [14, 19, 24, 26] }, // V sus
];
const PENTATONIC = [24, 26, 28, 31, 33, 36, 38];

export const MUSIC_STYLES: MusicStyleInfo[] = [
  {
    id: 'stillness',
    name: 'Inner stillness',
    description: 'Soft, slow tones to settle into and simply be still',
    chords: WARM,
    scale: PENTATONIC,
    cutoff: 1100,
    noteEvery: 6,
    subBass: false,
    defaults: { key: 'F', tuning: 432, pace: 'very-slow', lead: 'bells', bass: true, brainwave: 'none' },
  },
  {
    id: 'deep-sleep',
    name: 'Deep sleep',
    description: 'Low and unhurried, nothing that rises; made to be left playing',
    chords: LOW,
    scale: PENTATONIC,
    cutoff: 800,
    noteEvery: 8,
    subBass: true,
    defaults: { key: 'D', tuning: 432, pace: 'very-slow', lead: 'piano', bass: true, brainwave: 'none' },
  },
  {
    id: 'alpha-calm',
    name: 'Alpha calm',
    description: 'Warm, deep tones for steady calm, at rest or while you work',
    chords: WARM,
    scale: PENTATONIC,
    cutoff: 950,
    noteEvery: 9,
    subBass: true,
    defaults: { key: 'C', tuning: 432, pace: 'slow', lead: 'none', bass: true, brainwave: 'alpha' },
  },
  {
    id: 'open-heart',
    name: 'Open heart',
    description: 'Warm and open, with a harp drifting over the chords',
    chords: BRIGHT,
    scale: PENTATONIC,
    cutoff: 1700,
    noteEvery: 4.5,
    subBass: false,
    defaults: { key: 'A', tuning: 440, pace: 'slow', lead: 'harp', bass: true, brainwave: 'none' },
  },
  {
    id: 'morning-light',
    name: 'Morning light',
    description: 'Brighter and gently moving, for the start of the day',
    chords: BRIGHT,
    scale: PENTATONIC,
    cutoff: 2200,
    noteEvery: 3.5,
    subBass: false,
    defaults: { key: 'G', tuning: 440, pace: 'flowing', lead: 'piano', bass: false, brainwave: 'none' },
  },
];

export const MUSIC_KEYS: MusicKey[] = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'];
export const MUSIC_TUNINGS: MusicTuning[] = [432, 440];
export const MUSIC_PACES: { value: MusicPace; label: string }[] = [
  { value: 'very-slow', label: 'Very slow' },
  { value: 'slow', label: 'Slow' },
  { value: 'flowing', label: 'Flowing' },
];
export const MUSIC_LEADS: { value: MusicLead; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'piano', label: 'Piano' },
  { value: 'harp', label: 'Harp' },
  { value: 'flute', label: 'Flute' },
  { value: 'bells', label: 'Bells' },
];
export const BRAINWAVES: { value: Brainwave; label: string; hz: number; note: string }[] = [
  { value: 'none', label: 'Off', hz: 0, note: '' },
  { value: 'delta', label: 'Delta', hz: 2.5, note: 'Deep sleep' },
  { value: 'theta', label: 'Theta', hz: 6, note: 'Deep calm' },
  { value: 'alpha', label: 'Alpha', hz: 10, note: 'Relaxed focus' },
];

/** Semitones above C. */
const KEY_OFFSET: Record<MusicKey, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, Bb: 10 };

/** Seconds each chord holds. */
export const PACE_SECONDS: Record<MusicPace, number> = { 'very-slow': 14, slow: 11, flowing: 8 };

export function getMusicStyle(style: MusicStyle): MusicStyleInfo {
  return MUSIC_STYLES.find((item) => item.id === style) ?? MUSIC_STYLES[0];
}

export function defaultMusic(style: MusicStyle = 'stillness'): MusicSettings {
  return { style, ...getMusicStyle(style).defaults, ...COMMON };
}

/** Chord sets for each mood, with the lead scale that belongs to them. */
const BITTERSWEET: ChordShape[] = [
  { bass: 0, notes: [15, 19, 22, 26] }, // i m9
  { bass: -4, notes: [12, 15, 19, 22] }, // VI maj9
  { bass: 3, notes: [14, 17, 19, 22] }, // III maj7
  { bass: -2, notes: [14, 17, 22, 24] }, // VII add9
];
const FLOATING: ChordShape[] = [
  { bass: 0, notes: [14, 18, 23, 28] }, // I maj7#11
  { bass: 2, notes: [14, 18, 21, 26] }, // II
  { bass: 0, notes: [16, 18, 23, 26] }, // I add#11
  { bass: -5, notes: [14, 19, 23, 26] }, // V sus
];
const EARTHY: ChordShape[] = [
  { bass: 0, notes: [12, 19, 24, 26] }, // open fifth, add9
  { bass: -2, notes: [14, 17, 22, 24] }, // VII
  { bass: -5, notes: [12, 17, 19, 24] }, // IV sus
  { bass: 0, notes: [14, 19, 22, 27] }, // i7 sus
];
export const CHORD_MOODS: { value: ChordMood; label: string; chords: ChordShape[] | null; scale: number[] | null }[] = [
  { value: 'style', label: 'As the style', chords: null, scale: null },
  { value: 'warm', label: 'Warm', chords: WARM, scale: PENTATONIC },
  { value: 'bittersweet', label: 'Bittersweet', chords: BITTERSWEET, scale: [24, 27, 29, 31, 34, 36, 39] },
  { value: 'floating', label: 'Floating', chords: FLOATING, scale: [24, 26, 28, 30, 33, 35, 38] },
  { value: 'earthy', label: 'Earthy', chords: EARTHY, scale: [24, 26, 27, 31, 33, 36, 38] },
];
/**
 * Chords for the reader's own progression, as semitones from the key's root,
 * named for how they feel rather than what they are (I, IV, V, vi, iii, II, bVII, Isus).
 */
export const CHORD_CHOICES: { value: ChordChoice; label: string; feel: string; shape: ChordShape }[] = [
  { value: 'home', label: 'Home', feel: 'Settled, where things begin and end', shape: { bass: 0, notes: [16, 19, 23, 26] } },
  { value: 'rest', label: 'Rest', feel: 'Soft and open', shape: { bass: 5, notes: [16, 19, 21, 24] } },
  { value: 'lift', label: 'Lift', feel: 'Gently rising, waiting', shape: { bass: 7, notes: [14, 16, 21, 23] } },
  { value: 'longing', label: 'Longing', feel: 'Tender, a little sad', shape: { bass: -3, notes: [12, 16, 19, 23] } },
  { value: 'glow', label: 'Glow', feel: 'Warm and hazy', shape: { bass: 4, notes: [16, 19, 23, 26] } },
  { value: 'open', label: 'Open sky', feel: 'Bright and floating', shape: { bass: 2, notes: [14, 18, 21, 26] } },
  { value: 'drift', label: 'Drift', feel: 'Wandering somewhere new', shape: { bass: -2, notes: [14, 17, 22, 24] } },
  { value: 'dawn', label: 'Dawn', feel: 'Home, but unresolved', shape: { bass: 0, notes: [14, 19, 24, 26] } },
];

export const NOTE_DENSITIES: { value: NoteDensity; label: string; factor: number }[] = [
  { value: 'sparse', label: 'Few notes', factor: 1.6 },
  { value: 'balanced', label: 'Some', factor: 1 },
  { value: 'more', label: 'More notes', factor: 0.6 },
];
export const LEAD_REGISTERS: { value: LeadRegister; label: string; shift: number }[] = [
  { value: 'low', label: 'Low', shift: -12 },
  { value: 'middle', label: 'Middle', shift: 0 },
  { value: 'high', label: 'High', shift: 12 },
];
export const HEALING_TONES: { value: HealingTone; label: string }[] = [
  { value: 'none', label: 'Off' },
  { value: '174', label: '174 Hz' },
  { value: '396', label: '396 Hz' },
  { value: '417', label: '417 Hz' },
  { value: '528', label: '528 Hz' },
  { value: '639', label: '639 Hz' },
  { value: '741', label: '741 Hz' },
  { value: '852', label: '852 Hz' },
];

/** A MIDI note's frequency at the given concert pitch. */
export function noteFrequency(midi: number, tuning: MusicTuning = 440): number {
  return tuning * 2 ** ((midi - 69) / 12);
}

/** The key's root in the bass octave, as a MIDI note: C2 (36) up to B♭2 (46). */
export function rootMidi(key: MusicKey): number {
  return 36 + KEY_OFFSET[key];
}

export interface MusicPlan {
  /** Each chord's bass and pad frequencies, in order. */
  chords: { bass: number; notes: number[] }[];
  /** Frequencies the lead may play, in its register. */
  scale: number[];
  /** A steady tone in Hz under everything, or null. */
  tone: number | null;
  /** The reader's phrase as frequencies, or empty. */
  motif: number[];
  chordSeconds: number;
  /** Average seconds between lead notes. */
  noteEvery: number;
  cutoff: number;
  subBass: boolean;
  /** Binaural carrier and beat, in Hz, or null. */
  brainwave: { carrier: number; beat: number } | null;
}

/** Everything the composer needs to play `settings`, as frequencies and times. */
export function musicPlan(settings: MusicSettings): MusicPlan {
  const style = getMusicStyle(settings.style);
  const mood = CHORD_MOODS.find((item) => item.value === settings.mood);
  const own = settings.progression
    .map((choice) => CHORD_CHOICES.find((item) => item.value === choice)?.shape)
    .filter((shape): shape is ChordShape => !!shape);
  // The reader's own chords win; their lead stays on the major pentatonic, which suits them all.
  const chords = own.length >= 2 ? own : (mood?.chords ?? style.chords);
  const scale = own.length >= 2 ? PENTATONIC : (mood?.scale ?? style.scale);
  const shift = LEAD_REGISTERS.find((item) => item.value === settings.register)?.shift ?? 0;
  const density = NOTE_DENSITIES.find((item) => item.value === settings.density)?.factor ?? 1;
  const root = rootMidi(settings.key);
  const f = (semitones: number) => noteFrequency(root + semitones, settings.tuning);
  const pace = PACE_SECONDS[settings.pace];
  const beat = BRAINWAVES.find((item) => item.value === settings.brainwave)?.hz ?? 0;
  return {
    chords: chords.map((chord) => ({ bass: f(chord.bass), notes: chord.notes.map(f) })),
    scale: scale.map((step) => f(step + shift)),
    tone: settings.tone === 'none' ? null : Number(settings.tone),
    motif: settings.motif.map((step) => f(scale[Math.min(scale.length - 1, Math.max(0, step))] + shift)),
    chordSeconds: pace,
    // Notes come further apart when the chords move slower, and as asked.
    noteEvery: style.noteEvery * (pace / PACE_SECONDS.slow) * density,
    cutoff: style.cutoff * (WARMTHS.find((item) => item.value === settings.warmth)?.factor ?? 1),
    subBass: style.subBass,
    // A carrier two octaves above the root: low enough to sit under the music.
    brainwave: beat > 0 ? { carrier: f(24), beat } : null,
  };
}

/** "Inner stillness · F · 432 Hz" */
export function musicLabel(settings: MusicSettings): string {
  return `${getMusicStyle(settings.style).name} · ${settings.key} · ${settings.tuning} Hz`;
}

/** Settings read from storage, with anything unknown put back to the style's own. */
export function cleanMusic(raw: unknown): MusicSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof MusicSettings, unknown>>;
  const style = MUSIC_STYLES.some((item) => item.id === value.style) ? (value.style as MusicStyle) : 'stillness';
  const base = defaultMusic(style);
  const pick = <T>(options: readonly T[], candidate: unknown, fallback: T): T =>
    options.includes(candidate as T) ? (candidate as T) : fallback;
  return {
    style,
    key: pick(MUSIC_KEYS, value.key, base.key),
    tuning: pick(MUSIC_TUNINGS, value.tuning, base.tuning),
    pace: pick(
      MUSIC_PACES.map((item) => item.value),
      value.pace,
      base.pace,
    ),
    lead: pick(
      MUSIC_LEADS.map((item) => item.value),
      value.lead,
      base.lead,
    ),
    bass: typeof value.bass === 'boolean' ? value.bass : base.bass,
    brainwave: pick(
      BRAINWAVES.map((item) => item.value),
      value.brainwave,
      base.brainwave,
    ),
    mood: pick(
      CHORD_MOODS.map((item) => item.value),
      value.mood,
      base.mood,
    ),
    lead2: pick(
      MUSIC_LEADS.map((item) => item.value),
      value.lead2,
      base.lead2,
    ),
    density: pick(
      NOTE_DENSITIES.map((item) => item.value),
      value.density,
      base.density,
    ),
    register: pick(
      LEAD_REGISTERS.map((item) => item.value),
      value.register,
      base.register,
    ),
    tone: pick(
      HEALING_TONES.map((item) => item.value),
      value.tone,
      base.tone,
    ),
    seed:
      typeof value.seed === 'number' && Number.isInteger(value.seed) && value.seed > 0 && value.seed < 2 ** 31
        ? value.seed
        : base.seed,
    pad: pick(
      PAD_VOICES.map((item) => item.value),
      value.pad,
      base.pad,
    ),
    warmth: pick(
      WARMTHS.map((item) => item.value),
      value.warmth,
      base.warmth,
    ),
    rhythm: pick(
      RHYTHMS.map((item) => item.value),
      value.rhythm,
      base.rhythm,
    ),
    progression: (Array.isArray(value.progression) ? value.progression : [])
      .filter((choice): choice is ChordChoice => CHORD_CHOICES.some((item) => item.value === choice))
      .slice(0, MAX_PROGRESSION),
    motif: (Array.isArray(value.motif) ? value.motif : [])
      .filter((step): step is number => Number.isInteger(step) && step >= 0 && step <= 6)
      .slice(0, MAX_MOTIF),
  };
}

/** A new melody for the same piece: everything else stays. */
export function remix(settings: MusicSettings, random: () => number = Math.random): MusicSettings {
  let seed = settings.seed;
  while (seed === settings.seed) seed = 1 + Math.floor(random() * 2 ** 30);
  return { ...settings, seed };
}

/** A small repeatable random sequence (mulberry32), for the melody. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A new piece in a random style, key and lead, for "Surprise me". */
export function surpriseMusic(random: () => number = Math.random): MusicSettings {
  const choose = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const style = choose(MUSIC_STYLES);
  return {
    ...defaultMusic(style.id),
    key: choose(MUSIC_KEYS),
    tuning: choose(MUSIC_TUNINGS),
    lead: choose(MUSIC_LEADS.filter((item) => item.value !== 'none')).value,
    mood: choose(CHORD_MOODS).value,
    seed: 1 + Math.floor(random() * 2 ** 30),
  };
}
