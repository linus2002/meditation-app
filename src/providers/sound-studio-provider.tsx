'use client';

import * as React from 'react';

import { getStudioSound, MUSIC_SOUND_ID } from '@/data/sound-library';
import { useBackgroundHold } from '@/hooks/use-background-hold';
import { useLockScreen } from '@/hooks/use-lock-screen';
import { pickVoice } from '@/hooks/use-narration';
import { useSessionRecorder } from '@/hooks/use-session-recorder';
import { forgetStudioPlay, recordStudioPlay } from '@/hooks/use-soundscapes';
import { audioEngine, type HandInstrument, type MixLayer, type MixOptions } from '@/lib/audio/engine';
import { watchForFreeze } from '@/lib/audio/freeze';
import { fadeOutPlan } from '@/lib/audio/mix-levels';
import { newPairId } from '@/lib/moods';
import type { MusicSettings } from '@/lib/music-composer';
import {
  addLayer,
  effectiveFadeOut,
  emptyDraft,
  layersSummary,
  removeLayer,
  sessionSeconds,
  studioRecordId,
  updateLayer,
  withMode,
  type PlaybackMode,
  type PlaybackSettings,
  type SoundscapeDraft,
  type StudioLayer,
} from '@/lib/sound-studio';
import {
  breathingAt,
  cueSeconds,
  editingStageAt,
  guideTimeline,
  layersForStage,
  MALA_BEADS,
  mantraCount,
  stageAt,
  stageKey,
  type StudioExtras,
  type VoiceCue,
} from '@/lib/sound-studio-extras';
import { loadClip, recordingMimeType } from '@/lib/voice-clips';
import { useAudio, useOnAudioInterrupted } from '@/providers/audio-provider';

/**
 * Sound Studio's live state, held above every screen so a soundscape keeps
 * playing, and its session keeps time, wherever the reader goes in the app.
 *
 * There is one soundscape loaded at a time (the "draft" the mixer edits) and
 * it is either silent, previewing (mixing live, nothing recorded), or in a
 * session (timed, open-ended or a sleep timer). Every edit to the draft
 * reaches the running mix straight away; nothing restarts.
 *
 * A session also runs the soundscape's extras on its clock: the journey's
 * stages, the breathing guide, interval bells and voice cues. And it can be
 * recorded as it plays, to keep.
 *
 * Sound goes through the app's one AudioEngine. A guided session or a
 * soundscape started elsewhere takes the speakers, and the studio steps aside
 * (recording what was heard) rather than playing over it.
 */

export type StudioStatus = 'idle' | 'previewing' | 'running' | 'paused' | 'finished';

export interface StudioResult {
  name: string;
  mode: PlaybackMode;
  /** Seconds heard, pauses left out. */
  seconds: number;
  completed: boolean;
  /** The timer ended with auto-stop off: the sound is still going. */
  stillPlaying: boolean;
  /** Joins the mood given before the session to the one asked for after it. */
  moodPairId: string;
  /** The id the session was recorded under. */
  recordId: string;
}

/** A finished recording of a session, ready to save or share. */
export interface SessionRecording {
  url: string;
  blob: Blob;
  mimeType: string;
  seconds: number;
  name: string;
}

interface ActiveSession {
  playId: string;
  startedAt: number;
  /** As they were when it started: edits made during it apply next time. */
  settings: PlaybackSettings;
  totalSeconds: number | null;
  moodPairId: string;
  recordId: string;
}

interface StudioContextValue {
  supported: boolean;
  draft: SoundscapeDraft;
  status: StudioStatus;
  /** The running or paused session's mode, length and progress. */
  session: { mode: PlaybackMode; totalSeconds: number | null; fadeOutSeconds: number } | null;
  elapsed: number;
  remaining: number | null;
  /** Where the session is in its journey: the stage's name, or '' when it has none. */
  stageName: string;
  /** The guide or mantra line being spoken now, for a caption. */
  caption: string | null;
  /** The mala: on or off, and beads counted. */
  mala: { enabled: boolean; count: number; beads: number };
  tapMala: () => void;
  /** Plays a note by hand, into the soundscape (and any recording). */
  playAlong: (instrument: HandInstrument, frequency: number) => void;
  result: StudioResult | null;
  /** A layer playing on its own while mixing. */
  solo: string | null;
  muted: boolean;
  /** The library sound being auditioned. */
  auditioning: string | null;
  /** A problem starting sound, in words for the reader. */
  error: string | null;
  /** The journey stage whose levels the mixer is shaping, if any. */
  editingStage: string | null;
  /** The mood check-in pair the next session will use. */
  nextMoodPairId: string;
  /** Recording the session as it plays. */
  recording: { active: boolean; supported: boolean; result: SessionRecording | null };

