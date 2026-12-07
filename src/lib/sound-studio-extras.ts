/**
 * Sound Studio beyond the mix itself: how a soundscape changes over its length
 * (a journey), a breathing guide, interval bells, spoken or recorded voice
 * cues, the room it sounds in, and the picture behind it. Also the pieces that
 * work on whole soundscapes: sharing as a recipe, the soundscape of the day,
 * and suggestions from what the reader actually plays.
 *
 * Pure functions only, tested directly.
 */
import { GUIDE_BLOCKS, getGuideBlock, type GuideBlockType } from '@/data/guide-scripts';
import type { PhotoKey } from '@/data/images';
import type { StudioLayer } from '@/lib/sound-studio';
import type { BreathPhase } from '@/types';
import { MUSIC_STYLES, type Brainwave, type MusicSettings, type MusicStyle } from '@/lib/music-composer';

// ---- Space and placement -----------------------------------------------------

/** The room the whole soundscape sounds in. */
export type StudioSpace = 'none' | 'room' | 'temple' | 'open-air';

export const SPACES: { value: StudioSpace; label: string; description: string }[] = [
  { value: 'none', label: 'Dry', description: 'Just the sounds' },
  { value: 'room', label: 'Small room', description: 'Close and warm' },
  { value: 'temple', label: 'Temple', description: 'Long, high echoes' },
  { value: 'open-air', label: 'Open air', description: 'Wide and soft' },
];

/** What each space does to the shared reverb: delay times, feedback, tone and how much is heard. */
export const SPACE_SETTINGS: Record<StudioSpace, { times: [number, number, number]; feedback: number; tone: number; wet: number }> = {
  none: { times: [0.137, 0.229, 0.311], feedback: 0, tone: 2600, wet: 0 },
  room: { times: [0.061, 0.089, 0.127], feedback: 0.35, tone: 3400, wet: 0.22 },
  temple: { times: [0.233, 0.347, 0.461], feedback: 0.62, tone: 2200, wet: 0.34 },
  'open-air': { times: [0.173, 0.281, 0.397], feedback: 0.3, tone: 5200, wet: 0.18 },
};

// ---- Breathing guide -----------------------------------------------------------

export type BreathPatternId = 'off' | 'calm' | 'box' | 'four-seven-eight' | 'coherent';

export const BREATH_PATTERNS: { id: BreathPatternId; label: string; description: string; phases: BreathPhase[] }[] = [
  { id: 'off', label: 'Off', description: '', phases: [] },
  {
    id: 'calm',
    label: 'Calm',
    description: 'In for 4, out for 6: a longer out-breath settles the body',
    phases: [
      { label: 'Breathe in', seconds: 4 },
      { label: 'Breathe out', seconds: 6 },
    ],
  },
  {
    id: 'coherent',
    label: 'Coherent',
    description: 'In and out for 5.5 each, about five and a half breaths a minute',
    phases: [
      { label: 'Breathe in', seconds: 5.5 },
      { label: 'Breathe out', seconds: 5.5 },
    ],
  },
  {
    id: 'box',
    label: 'Box',
    description: 'In, hold, out, hold, four counts each',
    phases: [
      { label: 'Breathe in', seconds: 4 },
      { label: 'Hold', seconds: 4 },
      { label: 'Breathe out', seconds: 4 },
      { label: 'Hold', seconds: 4 },
    ],
  },
  {
    id: 'four-seven-eight',
    label: '4-7-8',
    description: 'In for 4, hold for 7, out for 8: often used to wind down for sleep',
    phases: [
      { label: 'Breathe in', seconds: 4 },
      { label: 'Hold', seconds: 7 },
      { label: 'Breathe out', seconds: 8 },
    ],
  },
];

export interface BreathingSettings {
  pattern: BreathPatternId;
  /** The soundscape swells as you breathe in and softens as you breathe out. */
  pulse: boolean;
  /** A soft tone at the start of each in- and out-breath. */
  cues: boolean;
  /** A short vibration as each in-breath begins (Android). */
  haptic: boolean;
  /** The breath slows a little in each third of the session. */
  slowing: boolean;
}

/** How much slower the breath is in each third of a session, when slowing. */
export const SLOWING = [1, 1.15, 1.3];

/**
 * The breathing pattern at a point in the session, and where in it the
 * session is. Slowing stretches every phase by a third at a time, starting
 * each third on a fresh breath so the guide never jumps mid-breath.
 */
