/**
 * The extra sounds Sound Studio offers on top of the app's soundscapes.
 *
 * Like every other sound in Serenity these are synthesized live with the Web
 * Audio API rather than played from recordings: nothing to download, nothing
 * to license, and an endless loop with no seam, because nothing repeats. Each
 * builder follows the soundscape conventions in `soundscapes.ts`: it fades
 * itself in, schedules its scattered events against the audio clock, and tears
 * every node down when stopped.
 *
 * The instruments are generative: notes are chosen from a pentatonic (or
 * otherwise consonant) set as they play, so any two of them can sit together
 * and nothing ever lands as a wrong note.
 */
import { attachLfo } from '@/lib/audio/noise';
import {
  buildSoundscape,
  createScheduler,
  finish,
  noiseBed,
  noiseBurst,
  oscPair,
  soundscapes,
  type BuildContext,
  type SoundscapeHandle,
  type SoundscapeId,
} from '@/lib/audio/soundscapes';
import {
  crystalBowl,
  fluteNote,
  gongWash,
  handpanNote,
  kalimbaNote,
  kulintangGong,
  padChord,
  pianoNote,
  pluck,
  room,
  startingNow,
  tanpuraString,
  trill,
  withCleanup,
} from '@/lib/audio/instruments';
import { birdCall, droplet, rustle, strikeBell } from '@/lib/audio/voices';
import type { NoiseColor } from '@/lib/audio/noise';
import { buildMusic } from '@/lib/audio/composer';
import { cleanMusic } from '@/lib/music-composer';

/** Sounds built here, beyond the shared soundscapes. */
export type StudioSynthId =
  | 'heavy-rain'
  | 'birds'
  | 'river'
  | 'lake'
  | 'waterfall'
  | 'leaves'
  | 'piano'
  | 'temple-bells'
  | 'harp'
  | 'guitar'
  | 'flute'
  | 'strings'
  | 'atmosphere'
  | 'space'
  | 'cinematic'
  | 'white'
  | 'pink'
  | 'fan'
  | 'static'
  | 'aircon'
  | 'handpan'
  | 'kalimba'
  | 'crystal-bowls'
  | 'gong'
  | 'tanpura'
  | 'kulintang';

/**
 * Anything the studio mixer can play: a shared soundscape, a studio synth, or
 * `composer`, the reader's own meditation music (which takes its settings).
 */
export type SynthId = SoundscapeId | StudioSynthId | 'composer';

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

// ---- Nature -----------------------------------------------------------------

function buildHeavyRain({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  // A denser, broader downpour than the light rain, with more weight below.
  const body = noiseBed(ctx, out, buffers.white, now, { filter: 'highpass', frequency: 420, gain: 0.2 });
  const air = ctx.createBiquadFilter();
  air.type = 'lowpass';
  air.frequency.value = 7000;
  body.level.disconnect();
  body.level.connect(air).connect(out);

  const splash = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 1200, q: 0.5, gain: 0.16 });
  const rumble = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 220, gain: 0.16 });
  const surge = attachLfo(ctx, splash.level.gain, { frequency: 0.04, depth: 0.05, when: now });

  const clearDrops = createScheduler(
    ctx,
    (when) => droplet(ctx, out, buffers.white, when),
    () => random(0.03, 0.14),
  );

  return withCleanup(
    finish(ctx, out, 0.85, [body.source, splash.source, rumble.source, surge.osc], [clearDrops]),
    [air],
  );
}

function buildBirds({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  // Open air far off, so the calls have somewhere to sit.
  const air = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 2400, q: 0.4, gain: 0.035 });

  const clearCalls = createScheduler(ctx, (when) => birdCall(ctx, out, when), () => random(1.2, 4));
  const clearTrills = createScheduler(ctx, (when) => trill(ctx, out, when), () => random(3.5, 9));

  return finish(ctx, out, 1, [air.source], [clearCalls, clearTrills]);
}

