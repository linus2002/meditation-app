import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const built: { sound: string; stop: ReturnType<typeof vi.fn> }[] = [];

// The synths need a real audio graph; here only the engine's bookkeeping is under test.
vi.mock('@/lib/audio/studio-synths', () => ({
  buildSynth: (sound: string) => {
    const handle = { output: {}, stop: vi.fn() };
    built.push({ sound, stop: handle.stop });
    return handle;
  },
}));
vi.mock('@/lib/audio/soundscapes', () => ({
  createNoiseBuffers: () => ({ white: {}, pink: {}, brown: {} }),
  buildSoundscape: () => ({ output: {}, stop: vi.fn() }),
}));

import { AudioEngine } from '@/lib/audio/engine';

/** An AudioParam that remembers its scheduled events. */
function param(initial = 0) {
  const events: [string, number, number][] = [];
  return {
    value: initial,
    events,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: (v: number, t: number) => events.push(['set', v, t]),
    setTargetAtTime: (v: number, t: number) => events.push(['target', v, t]),
    linearRampToValueAtTime: (v: number, t: number) => events.push(['linear', v, t]),
    exponentialRampToValueAtTime: (v: number, t: number) => events.push(['exp', v, t]),
  };
}

class FakeContext {
  state = 'running';
  currentTime = 5;
  destination = {};
  onstatechange: (() => void) | null = null;
  node = () => ({
    gain: param(1),
    pan: param(0),
    delayTime: param(0),
    frequency: param(0),
    Q: param(0),
    type: '',
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param(),
    fftSize: 0,
    connect: (next: unknown) => next,
    disconnect: vi.fn(),
  });
  createDynamicsCompressor = this.node;
  createGain = this.node;
  createAnalyser = this.node;
  createStereoPanner = this.node;
  createDelay = this.node;
  createBiquadFilter = this.node;
  resume = async () => {};
}

type Internals = { mix: { layers: Map<string, unknown>; fade: { gain: ReturnType<typeof param> } } | null };

beforeEach(() => {
  built.length = 0;
  vi.useFakeTimers();
  const context = new FakeContext();
  vi.stubGlobal('window', {
    AudioContext: function AudioContextStub() {
      return context;
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });
  vi.stubGlobal('navigator', {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const layer = (key: string, volume = 0.5, muted = false) => ({ key, sound: key as never, volume, muted });

describe('AudioEngine studio mix', () => {
  it('plays every layer at once and counts as sounding', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    expect(engine.startMix([layer('rain'), layer('piano')], { master: 0.8 }, { fadeIn: 5 })).toBe(true);
    expect(built.map((item) => item.sound)).toEqual(['rain', 'piano']);
    expect(engine.mixActive).toBe(true);
    expect(engine.isSounding).toBe(true);
  });

  it('adds and removes layers without restarting the others', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    engine.startMix([layer('rain'), layer('piano')], { master: 0.8 }, { fadeIn: 0 });
    engine.updateMix([layer('rain', 0.9), layer('ocean')], { master: 0.8 });

    // Only the new sound was built; the one taken out was stopped; rain played on.
    expect(built.map((item) => item.sound)).toEqual(['rain', 'piano', 'ocean']);
    expect(built[1].stop).toHaveBeenCalled();
    expect(built[0].stop).not.toHaveBeenCalled();
    expect([...(engine as unknown as Internals).mix!.layers.keys()]).toEqual(['rain', 'ocean']);
  });

  it('schedules the end-of-session fade on the audio clock', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    engine.startMix([layer('rain')], { master: 1 }, { fadeIn: 10, fadeOut: { startsIn: 540, seconds: 60 } });
    const fade = (engine as unknown as Internals).mix!.fade.gain;
    // Now is 5 on the fake clock: fully in at 15, held from 545, silent at 605.
    expect(fade.events).toContainEqual(['linear', 1, 15]);
    expect(fade.events).toContainEqual(['set', 1, 545]);
    expect(fade.events.at(-1)?.[2]).toBe(605);
  });

  it('steps aside, and says so, when a soundscape starts elsewhere', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    const preempted = vi.fn();
    engine.onMixPreempted(preempted);
    engine.startMix([layer('rain')], { master: 1 }, { fadeIn: 0 });

    engine.play('ocean');
    expect(preempted).toHaveBeenCalledTimes(1);
    expect(engine.mixActive).toBe(false);
    expect(built[0].stop).toHaveBeenCalled();
  });

  it('does not report a preemption when no mix was playing', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    const preempted = vi.fn();
    engine.onMixPreempted(preempted);
    engine.play('ocean');
    expect(preempted).not.toHaveBeenCalled();
  });

  it('stops every layer and leaves the graph after a stop', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    engine.startMix([layer('rain'), layer('piano')], { master: 1 }, { fadeIn: 0 });
    engine.stopMix(1);
    expect(engine.mixActive).toBe(false);
    expect(engine.isSounding).toBe(false);
    expect(built.every((item) => item.stop.mock.calls.length === 1)).toBe(true);
    vi.runAllTimers();
  });

  it('places a layer between the ears and moves it without rebuilding', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    engine.startMix([{ ...layer('rain'), pan: -0.5 }], { master: 1 }, { fadeIn: 0 });
    const live = (engine as unknown as { mix: { layers: Map<string, { panner: { pan: ReturnType<typeof param> } }> } }).mix.layers.get('rain')!;
    expect(live.panner.pan.value).toBe(-0.5);
    engine.updateMix([{ ...layer('rain'), pan: 0.8 }], { master: 1 });
    expect(live.panner.pan.events).toContainEqual(['target', 0.8, 5]);
    expect(built).toHaveLength(1);
  });

  it('glides the shared room to the chosen space', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    engine.startMix([layer('rain')], { master: 1, space: 'temple' }, { fadeIn: 0 });
    const space = (engine as unknown as { mix: { space: { wet: { gain: ReturnType<typeof param> } } } }).mix.space;
    expect(space.wet.gain.events).toContainEqual(['target', 0.34, 5]);
  });

  it('dips the mix under a voice, and under an audition further still', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    engine.startMix([layer('rain')], { master: 1 }, { fadeIn: 0 });
    const duck = (engine as unknown as { mix: { duck: { gain: ReturnType<typeof param> } } }).mix.duck.gain;
    engine.duckForVoice(true);
    expect(duck.events.at(-1)).toEqual(['target', 0.35, 5]);
    engine.previewSound('ocean');
    expect(duck.events.at(-1)).toEqual(['target', 0.2, 5]);
    engine.stopPreview();
    expect(duck.events.at(-1)).toEqual(['target', 0.35, 5]);
    engine.duckForVoice(false);
    expect(duck.events.at(-1)).toEqual(['target', 1, 5]);
  });

  it('auditions one sound at a time and tells listeners when it ends', async () => {
    const engine = new AudioEngine();
    await engine.resume();
    const changes: (string | null)[] = [];
    engine.onPreviewChange((id) => changes.push(id));
    engine.previewSound('rain', 12);
    engine.previewSound('ocean', 12);
    expect(engine.previewingId).toBe('ocean');
    vi.advanceTimersByTime(12_000);
    expect(engine.previewingId).toBeNull();
    expect(changes).toEqual(['rain', null, 'ocean', null]);
  });
});
