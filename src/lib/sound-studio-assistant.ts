/**
 * "Describe your soundscape": turns a sentence like "beside a lake in light
 * rain, with soft piano in the background" into layers, levels, a length and
 * fades, for the reader to review in the mixer before anything plays.
 *
 * It runs on the phone and reads words, not minds: sounds are found by the
 * keywords in the library, levels are nudged by the words around them
 * ("soft", "distant", "in the background", "heavy"), and "no" or "without"
 * leaves a sound out. Like Kapwa, it calls no outside AI service.
 *
 * It sits behind `SoundscapeSuggester`, so a model-backed service could be
 * connected later without touching the screens: implement `suggest`, and fall
 * back to `localSuggester` when it is unreachable.
 */
import { MUSIC_SOUND_ID, STUDIO_SOUNDS, getStudioSound } from '@/data/sound-library';
import { defaultMusic, type MusicSettings, type MusicStyle } from '@/lib/music-composer';
import {
  cleanSettings,
  layerName,
  MAX_LAYERS,
  type PlaybackMode,
  type PlaybackSettings,
  type StudioLayer,
} from '@/lib/sound-studio';

export interface AssistantSuggestion {
  /** True when anything in the description was recognised. */
  understood: boolean;
  name: string;
  /** Loudest first. */
  layers: StudioLayer[];
  /** Why each sound is there, by sound id: the words it was heard in. */
  reasons: Record<string, string>;
  settings: PlaybackSettings;
  /** Anything worth saying about the choices, in plain sentences. */
  notes: string[];
}

export interface SoundscapeSuggester {
  suggest(description: string): Promise<AssistantSuggestion>;
}

const QUIET_WORDS = new Set([
  'soft', 'softly', 'gentle', 'gently', 'light', 'faint', 'distant', 'far', 'quiet', 'quietly',
  'subtle', 'little', 'hint', 'touch', 'slight', 'low', 'barely', 'whisper', 'muted',
]);
const LOUD_WORDS = new Set([
  'loud', 'heavy', 'strong', 'lots', 'big', 'close', 'intense', 'booming', 'roaring', 'full', 'powerful',
]);
const NEGATIONS = new Set(['no', 'without', 'not', 'minus', 'except', 'avoid', 'skip']);
const OUTDOOR_WORDS = new Set([
  'beside', 'sitting', 'outdoor', 'outdoors', 'outside', 'open', 'meadow', 'field', 'peaceful', 'by', 'near',
]);
const OUTDOOR_SOUNDS = new Set(['ocean', 'gentle-rain', 'lake', 'river', 'brook', 'waterfall', 'forest', 'birds', 'leaves']);

const SLEEP_WORDS = /\b(sleep|sleeping|asleep|bedtime|bed|insomnia|nap|napping|drift off|fall asleep)\b/;
const CONTINUOUS_WORDS = /\b(all night|continuous|continuously|no timer|until i stop|nonstop|non stop|forever|endless|on loop)\b/;
const FOCUS_WORDS = /\b(focus|study|studying|work|working|concentrate|concentration|reading|deep work)\b/;
/** Phrases that ask for music without saying what kind. */
const GENERIC_MUSIC = new Set(['“music”', '“melody”', '“song”', '“instrumental”']);

/** The composition a description asks for: style from the mood, tuning and brainwave if named. */
export function composeFor(text: string): MusicSettings {
  const t = normalise(text);
  const style: MusicStyle = SLEEP_WORDS.test(t)
    ? 'deep-sleep'
    : /\b(alpha|focus|work|working|study|studying)\b/.test(t)
      ? 'alpha-calm'
      : /\b(morning|sunrise|wake|waking|fresh)\b/.test(t)
        ? 'morning-light'
        : /\b(heart|love|loving|kind|kindness|compassion|gratitude)\b/.test(t)
          ? 'open-heart'
          : 'stillness';
  const music = defaultMusic(style);
  if (/\b432\b/.test(t)) music.tuning = 432;
  else if (/\b440\b/.test(t)) music.tuning = 440;
  if (/\bdelta\b/.test(t)) music.brainwave = 'delta';
  else if (/\btheta\b/.test(t)) music.brainwave = 'theta';
  else if (/\balpha\b/.test(t)) music.brainwave = 'alpha';
  return music;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, fifty: 50, sixty: 60, ninety: 90,
};

