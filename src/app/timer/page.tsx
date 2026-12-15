'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Pause, Play, Square, X } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { BeforeMood, useSitMood } from '@/components/mood/session-mood';
import { EndSessionPrompt } from '@/components/session/end-session-prompt';
import { useBackGuard } from '@/hooks/use-back-guard';
import { SessionComplete } from '@/components/session/session-complete';
import { GradientButton } from '@/components/shared/gradient-button';
import { EdgeCurves, WaveLines } from '@/components/shared/decor';
import { OptionRow } from '@/components/timer/option-row';
import { TimerRing } from '@/components/timer/timer-ring';
import { suggestNext } from '@/data/meditations';
import {
  DEFAULT_TIMER_MINUTES,
  INTERVAL_OPTIONS,
  TIMER_PRESETS,
  TIMER_SOUNDSCAPES,
  UNGUIDED_ID,
  WARMUP_OPTIONS,
} from '@/data/timer';
import { useCountdown } from '@/hooks/use-countdown';
import { useSessionRecorder } from '@/hooks/use-session-recorder';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { soundscapes, type SoundscapeId } from '@/lib/audio/soundscapes';
import { formatClock } from '@/lib/format';
import { useBackgroundHold } from '@/hooks/use-background-hold';
import { useLockScreen } from '@/hooks/use-lock-screen';
import { useQuietStudioMix } from '@/hooks/use-quiet-studio-mix';
import { useAudio, useOnAudioInterrupted } from '@/providers/audio-provider';

type Phase = 'setup' | 'warmup' | 'running' | 'done';

const soundOptions = TIMER_SOUNDSCAPES.map((id) => ({
  value: id,
  label: id ? soundscapes[id].name : 'Silence',
}));

const presetOptions = TIMER_PRESETS.map((minutes) => ({
  value: minutes,
  label: `${minutes}`,
}));

