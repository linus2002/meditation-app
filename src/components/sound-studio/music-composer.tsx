'use client';

import * as React from 'react';
import { ChevronDown, Delete, Headphones, Music, Pause, Play, RefreshCw, Shuffle, SlidersHorizontal, X } from 'lucide-react';

import { chipClass as sharedChipClass } from '@/components/shared/chip';
import { GradientButton } from '@/components/shared/gradient-button';
import { SectionTitle } from '@/components/shared/section-title';
import { SoundMixerLayer } from '@/components/sound-studio/mixer-controls';
import { OptionRow } from '@/components/timer/option-row';
import { Sheet, SheetContent, SheetDescription, SheetHandle, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { MUSIC_SOUND_ID } from '@/data/sound-library';
import {
  BRAINWAVES,
  CHORD_CHOICES,
  CHORD_MOODS,
  cleanMusic,
  HEALING_TONES,
  LEAD_REGISTERS,
  NOTE_DENSITIES,
  MAX_MOTIF,
  MAX_PROGRESSION,
  musicPlan,
  PAD_VOICES,
  remix,
  RHYTHMS,
  WARMTHS,
  defaultMusic,
  MUSIC_KEYS,
  MUSIC_LEADS,
  MUSIC_PACES,
  MUSIC_STYLES,
  MUSIC_TUNINGS,
  surpriseMusic,
  type MusicSettings,
} from '@/lib/music-composer';
import { handleRovingKey } from '@/lib/roving';
import { musicBeyondSimple } from '@/lib/sound-studio-view';
import { cn } from '@/lib/utils';
import { useSoundStudio } from '@/providers/sound-studio-provider';

/**
 * The mixer's Music section: the reader's own meditation music, composed from
 * a few choices and played live under (or instead of) the other sounds.
 */
export function MusicSection({
  className,
  showPan = false,
  simple = false,
}: {
  className?: string;
  showPan?: boolean;
  /** The mixer's simple view: the composer opens with only its main choices showing. */
  simple?: boolean;
}) {
  const studio = useSoundStudio();
  const [open, setOpen] = React.useState(false);
  const layer = studio.draft.layers.find((item) => item.soundId === MUSIC_SOUND_ID);

  const compose = () => {
    if (!layer) studio.setMusic(defaultMusic());
    setOpen(true);
  };

  return (
    <section className={className} aria-labelledby="mixer-music">
      <SectionTitle id="mixer-music">Music</SectionTitle>
      {layer ? (
        <ul className="mt-3">
          <SoundMixerLayer
            layer={layer}
            showPan={showPan}
            extra={
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="mb-2 mt-0.5 flex w-full items-center justify-center gap-1.5 rounded-full bg-overlay/[0.06] py-2 text-caption font-medium text-ink transition-colors hover:bg-overlay/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                Change the music
              </button>
            }
          />
        </ul>
      ) : (
        <button
          type="button"
          onClick={compose}
          className="mt-3 flex w-full items-center gap-3.5 rounded-2xl bg-surface p-4 text-left transition-colors hover:bg-overlay/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ background: 'linear-gradient(135deg,#7C6FD6 0%,#1D9FDA 100%)' }}
          >
            <Music className="h-5 w-5" strokeWidth={1.7} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-medium leading-tight text-ink">Compose meditation music</span>
            <span className="mt-0.5 block text-label leading-snug text-ink-muted">
              Choose a style, key, tuning and lead instrument. It plays on for as long as you like and never repeats.
            </span>
          </span>
        </button>
      )}
      <ComposerSheet open={open} onOpenChange={setOpen} simple={simple} />
    </section>
  );
}

const styleButton = (active: boolean) =>
  cn(
    'w-full rounded-2xl p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
    active ? 'bg-aurora-blue-strong text-white' : 'bg-surface text-ink hover:bg-overlay/[0.08]',
  );

/**
 * The composer. Every choice applies at once, so with the mix playing the
 * music changes as you choose (a short cross-fade to the new piece).
 */
function ComposerSheet({
  open,
  onOpenChange,
  simple,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  simple: boolean;
}) {
  const studio = useSoundStudio();
  const layer = studio.draft.layers.find((item) => item.soundId === MUSIC_SOUND_ID);
  const music = cleanMusic(layer?.music);
  const set = (patch: Partial<MusicSettings>) => studio.setMusic({ ...music, ...patch });
  const sounding = studio.status === 'previewing' || studio.status === 'running';
  const inSession = studio.status === 'running' || studio.status === 'paused';
  // In the simple view the other options start folded away, unless this music already uses them.
  const [moreShown, setMoreShown] = React.useState(false);
  React.useEffect(() => {
    if (open) setMoreShown(!simple || musicBeyondSimple(music));
    // Decided as the sheet opens, not on every change made in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, simple]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] overflow-y-auto"
      >
        <SheetHandle />
        <SheetTitle>Compose your music</SheetTitle>
        <SheetDescription>
          {sounding
            ? 'Playing now: each change fades into the new piece.'
            : 'Pick a style to start from, then make it your own. Preview to hear it.'}
        </SheetDescription>

        <div role="radiogroup" aria-label="Style" className="mt-5 space-y-2">
          {MUSIC_STYLES.map((style, index) => {
            const active = music.style === style.id;
            const anyActive = MUSIC_STYLES.some((item) => item.id === music.style);
            return (
              <button
                key={style.id}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active || (!anyActive && index === 0) ? 0 : -1}
                onKeyDown={(event) =>
                  handleRovingKey(event, index, MUSIC_STYLES.length, (next) => {
                    const nextStyle = MUSIC_STYLES[next].id;
                    if (nextStyle !== music.style) studio.setMusic(defaultMusic(nextStyle));
                  })
                }
                // A new style brings its own key, tuning and lead, as a starting point.
                onClick={() => !active && studio.setMusic(defaultMusic(style.id))}
                className={styleButton(active)}
              >
                <span className="block text-body-sm font-medium leading-tight">{style.name}</span>
                <span className={cn('mt-0.5 block text-label leading-snug', active ? 'text-white' : 'text-ink-muted')}>
                  {style.description}
                </span>
              </button>
            );
          })}
        </div>

        <OptionRow
          label="Lead instrument"
          options={MUSIC_LEADS}
          value={music.lead}
          onChange={(lead) => set({ lead })}
          scroll
          className="mt-6"
        />
        <OptionRow label="Pace" options={MUSIC_PACES} value={music.pace} onChange={(pace) => set({ pace })} className="mt-5" />

        {moreShown ? (
          <div id="music-more">
            <OptionRow
              label="Key"
              options={MUSIC_KEYS.map((key) => ({ value: key, label: key === 'Bb' ? 'B♭' : key }))}
              value={music.key}
              onChange={(key) => set({ key })}
              className="mt-5"
            />
            <OptionRow
              label="Tuning"
              options={MUSIC_TUNINGS.map((tuning) => ({ value: tuning as number, label: `${tuning} Hz` }))}
              value={music.tuning}
              onChange={(tuning) => set({ tuning: tuning as MusicSettings['tuning'] })}
              className="mt-5"
            />
            <p className="mt-1.5 text-label leading-snug text-ink-faint">
              Quiet Hours is tuned to 432 Hz, a little lower and softer than standard 440 Hz.
            </p>
            <OptionRow
              label="Second instrument, answering the first"
              options={MUSIC_LEADS}
              value={music.lead2}
              onChange={(lead2) => set({ lead2 })}
              scroll
              className="mt-5"
            />
            <OptionRow
              label="Chords"
              options={CHORD_MOODS.map((item) => ({ value: item.value, label: item.label }))}
              value={music.mood}
              onChange={(mood) => set({ mood })}
              scroll
              className="mt-5"
            />
            <OptionRow
              label="Notes"
              options={NOTE_DENSITIES.map((item) => ({ value: item.value, label: item.label }))}
              value={music.density}
              onChange={(density) => set({ density })}
              className="mt-5"
            />
            <OptionRow
              label="Melody range"
              options={LEAD_REGISTERS.map((item) => ({ value: item.value, label: item.label }))}
              value={music.register}
              onChange={(register) => set({ register })}
              className="mt-5"
            />

            <div className="mt-5 flex items-start gap-3 rounded-2xl bg-surface p-4">
              <span className="min-w-0 flex-1">
                <label htmlFor="music-bass" className="block text-body-sm font-medium leading-tight text-ink">
                  Deep bass
                </label>
                <span id="music-bass-note" className="mt-1 block text-label leading-snug text-ink-muted">
                  A slow, warm bass under the chords.
                </span>
              </span>
              <Switch
                id="music-bass"
                checked={music.bass}
                onCheckedChange={(bass) => set({ bass })}
                aria-describedby="music-bass-note"
              />
            </div>

            <OptionRow
              label="Brainwave tone"
              options={BRAINWAVES.map((item) => ({
                value: item.value,
                label: item.note ? `${item.label} · ${item.note}` : item.label,
              }))}
              value={music.brainwave}
              onChange={(brainwave) => set({ brainwave })}
              scroll
              className="mt-5"
            />
            {music.brainwave !== 'none' ? (
              <p className="mt-1.5 flex items-start gap-1.5 text-label leading-snug text-ink-faint">
                <Headphones className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                A binaural tone: each ear hears a slightly different pitch, so it only works with headphones.
              </p>
            ) : null}
            <OptionRow
              label="Frequency tone"
              options={HEALING_TONES}
              value={music.tone}
              onChange={(tone) => set({ tone })}
              scroll
              className="mt-5"
            />
            <p className="mt-1.5 text-label leading-snug text-ink-faint">
              A soft, steady tone at a set frequency under the music, as in solfeggio meditation music.
            </p>

            <OptionRow
              label="Chords played on"
              options={PAD_VOICES}
              value={music.pad}
              onChange={(pad) => set({ pad })}
              scroll
              className="mt-5"
            />
            <OptionRow label="Tone" options={WARMTHS.map((item) => ({ value: item.value, label: item.label }))} value={music.warmth} onChange={(warmth) => set({ warmth })} className="mt-5" />
            <OptionRow label="Gentle rhythm" options={RHYTHMS} value={music.rhythm} onChange={(rhythm) => set({ rhythm })} scroll className="mt-5" />
            {music.rhythm !== 'none' ? (
              <p className="mt-1.5 text-label leading-snug text-ink-faint">A soft pulse at sixty beats a minute, about a resting heart.</p>
            ) : null}

            <ProgressionPicker music={music} onChange={set} />
            <MotifKeyboard music={music} onChange={set} />
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setMoreShown((shown) => !shown)}
          aria-expanded={moreShown}
          className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-full bg-overlay/[0.06] py-2.5 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          {moreShown ? 'Fewer music options' : 'More music options'}
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', moreShown && 'rotate-180')}
            strokeWidth={1.8}
            aria-hidden="true"
          />
        </button>

        <div className="mt-6 flex gap-2.5">
          <button
            type="button"
            onClick={() => studio.setMusic(remix(music))}
            className="flex h-12 shrink-0 items-center gap-1.5 rounded-full border border-overlay/20 px-4 text-caption font-medium text-ink transition-colors hover:border-overlay/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            New melody
          </button>
          <button
            type="button"
            onClick={() => studio.setMusic(surpriseMusic())}
            className="flex h-12 shrink-0 items-center gap-1.5 rounded-full border border-overlay/20 px-4 text-caption font-medium text-ink transition-colors hover:border-overlay/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <Shuffle className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Surprise
          </button>
          {!inSession ? (
            <button
              type="button"
              onClick={() => void studio.togglePreview()}
              className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border border-overlay/20 text-caption font-medium text-ink transition-colors hover:border-overlay/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              {sounding ? (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              )}
              {sounding ? 'Stop preview' : 'Preview'}
            </button>
          ) : null}
        </div>
        <GradientButton onClick={() => onOpenChange(false)} className="mt-3 h-12 w-full">
          Done
        </GradientButton>
      </SheetContent>
    </Sheet>
  );
}

/** The shared chip look (components/shared/chip), one size across the app. */
const chipClass = (active = false) => sharedChipClass(active);

/** The reader's own chords, picked by how they feel, played in the order chosen. */
function ProgressionPicker({ music, onChange }: { music: MusicSettings; onChange: (patch: Partial<MusicSettings>) => void }) {
  const progression = music.progression;
  const add = (value: MusicSettings['progression'][number]) => {
    if (progression.length < MAX_PROGRESSION) onChange({ progression: [...progression, value] });
  };
  return (
    <div className="mt-6">
      <p className="text-label leading-none text-ink-muted">Your own chords</p>
      <p className="mt-1.5 text-label leading-snug text-ink-faint">
        Pick 2 to {MAX_PROGRESSION}, in the order you’d like them. They replace the style’s chords.
      </p>
      <ol aria-label="Your chords, in order" className="mt-2.5 flex min-h-10 flex-wrap items-center gap-1.5 rounded-2xl bg-surface p-2">
        {progression.length === 0 ? (
          <li className="px-1.5 text-label text-ink-faint">Using the style’s chords</li>
        ) : (
          progression.map((value, index) => {
            const choice = CHORD_CHOICES.find((item) => item.value === value)!;
            return (
              <li key={`${value}-${index}`}>
                <button
                  type="button"
                  onClick={() => onChange({ progression: progression.filter((_, i) => i !== index) })}
                  aria-label={`Remove ${choice.label}, chord ${index + 1}`}
                  className={cn(sharedChipClass(true), 'px-3')}
                >
                  {choice.label}
                  <X className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                </button>
              </li>
            );
          })
        )}
      </ol>
      {progression.length === 1 ? (
        <p className="mt-1.5 text-label text-ink-faint">Add at least one more chord to hear your own.</p>
      ) : null}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {CHORD_CHOICES.map((choice) => (
          <button
            key={choice.value}
            type="button"
            onClick={() => add(choice.value)}
            disabled={progression.length >= MAX_PROGRESSION}
            title={choice.feel}
            aria-label={`Add ${choice.label}: ${choice.feel}`}
            className={cn(chipClass(), 'disabled:opacity-40')}
          >
            + {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Seven keys from the music's own scale, so no note can be wrong. Tapping
 * plays a note and adds it to a short phrase, which the piece then returns to.
 */
function MotifKeyboard({ music, onChange }: { music: MusicSettings; onChange: (patch: Partial<MusicSettings>) => void }) {
  const { playAlong } = useSoundStudio();
  const frequencies = React.useMemo(
    () => musicPlan({ ...music, motif: [0, 1, 2, 3, 4, 5, 6] }).motif,
    // Only what changes the notes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [music.style, music.key, music.tuning, music.mood, music.register, music.progression.join()],
  );
  const lead = music.lead === 'none' ? 'bells' : music.lead;
  // Tapped here first, and only given to the music when it's ready: every
  // change to the music builds a new piece, which would restart it per note.
  const [phrase, setPhrase] = React.useState<number[]>(music.motif);
  const saved = phrase.join() === music.motif.join();
  const tap = (step: number) => {
    playAlong(lead, frequencies[step]);
    setPhrase((current) => (current.length < MAX_MOTIF ? [...current, step] : current));
  };
  return (
    <div className="mt-6">
      <p className="text-label leading-none text-ink-muted">Your melody</p>
      <p className="mt-1.5 text-label leading-snug text-ink-faint">
        Tap up to {MAX_MOTIF} notes. The music comes back to your phrase every few chords.
      </p>
      <div role="group" aria-label="Notes" className="mt-3 grid grid-cols-7 gap-1.5">
        {frequencies.map((frequency, step) => (
          <button
            key={step}
            type="button"
            onClick={() => tap(step)}
            aria-label={`Note ${step + 1}`}
            className="flex h-16 items-end justify-center rounded-xl pb-2 text-label font-medium text-white transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            style={{ background: `linear-gradient(180deg, hsl(${195 - step * 14} 70% 52%) 0%, hsl(${195 - step * 14} 60% 38%) 100%)` }}
          >
            {step + 1}
          </button>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <p className="min-w-0 flex-1 text-label text-ink-soft" aria-live="polite">
          {phrase.length > 0 ? `Your phrase: ${phrase.map((step) => step + 1).join(' · ')}` : 'No phrase yet'}
          {phrase.length > 0 && saved ? ' · in the music' : ''}
        </p>
        {phrase.length > 0 ? (
          <>
            <button
              type="button"
              onClick={() => phrase.forEach((step, i) => window.setTimeout(() => playAlong(lead, frequencies[step]), i * 600))}
              className={chipClass()}
            >
              Hear it
            </button>
            <button type="button" onClick={() => setPhrase(phrase.slice(0, -1))} aria-label="Remove the last note" className={chipClass()}>
              <Delete className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
            <button type="button" onClick={() => setPhrase([])} className={chipClass()}>
              Clear
            </button>
          </>
        ) : null}
      </div>
      {!saved ? (
        <button
          type="button"
          onClick={() => onChange({ motif: phrase })}
          className="mt-2.5 w-full rounded-full bg-aurora-blue-strong py-2.5 text-caption font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          {phrase.length > 0 ? 'Use this phrase in the music' : 'Take the phrase out of the music'}
        </button>
      ) : null}
    </div>
  );
}
