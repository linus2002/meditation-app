import type { PhotoKey } from '@/data/images';
import { getStudioSound, MUSIC_SOUND_ID } from '@/data/sound-library';
import type { MusicStyle } from '@/lib/music-composer';
import type { StudioLayer } from '@/lib/sound-studio';

/**
 * Which of the app's photographs (data/images) stands for a soundscape on its
 * card. A place is the clearest picture of a mix, so the loudest sound that
 * names one (rain, the ocean, a forest, a night) decides; a mix of only
 * instruments, drones or composed music falls back to a picture of its mood.
 * A soundscape with its own scene is shown with that.
 */

/** A photograph for every sound in the library. */
export const SOUND_PHOTOS: Record<string, PhotoKey> = {
  // Nature: where the sound is.
  ocean: 'oceanWave',
  lake: 'mountainValley',
  river: 'mountainValley',
  waterfall: 'mountainValley',
  brook: 'forestBridge',
  'gentle-rain': 'forestBridge',
  'heavy-rain': 'forestBridge',
  thunderstorm: 'duskRidge',
  'gentle-wind': 'duskRidge',
  forest: 'forestLight',
  leaves: 'ancientTree',
  birds: 'morningField',
  crickets: 'nightSky',
  campfire: 'palmDusk',
  // Ambient: open space and night.
  'deep-atmosphere': 'milkyWay',
  drones: 'milkyWay',
  space: 'starfield',
  cinematic: 'duskRidge',
  'warm-textures': 'sunriseHills',
  heartbeat: 'openArms',
  om: 'meditationSunrise',
  // Noise and focus: an even, textured surface.
  'white-noise': 'aerialSea',
  'pink-noise': 'aerialSea',
  'brown-noise': 'aerialSea',
  static: 'aerialSea',
  fan: 'aerialSea',
  'air-conditioning': 'aerialSea',
  theta: 'nightSky',
  // Instruments: struck and ringing ones are a practice; the rest, a sunrise.
  bells: 'meditationSunrise',
  'singing-bowls': 'meditationSunrise',
  'crystal-bowls': 'meditationSunrise',
  gong: 'meditationSunrise',
  tanpura: 'meditationSunrise',
  kulintang: 'meditationSunrise',
  chimes: 'sunriseHills',
  piano: 'sunriseHills',
  harp: 'sunriseHills',
  guitar: 'sunriseHills',
  flute: 'sunriseHills',
  strings: 'sunriseHills',
  handpan: 'sunriseHills',
  kalimba: 'sunriseHills',
};

/** Composed music on its own, by style. */
export const MUSIC_PHOTOS: Record<MusicStyle, PhotoKey> = {
  stillness: 'mountainValley',
  'deep-sleep': 'milkyWay',
  'alpha-calm': 'aerialSea',
  'open-heart': 'openArms',
  'morning-light': 'sunriseHills',
};

/** Categories that name a place, before the ones that don't. */
const PLACE_FIRST = ['nature', 'ambient', 'focus', 'instruments'] as const;

/**
 * Every photograph that would suit a soundscape, best first: its scene, then
 * the places its sounds name (loudest first), then its music's mood.
 */
export function photoCandidates(layers: readonly StudioLayer[], scene?: PhotoKey | null): PhotoKey[] {
  const out: PhotoKey[] = [];
  const add = (photo: PhotoKey | undefined) => {
    if (photo && !out.includes(photo)) out.push(photo);
  };
  add(scene ?? undefined);
  const audible = [...layers].filter((layer) => !layer.muted).sort((a, b) => b.volume - a.volume);
  for (const category of PLACE_FIRST) {
    for (const layer of audible) {
      if (getStudioSound(layer.soundId)?.category === category) add(SOUND_PHOTOS[layer.soundId]);
    }
  }
  const music = layers.find((layer) => layer.soundId === MUSIC_SOUND_ID);
  if (music?.music) add(MUSIC_PHOTOS[music.music.style]);
  add('mountainValley');
  return out;
}

export function soundscapePhoto(layers: readonly StudioLayer[], scene?: PhotoKey | null): PhotoKey {
  return photoCandidates(layers, scene)[0];
}

/** Open, quiet landscapes that suit any soundscape, for when its own would repeat. */
const CALM_FALLBACKS: PhotoKey[] = ['sunriseHills', 'aerialSea', 'duskRidge', 'milkyWay', 'morningField', 'starfield'];

/**
 * Photographs for a list of soundscapes shown together, so neighbours differ:
 * each takes its best photo not already used, then a calm one, and repeats
 * only when every photo is in use.
 */
export function assignPhotos(items: readonly { layers: readonly StudioLayer[]; scene?: PhotoKey | null }[]): PhotoKey[] {
  const used = new Set<PhotoKey>();
  return items.map((item) => {
    const candidates = photoCandidates(item.layers, item.scene);
    const photo =
      candidates.find((candidate) => !used.has(candidate)) ??
      // Out of fitting photos: a calm, placeless one before a repeat.
      CALM_FALLBACKS.find((candidate) => !used.has(candidate)) ??
      candidates[0];
    used.add(photo);
    return photo;
  });
}

// ---- Explore card styles -----------------------------------------------------

/**
 * The three Explore card styles: a colour field (globals.css) and the white
 * figure drawn over it. Music is a row of fading ovals, like a sound dying
 * away; instruments a ring of dots, like a struck bowl; places a striped
 * circle, like a sun over water.
 */
export const CARD_STYLES = {
  aurora: { className: 'card-aurora', figure: 'waves' },
  ember: { className: 'card-ember', figure: 'ring' },
  lilac: { className: 'card-lilac', figure: 'sphere' },
} as const;

export type CardStyle = keyof typeof CARD_STYLES;
export type CardFigure = (typeof CARD_STYLES)[CardStyle]['figure'];

const STYLE_ORDER: CardStyle[] = ['aurora', 'ember', 'lilac'];

/** A soundscape's card style by what it mostly is: places lilac, instruments ember, music aurora. */
export function soundscapeCardStyle(layers: readonly StudioLayer[]): CardStyle {
  const lead = [...layers]
    .filter((layer) => !layer.muted && layer.soundId !== MUSIC_SOUND_ID)
    .sort((a, b) => b.volume - a.volume)[0];
  const category = lead ? getStudioSound(lead.soundId)?.category : undefined;
  if (category === 'instruments') return 'ember';
  if (category) return 'lilac';
  return 'aurora';
}

/**
 * Styles for a two-across grid of soundscapes: each its own where it can, but
 * never the same as the card beside it or the one above it.
 */
export function assignCardStyles(items: readonly { layers: readonly StudioLayer[] }[], columns = 2): CardStyle[] {
  const out: CardStyle[] = [];
  items.forEach((item, index) => {
    const beside = index % columns > 0 ? out[index - 1] : undefined;
    const above = index >= columns ? out[index - columns] : undefined;
    const preferred = soundscapeCardStyle(item.layers);
    const start = STYLE_ORDER.indexOf(preferred);
    const pick =
      STYLE_ORDER.map((_, step) => STYLE_ORDER[(start + step) % STYLE_ORDER.length]).find(
        (style) => style !== beside && style !== above,
      ) ?? preferred;
    out.push(pick);
  });
  return out;
}
