/**
 * Plays a reader's composed meditation music live: sustained chords that
 * cross-fade one into the next, a slow bass under them, a lead instrument
 * wandering over them, and an optional binaural tone. Nothing is recorded or
 * looped, so an hour of it never repeats.
 *
 * The pad is the same tone as the app's story music (`scripts/music/compose.mjs`):
 * a sine with a little second and third harmonic, three slightly detuned
 * copies per note so it breathes, darkened by a low-pass and placed in a room.
 */
import {
  fluteNote,
  frameDrum,
  oceanDrumSweep,
  pianoNote,
  pluck,
  room,
  shakerHit,
  startingNow,
  withCleanup,
} from '@/lib/audio/instruments';
import { attachLfo, type NoiseColor } from '@/lib/audio/noise';
import { createScheduler, finish, type SoundscapeHandle } from '@/lib/audio/soundscapes';
import { strikeBell } from '@/lib/audio/voices';
import { musicPlan, seededRandom, type MusicLead, type MusicSettings, type PadVoice } from '@/lib/music-composer';

/** About 8 cents: the compose.mjs pad's ±0.45%. */
const DETUNE_CENTS = [-8, 0, 8];

/** The pad's tone, as harmonic amplitudes. */
function padWave(ctx: AudioContext, voice: PadVoice): PeriodicWave {
  const harmonics: Record<PadVoice, number[]> = {
    // Sine with a little 2nd and 3rd: the story music's soft organ.
    organ: [1, 0.22, 0.08],
    // Many harmonics falling away: a bowed, string-section tone.
    strings: Array.from({ length: 12 }, (_, i) => 1 / (i + 1)),
    // Rich enough for the vowel filters to shape.
    choir: Array.from({ length: 16 }, (_, i) => 1 / (i + 1) ** 0.8),
    // Odd, sparse partials: a glass harmonica.
    glass: [1, 0, 0.12, 0, 0.05],
  };
  const amplitudes = harmonics[voice];
  const imag = new Float32Array(amplitudes.length + 1);
  amplitudes.forEach((value, i) => {
    imag[i + 1] = value;
  });
  return ctx.createPeriodicWave(new Float32Array(imag.length), imag);
}

/** One note of the pad, faded in and out over `fade` seconds at each end. */
function padVoice(
  ctx: AudioContext,
  destination: AudioNode,
  wave: PeriodicWave,
  frequency: number,
  when: number,
  { length, fade, gain, pan }: { length: number; fade: number; gain: number; pan: number },
) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(gain, when + fade);
  env.gain.setValueAtTime(gain, when + length - fade);
  env.gain.linearRampToValueAtTime(0, when + length);
  const panner = ctx.createStereoPanner();
  panner.pan.value = pan;
  env.connect(panner).connect(destination);

  const oscillators = DETUNE_CENTS.map((cents) => {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(wave);
    osc.frequency.value = frequency;
    osc.detune.value = cents;
    osc.connect(env);
    osc.start(when);
    osc.stop(when + length + 0.05);
    return osc;
  });
  oscillators[0].onended = () => {
    oscillators.forEach((osc) => osc.disconnect());
    env.disconnect();
    panner.disconnect();
  };
}

