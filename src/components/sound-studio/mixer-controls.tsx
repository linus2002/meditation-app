'use client';

import * as React from 'react';
import { Headphones, Pause, Play, Square, Volume1, Volume2, VolumeX, X } from 'lucide-react';

import { SoundIcon } from '@/components/sound-studio/sound-art';
import { OptionRow } from '@/components/timer/option-row';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { getSoundCategory, getStudioSound } from '@/data/sound-library';
import {
  DURATION_PRESETS,
  durationLabel,
  FADE_IN_OPTIONS,
  FADE_OUT_OPTIONS,
  MAX_LAYERS,
  MAX_MINUTES,
  MIN_MINUTES,
  parseMinutes,
  type PlaybackMode,
  type PlaybackSettings,
  isMusicLayer,
  layerDetail,
  layerName,
  type StudioLayer,
} from '@/lib/sound-studio';
import { cn } from '@/lib/utils';
import { useSoundStudio } from '@/providers/sound-studio-provider';

const iconButton =
  'tap-target flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** One sound in the mix: its level, mute, solo and remove. */
export function SoundMixerLayer({
  layer,
  extra,
  showPan = false,
}: {
  layer: StudioLayer;
  extra?: React.ReactNode;
  /** Show the left-right placement slider. */
  showPan?: boolean;
}) {
  const studio = useSoundStudio();
  const sound = getStudioSound(layer.soundId);
  if (!sound) return null;
  const name = layerName(layer);
  // Under the Music heading, the style alone says it ("Inner stillness").
  const title = isMusicLayer(layer) ? name.replace(/ music$/, '') : name;
  const detail = layerDetail(layer) ?? getSoundCategory(sound.category).name;
  const soloed = studio.solo === layer.soundId;
  // While a journey stage is being shaped, the slider sets that stage's level.
  const stage = studio.draft.extras.journey.stages.find((item) => item.id === studio.editingStage);
  const volume = stage?.levels[layer.soundId] ?? layer.volume;
  const pan = layer.pan ?? 0;
  const silencedBySolo = studio.solo !== null && !soloed;

  return (
    <li className="rounded-2xl bg-surface px-3 pb-1 pt-3 animate-fade-in">
      <div className="flex items-center gap-3">
        <SoundIcon soundId={sound.id} className={cn((layer.muted || silencedBySolo) && 'opacity-45')} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-sm font-medium leading-tight text-ink">{title}</span>
          <span className="mt-0.5 block text-label leading-tight text-ink-muted">
            {detail}
            {layer.muted ? ' · Muted' : soloed ? ' · Playing alone' : ''}
          </span>
        </span>
        <button
          type="button"
          onClick={() => studio.toggleSolo(sound.id)}
          aria-pressed={soloed}
          aria-label={soloed ? `Hear every sound again` : `Hear ${name} on its own`}
          title="Hear on its own"
          className={cn(iconButton, soloed ? 'bg-aurora-blue text-white' : 'text-ink-muted hover:bg-overlay/[0.06] hover:text-ink')}
        >
          <Headphones className="h-4 w-4" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={() => studio.toggleLayerMute(sound.id)}
          aria-pressed={layer.muted}
          aria-label={layer.muted ? `Unmute ${name}` : `Mute ${name}`}
          className={cn(iconButton, layer.muted ? 'bg-overlay/[0.1] text-ink' : 'text-ink-muted hover:bg-overlay/[0.06] hover:text-ink')}
        >
          {layer.muted ? <VolumeX className="h-4 w-4" strokeWidth={1.8} /> : <Volume2 className="h-4 w-4" strokeWidth={1.8} />}
        </button>
        <button
          type="button"
          onClick={() => studio.removeSound(sound.id)}
          aria-label={`Remove ${name}`}
          className={cn(iconButton, 'text-ink-muted hover:bg-overlay/[0.06] hover:text-ink')}
        >
          <X className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>
      <div className={cn('flex items-center gap-3 pl-1 transition-opacity', layer.muted && 'opacity-50')}>
        <Slider
          value={[Math.round(volume * 100)]}
          min={0}
          max={100}
          step={1}
          onValueChange={([value]) => studio.setLayerVolume(sound.id, value / 100)}
          aria-label={stage ? `${name} volume in ${stage.name}` : `${name} volume`}
          aria-valuetext={percent(volume)}
          className={cn(stage && '[&_.bg-action-pill]:bg-aurora-blue')}
        />
        <span className="w-10 shrink-0 text-right text-caption tabular-nums text-ink-muted">{percent(volume)}</span>
      </div>
      {showPan ? (
        <div className="flex items-center gap-2 pb-1 pl-1">
          <span aria-hidden="true" className="w-3 text-label text-ink-faint">
            L
          </span>
          <Slider
            value={[Math.round(pan * 100)]}
            min={-100}
            max={100}
            step={5}
            onValueChange={([value]) => studio.setLayerPan(sound.id, value / 100)}
            aria-label={`${name} position, left to right`}
            aria-valuetext={pan === 0 ? 'Centre' : `${Math.round(Math.abs(pan) * 100)}% ${pan < 0 ? 'left' : 'right'}`}
            className="h-8"
          />
          <span aria-hidden="true" className="w-3 text-label text-ink-faint">
            R
          </span>
        </div>
      ) : null}
      {extra}
    </li>
  );
}

