import { MUSIC_SOUND_ID } from '@/data/sound-library';
import { defaultMusic, type MusicSettings, type MusicStyle } from '@/lib/music-composer';
import { cleanSettings, emptyDraft, type PlaybackSettings, type SoundscapeDraft, type StudioLayer } from '@/lib/sound-studio';
import { cleanExtras, guideMinutes, type GuideBlock, type StudioExtras } from '@/lib/sound-studio-extras';
import type { GuideBlockType } from '@/data/guide-scripts';

/**
 * Ready-made guided meditations for Sound Studio: a structure of spoken
 * blocks, with sound, music and breathing chosen to suit it. Opening one
 * loads it into the mixer to play, or to change and save as the reader's own.
 *
 * `id` may be stored (as `template-<id>` in Recently Played): never rename one.
 */

export interface MeditationTemplate {
  id: string;
  name: string;
  description: string;
  build: () => SoundscapeDraft;
}

const layer = (soundId: string, volume: number): StudioLayer => ({ soundId, volume, muted: false });
const music = (volume: number, style: MusicStyle, change: Partial<MusicSettings> = {}): StudioLayer => ({
  soundId: MUSIC_SOUND_ID,
  volume,
  muted: false,
  music: { ...defaultMusic(style), ...change },
});

let blockCount = 0;
const blocks = (...items: [GuideBlockType, number][]): GuideBlock[] =>
  items.map(([type, minutes]) => ({ id: `block-${(blockCount += 1)}`, type, minutes }));

function template(
  id: string,
  name: string,
  description: string,
  layers: StudioLayer[],
  guide: GuideBlock[],
  settings: Partial<PlaybackSettings>,
  extras: Partial<StudioExtras> = {},
): MeditationTemplate {
  return {
    id,
    name,
    description,
    build: () => ({
      ...emptyDraft(),
      name,
      description,
      layers: layers.map((item) => ({ ...item })),
      // The session is as long as the guide.
      settings: cleanSettings({ fadeInSeconds: 15, fadeOutSeconds: 30, ...settings, durationMinutes: guideMinutes(guide) }),
      extras: cleanExtras({ ...extras, guide }),
      presetId: `template-${id}`,
    }),
  };
}

export const MEDITATION_TEMPLATES: MeditationTemplate[] = [
  template(
    'body-scan-sleep',
    'Body scan for sleep',
    'A slow scan from head to toe, then rest, fading out as you drift off',
    [music(0.45, 'deep-sleep'), layer('gentle-rain', 0.4)],
    blocks(['arrive', 2], ['body-scan', 15], ['silence', 13]),
    { mode: 'sleep', fadeInSeconds: 30, fadeOutSeconds: 120 },
    { breathing: { pattern: 'calm', pulse: true, cues: false, haptic: false, slowing: true } },
  ),
  template(
    'yoga-nidra',
    'Yoga Nidra',
    'Deep rest: an intention, a body rotation, breath, a safe place, and a slow return',
    [music(0.5, 'stillness'), layer('brook', 0.3)],
    blocks(['arrive', 3], ['intention', 2], ['body-scan', 10], ['breath-count', 4], ['visualisation', 6], ['intention', 2], ['return', 3]),
    { mode: 'timed' },
    { journey: { mode: 'arc', stages: [], wake: false } },
  ),
  template(
    'loving-kindness',
    'Loving-kindness',
    'Wishing someone you love, yourself and everyone well',
    [music(0.5, 'open-heart'), layer('birds', 0.2)],
    blocks(['arrive', 2], ['loving-kindness', 9], ['open-awareness', 2], ['return', 2]),
    { mode: 'timed' },
  ),
  template(
    'focus-reset',
    '10-minute focus reset',
    'Count the breath, let thoughts pass, and go back to work clearer',
    [layer('brown-noise', 0.35), music(0.4, 'alpha-calm', { brainwave: 'none' })],
    blocks(['arrive', 1], ['breath-count', 6], ['open-awareness', 2], ['return', 1]),
    { mode: 'timed', fadeInSeconds: 5, fadeOutSeconds: 15 },
  ),
  template(
    'panic-pause',
    'Panic pause',
    'Grounding and a slow out-breath, for when feelings are strong and fast',
    [layer('ocean', 0.5)],
    blocks(['grounding', 3], ['breath-count', 4], ['return', 1]),
    { mode: 'timed', fadeInSeconds: 5, fadeOutSeconds: 30, endBell: false },
    { breathing: { pattern: 'calm', pulse: true, cues: true, haptic: true, slowing: false } },
  ),
];

export function getTemplate(id: string): MeditationTemplate | undefined {
  return MEDITATION_TEMPLATES.find((item) => item.id === id);
}
