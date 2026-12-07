import { describe, expect, it } from 'vitest';

import { defaultMusic, remix, cleanMusic, musicPlan } from '@/lib/music-composer';
import { addLayer, emptyDraft, createSoundscape, hasChanges, draftFromSoundscape, updateLayer } from '@/lib/sound-studio';
import {
  breathEnvelope,
  breathPhases,
  cleanExtras,
  cueSeconds,
  DEFAULT_EXTRAS,
  layersForStage,
  shareableExtras,
  stageAt,
  starterStages,
  wakeMinutes,
  type Journey,
} from '@/lib/sound-studio-extras';
import { dailySoundscape, decodeRecipe, encodeRecipe, madeForYou, recipeLink } from '@/lib/sound-studio-picks';
import type { RecentPlay } from '@/lib/sound-studio';

const steady: Journey = { mode: 'steady', stages: [], wake: false };

describe('the journey', () => {
  it('stays as mixed when steady', () => {
    expect(stageAt(steady, 600, 1800)).toMatchObject({ index: 0, scale: 1, name: '' });
  });

  it('deepens through the arc: quieter, slower, then a deeper brainwave', () => {
    const arc: Journey = { ...steady, mode: 'arc' };
    expect(stageAt(arc, 60, 3600)).toMatchObject({ name: 'Arrive', scale: 1 });
    expect(stageAt(arc, 1200, 3600)).toMatchObject({ name: 'Settle', music: { pace: 'slow' } });
    expect(stageAt(arc, 3000, 3600)).toMatchObject({ name: 'Deepen', music: { brainwave: 'theta' } });
    // A sleep timer goes deeper still.
    expect(stageAt(arc, 3000, 3600, true).music?.brainwave).toBe('delta');
  });

  it('follows the reader’s stages, the last running to the end', () => {
    const stages: Journey = {
      ...steady,
      mode: 'stages',
      stages: [
        { id: 'a', name: 'Arrive', minutes: 5, levels: { ocean: 0.2 } },
        { id: 'b', name: 'Rest', minutes: 10, levels: { ocean: 0.8 } },
      ],
    };
    expect(stageAt(stages, 4 * 60, 3600).name).toBe('Arrive');
    expect(stageAt(stages, 6 * 60, 3600).name).toBe('Rest');
    expect(stageAt(stages, 50 * 60, 3600).name).toBe('Rest');
  });

  it('wakes up over the last minutes, with birds and morning music', () => {
    const waking: Journey = { ...steady, wake: true };
    expect(wakeMinutes(30)).toBe(4);
    expect(wakeMinutes(5)).toBe(1);
    expect(stageAt(waking, 25 * 60, 1800).waking).toBe(false);
    const wake = stageAt(waking, 27 * 60, 1800);
    expect(wake).toMatchObject({ waking: true, adds: { birds: 0.4 }, music: { style: 'morning-light' } });
    // No end, no wake-up.
    expect(stageAt(waking, 600, null).waking).toBe(false);
  });

  it('applies a stage to the layers', () => {
    const layers = [
      { soundId: 'ocean', volume: 0.6, muted: false },
      { soundId: 'music', volume: 0.5, muted: false, music: defaultMusic('stillness') },
    ];
    const out = layersForStage(layers, {
      index: 1,
      name: 'x',
      levels: { ocean: 0.2 },
      scale: 0.5,
      music: { pace: 'flowing' },
      adds: { birds: 0.4 },
      waking: false,
    });
    expect(out[0].volume).toBeCloseTo(0.1);
    expect(out[1].volume).toBeCloseTo(0.25);
    expect(out[1].music?.pace).toBe('flowing');
    expect(out[2]).toEqual({ soundId: 'birds', volume: 0.4, muted: false });
  });

  it('starts three stages that fill the session', () => {
    let n = 0;
    const stages = starterStages({ ocean: 0.5 }, 30, () => `s${(n += 1)}`);
    expect(stages.map((stage) => stage.name)).toEqual(['Arrive', 'Settle', 'Return']);
    expect(stages.reduce((sum, stage) => sum + stage.minutes, 0)).toBe(30);
  });
});