/**
 * Play, stop, mute and the soundscape's own master. The master scales the
 * whole mix without touching any layer's level, so the balance is kept.
 */
export function MasterAudioControls({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { status, draft } = studio;
  const empty = draft.layers.length === 0;
  const inSession = status === 'running' || status === 'paused';
  const sounding = status === 'running' || status === 'previewing';

  const primary = () => {
    if (status === 'running') studio.pause();
    else if (status === 'paused') void studio.resume();
    else void studio.togglePreview();
  };
  const stop = () => {
    if (inSession) studio.endSession();
    else if (status === 'previewing') void studio.togglePreview();
  };

  const primaryLabel =
    status === 'running' ? 'Pause session' : status === 'paused' ? 'Resume session' : status === 'previewing' ? 'Stop preview' : 'Preview the mix';

  return (
    <section aria-label="Master controls" className={cn('rounded-card bg-surface p-4', className)}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={primary}
          disabled={empty && !inSession}
          aria-label={primaryLabel}
          className="play-button flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          {sounding ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 translate-x-[2px] fill-current" />}
        </button>
        <span className="min-w-0 flex-1">
          <span className="block text-body-sm font-medium leading-tight text-ink">
            {inSession ? (status === 'paused' ? 'Session paused' : 'In session') : status === 'previewing' ? 'Previewing' : 'Preview'}
          </span>
          <span className="mt-0.5 block text-label leading-tight text-ink-muted">
            {draft.layers.length} of {MAX_LAYERS} sounds
            {status === 'previewing' ? ' · changes play as you make them' : ''}
          </span>
        </span>
        <button
          type="button"
          onClick={stop}
          disabled={!inSession && status !== 'previewing'}
          aria-label={inSession ? 'End session' : 'Stop'}
          className={cn(iconButton, 'h-11 w-11 border border-overlay/15 text-ink-muted hover:border-overlay/35 hover:text-ink disabled:opacity-30')}
        >
          <Square className="h-4 w-4" strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={studio.toggleMuted}
          aria-pressed={studio.muted}
          aria-label={studio.muted ? 'Unmute the soundscape' : 'Mute the soundscape'}
          className={cn(
            iconButton,
            'h-11 w-11 border border-overlay/15',
            studio.muted ? 'bg-overlay/[0.1] text-ink' : 'text-ink-muted hover:border-overlay/35 hover:text-ink',
          )}
        >
          {studio.muted ? <VolumeX className="h-4 w-4" strokeWidth={1.8} /> : <Volume2 className="h-4 w-4" strokeWidth={1.8} />}
        </button>
      </div>

      <div className={cn('mt-3 flex items-center gap-2.5 transition-opacity', studio.muted && 'opacity-50')}>
        <Volume1 className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} aria-hidden="true" />
        <Slider
          value={[Math.round(draft.master * 100)]}
          min={0}
          max={100}
          step={1}
          onValueChange={([value]) => studio.setMaster(value / 100)}
          aria-label="Master volume"
          aria-valuetext={percent(draft.master)}
        />
        <span className="w-10 shrink-0 text-right text-caption tabular-nums text-ink-muted">{percent(draft.master)}</span>
      </div>
    </section>
  );
}

const MODE_OPTIONS: { value: PlaybackMode; label: string }[] = [
  { value: 'timed', label: 'Timer' },
  { value: 'continuous', label: 'Continuous' },
  { value: 'sleep', label: 'Sleep timer' },
];

const presetLabel = (minutes: number) => durationLabel({ mode: 'timed', durationMinutes: minutes }).replace(' min', 'm').replace(' hr', 'h');

