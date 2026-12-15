'use client';

import * as React from 'react';

import { useNarration } from '@/hooks/use-narration';
import { estimatedSeconds, segmentAfterSeconds, segmentStory, totalLength } from '@/lib/story';
import type { Story, StoryNarration } from '@/types';

/**
 * What the story screen needs from a reader, whether that is a recording or
 * the device's own voice. The two keep position differently (seconds against
 * sentences), so the seek bar is described here rather than assumed.
 */
export interface StoryPlayer {
  /** False only when there is neither a recording nor speech synthesis. */
  supported: boolean;
  /** Started and not yet stopped or finished; true while paused too. */
  speaking: boolean;
  paused: boolean;
  elapsed: number;
  total: number;
  /** True for a recording; the device voice's clocks are estimates. */
  exact: boolean;
  /** The paragraph being read, or -1 before it starts. */
  activeParagraph: number;
  seek: { value: number; max: number; label: string };
  seekTo: (value: number) => void;
  play: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  skip: (seconds: number) => void;
  /** The recording couldn't be played, so the device's voice is reading instead. */
  fellBack: boolean;
}

/** Shown on the lock screen and in the notification shade while it plays. */
interface NowPlaying {
  title: string;
  artist: string;
  artwork?: string;
}

/**
 * Plays a recorded narration through a plain audio element, so the phone's
 * own volume buttons and lock-screen controls work as they do for any audio.
 */
function useRecording(
  recording: StoryNarration | undefined,
  nowPlaying: NowPlaying,
  loop = false,
  onEnded?: () => void,
) {
  const loopRef = React.useRef(loop);
  loopRef.current = loop;
  const endedRef = React.useRef(onEnded);
  endedRef.current = onEnded;
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [speaking, setSpeaking] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  /** Asked to play and not since paused or stopped: only then is a load error a failure. */
  const wantRef = React.useRef(false);

  const src = recording?.src;

  React.useEffect(() => {
    if (!src) return undefined;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.src = src;
    audioRef.current = audio;
    setFailed(false);
    wantRef.current = false;

    const onTime = () => setElapsed(audio.currentTime);
    const onPlay = () => {
      setSpeaking(true);
      setPaused(false);
    };
    const onPause = () => {
      if (!audio.ended) setPaused(true);
    };
    const onEnded = () => {
      if (loopRef.current) {
        // Round again from the top, as one unbroken listen.
        audio.currentTime = 0;
        void audio.play().catch(() => setPaused(true));
        return;
      }
      wantRef.current = false;
      setSpeaking(false);
      setPaused(false);
      setElapsed(0);
      audio.currentTime = 0;
      endedRef.current?.();
    };
    // A preload that fails (briefly offline, say) is tried again on play; only
    // a recording that won't play when asked hands over to the device voice.
    const onError = () => {
      if (wantRef.current) setFailed(true);
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      // The reading must never outlive the screen.
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    };
  }, [src]);

  const play = React.useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    wantRef.current = true;
    // An element that failed stays failed: load it again to retry.
    if (audio.error) audio.load();
    void audio.play().catch((error: unknown) => {
      const name = error instanceof DOMException ? error.name : '';
      // Interrupted by our own pause or a seek: nothing wrong.
      if (name === 'AbortError') return;
      // The browser wants a tap first: wait for it, paused.
      if (name === 'NotAllowedError') {
        setPaused(true);
        return;
      }
      setFailed(true);
    });
  }, []);
  const pause = React.useCallback(() => {
    wantRef.current = false;
    audioRef.current?.pause();
  }, []);
  /** Tries the recording again, after a failure (the connection is back). */
  const retry = React.useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    wantRef.current = false;
    audio.load();
    setFailed(false);
  }, []);
  const stop = React.useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    wantRef.current = false;
    audio.pause();
    audio.currentTime = 0;
    setSpeaking(false);
    setPaused(false);
    setElapsed(0);
  }, []);
  const seekTo = React.useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const end = recording?.duration ?? audio.duration;
    audio.currentTime = Math.min(Math.max(0, seconds), Math.max(0, end - 0.5));
    setElapsed(audio.currentTime);
  }, [recording?.duration]);
  const skip = React.useCallback(
    (seconds: number) => seekTo((audioRef.current?.currentTime ?? 0) + seconds),
    [seekTo],
  );

  // Lock-screen and headphone controls, where the platform offers them.
  const { title, artist, artwork } = nowPlaying;
  React.useEffect(() => {
    if (!speaking || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return undefined;
    }
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({
      title,
      artist,
      ...(artwork ? { artwork: [{ src: artwork }] } : {}),
    });
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => play()],
      ['pause', () => pause()],
      ['seekbackward', () => skip(-10)],
      ['seekforward', () => skip(10)],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Not every browser knows every action.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // As above.
        }
      }
    };
  }, [speaking, title, artist, artwork, play, pause, skip]);

  return { speaking, paused, elapsed, failed, wanted: wantRef, play, pause, stop, seekTo, skip, retry };
}

