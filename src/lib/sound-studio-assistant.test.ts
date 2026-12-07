import { describe, expect, it } from 'vitest';

import { getStudioPreset, recommendedPresetIds, STUDIO_COLLECTIONS, STUDIO_PRESETS } from '@/data/sound-collections';
import { composeFor, readDuration, suggestSoundscape } from '@/lib/sound-studio-assistant';
import { cleanLayers, MAX_LAYERS } from '@/lib/sound-studio';

const levels = (description: string) =>
  Object.fromEntries(suggestSoundscape(description).layers.map((layer) => [layer.soundId, layer.volume]));

describe('suggestSoundscape', () => {
  it('builds the lakeside example from the brief', () => {
    const suggestion = suggestSoundscape(
      "I want to feel like I'm sitting beside a peaceful lake during light rainfall, with soft piano music playing in the background.",
    );
    expect(suggestion.understood).toBe(true);
    expect(suggestion.name).toBe('Gentle rain & lake shore');
    const heard = Object.fromEntries(suggestion.layers.map((layer) => [layer.soundId, layer.volume]));
    expect(heard).toEqual({ 'gentle-rain': 0.7, lake: 0.55, piano: 0.3, 'gentle-wind': 0.2 });
    // Loudest first.
    expect(suggestion.layers[0].soundId).toBe('gentle-rain');
    expect(suggestion.reasons.lake).toBe('“lake”');
    expect(suggestion.settings).toMatchObject({ mode: 'timed', fadeInSeconds: 15 });
  });

  it('tells heavy rain from gentle rain', () => {
    expect(levels('a heavy downpour')).toHaveProperty('heavy-rain');
    expect(levels('heavy rain on a tin roof')).not.toHaveProperty('gentle-rain');
  });

  it('turns sounds down when they are described as soft or distant, and up when loud', () => {
    const plain = levels('ocean')['ocean'];
    expect(levels('distant ocean')['ocean']).toBeLessThan(plain);
    expect(levels('loud ocean')['ocean']).toBeGreaterThan(plain);
  });

  it('leaves out what is asked to be left out', () => {
    const heard = levels('a forest at dawn, no birds, without thunder');
    expect(heard).toHaveProperty('forest');
    expect(heard).not.toHaveProperty('birds');
    expect(heard).not.toHaveProperty('thunderstorm');
  });

  it('sets a sleep timer with a long fade when sleep is mentioned', () => {
    const suggestion = suggestSoundscape('rain and brown noise to help me fall asleep');
    expect(suggestion.settings).toMatchObject({ mode: 'sleep', fadeOutSeconds: 120, endBell: false });
  });

  it('plays on until stopped when asked for no timer', () => {
    expect(suggestSoundscape('fan noise all night').settings.mode).toBe('continuous');
  });

  it('reads the length asked for', () => {
    expect(suggestSoundscape('ocean for 45 minutes').settings.durationMinutes).toBe(45);
    expect(suggestSoundscape('ocean for an hour').settings.durationMinutes).toBe(60);
    expect(readDuration('two hours of rain')).toBe(120);
    expect(readDuration('half an hour')).toBe(30);
    expect(readDuration('1.5 hours')).toBe(90);
    expect(readDuration('twenty minutes please')).toBe(20);
    expect(readDuration('rain')).toBeNull();
  });

  it('starts from a mood when no sound is named', () => {
    const suggestion = suggestSoundscape("I'm stressed and need to calm down");
    expect(suggestion.understood).toBe(true);
    expect(suggestion.layers.length).toBeGreaterThan(0);
    expect(suggestion.notes[0]).toMatch(/mood/);
  });

  it('composes music when music is asked for without naming an instrument', () => {
    const music = suggestSoundscape('ocean with some music').layers.find((layer) => layer.soundId === 'music');
    expect(music?.music?.style).toBe('stillness');
    expect(levels('ocean with some music')).not.toHaveProperty('piano');
  });

  it('reads the kind of music asked for', () => {
    const sleepy = suggestSoundscape('432 Hz music to fall asleep, with a soft river').layers;
    const music = sleepy.find((layer) => layer.soundId === 'music')?.music;
    expect(music).toMatchObject({ style: 'deep-sleep', tuning: 432 });
    expect(sleepy.some((layer) => layer.soundId === 'river')).toBe(true);
    expect(composeFor('alpha music for work')).toMatchObject({ style: 'alpha-calm', brainwave: 'alpha' });
    expect(composeFor('morning music in 440')).toMatchObject({ style: 'morning-light', tuning: 440 });
  });

  it('says so when it understood nothing', () => {
    const suggestion = suggestSoundscape('qwerty zxcv');
    expect(suggestion.understood).toBe(false);
    expect(suggestion.layers).toEqual([]);
  });

  it('never suggests more layers than a soundscape holds', () => {
    const suggestion = suggestSoundscape(
      'ocean rain river lake waterfall forest birds wind thunder crickets campfire leaves piano harp flute',
    );
    expect(suggestion.layers).toHaveLength(MAX_LAYERS);
  });
});

describe('presets', () => {
  it('only use sounds that exist, at most a full mix', () => {
    for (const preset of STUDIO_PRESETS) {
      expect(cleanLayers(preset.layers), preset.id).toHaveLength(preset.layers.length);
    }
  });

  it('are all reachable, from collections and from the time of day', () => {
    for (const collection of STUDIO_COLLECTIONS) {
      collection.presetIds.forEach((id) => expect(getStudioPreset(id), id).toBeDefined());
    }
    for (let hour = 0; hour < 24; hour += 1) {
      const ids = recommendedPresetIds(hour);
      expect(ids).toHaveLength(3);
      ids.forEach((id) => expect(getStudioPreset(id), `${hour}:${id}`).toBeDefined());
    }
  });
});