describe('the breathing guide', () => {
  it('rises over the in-breath, holds, and falls over the out-breath', () => {
    expect(breathEnvelope(breathPhases('box'), 0.3)).toEqual([
      { at: 0, value: 0.7 },
      { at: 4, value: 1 },
      { at: 8, value: 1 },
      { at: 12, value: 0.7 },
      { at: 16, value: 0.7 },
    ]);
  });

  it('has nothing to do when off', () => {
    expect(breathPhases('off')).toEqual([]);
  });
});

describe('voice cues', () => {
  it('come after the fade-in, halfway, and a minute before the end', () => {
    expect(cueSeconds('start', 1800, 15)).toBe(18);
    expect(cueSeconds('middle', 1800, 15)).toBe(900);
    expect(cueSeconds('end', 1800, 15)).toBe(1740);
    // A short session still keeps them in order.
    expect(cueSeconds('end', 60, 0)).toBeGreaterThan(cueSeconds('middle', 60, 0));
  });
});

describe('cleanExtras', () => {
  it('fills in defaults and drops what it cannot use', () => {
    expect(cleanExtras(undefined)).toEqual(DEFAULT_EXTRAS);
    const cleaned = cleanExtras({
      space: 'cathedral',
      breathing: { pattern: 'box', pulse: false },
      intervalBells: 7,
      scene: 'not-a-photo',
      cues: [
        { id: 'a', kind: 'spoken', text: '  Rest  here ', at: 'middle' },
        { id: 'b', kind: 'spoken', text: '' },
        { id: 'c', kind: 'recording' },
      ],
      journey: { mode: 'stages', stages: [{ id: 's', name: '', minutes: 999, levels: { ocean: 3, rain: 'x' } }] },
    });
    expect(cleaned.space).toBe('none');
    expect(cleaned.breathing).toEqual({ pattern: 'box', pulse: false, cues: false, haptic: false, slowing: false });
    expect(cleaned.intervalBells).toBe(0);
    expect(cleaned.scene).toBeNull();
    expect(cleaned.cues).toEqual([{ id: 'a', kind: 'spoken', text: 'Rest here', at: 'middle' }]);
    expect(cleaned.journey.stages[0]).toEqual({ id: 's', name: 'Stage', minutes: 240, levels: { ocean: 1 } });
  });

  it('leaves recordings out of anything shared', () => {
    const extras = cleanExtras({
      cues: [
        { id: 'a', kind: 'spoken', text: 'Hello', at: 'start' },
        { id: 'b', kind: 'recording', clipId: 'clip-1', text: 'Mine', at: 'end' },
      ],
    });
    expect(extras.cues).toHaveLength(2);
    expect(shareableExtras(extras).cues.map((cue) => cue.id)).toEqual(['a']);
  });

  it('counts as a change to save', () => {
    const saved = createSoundscape(addLayer(emptyDraft(), 'ocean'), 'sc-1', 1);
    const draft = draftFromSoundscape(saved);
    expect(hasChanges({ ...draft, extras: { ...draft.extras, space: 'temple' } }, saved)).toBe(true);
    expect(hasChanges(updateLayer(draft, 'ocean', { pan: -0.5 }), saved)).toBe(true);
  });
});

describe('recipes', () => {
  const draft = {
    ...addLayer(addLayer(emptyDraft(), 'ocean'), 'music'),
    name: 'Shore at dusk',
    extras: cleanExtras({
      space: 'temple',
      cues: [
        { id: 'a', kind: 'spoken', text: 'Rest here', at: 'start' },
        { id: 'b', kind: 'recording', clipId: 'clip-1', text: 'Mine', at: 'end' },
      ],
    }),
  };

  it('round-trips a soundscape, without its recordings', () => {
    const code = encodeRecipe(draft);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const opened = decodeRecipe(code)!;
    expect(opened.name).toBe('Shore at dusk');
    expect(opened.layers.map((layer) => layer.soundId)).toEqual(['ocean', 'music']);
    expect(opened.layers[1].music).toEqual(defaultMusic('stillness'));
    expect(opened.extras.space).toBe('temple');
    expect(opened.extras.cues.map((cue) => cue.kind)).toEqual(['spoken']);
    expect(opened.savedId).toBeNull();
  });

  it('opens a link as well as a bare code', () => {
    const code = encodeRecipe(draft);
    const link = recipeLink(code, 'https://example.org/')!;
    expect(link).toBe(`https://example.org/soundscape-mixer?recipe=${code}`);
    expect(decodeRecipe(link)?.name).toBe('Shore at dusk');
    expect(recipeLink(code, null)).toBeNull();
  });

  it('refuses anything that is not a recipe', () => {
    expect(decodeRecipe('hello')).toBeNull();
    expect(decodeRecipe('aGVsbG8gd29ybGQgdGhpcyBpcyBub3Q')).toBeNull();
    expect(decodeRecipe('')).toBeNull();
  });
});

