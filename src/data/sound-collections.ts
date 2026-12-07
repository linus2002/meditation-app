import { content, onContentChange, type ContentStudioSoundscape } from '@/content';
import { MUSIC_SOUND_ID } from '@/data/sound-library';
import { cleanMusic, defaultMusic, type MusicSettings, type MusicStyle } from '@/lib/music-composer';
import {
  cleanLayers,
  cleanSettings,
  emptyDraft,
  type PlaybackSettings,
  type SoundscapeDraft,
  type StudioLayer,
} from '@/lib/sound-studio';

/**
 * Ready-made soundscapes for Sound Studio's Featured and Recommended rows.
 * Opening one loads it into the mixer as a starting point; the reader's
 * changes are theirs to save under their own name.
 *
 * `id` may be stored in Recently Played: never rename one.
 */
export interface StudioPreset {
  id: string;
  name: string;
  description: string;
  layers: StudioLayer[];
  master?: number;
  settings: Partial<PlaybackSettings>;
}

const layer = (soundId: string, volume: number): StudioLayer => ({ soundId, volume, muted: false });
/** Composed meditation music, in a style with any of its settings changed. */
const music = (volume: number, style: MusicStyle, change: Partial<MusicSettings> = {}): StudioLayer => ({
  soundId: MUSIC_SOUND_ID,
  volume,
  muted: false,
  music: { ...defaultMusic(style), ...change },
});
/** An hour, as the Quiet Hours sessions are. */
const HOUR = { mode: 'timed', durationMinutes: 60, fadeInSeconds: 30, fadeOutSeconds: 60 } as const;

