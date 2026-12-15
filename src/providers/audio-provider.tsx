'use client';

import * as React from 'react';

import { useBackgroundHold } from '@/hooks/use-background-hold';
import { SOUNDSCAPE_PRIORITY, useLockScreen } from '@/hooks/use-lock-screen';
import { audioEngine } from '@/lib/audio/engine';
import { soundscapes, type SoundscapeId } from '@/lib/audio/soundscapes';

const VOLUME_KEY = 'serenity.audio.v1';

interface AudioContextValue {
  supported: boolean;
  /** The scape currently sounding, or null when nothing is playing. */
  playing: SoundscapeId | null;
  volume: number;
  muted: boolean;
  setVolume: (value: number) => void;
  toggleMuted: () => void;
  /** Starts (or crossfades to) a soundscape. Resolves once audio is running. */
  /** `level` below 1 sits the scape under a voice. */
  play: (id: SoundscapeId, level?: number) => Promise<void>;
  /**
   * Unlocks the audio context from a user gesture without starting a bed —
   * needed when the only sounds are one-shots, like the timer's bells.
   */
  prime: () => Promise<void>;
  stop: (fadeSeconds?: number) => void;
  fadeOut: (seconds: number) => void;
  /** Fades out, then stops: unless another sound is started or stopped first. */
  fadeOutThenStop: (seconds: number) => void;
  /** Loops a music file under everything else, faded in to `level`. */
  playMusic: (src: string, level?: number) => void;
  /** Fades the music down and holds its place. */
  pauseMusic: (fadeSeconds?: number) => void;
  stopMusic: (fadeSeconds?: number) => void;
  /** Dips the music while a voice speaks over it, and brings it back after. */
  duckMusic: (ducked: boolean) => void;
  /** A struck bell. The timer uses distinct pitches for start, interval and end. */
  bell: (frequency?: number) => void;
  breathCue: (direction: 'in' | 'out') => void;
}

