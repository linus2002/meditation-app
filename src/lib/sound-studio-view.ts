import { defaultMusic, type MusicSettings } from '@/lib/music-composer';
import { DEFAULT_SETTINGS, type SoundscapeDraft } from '@/lib/sound-studio';

/**
 * The mixer's two views. Simple shows the music, the sounds and how long it
 * plays; All settings adds everything else. Hiding a section never switches
 * it off, so simple mode names what a soundscape still uses (`advancedInUse`)
 * rather than leave the reader wondering why it sounds as it does.
 */
export type MixerMode = 'simple' | 'advanced';

/** The sections simple mode hides, by the titles the mixer shows them under. */
export type AdvancedSection =
  | 'Guided meditation'
  | 'Playback'
  | 'Journey'
  | 'Breathing'
  | 'Bells and words'
  | 'Mantra and mala'
  | 'Room and scene';

/** The hidden sections this soundscape actually uses, in the mixer's order. */
export function advancedInUse(draft: Pick<SoundscapeDraft, 'layers' | 'settings' | 'extras'>): AdvancedSection[] {
  const { extras, settings } = draft;
  const used: AdvancedSection[] = [];
  if (extras.guide.length > 0) used.push('Guided meditation');
  // The sleep timer brings its own fades, so only a change from what the mode starts with counts.
  if (
    settings.mode === 'timed' &&
    (settings.fadeInSeconds !== DEFAULT_SETTINGS.fadeInSeconds ||
      settings.fadeOutSeconds !== DEFAULT_SETTINGS.fadeOutSeconds ||
      settings.autoStop !== DEFAULT_SETTINGS.autoStop ||
      settings.endBell !== DEFAULT_SETTINGS.endBell)
  ) {
    used.push('Playback');
  }
  if (extras.journey.mode !== 'steady' || extras.journey.wake || extras.living || extras.brainwaveJourney) {
    used.push('Journey');
  }
  if (extras.breathing.pattern !== 'off') used.push('Breathing');
  if (extras.intervalBells > 0 || extras.cues.length > 0) used.push('Bells and words');
  if (extras.mantra.every > 0 || extras.mantra.mala) used.push('Mantra and mala');
  if (extras.space !== 'none' || extras.scene !== null || draft.layers.some((layer) => (layer.pan ?? 0) !== 0)) {
    used.push('Room and scene');
  }
  return used;
}

/** "Journey", "Journey and Breathing", "Journey, Breathing and Room and scene". */
export function listSections(sections: readonly string[]): string {
  if (sections.length <= 1) return sections[0] ?? '';
  return `${sections.slice(0, -1).join(', ')} and ${sections[sections.length - 1]}`;
}

/**
 * True when the music uses anything beyond the composer's simple choices
 * (style, lead instrument and pace), so its other options open already shown.
 */
export function musicBeyondSimple(music: MusicSettings): boolean {
  const base = defaultMusic(music.style);
  return (
    music.key !== base.key ||
    music.tuning !== base.tuning ||
    music.bass !== base.bass ||
    music.brainwave !== base.brainwave ||
    music.mood !== base.mood ||
    music.lead2 !== base.lead2 ||
    music.density !== base.density ||
    music.register !== base.register ||
    music.tone !== base.tone ||
    music.pad !== base.pad ||
    music.warmth !== base.warmth ||
    music.rhythm !== base.rhythm ||
    music.progression.length > 0 ||
    music.motif.length > 0
  );
}

export function parseMixerMode(raw: string | null): MixerMode {
  return raw === 'advanced' ? 'advanced' : 'simple';
}
