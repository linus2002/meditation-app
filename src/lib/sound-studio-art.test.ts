import { describe, expect, it } from 'vitest';

import { photos } from '@/data/images';
import { MEDITATION_TEMPLATES } from '@/data/meditation-templates';
import { getStudioPreset, recommendedPresetIds, STUDIO_COLLECTIONS, STUDIO_PRESETS } from '@/data/sound-collections';
import { MUSIC_SOUND_ID, STUDIO_SOUNDS } from '@/data/sound-library';
import { defaultMusic, MUSIC_STYLES } from '@/lib/music-composer';
import {
  assignCardStyles,
  assignPhotos,
  MUSIC_PHOTOS,
  SOUND_PHOTOS,
  soundscapeCardStyle,
  soundscapePhoto,
} from '@/lib/sound-studio-art';
import { exploreFilters } from '@/lib/sound-studio-explore';
import type { StudioLayer } from '@/lib/sound-studio';

const layer = (soundId: string, volume: number, muted = false): StudioLayer => ({ soundId, volume, muted });
const music = (volume: number, style = defaultMusic().style): StudioLayer => ({
  soundId: MUSIC_SOUND_ID,
  volume,
  muted: false,
  music: defaultMusic(style),
});

describe('soundscapePhoto', () => {
  it('has a real photograph for every sound and every music style', () => {
    for (const sound of STUDIO_SOUNDS) {
      if (sound.id === MUSIC_SOUND_ID) continue;
      expect(photos[SOUND_PHOTOS[sound.id]], sound.id).toBeDefined();
    }
    for (const style of MUSIC_STYLES) expect(photos[MUSIC_PHOTOS[style.id]], style.id).toBeDefined();
  });

  it('pictures the place, even under louder music', () => {
    expect(soundscapePhoto([music(0.8), layer('brook', 0.3)])).toBe(SOUND_PHOTOS.brook);
    expect(soundscapePhoto([layer('piano', 0.7), layer('ocean', 0.4)])).toBe(SOUND_PHOTOS.ocean);
  });

  it('takes the loudest place, leaving out muted sounds', () => {
    expect(soundscapePhoto([layer('ocean', 0.3), layer('forest', 0.6)])).toBe(SOUND_PHOTOS.forest);
    expect(soundscapePhoto([layer('forest', 0.9, true), layer('ocean', 0.3)])).toBe(SOUND_PHOTOS.ocean);
  });

  it('falls back to the music’s style, and keeps a chosen scene', () => {
    expect(soundscapePhoto([music(0.7, 'deep-sleep')])).toBe(MUSIC_PHOTOS['deep-sleep']);
    expect(soundscapePhoto([layer('ocean', 0.5)], 'milkyWay')).toBe('milkyWay');
    expect(soundscapePhoto([])).toBe('mountainValley');
  });
});

describe('assignPhotos', () => {
  it('gives neighbours different photos while they have another that fits', () => {
    const [first, second, third] = assignPhotos([
      { layers: [layer('birds', 0.6), layer('brook', 0.3)] },
      { layers: [layer('birds', 0.5), layer('river', 0.3)] },
      { layers: [layer('birds', 0.5)] },
    ]);
    expect(first).toBe(SOUND_PHOTOS.birds);
    expect(second).toBe(SOUND_PHOTOS.river);
    // Out of fitting photos, a calm landscape rather than a repeat.
    expect(third).not.toBe(first);
    expect(third).not.toBe(second);
  });
});

describe('card styles', () => {
  it('styles a soundscape by what it mostly is', () => {
    expect(soundscapeCardStyle([layer('forest', 0.6), layer('piano', 0.3)])).toBe('lilac');
    expect(soundscapeCardStyle([layer('singing-bowls', 0.6)])).toBe('ember');
    expect(soundscapeCardStyle([layer('brown-noise', 0.6)])).toBe('lilac');
    expect(soundscapeCardStyle([music(0.7)])).toBe('aurora');
  });

  it('never repeats a style beside or above a card', () => {
    const allNature = Array.from({ length: 6 }, () => ({ layers: [layer('forest', 0.6)] }));
    const styles = assignCardStyles(allNature);
    styles.forEach((style, index) => {
      if (index % 2 === 1) expect(style).not.toBe(styles[index - 1]);
      if (index >= 2) expect(style).not.toBe(styles[index - 2]);
    });
    expect(styles[0]).toBe('lilac');
  });
});

describe('exploreFilters', () => {
  const build = (hour: number, teamPresets = [] as typeof STUDIO_PRESETS) =>
    exploreFilters({
      hour,
      recommendedIds: recommendedPresetIds(hour),
      collections: STUDIO_COLLECTIONS,
      templates: MEDITATION_TEMPLATES,
      teamPresets,
      getPreset: getStudioPreset,
    });

  it('starts with what suits the hour, then guided meditations, then each collection', () => {
    expect(build(8).map((filter) => filter.id)).toEqual(['now', 'guided', ...STUDIO_COLLECTIONS.map((c) => c.id)]);
  });

  it('never lists a soundscape twice in one filter', () => {
    for (const hour of [3, 8, 13, 19, 23]) {
      for (const filter of build(hour)) {
        const ids = filter.items.map((item) => item.id);
        expect(new Set(ids).size, `${filter.id} at ${hour}h`).toBe(ids.length);
      }
    }
  });

  it('fills "Right now" for every part of the day, up to six', () => {
    for (const hour of [3, 8, 13, 19]) {
      const now = build(hour)[0];
      expect(now.items.length).toBeGreaterThanOrEqual(3);
      expect(now.items.length).toBeLessThanOrEqual(6);
      expect(now.items.length % 2).toBe(0);
    }
  });

  it('shows the team’s picks only when there are some', () => {
    expect(build(8).some((filter) => filter.id === 'team')).toBe(false);
    expect(build(8, [STUDIO_PRESETS[0]]).map((filter) => filter.id)).toContain('team');
  });
});
