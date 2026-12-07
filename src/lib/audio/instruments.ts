/**
 * Instrument voices and a small room, shared by Sound Studio's instrument
 * sounds (`studio-synths.ts`) and its music composer (`composer.ts`).
 *
 * Each voice schedules itself on the audio clock and disconnects its own nodes
 * when it has finished, like the one-shots in `voices.ts`.
 */
import type { SoundscapeHandle } from '@/lib/audio/soundscapes';

const random = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * A scheduler gap that is near zero the first time it is asked for, then
 * `every` seconds: the lookahead scheduler waits one gap before its first
 * event, which for a chord instrument would mean seconds of silence.
 */
export function startingNow(every: () => number): () => number {
  let first = true;
  return () => {
    if (!first) return every();
    first = false;
    return 0.05;
  };
}

/** Disconnects `nodes` once a stopped handle's fade has finished. */
export function withCleanup(handle: SoundscapeHandle, nodes: AudioNode[]): SoundscapeHandle {
  return {
    output: handle.output,
    stop: (fadeSeconds = 0.8) => {
      handle.stop(fadeSeconds);
      window.setTimeout(
        () =>
          nodes.forEach((node) => {
            try {
              node.disconnect();
            } catch {
              // Already gone.
            }
          }),
        (fadeSeconds + 0.6) * 1000,
      );
    },
  };
}

/**
 * A small room: three damped feedback delays panned apart, mixed under the dry
 * signal. Enough space for a plucked or struck note to bloom, without the cost
 * of a convolution reverb.
 */
export function room(
  ctx: AudioContext,
  destination: AudioNode,
  { wet = 0.3, feedback = 0.42, tone = 2600 }: { wet?: number; feedback?: number; tone?: number } = {},
): { input: GainNode; nodes: AudioNode[] } {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  dry.gain.value = 1;
  input.connect(dry).connect(destination);

  const wetGain = ctx.createGain();
  wetGain.gain.value = wet;
  wetGain.connect(destination);

  const nodes: AudioNode[] = [input, dry, wetGain];
  [0.137, 0.229, 0.311].forEach((time, index) => {
    const delay = ctx.createDelay(1);
    delay.delayTime.value = time;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = tone;
    const back = ctx.createGain();
    back.gain.value = feedback;
    const pan = ctx.createStereoPanner();
    pan.pan.value = [-0.6, 0.6, 0][index];

    input.connect(delay);
    delay.connect(damp).connect(back).connect(delay);
    damp.connect(pan).connect(wetGain);
    nodes.push(delay, damp, back, pan);
  });

  return { input, nodes };
}

// ---- Instrument voices ------------------------------------------------------

/** A soft piano-like note: a few slightly stretched partials that die away. */
export function pianoNote(ctx: AudioContext, destination: AudioNode, frequency: number, when: number, gain: number) {
  const out = ctx.createGain();
  out.gain.value = gain;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = Math.min(5200, frequency * 7);
  out.connect(tone).connect(destination);

  // Low notes ring on; high ones are short, as on the real instrument.
  const decay = Math.min(5.5, Math.max(2.2, 5.5 - frequency / 250));
  const partials: [number, number][] = [
    [1, 1],
    [2, 0.42],
    [3, 0.2],
    [4, 0.12],
    [5, 0.06],
    [6, 0.035],
  ];

  partials.forEach(([n, amp], index) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    // A real string's overtones run slightly sharp of whole multiples.
    osc.frequency.value = frequency * n * Math.sqrt(1 + 0.0003 * n * n);
    const env = ctx.createGain();
    const length = decay / (1 + 0.5 * index);
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(amp, when + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, when + length);
    osc.connect(env).connect(out);
    osc.start(when);
    osc.stop(when + length + 0.05);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
      // The fundamental rings longest, so it closes the note.
      if (index === 0) {
        out.disconnect();
        tone.disconnect();
      }
    };
  });
}

/** A plucked string: a bright attack whose filter closes as it decays. */
export function pluck(
  ctx: AudioContext,
  destination: AudioNode,
  frequency: number,
  when: number,
  {
    gain,
    decay,
    brightness = 8,
    type = 'triangle',
    detune = 0,
  }: { gain: number; decay: number; brightness?: number; type?: OscillatorType; detune?: number },
) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  osc.detune.value = detune;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.8;
  filter.frequency.setValueAtTime(Math.min(12000, frequency * brightness), when);
  filter.frequency.exponentialRampToValueAtTime(Math.max(200, frequency * 1.2), when + decay * 0.5);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, when + decay);

  osc.connect(filter).connect(env).connect(destination);
  osc.start(when);
  osc.stop(when + decay + 0.05);
  osc.onended = () => {
    osc.disconnect();
    filter.disconnect();
    env.disconnect();
  };
}