export function breathingAt(
  breathing: Pick<BreathingSettings, 'pattern' | 'slowing'>,
  elapsed: number,
  total: number | null,
): { phases: BreathPhase[]; offset: number; segment: number } {
  const phases = breathPhases(breathing.pattern);
  if (!breathing.slowing || total === null || total <= 0 || phases.length === 0) return { phases, offset: elapsed, segment: 0 };
  const third = total / 3;
  const segment = Math.min(2, Math.floor(elapsed / third));
  const factor = SLOWING[segment];
  return {
    phases: phases.map((phase) => ({ ...phase, seconds: phase.seconds * factor })),
    offset: elapsed - segment * third,
    segment,
  };
}

export function breathPhases(pattern: BreathPatternId): BreathPhase[] {
  return BREATH_PATTERNS.find((item) => item.id === pattern)?.phases ?? [];
}

/**
 * The breath-pulse envelope for one cycle, as points in seconds from the
 * cycle's start: up across each in-breath, held through a hold, down across
 * each out-breath. `depth` is how far the level dips (0.3 is about -3 dB).
 */
export function breathEnvelope(phases: BreathPhase[], depth: number): { at: number; value: number }[] {
  const low = 1 - depth;
  let at = 0;
  let level = low;
  const points = [{ at: 0, value: low }];
  for (const phase of phases) {
    const label = phase.label.toLowerCase();
    at += phase.seconds;
    if (label.includes('in')) level = 1;
    else if (label.includes('out')) level = low;
    points.push({ at, value: level });
  }
  return points;
}

// ---- Journey -------------------------------------------------------------------

/**
 * How the soundscape moves over its length: `steady` stays as mixed; `arc`
 * gently deepens on its own (quieter, slower music, a deeper brainwave); and
 * `stages` follows the reader's own stages. `wake` brightens the last minutes
 * with birdsong and morning music instead of fading out.
 */
export type JourneyMode = 'steady' | 'arc' | 'stages';

export interface JourneyStage {
  id: string;
  name: string;
  /** How long it lasts. The last stage runs to the end of the session. */
  minutes: number;
  /** Each sound's level in this stage, by sound id; a sound not listed keeps its mixer level. */
  levels: Record<string, number>;
  /** Music changes for this stage. */
  music?: Partial<Pick<MusicSettings, 'style' | 'pace' | 'brainwave'>>;
}

export interface Journey {
  mode: JourneyMode;
  stages: JourneyStage[];
  wake: boolean;
}

export const MAX_STAGES = 6;

/** The arc's three parts, as shares of the session. */
const ARC = [
  { name: 'Arrive', share: 0.25, level: 1 },
  { name: 'Settle', share: 0.4, level: 0.85 },
  { name: 'Deepen', share: 0.35, level: 0.7 },
];

/** Minutes of wake-up at the end: a seventh of the session, between one and five. */
export function wakeMinutes(totalMinutes: number): number {
  return Math.max(1, Math.min(5, Math.round(totalMinutes / 7)));
}

export interface StageAt {
  index: number;
  name: string;
  /** Volume multipliers or replacements per sound, and music changes. */
  levels: Record<string, number>;
  scale: number;
  music?: Partial<Pick<MusicSettings, 'style' | 'pace' | 'brainwave'>>;
  /** Extra sounds the stage brings in (the wake-up's birds). */
  adds: Record<string, number>;
  waking: boolean;
  /** Which third of a brainwave journey, when one is on. */
  brainwaveThird?: number;
}

/** A key that changes whenever what the stage asks of the mix changes. */
export function stageKey(stage: StageAt): string {
  return `${stage.index}|${stage.scale}|${stage.brainwaveThird ?? ''}|${JSON.stringify(stage.music ?? null)}`;
}

/**
 * Where a session is in its journey after `elapsed` seconds of `total` (null
 * for one with no end, which runs over an hour for the arc). The result says
 * how to change the mix at that point.
 */
export function stageAt(
  journey: Journey,
  elapsed: number,
  total: number | null,
  sleep = false,
  brainwaveJourney = false,
): StageAt {
  const stage = journeyStage(journey, elapsed, total, sleep);
  if (!brainwaveJourney || stage.waking || total === null || total <= 0) return stage;
  // Alpha, then theta, then delta, a third of the session each.
  const third = Math.min(2, Math.floor(elapsed / (total / 3)));
  const brainwave: Brainwave = (['alpha', 'theta', 'delta'] as const)[third];
  return { ...stage, music: { ...stage.music, brainwave }, brainwaveThird: third };
}