export default function TimerPage() {
  const router = useRouter();
  const { bell, play, stop, prime } = useAudio();

  const [phase, setPhase] = React.useState<Phase>('setup');
  const [minutes, setMinutes] = React.useState<number>(DEFAULT_TIMER_MINUTES);
  const [intervalMinutes, setIntervalMinutes] = React.useState<number>(0);
  const [warmupSeconds, setWarmupSeconds] = React.useState<number>(0);
  const [scape, setScape] = React.useState<SoundscapeId | null>(null);

  const recorder = useSessionRecorder(UNGUIDED_ID);
  const lastBellRef = React.useRef(0);

  const phaseRef = React.useRef<Phase>(phase);
  phaseRef.current = phase;

  const totalSeconds = minutes * 60;

  const handleComplete = React.useCallback(() => {
    if (phaseRef.current === 'warmup') {
      setPhase('running');
      return;
    }
    if (phaseRef.current !== 'running') return;

    recorder.elapsedRef.current = totalSeconds;
    recorder.markFinished();
    recorder.commit(true);
    bell(392);
    stop(4);
    setPhase('done');
  }, [recorder, totalSeconds, bell, stop]);

  const countdown = useCountdown({ seconds: totalSeconds, onComplete: handleComplete });
  const { reset, start } = countdown;

  // Each phase re-arms the clock with its own length.
  React.useEffect(() => {
    if (phase === 'warmup') {
      reset(warmupSeconds);
      start();
    } else if (phase === 'running') {
      lastBellRef.current = 0;
      recorder.restart();
      reset(totalSeconds);
      start();
      bell(523.25);
    }
    // Re-arming is driven by the phase alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Keep the recorder in step, and strike the interval bells.
  const elapsed = phase === 'running' ? totalSeconds - countdown.remaining : 0;
  if (phase === 'running') recorder.elapsedRef.current = elapsed;

  React.useEffect(() => {
    if (phase !== 'running' || intervalMinutes <= 0) return;
    const index = Math.floor(elapsed / (intervalMinutes * 60));
    if (index > lastBellRef.current && countdown.remaining > 2) {
      lastBellRef.current = index;
      bell(659.25);
    }
  }, [elapsed, phase, intervalMinutes, countdown.remaining, bell]);

  // The screen stays lit while a sit is under way.
  useWakeLock(phase === 'warmup' || phase === 'running');
  useBackgroundHold(countdown.running);
  // "Silence" means silence: a Sound Studio mix stops when the sit starts.
  useQuietStudioMix(phase === 'warmup' || countdown.running);

  // Sound cut off by a call or the like: hold the sit rather than run on in silence.
  useOnAudioInterrupted(() => {
    if (countdown.running) countdown.pause();
  });

  // Inside the tap, so the bed comes back if it was cut off while paused.
  const resumeSit = () => {
    void prime();
    if (scape) void play(scape);
    countdown.resume();
  };

  // The lock-screen player card while the sit (or its settling-in) is under way.
  const warming = phase === 'warmup';
  useLockScreen(
    warming || phase === 'running'
      ? {
          title: warming ? 'Settling in' : 'Meditation timer',
          subtitle: scape ? `${soundscapes[scape].name} · Timed sit` : 'Silent timed sit',
          duration: warming ? warmupSeconds : totalSeconds,
          position: warming ? warmupSeconds - countdown.remaining : elapsed,
          playing: countdown.running,
          canSeek: false,
        }
      : null,
    { onPlay: resumeSit, onPause: () => countdown.pause() },
  );

  // A sit's own sound never outlives the screen, however it is left. A
  // soundscape the reader had on before opening the timer is left alone.
  const startedSoundRef = React.useRef(false);
  React.useEffect(
    () => () => {
      if (startedSoundRef.current) stop(1);
    },
    [stop],
  );

  const sitMood = useSitMood();
  const begin = async () => {
    // Sitting again straight from the end screen is a new sitting, with its own moods.
    if (phaseRef.current === 'done') sitMood.renew();
    // Audio has to be unlocked by the gesture that starts the sit.
    await prime();
    // "Silence" means silence: no soundscape left playing from elsewhere.
    startedSoundRef.current = true;
    if (scape) void play(scape);
    else stop(0.8);
    setPhase(warmupSeconds > 0 ? 'warmup' : 'running');
  };

  const endEarly = () => {
    setConfirmingEnd(false);
    recorder.commit(false);
    stop(1.5);
    countdown.reset(totalSeconds);
    setPhase('setup');
  };

  // A paused sit is quiet: the sound stops with the clock and comes back with it.
  const sitting = phase === 'warmup' || phase === 'running';
  React.useEffect(() => {
    if (!sitting || !scape) return;
    if (countdown.running) void play(scape);
    else stop(0.8);
    // Follows the clock alone; play and stop are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown.running, sitting]);

  // Ending is asked, not done: the corner button sits where Back usually is.
  const [confirmingEnd, setConfirmingEnd] = React.useState(false);

  // Back during a sit asks first, as the corner button does; Back again keeps going.
  // A timed sit has no place to resume from, so leaving by accident would lose it.
  useBackGuard(phase === 'warmup' || phase === 'running', () => (confirmingEnd ? keepGoing() : askToEnd()));
  const wasRunningRef = React.useRef(false);
  const askToEnd = () => {
    wasRunningRef.current = countdown.running;
    countdown.pause();
    setConfirmingEnd(true);
  };
  const keepGoing = () => {
    setConfirmingEnd(false);
    if (wasRunningRef.current) resumeSit();
  };

  const isSitting = phase === 'warmup' || phase === 'running';

  return (
    <div className="relative flex min-h-full flex-col">
      <WaveLines className="left-0 top-0 h-[260px] w-full" />
      <EdgeCurves className="-right-4 top-[34%] h-[320px] w-[110px]" />

      {isSitting ? (
        <header className="relative flex items-center px-4 pt-[calc(var(--header-gap)-10px)]">
          <button
            type="button"
            onClick={askToEnd}
            aria-label="End sit"
            className="tap-target flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-overlay/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </header>
      ) : (
        <ScreenHeader
          eyebrow="Sit without guidance"
          title="Unguided timer"
        />
      )}

      {isSitting ? (
        <div className="relative flex flex-1 flex-col items-center justify-center px-7 py-6">
          <TimerRing
            progress={phase === 'warmup' ? 0 : countdown.progress}
            className="h-[min(66vw,34vh,260px)] w-[min(66vw,34vh,260px)]"
          >
            <p className="text-[clamp(1.875rem,10vw,2.5rem)] font-light leading-none tabular-nums tracking-[-0.02em] text-ink">
              {formatClock(Math.ceil(countdown.remaining))}
            </p>
            <p className="mt-2 text-label leading-none text-ink-muted">
              {phase === 'warmup' ? 'Settling' : `of ${minutes} min`}
            </p>
          </TimerRing>

          <div className="mt-[clamp(24px,5vh,44px)] flex items-center gap-4">
            <button
              type="button"
              onClick={() => (countdown.running ? countdown.pause() : resumeSit())}
              aria-label={countdown.running ? 'Pause sit' : 'Resume sit'}
              className="flex h-16 w-16 items-center justify-center play-button rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              {countdown.running ? (
                <Pause className="h-6 w-6 fill-current" />
              ) : (
                <Play className="h-6 w-6 translate-x-[2px] fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={askToEnd}
              aria-label="End sit"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-overlay/15 text-ink-muted transition-colors hover:border-overlay/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <Square className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>

          {intervalMinutes > 0 ? (
            <p className="mt-5 text-label leading-none text-ink-faint">
              Bell every {intervalMinutes} min
            </p>
          ) : null}
        </div>
      ) : phase === 'done' ? (
        <div className="relative flex-1 px-5 pb-[clamp(18px,3.8vh,32px)] pt-6">
          <SessionComplete
            seconds={minutes * 60}
            againLabel="Sit again"
            // Through `begin`, so the chosen ambience starts again with the sit.
            onAgain={() => void begin()}
            nextUp={suggestNext(undefined, 'breathing')}
            mood={{ pairId: sitMood.pairId, meditationId: UNGUIDED_ID }}
          />
        </div>
      ) : (
        <div className="relative flex-1 px-5 pb-[clamp(18px,3.8vh,32px)] pt-6">
          <div className="text-center">
            <p className="text-[clamp(3.5rem,18vw,4.5rem)] font-light leading-none tabular-nums tracking-[-0.03em] text-ink">
              {minutes}
            </p>
            <p className="mt-1.5 text-caption leading-none text-ink-muted">minutes</p>
          </div>

          <OptionRow
            label="Length"
            options={presetOptions}
            value={minutes}
            onChange={setMinutes}
            scroll
            className="mt-6"
          />

          <OptionRow
            label="Interval bells"
            options={INTERVAL_OPTIONS}
            value={intervalMinutes}
            onChange={setIntervalMinutes}
            className="mt-5"
          />

          <OptionRow
            label="Settle first"
            options={WARMUP_OPTIONS}
            value={warmupSeconds}
            onChange={setWarmupSeconds}
            className="mt-5"
          />

          <OptionRow
            label="Ambience"
            options={soundOptions}
            value={scape}
            onChange={setScape}
            scroll
            className="mt-5"
          />

          <BeforeMood pairId={sitMood.pairId} meditationId={UNGUIDED_ID} className="mt-6" />

          <GradientButton onClick={begin} className="mt-6 h-[clamp(52px,7.2vh,58px)] w-full">
            Begin
          </GradientButton>

          <button
            type="button"
            onClick={() => router.push('/activities')}
            className="mt-3 w-full rounded-full py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            See your progress
          </button>
        </div>
      )}

      <EndSessionPrompt
        open={confirmingEnd}
        secondsSoFar={elapsed}
        onKeepGoing={keepGoing}
        onEnd={endEarly}
      />
    </div>
  );
}