export function buildMusic(
  { ctx, destination, buffers }: { ctx: AudioContext; destination: AudioNode; buffers: Record<NoiseColor, AudioBuffer> },
  settings: MusicSettings,
): SoundscapeHandle {
  const plan = musicPlan(settings);
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.connect(destination);
  const space = room(ctx, out, { wet: 0.38, feedback: 0.5, tone: 2400 });

  // Sine plus a little 2nd and 3rd harmonic: soft, organ-like, never buzzy.
  const wave = padWave(ctx, settings.pad);

  // The pad and bass go through one darkening filter that opens and closes very slowly.
  const pad = ctx.createBiquadFilter();
  pad.type = 'lowpass';
  pad.frequency.value = plan.cutoff;
  pad.Q.value = 0.5;
  pad.connect(space.input);

  // The pad's voice. An airy choir is the tone through two vowel-like
  // resonances; glass shimmers slowly. Both feed the same darkening filter.
  let voiceIn: AudioNode = pad;
  const voiceNodes: AudioNode[] = [];
  const voiceOscs: OscillatorNode[] = [];
  if (settings.pad === 'choir') {
    const vowel = ctx.createGain();
    [
      { frequency: 650, q: 4, level: 0.9 },
      { frequency: 1100, q: 5, level: 0.6 },
      { frequency: 2400, q: 6, level: 0.15 },
    ].forEach(({ frequency, q, level }) => {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = frequency;
      band.Q.value = q;
      const amount = ctx.createGain();
      amount.gain.value = level * 2.2;
      vowel.connect(band).connect(amount).connect(pad);
      voiceNodes.push(band, amount);
    });
    voiceIn = vowel;
    voiceNodes.push(vowel);
  } else if (settings.pad === 'glass') {
    const shimmer = ctx.createGain();
    shimmer.connect(pad);
    const tremolo = attachLfo(ctx, shimmer.gain, { frequency: 4.2, depth: 0.12, when: now });
    voiceIn = shimmer;
    voiceNodes.push(shimmer);
    voiceOscs.push(tremolo.osc);
  }
  const breathe = attachLfo(ctx, pad.frequency, { frequency: 0.03, depth: plan.cutoff * 0.25, when: now });

  // Each chord holds for `chordSeconds` and overlaps the next by a long fade.
  const fade = plan.chordSeconds * 0.45;
  let chordIndex = 0;
  let current = plan.chords[0];
  const clearChords = createScheduler(
    ctx,
    (when) => {
      const chord = plan.chords[chordIndex % plan.chords.length];
      chordIndex += 1;
      current = chord;
      const length = plan.chordSeconds + fade;
      if (settings.bass) {
        padVoice(ctx, voiceIn, wave, chord.bass, when, { length, fade, gain: 0.16, pan: 0 });
        if (plan.subBass) padVoice(ctx, voiceIn, wave, chord.bass / 2, when, { length, fade, gain: 0.12, pan: 0 });
      }
      chord.notes.forEach((frequency, index) =>
        padVoice(ctx, voiceIn, wave, frequency, when, { length, fade, gain: 0.07, pan: index % 2 ? 0.35 : -0.35 }),
      );
    },
    startingNow(() => plan.chordSeconds),
  );

  // The lead: a slow walk through the scale, leaning on notes of the chord
  // underneath. Its choices come from the seed, so a piece can be kept exactly.
  const timers = [clearChords];
  const melody = seededRandom(settings.seed);
  const between = (min: number, max: number) => min + melody() * (max - min);
  const play = (lead: MusicLead, frequency: number, when: number, velocity: number) => {
    switch (lead) {
      case 'piano':
        pianoNote(ctx, space.input, frequency, when, 0.1 * velocity);
        break;
      case 'harp':
        pluck(ctx, space.input, frequency, when, { gain: 0.08 * velocity, decay: 3.4, brightness: 7 });
        pluck(ctx, space.input, frequency * 2, when, { gain: 0.02 * velocity, decay: 1.6, type: 'sine' });
        break;
      case 'flute':
        fluteNote(ctx, space.input, buffers.white, frequency, when, between(1.4, 3), 0.06 * velocity);
        break;
      case 'bells':
        strikeBell(ctx, space.input, { frequency, gain: 0.05 * velocity, decay: 6, when, pan: between(-0.4, 0.4) });
        break;
    }
  };
  const voices = [settings.lead, settings.lead2].filter((lead): lead is Exclude<MusicLead, 'none'> => lead !== 'none');
  if (voices.length > 0) {
    let step = Math.floor(plan.scale.length / 2);
    let turn = 0;
    // Two instruments take turns, a phrase of a few notes each, like a conversation.
    let phraseLeft = 0;
    timers.push(
      createScheduler(
        ctx,
        (when) => {
          if (phraseLeft <= 0) {
            turn = (turn + 1) % voices.length;
            phraseLeft = Math.floor(between(2, 5));
          }
          phraseLeft -= 1;
          step = Math.min(plan.scale.length - 1, Math.max(0, step + Math.round(between(-1.5, 1.5))));
          let frequency = plan.scale[step];
          // Now and then land on a chord tone, lifted into the lead's range, so the line belongs to the harmony.
          if (melody() < 0.3) {
            let tone = current.notes[Math.floor(melody() * current.notes.length)];
            while (tone < plan.scale[0]) tone *= 2;
            frequency = tone;
          }
          play(voices[turn], frequency, when, between(0.6, 1));
        },
        () => plan.noteEvery * between(0.6, 1.4) * (voices.length > 1 ? 0.8 : 1),
      ),
    );
  }

  // The reader's own phrase, returning every few chords, played by the lead (or bells).
  if (plan.motif.length > 0) {
    const voice = voices[0] ?? 'bells';
    let first = true;
    timers.push(
      createScheduler(
        ctx,
        (when) => {
          plan.motif.forEach((frequency, i) => play(voice, frequency, when + i * 0.75, 0.9));
        },
        () => {
          // After the first chord has settled, then every four chords.
          const gap = first ? plan.chordSeconds : plan.chordSeconds * 4;
          first = false;
          return gap;
        },
      ),
    );
  }

  // A gentle pulse at sixty beats a minute. Chords change on whole seconds, so beats land on them.
  if (settings.rhythm !== 'none') {
    let beat = 0;
    const halfBeats = settings.rhythm === 'shaker';
    timers.push(
      createScheduler(
        ctx,
        (when) => {
          if (settings.rhythm === 'frame-drum') {
            if (beat % 4 === 0) frameDrum(ctx, out, buffers.white, when, 0.22);
            else if (beat % 4 === 2) frameDrum(ctx, out, buffers.white, when, 0.12);
          } else if (settings.rhythm === 'shaker') {
            shakerHit(ctx, out, buffers.white, when, beat % 2 === 0 ? 0.045 : 0.025);
          } else if (beat % 8 === 0) {
            oceanDrumSweep(ctx, out, buffers.white, when, 3.5);
          }
          beat += 1;
        },
        startingNow(() => (halfBeats ? 0.5 : 1)),
      ),
    );
  }

  // A steady tone at a set frequency, softly breathing, with its octave below.
  const steadyTone: OscillatorNode[] = [];
  const toneNodes: AudioNode[] = [];
  if (plan.tone) {
    [
      { frequency: plan.tone, gain: 0.03 },
      { frequency: plan.tone / 2, gain: 0.02 },
    ].forEach(({ frequency, gain }, i) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency;
      const level = ctx.createGain();
      level.gain.value = gain;
      osc.connect(level).connect(space.input);
      osc.start(now);
      const sway = attachLfo(ctx, level.gain, { frequency: 0.07 + i * 0.03, depth: gain * 0.4, when: now });
      steadyTone.push(osc, sway.osc);
      toneNodes.push(level);
    });
  }

  // A binaural beat: one steady tone in each ear, `beat` Hz apart. Headphones only.
  const steady: OscillatorNode[] = [breathe.osc, ...steadyTone, ...voiceOscs];
  const nodes: AudioNode[] = [...space.nodes, pad, ...toneNodes, ...voiceNodes];
  if (plan.brainwave) {
    [
      { frequency: plan.brainwave.carrier, pan: -1 },
      { frequency: plan.brainwave.carrier + plan.brainwave.beat, pan: 1 },
    ].forEach(({ frequency, pan }) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency;
      const level = ctx.createGain();
      level.gain.value = 0.045;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      osc.connect(level).connect(panner).connect(out);
      osc.start(now);
      steady.push(osc);
      nodes.push(level, panner);
    });
  }

  // Measured in the browser: at full level a piece sat about 12 dB above the
  // other sounds and buried any rain or river under it. 0.3 brings it level.
  return withCleanup(finish(ctx, out, 0.3, steady, timers), nodes);
}