/** A breathy flute note with a gentle, late vibrato. */
export function fluteNote(
  ctx: AudioContext,
  destination: AudioNode,
  breath: AudioBuffer,
  frequency: number,
  when: number,
  duration: number,
  gain: number,
) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + 0.22);
  env.gain.setValueAtTime(gain, when + duration);
  env.gain.exponentialRampToValueAtTime(0.0001, when + duration + 0.5);

  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 3500;
  env.connect(tone).connect(destination);

  // Vibrato comes in once the note has settled, as a player's does.
  const vibrato = ctx.createOscillator();
  vibrato.frequency.value = 5.2;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, when);
  depth.gain.linearRampToValueAtTime(7, when + Math.min(0.6, duration));
  vibrato.connect(depth);

  const end = when + duration + 0.6;
  const voices = ([
    [1, 1],
    [2, 0.12],
    [3, 0.04],
  ] as const).map(([n, amp]) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency * n;
    depth.connect(osc.detune);
    const level = ctx.createGain();
    level.gain.value = amp;
    osc.connect(level).connect(env);
    osc.start(when);
    osc.stop(end);
    return { osc, level };
  });

  // The air across the embouchure, tuned to the note.
  const air = ctx.createBufferSource();
  air.buffer = breath;
  air.loop = true;
  const airBand = ctx.createBiquadFilter();
  airBand.type = 'bandpass';
  airBand.frequency.value = frequency * 2;
  airBand.Q.value = 6;
  const airLevel = ctx.createGain();
  airLevel.gain.value = 0.35;
  air.connect(airBand).connect(airLevel).connect(env);
  air.start(when, Math.random() * breath.duration);
  air.stop(end);

  vibrato.start(when);
  vibrato.stop(end);
  vibrato.onended = () => {
    [vibrato, depth, air, airBand, airLevel, env, tone].forEach((node) => node.disconnect());
    voices.forEach(({ osc, level }) => {
      osc.disconnect();
      level.disconnect();
    });
  };
}

/** One held chord for the pad instruments: detuned voices under one envelope. */
export function padChord(
  ctx: AudioContext,
  destination: AudioNode,
  frequencies: readonly number[],
  when: number,
  {
    length,
    attack,
    release,
    gain,
    type,
    detune,
  }: { length: number; attack: number; release: number; gain: number; type: OscillatorType; detune: number },
) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(gain, when + attack);
  env.gain.setValueAtTime(gain, when + length - release);
  env.gain.linearRampToValueAtTime(0, when + length);
  env.connect(destination);

  const oscillators = frequencies.flatMap((frequency) =>
    [-detune, detune].map((cents) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = frequency;
      osc.detune.value = cents + random(-2, 2);
      osc.connect(env);
      osc.start(when);
      osc.stop(when + length + 0.1);
      return osc;
    }),
  );
  oscillators[0].onended = () => {
    oscillators.forEach((osc) => osc.disconnect());
    env.disconnect();
  };
}

/** A warbling call: a fast trill gliding up or down. */
export function trill(ctx: AudioContext, destination: AudioNode, when: number) {
  const duration = random(0.35, 0.95);
  const base = random(3200, 4800);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(base, when);
  osc.frequency.linearRampToValueAtTime(base * random(0.85, 1.15), when + duration);

  const flutter = ctx.createOscillator();
  flutter.frequency.value = random(22, 36);
  const flutterDepth = ctx.createGain();
  flutterDepth.gain.value = base * 0.06;
  flutter.connect(flutterDepth).connect(osc.frequency);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(0.032, when + 0.03);
  env.gain.setValueAtTime(0.032, when + duration - 0.06);
  env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

  const pan = ctx.createStereoPanner();
  pan.pan.value = random(-0.8, 0.8);

  osc.connect(env).connect(pan).connect(destination);
  osc.start(when);
  flutter.start(when);
  osc.stop(when + duration + 0.02);
  flutter.stop(when + duration + 0.02);
  osc.onended = () => {
    [osc, flutter, flutterDepth, env, pan].forEach((node) => node.disconnect());
  };
}