function journeyStage(journey: Journey, elapsed: number, total: number | null, sleep: boolean): StageAt {
  const minutes = elapsed / 60;
  const length = total !== null ? total / 60 : 60;
  const base: StageAt = { index: 0, name: '', levels: {}, scale: 1, adds: {}, waking: false };

  // Never more than the last third: a short session is mostly the session itself.
  if (journey.wake && total !== null && minutes >= length - Math.min(wakeMinutes(length), length / 3)) {
    return {
      ...base,
      index: 99,
      name: 'Waking',
      scale: 0.9,
      adds: { birds: 0.4 },
      music: { style: 'morning-light', pace: 'flowing', brainwave: 'none' },
      waking: true,
    };
  }

  if (journey.mode === 'arc') {
    let start = 0;
    for (let i = 0; i < ARC.length; i += 1) {
      const end = start + ARC[i].share * length;
      if (minutes < end || i === ARC.length - 1) {
        const deeper: Brainwave = sleep ? 'delta' : 'theta';
        return {
          ...base,
          index: i,
          name: ARC[i].name,
          scale: ARC[i].level,
          music: i === 0 ? undefined : i === 1 ? { pace: 'slow' } : { pace: 'very-slow', brainwave: deeper },
        };
      }
      start = end;
    }
  }

  if (journey.mode === 'stages' && journey.stages.length > 0) {
    let start = 0;
    for (let i = 0; i < journey.stages.length; i += 1) {
      const stage = journey.stages[i];
      const last = i === journey.stages.length - 1;
      if (last || minutes < start + stage.minutes) {
        return { ...base, index: i, name: stage.name, levels: stage.levels, music: stage.music };
      }
      start += stage.minutes;
    }
  }

  return base;
}

/**
 * The layers as they should sound at a point in the journey: each sound at the
 * stage's level (or its mixer level), scaled by the arc, with the stage's
 * music changes and any sounds it brings in.
 */
export function layersForStage(layers: readonly StudioLayer[], stage: StageAt): StudioLayer[] {
  const out = layers.map((layer) => ({
    ...layer,
    volume: Math.min(1, Math.max(0, (stage.levels[layer.soundId] ?? layer.volume) * stage.scale)),
    ...(layer.music && stage.music ? { music: { ...layer.music, ...stage.music } } : {}),
  }));
  for (const [soundId, volume] of Object.entries(stage.adds)) {
    if (!out.some((layer) => layer.soundId === soundId)) out.push({ soundId, volume, muted: false });
  }
  return out;
}

/** The stage being shaped in the mixer, as the journey would play it. */
export function editingStageAt(journey: Journey, stageId: string): StageAt | null {
  const index = journey.stages.findIndex((stage) => stage.id === stageId);
  if (index < 0) return null;
  const stage = journey.stages[index];
  return { index, name: stage.name, levels: stage.levels, scale: 1, music: stage.music, adds: {}, waking: false };
}

/** Three stages to start from, each holding the current levels. */
export function starterStages(levels: Record<string, number>, totalMinutes: number, id: () => string): JourneyStage[] {
  const arrive = Math.max(1, Math.round(totalMinutes * 0.2));
  const settle = Math.max(1, totalMinutes - arrive * 2);
  return [
    { id: id(), name: 'Arrive', minutes: arrive, levels: { ...levels } },
    { id: id(), name: 'Settle', minutes: settle, levels: { ...levels } },
    { id: id(), name: 'Return', minutes: arrive, levels: { ...levels } },
  ];
}

// ---- Voice cues ----------------------------------------------------------------

export type CueTime = 'start' | 'middle' | 'end';

/** A line spoken by the device's voice, or a recording the reader made. */
export interface VoiceCue {
  id: string;
  kind: 'spoken' | 'recording';
  /** What is said (spoken), or a label for the recording. */
  text: string;
  /** The recording, kept on this device only. */
  clipId?: string;
  at: CueTime;
}

export const MAX_CUES = 6;
export const MAX_CUE_TEXT = 160;

export const SUGGESTED_CUES = [
  'Let your breath find its own pace.',
  'Notice where your body meets the ground.',
  'Let your shoulders soften.',
  'If your mind wanders, gently come back.',
  'Rest here. There is nothing to do.',
  'Slowly, begin to return.',
];

/** Seconds into the session a cue is heard: after the fade-in, halfway, a minute before the end. */
export function cueSeconds(at: CueTime, total: number | null, fadeIn: number): number {
  const length = total ?? 30 * 60;
  if (at === 'start') return Math.min(length * 0.25, Math.max(8, fadeIn + 3));
  if (at === 'middle') return length / 2;
  return Math.max(length / 2 + 1, length - 60);
}