function buildRiver({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  // Wider and deeper than the brook: a body of moving water, not a trickle.
  const depth = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 520, gain: 0.3 });
  const body = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 900, q: 0.5, gain: 0.22 });
  const surface = noiseBed(ctx, out, buffers.white, now, { filter: 'bandpass', frequency: 2500, q: 1.1, gain: 0.03 });

  const flow = attachLfo(ctx, body.shape.frequency, { frequency: 0.06, depth: 220, when: now });
  const ripple = attachLfo(ctx, surface.shape.frequency, { frequency: 0.2, depth: 600, when: now });

  const clearBubbles = createScheduler(
    ctx,
    (when) => droplet(ctx, out, buffers.white, when),
    () => random(0.3, 1.2),
  );

  return finish(
    ctx,
    out,
    0.85,
    [depth.source, body.source, surface.source, flow.osc, ripple.osc],
    [clearBubbles],
  );
}

function buildLake({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  // Small waves lapping at a shore: a low wash rising and falling every few seconds.
  const wash = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 380, gain: 0.24 });
  const lap = attachLfo(ctx, wash.level.gain, { frequency: 0.2, depth: 0.1, when: now });
  const open = attachLfo(ctx, wash.shape.frequency, { frequency: 0.2, depth: 130, when: now });

  const edge = noiseBed(ctx, out, buffers.white, now, { filter: 'bandpass', frequency: 1800, q: 0.7, gain: 0.016 });
  const edgeLap = attachLfo(ctx, edge.level.gain, { frequency: 0.2, depth: 0.012, when: now });

  const drips = ctx.createGain();
  drips.gain.value = 0.5;
  drips.connect(out);
  const clearDrips = createScheduler(
    ctx,
    (when) => droplet(ctx, drips, buffers.white, when),
    () => random(0.8, 2.5),
  );

  return withCleanup(
    finish(ctx, out, 1, [wash.source, edge.source, lap.osc, open.osc, edgeLap.osc], [clearDrips]),
    [drips],
  );
}

function buildWaterfall({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  // A steady wall of water: the fall, the roar where it lands, and the spray.
  const fall = noiseBed(ctx, out, buffers.pink, now, { filter: 'lowpass', frequency: 6000, gain: 0.34 });
  const roar = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 250, gain: 0.28 });
  const spray = noiseBed(ctx, out, buffers.white, now, { filter: 'highpass', frequency: 4000, gain: 0.035 });
  const sway = attachLfo(ctx, fall.shape.frequency, { frequency: 0.03, depth: 900, when: now });

  return finish(ctx, out, 0.8, [fall.source, roar.source, spray.source, sway.osc], []);
}

function buildLeaves({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  const breeze = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 1800, q: 0.6, gain: 0.08 });
  const gust = attachLfo(ctx, breeze.level.gain, { frequency: 0.06, depth: 0.05, when: now });

  const clearRustle = createScheduler(
    ctx,
    (when) => {
      rustle(ctx, out, buffers.white, when);
      // Leaves rarely move alone; often a second patch answers.
      if (Math.random() < 0.35) rustle(ctx, out, buffers.white, when + random(0.2, 0.6));
    },
    () => random(0.6, 2.2),
  );

  return finish(ctx, out, 1, [breeze.source, gust.osc], [clearRustle]);
}

// ---- Instruments --------------------------------------------------------------

/** C major pentatonic, C4 to A5. */
const PIANO_SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];
const PIANO_BASS = [130.81, 98, 110, 164.81];

function buildPiano({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.34, feedback: 0.45 });

  // A slow, wandering line: mostly steps, sometimes a harmony, a bass note now and then.
  let index = 4;
  let count = 0;
  let rest = false;
  const clearNotes = createScheduler(
    ctx,
    (when) => {
      index = Math.min(PIANO_SCALE.length - 1, Math.max(0, index + pick([-2, -1, -1, 1, 1, 2, 0])));
      pianoNote(ctx, space.input, PIANO_SCALE[index], when, random(0.08, 0.12));
      if (Math.random() < 0.25 && index >= 2) {
        pianoNote(ctx, space.input, PIANO_SCALE[index - 2], when + 0.03, 0.06);
      }
      count += 1;
      if (count % 5 === 1) pianoNote(ctx, space.input, pick(PIANO_BASS), when, 0.09);
      rest = Math.random() < 0.12;
    },
    () => random(1.4, 3.6) + (rest ? 3 : 0),
  );

  return withCleanup(finish(ctx, out, 0.9, [], [clearNotes]), space.nodes);
}

const BELL_PITCHES = [174.61, 196, 220, 261.63];