// ---- Meditation instruments ---------------------------------------------------------

/** One decaying partial of a struck or plucked voice; tears itself down. */
function partial(
  ctx: AudioContext,
  destination: AudioNode,
  frequency: number,
  when: number,
  { gain, attack, decay, type = 'sine' }: { gain: number; attack: number; decay: number; type?: OscillatorType },
): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  osc.connect(env).connect(destination);
  osc.start(when);
  osc.stop(when + attack + decay + 0.05);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
  };
  return osc;
}

/** A handpan note: a round fundamental, its octave and a soft twelfth, ringing with a slow shimmer. */
export function handpanNote(ctx: AudioContext, destination: AudioNode, frequency: number, when: number, gain = 0.1) {
  partial(ctx, destination, frequency, when, { gain, attack: 0.012, decay: 3.4 });
  partial(ctx, destination, frequency * 2, when, { gain: gain * 0.45, attack: 0.01, decay: 2.2 });
  partial(ctx, destination, frequency * 3, when, { gain: gain * 0.12, attack: 0.008, decay: 1.2 });
  // The metal's slight detuning gives the "wah" of a real pan.
  partial(ctx, destination, frequency * 1.004, when, { gain: gain * 0.35, attack: 0.02, decay: 3 });
}

/** A kalimba tine: bright and short, with the high, slightly inharmonic overtone tines have. */
export function kalimbaNote(ctx: AudioContext, destination: AudioNode, frequency: number, when: number, gain = 0.09) {
  partial(ctx, destination, frequency, when, { gain, attack: 0.004, decay: 1.8 });
  partial(ctx, destination, frequency * 5.9, when, { gain: gain * 0.18, attack: 0.002, decay: 0.25 });
  partial(ctx, destination, frequency * 2.01, when, { gain: gain * 0.15, attack: 0.003, decay: 0.7 });
}

/** A crystal bowl: an almost pure tone that swells, holds and fades over many seconds. */
export function crystalBowl(ctx: AudioContext, destination: AudioNode, frequency: number, when: number, length = 18, gain = 0.05) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(gain, when + length * 0.3);
  env.gain.linearRampToValueAtTime(gain * 0.7, when + length * 0.7);
  env.gain.linearRampToValueAtTime(0, when + length);
  env.connect(destination);
  const oscillators = [
    { ratio: 1, level: 1, detune: -1.5 },
    { ratio: 1, level: 0.8, detune: 1.5 },
    { ratio: 2, level: 0.06, detune: 0 },
  ].map(({ ratio, level, detune }) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = frequency * ratio;
    osc.detune.value = detune;
    const amount = ctx.createGain();
    amount.gain.value = level;
    osc.connect(amount).connect(env);
    osc.start(when);
    osc.stop(when + length + 0.05);
    return { osc, amount };
  });
  oscillators[0].osc.onended = () => {
    oscillators.forEach(({ osc, amount }) => {
      osc.disconnect();
      amount.disconnect();
    });
    env.disconnect();
  };
}

/** Inharmonic gong partials: what makes a gong a gong rather than a bell. */
const GONG_PARTIALS: [number, number][] = [
  [1, 1],
  [1.52, 0.6],
  [2.21, 0.45],
  [2.81, 0.35],
  [3.62, 0.25],
  [4.43, 0.18],
  [5.39, 0.12],
];

/** A gong played as a wash: a slow swell of shimmering partials over a low hum, dying away over ~20 s. */
export function gongWash(ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, frequency: number, when: number, gain = 0.06) {
  GONG_PARTIALS.forEach(([ratio, level], index) => {
    // Higher partials bloom later and fade sooner, as a struck gong's do.
    partial(ctx, destination, frequency * ratio, when + index * 0.15, {
      gain: gain * level,
      attack: 2.5 + index * 0.4,
      decay: 18 - index * 1.8,
    });
  });
  // The mallet's soft contact.
  const air = ctx.createBufferSource();
  air.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = frequency * 4;
  band.Q.value = 1.2;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain * 0.3, when + 1.5);
  env.gain.exponentialRampToValueAtTime(0.0001, when + 6);
  air.connect(band).connect(env).connect(destination);
  air.start(when, Math.random() * noise.duration);
  air.stop(when + 6.1);
  air.onended = () => {
    air.disconnect();
    band.disconnect();
    env.disconnect();
  };
}