// ---- Guided meditation -----------------------------------------------------------

export interface GuideBlock {
  id: string;
  type: GuideBlockType;
  minutes: number;
}

export const MAX_GUIDE_BLOCKS = 10;

/** The guide's length in minutes. */
export function guideMinutes(blocks: readonly GuideBlock[]): number {
  return blocks.reduce((sum, block) => sum + block.minutes, 0);
}

/**
 * Every line of the guide, with the second it is spoken. Each block's lines
 * are spread from a few seconds in to most of the way through it, leaving
 * its end quiet before the next block begins.
 */
export function guideTimeline(blocks: readonly GuideBlock[]): { at: number; text: string; block: number }[] {
  const lines: { at: number; text: string; block: number }[] = [];
  let start = 0;
  blocks.forEach((block, index) => {
    const length = block.minutes * 60;
    const script = getGuideBlock(block.type).lines;
    const first = start + Math.min(4, length * 0.1);
    const last = start + length * 0.8;
    script.forEach((text, i) => {
      const at = script.length === 1 ? first : first + ((last - first) * i) / (script.length - 1);
      lines.push({ at: Math.round(at), text, block: index });
    });
    start += length;
  });
  return lines;
}

// ---- Mantra and mala -----------------------------------------------------------------

export interface MantraSettings {
  /** The words; empty for none. */
  text: string;
  /** Seconds between repetitions; 0 for off. */
  every: number;
  source: 'spoken' | 'recording';
  clipId?: string;
  /** Count repetitions on a 108-bead mala. */
  mala: boolean;
}

export const MANTRA_EVERY = [0, 10, 20, 30, 60] as const;
export const MALA_BEADS = 108;
export const SUGGESTED_MANTRAS = ['I am here', 'Breathing in, I calm. Breathing out, I smile.', 'Om', 'May I be at peace', 'Let it be'];

/** How many times the mantra has been said after `elapsed` seconds (first after 5 s). */
export function mantraCount(mantra: MantraSettings, elapsed: number): number {
  if (!mantra.every || (!mantra.text.trim() && mantra.source === 'spoken')) return 0;
  if (elapsed < 5) return 0;
  return Math.floor((elapsed - 5) / mantra.every) + 1;
}

// ---- Everything together -------------------------------------------------------

export interface StudioExtras {
  space: StudioSpace;
  breathing: BreathingSettings;
  journey: Journey;
  /** A soft bell every this many minutes in a session; 0 for none. */
  intervalBells: number;
  cues: VoiceCue[];
  /** The picture behind the session screen. */
  scene: PhotoKey | null;
  /** A guided meditation, spoken over the sound. */
  guide: GuideBlock[];
  mantra: MantraSettings;
  /** Nature sounds rise and fall by themselves, as weather does. */
  living: boolean;
  /** The music's brainwave tone moves from alpha to theta to delta over the session. */
  brainwaveJourney: boolean;
}

export const INTERVAL_BELL_OPTIONS = [0, 5, 10, 15, 20] as const;

/** Pictures a soundscape can be set against, from the app's own photography (data/images). */
export const SCENE_KEYS = [
  'oceanWave',
  'forestLight',
  'mountainValley',
  'milkyWay',
  'sunriseHills',
  'palmDusk',
  'aerialSea',
  'ancientTree',
  'duskRidge',
  'forestBridge',
  'morningField',
  'nightSky',
  'starfield',
] as const satisfies readonly PhotoKey[];

export const DEFAULT_EXTRAS: StudioExtras = {
  space: 'none',
  breathing: { pattern: 'off', pulse: true, cues: false, haptic: false, slowing: false },
  journey: { mode: 'steady', stages: [], wake: false },
  intervalBells: 0,
  cues: [],
  scene: null,
  guide: [],
  mantra: { text: '', every: 0, source: 'spoken', mala: false },
  living: false,
  brainwaveJourney: false,
};

const clampNumber = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const cleanText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

const STYLE_IDS = MUSIC_STYLES.map((style) => style.id);

