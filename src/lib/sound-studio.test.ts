import { describe, expect, it } from 'vitest';

import { STUDIO_SOUNDS, getStudioSound } from '@/data/sound-library';
import { isSynthId } from '@/lib/audio/studio-synths';
import { DEFAULT_EXTRAS } from '@/lib/sound-studio-extras';
import {
  addLayer,
  applyDraft,
  cleanSettings,
  createSoundscape,
  DEFAULT_SETTINGS,
  draftFromSoundscape,
  duplicateSoundscape,
  durationLabel,
  effectiveFadeOut,
  emptyDraft,
  hasChanges,
  isStudioRecordId,
  layersSummary,
  MAX_LAYERS,
  MAX_RECENT,
  parseMinutes,
  parseStore,
  removeLayer,
  sessionSeconds,
  soundscapeIdOfRecord,
  studioRecordId,
  updateLayer,
  withMode,
  withRecent,
  type RecentPlay,
} from '@/lib/sound-studio';

describe('the sound library', () => {
  it('has the sounds the brief lists, under unique ids', () => {
    const ids = STUDIO_SOUNDS.map((sound) => sound.id);
    expect(new Set(ids).size).toBe(ids.length);
    const count = (category: string) => STUDIO_SOUNDS.filter((sound) => sound.category === category).length;
    expect(count('nature')).toBeGreaterThanOrEqual(12);
    expect(count('instruments')).toBeGreaterThanOrEqual(8);
    expect(count('ambient')).toBeGreaterThanOrEqual(5);
    expect(count('focus')).toBeGreaterThanOrEqual(6);
  });

  it('gives every sound a generator that exists and a sensible starting level', () => {
    for (const sound of STUDIO_SOUNDS) {
      expect(isSynthId(sound.synth), sound.id).toBe(true);
      expect(sound.defaultVolume).toBeGreaterThan(0);
      expect(sound.defaultVolume).toBeLessThanOrEqual(1);
    }
  });
});

describe('layers', () => {
  it('adds a sound at its own starting level, once', () => {
    const draft = addLayer(emptyDraft(), 'piano');
    expect(draft.layers).toEqual([{ soundId: 'piano', volume: getStudioSound('piano')!.defaultVolume, muted: false }]);
    expect(addLayer(draft, 'piano')).toBe(draft);
  });

  it('ignores unknown sounds and stops at the layer limit', () => {
    expect(addLayer(emptyDraft(), 'kazoo').layers).toHaveLength(0);
    let draft = emptyDraft();
    for (const sound of STUDIO_SOUNDS) draft = addLayer(draft, sound.id);
    expect(draft.layers).toHaveLength(MAX_LAYERS);
  });

  it('changes one layer and leaves the others', () => {
    let draft = addLayer(addLayer(emptyDraft(), 'ocean'), 'piano');
    draft = updateLayer(draft, 'piano', { volume: 1.7, muted: true });
    expect(draft.layers[1]).toEqual({ soundId: 'piano', volume: 1, muted: true });
    expect(draft.layers[0].muted).toBe(false);
    expect(removeLayer(draft, 'ocean').layers.map((layer) => layer.soundId)).toEqual(['piano']);
  });
});

describe('settings', () => {
  it('takes typed lengths in whole minutes, within bounds', () => {
    expect(parseMinutes('90')).toBe(90);
    expect(parseMinutes(' 12.6 ')).toBe(13);
    expect(parseMinutes('0')).toBe(1);
    expect(parseMinutes('9000')).toBe(240);
    expect(parseMinutes('')).toBeNull();
    expect(parseMinutes('soon')).toBeNull();
  });

  it('puts stored settings right', () => {
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings({ mode: 'loud' as never, durationMinutes: -4, fadeInSeconds: 7, autoStop: false })).toEqual({
      ...DEFAULT_SETTINGS,
      durationMinutes: 1,
      autoStop: false,
    });
  });

  it('brings a long fade with the sleep timer, and always stops', () => {
    const sleep = withMode({ ...DEFAULT_SETTINGS, autoStop: false }, 'sleep');
    expect(sleep).toMatchObject({ mode: 'sleep', fadeOutSeconds: 120, autoStop: true });
  });

  it('fades out only when the session stops on its own', () => {
    expect(effectiveFadeOut({ ...DEFAULT_SETTINGS, fadeOutSeconds: 60 })).toBe(60);
    expect(effectiveFadeOut({ ...DEFAULT_SETTINGS, fadeOutSeconds: 60, autoStop: false })).toBe(0);
    expect(effectiveFadeOut({ ...DEFAULT_SETTINGS, mode: 'continuous', fadeOutSeconds: 60 })).toBe(0);
    expect(effectiveFadeOut({ ...DEFAULT_SETTINGS, mode: 'sleep', fadeOutSeconds: 120 })).toBe(120);
  });

  it('labels lengths the way people say them', () => {
    expect(durationLabel({ mode: 'timed', durationMinutes: 30 })).toBe('30 min');
    expect(durationLabel({ mode: 'timed', durationMinutes: 60 })).toBe('1 hr');
    expect(durationLabel({ mode: 'timed', durationMinutes: 90 })).toBe('1 hr 30 min');
    expect(durationLabel({ mode: 'sleep', durationMinutes: 45 })).toBe('Sleep · 45 min');
    expect(durationLabel({ mode: 'continuous', durationMinutes: 45 })).toBe('Continuous');
    expect(sessionSeconds({ mode: 'continuous', durationMinutes: 45 })).toBeNull();
    expect(sessionSeconds({ mode: 'timed', durationMinutes: 45 })).toBe(2700);
  });
});