/**
 * A tanpura string: a buzzing, slowly blooming pluck. The bridge's "jawari"
 * buzz is a filter that opens a moment after the pluck and closes slowly.
 */
export function tanpuraString(ctx: AudioContext, destination: AudioNode, frequency: number, when: number, gain = 0.05) {
  const length = 5;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 2.5;
  filter.frequency.setValueAtTime(frequency * 2, when);
  filter.frequency.linearRampToValueAtTime(frequency * 9, when + 0.9);
  filter.frequency.exponentialRampToValueAtTime(frequency * 3, when + length);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + 0.08);
  env.gain.exponentialRampToValueAtTime(0.0001, when + length);
  const body = ctx.createGain();
  body.gain.value = 0.6;
  filter.connect(env);
  body.connect(env);
  env.connect(destination);
  const oscillators = [-3, 3].map((cents) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = frequency;
    osc.detune.value = cents;
    osc.connect(filter);
    osc.start(when);
    osc.stop(when + length + 0.05);
    return osc;
  });
  const sine = ctx.createOscillator();
  sine.frequency.value = frequency;
  sine.connect(body);
  sine.start(when);
  sine.stop(when + length + 0.05);
  sine.onended = () => {
    [...oscillators, sine, filter, env, body].forEach((node) => node.disconnect());
  };
}

/** A small tuned gong in the manner of a kulintang: a bright strike with a short, singing, inharmonic ring. */
export function kulintangGong(ctx: AudioContext, destination: AudioNode, frequency: number, when: number, gain = 0.07) {
  partial(ctx, destination, frequency, when, { gain, attack: 0.004, decay: 2.4 });
  partial(ctx, destination, frequency * 2.36, when, { gain: gain * 0.35, attack: 0.003, decay: 1.1 });
  partial(ctx, destination, frequency * 3.9, when, { gain: gain * 0.15, attack: 0.002, decay: 0.5 });
  // The boss's slight wobble.
  partial(ctx, destination, frequency * 0.997, when, { gain: gain * 0.4, attack: 0.01, decay: 2 });
}

// ---- Gentle percussion --------------------------------------------------------------

/** A soft frame drum: a low thump with a little skin. */
export function frameDrum(ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, when: number, gain = 0.25) {
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(78, when);
  osc.frequency.exponentialRampToValueAtTime(52, when + 0.35);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + 0.015);
  env.gain.exponentialRampToValueAtTime(0.0001, when + 0.6);
  osc.connect(env).connect(destination);
  osc.start(when);
  osc.stop(when + 0.65);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
  };
  noiseHit(ctx, destination, noise, when, { filter: 'bandpass', frequency: 900, decay: 0.08, gain: gain * 0.12 });
}

/** A shaker grain: a soft, high hiss. */
export function shakerHit(ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, when: number, gain = 0.05) {
  noiseHit(ctx, destination, noise, when, { filter: 'highpass', frequency: 5000, decay: 0.09, gain, attack: 0.02 });
}

/** An ocean drum tilted slowly: beads washing from one side to the other. */
export function oceanDrumSweep(ctx: AudioContext, destination: AudioNode, noise: AudioBuffer, when: number, length = 3.5, gain = 0.06) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(2200, when);
  band.frequency.linearRampToValueAtTime(3800, when + length / 2);
  band.frequency.linearRampToValueAtTime(2000, when + length);
  band.Q.value = 0.7;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(gain, when + length / 2);
  env.gain.linearRampToValueAtTime(0, when + length);
  const pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(-0.6, when);
  pan.pan.linearRampToValueAtTime(0.6, when + length);
  source.connect(band).connect(env).connect(pan).connect(destination);
  source.start(when, Math.random() * noise.duration);
  source.stop(when + length + 0.05);
  source.onended = () => {
    [source, band, env, pan].forEach((node) => node.disconnect());
  };
}

function noiseHit(
  ctx: AudioContext,
  destination: AudioNode,
  noise: AudioBuffer,
  when: number,
  { filter, frequency, decay, gain, attack = 0.003 }: { filter: BiquadFilterType; frequency: number; decay: number; gain: number; attack?: number },
) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const shape = ctx.createBiquadFilter();
  shape.type = filter;
  shape.frequency.value = frequency;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  source.connect(shape).connect(env).connect(destination);
  source.start(when, Math.random() * Math.max(0, noise.duration - 1));
  source.stop(when + attack + decay + 0.05);
  source.onended = () => {
    [source, shape, env].forEach((node) => node.disconnect());
  };
}