function buildTempleBells({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  // A faint stillness between strikes, so the layer never reads as switched off.
  const hush = noiseBed(ctx, out, buffers.pink, now, { filter: 'lowpass', frequency: 500, gain: 0.025 });

  const clearBells = createScheduler(
    ctx,
    (when) =>
      strikeBell(ctx, out, {
        frequency: pick(BELL_PITCHES),
        gain: 0.13,
        decay: 13,
        when,
        pan: random(-0.4, 0.4),
      }),
    () => random(8, 16),
  );

  return finish(ctx, out, 1, [hush.source], [clearBells]);
}

/** G major pentatonic across two octaves, for rolled harp chords. */
const HARP_SCALE = [196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33, 659.25, 783.99];

function buildHarp({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.32, feedback: 0.4, tone: 3200 });

  const string = (frequency: number, when: number, gain: number) => {
    pluck(ctx, space.input, frequency, when, { gain, decay: 3.2, brightness: 8 });
    pluck(ctx, space.input, frequency * 2, when, { gain: gain * 0.25, decay: 1.6, type: 'sine' });
  };

  const clearPlucks = createScheduler(
    ctx,
    (when) => {
      if (Math.random() < 0.45) {
        // A rolled chord, rising.
        const root = Math.floor(random(0, 4));
        const notes = Math.floor(random(4, 7));
        const spacing = random(0.12, 0.17);
        for (let i = 0; i < notes; i += 1) {
          const at = root + i * 2 - (i > 2 ? 1 : 0);
          string(HARP_SCALE[Math.min(HARP_SCALE.length - 1, at)], when + i * spacing, 0.07);
        }
      } else {
        string(pick(HARP_SCALE.slice(3)), when, 0.075);
      }
    },
    () => random(2.5, 5),
  );

  return withCleanup(finish(ctx, out, 0.9, [], [clearPlucks]), space.nodes);
}

/** Open voicings: Em9, Cmaj7, G6/9 and Dsus2. */
const GUITAR_CHORDS = [
  [82.41, 123.47, 146.83, 185, 196, 246.94],
  [130.81, 196, 246.94, 329.63],
  [98, 146.83, 220, 246.94, 329.63],
  [146.83, 220, 293.66, 329.63],
];

function buildGuitar({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.3, feedback: 0.38, tone: 2400 });

  // A long echo, the way an ambient player sets up the pedalboard.
  const echo = ctx.createDelay(1.5);
  echo.delayTime.value = 0.42;
  const echoBack = ctx.createGain();
  echoBack.gain.value = 0.28;
  const echoLevel = ctx.createGain();
  echoLevel.gain.value = 0.25;
  const body = ctx.createBiquadFilter();
  body.type = 'lowpass';
  body.frequency.value = 2800;
  body.connect(space.input);
  body.connect(echo);
  echo.connect(echoBack).connect(echo);
  echo.connect(echoLevel).connect(space.input);

  let chord = 0;
  const clearStrums = createScheduler(
    ctx,
    (when) => {
      GUITAR_CHORDS[chord].forEach((frequency, i) => {
        [-4, 4].forEach((detune) =>
          pluck(ctx, body, frequency, when + i * 0.03, {
            gain: 0.03,
            decay: 2.8,
            brightness: 6,
            type: 'sawtooth',
            detune,
          }),
        );
      });
      // Sometimes a single high note rings out over the chord.
      if (Math.random() < 0.3) {
        pluck(ctx, body, pick([493.88, 587.33, 659.25]), when + random(1.6, 2.4), {
          gain: 0.045,
          decay: 2.4,
          brightness: 5,
          type: 'sawtooth',
        });
      }
      chord = (chord + 1) % GUITAR_CHORDS.length;
    },
    () => random(4.5, 7),
  );

  return withCleanup(finish(ctx, out, 0.9, [], [clearStrums]), [
    ...space.nodes,
    echo,
    echoBack,
    echoLevel,
    body,
  ]);
}

/** D minor pentatonic, around the flute's middle register. */
const FLUTE_SCALE = [293.66, 349.23, 392, 440, 523.25, 587.33, 698.46];

