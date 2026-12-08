'use client';

import * as React from 'react';
import Image from 'next/image';
import { Check, ChevronDown, ChevronUp, Mic, Play, Plus, SlidersHorizontal, Square, Trash2, Volume2, X } from 'lucide-react';

import { ChipGroup } from '@/components/shared/chip';
import { OptionRow } from '@/components/timer/option-row';
import { Switch } from '@/components/ui/switch';
import { GUIDE_BLOCKS, getGuideBlock } from '@/data/guide-scripts';
import { photos } from '@/data/images';
import { useSoundStudio } from '@/providers/sound-studio-provider';
import { handleRovingKey } from '@/lib/roving';
import { cn } from '@/lib/utils';
import { formatClock } from '@/lib/format';
import { BRAINWAVES, MUSIC_PACES, MUSIC_STYLES } from '@/lib/music-composer';
import { layerName, sessionSeconds } from '@/lib/sound-studio';
import {
  BREATH_PATTERNS,
  guideMinutes,
  INTERVAL_BELL_OPTIONS,
  MALA_BEADS,
  MANTRA_EVERY,
  MAX_GUIDE_BLOCKS,
  MAX_CUE_TEXT,
  MAX_CUES,
  MAX_STAGES,
  SCENE_KEYS,
  SPACES,
  starterStages,
  SUGGESTED_CUES,
  SUGGESTED_MANTRAS,
  wakeMinutes,
  type CueTime,
  type GuideBlock,
  type JourneyMode,
  type JourneyStage,
  type VoiceCue,
} from '@/lib/sound-studio-extras';
import { deleteClip, MAX_CLIP_SECONDS, newClipId, recordingMimeType, saveClip } from '@/lib/voice-clips';

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const card = 'rounded-2xl bg-surface p-4';
const smallButton =
  'flex min-h-10 items-center gap-1.5 rounded-full bg-overlay/[0.06] px-4 text-caption font-medium text-ink transition-colors hover:bg-overlay/[0.1] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';
const iconButton =
  'tap-target flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-overlay/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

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

// ---- Journey ----------------------------------------------------------------------

const JOURNEY_MODES: { value: JourneyMode; label: string }[] = [
  { value: 'steady', label: 'Steady' },
  { value: 'arc', label: 'Gentle arc' },
  { value: 'stages', label: 'My stages' },
];

const JOURNEY_NOTES: Record<JourneyMode, string> = {
  steady: 'Stays as you’ve mixed it from start to finish.',
  arc: 'Deepens on its own: a little quieter and slower as it goes, with any brainwave tone moving deeper.',
  stages: 'Your own stages, each with its own levels. Levels glide from one stage to the next.',
};

