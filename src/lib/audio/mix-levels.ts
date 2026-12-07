/**
 * The level arithmetic for the Sound Studio mixer, kept apart from the audio
 * graph so it can be tested on its own.
 */

/** One sound in a running mix, as the engine sees it. */
export interface MixLayerLevel {
  key: string;
  /** The slider, 0-1. */
  volume: number;
  muted: boolean;
}

const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/**
 * Slider position to gain. Loudness is heard logarithmically, so a straight
 * line puts nearly all the change in the bottom fifth of the slider; squaring
 * spreads it out (50% is about -12 dB, 10% about -40 dB) and keeps 0 silent.
 */
export function perceptualGain(volume: number): number {
  const v = clamp01(volume);
  return v * v;
}

/**
 * Make-up gain after the trim. The squared slider and the trim together sit a
 * typical mix (three sounds near half) about 16 dB under one of the app's
 * soundscapes played on its own; this brings it back to roughly the same
 * loudness. A single sound turned fully up overshoots, and the engine's
 * limiter takes care of that.
 */
export const MIX_MAKEUP = 3;

/**
 * Gain staging: the trim on the summed layers. Uncorrelated sounds add in
 * power, so the sum of `n` layers is about √n times louder than one; dividing
 * by √n keeps a full mix near the level of a single sound, and the engine's
 * limiter catches whatever peaks remain.
 */
export function headroom(audibleLayers: number): number {
  return audibleLayers <= 1 ? 1 : 1 / Math.sqrt(audibleLayers);
}

/**
 * The gain each layer should sit at. A soloed layer is heard alone; muted
 * layers keep their slider value, so unmuting puts them back where they were.
 */
export function layerTargets(
  layers: readonly MixLayerLevel[],
  solo: string | null = null,
): { gains: Map<string, number>; audible: number } {
  const soloed = solo !== null && layers.some((layer) => layer.key === solo) ? solo : null;
  const gains = new Map<string, number>();
  let audible = 0;
  for (const layer of layers) {
    const heard = !layer.muted && (soloed === null || layer.key === soloed);
    const gain = heard ? perceptualGain(layer.volume) : 0;
    if (gain > 0) audible += 1;
    gains.set(layer.key, gain);
  }
  return { gains, audible };
}

/** Silence for exponential-safe ramps: a gain of zero cannot be ramped from. */
export const SILENT = 0.0001;

/** A point on the session fader, in seconds from now. */
export interface EnvelopePoint {
  at: number;
  value: number;
  /** Ramp to it from the point before; otherwise jump there. */
  ramp: boolean;
}

/**
 * The whole fade of a session, planned up front so the audio clock carries it
 * out even if the page's timers are throttled or the screen is locked: an
 * optional dip (when a live preview turns into a session), the fade-in, and
 * the end-of-session fade-out, which always finishes as the session ends.
 */
export function mixEnvelope({
  from,
  dip = false,
  fadeIn,
  fadeOut,
}: {
  from: number;
  dip?: boolean;
  fadeIn: number;
  fadeOut: { startsIn: number; seconds: number } | null;
}): EnvelopePoint[] {
  const points: EnvelopePoint[] = [{ at: 0, value: Math.max(SILENT, from), ramp: false }];
  let t = 0;
  if (dip) {
    t = 0.35;
    points.push({ at: t, value: SILENT, ramp: true });
  }
  const inEnd = t + Math.max(0.05, fadeIn);
  const end = fadeOut ? fadeOut.startsIn + fadeOut.seconds : null;

  // Shorter than its own fade-in: rise and fall without ever reaching full.
  if (end !== null && end <= inEnd) {
    const last = Math.max(end, t + 0.02);
    const peak = t + (last - t) / 2;
    points.push({ at: peak, value: Math.min(1, Math.max(SILENT, (peak - t) / Math.max(0.05, fadeIn))), ramp: true });
    points.push({ at: last, value: SILENT, ramp: true });
    return points;
  }
  points.push({ at: inEnd, value: 1, ramp: true });
  if (fadeOut && end !== null) {
    points.push({ at: Math.max(fadeOut.startsIn, inEnd), value: 1, ramp: false });
    points.push({ at: end, value: SILENT, ramp: true });
  }
  return points;
}

/**
 * When to start the end-of-session fade so it is over by the time the session
 * stops: `seconds` long, or squeezed into whatever time is left.
 */
export function fadeOutPlan(remainingSeconds: number, fadeSeconds: number): { startsIn: number; seconds: number } | null {
  if (!(fadeSeconds > 0) || !(remainingSeconds > 0)) return null;
  const seconds = Math.min(fadeSeconds, remainingSeconds);
  return { startsIn: Math.max(0, remainingSeconds - seconds), seconds };
}
