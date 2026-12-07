import { describe, expect, it } from 'vitest';

import {
  fadeOutPlan,
  headroom,
  layerTargets,
  mixEnvelope,
  perceptualGain,
  SILENT,
} from '@/lib/audio/mix-levels';

describe('perceptualGain', () => {
  it('is silent at zero, full at one, and squared between', () => {
    expect(perceptualGain(0)).toBe(0);
    expect(perceptualGain(1)).toBe(1);
    expect(perceptualGain(0.5)).toBeCloseTo(0.25);
  });

  it('clamps nonsense', () => {
    expect(perceptualGain(-1)).toBe(0);
    expect(perceptualGain(3)).toBe(1);
    expect(perceptualGain(Number.NaN)).toBe(0);
  });
});

describe('headroom', () => {
  it('leaves a single sound alone and trims by the square root of the count', () => {
    expect(headroom(0)).toBe(1);
    expect(headroom(1)).toBe(1);
    expect(headroom(4)).toBeCloseTo(0.5);
    expect(headroom(9)).toBeCloseTo(1 / 3);
  });
});

describe('layerTargets', () => {
  const layers = [
    { key: 'a', volume: 1, muted: false },
    { key: 'b', volume: 0.5, muted: false },
    { key: 'c', volume: 0.8, muted: true },
    { key: 'd', volume: 0, muted: false },
  ];

  it('gives muted and zeroed layers no gain and counts only the audible', () => {
    const { gains, audible } = layerTargets(layers);
    expect(gains.get('a')).toBe(1);
    expect(gains.get('b')).toBeCloseTo(0.25);
    expect(gains.get('c')).toBe(0);
    expect(gains.get('d')).toBe(0);
    expect(audible).toBe(2);
  });

  it('plays a soloed layer alone', () => {
    const { gains, audible } = layerTargets(layers, 'b');
    expect(gains.get('a')).toBe(0);
    expect(gains.get('b')).toBeCloseTo(0.25);
    expect(audible).toBe(1);
  });

  it('ignores a solo for a layer that is no longer there', () => {
    expect(layerTargets(layers, 'gone').audible).toBe(2);
  });
});

describe('mixEnvelope', () => {
  it('fades in and then holds for an open-ended mix', () => {
    expect(mixEnvelope({ from: 0, fadeIn: 30, fadeOut: null })).toEqual([
      { at: 0, value: SILENT, ramp: false },
      { at: 30, value: 1, ramp: true },
    ]);
  });

  it('holds full volume until the fade-out, which ends with the session', () => {
    const points = mixEnvelope({ from: 0, fadeIn: 15, fadeOut: { startsIn: 540, seconds: 60 } });
    expect(points.at(-2)).toEqual({ at: 540, value: 1, ramp: false });
    expect(points.at(-1)).toEqual({ at: 600, value: SILENT, ramp: true });
  });

  it('dips first when a preview becomes a session', () => {
    const points = mixEnvelope({ from: 1, dip: true, fadeIn: 10, fadeOut: null });
    expect(points[1]).toEqual({ at: 0.35, value: SILENT, ramp: true });
    expect(points[2]).toEqual({ at: 10.35, value: 1, ramp: true });
  });

  it('never ramps backwards in time when the session is shorter than the fade-in', () => {
    const points = mixEnvelope({ from: 0, fadeIn: 60, fadeOut: { startsIn: 0, seconds: 20 } });
    // Rises a sixth of the way (10 of 60 seconds) and falls away again.
    expect(points[1].at).toBe(10);
    expect(points[1].value).toBeCloseTo(1 / 6);
    expect(points.at(-1)).toEqual({ at: 20, value: SILENT, ramp: true });
    const times = points.map((point) => point.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('treats no fade-in as a click-free 50 ms rise', () => {
    expect(mixEnvelope({ from: 0, fadeIn: 0, fadeOut: null }).at(-1)).toEqual({ at: 0.05, value: 1, ramp: true });
  });
});

describe('fadeOutPlan', () => {
  it('ends the fade exactly when the session ends', () => {
    expect(fadeOutPlan(600, 60)).toEqual({ startsIn: 540, seconds: 60 });
  });

  it('squeezes the fade into a session shorter than it', () => {
    expect(fadeOutPlan(20, 60)).toEqual({ startsIn: 0, seconds: 20 });
  });

  it('has nothing to plan without a fade or time left', () => {
    expect(fadeOutPlan(600, 0)).toBeNull();
    expect(fadeOutPlan(0, 30)).toBeNull();
  });
});