/** How the soundscape moves over its length: steady, a gentle arc, or the reader's own stages. */
export function JourneyPanel({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { journey } = studio.draft.extras;
  const total = sessionSeconds(studio.draft.settings);
  const totalMinutes = total !== null ? total / 60 : null;
  const levels = Object.fromEntries(studio.draft.layers.map((layer) => [layer.soundId, layer.volume]));
  const hasMusic = studio.draft.layers.some((layer) => layer.music);

  const setJourney = (change: Partial<typeof journey>) =>
    studio.setExtras((extras) => ({ ...extras, journey: { ...extras.journey, ...change } }));
  const setStage = (id: string, change: Partial<JourneyStage>) =>
    setJourney({ stages: journey.stages.map((stage) => (stage.id === id ? { ...stage, ...change } : stage)) });

  const chooseMode = (mode: JourneyMode) => {
    if (mode === 'stages' && journey.stages.length === 0) {
      setJourney({ mode, stages: starterStages(levels, totalMinutes ?? 30, () => newId('stage')) });
    } else setJourney({ mode });
    if (mode !== 'stages') studio.editStage(null);
  };

  const stageMinutes = journey.stages.reduce((sum, stage) => sum + stage.minutes, 0);

  return (
    <div className={className}>
      <OptionRow label="How it changes" options={JOURNEY_MODES} value={journey.mode} onChange={chooseMode} />
      <p className="mt-2 text-label leading-snug text-ink-muted">{JOURNEY_NOTES[journey.mode]}</p>

      {journey.mode === 'stages' ? (
        <div className="mt-4 space-y-2.5">
          {journey.stages.map((stage, index) => {
            const editing = studio.editingStage === stage.id;
            const last = index === journey.stages.length - 1;
            return (
              <div key={stage.id} className={cn(card, 'p-3.5', editing && 'ring-2 ring-aurora-blue')}>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-overlay/[0.08] text-label tabular-nums text-ink-muted">
                    {index + 1}
                  </span>
                  <label className="sr-only" htmlFor={`stage-name-${stage.id}`}>
                    Stage {index + 1} name
                  </label>
                  <input
                    id={`stage-name-${stage.id}`}
                    value={stage.name}
                    maxLength={24}
                    onChange={(event) => setStage(stage.id, { name: event.target.value })}
                    className="h-9 min-w-0 flex-1 rounded-xl bg-overlay/[0.05] px-3 text-body-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                  />
                  <label className="sr-only" htmlFor={`stage-minutes-${stage.id}`}>
                    Stage {index + 1} minutes
                  </label>
                  <input
                    id={`stage-minutes-${stage.id}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={240}
                    value={stage.minutes}
                    onChange={(event) => {
                      const minutes = Math.round(Number(event.target.value));
                      if (minutes >= 1 && minutes <= 240) setStage(stage.id, { minutes });
                    }}
                    className="h-9 w-14 rounded-xl bg-overlay/[0.05] px-2 text-center text-body-sm tabular-nums text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                  />
                  <span className="text-label text-ink-faint">{last ? 'min +' : 'min'}</span>
                  <button
                    type="button"
                    onClick={() => setJourney({ stages: journey.stages.filter((item) => item.id !== stage.id) })}
                    disabled={journey.stages.length <= 1}
                    aria-label={`Remove stage ${stage.name}`}
                    className={cn(iconButton, 'disabled:opacity-30')}
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.7} />
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => studio.editStage(editing ? null : stage.id)}
                    aria-pressed={editing}
                    className={cn(smallButton, editing && 'bg-aurora-blue-strong text-white hover:bg-aurora-blue-strong')}
                  >
                    {editing ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.8} />}
                    {editing ? 'Done shaping' : 'Shape its levels'}
                  </button>
                  <span className="text-label text-ink-faint">
                    {Object.keys(stage.levels).length > 0
                      ? studio.draft.layers
                          .filter((layer) => stage.levels[layer.soundId] !== undefined)
                          .slice(0, 2)
                          .map((layer) => `${layerName(layer)} ${Math.round(stage.levels[layer.soundId] * 100)}%`)
                          .join(' · ')
                      : 'As mixed'}
                  </span>
                </div>
                {hasMusic ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <label className="text-label text-ink-muted">
                      Music
                      <select
                        value={stage.music?.style ?? ''}
                        onChange={(event) =>
                          setStage(stage.id, {
                            music: { ...stage.music, style: (event.target.value || undefined) as never },
                          })
                        }
                        className="mt-1 block h-9 w-full rounded-xl bg-overlay/[0.05] px-2 text-caption text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                      >
                        <option value="">As composed</option>
                        {MUSIC_STYLES.map((style) => (
                          <option key={style.id} value={style.id}>
                            {style.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-label text-ink-muted">
                      Brainwave
                      <select
                        value={stage.music?.brainwave ?? ''}
                        onChange={(event) =>
                          setStage(stage.id, {
                            music: { ...stage.music, brainwave: (event.target.value || undefined) as never },
                          })
                        }
                        className="mt-1 block h-9 w-full rounded-xl bg-overlay/[0.05] px-2 text-caption text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                      >
                        <option value="">As composed</option>
                        {BRAINWAVES.map((wave) => (
                          <option key={wave.value} value={wave.value}>
                            {wave.note ? `${wave.label} · ${wave.note}` : wave.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="col-span-2 text-label text-ink-muted">
                      Pace
                      <select
                        value={stage.music?.pace ?? ''}
                        onChange={(event) =>
                          setStage(stage.id, { music: { ...stage.music, pace: (event.target.value || undefined) as never } })
                        }
                        className="mt-1 block h-9 w-full rounded-xl bg-overlay/[0.05] px-2 text-caption text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                      >
                        <option value="">As composed</option>
                        {MUSIC_PACES.map((pace) => (
                          <option key={pace.value} value={pace.value}>
                            {pace.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}
              </div>
            );
          })}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={journey.stages.length >= MAX_STAGES}
              onClick={() =>
                setJourney({
                  stages: [...journey.stages, { id: newId('stage'), name: `Stage ${journey.stages.length + 1}`, minutes: 5, levels: { ...levels } }],
                })
              }
              className={smallButton}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              Add a stage
            </button>
            {totalMinutes !== null ? (
              <span className={cn('text-label', stageMinutes > totalMinutes ? 'text-destructive' : 'text-ink-faint')}>
                {stageMinutes > totalMinutes
                  ? `Stages add up to ${stageMinutes} min; the session is ${totalMinutes}`
                  : `The last stage runs to the end of ${totalMinutes} min`}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={cn(card, 'mt-4 space-y-4')}>
        <SettingSwitch
          id="studio-wake"
          label="Gentle wake-up"
          description={
            totalMinutes !== null
              ? `The last ${wakeMinutes(totalMinutes)} min brighten, with birdsong and morning music, instead of fading away.`
              : 'For sessions with a timer: the last minutes brighten instead of fading away.'
          }
          checked={journey.wake}
          onCheckedChange={(wake) => setJourney({ wake })}
        />
        <SettingSwitch
          id="studio-living"
          label="Living nature"
          description="Rain, wind, water and birds rise and fall by themselves, slowly, the way weather does."
          checked={studio.draft.extras.living}
          onCheckedChange={(living) => studio.setExtras((extras) => ({ ...extras, living }))}
        />
        {hasMusic ? (
          <SettingSwitch
            id="studio-brainwave-journey"
            label="Brainwave journey"
            description="The music’s brainwave tone moves from alpha to theta to delta, a third of the session each. Best with headphones."
            checked={studio.draft.extras.brainwaveJourney}
            onCheckedChange={(brainwaveJourney) => studio.setExtras((extras) => ({ ...extras, brainwaveJourney }))}
          />
        ) : null}
      </div>
    </div>
  );
}

// ---- Guided meditation -----------------------------------------------------------------

/** A guided meditation built from blocks, spoken over the soundscape. */
export function GuidePanel({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { guide } = studio.draft.extras;
  const [choosing, setChoosing] = React.useState(false);
  const total = guideMinutes(guide);
  const settings = studio.draft.settings;
  const sessionMinutes = settings.mode === 'continuous' ? null : settings.durationMinutes;
  const setGuide = (next: GuideBlock[]) => studio.setExtras((extras) => ({ ...extras, guide: next }));
  const move = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= guide.length) return;
    const next = [...guide];
    const [block] = next.splice(index, 1);
    next.splice(to, 0, block);
    setGuide(next);
  };

  return (
    <div className={className}>
      {guide.length === 0 ? (
        <p className="text-caption leading-relaxed text-ink-muted">
          Build a guided meditation from blocks: arriving, counting the breath, a body scan, loving-kindness and more. Each is spoken
          softly by your phone over the sound, with a caption on screen. Or start from a template on Sound Studio’s home.
        </p>
      ) : (
        <ol className="space-y-2">
          {guide.map((block, index) => {
            const info = getGuideBlock(block.type);
            return (
              <li key={block.id} className={cn(card, 'flex items-center gap-2 p-3')}>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-overlay/[0.08] text-label tabular-nums text-ink-muted">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-medium leading-tight text-ink">{info.name}</span>
                  <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">{info.description}</span>
                </span>
                <label className="sr-only" htmlFor={`guide-minutes-${block.id}`}>
                  {info.name} minutes
                </label>
                <input
                  id={`guide-minutes-${block.id}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  value={block.minutes}
                  onChange={(event) => {
                    const minutes = Math.round(Number(event.target.value));
                    if (minutes >= 1 && minutes <= 60) setGuide(guide.map((item) => (item.id === block.id ? { ...item, minutes } : item)));
                  }}
                  className="h-9 w-12 rounded-xl bg-overlay/[0.05] px-1 text-center text-body-sm tabular-nums text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                />
                <span className="text-label text-ink-faint">min</span>
                <span className="flex flex-col">
                  <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move ${info.name} up`} className="px-1 text-ink-muted disabled:opacity-25">
                    <ChevronUp className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === guide.length - 1} aria-label={`Move ${info.name} down`} className="px-1 text-ink-muted disabled:opacity-25">
                    <ChevronDown className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </span>
                <button type="button" onClick={() => setGuide(guide.filter((item) => item.id !== block.id))} aria-label={`Remove ${info.name}`} className={iconButton}>
                  <X className="h-4 w-4" strokeWidth={1.8} />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {choosing ? (
        <div className={cn(card, 'mt-3 p-3')}>
          <p className="text-label text-ink-muted">Add a block</p>
          <ul className="mt-2 space-y-1">
            {GUIDE_BLOCKS.map((info) => (
              <li key={info.type}>
                <button
                  type="button"
                  onClick={() => {
                    setGuide([...guide, { id: newId('block'), type: info.type, minutes: info.defaultMinutes }]);
                    setChoosing(false);
                  }}
                  className="w-full rounded-xl px-3 py-2 text-left transition-colors hover:bg-overlay/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                >
                  <span className="block text-caption font-medium text-ink">{info.name}</span>
                  <span className="block text-label text-ink-muted">
                    {info.description} · {info.defaultMinutes} min
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <button type="button" onClick={() => setChoosing(true)} disabled={guide.length >= MAX_GUIDE_BLOCKS} className={cn(smallButton, 'mt-3')}>
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          Add a block
        </button>
      )}

      {guide.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-label text-ink-muted">The guide lasts {total} min.</span>
          {sessionMinutes !== total ? (
            <button
              type="button"
              onClick={() => studio.setSettings({ durationMinutes: Math.min(240, Math.max(1, total)), mode: settings.mode === 'continuous' ? 'timed' : settings.mode })}
              className={smallButton}
            >
              Make the session {total} min
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Shown above the mixer while one stage's levels are being shaped. */
export function StageBanner({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const stage = studio.draft.extras.journey.stages.find((item) => item.id === studio.editingStage);
  if (!stage) return null;
  return (
    <div className={cn('flex items-center gap-3 rounded-2xl bg-aurora-blue-strong px-4 py-3 text-white animate-fade-in', className)}>
      <SlidersHorizontal className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <p className="min-w-0 flex-1 text-caption leading-snug">
        Shaping <span className="font-medium">{stage.name}</span>: the sliders below set this stage’s levels.
        {studio.status === 'previewing' ? ' You’re hearing it now.' : ' Preview to hear it.'}
      </p>
      <button
        type="button"
        onClick={() => studio.editStage(null)}
        className="rounded-full bg-white/20 px-3 py-1.5 text-label font-medium transition-colors hover:bg-white/30"
      >
        Done
      </button>
    </div>
  );
}

// ---- Breathing ----------------------------------------------------------------------

/** A breathing pattern the soundscape follows, felt as a swell and heard as soft tones. */
export function BreathingPanel({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { breathing } = studio.draft.extras;
  const pattern = BREATH_PATTERNS.find((item) => item.id === breathing.pattern) ?? BREATH_PATTERNS[0];
  const set = (change: Partial<typeof breathing>) =>
    studio.setExtras((extras) => ({ ...extras, breathing: { ...extras.breathing, ...change } }));

  return (
    <div className={className}>
      <OptionRow
        label="Breathing guide"
        options={BREATH_PATTERNS.map((item) => ({ value: item.id, label: item.label }))}
        value={breathing.pattern}
        onChange={(value) => set({ pattern: value })}
        scroll
      />
      {pattern.id !== 'off' ? (
        <>
          <p className="mt-2 text-label leading-snug text-ink-muted">
            {pattern.description}. The session screen shows a circle to breathe with.
          </p>
          <div className={cn(card, 'mt-4 space-y-4')}>
            <SettingSwitch
              id="breath-pulse"
              label="Sound follows the breath"
              description="The soundscape swells as you breathe in and softens as you breathe out."
              checked={breathing.pulse}
              onCheckedChange={(pulse) => set({ pulse })}
            />
            <SettingSwitch
              id="breath-cues"
              label="A soft tone on each breath"
              description="A gentle tone as each in-breath and out-breath begins, to follow with your eyes closed."
              checked={breathing.cues}
              onCheckedChange={(cues) => set({ cues })}
            />
            <SettingSwitch
              id="breath-haptic"
              label="Feel each in-breath"
              description="A short, soft vibration as each in-breath begins, on phones that can vibrate."
              checked={breathing.haptic}
              onCheckedChange={(haptic) => set({ haptic })}
            />
            <SettingSwitch
              id="breath-slowing"
              label="Slow down as you go"
              description="The breath gets a little slower in each third of the session, without you having to think about it."
              checked={breathing.slowing}
              onCheckedChange={(slowing) => set({ slowing })}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

// ---- Bells and voice ----------------------------------------------------------------

const CUE_TIMES: { value: CueTime; label: string }[] = [
  { value: 'start', label: 'Start' },
  { value: 'middle', label: 'Middle' },
  { value: 'end', label: 'End' },
];

/** Interval bells, and words to hear during the session: spoken by the phone, or the reader's own voice. */
export function VoicePanel({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { cues, intervalBells } = studio.draft.extras;
  const [adding, setAdding] = React.useState<'spoken' | 'record' | null>(null);
  const [text, setText] = React.useState('');
  const full = cues.length >= MAX_CUES;

  const setCues = (next: VoiceCue[]) => studio.setExtras((extras) => ({ ...extras, cues: next }));
  const addSpoken = (line: string) => {
    const clean = line.replace(/\s+/g, ' ').trim().slice(0, MAX_CUE_TEXT);
    if (!clean || full) return;
    setCues([...cues, { id: newId('cue'), kind: 'spoken', text: clean, at: cues.length === 0 ? 'start' : 'middle' }]);
    setText('');
    setAdding(null);
  };
  const remove = (cue: VoiceCue) => {
    if (cue.clipId) void deleteClip(cue.clipId);
    setCues(cues.filter((item) => item.id !== cue.id));
  };

  return (
    <div className={className}>
      <OptionRow
        label="Interval bells"
        options={INTERVAL_BELL_OPTIONS.map((minutes) => ({ value: minutes as number, label: minutes === 0 ? 'Off' : `Every ${minutes} min` }))}
        value={intervalBells}
        onChange={(value) => studio.setExtras((extras) => ({ ...extras, intervalBells: value }))}
        scroll
      />

      <p className="mt-6 text-label leading-none text-ink-muted">Words during the session</p>
      {cues.length > 0 ? (
        <ul className="mt-2.5 space-y-2">
          {cues.map((cue) => (
            <li key={cue.id} className={cn(card, 'p-3')}>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-overlay/[0.08] text-ink-muted">
                  {cue.kind === 'recording' ? <Mic className="h-3.5 w-3.5" strokeWidth={1.8} /> : <Volume2 className="h-3.5 w-3.5" strokeWidth={1.8} />}
                </span>
                <p className="min-w-0 flex-1 text-caption leading-snug text-ink">
                  {cue.kind === 'recording' ? `Your recording: ${cue.text}` : `“${cue.text}”`}
                </p>
                <button type="button" onClick={() => void studio.tryCue(cue)} aria-label="Hear it" className={iconButton}>
                  <Play className="h-3.5 w-3.5 fill-current" />
                </button>
                <button type="button" onClick={() => remove(cue)} aria-label="Remove" className={iconButton}>
                  <X className="h-4 w-4" strokeWidth={1.8} />
                </button>
              </div>
              <ChipGroup
                label="When"
                className="mt-2 gap-1.5 pl-9"
                chipClassName="px-3"
                options={CUE_TIMES}
                value={cue.at}
                onChange={(at) => setCues(cues.map((item) => (item.id === cue.id ? { ...item, at } : item)))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-label leading-snug text-ink-faint">
          A line or two to return to: spoken softly by your phone, or recorded in your own voice. The sound dips while it plays.
        </p>
      )}

      {adding === 'spoken' ? (
        <div className={cn(card, 'mt-3')}>
          <label htmlFor="cue-text" className="text-label text-ink-muted">
            What should be said?
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="cue-text"
              value={text}
              maxLength={MAX_CUE_TEXT}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addSpoken(text);
              }}
              placeholder="Your own words"
              className="h-10 min-w-0 flex-1 rounded-xl bg-overlay/[0.05] px-3 text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            />
            <button type="button" onClick={() => addSpoken(text)} disabled={!text.trim()} className={smallButton}>
              Add
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SUGGESTED_CUES.map((line) => (
              <button
                key={line}
                type="button"
                onClick={() => addSpoken(line)}
                className="rounded-full bg-overlay/[0.05] px-3 py-1.5 text-left text-label text-ink-soft transition-colors hover:bg-overlay/[0.1]"
              >
                {line}
              </button>
            ))}
          </div>
        </div>
      ) : adding === 'record' ? (
        <VoiceRecorder
          className="mt-3"
          onCancel={() => setAdding(null)}
          onSaved={(clipId, label) => {
            setCues([...cues, { id: newId('cue'), kind: 'recording', clipId, text: label, at: 'start' }]);
            setAdding(null);
          }}
        />
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setAdding('spoken')} disabled={full} className={smallButton}>
            <Volume2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            Add a spoken line
          </button>
          <button type="button" onClick={() => setAdding('record')} disabled={full} className={smallButton}>
            <Mic className="h-3.5 w-3.5" strokeWidth={1.8} />
            Record your own
          </button>
        </div>
      )}
    </div>
  );
}

type RecorderState =
  | { phase: 'idle' }
  | { phase: 'recording'; startedAt: number }
  | { phase: 'review'; blob: Blob; url: string; seconds: number }
  | { phase: 'error'; message: string };

/** Records a short intention with the microphone, to keep on this phone. */
function VoiceRecorder({
  className,
  onSaved,
  onCancel,
}: {
  className?: string;
  onSaved: (clipId: string, label: string) => void;
  onCancel: () => void;
}) {
  const [state, setState] = React.useState<RecorderState>({ phase: 'idle' });
  const [label, setLabel] = React.useState('');
  const [now, setNow] = React.useState(Date.now());
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const mountedRef = React.useRef(true);
  // The review clip's object URL, so it is let go however the recorder closes.
  const reviewUrlRef = React.useRef<string | null>(null);
  const releaseReviewUrl = () => {
    if (reviewUrlRef.current) URL.revokeObjectURL(reviewUrlRef.current);
    reviewUrlRef.current = null;
  };

  React.useEffect(() => {
    if (state.phase !== 'recording') return undefined;
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() - state.startedAt > MAX_CLIP_SECONDS * 1000) recorderRef.current?.stop();
    }, 250);
    return () => window.clearInterval(id);
  }, [state]);

  // Never leave the microphone on, and never keep a clip nobody will hear.
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      if (reviewUrlRef.current) URL.revokeObjectURL(reviewUrlRef.current);
      reviewUrlRef.current = null;
    };
  }, []);

  const start = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setState({ phase: 'error', message: 'Recording isn’t available on this device.' });
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setState({
        phase: 'error',
        message: 'Serenity needs your permission to use the microphone. You can allow it in your phone’s settings.',
      });
      return;
    }
    // The panel closed while the permission prompt was up: hand the microphone straight back.
    if (!mountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mimeType = recordingMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (!mountedRef.current) return;
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      releaseReviewUrl();
      const url = URL.createObjectURL(blob);
      reviewUrlRef.current = url;
      setState({ phase: 'review', blob, url, seconds: Math.round((Date.now() - startedAt) / 1000) });
    };
    recorderRef.current = recorder;
    recorder.start();
    setState({ phase: 'recording', startedAt });
  };

  const save = async () => {
    if (state.phase !== 'review') return;
    const id = newClipId();
    try {
      await saveClip({ id, blob: state.blob, createdAt: Date.now(), duration: state.seconds });
    } catch {
      setState({ phase: 'error', message: 'The recording couldn’t be kept on this phone. Storage may be full.' });
      return;
    }
    releaseReviewUrl();
    onSaved(id, label.trim().slice(0, 40) || `${state.seconds}s`);
  };

  return (
    <div className={cn(card, className)}>
      {state.phase === 'idle' ? (
        <>
          <p className="text-caption leading-relaxed text-ink-soft">
            Say an intention or a few kind words to yourself, up to a minute. It stays on this phone: it isn’t uploaded or
            included when you share the soundscape.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void start()} className={cn(smallButton, 'bg-aurora-blue-strong text-white hover:bg-aurora-blue-strong')}>
              <Mic className="h-3.5 w-3.5" strokeWidth={1.8} />
              Start recording
            </button>
            <button type="button" onClick={onCancel} className={smallButton}>
              Cancel
            </button>
          </div>
        </>
      ) : state.phase === 'recording' ? (
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-3 w-3 shrink-0 animate-pulse rounded-full bg-destructive" />
          <p className="flex-1 text-body-sm tabular-nums text-ink" role="status">
            Recording {formatClock((now - state.startedAt) / 1000)} of {formatClock(MAX_CLIP_SECONDS)}
          </p>
          <button type="button" onClick={() => recorderRef.current?.stop()} className={smallButton}>
            <Square className="h-3.5 w-3.5" strokeWidth={2} />
            Stop
          </button>
        </div>
      ) : state.phase === 'review' ? (
        <>
          <audio src={state.url} controls className="w-full" />
          <label htmlFor="clip-label" className="mt-3 block text-label text-ink-muted">
            A name for it <span className="text-ink-faint">(optional)</span>
          </label>
          <input
            id="clip-label"
            value={label}
            maxLength={40}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="For example, My intention"
            className="mt-2 h-10 w-full rounded-xl bg-overlay/[0.05] px-3 text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void save()} className={cn(smallButton, 'bg-aurora-blue-strong text-white hover:bg-aurora-blue-strong')}>
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              Keep it
            </button>
            <button
              type="button"
              onClick={() => {
                releaseReviewUrl();
                setState({ phase: 'idle' });
              }}
              className={smallButton}
            >
              Record again
            </button>
          </div>
        </>
      ) : (
        <>
          <p role="alert" className="text-caption leading-relaxed text-destructive">
            {state.message}
          </p>
          <button type="button" onClick={onCancel} className={cn(smallButton, 'mt-3')}>
            Close
          </button>
        </>
      )}
    </div>
  );
}

// ---- Mantra and mala ---------------------------------------------------------------------

/** Words repeated through the session, said by the phone or in the reader's voice, and a mala to count them. */
export function MantraPanel({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { mantra } = studio.draft.extras;
  const [recording, setRecording] = React.useState(false);
  const set = (change: Partial<typeof mantra>) =>
    studio.setExtras((extras) => ({ ...extras, mantra: { ...extras.mantra, ...change } }));
  const repeats = mantra.every > 0;

  return (
    <div className={className}>
      <label htmlFor="mantra-text" className="text-label text-ink-muted">
        Mantra
      </label>
      <input
        id="mantra-text"
        value={mantra.text}
        maxLength={80}
        onChange={(event) => set({ text: event.target.value })}
        placeholder="A few words to return to"
        className="mt-2 h-11 w-full rounded-2xl bg-surface px-4 text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
      />
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {SUGGESTED_MANTRAS.map((line) => (
          <button
            key={line}
            type="button"
            onClick={() => set({ text: line, every: mantra.every || 30 })}
            className="rounded-full bg-overlay/[0.05] px-3 py-1.5 text-label text-ink-soft transition-colors hover:bg-overlay/[0.1]"
          >
            {line}
          </button>
        ))}
      </div>

      <OptionRow
        label="Repeat it"
        options={MANTRA_EVERY.map((seconds) => ({
          value: seconds as number,
          label: seconds === 0 ? 'Off' : seconds < 60 ? `Every ${seconds}s` : 'Every minute',
        }))}
        value={mantra.every}
        onChange={(every) => set({ every })}
        scroll
        className="mt-5"
      />

      {repeats ? (
        <div className={cn(card, 'mt-4 space-y-4')}>
          <div className="flex items-start gap-3">
            <span className="min-w-0 flex-1">
              <span className="block text-body-sm font-medium leading-tight text-ink">Said by</span>
              <span className="mt-1 block text-label leading-snug text-ink-muted">
                {mantra.source === 'recording' ? 'Your own voice, recorded on this phone.' : 'Your phone’s voice, softly.'}
              </span>
            </span>
            {mantra.source === 'recording' ? (
              <button type="button" onClick={() => set({ source: 'spoken', clipId: undefined })} className={smallButton}>
                Use the phone’s voice
              </button>
            ) : (
              <button type="button" onClick={() => setRecording(true)} className={smallButton}>
                <Mic className="h-3.5 w-3.5" strokeWidth={1.8} />
                Record mine
              </button>
            )}
          </div>
          <SettingSwitch
            id="mantra-mala"
            label="Count on a mala"
            description={`Counts each repetition on a ${MALA_BEADS}-bead mala, with a soft bell when it’s complete. You can also tap to count yourself.`}
            checked={mantra.mala}
            onCheckedChange={(mala) => set({ mala })}
          />
        </div>
      ) : (
        <div className={cn(card, 'mt-4')}>
          <SettingSwitch
            id="mantra-mala"
            label="A mala to count on"
            description={`Tap through ${MALA_BEADS} beads on the session screen, with a soft bell at the end.`}
            checked={mantra.mala}
            onCheckedChange={(mala) => set({ mala })}
          />
        </div>
      )}

      {recording ? (
        <VoiceRecorder
          className="mt-3"
          onCancel={() => setRecording(false)}
          onSaved={(clipId) => {
            if (mantra.clipId) void deleteClip(mantra.clipId);
            set({ source: 'recording', clipId });
            setRecording(false);
          }}
        />
      ) : null}
    </div>
  );
}

// ---- Space, placement and scene ---------------------------------------------------------

/** The room it sounds in, where each sound sits, and the picture behind the session. */
export function SpacePanel({
  className,
  showPlacement,
  onShowPlacement,
}: {
  className?: string;
  showPlacement: boolean;
  onShowPlacement: (value: boolean) => void;
}) {
  const studio = useSoundStudio();
  const { space, scene } = studio.draft.extras;
  const sceneChoices = [null, ...SCENE_KEYS] as const;
  const chooseScene = (next: (typeof sceneChoices)[number]) =>
    studio.setExtras((extras) => ({ ...extras, scene: next }));

  return (
    <div className={className}>
      <OptionRow
        label="Room"
        options={SPACES.map((item) => ({ value: item.value, label: item.label }))}
        value={space}
        onChange={(value) => studio.setExtras((extras) => ({ ...extras, space: value }))}
        scroll
      />
      <p className="mt-2 text-label leading-snug text-ink-muted">{SPACES.find((item) => item.value === space)?.description}</p>

      <div className={cn(card, 'mt-4')}>
        <SettingSwitch
          id="studio-placement"
          label="Place each sound"
          description="Set each sound to your left or right: the river on one side, birds on the other. Best with headphones."
          checked={showPlacement}
          onCheckedChange={onShowPlacement}
        />
      </div>

      <p className="mt-6 text-label leading-none text-ink-muted">Scene</p>
      <div role="radiogroup" aria-label="Scene" className="rail -mx-5 mt-1.5 flex gap-2 overflow-x-auto px-5 py-1">
        <button
          type="button"
          role="radio"
          aria-checked={scene === null}
          tabIndex={scene === null ? 0 : -1}
          onKeyDown={(event) => handleRovingKey(event, 0, sceneChoices.length, (next) => chooseScene(sceneChoices[next]))}
          onClick={() => studio.setExtras((extras) => ({ ...extras, scene: null }))}
          className={cn(
            'flex h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-overlay/[0.06] text-label text-ink-muted',
            scene === null && 'ring-2 ring-aurora-blue-strong',
          )}
        >
          None
        </button>
        {SCENE_KEYS.map((key, index) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={scene === key}
            tabIndex={scene === key ? 0 : -1}
            onKeyDown={(event) =>
              handleRovingKey(event, index + 1, sceneChoices.length, (next) => chooseScene(sceneChoices[next]))
            }
            aria-label={key.replace(/([A-Z])/g, ' $1').toLowerCase()}
            onClick={() => studio.setExtras((extras) => ({ ...extras, scene: key }))}
            className={cn('relative h-16 w-24 shrink-0 overflow-hidden rounded-xl', scene === key && 'ring-2 ring-aurora-blue-strong')}
          >
            <Image src={photos[key]} alt="" fill sizes="96px" className="object-cover" placeholder="blur" />
            {scene === key ? (
              <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                <Check className="h-5 w-5 text-white" strokeWidth={2.2} />
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