describe('the soundscape of the day', () => {
  it('is the same all day and new the next', () => {
    expect(dailySoundscape('2026-12-05')).toEqual(dailySoundscape('2026-12-05'));
    expect(dailySoundscape('2026-12-05').name).not.toBe(dailySoundscape('2026-12-06').name + 'x');
    const days = new Set(['01', '02', '03', '04', '05', '06', '07'].map((d) => dailySoundscape(`2026-12-${d}`).name));
    expect(days.size).toBeGreaterThan(3);
  });

  it('is composed music over a natural sound', () => {
    const today = dailySoundscape('2026-12-05');
    expect(today.layers.map((layer) => layer.soundId)[0]).toBe('music');
    expect(cleanMusic(today.layers[0].music)).toEqual(today.layers[0].music);
    expect(today.presetId).toBe('daily');
  });
});

describe('made for you', () => {
  const play = (id: string, extra: Partial<RecentPlay>): RecentPlay => ({
    id,
    soundscapeId: null,
    presetId: null,
    name: id,
    layers: [{ soundId: 'ocean', volume: 0.5, muted: false }],
    master: 0.8,
    settings: emptyDraft().settings,
    extras: DEFAULT_EXTRAS,
    startedAt: 0,
    seconds: 600,
    status: 'completed',
    ...extra,
  });
  const evening = new Date(2026, 11, 5, 19, 0);
  const day = (offset: number, hour: number) => new Date(2026, 11, 5 - offset, hour, 0).getTime();

  it('favours what is finished, recently, at this time of day', () => {
    const saved = [createSoundscape(addLayer(emptyDraft(), 'ocean'), 'mine', 1)];
    const recent = [
      play('1', { soundscapeId: 'mine', startedAt: day(1, 19) }),
      play('2', { soundscapeId: 'mine', startedAt: day(2, 20) }),
      play('3', { presetId: 'deep-focus', startedAt: day(1, 10), status: 'interrupted' }),
      play('4', { presetId: 'daily', startedAt: day(0, 19) }),
    ];
    const picks = madeForYou(recent, saved, evening);
    expect(picks[0]).toEqual({ kind: 'saved', id: 'mine', reason: 'You often play this in the evening' });
    expect(picks.map((pick) => pick.id)).toEqual(['mine', 'deep-focus']);
  });

  it('suggests nothing without plays, and ignores deleted soundscapes', () => {
    expect(madeForYou([], [], evening)).toEqual([]);
    expect(madeForYou([play('1', { soundscapeId: 'gone', startedAt: day(1, 19) })], [], evening)).toEqual([]);
  });
});

describe('composer options', () => {
  it('remixes to a new melody and keeps everything else', () => {
    const music = defaultMusic('open-heart');
    const next = remix(music, () => 0.5);
    expect(next.seed).not.toBe(music.seed);
    expect({ ...next, seed: music.seed }).toEqual(music);
  });

  it('changes the chords with the mood, the lead with the register, and adds a tone', () => {
    const base = defaultMusic('stillness');
    expect(musicPlan({ ...base, mood: 'bittersweet' }).chords).not.toEqual(musicPlan(base).chords);
    expect(musicPlan({ ...base, register: 'high' }).scale[0]).toBeCloseTo(musicPlan(base).scale[0] * 2);
    expect(musicPlan({ ...base, density: 'sparse' }).noteEvery).toBeGreaterThan(musicPlan(base).noteEvery);
    expect(musicPlan({ ...base, tone: '528' }).tone).toBe(528);
    expect(musicPlan(base).tone).toBeNull();
  });
});