const AudioCtx = React.createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const [playing, setPlaying] = React.useState<SoundscapeId | null>(null);
  const [volume, setVolumeState] = React.useState(0.7);
  const [muted, setMuted] = React.useState(false);
  const [supported, setSupported] = React.useState(false);

  // A soundscape playing on its own, away from any session.
  useBackgroundHold(playing !== null);

  // Read by `prime`, which must stay stable across volume changes.
  const volumeRef = React.useRef(0.7);

  React.useEffect(() => {
    setSupported(audioEngine.isSupported);
    try {
      const raw = window.localStorage.getItem(VOLUME_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { volume?: number; muted?: boolean };
        if (typeof parsed.volume === 'number') {
          volumeRef.current = parsed.volume;
          setVolumeState(parsed.volume);
          audioEngine.setVolume(parsed.volume);
        }
        if (typeof parsed.muted === 'boolean') {
          setMuted(parsed.muted);
          audioEngine.setMuted(parsed.muted);
        }
      }
    } catch {
      // Storage unavailable — the defaults are fine.
    }
  }, []);

  // Audio must never outlive the page.
  React.useEffect(
    () => () => {
      audioEngine.stop(0.2);
      audioEngine.stopMusic(0.2);
    },
    [],
  );

  // Bring cut-off sound back where the platform allows it. Where it doesn't,
  // show it as stopped, rather than a soundscape that looks on and makes no sound.
  React.useEffect(() => {
    const recover = async () => {
      if (!audioEngine.isSounding || (await audioEngine.resume())) return;
      audioEngine.stop(0);
      audioEngine.stopMusic(0);
      setPlaying(null);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void recover();
    };

    const unsubscribe = audioEngine.onInterrupted(() => void recover());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const persist = React.useCallback((next: { volume: number; muted: boolean }) => {
    try {
      window.localStorage.setItem(VOLUME_KEY, JSON.stringify(next));
    } catch {
      // Non-critical.
    }
  }, []);

  const setVolume = React.useCallback(
    (value: number) => {
      volumeRef.current = value;
      setVolumeState(value);
      audioEngine.setVolume(value);
      persist({ volume: value, muted });
    },
    [muted, persist],
  );

  const toggleMuted = React.useCallback(() => {
    setMuted((current) => {
      const next = !current;
      audioEngine.setMuted(next);
      persist({ volume, muted: next });
      return next;
    });
  }, [volume, persist]);

  // The pending stop of `fadeOutThenStop`; anything newer cancels it.
  const fadeStopRef = React.useRef<number | undefined>(undefined);
  const cancelFadeStop = () => window.clearTimeout(fadeStopRef.current);

  /*
   * Bumped by every play and stop. Waking the audio can take a moment on
   * Android, and a stop (a pause, or the screen closing) made meanwhile has
   * to win: without this the waiting play would start the bed afterwards,
   * with no screen left to stop it.
   */
  const playGenRef = React.useRef(0);

  const play = React.useCallback(
    async (id: SoundscapeId, level?: number) => {
      cancelFadeStop();
      const gen = ++playGenRef.current;
      const running = await audioEngine.resume();
      if (!running || gen !== playGenRef.current) return;
      // Re-assert the level in case a previous fade-out left the master down.
      audioEngine.setVolume(volume);
      audioEngine.play(id, level);
      setPlaying(id);
    },
    [volume],
  );

  const stop = React.useCallback((fadeSeconds?: number) => {
    cancelFadeStop();
    playGenRef.current += 1;
    audioEngine.stop(fadeSeconds);
    setPlaying(null);
  }, []);

  /*
   * A soundscape's own lock-screen card. Under a session the session's card is
   * shown instead (it ranks higher). Paused from the lock screen, the sound
   * stops but its card stays, so it can be played again from there.
   */
  const [lockPaused, setLockPaused] = React.useState<SoundscapeId | null>(null);
  React.useEffect(() => {
    if (playing) setLockPaused(null);
  }, [playing]);
  const cardScape = playing ?? lockPaused;
  useLockScreen(
    cardScape
      ? {
          title: soundscapes[cardScape].name,
          subtitle: soundscapes[cardScape].description,
          position: 0,
          playing: playing !== null,
          canSeek: false,
        }
      : null,
    {
      onPlay: () => {
        if (lockPaused) void play(lockPaused);
      },
      onPause: () => {
        if (!playing) return;
        setLockPaused(playing);
        stop(1);
      },
    },
    SOUNDSCAPE_PRIORITY,
  );

  const prime = React.useCallback(async () => {
    await audioEngine.resume();
    audioEngine.setVolume(volumeRef.current);
  }, []);

  const playMusic = React.useCallback(
    (src: string, level?: number) => audioEngine.playMusic(src, level),
    [],
  );
  const pauseMusic = React.useCallback(
    (fadeSeconds?: number) => audioEngine.pauseMusic(fadeSeconds),
    [],
  );
  const stopMusic = React.useCallback(
    (fadeSeconds?: number) => audioEngine.stopMusic(fadeSeconds),
    [],
  );
  const duckMusic = React.useCallback((ducked: boolean) => audioEngine.duckMusic(ducked), []);
  const fadeOut = React.useCallback((seconds: number) => audioEngine.fadeOut(seconds), []);
  const fadeOutThenStop = React.useCallback((seconds: number) => {
    cancelFadeStop();
    audioEngine.fadeOut(seconds);
    fadeStopRef.current = window.setTimeout(() => {
      audioEngine.stop(0.5);
      setPlaying(null);
    }, (seconds + 1) * 1000);
  }, []);
  const bell = React.useCallback((frequency?: number) => audioEngine.bell(frequency), []);
  const breathCue = React.useCallback(
    (direction: 'in' | 'out') => audioEngine.breathCue(direction),
    [],
  );

  const value = React.useMemo<AudioContextValue>(
    () => ({
      supported,
      playing,
      volume,
      muted,
      setVolume,
      toggleMuted,
      play,
      prime,
      stop,
      playMusic,
      pauseMusic,
      stopMusic,
      duckMusic,
      fadeOut,
      fadeOutThenStop,
      bell,
      breathCue,
    }),
    [
      supported,
      playing,
      volume,
      muted,
      setVolume,
      toggleMuted,
      play,
      prime,
      stop,
      playMusic,
      pauseMusic,
      stopMusic,
      duckMusic,
      fadeOut,
      fadeOutThenStop,
      bell,
      breathCue,
    ],
  );

  return <AudioCtx.Provider value={value}>{children}</AudioCtx.Provider>;
}

/** Runs `handler` when sound is cut off from outside, such as by a phone call. */
export function useOnAudioInterrupted(handler: () => void): void {
  const handlerRef = React.useRef(handler);
  handlerRef.current = handler;
  React.useEffect(() => audioEngine.onInterrupted(() => handlerRef.current()), []);
}

export function useAudio(): AudioContextValue {
  const context = React.useContext(AudioCtx);
  if (!context) {
    throw new Error('useAudio must be used inside <AudioProvider>');
  }
  return context;
}
