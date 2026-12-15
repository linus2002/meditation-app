'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AudioLines, Eye, EyeOff, Moon, Pause, Play, SlidersHorizontal, Square, Volume1, Volume2, VolumeX } from 'lucide-react';

import Image from 'next/image';

import { ScreenHeader } from '@/components/layout/screen-header';
import { BreathingOrb } from '@/components/player/breathing-orb';
import { EndSessionPrompt } from '@/components/session/end-session-prompt';
import { SessionComplete } from '@/components/session/session-complete';
import { EdgeCurves, WaveLines } from '@/components/shared/decor';
import { GradientButton } from '@/components/shared/gradient-button';
import { SoundIcon } from '@/components/sound-studio/sound-art';
import { TimerRing } from '@/components/timer/timer-ring';
import { Slider } from '@/components/ui/slider';
import { photos, type PhotoKey } from '@/data/images';
import { getStudioSound } from '@/data/sound-library';
import { useBreath } from '@/hooks/use-breath';
import { formatClock, formatSpokenTime } from '@/lib/format';
import { durationLabel, layerName, layersSummary } from '@/lib/sound-studio';
import { breathingAt } from '@/lib/sound-studio-extras';
import { musicPlan } from '@/lib/music-composer';
import type { HandInstrument } from '@/lib/audio/engine';
import { cn } from '@/lib/utils';
import { useSoundStudio } from '@/providers/sound-studio-provider';

const iconButton =
  'flex h-12 w-12 items-center justify-center rounded-full border border-overlay/15 text-ink-muted transition-colors hover:border-overlay/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

/**
 * The session screen: the countdown (or, with no timer, the time so far),
 * pause, resume and end, and the levels within reach. Leaving it leaves the
 * session running; the mini player and the lock screen bring it back.
 */