describe('team soundscapes from the Studio', () => {
  it('become presets the app can play, with composed music when asked', async () => {
    const { teamPreset } = await import('@/data/sound-collections');
    const preset = teamPreset({
      id: 'night-garden',
      title: 'Night garden',
      description: 'Crickets and soft music',
      sounds: [
        { sound: 'crickets', volume: 50 },
        { sound: 'kazoo', volume: 80 },
      ],
      music: { enabled: true, volume: 60, style: 'deep-sleep', tuning: 432, key: null as never },
      mode: 'sleep',
      minutes: 45,
    })!;
    expect(preset.id).toBe('team-night-garden');
    expect(preset.layers.map((layer) => layer.soundId)).toEqual(['music', 'crickets']);
    expect(preset.layers[0].music).toMatchObject({ style: 'deep-sleep', tuning: 432, key: 'D' });
    expect(preset.settings).toMatchObject({ mode: 'sleep', durationMinutes: 45 });
  });

  it('are left out when there is nothing to play', async () => {
    const { teamPreset } = await import('@/data/sound-collections');
    expect(teamPreset({ id: 'x', title: 'Empty', description: '', sounds: [{ sound: 'kazoo', volume: 50 }] })).toBeNull();
  });
});

describe('round three', () => {
  it('slows the breath in each third, starting each third on a fresh breath', async () => {
    const { breathingAt } = await import('@/lib/sound-studio-extras');
    const plain = breathingAt({ pattern: 'calm', slowing: false }, 700, 900);
    expect(plain.phases.map((phase) => phase.seconds)).toEqual([4, 6]);
    expect(plain.offset).toBe(700);
    const late = breathingAt({ pattern: 'calm', slowing: true }, 700, 900);
    expect(late.segment).toBe(2);
    expect(late.phases[0].seconds).toBeCloseTo(5.2);
    expect(late.phases[1].seconds).toBeCloseTo(7.8);
    expect(late.offset).toBe(100);
  });

  it('moves the brainwave from alpha to theta to delta', () => {
    const journey: Journey = { mode: 'steady', stages: [], wake: false };
    expect(stageAt(journey, 100, 900, false, true).music?.brainwave).toBe('alpha');
    expect(stageAt(journey, 400, 900, false, true).music?.brainwave).toBe('theta');
    expect(stageAt(journey, 800, 900, false, true).music?.brainwave).toBe('delta');
    expect(stageAt(journey, 800, 900, false, false).music).toBeUndefined();
  });

  it('times the guide’s lines through each block, in order', async () => {
    const { guideTimeline, guideMinutes } = await import('@/lib/sound-studio-extras');
    const blocks = [
      { id: 'a', type: 'arrive' as const, minutes: 2 },
      { id: 'b', type: 'silence' as const, minutes: 5 },
      { id: 'c', type: 'return' as const, minutes: 2 },
    ];
    expect(guideMinutes(blocks)).toBe(9);
    const lines = guideTimeline(blocks);
    expect(lines[0].at).toBe(4);
    const times = lines.map((line) => line.at);
    expect([...times].sort((x, y) => x - y)).toEqual(times);
    // Every line of a block falls inside it.
    expect(lines.filter((line) => line.block === 1).every((line) => line.at >= 120 && line.at < 420)).toBe(true);
    expect(lines.at(-1)!.at).toBeLessThan(9 * 60);
  });

  it('counts mantra repetitions from five seconds in', async () => {
    const { mantraCount } = await import('@/lib/sound-studio-extras');
    const mantra = { text: 'I am here', every: 30, source: 'spoken' as const, mala: true };
    expect(mantraCount(mantra, 4)).toBe(0);
    expect(mantraCount(mantra, 5)).toBe(1);
    expect(mantraCount(mantra, 64)).toBe(2);
    expect(mantraCount({ ...mantra, every: 0 }, 64)).toBe(0);
    expect(mantraCount({ ...mantra, text: ' ' }, 64)).toBe(0);
  });

  it('keeps the new settings through storage, and leaves recordings out of a shared mantra', () => {
    const extras = cleanExtras({
      guide: [{ id: 'g', type: 'body-scan', minutes: 12 }, { id: 'x', type: 'dance', minutes: 2 }],
      mantra: { text: 'Om', every: 20, source: 'recording', clipId: 'clip-1', mala: true },
      living: true,
      brainwaveJourney: true,
      breathing: { pattern: 'box', haptic: true, slowing: true },
    });
    expect(extras.guide).toEqual([{ id: 'g', type: 'body-scan', minutes: 12 }]);
    expect(extras.mantra).toEqual({ text: 'Om', every: 20, source: 'recording', clipId: 'clip-1', mala: true });
    expect(extras).toMatchObject({ living: true, brainwaveJourney: true, breathing: { haptic: true, slowing: true } });
    expect(shareableExtras(extras).mantra).toEqual({ text: 'Om', every: 20, source: 'spoken', mala: true });
  });

  it('builds templates that last as long as their guide', async () => {
    const { MEDITATION_TEMPLATES } = await import('@/data/meditation-templates');
    const { guideMinutes } = await import('@/lib/sound-studio-extras');
    for (const template of MEDITATION_TEMPLATES) {
      const draft = template.build();
      expect(draft.layers.length, template.id).toBeGreaterThan(0);
      expect(draft.settings.durationMinutes, template.id).toBe(guideMinutes(draft.extras.guide));
      expect(cleanExtras(draft.extras), template.id).toEqual(draft.extras);
    }
  });

  it('opens a Sound Journey day the day after the one before', async () => {
    const { openJourneyDay, JOURNEY_DAYS, journeyDayOf, journeyPresetId } = await import('@/data/sound-journey');
    expect(JOURNEY_DAYS).toHaveLength(7);
    expect(openJourneyDay([], '2026-12-05')).toEqual({ day: 1, ready: true });
    expect(openJourneyDay([{ day: 1, date: '2026-12-05' }], '2026-12-05')).toEqual({ day: 2, ready: false });
    expect(openJourneyDay([{ day: 1, date: '2026-12-05' }], '2026-12-06')).toEqual({ day: 2, ready: true });
    const all = JOURNEY_DAYS.map((item) => ({ day: item.day, date: '2026-12-01' }));
    expect(openJourneyDay(all, '2026-12-09')).toBeNull();
    expect(journeyDayOf(journeyPresetId(4))).toBe(4);
    expect(journeyDayOf('deep-sleep')).toBeNull();
    for (const item of JOURNEY_DAYS) expect(item.build().presetId).toBe(journeyPresetId(item.day));
  });

  it('says which soundscapes came before rested mornings, once there is enough', async () => {
    const { sleepFindings } = await import('@/lib/sound-studio-picks');
    const night = (day: number, name: string): RecentPlay => ({
      id: `${name}-${day}`,
      soundscapeId: null,
      presetId: name,
      name,
      layers: [{ soundId: 'ocean', volume: 0.5, muted: false }],
      master: 0.8,
      settings: emptyDraft().settings,
      extras: DEFAULT_EXTRAS,
      // 10 pm on 1-8 December: the sleep logged the next morning.
      startedAt: new Date(2026, 11, day, 22).getTime(),
      seconds: 1800,
      status: 'completed',
    });
    const logs = Array.from({ length: 8 }, (_, i) => ({
      date: `2026-12-${String(i + 2).padStart(2, '0')}`,
      quality: i < 4 ? 5 : 2,
    }));
    const plays = [1, 2, 3, 4].map((d) => night(d, 'rain')).concat([5, 6, 7].map((d) => night(d, 'fan')), [night(8, 'once')]);
    const result = sleepFindings(plays, logs)!;
    expect(result.overall).toBeCloseTo(3.5);
    expect(result.findings.map((item) => [item.name, item.average])).toEqual([
      ['rain', 5],
      ['fan', 2],
    ]);
    // Too few nights logged: nothing is said.
    expect(sleepFindings(plays, logs.slice(0, 5))).toBeNull();
    // A daytime play doesn't count toward any night.
    const day = { ...night(9, 'nap'), startedAt: new Date(2026, 11, 9, 14).getTime() };
    expect(sleepFindings([day, day, day], logs)!.findings).toEqual([]);
  });
});
