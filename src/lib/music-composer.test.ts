import { describe, expect, it } from 'vitest';

import {
  cleanMusic,
  defaultMusic,
  musicLabel,
  musicPlan,
  MUSIC_STYLES,
  noteFrequency,
  rootMidi,
  surpriseMusic,
} from '@/lib/music-composer';
import {
  addLayer,
  cleanLayers,
  createSoundscape,
  draftFromSoundscape,
  emptyDraft,
  hasChanges,
  layerName,
  layersSummary,
  updateLayer,
} from '@/lib/sound-studio';

describe('tuning and keys', () => {
  it('puts A at 440 or 432 Hz', () => {
    expect(noteFrequency(69)).toBeCloseTo(440);
    expect(noteFrequency(69, 432)).toBeCloseTo(432);
    expect(noteFrequency(81, 432)).toBeCloseTo(864);
  });

  it('roots each key in the bass octave', () => {
    expect(rootMidi('C')).toBe(36);
    expect(rootMidi('D')).toBe(38);
    expect(rootMidi('Bb')).toBe(46);
  });
});

describe('musicPlan', () => {
  it('voices every style as four chords and a lead scale', () => {
    for (const style of MUSIC_STYLES) {
      const plan = musicPlan(defaultMusic(style.id));
      expect(plan.chords).toHaveLength(4);
      expect(plan.scale.length).toBeGreaterThan(4);
      // Pad notes sit above their bass, in an audible range.
      for (const chord of plan.chords) {
        expect(chord.bass).toBeGreaterThan(40);
        expect(chord.notes.every((note) => note > chord.bass && note < 1000)).toBe(true);
      }
    }
  });

  it('moves the whole piece when the tuning changes, and nothing else', () => {
    const at440 = musicPlan({ ...defaultMusic('stillness'), tuning: 440 });
    const at432 = musicPlan({ ...defaultMusic('stillness'), tuning: 432 });
    expect(at432.chords[0].bass / at440.chords[0].bass).toBeCloseTo(432 / 440);
    expect(at432.chordSeconds).toBe(at440.chordSeconds);
  });

  it('slows the lead with the chords', () => {
    const slow = musicPlan({ ...defaultMusic('open-heart'), pace: 'very-slow' });
    const flowing = musicPlan({ ...defaultMusic('open-heart'), pace: 'flowing' });
    expect(slow.chordSeconds).toBeGreaterThan(flowing.chordSeconds);
    expect(slow.noteEvery).toBeGreaterThan(flowing.noteEvery);
  });

  it('adds a binaural beat only when asked, at the named rate', () => {
    expect(musicPlan({ ...defaultMusic('stillness'), brainwave: 'none' }).brainwave).toBeNull();
    expect(musicPlan({ ...defaultMusic('stillness'), brainwave: 'alpha' }).brainwave?.beat).toBe(10);
    expect(musicPlan({ ...defaultMusic('stillness'), brainwave: 'delta' }).brainwave?.beat).toBe(2.5);
  });
});

describe('settings', () => {
  it('reads stored settings back, and puts nonsense right', () => {
    const music = { ...defaultMusic('deep-sleep'), key: 'E' as const, lead: 'flute' as const };
    expect(cleanMusic(JSON.parse(JSON.stringify(music)))).toEqual(music);
    expect(cleanMusic({ style: 'disco', key: 'H', tuning: 415 })).toEqual(defaultMusic('stillness'));
    expect(cleanMusic(null)).toEqual(defaultMusic('stillness'));
  });

  it('labels a piece by style, key and tuning', () => {
    expect(musicLabel(defaultMusic('stillness'))).toBe('Inner stillness · F · 432 Hz');
  });

  it('surprises with something valid', () => {
    let seed = 0;
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 20; i += 1) {
      const music = surpriseMusic(random);
      expect(cleanMusic(music)).toEqual(music);
      expect(music.lead).not.toBe('none');
    }
  });
});

describe('music in a soundscape', () => {
  it('starts as Inner stillness, is named by its style, and is saved with it', () => {
    let draft = addLayer(emptyDraft(), 'music');
    expect(draft.layers[0].music).toEqual(defaultMusic('stillness'));
    expect(layerName(draft.layers[0])).toBe('Inner stillness music');

    draft = updateLayer(draft, 'music', { music: { ...defaultMusic('alpha-calm') } });
    expect(layersSummary(draft.layers)).toBe('Alpha calm music');

    const saved = createSoundscape(draft, 'sc-1', 1);
    expect(saved.layers[0].music?.style).toBe('alpha-calm');
    expect(hasChanges(draftFromSoundscape(saved), saved)).toBe(false);
    const changed = updateLayer(draftFromSoundscape(saved), 'music', { music: { ...saved.layers[0].music!, key: 'G' } });
    expect(hasChanges(changed, saved)).toBe(true);
  });

  it('keeps music settings only on the music layer', () => {
    const layers = cleanLayers([
      { soundId: 'music', volume: 0.5 },
      { soundId: 'ocean', volume: 0.5, music: defaultMusic('stillness') },
    ]);
    expect(layers[0].music).toEqual(defaultMusic('stillness'));
    expect(layers[1].music).toBeUndefined();
  });
});

describe('round three composing', () => {
  it('plays the reader’s own chords once there are at least two', async () => {
    const base = defaultMusic('stillness');
    expect(musicPlan({ ...base, progression: ['home'] }).chords).toEqual(musicPlan(base).chords);
    const own = musicPlan({ ...base, progression: ['home', 'longing', 'rest'] });
    expect(own.chords).toHaveLength(3);
    expect(own.chords[1].bass).toBeCloseTo(noteFrequency(rootMidi('F') - 3, 432));
  });

  it('turns a tapped phrase into notes from the lead scale', () => {
    const plan = musicPlan({ ...defaultMusic('stillness'), motif: [0, 2, 4] });
    expect(plan.motif).toEqual([plan.scale[0], plan.scale[2], plan.scale[4]]);
  });

  it('warms or brightens the pad', () => {
    const base = defaultMusic('stillness');
    expect(musicPlan({ ...base, warmth: 'warm' }).cutoff).toBeLessThan(musicPlan(base).cutoff);
    expect(musicPlan({ ...base, warmth: 'bright' }).cutoff).toBeGreaterThan(musicPlan(base).cutoff);
  });

  it('cleans what it cannot use', () => {
    const music = cleanMusic({ ...defaultMusic('stillness'), pad: 'kazoo', rhythm: 'techno', progression: ['home', 'nope', 'rest'], motif: [0, 9, 3.5, 6] });
    expect(music).toMatchObject({ pad: 'organ', rhythm: 'none', progression: ['home', 'rest'], motif: [0, 6] });
  });
});
