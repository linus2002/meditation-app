import type { NoiseColor } from '@/lib/audio/noise';
import {
  buildSoundscape,
  createNoiseBuffers,
  type SoundscapeHandle,
  type SoundscapeId,
} from '@/lib/audio/soundscapes';
import {
  headroom,
  layerTargets,
  MIX_MAKEUP,
  mixEnvelope,
  perceptualGain,
  SILENT,
  type MixLayerLevel,
} from '@/lib/audio/mix-levels';
import { buildSynth, type SynthId } from '@/lib/audio/studio-synths';
import { breathEnvelope, SPACE_SETTINGS, type StudioSpace } from '@/lib/sound-studio-extras';
import type { BreathPhase } from '@/types';
import { fluteNote, handpanNote, kalimbaNote, pianoNote, pluck } from '@/lib/audio/instruments';
import { breathTone, strikeBell } from '@/lib/audio/voices';

/** How far music drops while a voice speaks over it: to 30%, about 10 dB down. */
export const MUSIC_DUCK = 0.3;

/** How far a Sound Studio mix drops while one sound is auditioned over it. */
export const PREVIEW_DUCK = 0.2;

/** What can be played by hand. */
export type HandInstrument = 'bowl' | 'bells' | 'chimes' | 'handpan' | 'kalimba' | 'piano' | 'harp' | 'flute';

/** How far a Sound Studio mix drops under a spoken or recorded voice cue. */
export const VOICE_DUCK = 0.35;

/** How far the breath pulse dips the mix on the out-breath: about 3 dB. */
export const BREATH_DEPTH = 0.3;

/** One sound in a Sound Studio mix. `key` tells two layers of the same sound apart. */
export interface MixLayer extends MixLayerLevel {
  sound: SynthId;
  /** Settings for sounds that take them (the composer). */
  params?: unknown;
  /** Changes when `params` do; a layer whose variant changes is rebuilt, cross-fading. */
  variant?: string;
  /** -1 left to 1 right. */
  pan?: number;
}

export interface MixOptions {
  /** The mix's own master, 0-1, applied on top of the app-wide volume. */
  master: number;
  /** A layer heard on its own, or null. */
  solo?: string | null;
  /** The room the mix sounds in. */
  space?: StudioSpace;
  /** Seconds the levels take to settle; long for a journey moving to its next stage. */
  glide?: number;
}

/** The fade a session asks for, carried out on the audio clock. */
export interface MixFade {
  fadeIn: number;
  /** The end-of-session fade, if the mix stops on its own. */
  fadeOut?: { startsIn: number; seconds: number } | null;
  /** Dip to silence first: a live preview turning into a session. */
  dip?: boolean;
}

interface LiveLayer {
  sound: SynthId;
  variant: string | undefined;
  gain: GainNode;
  panner: StereoPannerNode;
  handle: SoundscapeHandle;
}

/**
 * The Sound Studio's chain: layers sum into `trim` (gain staging), then the
 * mix's own master, then `fade` (session fades and pauses) and `duck` (an
 * audition playing over it), into the shared bus, limiter and app volume.
 */
interface MixChain {
  trim: GainNode;
  /** The shared room: three damped feedback delays whose settings glide between spaces. */
  space: { wet: GainNode; delays: DelayNode[]; feedback: GainNode[]; damp: BiquadFilterNode[]; nodes: AudioNode[] };
  master: GainNode;
  fade: GainNode;
  /** Swells and softens with the breathing guide. */
  breath: GainNode;
  duck: GainNode;
  layers: Map<string, LiveLayer>;
}

/**
 * The studio master is a straight line, not squared like the layers: it is a
 * trim on a mix already balanced by ear, and its 80% default should not cost
 * the whole mix 4 dB.
 */
const masterGain = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/** Ramps `param` smoothly from wherever it is now. */
function glide(param: AudioParam, target: number, at: number, timeConstant: number): void {
  param.cancelScheduledValues(at);
  param.setValueAtTime(param.value, at);
  param.setTargetAtTime(target, at, timeConstant);
}