function buildFlute({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.36, feedback: 0.46, tone: 3000 });

  // Phrases of a few notes, then a breath.
  let index = 3;
  let left = 0;
  let gap = 1;
  const clearNotes = createScheduler(
    ctx,
    (when) => {
      if (left === 0) left = Math.floor(random(3, 7));
      index = Math.min(FLUTE_SCALE.length - 1, Math.max(0, index + pick([-1, -1, 1, 1, 2, -2, 0])));
      const duration = pick([0.7, 1.1, 1.1, 1.6, 2.4]);
      fluteNote(ctx, space.input, buffers.white, FLUTE_SCALE[index], when, duration, 0.07);
      left -= 1;
      gap = duration + 0.08 + (left === 0 ? random(3, 6) : 0);
    },
    () => gap,
  );

  return withCleanup(finish(ctx, out, 0.9, [], [clearNotes]), space.nodes);
}

/** Am9, Fmaj7, Cmaj9, G6: a slow, unresolved turn. */
const STRING_CHORDS = [
  [110, 164.81, 261.63, 329.63, 493.88],
  [87.31, 174.61, 261.63, 329.63, 440],
  [130.81, 196, 293.66, 329.63, 493.88],
  [98, 196, 246.94, 329.63, 392],
];

function buildStrings({ ctx, destination }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.28, feedback: 0.4, tone: 2000 });

  const section = ctx.createBiquadFilter();
  section.type = 'lowpass';
  section.frequency.value = 1500;
  section.Q.value = 0.6;
  section.connect(space.input);
  const bow = attachLfo(ctx, section.frequency, { frequency: 0.05, depth: 350, when: now });

  // Chords overlap, so one swells in as the last one falls away.
  let chord = 0;
  const clearChords = createScheduler(
    ctx,
    (when) => {
      padChord(ctx, section, STRING_CHORDS[chord], when, {
        length: 11,
        attack: 3.5,
        release: 4,
        gain: 0.028,
        type: 'sawtooth',
        detune: 9,
      });
      chord = (chord + 1) % STRING_CHORDS.length;
    },
    startingNow(() => 8),
  );

  return withCleanup(finish(ctx, out, 0.9, [bow.osc], [clearChords]), [...space.nodes, section]);
}

/** Dm9, Bbmaj9, Fadd9, C: slow and wide. */
const CINEMATIC_CHORDS = [
  [73.42, 146.83, 220, 293.66, 329.63],
  [58.27, 116.54, 233.08, 293.66, 349.23],
  [87.31, 174.61, 261.63, 329.63, 392],
  [65.41, 130.81, 196, 329.63, 392],
];

function buildCinematic({ ctx, destination }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.4, feedback: 0.5, tone: 1800 });

  const colour = ctx.createBiquadFilter();
  colour.type = 'lowpass';
  colour.frequency.value = 900;
  colour.connect(space.input);
  const swell = attachLfo(ctx, colour.frequency, { frequency: 0.025, depth: 300, when: now });

  let chord = 0;
  const clearChords = createScheduler(
    ctx,
    (when) => {
      const voicing = CINEMATIC_CHORDS[chord];
      padChord(ctx, colour, voicing, when, {
        length: 16,
        attack: 5,
        release: 6,
        gain: 0.045,
        type: 'triangle',
        detune: 7,
      });
      // A sub swell under the root.
      padChord(ctx, out, [voicing[0] / 2], when, {
        length: 16,
        attack: 6,
        release: 6,
        gain: 0.05,
        type: 'sine',
        detune: 1,
      });
      chord = (chord + 1) % CINEMATIC_CHORDS.length;
    },
    startingNow(() => 12),
  );

  // Now and then a high glint, like light catching something.
  const clearGlints = createScheduler(
    ctx,
    (when) =>
      strikeBell(ctx, space.input, {
        frequency: pick([1174.66, 1318.51, 1760]),
        gain: 0.012,
        decay: 6,
        when,
        pan: random(-0.6, 0.6),
      }),
    () => random(9, 18),
  );

  return withCleanup(finish(ctx, out, 0.9, [swell.osc], [clearChords, clearGlints]), [
    ...space.nodes,
    colour,
  ]);
}

// ---- Ambient ------------------------------------------------------------------