/**
 * Lowercase words separated by single spaces, with one at each end. Apostrophes
 * and decimal points ("1.5 hours") are kept; a full stop ending a word is not.
 */
function normalise(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/\.(?!\d)/g, ' ')
    .replace(/[^a-z0-9'\s.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return ` ${words} `;
}

/** Minutes asked for, if the description names a length. */
export function readDuration(text: string): number | null {
  const t = normalise(text);
  if (/\bhour and a half\b|\bone and a half hours?\b|\b1\.5 ?(hours?|hrs?)\b/.test(t)) return 90;
  if (/\bhalf an? hour\b|\bhalf hour\b/.test(t)) return 30;
  if (/\bquarter (of an )?hour\b/.test(t)) return 15;

  const hours = t.match(/\b(\d+(?:\.\d+)?) ?(hours?|hrs?|h)\b/);
  if (hours) return Math.round(Number(hours[1]) * 60);
  const minutes = t.match(/\b(\d+) ?(minutes?|mins?|m)\b/);
  if (minutes) return Number(minutes[1]);

  for (const [word, value] of Object.entries(NUMBER_WORDS).sort((a, b) => b[0].length - a[0].length)) {
    if (new RegExp(`\\b${word} (minutes?|mins?)\\b`).test(t)) return value;
    if (new RegExp(`\\b${word} hours?\\b`).test(t)) return value * 60;
  }
  if (/\b(an|one) hour\b/.test(t)) return 60;
  return null;
}

interface Match {
  soundId: string;
  phrase: string;
  start: number;
  end: number;
}

/** Every phrase in the library, longest first, so "heavy rain" wins over "rain". */
const PHRASES = STUDIO_SOUNDS.flatMap((sound) =>
  [sound.name.toLowerCase(), ...sound.keywords].map((phrase) => ({
    phrase,
    soundId: sound.id,
    // A leading space rather than a lookbehind, which older iPhones cannot parse.
    pattern: new RegExp(` ${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= )`, 'g'),
  })),
).sort((a, b) => b.phrase.length - a.phrase.length);

function findSounds(text: string): Match[] {
  const taken: [number, number][] = [];
  const matches: Match[] = [];
  for (const { phrase, soundId, pattern } of PHRASES) {
    for (const found of text.matchAll(pattern)) {
      const start = (found.index ?? 0) + 1;
      const end = start + phrase.length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      taken.push([start, end]);
      matches.push({ soundId, phrase, start, end });
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

/** Up to `count` words between `from` and `to`, nearest `to` (or `from`, with `fromEnd`). */
const wordsBetween = (text: string, from: number, to: number, count: number, fromEnd = true) => {
  const words = text.slice(from, to).trim().split(' ').filter(Boolean);
  return fromEnd ? words.slice(-count) : words.slice(0, count);
};

const roundLevel = (value: number) => Math.round(Math.min(0.9, Math.max(0.1, value)) * 20) / 20;

/** Moods to fall back on when no sound is named outright. */
const MOODS: { pattern: RegExp; name: string; layers: [string, number][] }[] = [
  { pattern: SLEEP_WORDS, name: 'Drifting off', layers: [['gentle-rain', 0.5], ['brown-noise', 0.4], ['deep-atmosphere', 0.35]] },
  { pattern: FOCUS_WORDS, name: 'Deep focus', layers: [['brown-noise', 0.55], ['gentle-rain', 0.35]] },
  { pattern: /\b(morning|wake|waking|sunrise|fresh|energ\w*)\b/, name: 'Morning light', layers: [['birds', 0.5], ['brook', 0.45], ['harp', 0.3]] },
  {
    pattern: /\b(anxious|anxiety|stress|stressed|calm|relax|relaxing|peace|peaceful|unwind|tired|overwhelmed)\b/,
    name: 'Slow tide',
    layers: [['ocean', 0.6], ['warm-textures', 0.35], ['singing-bowls', 0.25]],
  },
];

/** The rule-based suggestion for `description`. Pure, and fast enough to run per keystroke. */
export function suggestSoundscape(description: string): AssistantSuggestion {
  const text = normalise(description);
  const notes: string[] = [];
  const reasons: Record<string, string> = {};
  const levels = new Map<string, number>();
  const excluded = new Set<string>();

  // A word describes the nearest sound: the words looked at stop where the
  // neighbouring sound's own phrase begins or ends.
  // "Piano music" is the piano: a bare "music" beside a named instrument adds nothing,
  // and is dropped before it can split the instrument from the words describing it.
  const found = findSounds(text);
  const instrumentNamed = found.some((match) => getStudioSound(match.soundId)?.category === 'instruments');
  const matches = found.filter(
    (match) => !(instrumentNamed && match.soundId === MUSIC_SOUND_ID && GENERIC_MUSIC.has(`“${match.phrase}”`)),
  );
  matches.forEach((match, index) => {
    const previousEnd = index > 0 ? matches[index - 1].end : 0;
    const nextStart = index < matches.length - 1 ? matches[index + 1].start : text.length;
    const before = wordsBetween(text, previousEnd, match.start, 3);
    if (before.some((word) => NEGATIONS.has(word))) {
      excluded.add(match.soundId);
      return;
    }
    if (levels.has(match.soundId) || excluded.has(match.soundId)) return;

    const sound = getStudioSound(match.soundId)!;
    let level = sound.defaultVolume;
    // The words in the phrase itself describe the sound ("light rain" is gentle rain), not its level.
    if (before.some((word) => QUIET_WORDS.has(word))) level *= 0.7;
    if (before.some((word) => LOUD_WORDS.has(word))) level *= 1.25;
    const around = [
      ...wordsBetween(text, previousEnd, match.start, 6),
      ...wordsBetween(text, match.end, nextStart, 6, false),
    ].join(' ');
    if (/\bbackground\b|\bbehind\b|\bunderneath\b/.test(around)) level *= 0.75;

    levels.set(match.soundId, roundLevel(level));
    reasons[match.soundId] = `“${match.phrase}”`;
  });


  let name = '';
  if (levels.size === 0) {
    const mood = MOODS.find(({ pattern }) => pattern.test(text));
    if (mood) {
      mood.layers.forEach(([soundId, level]) => {
        if (excluded.has(soundId)) return;
        levels.set(soundId, level);
        reasons[soundId] = 'the mood you described';
      });
      name = mood.name;
      notes.push('No sounds were named, so this starts from the mood you described.');
    }
  }

  // An outdoor scene with no air moving in it: a breath of wind.
  const outdoor = text.trim().split(' ').some((word) => OUTDOOR_WORDS.has(word));
  if (
    outdoor &&
    levels.size > 0 &&
    levels.size < 4 &&
    [...levels.keys()].some((id) => OUTDOOR_SOUNDS.has(id)) &&
    !levels.has('gentle-wind') &&
    !excluded.has('gentle-wind')
  ) {
    levels.set('gentle-wind', 0.2);
    reasons['gentle-wind'] = 'added for open air';
    notes.push('A little wind was added so the scene has some air in it; remove it if you prefer.');
  }

  const layers: StudioLayer[] = [...levels.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_LAYERS)
    .map(([soundId, volume]): StudioLayer =>
      soundId === MUSIC_SOUND_ID
        ? { soundId, volume, muted: false, music: composeFor(description) }
        : { soundId, volume, muted: false },
    );
  if (levels.size > MAX_LAYERS) notes.push(`A soundscape holds ${MAX_LAYERS} sounds, so the quietest were left out.`);

  // Length, mode and fades.
  const sleep = SLEEP_WORDS.test(text);
  const focus = FOCUS_WORDS.test(text);
  const mode: PlaybackMode = CONTINUOUS_WORDS.test(text) ? 'continuous' : sleep ? 'sleep' : 'timed';
  const asked = readDuration(description);
  const minutes = asked ?? (sleep ? 45 : focus ? 45 : 15);
  const settings = cleanSettings({
    mode,
    durationMinutes: minutes,
    fadeInSeconds: sleep ? 30 : focus ? 5 : 15,
    fadeOutSeconds: sleep ? 120 : focus || minutes <= 5 ? 15 : 30,
    autoStop: true,
    endBell: !sleep,
  });
  if (sleep && mode === 'sleep') notes.push('Set as a sleep timer: it fades out slowly and stops without a bell.');

  if (!name && layers.length > 0) {
    const names = layers.slice(0, 2).map(layerName);
    name = names.length === 1 ? names[0] : `${names[0]} & ${names[1].toLowerCase()}`;
  }

  return {
    understood: layers.length > 0,
    name: name || 'My soundscape',
    layers,
    reasons,
    settings,
    notes,
  };
}

/** The suggester the app uses today: on the phone, no network. */
export const localSuggester: SoundscapeSuggester = {
  suggest: async (description) => suggestSoundscape(description),
};