/** How long it plays: a timer, until stopped, or a sleep timer, with presets or any length typed in. */
export function SessionDurationPicker({ className }: { className?: string }) {
  const { draft, setMode, setSettings } = useSoundStudio();
  const { settings } = draft;
  const isPreset = (DURATION_PRESETS as readonly number[]).includes(settings.durationMinutes);
  const [custom, setCustom] = React.useState(!isPreset);
  const [typed, setTyped] = React.useState(String(settings.durationMinutes));
  const [invalid, setInvalid] = React.useState(false);

  // Another soundscape loaded: show its length.
  React.useEffect(() => {
    setTyped(String(settings.durationMinutes));
    if (!(DURATION_PRESETS as readonly number[]).includes(settings.durationMinutes)) setCustom(true);
  }, [settings.durationMinutes]);

  const lengthOptions: { value: number | 'custom'; label: string }[] = [
    ...DURATION_PRESETS.map((minutes) => ({ value: minutes as number | 'custom', label: presetLabel(minutes) })),
    { value: 'custom', label: 'Custom' },
  ];

  const commitTyped = () => {
    const minutes = parseMinutes(typed);
    setInvalid(minutes === null);
    if (minutes !== null) {
      setTyped(String(minutes));
      setSettings({ durationMinutes: minutes });
    }
  };

  return (
    <div className={className}>
      <OptionRow label="How it plays" options={MODE_OPTIONS} value={settings.mode} onChange={setMode} />

      {settings.mode === 'continuous' ? (
        <p className="mt-3 text-caption leading-relaxed text-ink-muted">Plays until you stop it, with no timer.</p>
      ) : (
        <>
          <OptionRow
            label={settings.mode === 'sleep' ? 'Fall asleep within' : 'Length'}
            options={lengthOptions}
            value={custom ? 'custom' : settings.durationMinutes}
            onChange={(value) => {
              if (value === 'custom') {
                setCustom(true);
                return;
              }
              setCustom(false);
              setSettings({ durationMinutes: value });
            }}
            scroll
            className="mt-5"
          />
          {custom ? (
            <div className="mt-3">
              <label className="flex items-center gap-2.5">
                <span className="sr-only">Length in minutes</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={MIN_MINUTES}
                  max={MAX_MINUTES}
                  value={typed}
                  onChange={(event) => {
                    const value = event.target.value;
                    setTyped(value);
                    // A whole number in range applies straight away; anything else waits for blur to be put right.
                    const minutes = parseMinutes(value);
                    if (minutes !== null && String(minutes) === value.trim()) {
                      setInvalid(false);
                      setSettings({ durationMinutes: minutes });
                    }
                  }}
                  onBlur={commitTyped}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      commitTyped();
                    }
                  }}
                  aria-invalid={invalid}
                  aria-describedby="custom-length-help"
                  className="h-11 w-24 rounded-2xl bg-surface px-4 text-body-sm tabular-nums text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                />
                <span className="text-body-sm text-ink-muted">minutes</span>
              </label>
              <p id="custom-length-help" className={cn('mt-1.5 text-label', invalid ? 'text-destructive' : 'text-ink-faint')}>
                {invalid
                  ? `Enter a number of minutes, from ${MIN_MINUTES} to ${MAX_MINUTES}.`
                  : `Any length from ${MIN_MINUTES} minute to ${MAX_MINUTES / 60} hours · now ${durationLabel(settings)}`}
              </p>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

const fadeLabel = (seconds: number) => (seconds === 0 ? 'Off' : seconds < 60 ? `${seconds}s` : `${seconds / 60} min`);

function SettingSwitch({
  id,
  label,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-body-sm font-medium leading-tight text-ink">
          {label}
        </label>
        <span id={`${id}-note`} className="mt-1 block text-label leading-snug text-ink-muted">
          {description}
        </span>
      </span>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} aria-describedby={`${id}-note`} />
    </div>
  );
}

/** Fades, auto stop and the end bell, offered only where they apply to the chosen mode. */
export function PlaybackSettingsPanel({ className }: { className?: string }) {
  const { draft, setSettings } = useSoundStudio();
  const settings: PlaybackSettings = draft.settings;
  const fadesOut = settings.mode === 'sleep' || (settings.mode === 'timed' && settings.autoStop);

  return (
    <div className={className}>
      <OptionRow
        label="Fade in"
        options={FADE_IN_OPTIONS.map((value) => ({ value: value as number, label: fadeLabel(value) }))}
        value={settings.fadeInSeconds}
        onChange={(fadeInSeconds) => setSettings({ fadeInSeconds })}
      />

      {fadesOut ? (
        <OptionRow
          label="Fade out at the end"
          options={FADE_OUT_OPTIONS.map((value) => ({ value: value as number, label: fadeLabel(value) }))}
          value={settings.fadeOutSeconds}
          onChange={(fadeOutSeconds) => setSettings({ fadeOutSeconds })}
          className="mt-5"
        />
      ) : null}

      {settings.mode === 'timed' ? (
        <div className="mt-5 space-y-4 rounded-2xl bg-surface p-4">
          <SettingSwitch
            id="studio-auto-stop"
            label="Stop when time is up"
            description={
              settings.autoStop
                ? 'Every sound fades out and stops as the session ends.'
                : 'The session ends and is counted, and the sound plays on until you stop it.'
            }
            checked={settings.autoStop}
            onCheckedChange={(autoStop) => setSettings({ autoStop })}
          />
          <SettingSwitch
            id="studio-end-bell"
            label="Bell at the end"
            description="A single soft bell when the time is up."
            checked={settings.endBell}
            onCheckedChange={(endBell) => setSettings({ endBell })}
          />
        </div>
      ) : (
        <p className="mt-4 text-caption leading-relaxed text-ink-muted">
          {settings.mode === 'sleep'
            ? 'The sound fades away slowly and stops on its own, with no bell. Sleep listening isn’t counted as meditation time.'
            : 'Fading out doesn’t apply: the sound stops when you stop it.'}
        </p>
      )}
    </div>
  );
}