function buildAtmosphere({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  const depth = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 300, gain: 0.2 });
  const breathe = attachLfo(ctx, depth.level.gain, { frequency: 0.03, depth: 0.07, when: now });

  const drone = [
    ...oscPair(ctx, out, { frequency: 49, gain: 0.05, detune: 3, when: now }),
    ...oscPair(ctx, out, { frequency: 73.42, gain: 0.035, detune: 3, when: now }),
    ...oscPair(ctx, out, { frequency: 98, gain: 0.02, detune: 4, when: now }),
  ];

  const haze = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 600, q: 1.2, gain: 0.05 });
  const drift = attachLfo(ctx, haze.shape.frequency, { frequency: 0.02, depth: 300, when: now });

  return finish(ctx, out, 0.8, [depth.source, haze.source, breathe.osc, drift.osc, ...drone], []);
}

function buildSpace({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  const floor = [
    ...oscPair(ctx, out, { frequency: 55, gain: 0.03, detune: 2, when: now }),
    ...oscPair(ctx, out, { frequency: 82.41, gain: 0.02, detune: 3, when: now }),
  ];

  // High tones drifting slowly around the listener.
  const moving: OscillatorNode[] = [];
  const nodes: AudioNode[] = [];
  [880, 1318.51, 1760].forEach((frequency, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const level = ctx.createGain();
    level.gain.value = 0.006;
    const pan = ctx.createStereoPanner();
    pan.pan.value = 0;
    osc.connect(level).connect(pan).connect(out);
    osc.start(now);
    const shimmer = attachLfo(ctx, level.gain, { frequency: 0.05 + i * 0.03, depth: 0.005, when: now });
    const orbit = attachLfo(ctx, pan.pan, { frequency: 0.02 + i * 0.013, depth: 0.7, when: now });
    moving.push(osc, shimmer.osc, orbit.osc);
    nodes.push(level, pan);
  });

  const wash = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 500, q: 0.8, gain: 0.06 });
  const sweep = attachLfo(ctx, wash.shape.frequency, { frequency: 0.015, depth: 300, when: now });

  const clearSparkles = createScheduler(
    ctx,
    (when) =>
      strikeBell(ctx, out, {
        frequency: pick([1567.98, 1760, 2093, 2349.32]),
        gain: 0.018,
        decay: 5,
        when,
        pan: random(-0.8, 0.8),
      }),
    () => random(5, 11),
  );

  return withCleanup(
    finish(ctx, out, 0.9, [...floor, ...moving, wash.source, sweep.osc], [clearSparkles]),
    nodes,
  );
}

// ---- Noise and focus ------------------------------------------------------------

/** Plain filtered noise, held deliberately still. */
function steadyNoise(color: NoiseColor, frequency: number, gain: number) {
  return ({ ctx, destination, buffers }: BuildContext): SoundscapeHandle => {
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.connect(destination);
    const bed = noiseBed(ctx, out, buffers[color], now, { filter: 'lowpass', frequency, gain });
    return finish(ctx, out, 0.9, [bed.source], []);
  };
}

function buildFan({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  const air = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 900, q: 0.5, gain: 0.3 });
  const low = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 300, gain: 0.15 });
  // The blades passing, felt more than heard.
  const blades = attachLfo(ctx, air.level.gain, { frequency: 11, depth: 0.035, when: now });
  const motor = [
    ...oscPair(ctx, out, { frequency: 100, gain: 0.008, detune: 1, when: now }),
    ...oscPair(ctx, out, { frequency: 200, gain: 0.004, detune: 1, when: now }),
  ];

  return finish(ctx, out, 0.85, [air.source, low.source, blades.osc, ...motor], []);
}