/** Extras read from storage, a preset or a shared recipe, with anything unusable put right. */
export function cleanExtras(raw: unknown): StudioExtras {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof StudioExtras, unknown>>;
  const breathing = (value.breathing ?? {}) as Partial<BreathingSettings>;
  const journey = (value.journey ?? {}) as Partial<Journey>;
  const mantra = (value.mantra ?? {}) as Partial<MantraSettings>;

  const stages = (Array.isArray(journey.stages) ? journey.stages : []).slice(0, MAX_STAGES).flatMap((item): JourneyStage[] => {
    const stage = item as Partial<JourneyStage> | null;
    if (!stage || typeof stage.id !== 'string') return [];
    const levels: Record<string, number> = {};
    for (const [sound, level] of Object.entries(stage.levels ?? {})) {
      if (typeof level === 'number' && Number.isFinite(level)) levels[sound] = Math.min(1, Math.max(0, level));
    }
    const music = stage.music && typeof stage.music === 'object' ? stage.music : undefined;
    return [
      {
        id: stage.id,
        name: cleanText(stage.name, 24) || 'Stage',
        minutes: Math.round(clampNumber(stage.minutes, 1, 240, 5)),
        levels,
        ...(music
          ? {
              music: {
                ...(STYLE_IDS.includes(music.style as MusicStyle) ? { style: music.style as MusicStyle } : {}),
                ...(['very-slow', 'slow', 'flowing'].includes(music.pace as string) ? { pace: music.pace } : {}),
                ...(['none', 'delta', 'theta', 'alpha'].includes(music.brainwave as string) ? { brainwave: music.brainwave } : {}),
              },
            }
          : {}),
      },
    ];
  });

  const cues = (Array.isArray(value.cues) ? value.cues : []).slice(0, MAX_CUES).flatMap((item): VoiceCue[] => {
    const cue = item as Partial<VoiceCue> | null;
    if (!cue || typeof cue.id !== 'string') return [];
    const kind = cue.kind === 'recording' ? 'recording' : 'spoken';
    const text = cleanText(cue.text, MAX_CUE_TEXT);
    if (kind === 'spoken' && !text) return [];
    if (kind === 'recording' && typeof cue.clipId !== 'string') return [];
    return [
      {
        id: cue.id,
        kind,
        text: text || 'My recording',
        ...(kind === 'recording' ? { clipId: cue.clipId } : {}),
        at: oneOf<CueTime>(['start', 'middle', 'end'], cue.at, 'start'),
      },
    ];
  });

  return {
    space: oneOf<StudioSpace>(['none', 'room', 'temple', 'open-air'], value.space, 'none'),
    breathing: {
      pattern: oneOf<BreathPatternId>(
        BREATH_PATTERNS.map((item) => item.id),
        breathing.pattern,
        'off',
      ),
      pulse: typeof breathing.pulse === 'boolean' ? breathing.pulse : true,
      cues: breathing.cues === true,
      haptic: breathing.haptic === true,
      slowing: breathing.slowing === true,
    },
    journey: {
      mode: oneOf<JourneyMode>(['steady', 'arc', 'stages'], journey.mode, 'steady'),
      stages,
      wake: journey.wake === true,
    },
    intervalBells: oneOf<number>(INTERVAL_BELL_OPTIONS, value.intervalBells, 0),
    cues,
    scene: (SCENE_KEYS as readonly string[]).includes(value.scene as string) ? (value.scene as PhotoKey) : null,
    guide: (Array.isArray(value.guide) ? value.guide : []).slice(0, MAX_GUIDE_BLOCKS).flatMap((item): GuideBlock[] => {
      const block = item as Partial<GuideBlock> | null;
      if (!block || typeof block.id !== 'string' || !GUIDE_BLOCKS.some((info) => info.type === block.type)) return [];
      return [{ id: block.id, type: block.type as GuideBlockType, minutes: Math.round(clampNumber(block.minutes, 1, 60, 3)) }];
    }),
    mantra: {
      text: cleanText(mantra.text, 80),
      every: oneOf<number>(MANTRA_EVERY, mantra.every, 0),
      source: mantra.source === 'recording' && typeof mantra.clipId === 'string' ? 'recording' : 'spoken',
      ...(mantra.source === 'recording' && typeof mantra.clipId === 'string' ? { clipId: mantra.clipId } : {}),
      mala: mantra.mala === true,
    },
    living: value.living === true,
    brainwaveJourney: value.brainwaveJourney === true,
  };
}

/** Recordings live on one phone, so a recipe sent to someone else leaves them out. */
export function shareableExtras(extras: StudioExtras): StudioExtras {
  const mantra = extras.mantra.source === 'recording' ? { ...extras.mantra, source: 'spoken' as const, clipId: undefined, every: extras.mantra.text ? extras.mantra.every : 0 } : extras.mantra;
  return { ...extras, cues: extras.cues.filter((cue) => cue.kind === 'spoken'), mantra: cleanMantra(mantra) };
}

function cleanMantra(mantra: MantraSettings): MantraSettings {
  const { clipId, ...rest } = mantra;
  return clipId ? mantra : rest;
}