export function SessionView() {
  const router = useRouter();
  const studio = useSoundStudio();
  const { status, draft, session, result } = studio;
  const [confirmingEnd, setConfirmingEnd] = React.useState(false);

  // A finished session's summary belongs to this screen; it is gone once you leave.
  const { dismissResult } = studio;
  React.useEffect(() => () => dismissResult(), [dismissResult]);

  const name = draft.name.trim() || 'Untitled soundscape';
  // Called before any early return: hooks run in the same order every render.
  const breathing = breathingAt(draft.extras.breathing, studio.elapsed, session?.totalSeconds ?? null);
  const phases = breathing.phases;
  const breath = useBreath(phases, breathing.offset);
  const [eyesClosed, setEyesClosed] = React.useState(false);

  if (status === 'finished' && result) {
    return (
      <Frame title={result.name} eyebrow="Sound Studio">
        {result.mode === 'sleep' ? (
          <div className="flex flex-col items-center px-7 pt-10 text-center animate-rise-in">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-action-pill">
              <Moon className="h-6 w-6 text-white" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <p className="mt-5 text-[1.25rem] font-medium text-ink">Sleep timer finished</p>
            <p className="mt-2 max-w-[280px] text-caption leading-relaxed text-ink-muted">
              {result.name} faded out after {formatSpokenTime(result.seconds)}. Sleep listening isn’t counted as meditation
              time.
            </p>
            <SavedRecording className="mt-6 w-full max-w-[340px] text-left" />
            <GradientButton onClick={() => router.replace('/sound-studio')} className="mt-8 h-12 w-full max-w-[320px]">
              Back to Sound Studio
            </GradientButton>
          </div>
        ) : (
          <div className="px-5 pt-6">
            <SavedRecording className="mb-6" />
            <SessionComplete
              seconds={result.seconds}
              againLabel="Play again"
              onAgain={() => void studio.startSession()}
              mood={{ pairId: result.moodPairId, meditationId: result.recordId }}
            />
            <Link
              href="/sound-studio"
              replace
              className="mt-2 block w-full rounded-full py-2 text-center text-caption font-medium text-ink-muted transition-colors hover:text-ink"
            >
              Back to Sound Studio
            </Link>
          </div>
        )}
      </Frame>
    );
  }

  // The timer ran out with auto-stop off: counted, and still playing.
  if (status === 'previewing' && result?.stillPlaying) {
    return (
      <Frame title={name} eyebrow="Session complete">
        <div className="px-5 pt-6">
          <div className="flex items-center gap-3 rounded-2xl bg-surface p-4">
            <AudioLines className="h-5 w-5 shrink-0 text-accent-text" strokeWidth={1.8} aria-hidden="true" />
            <p className="min-w-0 flex-1 text-caption leading-relaxed text-ink-soft">
              Your {Math.round(result.seconds / 60)} minutes are saved. The sound plays on until you stop it.
            </p>
            <button
              type="button"
              onClick={() => void studio.togglePreview()}
              className="solid-button h-10 shrink-0 rounded-full px-4 text-caption font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              Stop
            </button>
          </div>
          <SavedRecording className="mt-4" />
          <SessionComplete
            seconds={result.seconds}
            againLabel="Start another session"
            onAgain={() => void studio.startSession()}
            mood={{ pairId: result.moodPairId, meditationId: result.recordId }}
            className="mt-6"
          />
        </div>
      </Frame>
    );
  }

  if (status === 'idle' || status === 'finished' || (status === 'previewing' && !session)) {
    return (
      <Frame title="Sound Studio" eyebrow={status === 'previewing' ? 'Previewing' : 'Nothing playing'}>
        <div className="flex flex-col items-center px-7 pt-12 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-overlay/[0.06]">
            <AudioLines className="h-6 w-6 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <p className="mt-4 text-[0.9375rem] font-medium text-ink">
            {status === 'previewing' ? `Previewing ${name}` : 'No session under way'}
          </p>
          <p className="mt-1.5 max-w-[270px] text-caption leading-relaxed text-ink-muted">
            {status === 'previewing'
              ? 'Start a session to time it and count it toward your practice.'
              : 'Pick a soundscape, or make one, and start a session from the mixer.'}
          </p>
          <GradientButton
            onClick={() =>
              status === 'previewing' && draft.layers.length > 0
                ? void studio.startSession()
                : router.replace('/sound-studio')
            }
            className="mt-7 h-12 w-full max-w-[320px]"
          >
            {status === 'previewing' ? 'Start session' : 'Go to Sound Studio'}
          </GradientButton>
        </div>
      </Frame>
    );
  }

  // Running or paused.
  const running = status === 'running';
  const total = session?.totalSeconds ?? null;
  const mode = session?.mode ?? 'timed';
  const progress = total ? Math.min(1, studio.elapsed / total) : 1;
  const fadeOut = session?.fadeOutSeconds ?? 0;
  const fading = running && studio.remaining !== null && fadeOut > 0 && studio.remaining <= fadeOut;

  const caption =
    mode === 'continuous'
      ? 'Continuous'
      : total
        ? `${mode === 'sleep' ? 'Sleep timer · ' : 'of '}${durationLabel({ mode: 'timed', durationMinutes: Math.round(total / 60) })}`
        : '';

  const askToEnd = () => {
    // A sleep timer isn't counted, so there is nothing to confirm losing.
    if (mode === 'sleep') {
      studio.endSession();
      return;
    }
    setConfirmingEnd(true);
  };

  const clock = studio.remaining !== null ? studio.remaining : studio.elapsed;
  const timeLabel = `${formatSpokenTime(Math.ceil(clock))} ${studio.remaining !== null ? 'left' : 'so far'}`;
  const state = status === 'paused' ? 'Paused' : fading ? 'Fading out' : studio.stageName || caption;

  return (
    <Frame title={name} eyebrow={layersSummary(draft.layers)} scene={draft.extras.scene}>
      <div className="flex flex-col items-center px-7 pt-6">
        {phases.length > 0 ? (
          <>
            <BreathingOrb
              breath={breath}
              isPlaying={running}
              className="h-[min(62vw,32vh,248px)] w-[min(62vw,32vh,248px)]"
            />
            <p className="mt-4 text-[1.5rem] font-light leading-none tabular-nums text-ink">
              <span aria-hidden="true">{formatClock(Math.ceil(clock))}</span>
              <span className="sr-only">{timeLabel}</span>
            </p>
            <p className="mt-1.5 text-label leading-none text-ink-muted">{state}</p>
          </>
        ) : (
          <TimerRing progress={progress} className="h-[min(62vw,32vh,248px)] w-[min(62vw,32vh,248px)]">
            <p className="text-[clamp(1.875rem,10vw,2.5rem)] font-light leading-none tabular-nums tracking-[-0.02em] text-ink">
              <span aria-hidden="true">{formatClock(Math.ceil(clock))}</span>
              <span className="sr-only">{timeLabel}</span>
            </p>
            <p className="mt-2 text-label leading-none text-ink-muted">{state}</p>
          </TimerRing>
        )}

        {studio.caption ? (
          <p aria-live="polite" className="mt-4 max-w-[320px] text-center text-caption italic leading-relaxed text-ink-soft animate-fade-in">
            {studio.caption}
          </p>
        ) : null}

        <div className="mt-[clamp(20px,4vh,36px)] flex items-center gap-4">
          <button
            type="button"
            onClick={studio.toggleMuted}
            aria-pressed={studio.muted}
            aria-label="Mute"
            className={cn(iconButton, studio.muted && 'bg-overlay/[0.1] text-ink')}
          >
            {studio.muted ? <VolumeX className="h-4 w-4" strokeWidth={1.8} /> : <Volume2 className="h-4 w-4" strokeWidth={1.8} />}
          </button>
          <button
            type="button"
            onClick={() => (running ? studio.pause() : void studio.resume())}
            aria-label={running ? 'Pause session' : 'Resume session'}
            className="play-button flex h-16 w-16 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {running ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 translate-x-[2px] fill-current" />}
          </button>
          <button type="button" onClick={askToEnd} aria-label="End session" className={iconButton}>
            <Square className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {studio.mala.enabled ? (
            <button
              type="button"
              onClick={studio.tapMala}
              aria-label={`Mala: ${studio.mala.count} of ${studio.mala.beads}. Tap to count one.`}
              className="flex min-h-10 items-center gap-2 rounded-full bg-overlay/[0.08] px-4 text-caption font-medium text-ink-soft transition-colors hover:bg-overlay/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <MalaRing count={studio.mala.count} beads={studio.mala.beads} />
              {studio.mala.count} / {studio.mala.beads}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setEyesClosed(true)}
            className="flex min-h-10 items-center gap-2 rounded-full bg-overlay/[0.08] px-4 text-caption font-medium text-ink-soft transition-colors hover:bg-overlay/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            Eyes closed
          </button>
        </div>

        {studio.recording.supported ? (
          <button
            type="button"
            onClick={() => (studio.recording.active ? studio.stopRecording() : studio.startRecording())}
            aria-pressed={studio.recording.active}
            aria-label="Record this session"
            className={cn(
              'mt-5 flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
              studio.recording.active ? 'bg-destructive text-white' : 'bg-overlay/[0.08] text-ink-soft hover:bg-overlay/[0.12]',
            )}
          >
            <span
              aria-hidden="true"
              className={cn('h-2.5 w-2.5 rounded-full', studio.recording.active ? 'animate-pulse bg-white' : 'bg-destructive')}
            />
            {studio.recording.active ? 'Recording · tap to stop' : 'Record this session'}
          </button>
        ) : null}

        {studio.error ? (
          <p role="alert" className="mt-4 text-center text-caption leading-relaxed text-destructive">
            {studio.error}
          </p>
        ) : null}
      </div>

      <PlayAlong className="mx-5 mt-8" />

      <section aria-label="Levels" className="mx-5 mt-4 rounded-card bg-surface p-4">
        <div className={cn('flex items-center gap-2.5', studio.muted && 'opacity-50')}>
          <Volume1 className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} aria-hidden="true" />
          <Slider
            value={[Math.round(draft.master * 100)]}
            min={0}
            max={100}
            step={1}
            onValueChange={([value]) => studio.setMaster(value / 100)}
            aria-label="Master volume"
            aria-valuetext={`${Math.round(draft.master * 100)}%`}
          />
          <span className="w-10 shrink-0 text-right text-caption tabular-nums text-ink-muted">
            {Math.round(draft.master * 100)}%
          </span>
        </div>
        <ul className="mt-2 space-y-1 border-t border-overlay/10 pt-2">
          {draft.layers.map((layer) => {
            const sound = getStudioSound(layer.soundId);
            if (!sound) return null;
            return (
              <li key={layer.soundId} className={cn('flex items-center gap-3', layer.muted && 'opacity-50')}>
                <SoundIcon soundId={sound.id} className="h-8 w-8 rounded-lg [&_svg]:h-4 [&_svg]:w-4" />
                <span className="w-24 shrink-0 truncate text-caption text-ink-soft">{layerName(layer)}</span>
                <Slider
                  value={[Math.round(layer.volume * 100)]}
                  min={0}
                  max={100}
                  step={1}
                  onValueChange={([value]) => studio.setLayerVolume(sound.id, value / 100)}
                  aria-label={`${layerName(layer)} volume`}
                  aria-valuetext={`${Math.round(layer.volume * 100)}%`}
                />
              </li>
            );
          })}
        </ul>
        <Link
          href="/soundscape-mixer"
          className="mt-2 flex items-center justify-center gap-1.5 rounded-full py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
          Open the full mixer
        </Link>
      </section>

      <p className="mx-7 mt-5 text-center text-label leading-relaxed text-ink-faint">
        You can leave this screen: the session keeps playing, and the bar at the bottom brings you back.
      </p>

      {eyesClosed ? (
        <EyesClosed
          running={running}
          state={state}
          onToggle={() => (running ? studio.pause() : void studio.resume())}
          onEnd={() => {
            setEyesClosed(false);
            askToEnd();
          }}
          onOpen={() => setEyesClosed(false)}
        />
      ) : null}

      <EndSessionPrompt
        open={confirmingEnd}
        secondsSoFar={studio.elapsed}
        onKeepGoing={() => setConfirmingEnd(false)}
        onEnd={() => {
          setConfirmingEnd(false);
          studio.endSession();
        }}
      />
    </Frame>
  );
}