/**
 * The story's reader: its recording where it has one, and the device's own
 * voice otherwise — including when the recording cannot be reached, such as
 * offline, so a story can always be heard.
 */
/**
 * `loop`: when the story ends, read it again from the beginning.
 * `onEnded`: called when the story has been heard to its end.
 */
export function useStoryPlayer(story: Story, loop = false, onEnded?: () => void): StoryPlayer {
  const segments = React.useMemo(() => segmentStory(story), [story]);
  const narration = useNarration(segments, loop, onEnded);
  const recording = useRecording(story.narration, {
    title: story.title,
    artist: `Read by ${story.voice}`,
    artwork: (story.cover ?? story.image).src,
  }, loop, onEnded);

  // The recording failed: the device voice takes over at the same place in the
  // story, and carries on reading if the recording was meant to be playing.
  const handOver = React.useRef({ recording, narration, segments, starts: story.narration?.paragraphStarts ?? [] });
  handOver.current = { recording, narration, segments, starts: story.narration?.paragraphStarts ?? [] };
  React.useEffect(() => {
    if (!recording.failed) return;
    const { recording: rec, narration: voice, segments: parts, starts } = handOver.current;
    // From the start of the paragraph the recording had reached.
    let paragraph = -1;
    starts.forEach((start, index) => {
      if (rec.elapsed >= start) paragraph = index;
    });
    const at = Math.max(0, parts.findIndex((segment) => segment.paragraph === paragraph));
    const wasPlaying = rec.speaking || rec.wanted.current;
    // Stopped outright, so its lock-screen controls let go too.
    rec.stop();
    if (wasPlaying) voice.play(at);
    else voice.seekTo(at);
  }, [recording.failed]);

  // Back online after a failure, between readings: the recording gets another go.
  React.useEffect(() => {
    if (!recording.failed) return undefined;
    const onOnline = () => {
      if (!handOver.current.narration.speaking) handOver.current.recording.retry();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [recording.failed]);

  if (story.narration && !recording.failed) {
    const { paragraphStarts, duration } = story.narration;
    const elapsed = recording.elapsed;
    let activeParagraph = -1;
    paragraphStarts.forEach((start, index) => {
      if (elapsed >= start) activeParagraph = index;
    });
    return {
      supported: true,
      speaking: recording.speaking,
      paused: recording.paused,
      elapsed,
      total: duration,
      exact: true,
      activeParagraph,
      seek: { value: Math.round(elapsed), max: Math.floor(duration), label: 'seconds' },
      seekTo: recording.seekTo,
      play: recording.play,
      pause: recording.pause,
      resume: recording.play,
      stop: recording.stop,
      skip: recording.skip,
      fellBack: false,
    };
  }

  const total = estimatedSeconds(story, narration.rate);
  const current = segments[narration.index];
  const progress = current ? Math.min(1, current.offset / totalLength(segments)) : 0;
  return {
    supported: narration.supported,
    speaking: narration.speaking,
    paused: narration.paused,
    elapsed: Math.round(progress * total),
    total,
    exact: false,
    activeParagraph: current?.paragraph ?? -1,
    seek: { value: narration.index, max: Math.max(0, segments.length - 1), label: 'sentence' },
    seekTo: narration.seekTo,
    play: () => narration.play(),
    pause: narration.pause,
    resume: narration.resume,
    stop: narration.stop,
    skip: (seconds) =>
      narration.seekTo(segmentAfterSeconds(segments, narration.index, seconds, narration.rate)),
    fellBack: Boolean(story.narration),
  };
}
