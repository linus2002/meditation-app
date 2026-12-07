import { MUSIC_SOUND_ID } from '@/data/sound-library';
import { defaultMusic } from '@/lib/music-composer';
import { cleanSettings, emptyDraft, type SoundscapeDraft, type StudioLayer } from '@/lib/sound-studio';
import { cleanExtras, type StudioExtras } from '@/lib/sound-studio-extras';

/**
 * Sound Journey: seven days that teach Sound Studio one idea at a time, from
 * a single sound to a soundscape that is entirely the reader's own. A day
 * opens the day after the one before it is finished, so it unfolds over a week.
 *
 * Each day's session is recorded with the preset id `journey-day-<n>`, which
 * is how finishing it is noticed (see recordStudioPlay).
 */

export interface JourneyDay {
  day: number;
  title: string;
  /** What the day is about, in a sentence or two. */
  lesson: string;
  /** What to try in the mixer before starting. */
  tryThis: string;
  build: () => SoundscapeDraft;
}

const layer = (soundId: string, volume: number): StudioLayer => ({ soundId, volume, muted: false });

function day(
  n: number,
  title: string,
  lesson: string,
  tryThis: string,
  layers: StudioLayer[],
  minutes: number,
  extras: Partial<StudioExtras> = {},
): JourneyDay {
  return {
    day: n,
    title,
    lesson,
    tryThis,
    build: () => ({
      ...emptyDraft(),
      name: `Day ${n}: ${title}`,
      layers: layers.map((item) => ({ ...item })),
      settings: cleanSettings({ mode: 'timed', durationMinutes: minutes, fadeInSeconds: 15, fadeOutSeconds: 30 }),
      extras: cleanExtras(extras),
      presetId: journeyPresetId(n),
    }),
  };
}

export const JOURNEY_DAYS: JourneyDay[] = [
  day(1, 'One sound', 'Begin with a single sound and simply listen. Notice how it is never quite the same twice.', 'Try the volume: find the level where the rain is there, but not in the way.', [layer('gentle-rain', 0.6)], 5),
  day(2, 'Layers', 'Two or three sounds together make a place. The art is in the balance, not the number.', 'Mute each sound in turn to hear what it adds, then bring the birds down until they feel far off.', [layer('forest', 0.55), layer('brook', 0.4), layer('birds', 0.35)], 7),
  day(3, 'Music of your own', 'Sound Studio can compose music as it plays. Today, make a piece that is yours.', 'Open “Change the music”, pick a style, then tap New melody until one feels right.', [{ soundId: MUSIC_SOUND_ID, volume: 0.55, muted: false, music: defaultMusic('stillness') }, layer('lake', 0.3)], 8),
  day(4, 'Breathing with sound', 'Let the sound breathe with you: it swells as you breathe in and softens as you breathe out.', 'Follow the circle on the session screen. Let your out-breath be the longer one.', [layer('ocean', 0.6)], 8, {
    breathing: { pattern: 'calm', pulse: true, cues: true, haptic: false, slowing: false },
  }),
  day(5, 'A journey', 'A soundscape can change as you go deeper, and brighten again as you come back.', 'Look at the Journey section: the arc deepens on its own, and the wake-up brings you back gently.', [{ soundId: MUSIC_SOUND_ID, volume: 0.5, muted: false, music: defaultMusic('open-heart') }, layer('gentle-wind', 0.25)], 10, {
    journey: { mode: 'arc', stages: [], wake: true },
  }),
  day(6, 'Words', 'A few words can be a place to come back to. Today you’ll hear a short guide and a mantra.', 'In Bells and words, change the mantra to words of your own, or record it in your voice.', [layer('singing-bowls', 0.35), layer('gentle-rain', 0.35)], 10, {
    guide: [
      { id: 'j6-a', type: 'arrive', minutes: 2 },
      { id: 'j6-b', type: 'breath-count', minutes: 6 },
      { id: 'j6-c', type: 'return', minutes: 2 },
    ],
    mantra: { text: 'I am here', every: 30, source: 'spoken', mala: true },
  }),
  day(7, 'Your own', 'Everything you’ve tried is yours to use. Build the soundscape that feels like peace to you, and save it.', 'Change anything: sounds, music, journey, breathing, words. Then save it under your own name.', [layer('gentle-rain', 0.5)], 10),
];

export function journeyPresetId(day: number): string {
  return `journey-day-${day}`;
}

export function journeyDayOf(presetId: string | null): number | null {
  const match = presetId?.match(/^journey-day-(\d)$/);
  return match ? Number(match[1]) : null;
}

/** A finished day, and the local date it was finished on. */
export interface JourneyProgress {
  day: number;
  date: string;
}

/**
 * Which day is open to do on `today`: the first not yet finished, once the
 * day before it was finished on an earlier date. Null when the journey is done.
 */
export function openJourneyDay(done: readonly JourneyProgress[], today: string): { day: number; ready: boolean } | null {
  for (const item of JOURNEY_DAYS) {
    if (done.some((entry) => entry.day === item.day)) continue;
    const previous = done.find((entry) => entry.day === item.day - 1);
    const ready = item.day === 1 || (previous !== undefined && previous.date < today);
    return { day: item.day, ready };
  }
  return null;
}