export const STUDIO_PRESETS: StudioPreset[] = [
  // Composed music, in the spirit of the Quiet Hours sessions.
  {
    id: 'still-water-432',
    name: 'Still water, 432 Hz',
    description: 'Soft, slow tones at 432 Hz with bells drifting over them',
    layers: [music(0.65, 'stillness')],
    settings: HOUR,
  },
  {
    id: 'riverside-calm',
    name: 'Riverside calm',
    description: 'Calm music over a gentle stream, at the water’s edge',
    layers: [music(0.6, 'stillness', { key: 'D', lead: 'harp' }), layer('brook', 0.35)],
    settings: HOUR,
  },
  {
    id: 'sleep-stream',
    name: 'Sleep stream',
    description: 'Low, unhurried music and soft water to drift off to',
    layers: [music(0.6, 'deep-sleep'), layer('river', 0.3)],
    settings: { mode: 'sleep', durationMinutes: 60, fadeInSeconds: 30, fadeOutSeconds: 120 },
  },
  {
    id: 'alpha-calm-music',
    name: 'Alpha calm',
    description: 'Warm, deep tones with an alpha tone beneath; best with headphones',
    layers: [music(0.65, 'alpha-calm')],
    settings: HOUR,
  },
  {
    id: 'alpha-calm-river',
    name: 'Alpha calm, river',
    description: 'Deep, calming music with a soft river beneath it',
    layers: [music(0.6, 'alpha-calm'), layer('river', 0.3)],
    settings: HOUR,
  },
  {
    id: 'ocean-meditation',
    name: 'Ocean meditation',
    description: 'Slow swells under a warm chord and a ringing bowl',
    layers: [layer('ocean', 0.7), layer('warm-textures', 0.3), layer('singing-bowls', 0.25)],
    settings: { mode: 'timed', durationMinutes: 15, fadeInSeconds: 15, fadeOutSeconds: 30 },
  },
  {
    id: 'deep-sleep',
    name: 'Deep sleep atmosphere',
    description: 'Soft rain on deep, even noise, fading as you drift off',
    layers: [layer('gentle-rain', 0.45), layer('brown-noise', 0.45), layer('deep-atmosphere', 0.4)],
    settings: { mode: 'sleep', durationMinutes: 60, fadeInSeconds: 30, fadeOutSeconds: 120 },
  },
  {
    id: 'morning-peace',
    name: 'Morning peace',
    description: 'Birdsong by a brook, with a harp somewhere near',
    layers: [layer('birds', 0.5), layer('brook', 0.45), layer('harp', 0.3)],
    settings: { mode: 'timed', durationMinutes: 10, fadeInSeconds: 15, fadeOutSeconds: 30 },
  },
  {
    id: 'rainy-afternoon',
    name: 'Rainy afternoon',
    description: 'Rain at the window and a piano in the next room',
    layers: [layer('gentle-rain', 0.7), layer('piano', 0.35), layer('gentle-wind', 0.2)],
    settings: { mode: 'timed', durationMinutes: 30, fadeInSeconds: 15, fadeOutSeconds: 60 },
  },
  {
    id: 'forest-mindfulness',
    name: 'Forest mindfulness',
    description: 'Deep woods, stirring leaves and a far-off flute',
    layers: [layer('forest', 0.6), layer('leaves', 0.35), layer('flute', 0.3)],
    settings: { mode: 'timed', durationMinutes: 20, fadeInSeconds: 15, fadeOutSeconds: 30 },
  },
  {
    id: 'evening-relaxation',
    name: 'Evening relaxation',
    description: 'Crickets, a low fire and a guitar drifting',
    layers: [layer('crickets', 0.5), layer('campfire', 0.45), layer('guitar', 0.3)],
    settings: { mode: 'timed', durationMinutes: 20, fadeInSeconds: 15, fadeOutSeconds: 60 },
  },
  {
    id: 'lakeside-rain',
    name: 'Lakeside rain',
    description: 'Light rain on a still lake, a soft piano behind',
    layers: [layer('gentle-rain', 0.7), layer('lake', 0.55), layer('piano', 0.3), layer('gentle-wind', 0.2)],
    settings: { mode: 'timed', durationMinutes: 30, fadeInSeconds: 15, fadeOutSeconds: 60 },
  },
  {
    id: 'deep-focus',
    name: 'Deep focus',
    description: 'Brown noise and rain to cover the room while you work',
    layers: [layer('brown-noise', 0.55), layer('gentle-rain', 0.35)],
    settings: { mode: 'continuous', durationMinutes: 45, fadeInSeconds: 5, fadeOutSeconds: 15 },
  },
  {
    id: 'starlit-drift',
    name: 'Starlit drift',
    description: 'Space, a low drone and scattered chimes for falling asleep',
    layers: [layer('space', 0.55), layer('drones', 0.35), layer('chimes', 0.2)],
    settings: { mode: 'sleep', durationMinutes: 45, fadeInSeconds: 30, fadeOutSeconds: 120 },
  },
  {
    id: 'storm-shelter',
    name: 'Storm shelter',
    description: 'Thunder outside, a fire within and strings to hold it',
    layers: [layer('thunderstorm', 0.6), layer('campfire', 0.4), layer('strings', 0.25)],
    settings: { mode: 'timed', durationMinutes: 30, fadeInSeconds: 15, fadeOutSeconds: 60 },
  },
  {
    id: 'temple-garden',
    name: 'Temple garden',
    description: 'Bells and bowls among birds and running water',
    layers: [layer('bells', 0.4), layer('singing-bowls', 0.35), layer('birds', 0.3), layer('brook', 0.3)],
    settings: { mode: 'timed', durationMinutes: 15, fadeInSeconds: 15, fadeOutSeconds: 30 },
  },
  {
    id: 'waterfall-retreat',
    name: 'Waterfall retreat',
    description: 'A falls through the trees, wide and slow',
    layers: [layer('waterfall', 0.55), layer('birds', 0.3), layer('cinematic', 0.3)],
    settings: { mode: 'timed', durationMinutes: 20, fadeInSeconds: 15, fadeOutSeconds: 30 },
  },
];

export interface StudioCollection {
  id: string;
  name: string;
  description: string;
  presetIds: string[];
}