function Frame({
  title,
  eyebrow,
  scene = null,
  children,
}: {
  title: string;
  eyebrow: string;
  scene?: PhotoKey | null;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-full flex-col pb-6">
      {scene ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] overflow-hidden">
          <Image src={photos[scene]} alt="" fill sizes="430px" placeholder="blur" className="object-cover opacity-60" />
          <span className="absolute inset-0 bg-[linear-gradient(180deg,rgb(var(--canvas)/0.35)_0%,rgb(var(--canvas)/0.6)_55%,rgb(var(--canvas))_100%)]" />
        </div>
      ) : (
        <>
          <WaveLines className="left-0 top-0 h-[260px] w-full" />
          <EdgeCurves className="-right-4 top-[34%] h-[320px] w-[110px]" />
        </>
      )}
      <ScreenHeader eyebrow={eyebrow} title={title} fallbackHref="/sound-studio" className="relative" />
      <div className="relative flex-1">{children}</div>
    </div>
  );
}

/** A recording of the session just finished: listen, keep it, or let it go. */
function SavedRecording({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const recording = studio.recording.result;
  const [saved, setSaved] = React.useState<'idle' | 'saving' | 'done' | 'failed'>('idle');
  if (!recording) return null;
  const extension = recording.mimeType.includes('mp4') ? 'm4a' : recording.mimeType.includes('ogg') ? 'ogg' : 'webm';
  const fileName = `${recording.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'soundscape'}.${extension}`;
  const file = typeof File !== 'undefined' ? new File([recording.blob], fileName, { type: recording.mimeType }) : null;
  const canShareFile =
    file !== null && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const native = Boolean(
    typeof window !== 'undefined' &&
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );

  /** In the phone app: writes the recording to Documents/Serenity with the Filesystem plugin. */
  const saveToPhone = async () => {
    setSaved('saving');
    try {
      const { Directory, Filesystem } = await import('@capacitor/filesystem');
      const data = await blobToBase64(recording.blob);
      await Filesystem.writeFile({ path: `Serenity/${fileName}`, data, directory: Directory.Documents, recursive: true });
      setSaved('done');
    } catch {
      setSaved('failed');
    }
  };

  return (
    <div className={cn('rounded-2xl bg-surface p-4', className)}>
      <p className="text-body-sm font-medium text-ink">Your recording</p>
      <p className="mt-0.5 text-label text-ink-muted">{formatSpokenTime(recording.seconds)} of {recording.name}</p>
      <audio src={recording.url} controls className="mt-3 w-full" />
      <div className="mt-3 flex flex-wrap gap-2">
        {canShareFile ? (
          <button
            type="button"
            onClick={() => void navigator.share({ files: [file!], title: recording.name }).catch(() => undefined)}
            className="rounded-full bg-aurora-blue-strong px-4 py-2 text-caption font-medium text-white"
          >
            Save or share
          </button>
        ) : null}
        {native ? (
          <button
            type="button"
            onClick={() => void saveToPhone()}
            disabled={saved === 'saving' || saved === 'done'}
            className="rounded-full bg-overlay/[0.08] px-4 py-2 text-caption font-medium text-ink hover:bg-overlay/[0.12] disabled:opacity-60"
          >
            {saved === 'done' ? 'Saved' : saved === 'saving' ? 'Saving…' : 'Save to phone'}
          </button>
        ) : null}
        {!native ? (
          <a
            href={recording.url}
            download={fileName}
            className="rounded-full bg-overlay/[0.08] px-4 py-2 text-caption font-medium text-ink hover:bg-overlay/[0.12]"
          >
            Download
          </a>
        ) : null}
        <button
          type="button"
          onClick={studio.clearRecording}
          className="rounded-full px-4 py-2 text-caption font-medium text-ink-muted hover:text-ink"
        >
          Discard
        </button>
      </div>
      {saved === 'done' ? (
        <p role="status" className="mt-2 text-label leading-snug text-ink-faint">
          Saved in Documents, in a folder called Serenity.
        </p>
      ) : saved === 'failed' ? (
        <p role="alert" className="mt-2 text-label leading-snug text-destructive">
          It couldn’t be saved. Check the phone has space and that Serenity may save files, then try again.
        </p>
      ) : null}
    </div>
  );
}

/** A small ring of beads, filling as the mala is counted. */
function MalaRing({ count, beads }: { count: number; beads: number }) {
  const angle = (count / beads) * 360;
  return (
    <span
      aria-hidden="true"
      className="block h-4 w-4 rounded-full"
      style={{ background: `conic-gradient(#61A644 ${angle}deg, rgb(var(--overlay) / 0.2) ${angle}deg)` }}
    />
  );
}

const PADS: { instrument: HandInstrument; label: string; octave: number }[] = [
  { instrument: 'bowl', label: 'Bowl', octave: 1 },
  { instrument: 'bells', label: 'Bell', octave: 2 },
  { instrument: 'handpan', label: 'Handpan', octave: 2 },
  { instrument: 'kalimba', label: 'Kalimba', octave: 4 },
  { instrument: 'chimes', label: 'Chimes', octave: 8 },
];

/**
 * Pads to strike by hand during a session. With composed music they play its
 * notes, so whatever is struck fits; otherwise a calm C pentatonic.
 */
function PlayAlong({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const music = studio.draft.layers.find((layer) => layer.music)?.music;
  const notes = React.useMemo(() => {
    if (music) {
      const plan = musicPlan(music);
      return { root: plan.chords[0].bass, scale: plan.scale };
    }
    return { root: 130.81, scale: [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33] };
  }, [music]);
  const strike = (pad: (typeof PADS)[number]) => {
    const frequency =
      pad.instrument === 'bowl'
        ? notes.root * pad.octave
        : notes.scale[Math.floor(Math.random() * notes.scale.length)] * (pad.octave / 2);
    studio.playAlong(pad.instrument, frequency);
  };
  return (
    <section aria-label="Play along" className={className}>
      <p className="text-label leading-none text-ink-muted">Play along</p>
      <div className="mt-2.5 grid grid-cols-5 gap-2">
        {PADS.map((pad) => (
          <button
            key={pad.instrument}
            type="button"
            onClick={() => strike(pad)}
            className="flex h-14 items-center justify-center rounded-2xl bg-overlay/[0.07] text-label font-medium text-ink-soft transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {pad.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * For practising with eyes closed: a nearly black screen that is all one
 * button. Tap anywhere to pause or resume, swipe down to end.
 */
function EyesClosed({
  running,
  state,
  onToggle,
  onEnd,
  onOpen,
}: {
  running: boolean;
  state: string;
  onToggle: () => void;
  onEnd: () => void;
  onOpen: () => void;
}) {
  const startRef = React.useRef<{ y: number; at: number } | null>(null);
  // Escape — and Android's Back, which the app turns into Escape for an open
  // dialog — opens the eyes again, as the button does. The session plays on.
  const openRef = React.useRef(onOpen);
  openRef.current = onOpen;
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') openRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Eyes-closed mode"
      className="fixed inset-0 z-50 flex select-none flex-col items-center justify-center bg-black"
      onPointerDown={(event) => {
        startRef.current = { y: event.clientY, at: Date.now() };
      }}
      onPointerUp={(event) => {
        const start = startRef.current;
        startRef.current = null;
        if (!start) return;
        if (event.clientY - start.y > 120) onEnd();
        else if (Math.abs(event.clientY - start.y) < 20) onToggle();
      }}
    >
      <p className="text-caption text-white/25">{running ? state || 'Playing' : 'Paused'}</p>
      <p className="mt-2 text-label text-white/15">Tap anywhere to {running ? 'pause' : 'resume'} · swipe down to end</p>
      <button
        type="button"
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        onClick={onOpen}
        className="tap-target absolute right-4 top-[calc(env(safe-area-inset-top,0px)+16px)] flex min-h-10 items-center gap-1.5 rounded-full px-3 text-label text-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        <Eye className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        Open eyes
      </button>
      <button type="button" onClick={onToggle} className="sr-only">
        {running ? 'Pause session' : 'Resume session'}
      </button>
    </div>
  );
}

/** A recording as base64, which is how the Filesystem plugin takes binary data. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