  loadDraft: (draft: SoundscapeDraft) => void;
  addSound: (soundId: string) => void;
  removeSound: (soundId: string) => void;
  /** The layer's level, or the level in the stage being edited. */
  setLayerVolume: (soundId: string, volume: number) => void;
  setLayerPan: (soundId: string, pan: number) => void;
  toggleLayerMute: (soundId: string) => void;
  toggleSolo: (soundId: string) => void;
  setMaster: (value: number) => void;
  toggleMuted: () => void;
  setSettings: (patch: Partial<PlaybackSettings>) => void;
  setMode: (mode: PlaybackMode) => void;
  setDetails: (details: { name?: string; description?: string; savedId?: string | null }) => void;
  /** Adds composed music (or replaces the piece already there), playing straight away if the mix is. */
  setMusic: (music: MusicSettings) => void;
  setExtras: (change: (extras: StudioExtras) => StudioExtras) => void;
  /** Shapes one stage's levels in the mixer (and hears them, previewing); null to go back to the main mix. */
  editStage: (stageId: string | null) => void;
  /** Speaks or plays a voice cue now, to hear how it sounds. */
  tryCue: (cue: VoiceCue) => Promise<void>;

  /** Starts or stops hearing the draft while mixing. Call from a tap. */
  togglePreview: () => Promise<void>;
  /** Starts a session with the draft (or `draft`, which is loaded first). Call from a tap. */
  startSession: (draft?: SoundscapeDraft) => Promise<boolean>;
  pause: () => void;
  resume: () => Promise<void>;
  /** Ends the session now, keeping what was heard; the sound fades over `fadeSeconds` (1.5 by default). */
  endSession: (fadeSeconds?: number) => void;
  /** Stops any sound and clears a finished session's summary. */
  stopAll: () => void;
  dismissResult: () => void;
  audition: (soundId: string) => Promise<void>;
  stopAudition: () => void;
  startRecording: () => boolean;
  stopRecording: () => void;
  clearRecording: () => void;
}

const StudioCtx = React.createContext<StudioContextValue | null>(null);

/** How long a listen has to last to stay in Recently Played. */
const MIN_RECENT_SECONDS = 5;
const TICK_MS = 500;
/** Seconds the levels take to move to a new journey stage. */
const STAGE_GLIDE = 8;
/** Living nature: how often each sound wanders, and how slowly it gets there. */
const DRIFT_EVERY_MS = 20_000;
const DRIFT_GLIDE = 15;
const CANT_START = 'Sound couldn’t start. Check that the phone isn’t muted, then try again.';

function toEngineLayers(layers: readonly StudioLayer[]): MixLayer[] {
  return layers.flatMap((layer) => {
    const sound = getStudioSound(layer.soundId);
    if (!sound) return [];
    return [
      {
        key: layer.soundId,
        sound: sound.synth,
        volume: layer.volume,
        muted: layer.muted,
        pan: layer.pan ?? 0,
        // A new composition is a new piece: the engine cross-fades to it.
        ...(layer.music ? { params: layer.music, variant: JSON.stringify(layer.music) } : {}),
      },
    ];
  });
}

function displayName(draft: SoundscapeDraft): string {
  return draft.name.trim() || 'Untitled soundscape';
}

/** Speaks a line with the device's own voice, slowly; resolves when it has finished. */
function speak(text: string, onStart: () => void, onEnd: () => void): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(window.speechSynthesis.getVoices());
  if (voice) utterance.voice = voice;
  utterance.rate = 0.85;
  utterance.pitch = 0.95;
  utterance.onstart = onStart;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
}