export const STUDIO_COLLECTIONS: StudioCollection[] = [
  {
    id: 'composed-music',
    name: 'Meditation music',
    description: 'Hour-long music, like Quiet Hours, to make your own',
    presetIds: ['still-water-432', 'riverside-calm', 'sleep-stream', 'alpha-calm-music', 'alpha-calm-river'],
  },
  {
    id: 'sleep',
    name: 'For sleep',
    description: 'Long fades and nothing sudden',
    presetIds: ['deep-sleep', 'starlit-drift', 'lakeside-rain'],
  },
  {
    id: 'nature',
    name: 'Nature escapes',
    description: 'Somewhere else for a while',
    presetIds: ['forest-mindfulness', 'morning-peace', 'waterfall-retreat', 'lakeside-rain'],
  },
  {
    id: 'calm-music',
    name: 'Calm music',
    description: 'Gentle instruments over natural sound',
    presetIds: ['ocean-meditation', 'temple-garden', 'evening-relaxation', 'storm-shelter'],
  },
  {
    id: 'focus',
    name: 'Focus',
    description: 'Steady sound for thinking',
    presetIds: ['deep-focus', 'rainy-afternoon'],
  },
];

const BY_ID = new Map(STUDIO_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Soundscapes from the Serenity team, published in the Studio ("Sound Studio
 * soundscapes") and kept up to date with the rest of the content. Their ids
 * are prefixed so they can never clash with the built-in presets.
 */
export let TEAM_PRESETS: StudioPreset[] = [];

/** One Studio document as a preset, or null if it has nothing the app can play. */
export function teamPreset(doc: ContentStudioSoundscape): StudioPreset | null {
  const layers = cleanLayers([
    ...(doc.music?.enabled
      ? [
          {
            soundId: MUSIC_SOUND_ID,
            volume: (doc.music.volume ?? 60) / 100,
            muted: false,
            music: cleanMusic({ ...defaultMusic((doc.music.style as MusicStyle) ?? 'stillness'), ...dropEmpty(doc.music) }),
          },
        ]
      : []),
    ...(doc.sounds ?? []).map((layer) => ({ soundId: layer.sound, volume: (layer.volume ?? 50) / 100, muted: false })),
  ]);
  if (!doc.id || layers.length === 0) return null;
  return {
    id: `team-${doc.id}`,
    name: doc.title,
    description: doc.description,
    layers,
    settings: cleanSettings({ mode: doc.mode as never, durationMinutes: doc.minutes }),
  };
}

function dropEmpty(value: object): object {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null && entry !== undefined));
}

onContentChange(() => {
  TEAM_PRESETS = (content.studioSoundscapes ?? []).flatMap((doc) => teamPreset(doc) ?? []);
});

export function getStudioPreset(id: string): StudioPreset | undefined {
  return BY_ID.get(id) ?? TEAM_PRESETS.find((preset) => preset.id === id);
}

/** A preset as a draft for the mixer: a starting point, not yet the reader's own. */
export function presetDraft(preset: StudioPreset): SoundscapeDraft {
  return {
    ...emptyDraft(),
    name: preset.name,
    description: preset.description,
    layers: cleanLayers(preset.layers),
    master: preset.master ?? 0.8,
    settings: cleanSettings(preset.settings),
    presetId: preset.id,
  };
}

/** Three presets suited to the hour: waking, working, winding down, sleeping. */
export function recommendedPresetIds(hour: number): string[] {
  if (hour >= 5 && hour < 11) return ['morning-peace', 'temple-garden', 'forest-mindfulness'];
  if (hour >= 11 && hour < 17) return ['deep-focus', 'rainy-afternoon', 'waterfall-retreat'];
  if (hour >= 17 && hour < 21) return ['evening-relaxation', 'ocean-meditation', 'storm-shelter'];
  return ['deep-sleep', 'starlit-drift', 'lakeside-rain'];
}