function buildStatic({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  const hiss = noiseBed(ctx, out, buffers.white, now, { filter: 'highpass', frequency: 2500, gain: 0.05 });
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  top.frequency.value = 9000;
  hiss.level.disconnect();
  hiss.level.connect(top).connect(out);
  const waver = attachLfo(ctx, hiss.level.gain, { frequency: 0.07, depth: 0.012, when: now });

  const clearCrackle = createScheduler(
    ctx,
    (when) =>
      noiseBurst(ctx, out, buffers.white, when, {
        filter: 'highpass',
        frequency: random(1800, 5000),
        attack: 0.001,
        decay: random(0.005, 0.02),
        gain: random(0.02, 0.06),
        pan: random(-0.5, 0.5),
      }),
    () => random(0.05, 0.4),
  );

  return withCleanup(finish(ctx, out, 0.9, [hiss.source, waver.osc], [clearCrackle]), [top]);
}

function buildAircon({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);

  const flow = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 450, gain: 0.3 });
  const vent = noiseBed(ctx, out, buffers.pink, now, { filter: 'bandpass', frequency: 1500, q: 0.4, gain: 0.06 });
  const drift = attachLfo(ctx, flow.shape.frequency, { frequency: 0.02, depth: 60, when: now });
  const compressor = [
    ...oscPair(ctx, out, { frequency: 120, gain: 0.008, detune: 1, when: now }),
    ...oscPair(ctx, out, { frequency: 240, gain: 0.004, detune: 1, when: now }),
  ];

  return finish(ctx, out, 0.85, [flow.source, vent.source, drift.osc, ...compressor], []);
}

// ---- Meditation instruments --------------------------------------------------------

/** D Kurd, the most common handpan tuning: the low "ding", then a minor scale above. */
const HANDPAN_DING = 146.83;
const HANDPAN_SCALE = [220, 233.08, 261.63, 293.66, 329.63, 349.23, 392, 440];

function buildHandpan({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.32, feedback: 0.42, tone: 3000 });
  let index = 3;
  const clearPhrases = createScheduler(
    ctx,
    (when) => {
      // Sometimes the phrase opens on the ding in the centre.
      let at = when;
      if (Math.random() < 0.4) {
        handpanNote(ctx, space.input, HANDPAN_DING, at, 0.11);
        at += random(0.5, 0.8);
      }
      const notes = Math.floor(random(3, 7));
      for (let i = 0; i < notes; i += 1) {
        index = Math.min(HANDPAN_SCALE.length - 1, Math.max(0, index + pick([-2, -1, 1, 1, 2])));
        handpanNote(ctx, space.input, HANDPAN_SCALE[index], at, random(0.06, 0.1));
        at += random(0.32, 0.6);
      }
    },
    startingNow(() => random(4, 7)),
  );
  return withCleanup(finish(ctx, out, 0.9, [], [clearPhrases]), space.nodes);
}

/** C major pentatonic, high, where a kalimba's tines sit. */
const KALIMBA_SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

function buildKalimba({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.28, feedback: 0.38, tone: 4000 });
  const clearPhrases = createScheduler(
    ctx,
    (when) => {
      // Thumbs alternate sides of the board: low-high, rolling.
      let low = Math.floor(random(0, 3));
      let high = low + Math.floor(random(2, 4));
      const notes = Math.floor(random(4, 9));
      for (let i = 0; i < notes; i += 1) {
        const step = i % 2 === 0 ? low : Math.min(KALIMBA_SCALE.length - 1, high);
        kalimbaNote(ctx, space.input, KALIMBA_SCALE[step], when + i * random(0.18, 0.3), random(0.06, 0.09));
        if (i % 2 === 1) {
          low = Math.min(4, Math.max(0, low + pick([-1, 0, 1])));
          high = Math.min(KALIMBA_SCALE.length - 1, Math.max(low + 1, high + pick([-1, 0, 1])));
        }
      }
    },
    startingNow(() => random(3.5, 6.5)),
  );
  return withCleanup(finish(ctx, out, 0.9, [], [clearPhrases]), space.nodes);
}

/** C, E, G, A and C: a set of crystal bowls that are consonant in any order. */
const CRYSTAL_BOWLS = [261.63, 329.63, 392, 440, 523.25];

function buildCrystalBowls({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.4, feedback: 0.55, tone: 2600 });
  const clearBowls = createScheduler(
    ctx,
    (when) => crystalBowl(ctx, space.input, pick(CRYSTAL_BOWLS), when, random(16, 24), 0.05),
    startingNow(() => random(6, 11)),
  );
  return withCleanup(finish(ctx, out, 1, [], [clearBowls]), space.nodes);
}

function buildGong({ ctx, destination, buffers }: BuildContext): SoundscapeHandle {
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.35, feedback: 0.5, tone: 2000 });
  // A low hum stays between washes, so the layer never seems to have stopped.
  const hum = noiseBed(ctx, out, buffers.brown, now, { filter: 'lowpass', frequency: 160, gain: 0.04 });
  const clearWashes = createScheduler(
    ctx,
    (when) => gongWash(ctx, space.input, buffers.pink, random(78, 104), when, 0.06),
    startingNow(() => random(20, 32)),
  );
  return withCleanup(finish(ctx, out, 1, [hum.source], [clearWashes]), space.nodes);
}

