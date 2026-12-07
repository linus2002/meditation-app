import { describe, expect, it } from 'vitest';

import { defaultMusic } from '@/lib/music-composer';
import { addLayer, emptyDraft, withMode } from '@/lib/sound-studio';
import { advancedInUse, listSections, musicBeyondSimple, parseMixerMode } from '@/lib/sound-studio-view';

describe('advancedInUse', () => {
  it('finds nothing in a new soundscape, nor in a plain sleep timer', () => {
    const draft = addLayer(emptyDraft(), 'ocean');
    expect(advancedInUse(draft)).toEqual([]);
    expect(advancedInUse({ ...draft, settings: withMode(draft.settings, 'sleep') })).toEqual([]);
  });

  it('names each hidden section the soundscape uses, in the mixer’s order', () => {
    const draft = addLayer(emptyDraft(), 'ocean');
    const used = advancedInUse({
      layers: draft.layers.map((layer) => ({ ...layer, pan: -0.5 })),
      settings: { ...draft.settings, endBell: false },
      extras: {
        ...draft.extras,
        breathing: { ...draft.extras.breathing, pattern: 'box' },
        guide: [{ id: 'g1', type: 'arrive', minutes: 2 }],
        living: true,
        mantra: { ...draft.extras.mantra, mala: true },
        intervalBells: 5,
      },
    });
    expect(used).toEqual(['Guided meditation', 'Playback', 'Journey', 'Breathing', 'Bells and words', 'Mantra and mala', 'Room and scene']);
  });
});

describe('musicBeyondSimple', () => {
  it('is false for any style as it comes, with its lead and pace changed', () => {
    expect(musicBeyondSimple(defaultMusic('deep-sleep'))).toBe(false);
    expect(musicBeyondSimple({ ...defaultMusic('alpha-calm'), lead: 'harp', pace: 'flowing' })).toBe(false);
  });

  it('is true once a further option is used', () => {
    expect(musicBeyondSimple({ ...defaultMusic(), rhythm: 'shaker' })).toBe(true);
    expect(musicBeyondSimple({ ...defaultMusic(), motif: [0, 2] })).toBe(true);
  });
});

it('lists sections in plain English', () => {
  expect(listSections(['Journey'])).toBe('Journey');
  expect(listSections(['Journey', 'Breathing'])).toBe('Journey and Breathing');
  expect(listSections(['Journey', 'Breathing', 'Room and scene'])).toBe('Journey, Breathing and Room and scene');
});

it('starts in the simple view unless All settings was chosen', () => {
  expect(parseMixerMode(null)).toBe('simple');
  expect(parseMixerMode('junk')).toBe('simple');
  expect(parseMixerMode('advanced')).toBe('advanced');
});