/**
 * Owns the single AudioContext for the app and the graph hanging off it.
 *
 * Everything is created lazily on the first user gesture, because browsers
 * will not let an AudioContext start without one. Soundscapes crossfade
 * rather than cutting, and a compressor sits on the master bus so layered
 * scapes and struck bells can never clip.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private buffers: Record<NoiseColor, AudioBuffer> | null = null;
  private current: { id: SoundscapeId; handle: SoundscapeHandle; level: GainNode } | null = null;
  private music: {
    src: string;
    element: HTMLAudioElement;
    gain: GainNode;
    pauseTimer: number;
    /** The level it was asked to play at, and whether a voice has it ducked. */
    level: number;
    ducked: boolean;
  } | null = null;

  private mix: MixChain | null = null;
  private preview: { id: SynthId; handle: SoundscapeHandle; gain: GainNode; timer: number } | null = null;

  private volume = 0.7;
  private muted = false;
  private interruptionListeners = new Set<() => void>();
  private preemptListeners = new Set<() => void>();
  /** Why the mix is dipped: an audition, a voice cue, or both. */
  private ducks = new Set<'preview' | 'voice'>();
  private breathTimer = 0;
  private capture: MediaStreamAudioDestinationNode | null = null;
  private previewListeners = new Set<(id: SynthId | null) => void>();

  /** Creates the context and master chain. Safe to call repeatedly. */
  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    // iOS treats Web Audio as "ambient" by default, which the ring/silent
    // switch mutes outright. Declaring playback makes it behave like media.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = 'playback';
      } catch {
        // Older WebKit — nothing to do.
      }
    }

    const ctx = new Ctor();

    // Nothing in the app suspends the context, so leaving `running` with sound
    // on means something else took it: a call, Siri, or the OS freezing the app.
    ctx.onstatechange = () => {
      if (ctx.state === 'running' || ctx.state === 'closed' || !this.isSounding) return;
      this.interruptionListeners.forEach((listener) => listener());
    };

    // Soft limiting, so a bell landing on a full scape stays clean.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;

    // Everything routes through `bus` so one-shots and scapes share the master.
    const bus = ctx.createGain();
    bus.gain.value = 1;

    bus.connect(limiter).connect(master).connect(analyser).connect(ctx.destination);

    this.ctx = ctx;
    this.master = master;
    this.bus = bus;
    this.analyser = analyser;
    this.buffers = createNoiseBuffers(ctx);

    return ctx;
  }

  /** Must be called from a user gesture before anything will be audible. */
  async resume(): Promise<boolean> {
    const ctx = this.ensure();
    if (!ctx) return false;
    // `suspended` before the first gesture, and `interrupted` on iOS after a
    // call, Siri or backgrounding the app — both need resuming.
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running';
  }

  get isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext,
    );
  }

  get playingId(): SoundscapeId | null {
    return this.current?.id ?? null;
  }

  /** True while a soundscape, music, a studio mix or an audition is meant to be audible. */
  get isSounding(): boolean {
    return this.current !== null || this.music !== null || this.mix !== null || this.preview !== null;
  }

  /**
   * Seconds on the audio hardware's clock while something is meant to be
   * audible, or null. It only moves when sound is really going out, which is how
   * a frozen app can be told from one whose timers were merely throttled.
   */
  get soundClock(): number | null {
    return this.isSounding && this.ctx ? this.ctx.currentTime : null;
  }

  /** Calls `listener` when sound is cut off from outside. Returns the teardown. */
  onInterrupted(listener: () => void): () => void {
    this.interruptionListeners.add(listener);
    return () => {
      this.interruptionListeners.delete(listener);
    };
  }

  /**
   * Crossfades to `id`, at `level` (1 is full; lower sits it under a voice).
   * With the scape already playing, only its level moves.
   */
  play(id: SoundscapeId, level = 1): void {
    const ctx = this.ensure();
    if (!ctx || !this.bus || !this.buffers) return;
    this.preemptMix();
    const target = Math.min(1, Math.max(0, level));
    if (this.current?.id === id) {
      const gain = this.current.level.gain;
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setTargetAtTime(target, ctx.currentTime, 0.3);
      return;
    }

    this.current?.handle.stop(0.7);
    const gain = ctx.createGain();
    gain.gain.value = target;
    gain.connect(this.bus);
    this.current = { id, handle: buildSoundscape(id, ctx, gain, this.buffers), level: gain };
  }

  stop(fadeSeconds = 0.8): void {
    this.current?.handle.stop(fadeSeconds);
    this.current = null;
  }

  setVolume(value: number): void {
    this.volume = Math.min(1, Math.max(0, value));
    if (!this.master || !this.ctx) return;
    const at = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(at);
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, at, 0.04);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.setVolume(this.volume);
  }

  /**
   * Rides the master down to silence over `seconds` — used by the sleep timer
   * so a wind-down ends by fading out rather than stopping dead.
   */
  fadeOut(seconds: number): void {
    if (!this.master || !this.ctx) return;
    const at = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(at);
    this.master.gain.setValueAtTime(Math.max(this.master.gain.value, 0.0001), at);
    this.master.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  }

  /**
   * Loops a music file under whatever else is playing, faded in to `level`.
   * Routed through the bus so the app's volume and limiter apply to it too,
   * and so its level can be ramped — iOS ignores an audio element's own
   * volume. Calling it again with the same file just brings it back up.
   */
  playMusic(src: string, level = 0.5, fadeSeconds = 3): void {
    const ctx = this.ensure();
    if (!ctx || !this.bus) return;
    this.preemptMix();

    if (this.music?.src !== src) {
      this.stopMusic(0.6);
      const element = new Audio(src);
      element.loop = true;
      element.preload = 'auto';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(element).connect(gain).connect(this.bus);
      this.music = { src, element, gain, pauseTimer: 0, level, ducked: false };
    }

    const { element, gain } = this.music;
    this.music.level = level;
    window.clearTimeout(this.music.pauseTimer);
    void element.play().catch(() => undefined);
    const at = ctx.currentTime;
    const target = this.music.ducked ? level * MUSIC_DUCK : level;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setValueAtTime(gain.gain.value, at);
    gain.gain.linearRampToValueAtTime(target, at + fadeSeconds);
  }

  /**
   * Lowers the music under a voice (`true`) and brings it back (`false`): a
   * quick dip as the voice starts, a slower return once it has finished, the
   * way a radio presenter talks over a record.
   */
  duckMusic(ducked: boolean): void {
    if (!this.music || !this.ctx || this.music.ducked === ducked) return;
    const music = this.music;
    music.ducked = ducked;
    if (music.element.paused) return;
    const at = this.ctx.currentTime;
    const target = ducked ? music.level * MUSIC_DUCK : music.level;
    music.gain.gain.cancelScheduledValues(at);
    music.gain.gain.setValueAtTime(music.gain.gain.value, at);
    music.gain.gain.linearRampToValueAtTime(target, at + (ducked ? 0.35 : 1.2));
  }

  /** Fades the music out and holds its place, for a pause. */
  pauseMusic(fadeSeconds = 0.8): void {
    if (!this.music || !this.ctx) return;
    const music = this.music;
    const at = this.ctx.currentTime;
    music.gain.gain.cancelScheduledValues(at);
    music.gain.gain.setValueAtTime(music.gain.gain.value, at);
    music.gain.gain.linearRampToValueAtTime(0, at + fadeSeconds);
    window.clearTimeout(music.pauseTimer);
    music.pauseTimer = window.setTimeout(() => music.element.pause(), fadeSeconds * 1000 + 50);
  }

  /** Fades the music out and lets it go. */
  stopMusic(fadeSeconds = 2): void {
    if (!this.music || !this.ctx) return;
    const music = this.music;
    this.music = null;
    const at = this.ctx.currentTime;
    music.gain.gain.cancelScheduledValues(at);
    music.gain.gain.setValueAtTime(music.gain.gain.value, at);
    music.gain.gain.linearRampToValueAtTime(0, at + fadeSeconds);
    window.clearTimeout(music.pauseTimer);
    window.setTimeout(() => {
      music.element.pause();
      music.element.removeAttribute('src');
      music.element.load();
      music.gain.disconnect();
    }, fadeSeconds * 1000 + 50);
  }

  /** A single struck bell — session complete, or the end of a wind-down. */
  bell(frequency = 523.25): void {
    const ctx = this.ensure();
    if (!ctx || !this.bus) return;
    strikeBell(ctx, this.bus, { frequency, gain: 0.16, decay: 7 });
  }

  /** The cue tone at the top of an inhale or an exhale. */
  breathCue(direction: 'in' | 'out'): void {
    const ctx = this.ensure();
    if (!ctx || !this.bus) return;
    breathTone(ctx, this.bus, {
      frequency: direction === 'in' ? 528 : 396,
      gain: direction === 'in' ? 0.05 : 0.042,
      duration: direction === 'in' ? 0.9 : 1.1,
    });
  }

  // ---- Sound Studio --------------------------------------------------------

  /** Whether a studio mix is on the graph. */
  get mixActive(): boolean {
    return this.mix !== null;
  }

  /** The sound being auditioned from the library, if any. */
  get previewingId(): SynthId | null {
    return this.preview?.id ?? null;
  }

  /**
   * Calls `listener` when something else takes the speakers from a studio mix
   * (a guided session or a soundscape starting), so the studio can end its
   * session rather than show one still playing. Returns the teardown.
   */
  onMixPreempted(listener: () => void): () => void {
    this.preemptListeners.add(listener);
    return () => {
      this.preemptListeners.delete(listener);
    };
  }

  /** Calls `listener` with the auditioned sound, and null when it stops. */
  onPreviewChange(listener: (id: SynthId | null) => void): () => void {
    this.previewListeners.add(listener);
    return () => {
      this.previewListeners.delete(listener);
    };
  }

  /**
   * Starts the studio mix (or re-shapes the running one) and runs `fade` on
   * it. Layers already playing carry on untouched. False when audio is unavailable.
   */
  startMix(layers: readonly MixLayer[], options: MixOptions, fade: MixFade): boolean {
    const ctx = this.ensure();
    if (!ctx || !this.bus || !this.buffers) return false;

    if (!this.mix) {
      const trim = ctx.createGain();
      const master = ctx.createGain();
      const fader = ctx.createGain();
      const breath = ctx.createGain();
      const duck = ctx.createGain();
      master.gain.value = masterGain(options.master);
      fader.gain.value = SILENT;
      duck.gain.value = this.duckLevel();
      trim.connect(master).connect(fader).connect(breath).connect(duck).connect(this.bus);
      this.mix = { trim, space: this.buildSpace(ctx, trim, master), master, fade: fader, breath, duck, layers: new Map() };
    }

    this.reconcileMix(ctx, this.mix, layers, options);
    this.shapeMixFade(fade);
    return true;
  }

  /**
   * Brings the running mix in line with `layers`: new sounds fade in, removed
   * ones fade out, and every level glides to its new value. Nothing restarts.
   */
  updateMix(layers: readonly MixLayer[], options: MixOptions): void {
    if (!this.mix || !this.ctx) return;
    this.reconcileMix(this.ctx, this.mix, layers, options);
  }

  /** Replaces the mix's fade with `fade`, from wherever the fader is now. */
  shapeMixFade(fade: MixFade): void {
    if (!this.mix || !this.ctx) return;
    const param = this.mix.fade.gain;
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    mixEnvelope({
      from: param.value,
      dip: fade.dip,
      fadeIn: fade.fadeIn,
      fadeOut: fade.fadeOut ?? null,
    }).forEach((point) => {
      if (point.ramp) param.linearRampToValueAtTime(point.value, now + point.at);
      else param.setValueAtTime(point.value, now + point.at);
    });
  }

  /** Fades the mix out over `fadeSeconds` and takes every node of it off the graph. */
  stopMix(fadeSeconds = 0.8): void {
    const mix = this.mix;
    const ctx = this.ctx;
    if (!mix || !ctx) return;
    this.mix = null;

    const now = ctx.currentTime;
    window.clearInterval(this.breathTimer);
    mix.fade.gain.cancelScheduledValues(now);
    mix.fade.gain.setValueAtTime(Math.max(mix.fade.gain.value, SILENT), now);
    mix.fade.gain.linearRampToValueAtTime(SILENT, now + Math.max(0.02, fadeSeconds));
    mix.layers.forEach((layer) => layer.handle.stop(fadeSeconds + 0.2));
    window.setTimeout(
      () => {
        mix.layers.forEach((layer) => {
          layer.gain.disconnect();
          layer.panner.disconnect();
        });
        [mix.trim, mix.master, mix.fade, mix.breath, mix.duck, ...mix.space.nodes].forEach((node) => node.disconnect());
      },
      (fadeSeconds + 1) * 1000,
    );
  }

  /**
   * Plays one sound on its own for `seconds`, over the mix (which dips under
   * it), so a sound can be heard before it is added. A new audition replaces
   * the last.
   */
  previewSound(id: SynthId, seconds = 12): boolean {
    const ctx = this.ensure();
    if (!ctx || !this.bus || !this.buffers) return false;
    this.stopPreview(0.3);

    const gain = ctx.createGain();
    gain.gain.value = perceptualGain(0.85);
    gain.connect(this.bus);
    const handle = buildSynth(id, ctx, gain, this.buffers);
    const timer = window.setTimeout(() => this.stopPreview(), seconds * 1000);
    this.preview = { id, handle, gain, timer };
    this.setDuck('preview', true);
    this.previewListeners.forEach((listener) => listener(id));
    return true;
  }

  stopPreview(fadeSeconds = 0.6): void {
    const preview = this.preview;
    if (!preview || !this.ctx) return;
    this.preview = null;
    window.clearTimeout(preview.timer);
    preview.handle.stop(fadeSeconds);
    window.setTimeout(() => preview.gain.disconnect(), (fadeSeconds + 0.6) * 1000);
    this.setDuck('preview', false);
    this.previewListeners.forEach((listener) => listener(null));
  }

  private reconcileMix(ctx: AudioContext, mix: MixChain, layers: readonly MixLayer[], options: MixOptions): void {
    if (!this.buffers) return;
    const { gains, audible } = layerTargets(layers, options.solo ?? null);
    const now = ctx.currentTime;
    // setTargetAtTime settles in about three time constants.
    const timeConstant = options.glide ? options.glide / 3 : 0.08;

    const drop = (key: string, layer: LiveLayer) => {
      mix.layers.delete(key);
      layer.handle.stop(0.8);
      window.setTimeout(() => {
        layer.gain.disconnect();
        layer.panner.disconnect();
      }, 1400);
    };

    for (const [key, layer] of mix.layers) {
      if (!gains.has(key)) drop(key, layer);
    }

    for (const layer of layers) {
      const target = gains.get(layer.key) ?? 0;
      const live = mix.layers.get(layer.key);
      if (live && (live.sound !== layer.sound || live.variant !== layer.variant)) drop(layer.key, live);

      const pan = Math.min(1, Math.max(-1, layer.pan ?? 0));
      const existing = mix.layers.get(layer.key);
      if (existing) {
        glide(existing.gain.gain, target, now, timeConstant);
        glide(existing.panner.pan, pan, now, 0.08);
        continue;
      }
      const gain = ctx.createGain();
      gain.gain.value = target;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner).connect(mix.trim);
      // Every sound fades itself in, so a new layer never pops into the mix.
      mix.layers.set(layer.key, {
        sound: layer.sound,
        variant: layer.variant,
        gain,
        panner,
        handle: buildSynth(layer.sound, ctx, gain, this.buffers, layer.params),
      });
    }

    glide(mix.trim.gain, headroom(audible) * MIX_MAKEUP, now, Math.max(0.15, timeConstant));
    glide(mix.master.gain, masterGain(options.master), now, 0.05);

    // The room: every setting glides, so changing space never clicks.
    const space = SPACE_SETTINGS[options.space ?? 'none'];
    glide(mix.space.wet.gain, space.wet, now, 0.3);
    mix.space.delays.forEach((delay, i) => glide(delay.delayTime, space.times[i], now, 0.3));
    mix.space.feedback.forEach((gain) => glide(gain.gain, space.feedback, now, 0.3));
    mix.space.damp.forEach((filter) => glide(filter.frequency, space.tone, now, 0.3));
  }

  /** The shared room, fed from the summed layers and mixed back in beside them. */
  private buildSpace(ctx: AudioContext, from: AudioNode, to: AudioNode): MixChain['space'] {
    const wet = ctx.createGain();
    wet.gain.value = 0;
    wet.connect(to);
    const delays: DelayNode[] = [];
    const feedback: GainNode[] = [];
    const damp: BiquadFilterNode[] = [];
    const nodes: AudioNode[] = [wet];
    SPACE_SETTINGS.none.times.forEach((time, i) => {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = time;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
      const back = ctx.createGain();
      back.gain.value = 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = [-0.7, 0.7, 0][i];
      from.connect(delay);
      delay.connect(filter).connect(back).connect(delay);
      filter.connect(pan).connect(wet);
      delays.push(delay);
      feedback.push(back);
      damp.push(filter);
      nodes.push(delay, filter, back, pan);
    });
    return { wet, delays, feedback, damp, nodes };
  }

  // ---- Breathing guide, voice cues, capture ---------------------------------

  /**
   * Swells the mix with each in-breath and softens it with each out-breath,
   * and (with `cues`) sounds a soft tone as each begins. Scheduled on the audio
   * clock a little ahead, aligned so that `offset` seconds into the pattern is
   * now (a resumed session picks the breath up where it was). Null stops it.
   */
  setBreathGuide(phases: BreathPhase[] | null, { offset = 0, pulse = true, cues = false } = {}): void {
    window.clearInterval(this.breathTimer);
    const ctx = this.ctx;
    const mix = this.mix;
    if (!ctx || !mix || !this.bus) return;
    const param = mix.breath.gain;
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    if (!phases || phases.length === 0) {
      param.linearRampToValueAtTime(1, now + 0.5);
      return;
    }

    const cycle = phases.reduce((sum, phase) => sum + phase.seconds, 0);
    const envelope = breathEnvelope(phases, pulse ? BREATH_DEPTH : 0);
    let cycleStart = now - (offset % cycle);
    const bus = this.bus;
    const schedule = () => {
      const horizon = ctx.currentTime + 2;
      while (cycleStart < horizon) {
        envelope.forEach((point, i) => {
          const at = cycleStart + point.at;
          if (at < ctx.currentTime) return;
          if (i === 0) param.setValueAtTime(point.value, at);
          else param.linearRampToValueAtTime(point.value, at);
        });
        if (cues) {
          let at = cycleStart;
          for (const phase of phases) {
            const label = phase.label.toLowerCase();
            if (at >= ctx.currentTime && (label.includes('in') || label.includes('out'))) {
              const inhale = label.includes('in');
              breathTone(ctx, bus, {
                frequency: inhale ? 528 : 396,
                gain: inhale ? 0.035 : 0.03,
                duration: inhale ? 0.9 : 1.1,
                when: at,
              });
            }
            at += phase.seconds;
          }
        }
        cycleStart += cycle;
      }
    };
    schedule();
    this.breathTimer = window.setInterval(schedule, 500);
  }

  /**
   * Plays one note by hand: a pad tapped during a session, or a key on the
   * motif keyboard. It goes out with everything else (and into a recording).
   */
  playNote(instrument: HandInstrument, frequency: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.bus) return;
    const when = ctx.currentTime + 0.01;
    switch (instrument) {
      case 'bowl':
        strikeBell(ctx, this.bus, { frequency, gain: 0.1, decay: 9 });
        break;
      case 'bells':
        strikeBell(ctx, this.bus, { frequency, gain: 0.07, decay: 6, when });
        break;
      case 'chimes':
        strikeBell(ctx, this.bus, { frequency, gain: 0.05, decay: 4, when, pan: Math.random() * 0.8 - 0.4 });
        break;
      case 'handpan':
        handpanNote(ctx, this.bus, frequency, when, 0.12);
        break;
      case 'kalimba':
        kalimbaNote(ctx, this.bus, frequency, when, 0.1);
        break;
      case 'piano':
        pianoNote(ctx, this.bus, frequency, when, 0.11);
        break;
      case 'harp':
        pluck(ctx, this.bus, frequency, when, { gain: 0.09, decay: 3.2, brightness: 7 });
        break;
      case 'flute':
        if (this.buffers) fluteNote(ctx, this.bus, this.buffers.white, frequency, when, 1.1, 0.07);
        break;
    }
  }

  /** Decodes a recorded voice clip for `playVoiceClip`. */
  async decodeClip(data: ArrayBuffer): Promise<AudioBuffer | null> {
    const ctx = this.ensure();
    if (!ctx) return null;
    try {
      return await ctx.decodeAudioData(data);
    } catch {
      return null;
    }
  }

  /** Plays a recorded voice over the mix, which dips while it speaks. */
  playVoiceClip(buffer: AudioBuffer, level = 0.9): void {
    const ctx = this.ensure();
    if (!ctx || !this.bus) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(this.bus);
    this.setDuck('voice', true);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.setDuck('voice', false);
    };
    source.start(ctx.currentTime + 0.3);
  }

  /** Dips the mix under a voice the device speaks (speech synthesis bypasses the graph). */
  duckForVoice(ducked: boolean): void {
    this.setDuck('voice', ducked);
  }

  private duckLevel(): number {
    if (this.ducks.has('preview')) return PREVIEW_DUCK;
    if (this.ducks.has('voice')) return VOICE_DUCK;
    return 1;
  }

  private setDuck(reason: 'preview' | 'voice', on: boolean): void {
    if (on) this.ducks.add(reason);
    else this.ducks.delete(reason);
    if (this.mix && this.ctx) glide(this.mix.duck.gain, this.duckLevel(), this.ctx.currentTime, on ? 0.1 : 0.4);
  }

  /**
   * A stream of everything the app is playing, for recording a session as it
   * plays. Null where the browser can't make one.
   */
  startCapture(): MediaStream | null {
    const ctx = this.ensure();
    if (!ctx || !this.analyser || typeof ctx.createMediaStreamDestination !== 'function') return null;
    this.stopCapture();
    this.capture = ctx.createMediaStreamDestination();
    this.analyser.connect(this.capture);
    return this.capture.stream;
  }

  stopCapture(): void {
    if (!this.capture) return;
    try {
      this.analyser?.disconnect(this.capture);
    } catch {
      // Already disconnected.
    }
    this.capture = null;
  }

  /** Stops the mix because something else is starting, and says so. */
  private preemptMix(): void {
    this.stopPreview(0.3);
    if (!this.mix) return;
    this.stopMix(0.7);
    this.preemptListeners.forEach((listener) => listener());
  }

  /** Exposed for level metering and for the automated audio checks. */
  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  dispose(): void {
    this.stop(0.05);
    this.stopMusic(0.05);
    this.stopMix(0.05);
    this.stopPreview(0.05);
    window.setTimeout(() => {
      void this.ctx?.close();
      this.ctx = null;
      this.master = null;
      this.bus = null;
      this.analyser = null;
      this.buffers = null;
    }, 200);
  }
}

/** One engine per document. */
export const audioEngine = new AudioEngine();

// A handle for local debugging and the automated audio checks. Stripped from
// production builds by the NODE_ENV guard.
if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  (window as unknown as { __serenityAudio?: AudioEngine }).__serenityAudio = audioEngine;
}