describe('saving', () => {
  const draft = { ...addLayer(addLayer(emptyDraft(), 'ocean'), 'piano'), name: '  My   ocean  ' };

  it('saves a clean copy and knows when the draft has moved on', () => {
    const saved = createSoundscape(draft, 'sc-1', 100);
    expect(saved.name).toBe('My ocean');
    expect(hasChanges(draftFromSoundscape(saved), saved)).toBe(false);
    expect(hasChanges(updateLayer(draftFromSoundscape(saved), 'piano', { volume: 0.9 }), saved)).toBe(true);
    // Nothing to save until there is a sound.
    expect(hasChanges(emptyDraft(), undefined)).toBe(false);
  });

  it('writes edits over the saved one and keeps its history', () => {
    const saved = { ...createSoundscape(draft, 'sc-1', 100), favorite: true, playCount: 3 };
    const edited = applyDraft(saved, { ...draftFromSoundscape(saved), name: 'Evening' }, 200);
    expect(edited).toMatchObject({ id: 'sc-1', name: 'Evening', favorite: true, playCount: 3, updatedAt: 200 });
  });

  it('duplicates as a fresh, unfavourited copy', () => {
    const saved = { ...createSoundscape(draft, 'sc-1', 100), favorite: true, playCount: 3 };
    expect(duplicateSoundscape(saved, 'sc-2', 300)).toMatchObject({
      id: 'sc-2',
      name: 'My ocean copy',
      favorite: false,
      playCount: 0,
      createdAt: 300,
    });
  });

  it('summarises the layers by name', () => {
    expect(layersSummary([])).toBe('No sounds yet');
    expect(layersSummary(draft.layers)).toBe('Ocean waves and Soft piano');
    const many = ['ocean', 'piano', 'harp', 'flute'].reduce((d, id) => addLayer(d, id), emptyDraft()).layers;
    expect(layersSummary(many)).toBe('Ocean waves, Soft piano and 2 more');
  });
});

describe('practice records', () => {
  it('names a saved soundscape in a form the account sync accepts', () => {
    const id = studioRecordId('sc-lx2k9-ab12c');
    expect(id).toMatch(/^[a-z0-9][a-z0-9-]{0,79}$/);
    expect(isStudioRecordId(id)).toBe(true);
    expect(soundscapeIdOfRecord(id)).toBe('sc-lx2k9-ab12c');
    expect(soundscapeIdOfRecord(studioRecordId(null))).toBeNull();
    expect(isStudioRecordId('morning-clarity')).toBe(false);
  });
});

describe('the stored studio', () => {
  const play = (id: string): RecentPlay => ({
    id,
    soundscapeId: null,
    presetId: null,
    name: 'Rain',
    layers: [{ soundId: 'gentle-rain', volume: 0.7, muted: false }],
    master: 0.8,
    settings: DEFAULT_SETTINGS,
    extras: DEFAULT_EXTRAS,
    startedAt: 1,
    seconds: 60,
    status: 'completed',
  });

  it('keeps the newest plays, one copy each', () => {
    let recent: RecentPlay[] = [];
    for (let i = 0; i < MAX_RECENT + 5; i += 1) recent = withRecent(recent, play(`p${i}`));
    expect(recent).toHaveLength(MAX_RECENT);
    expect(recent[0].id).toBe(`p${MAX_RECENT + 4}`);
    expect(withRecent(recent, play(recent[3].id)).filter((item) => item.id === recent[3].id)).toHaveLength(1);
  });

  it('reads back what it wrote', () => {
    const soundscape = createSoundscape(addLayer(emptyDraft(), 'ocean'), 'sc-1', 5);
    const store = {
      soundscapes: [soundscape],
      favoriteSounds: ['ocean'],
      recent: [play('p1')],
      journeyDone: [{ day: 1, date: '2026-12-05' }],
      removed: [{ id: 'sc-0', at: 4 }],
      favoritesChangedAt: 3,
      recentClearedAt: 2,
    };
    expect(parseStore(JSON.stringify(store))).toEqual(store);
  });

  it('drops what it cannot use rather than throwing', () => {
    expect(parseStore(null).soundscapes).toEqual([]);
    expect(parseStore('{not json').soundscapes).toEqual([]);
    const parsed = parseStore(
      JSON.stringify({
        soundscapes: [
          { id: 'a', name: 'Kept', layers: [{ soundId: 'ocean', volume: 4 }, { soundId: 'kazoo' }, { soundId: 'ocean' }] },
          { name: 'no id' },
          'junk',
        ],
        favoriteSounds: ['ocean', 'ocean', 'kazoo', 3],
        recent: [{ id: 'r', startedAt: 1, layers: [] }],
      }),
    );
    expect(parsed.soundscapes).toHaveLength(1);
    expect(parsed.soundscapes[0].layers).toEqual([{ soundId: 'ocean', volume: 1, muted: false }]);
    expect(parsed.favoriteSounds).toEqual(['ocean']);
    // A play with no sounds left in it cannot be played again.
    expect(parsed.recent).toEqual([]);
  });
});
