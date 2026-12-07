import {
  AirVent,
  AudioWaveform,
  Bell,
  BellRing,
  Bird,
  Brain,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  Droplets,
  Fan,
  Feather,
  Flame,
  Flower2,
  AudioLines,
  CircleDot,
  Disc3,
  Gem,
  Grid2x2,
  Guitar,
  HeartPulse,
  Music4,
  Leaf,
  Moon,
  Mountain,
  Music,
  Music2,
  Orbit,
  Piano,
  Radio,
  Shell,
  Sparkles,
  Sun,
  Trees,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react';

import type { SynthId } from '@/lib/audio/studio-synths';

/**
 * The Sound Studio library: every sound a reader can layer into a soundscape.
 *
 * Each one is generated live by the app's own Web Audio synthesis (see
 * `lib/audio/soundscapes.ts` and `lib/audio/studio-synths.ts`), so there are no
 * audio files to ship, license or fail to load. `synth` names the generator;
 * several entries may share one where the app already had the right sound.
 *
 * `id` is stored in readers' saved soundscapes: never rename one. To retire a
 * sound, leave its entry and drop it from the library lists instead.
 */

export type SoundCategoryId = 'music' | 'nature' | 'instruments' | 'ambient' | 'focus';

export interface SoundCategory {
  id: SoundCategoryId;
  name: string;
  description: string;
  /** Tile gradient, from and to. */
  tint: [string, string];
}

export const SOUND_CATEGORIES: SoundCategory[] = [
  { id: 'music', name: 'Music', description: 'Meditation music you compose yourself', tint: ['#7C6FD6', '#1D9FDA'] },
  { id: 'nature', name: 'Nature', description: 'Rain, water, wind and wild places', tint: ['#23A392', '#61A644'] },
  { id: 'instruments', name: 'Instruments', description: 'Gentle, slowly wandering music', tint: ['#1D9FDA', '#23A392'] },
  { id: 'ambient', name: 'Ambient', description: 'Drones, textures and open space', tint: ['#5B6BD6', '#1D9FDA'] },
  { id: 'focus', name: 'Noise & focus', description: 'Steady sound to cover the room', tint: ['#4A5578', '#7C8AB8'] },
];

export interface StudioSound {
  /** Stored in saved soundscapes. Stable forever. */
  id: string;
  name: string;
  category: SoundCategoryId;
  description: string;
  synth: SynthId;
  icon: LucideIcon;
  /** Where its slider starts: set so a fresh layer sits well in a mix. */
  defaultVolume: number;
  /** Words a description might use for it, for search and the assistant. */
  keywords: string[];
}

/** The composed-music layer's id: its settings travel on the layer (`StudioLayer.music`). */
export const MUSIC_SOUND_ID = 'music';

export const STUDIO_SOUNDS: StudioSound[] = [
  // Music
  { id: MUSIC_SOUND_ID, name: 'Meditation music', category: 'music', synth: 'composer', icon: Music, defaultVolume: 0.6, description: 'Compose your own: style, key, tuning, lead and brainwave tone', keywords: ['meditation music', 'music', 'melody', 'song', 'instrumental', '432', '432 hz', 'healing music', 'calm music', 'relaxing music', 'sleep music', 'alpha', 'delta', 'solfeggio'] },

  // Nature
  { id: 'ocean', name: 'Ocean waves', category: 'nature', synth: 'ocean', icon: Waves, defaultVolume: 0.7, description: 'Long swells breaking and drawing back', keywords: ['ocean', 'sea', 'waves', 'wave', 'beach', 'shore', 'tide', 'surf', 'coast'] },
  { id: 'gentle-rain', name: 'Gentle rain', category: 'nature', synth: 'rain', icon: CloudRain, defaultVolume: 0.7, description: 'Steady rain against a window', keywords: ['rain', 'rainy', 'raining', 'rainfall', 'drizzle', 'shower', 'light rain', 'soft rain', 'gentle rain', 'light rainfall', 'gentle rainfall', 'soft rainfall'] },
  { id: 'heavy-rain', name: 'Heavy rainfall', category: 'nature', synth: 'heavy-rain', icon: CloudRainWind, defaultVolume: 0.65, description: 'A full downpour, close and dense', keywords: ['heavy rain', 'downpour', 'pouring', 'monsoon', 'torrential', 'heavy rainfall', 'typhoon'] },
  { id: 'forest', name: 'Forest ambience', category: 'nature', synth: 'forest', icon: Trees, defaultVolume: 0.6, description: 'Wind in the leaves, distant birds', keywords: ['forest', 'woods', 'woodland', 'trees', 'jungle', 'nature', 'grove'] },
  { id: 'birds', name: 'Birds singing', category: 'nature', synth: 'birds', icon: Bird, defaultVolume: 0.45, description: 'Calls and trills in open air', keywords: ['birds', 'bird', 'birdsong', 'chirping', 'songbirds', 'dawn chorus', 'garden'] },
  { id: 'river', name: 'Flowing river', category: 'nature', synth: 'river', icon: Waves, defaultVolume: 0.6, description: 'A wide body of moving water', keywords: ['river', 'flowing', 'current', 'stream'] },
  { id: 'brook', name: 'Brook', category: 'nature', synth: 'stream', icon: Droplets, defaultVolume: 0.55, description: 'Shallow water running over stones', keywords: ['brook', 'creek', 'babbling', 'trickle'] },
  { id: 'lake', name: 'Lake shore', category: 'nature', synth: 'lake', icon: Shell, defaultVolume: 0.55, description: 'Small waves lapping at the edge', keywords: ['lake', 'lakeside', 'pond', 'lapping', 'lake shore'] },
  { id: 'waterfall', name: 'Waterfall', category: 'nature', synth: 'waterfall', icon: Mountain, defaultVolume: 0.6, description: 'A steady fall of water, roar and spray', keywords: ['waterfall', 'falls', 'cascade'] },
  { id: 'gentle-wind', name: 'Gentle wind', category: 'nature', synth: 'wind', icon: Wind, defaultVolume: 0.4, description: 'Long gusts with a faint whistle', keywords: ['wind', 'breeze', 'breezy', 'gust', 'gusts', 'windy', 'gentle wind', 'mountain'] },
  { id: 'thunderstorm', name: 'Thunderstorm', category: 'nature', synth: 'thunder', icon: CloudLightning, defaultVolume: 0.65, description: 'Rain with thunder rolling far off', keywords: ['thunder', 'thunderstorm', 'storm', 'stormy', 'lightning'] },
  { id: 'crickets', name: 'Night crickets', category: 'nature', synth: 'night', icon: Moon, defaultVolume: 0.5, description: 'Crickets under a low, still hum', keywords: ['crickets', 'cricket', 'night', 'insects', 'summer night', 'evening', 'cicadas'] },
  { id: 'campfire', name: 'Campfire', category: 'nature', synth: 'fireplace', icon: Flame, defaultVolume: 0.55, description: 'A low fire, crackling now and then', keywords: ['fire', 'campfire', 'fireplace', 'crackling', 'hearth', 'cabin', 'bonfire', 'cozy'] },
  { id: 'leaves', name: 'Leaves rustling', category: 'nature', synth: 'leaves', icon: Leaf, defaultVolume: 0.45, description: 'Dry leaves stirring in a light breeze', keywords: ['leaves', 'rustling', 'rustle', 'autumn', 'fall leaves', 'foliage'] },

  // Instruments
  { id: 'piano', name: 'Soft piano', category: 'instruments', synth: 'piano', icon: Piano, defaultVolume: 0.4, description: 'Slow, wandering notes in a quiet room', keywords: ['piano', 'keys', 'soft piano', 'keyboard'] },
  { id: 'bells', name: 'Meditation bells', category: 'instruments', synth: 'temple-bells', icon: Bell, defaultVolume: 0.4, description: 'Deep bells struck now and again', keywords: ['bell', 'bells', 'temple', 'monastery', 'gong'] },
  { id: 'singing-bowls', name: 'Tibetan singing bowls', category: 'instruments', synth: 'bowl', icon: AudioWaveform, defaultVolume: 0.45, description: 'A bowl left ringing, struck again', keywords: ['bowl', 'bowls', 'singing bowl', 'tibetan', 'himalayan'] },
  { id: 'harp', name: 'Harp', category: 'instruments', synth: 'harp', icon: Sparkles, defaultVolume: 0.4, description: 'Rolled chords and single plucked notes', keywords: ['harp', 'angelic', 'heavenly', 'plucked'] },
  { id: 'guitar', name: 'Ambient guitar', category: 'instruments', synth: 'guitar', icon: Guitar, defaultVolume: 0.4, description: 'Open chords drifting into an echo', keywords: ['guitar', 'acoustic', 'strum', 'strumming'] },
  { id: 'flute', name: 'Flute', category: 'instruments', synth: 'flute', icon: Feather, defaultVolume: 0.35, description: 'A breathy line, phrase by phrase', keywords: ['flute', 'bamboo', 'woodwind', 'shakuhachi'] },
  { id: 'strings', name: 'Soft strings', category: 'instruments', synth: 'strings', icon: Music2, defaultVolume: 0.4, description: 'A slow string section, chord to chord', keywords: ['strings', 'violin', 'cello', 'orchestra', 'orchestral', 'string'] },
  { id: 'handpan', name: 'Handpan', category: 'instruments', synth: 'handpan', icon: Disc3, defaultVolume: 0.4, description: 'Round, ringing notes in a gentle minor scale', keywords: ['handpan', 'hang drum', 'steel tongue', 'tongue drum', 'pan drum'] },
  { id: 'kalimba', name: 'Kalimba', category: 'instruments', synth: 'kalimba', icon: Music4, defaultVolume: 0.35, description: 'Little plucked tines, rolling softly', keywords: ['kalimba', 'thumb piano', 'mbira', 'music box'] },
  { id: 'crystal-bowls', name: 'Crystal singing bowls', category: 'instruments', synth: 'crystal-bowls', icon: Gem, defaultVolume: 0.45, description: 'Pure tones that swell and overlap', keywords: ['crystal bowl', 'crystal bowls', 'crystal singing bowls', 'sound bath', 'sound healing'] },
  { id: 'gong', name: 'Gong bath', category: 'instruments', synth: 'gong', icon: CircleDot, defaultVolume: 0.45, description: 'Slow, shimmering gong washes', keywords: ['gong', 'gong bath', 'gongs', 'sound bath'] },
  { id: 'tanpura', name: 'Tanpura drone', category: 'instruments', synth: 'tanpura', icon: AudioLines, defaultVolume: 0.4, description: 'The buzzing, blooming drone of Indian meditation music', keywords: ['tanpura', 'tambura', 'indian drone', 'raga', 'sitar'] },
  { id: 'kulintang', name: 'Kulintang-inspired gongs', category: 'instruments', synth: 'kulintang', icon: Grid2x2, defaultVolume: 0.35, description: 'Small tuned gongs in short, repeating figures', keywords: ['kulintang', 'gong chimes', 'filipino', 'agung'] },
  { id: 'chimes', name: 'Meditation chimes', category: 'instruments', synth: 'chimes', icon: BellRing, defaultVolume: 0.4, description: 'Scattered chimes over a soft bed', keywords: ['chimes', 'wind chimes', 'chime', 'tinkling'] },

  // Ambient
  { id: 'deep-atmosphere', name: 'Deep ambient atmosphere', category: 'ambient', synth: 'atmosphere', icon: Orbit, defaultVolume: 0.5, description: 'A low, slow-breathing wash of sound', keywords: ['ambient', 'atmosphere', 'atmospheric', 'deep', 'ethereal', 'dreamy'] },
  { id: 'space', name: 'Space ambience', category: 'ambient', synth: 'space', icon: Sparkles, defaultVolume: 0.5, description: 'High tones drifting around you', keywords: ['space', 'stars', 'starry', 'cosmic', 'galaxy', 'universe', 'outer space', 'night sky'] },
  { id: 'drones', name: 'Soft atmospheric drones', category: 'ambient', synth: 'drone', icon: AudioWaveform, defaultVolume: 0.45, description: 'Low sustained fifths', keywords: ['drone', 'drones', 'hum', 'humming', 'sustained'] },
  { id: 'warm-textures', name: 'Warm background textures', category: 'ambient', synth: 'pad', icon: Sun, defaultVolume: 0.45, description: 'A slow major chord, gently drifting', keywords: ['warm', 'texture', 'textures', 'pad'] },
  { id: 'cinematic', name: 'Gentle cinematic ambience', category: 'ambient', synth: 'cinematic', icon: Flower2, defaultVolume: 0.45, description: 'Wide, slow chords that swell and settle', keywords: ['cinematic', 'film', 'movie', 'epic', 'soundtrack', 'score'] },
  { id: 'heartbeat', name: 'Heartbeat', category: 'ambient', synth: 'heartbeat', icon: HeartPulse, defaultVolume: 0.35, description: 'A slow, steady pulse, sixty beats a minute', keywords: ['heartbeat', 'heart beat', 'pulse', 'womb'] },
  { id: 'om', name: 'Om drone', category: 'ambient', synth: 'om', icon: Orbit, defaultVolume: 0.4, description: 'A chanted hum, slowly opening and closing', keywords: ['om', 'aum', 'chant', 'chanting', 'mantra'] },

  // Noise and focus
  { id: 'white-noise', name: 'White noise', category: 'focus', synth: 'white', icon: Radio, defaultVolume: 0.45, description: 'Bright, even noise across every pitch', keywords: ['white noise'] },
  { id: 'pink-noise', name: 'Pink noise', category: 'focus', synth: 'pink', icon: Radio, defaultVolume: 0.5, description: 'Softer than white, like steady rain', keywords: ['pink noise'] },
  { id: 'brown-noise', name: 'Brown noise', category: 'focus', synth: 'brown', icon: Radio, defaultVolume: 0.6, description: 'Deep, even noise for focus or sleep', keywords: ['brown noise', 'focus', 'study', 'studying', 'concentrate', 'concentration', 'work', 'working', 'deep work'] },
  { id: 'fan', name: 'Fan ambience', category: 'focus', synth: 'fan', icon: Fan, defaultVolume: 0.55, description: 'A room fan turning steadily', keywords: ['fan', 'electric fan', 'ceiling fan'] },
  { id: 'static', name: 'Gentle static', category: 'focus', synth: 'static', icon: Radio, defaultVolume: 0.35, description: 'Soft hiss with a faint crackle', keywords: ['static', 'radio', 'hiss', 'vinyl', 'crackle'] },
  { id: 'air-conditioning', name: 'Air conditioning', category: 'focus', synth: 'aircon', icon: AirVent, defaultVolume: 0.55, description: 'The low hum and rush of cooled air', keywords: ['air conditioning', 'air conditioner', 'aircon', 'ac', 'hvac', 'vent'] },
  { id: 'theta', name: 'Theta waves', category: 'focus', synth: 'theta', icon: Brain, defaultVolume: 0.4, description: 'A 6 Hz binaural beat; best with headphones', keywords: ['theta', 'binaural', 'brainwaves', 'beats'] },
];

const BY_ID = new Map(STUDIO_SOUNDS.map((sound) => [sound.id, sound]));

export function getStudioSound(id: string): StudioSound | undefined {
  return BY_ID.get(id);
}

export function getSoundCategory(id: SoundCategoryId): SoundCategory {
  return SOUND_CATEGORIES.find((category) => category.id === id) ?? SOUND_CATEGORIES[0];
}