/** Pa, Sa, Sa, low Sa: the tanpura's cycle, here on C with G below. */
const TANPURA_CYCLE = [98, 130.81, 130.81, 65.41];

function buildTanpura({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.25, feedback: 0.4, tone: 2400 });
  let string = 0;
  const clearStrings = createScheduler(
    ctx,
    (when) => {
      tanpuraString(ctx, space.input, TANPURA_CYCLE[string], when, string === 3 ? 0.06 : 0.045);
      string = (string + 1) % TANPURA_CYCLE.length;
    },
    // A slight pause after the low string, as the player's hand returns.
    startingNow(() => (string === 0 ? random(1.6, 1.9) : random(1.05, 1.2))),
  );
  return withCleanup(finish(ctx, out, 0.9, [], [clearStrings]), space.nodes);
}

/**
 * Small tuned gongs in a row, in the manner of a kulintang, played softly in
 * short repeating figures. Inspired by the instrument rather than a
 * traditional piece: it uses a pentatonic set, not a traditional tuning.
 */
const KULINTANG_GONGS = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];

function buildKulintang({ ctx, destination }: BuildContext): SoundscapeHandle {
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.3, feedback: 0.4, tone: 3400 });
  const clearFigures = createScheduler(
    ctx,
    (when) => {
      // A short figure, played twice, the second time a little changed.
      const start = Math.floor(random(0, 4));
      const figure = Array.from({ length: Math.floor(random(3, 6)) }, () =>
        Math.min(KULINTANG_GONGS.length - 1, start + Math.floor(random(0, 4))),
      );
      const spacing = random(0.22, 0.3);
      [0, 1].forEach((pass) => {
        figure.forEach((step, i) => {
          const varied = pass === 1 && i === figure.length - 1 ? Math.max(0, step - 1) : step;
          kulintangGong(ctx, space.input, KULINTANG_GONGS[varied], when + (pass * (figure.length + 1) + i) * spacing, random(0.05, 0.075));
        });
      });
    },
    startingNow(() => random(4, 7)),
  );
  return withCleanup(finish(ctx, out, 0.9, [], [clearFigures]), space.nodes);
}

const STUDIO_BUILDERS: Record<StudioSynthId, (context: BuildContext) => SoundscapeHandle> = {
  'heavy-rain': buildHeavyRain,
  birds: buildBirds,
  river: buildRiver,
  lake: buildLake,
  waterfall: buildWaterfall,
  leaves: buildLeaves,
  piano: buildPiano,
  'temple-bells': buildTempleBells,
  harp: buildHarp,
  guitar: buildGuitar,
  flute: buildFlute,
  strings: buildStrings,
  atmosphere: buildAtmosphere,
  space: buildSpace,
  cinematic: buildCinematic,
  white: steadyNoise('white', 11000, 0.12),
  pink: steadyNoise('pink', 12000, 0.3),
  fan: buildFan,
  static: buildStatic,
  aircon: buildAircon,
  handpan: buildHandpan,
  kalimba: buildKalimba,
  'crystal-bowls': buildCrystalBowls,
  gong: buildGong,
  tanpura: buildTanpura,
  kulintang: buildKulintang,
};

export function isSynthId(value: string): value is SynthId {
  return value === 'composer' || value in soundscapes || value in STUDIO_BUILDERS;
}

/** Builds any sound the mixer can play into `destination`, already fading in. */
export function buildSynth(
  id: SynthId,
  ctx: AudioContext,
  destination: AudioNode,
  buffers: Record<NoiseColor, AudioBuffer>,
  /** The composer's music settings; other sounds take none. */
  params?: unknown,
): SoundscapeHandle {
  if (id === 'composer') return buildMusic({ ctx, destination, buffers }, cleanMusic(params));
  if (id in STUDIO_BUILDERS) {
    return STUDIO_BUILDERS[id as StudioSynthId]({ ctx, destination, buffers });
  }
  return buildSoundscape(id as SoundscapeId, ctx, destination, buffers);
}