export function SoundStudioProvider({ children }: { children: React.ReactNode }) {
  const audio = useAudio();
  const [draft, setDraft] = React.useState<SoundscapeDraft>(emptyDraft);
  const [status, setStatus] = React.useState<StudioStatus>('idle');
  const [elapsed, setElapsed] = React.useState(0);
  const [result, setResult] = React.useState<StudioResult | null>(null);
  const [solo, setSolo] = React.useState<string | null>(null);
  const [muted, setMuted] = React.useState(false);
  const [auditioning, setAuditioning] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [session, setSession] = React.useState<ActiveSession | null>(null);
  const [recordId, setRecordId] = React.useState(studioRecordId(null));
  /** What the journey asks of the mix right now; changes as it moves on. */
  const [stageKeyState, setStageKey] = React.useState('');
  /** Living nature: how far each natural sound has drifted from its level. */
  const [drift, setDrift] = React.useState<Record<string, number>>({});
  /** The guide or mantra line being spoken, shown as a caption. */
  const [caption, setCaption] = React.useState<string | null>(null);
  const [malaCount, setMalaCount] = React.useState(0);
  const [editingStage, setEditingStage] = React.useState<string | null>(null);
  const [nextMoodPairId, setNextMoodPairId] = React.useState(() => newPairId());
  const [recordingActive, setRecordingActive] = React.useState(false);
  const [recordingResult, setRecordingResult] = React.useState<SessionRecording | null>(null);

  // Read inside async handlers and engine callbacks, which outlive a render.
  const draftRef = React.useRef(draft);
  draftRef.current = draft;
  const statusRef = React.useRef(status);
  statusRef.current = status;
  const sessionRef = React.useRef(session);
  sessionRef.current = session;
  const mutedRef = React.useRef(muted);
  mutedRef.current = muted;
  const nextMoodRef = React.useRef(nextMoodPairId);
  nextMoodRef.current = nextMoodPairId;

  /** Time heard: the runs before the last pause, plus the current run. */
  const runRef = React.useRef<{ before: number; since: number | null }>({ before: 0, since: null });
  const heard = React.useCallback(() => {
    const run = runRef.current;
    return run.before + (run.since !== null ? (Date.now() - run.since) / 1000 : 0);
  }, []);
  /** When the current preview began, to keep its breathing in step. */
  const previewStartRef = React.useRef(0);

  // The recorder is a fresh object each render; held in a ref so the clock and
  // the handlers below stay stable (a restarted clock would lose its freeze check).
  const recorder = useSessionRecorder(recordId);
  const recorderRef = React.useRef(recorder);
  recorderRef.current = recorder;

  const mixOptions = React.useCallback(
    (): MixOptions => ({
      master: mutedRef.current ? 0 : draftRef.current.master,
      solo: null,
      space: draftRef.current.extras.space,
    }),
    [],
  );

  // ---- What the mix should sound like right now --------------------------------

  const driftRef = React.useRef(drift);
  driftRef.current = drift;

  /** The layers as the journey (or the stage being edited) has them at this moment. */
  const layersNow = React.useCallback((): StudioLayer[] => {
    const current = draftRef.current;
    const active = sessionRef.current;
    let layers = current.layers;
    if (active) {
      const stage = stageAt(
        current.extras.journey,
        heard(),
        active.totalSeconds,
        active.settings.mode === 'sleep',
        current.extras.brainwaveJourney,
      );
      layers = layersForStage(current.layers, stage);
    } else if (editingStage) {
      const stage = editingStageAt(current.extras.journey, editingStage);
      if (stage) layers = layersForStage(current.layers, stage);
    }
    // Living nature: each natural sound a little above or below its level, slowly changing.
    const moved = driftRef.current;
    return layers.map((layer) =>
      moved[layer.soundId] ? { ...layer, volume: Math.min(1, layer.volume * moved[layer.soundId]) } : layer,
    );
  }, [editingStage, heard]);

  const engineLayers = React.useMemo(
    () => toEngineLayers(layersNow()),
    // Recomputed when the draft changes or the journey moves on to another stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, stageKeyState, drift, editingStage, session, layersNow],
  );

  const sounding = status === 'previewing' || status === 'running';
  const lastStageRef = React.useRef(stageKeyState);
  const lastDriftRef = React.useRef(drift);
  React.useEffect(() => {
    if (!sounding) return;
    const moved = lastStageRef.current !== stageKeyState;
    const drifted = lastDriftRef.current !== drift;
    lastStageRef.current = stageKeyState;
    lastDriftRef.current = drift;
    audioEngine.updateMix(engineLayers, {
      master: muted ? 0 : draft.master,
      solo,
      space: draft.extras.space,
      glide: moved ? STAGE_GLIDE : drifted ? DRIFT_GLIDE : undefined,
    });
  }, [sounding, engineLayers, draft.master, draft.extras.space, muted, solo, stageKeyState, drift]);

  // Living nature: every so often, each natural sound wanders a little up or down.
  const living = draft.extras.living;
  React.useEffect(() => {
    if (!sounding || !living) {
      if (Object.keys(driftRef.current).length > 0) setDrift({});
      return undefined;
    }
    const wander = () => {
      const next: Record<string, number> = {};
      for (const layer of draftRef.current.layers) {
        if (getStudioSound(layer.soundId)?.category !== 'nature') continue;
        const was = driftRef.current[layer.soundId] ?? 1;
        // A random walk kept between 60% and 115% of the level that was set.
        next[layer.soundId] = Math.min(1.15, Math.max(0.6, was + (Math.random() - 0.5) * 0.3));
      }
      setDrift(next);
    };
    wander();
    const id = window.setInterval(wander, DRIFT_EVERY_MS);
    return () => window.clearInterval(id);
  }, [sounding, living]);

  // A solo for a layer that has since been removed means nothing.
  React.useEffect(() => {
    if (solo && !draft.layers.some((layer) => layer.soundId === solo)) setSolo(null);
  }, [solo, draft.layers]);

  // A stage that has been removed can't be edited.
  React.useEffect(() => {
    if (editingStage && !draft.extras.journey.stages.some((stage) => stage.id === editingStage)) setEditingStage(null);
  }, [editingStage, draft.extras.journey.stages]);

  // ---- The breathing guide ------------------------------------------------------

  const breathSegmentRef = React.useRef(0);

  /** Starts (or stops) the breathing pulse and cues, in step with the session's clock. */
  const applyBreathing = React.useCallback(() => {
    const { breathing } = draftRef.current.extras;
    const active = sessionRef.current;
    const elapsedNow = active ? heard() : (Date.now() - previewStartRef.current) / 1000;
    const { phases, offset, segment } = breathingAt(breathing, elapsedNow, active?.totalSeconds ?? null);
    breathSegmentRef.current = segment;
    audioEngine.setBreathGuide(phases.length > 0 ? phases : null, {
      offset,
      pulse: breathing.pulse,
      cues: breathing.cues,
    });
  }, [heard]);

  const breathingKey = JSON.stringify(draft.extras.breathing);
  React.useEffect(() => {
    if (sounding) applyBreathing();
    // Re-applied when the breathing settings change, or sound starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [breathingKey, sounding]);

  // A short buzz as each in-breath begins, where the phone can vibrate.
  const haptic = draft.extras.breathing.haptic && draft.extras.breathing.pattern !== 'off';
  React.useEffect(() => {
    if (status !== 'running' || !haptic || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return undefined;
    }
    let lastPhase = -1;
    const id = window.setInterval(() => {
      const active = sessionRef.current;
      if (!active) return;
      const { phases, offset } = breathingAt(draftRef.current.extras.breathing, heard(), active.totalSeconds);
      const cycle = phases.reduce((sum, phase) => sum + phase.seconds, 0);
      if (cycle <= 0) return;
      let at = offset % cycle;
      let index = 0;
      while (index < phases.length - 1 && at >= phases[index].seconds) {
        at -= phases[index].seconds;
        index += 1;
      }
      if (index !== lastPhase) {
        if (lastPhase !== -1 && phases[index].label.toLowerCase().includes('in')) navigator.vibrate(45);
        lastPhase = index;
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [status, haptic, heard]);

  // ---- Voice cues ---------------------------------------------------------------

  const playCue = React.useCallback(async (cue: VoiceCue) => {
    if (cue.kind === 'spoken') {
      speak(
        cue.text,
        () => audioEngine.duckForVoice(true),
        () => audioEngine.duckForVoice(false),
      );
      return;
    }
    if (!cue.clipId) return;
    const clip = await loadClip(cue.clipId);
    if (!clip) return;
    const buffer = await audioEngine.decodeClip(await clip.blob.arrayBuffer());
    if (buffer) audioEngine.playVoiceClip(buffer);
  }, []);

  /** Says a guide or mantra line, showing it as a caption while it is heard. */
  /**
   * Guide and mantra lines, said one at a time. Each shows as a caption while
   * it is heard; the next follows when the voice finishes, or after a
   * generous estimate if this device has no voice to report back, so the
   * captions carry the guide even on a phone without speech.
   */
  const linesRef = React.useRef<{ queue: string[]; busy: boolean; timer: number }>({ queue: [], busy: false, timer: 0 });
  const nextLine = React.useCallback(() => {
    const lines = linesRef.current;
    const text = lines.queue.shift();
    if (!text) {
      lines.busy = false;
      setCaption(null);
      return;
    }
    lines.busy = true;
    setCaption(text);
    audioEngine.duckForVoice(true);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(lines.timer);
      audioEngine.duckForVoice(false);
      lines.timer = window.setTimeout(nextLine, 700);
    };
    speak(text, () => undefined, finish);
    // About a slow speaking pace, with room to spare.
    lines.timer = window.setTimeout(finish, 3000 + text.length * 90);
  }, []);
  const sayLine = React.useCallback(
    (text: string) => {
      linesRef.current.queue.push(text);
      if (!linesRef.current.busy) nextLine();
    },
    [nextLine],
  );
  /** Stops any line being said and drops the rest. */
  const hushLines = React.useCallback(() => {
    const lines = linesRef.current;
    lines.queue = [];
    lines.busy = false;
    window.clearTimeout(lines.timer);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    audioEngine.duckForVoice(false);
    setCaption(null);
  }, []);

  const playMantra = React.useCallback(async () => {
    const { mantra } = draftRef.current.extras;
    if (mantra.source === 'recording' && mantra.clipId) {
      await playCue({ id: 'mantra', kind: 'recording', clipId: mantra.clipId, text: mantra.text, at: 'start' });
      return;
    }
    if (mantra.text.trim()) sayLine(mantra.text);
  }, [playCue, sayLine]);

  const tryCue = React.useCallback(
    async (cue: VoiceCue) => {
      await audioEngine.resume();
      await playCue(cue);
    },
    [playCue],
  );

  // ---- Recording a session as it plays -------------------------------------------

  const mediaRecorderRef = React.useRef<{ recorder: MediaRecorder; chunks: Blob[]; startedAt: number; name: string } | null>(null);
  const recordingSupported =
    typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && audioEngine.isSupported;

  const stopRecording = React.useCallback(() => {
    const current = mediaRecorderRef.current;
    if (!current) return;
    mediaRecorderRef.current = null;
    if (current.recorder.state !== 'inactive') current.recorder.stop();
  }, []);

  const startRecording = React.useCallback((): boolean => {
    if (!recordingSupported || mediaRecorderRef.current) return false;
    const stream = audioEngine.startCapture();
    if (!stream) return false;
    const mimeType = recordingMimeType();
    let mediaRecorder: MediaRecorder;
    try {
      mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      audioEngine.stopCapture();
      return false;
    }
    const entry = { recorder: mediaRecorder, chunks: [] as Blob[], startedAt: Date.now(), name: displayName(draftRef.current) };
    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) entry.chunks.push(event.data);
    };
    mediaRecorder.onstop = () => {
      audioEngine.stopCapture();
      setRecordingActive(false);
      const type = mediaRecorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(entry.chunks, { type });
      if (blob.size === 0) return;
      setRecordingResult((previous) => {
        if (previous) URL.revokeObjectURL(previous.url);
        return {
          url: URL.createObjectURL(blob),
          blob,
          mimeType: type,
          seconds: Math.round((Date.now() - entry.startedAt) / 1000),
          name: entry.name,
        };
      });
    };
    mediaRecorder.start(1000);
    mediaRecorderRef.current = entry;
    setRecordingActive(true);
    return true;
  }, [recordingSupported]);

  const clearRecording = React.useCallback(() => {
    setRecordingResult((previous) => {
      if (previous) URL.revokeObjectURL(previous.url);
      return null;
    });
  }, []);

  // ---- Ending a session -----------------------------------------------------

  const noteRecent = React.useCallback(
    (active: ActiveSession, seconds: number, completed: boolean) => {
      const current = draftRef.current;
      recordStudioPlay({
        id: active.playId,
        soundscapeId: current.savedId,
        presetId: current.presetId,
        name: displayName(current),
        layers: current.layers,
        master: current.master,
        settings: active.settings,
        extras: current.extras,
        startedAt: active.startedAt,
        seconds,
        status: completed ? 'completed' : 'interrupted',
      });
    },
    [],
  );

  /**
   * Writes the session to the practice history (unless it was a sleep timer,
   * which is not meditation) and to Recently Played, then clears it.
   */
  const closeSession = React.useCallback(
    (completed: boolean, reachedEnd: boolean): StudioResult | null => {
      const active = sessionRef.current;
      if (!active) return null;
      const seconds = Math.round(reachedEnd && active.totalSeconds ? active.totalSeconds : heard());
      const current = draftRef.current;

      const recorder = recorderRef.current;
      if (active.settings.mode !== 'sleep') {
        recorder.elapsedRef.current = seconds;
        // Only a timer run to its end counts however short; an open-ended
        // session stopped after a few seconds still needs the usual minute.
        if (reachedEnd) recorder.markFinished();
        recorder.commit(completed);
      }

      if (seconds < MIN_RECENT_SECONDS && !completed) forgetStudioPlay(active.playId);
      else noteRecent(active, seconds, completed);

      stopRecording();
      hushLines();

      // Nothing left for a late flush to write.
      recorder.restart();
      runRef.current = { before: 0, since: null };
      sessionRef.current = null;
      setSession(null);
      setElapsed(0);
      setStageKey('');
      return {
        name: displayName(current),
        mode: active.settings.mode,
        seconds,
        completed,
        stillPlaying: false,
        moodPairId: active.moodPairId,
        recordId: active.recordId,
      };
    },
    [heard, hushLines, noteRecent, stopRecording],
  );

  /** Ends whatever is under way, quietly: a new soundscape is being loaded or started. */
  const settleCurrent = React.useCallback(() => {
    const current = statusRef.current;
    if (current === 'running' || current === 'paused') {
      closeSession(sessionRef.current?.settings.mode === 'continuous', false);
    }
    if (current === 'running' || current === 'previewing') audioEngine.stopMix(0.6);
    stopRecording();
    setStatus('idle');
    setResult(null);
  }, [closeSession, stopRecording]);

  // ---- The clock --------------------------------------------------------------

  const completeRef = React.useRef<() => void>(() => {});
  /** Bells struck and cues heard in this session, so each happens once. */
  const firedRef = React.useRef<{ bells: number; cues: Set<string>; guide: number; mantra: number }>({
    bells: 0,
    cues: new Set(),
    guide: 0,
    mantra: 0,
  });

  React.useEffect(() => {
    if (status !== 'running') return undefined;
    const watch = watchForFreeze(() => audioEngine.soundClock);
    const id = window.setInterval(() => {
      const now = Date.now();
      // The app was frozen and the sound with it: stop the clock where it was last heard.
      if (watch.frozen(now)) {
        const run = runRef.current;
        if (run.since !== null) {
          run.before += Math.max(0, (watch.lastTick - run.since) / 1000);
          run.since = null;
        }
        audioEngine.stopMix(0.3);
        mediaRecorderRef.current?.recorder.pause();
        setStatus('paused');
        return;
      }
      const active = sessionRef.current;
      if (!active) return;
      const seconds = heard();
      const total = active.totalSeconds;
      if (active.settings.mode !== 'sleep') recorderRef.current.elapsedRef.current = seconds;
      if (total !== null && seconds >= total) {
        completeRef.current();
        return;
      }
      setElapsed(seconds);

      const { extras } = draftRef.current;
      // The journey moving on.
      const stage = stageAt(extras.journey, seconds, total, active.settings.mode === 'sleep', extras.brainwaveJourney);
      setStageKey(stageKey(stage));

      // A slowing breath moves to its next pace each third.
      if (extras.breathing.pattern !== 'off' && extras.breathing.slowing) {
        if (breathingAt(extras.breathing, seconds, total).segment !== breathSegmentRef.current) applyBreathing();
      }

      // The guide's lines, each at its moment.
      const lines = guideTimeline(extras.guide);
      while (firedRef.current.guide < lines.length && seconds >= lines[firedRef.current.guide].at) {
        const line = lines[firedRef.current.guide];
        firedRef.current.guide += 1;
        // Lines skipped by a long freeze aren't all spoken at once: only the latest.
        if (firedRef.current.guide === lines.length || seconds < lines[firedRef.current.guide].at) sayLine(line.text);
      }

      // The mantra, and the mala counting it.
      const said = mantraCount(extras.mantra, seconds);
      if (said > firedRef.current.mantra) {
        firedRef.current.mantra = said;
        void playMantra();
        if (extras.mantra.mala) {
          setMalaCount((count) => {
            const next = Math.min(MALA_BEADS, count + 1);
            if (next === MALA_BEADS && count < MALA_BEADS) audio.bell(523.25);
            return next;
          });
        }
      }

      // Interval bells, never in the last few seconds.
      if (extras.intervalBells > 0) {
        const index = Math.floor(seconds / (extras.intervalBells * 60));
        if (index > firedRef.current.bells && (total === null || total - seconds > 5)) {
          firedRef.current.bells = index;
          audio.bell(659.25);
        }
      }

      // Voice cues at their moment.
      for (const cue of extras.cues) {
        if (firedRef.current.cues.has(cue.id)) continue;
        if (seconds >= cueSeconds(cue.at, total, active.settings.fadeInSeconds)) {
          firedRef.current.cues.add(cue.id);
          void playCue(cue);
        }
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [status, heard, audio, playCue, sayLine, playMantra, applyBreathing]);

  completeRef.current = () => {
    const active = sessionRef.current;
    if (!active) return;
    const { settings } = active;
    const stops = settings.mode === 'sleep' || settings.autoStop;
    const waking = draftRef.current.extras.journey.wake;
    const summary = closeSession(true, true);
    if (!summary) return;
    if (settings.mode === 'timed' && settings.endBell) audio.bell(392);
    if (stops) {
      // The fade-out has already run on the audio clock; this only tidies up.
      // A wake-up ends bright, so it lets go over a few seconds instead.
      audioEngine.stopMix(waking ? 3 : 0.3);
      setStatus('finished');
      setResult(summary);
    } else {
      // Auto-stop off: the session is over and counted, the sound plays on.
      setStatus('previewing');
      setResult({ ...summary, stillPlaying: true });
    }
  };

  // ---- Outside events ---------------------------------------------------------

  // A guided session or a soundscape took the speakers.
  React.useEffect(
    () =>
      audioEngine.onMixPreempted(() => {
        const current = statusRef.current;
        if (current === 'running' || current === 'paused') {
          closeSession(sessionRef.current?.settings.mode === 'continuous', false);
        }
        if (current !== 'finished') setStatus('idle');
      }),
    [closeSession],
  );

  // A call or the like cut the sound off: hold the session, as the timer does.
  useOnAudioInterrupted(() => {
    if (statusRef.current !== 'running') return;
    const run = runRef.current;
    run.before = heard();
    run.since = null;
    audioEngine.stopMix(0.2);
    mediaRecorderRef.current?.recorder.pause();
    setStatus('paused');
  });

  React.useEffect(
    () =>
      audioEngine.onPreviewChange((id) => {
        if (id === null) setAuditioning(null);
      }),
    [],
  );

  // Recently Played keeps up if the app is closed mid-session.
  React.useEffect(() => {
    const flush = () => {
      const active = sessionRef.current;
      if (active) noteRecent(active, Math.round(heard()), false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [heard, noteRecent]);

  // ---- Starting sound ---------------------------------------------------------

  /** Unlocks audio from the tap and clears anything else playing. */
  const takeSpeakers = React.useCallback(async (): Promise<boolean> => {
    setError(null);
    if (!audioEngine.isSupported) {
      setError('This browser can’t play Sound Studio’s sounds. Try a recent version of Chrome, Safari or Firefox.');
      return false;
    }
    // Brings back the app's volume too, in case a sleep wind-down faded it away.
    await audio.prime();
    audio.stop(0.8);
    audio.stopMusic(0.8);
    return true;
  }, [audio]);

  /** The end-of-session fade for `remaining` seconds: none with a wake-up, which ends bright. */
  const fadeFor = React.useCallback((settings: PlaybackSettings, remaining: number | null) => {
    if (remaining === null || draftRef.current.extras.journey.wake) return null;
    return fadeOutPlan(remaining, effectiveFadeOut(settings));
  }, []);

  const togglePreview = React.useCallback(async () => {
    const current = statusRef.current;
    if (current === 'previewing') {
      audioEngine.stopMix(0.8);
      setStatus('idle');
      setResult(null);
      return;
    }
    if (current === 'running' || current === 'paused') return;
    if (draftRef.current.layers.length === 0) return;
    if (!(await takeSpeakers())) return;
    const started = audioEngine.startMix(toEngineLayers(layersNow()), mixOptions(), { fadeIn: 0.8 });
    if (!started) {
      setError(CANT_START);
      return;
    }
    previewStartRef.current = Date.now();
    setResult(null);
    setStatus('previewing');
  }, [layersNow, mixOptions, takeSpeakers]);

  const startSession = React.useCallback(
    async (next?: SoundscapeDraft): Promise<boolean> => {
      const wasPreviewing = statusRef.current === 'previewing' && !next;
      if (next || statusRef.current === 'running' || statusRef.current === 'paused') {
        settleCurrent();
      }
      if (next) {
        draftRef.current = next;
        setDraft(next);
      }
      setEditingStage(null);
      const current = draftRef.current;
      if (current.layers.length === 0) return false;
      if (!(await takeSpeakers())) return false;

      const settings = current.settings;
      const totalSeconds = sessionSeconds(settings);
      const startedAt = Date.now();
      const moodPairId = nextMoodRef.current;
      const active: ActiveSession = {
        playId: `play-${startedAt.toString(36)}`,
        startedAt,
        settings,
        totalSeconds,
        moodPairId,
        recordId: studioRecordId(current.savedId),
      };
      // Set before the mix is built, so it starts at the journey's first stage.
      sessionRef.current = active;
      runRef.current = { before: 0, since: startedAt };
      setSolo(null);
      const started = audioEngine.startMix(toEngineLayers(layersNow()), mixOptions(), {
        fadeIn: settings.fadeInSeconds,
        fadeOut: fadeFor(settings, totalSeconds),
        dip: wasPreviewing,
      });
      if (!started) {
        sessionRef.current = null;
        runRef.current = { before: 0, since: null };
        setError(CANT_START);
        return false;
      }

      setSession(active);
      firedRef.current = { bells: 0, cues: new Set(), guide: 0, mantra: 0 };
      setMalaCount(0);
      setCaption(null);
      recorderRef.current.restart();
      setRecordId(active.recordId);
      setNextMoodPairId(newPairId());
      noteRecent(active, 0, false);
      setStageKey('');
      setElapsed(0);
      setResult(null);
      setStatus('running');
      return true;
    },
    [fadeFor, layersNow, mixOptions, noteRecent, settleCurrent, takeSpeakers],
  );

  const pause = React.useCallback(() => {
    if (statusRef.current !== 'running') return;
    const run = runRef.current;
    run.before = heard();
    run.since = null;
    setElapsed(run.before);
    // Torn down rather than held silent: the sounds are generated, so there is
    // no place to lose, and a paused phone should not be working.
    audioEngine.stopMix(0.6);
    hushLines();
    mediaRecorderRef.current?.recorder.pause();
    if (sessionRef.current?.settings.mode !== 'sleep') {
      recorderRef.current.elapsedRef.current = run.before;
      recorderRef.current.commit(false, true);
    }
    setStatus('paused');
  }, [heard, hushLines]);

  const resume = React.useCallback(async () => {
    const active = sessionRef.current;
    if (statusRef.current !== 'paused' || !active) return;
    if (!(await takeSpeakers())) return;
    const run = runRef.current;
    const remaining = active.totalSeconds !== null ? Math.max(0, active.totalSeconds - run.before) : null;
    const started = audioEngine.startMix(toEngineLayers(layersNow()), mixOptions(), {
      fadeIn: 1.2,
      fadeOut: fadeFor(active.settings, remaining),
    });
    if (!started) {
      setError(CANT_START);
      return;
    }
    run.since = Date.now();
    const media = mediaRecorderRef.current?.recorder;
    if (media?.state === 'paused') media.resume();
    setStatus('running');
  }, [fadeFor, layersNow, mixOptions, takeSpeakers]);

  const endSession = React.useCallback((fadeSeconds = 1.5) => {
    const current = statusRef.current;
    if (current !== 'running' && current !== 'paused') return;
    // An open-ended session has no end but the one the reader chooses.
    const summary = closeSession(sessionRef.current?.settings.mode === 'continuous', false);
    audioEngine.stopMix(fadeSeconds);
    if (summary && summary.seconds >= MIN_RECENT_SECONDS) {
      setResult(summary);
      setStatus('finished');
    } else {
      setStatus('idle');
    }
  }, [closeSession]);

  const stopAll = React.useCallback(() => {
    settleCurrent();
    audioEngine.stopPreview();
  }, [settleCurrent]);

  const dismissResult = React.useCallback(() => {
    setResult(null);
    if (statusRef.current === 'finished') setStatus('idle');
  }, []);

  const audition = React.useCallback(async (soundId: string) => {
    const sound = getStudioSound(soundId);
    if (!sound) return;
    setError(null);
    if (!(await audioEngine.resume())) {
      setError(CANT_START);
      return;
    }
    if (audioEngine.previewSound(sound.synth, 12)) setAuditioning(soundId);
  }, []);
  const stopAudition = React.useCallback(() => audioEngine.stopPreview(), []);

  // ---- Editing the draft ----------------------------------------------------------

  const edit = React.useCallback((change: (current: SoundscapeDraft) => SoundscapeDraft) => {
    setDraft((current) => {
      const next = change(current);
      draftRef.current = next;
      return next;
    });
  }, []);

  const loadDraft = React.useCallback(
    (next: SoundscapeDraft) => {
      settleCurrent();
      audioEngine.stopPreview();
      setSolo(null);
      setEditingStage(null);
      draftRef.current = next;
      setDraft(next);
    },
    [settleCurrent],
  );

  const setExtras = React.useCallback(
    (change: (extras: StudioExtras) => StudioExtras) => edit((current) => ({ ...current, extras: change(current.extras) })),
    [edit],
  );

  const setLayerVolume = React.useCallback(
    (soundId: string, volume: number) => {
      if (editingStage) {
        setExtras((extras) => ({
          ...extras,
          journey: {
            ...extras.journey,
            stages: extras.journey.stages.map((stage) =>
              stage.id === editingStage
                ? { ...stage, levels: { ...stage.levels, [soundId]: Math.min(1, Math.max(0, volume)) } }
                : stage,
            ),
          },
        }));
        return;
      }
      edit((current) => updateLayer(current, soundId, { volume }));
    },
    [edit, editingStage, setExtras],
  );

  const value = React.useMemo<StudioContextValue>(
    () => ({
      supported: audio.supported,
      draft,
      status,
      session: session
        ? {
            mode: session.settings.mode,
            totalSeconds: session.totalSeconds,
            fadeOutSeconds: draft.extras.journey.wake ? 0 : effectiveFadeOut(session.settings),
          }
        : null,
      elapsed,
      remaining: session?.totalSeconds != null ? Math.max(0, session.totalSeconds - elapsed) : null,
      stageName: session
        ? stageAt(draft.extras.journey, elapsed, session.totalSeconds, session.settings.mode === 'sleep').name
        : '',
      caption,
      mala: { enabled: draft.extras.mantra.mala, count: malaCount, beads: MALA_BEADS },
      tapMala: () =>
        setMalaCount((count) => {
          const next = Math.min(MALA_BEADS, count + 1);
          if (next === MALA_BEADS && count < MALA_BEADS) audio.bell(523.25);
          return next;
        }),
      playAlong: (instrument, frequency) => {
        void audioEngine.resume();
        audioEngine.playNote(instrument, frequency);
      },
      result,
      solo,
      muted,
      auditioning,
      error,
      editingStage,
      nextMoodPairId,
      recording: { active: recordingActive, supported: recordingSupported, result: recordingResult },
      loadDraft,
      addSound: (soundId) => edit((current) => addLayer(current, soundId)),
      removeSound: (soundId) => edit((current) => removeLayer(current, soundId)),
      setLayerVolume,
      setLayerPan: (soundId, pan) => edit((current) => updateLayer(current, soundId, { pan })),
      toggleLayerMute: (soundId) =>
        edit((current) =>
          updateLayer(current, soundId, {
            muted: !current.layers.find((layer) => layer.soundId === soundId)?.muted,
          }),
        ),
      toggleSolo: (soundId) => setSolo((current) => (current === soundId ? null : soundId)),
      setMaster: (master) => edit((current) => ({ ...current, master: Math.min(1, Math.max(0, master)) })),
      toggleMuted: () => setMuted((current) => !current),
      setSettings: (patch) => edit((current) => ({ ...current, settings: { ...current.settings, ...patch } })),
      setMode: (mode) => edit((current) => ({ ...current, settings: withMode(current.settings, mode) })),
      setMusic: (music) =>
        edit((current) =>
          current.layers.some((layer) => layer.soundId === MUSIC_SOUND_ID)
            ? updateLayer(current, MUSIC_SOUND_ID, { music })
            : updateLayer(addLayer(current, MUSIC_SOUND_ID), MUSIC_SOUND_ID, { music }),
        ),
      setExtras,
      editStage: setEditingStage,
      tryCue,
      setDetails: ({ name, description, savedId }) =>
        edit((current) => ({
          ...current,
          name: name ?? current.name,
          description: description ?? current.description,
          savedId: savedId === undefined ? current.savedId : savedId,
        })),
      togglePreview,
      startSession,
      pause,
      resume,
      endSession,
      stopAll,
      dismissResult,
      audition,
      stopAudition,
      startRecording,
      stopRecording,
      clearRecording,
    }),
    [
      draft,
      status,
      session,
      elapsed,
      caption,
      malaCount,
      audio,
      result,
      solo,
      muted,
      auditioning,
      error,
      editingStage,
      nextMoodPairId,
      recordingActive,
      recordingSupported,
      recordingResult,
      loadDraft,
      edit,
      setLayerVolume,
      setExtras,
      tryCue,
      togglePreview,
      startSession,
      pause,
      resume,
      endSession,
      stopAll,
      dismissResult,
      audition,
      stopAudition,
      startRecording,
      stopRecording,
      clearRecording,
    ],
  );

  // ---- Staying alive, and the lock screen --------------------------------------

  useBackgroundHold(status === 'running' || status === 'previewing');

  const onLockScreen = status === 'running' || status === 'paused' || status === 'previewing';
  useLockScreen(
    onLockScreen
      ? {
          title: displayName(draft),
          subtitle: `Sound Studio · ${layersSummary(draft.layers)}`,
          duration: session?.totalSeconds ?? undefined,
          position: session ? elapsed : 0,
          playing: status !== 'paused',
          canSeek: false,
        }
      : null,
    {
      onPlay: () => {
        if (statusRef.current === 'paused') void resume();
        else if (statusRef.current === 'idle') void togglePreview();
      },
      onPause: () => {
        if (statusRef.current === 'running') pause();
        else if (statusRef.current === 'previewing') void togglePreview();
      },
    },
  );

  return <StudioCtx.Provider value={value}>{children}</StudioCtx.Provider>;
}

export function useSoundStudio(): StudioContextValue {
  const context = React.useContext(StudioCtx);
  if (!context) throw new Error('useSoundStudio must be used inside <SoundStudioProvider>');
  return context;
}
