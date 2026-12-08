'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AudioLines, ChevronRight, Plus } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { SectionTitle } from '@/components/shared/section-title';
import { GradientButton } from '@/components/shared/gradient-button';
import { SkeletonList } from '@/components/shared/skeleton';
import {
  MasterAudioControls,
  PlaybackSettingsPanel,
  SessionDurationPicker,
  SoundMixerLayer,
} from '@/components/sound-studio/mixer-controls';
import { BeforeMood } from '@/components/mood/session-mood';
import {
  BreathingPanel,
  GuidePanel,
  JourneyPanel,
  MantraPanel,
  SpacePanel,
  StageBanner,
  VoicePanel,
} from '@/components/sound-studio/extras-panels';
import { MusicSection } from '@/components/sound-studio/music-composer';
import { ShareSheet } from '@/components/sound-studio/share-sheet';
import { SaveSoundscapeDialog } from '@/components/sound-studio/save-dialog';
import { SoundLibrary } from '@/components/sound-studio/sound-library';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { getTemplate } from '@/data/meditation-templates';
import { JOURNEY_DAYS } from '@/data/sound-journey';
import { getStudioPreset, presetDraft } from '@/data/sound-collections';
import { useRequireAccount } from '@/hooks/use-account';
import { useMixerMode } from '@/hooks/use-mixer-mode';
import { useSoundscapes } from '@/hooks/use-soundscapes';
import { toDateKey } from '@/lib/date';
import { formatClock } from '@/lib/format';
import { dailySoundscape, decodeRecipe } from '@/lib/sound-studio-picks';
import { advancedInUse, listSections, type MixerMode } from '@/lib/sound-studio-view';
import { cn } from '@/lib/utils';
import {
  draftFromRecent,
  draftFromSoundscape,
  emptyDraft,
  hasChanges,
  isMusicLayer,
  MAX_LAYERS,
  studioRecordId,
  type SoundscapeDraft,
} from '@/lib/sound-studio';
import { useSoundStudio } from '@/providers/sound-studio-provider';

/** Quick starts offered in an empty mixer. */
const STARTERS = ['gentle-rain', 'ocean', 'forest', 'piano', 'singing-bowls', 'brown-noise'];

/**
 * The mixer: what is in the soundscape, at what level, for how long.
 *
 * /soundscape-mixer edits whatever is loaded. `?id=` opens a saved one,
 * `?preset=` a featured one, `?recent=` something played lately, and
 * `?new=1` an empty one; the last three then drop back to the plain address,
 * so returning here (Back, the mini player) never throws away the edits.
 */
export function MixerView() {
  const router = useRouter();
  const params = useSearchParams();
  const studio = useSoundStudio();
  const store = useSoundscapes();
  const requireAccount = useRequireAccount();
  const [libraryOpen, setLibraryOpen] = React.useState(false);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [missing, setMissing] = React.useState(false);

  const id = params.get('id');
  const preset = params.get('preset');
  const recent = params.get('recent');
  const fresh = params.get('new') === '1';
  const daily = params.get('daily') === '1';
  const last = params.get('last') === '1';
  const templateId = params.get('template');
  const journeyDay = params.get('journey');
  const recipe = params.get('recipe');
  const [badRecipe, setBadRecipe] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [showPlacement, setShowPlacement] = React.useState(false);
  const [mode, setMode] = useMixerMode();
  const simple = mode === 'simple';

  // Load what the address asks for, once the saved soundscapes have been read.
  const { loadDraft, draft } = studio;
  const handledRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!store.ready) return;
    const key = params.toString();
    if (handledRef.current === key) return;
    handledRef.current = key;
    setMissing(false);

    let next: SoundscapeDraft | null = null;
    if (id) {
      if (draft.savedId === id) return;
      const saved = store.get(id);
      if (!saved) {
        setMissing(true);
        return;
      }
      next = draftFromSoundscape(saved);
    } else if (preset) {
      const found = getStudioPreset(preset);
      if (found) next = presetDraft(found);
    } else if (recent) {
      const play = store.recent.find((item) => item.id === recent);
      if (play) next = draftFromRecent(play, play.soundscapeId ? store.get(play.soundscapeId) : undefined);
    } else if (daily) {
      next = dailySoundscape(toDateKey(new Date()));
    } else if (last) {
      const play = store.recent[0];
      if (play) next = draftFromRecent(play, play.soundscapeId ? store.get(play.soundscapeId) : undefined);
    } else if (templateId) {
      next = getTemplate(templateId)?.build() ?? null;
    } else if (journeyDay) {
      next = JOURNEY_DAYS.find((item) => String(item.day) === journeyDay)?.build() ?? null;
    } else if (recipe) {
      next = decodeRecipe(recipe);
      setBadRecipe(next === null);
    } else if (fresh) {
      next = emptyDraft();
    }

    if (next) loadDraft(next);
    if (!id && (preset || recent || fresh || daily || recipe || last || templateId || journeyDay)) {
      router.replace('/soundscape-mixer', { scroll: false });
    }
  }, [store, params, id, preset, recent, fresh, daily, recipe, last, templateId, journeyDay, draft.savedId, loadDraft, router]);

  if (!store.ready) {
    return (
      <div className="px-5 pt-24">
        <SkeletonList count={3} />
      </div>
    );
  }

  if (missing) {
    return (
      <div className="pb-6">
        <ScreenHeader title="Soundscape not found" fallbackHref="/sound-studio" />
        <p className="mt-6 px-5 text-center text-body-sm text-ink-muted">
          It may have been deleted.{' '}
          <Link href="/sound-studio" replace className="font-medium text-ink underline underline-offset-2">
            Back to Sound Studio
          </Link>
        </p>
      </div>
    );
  }

  const saved = draft.savedId ? store.get(draft.savedId) : undefined;
  const unsaved = hasChanges(draft, saved);
  const inSession = studio.status === 'running' || studio.status === 'paused';
  const full = draft.layers.length >= MAX_LAYERS;
  const music = draft.layers.some(isMusicLayer);
  const sounds = draft.layers.filter((layer) => !isMusicLayer(layer));
  const hiddenInUse = simple ? advancedInUse(draft) : [];

  const start = async () => {
    if (!requireAccount(() => void start())) return;
    if (await studio.startSession()) router.push('/soundscape-player');
  };

  return (
    <div className="pb-[calc(env(safe-area-inset-bottom,0px)+24px)]">
      <ScreenHeader
        eyebrow={saved ? (unsaved ? 'Unsaved changes' : 'Saved soundscape') : draft.layers.length ? 'Not saved yet' : 'Sound Studio'}
        title={draft.name.trim() || 'New soundscape'}
        fallbackHref="/sound-studio"
      />

      {inSession ? (
        <Link
          href="/soundscape-player"
          className="mx-5 mt-5 flex items-center gap-3 rounded-2xl bg-aurora-blue/15 px-4 py-3 text-body-sm text-ink transition-colors hover:bg-aurora-blue/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <AudioLines className="h-4 w-4 shrink-0 text-aurora-blue" strokeWidth={1.8} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {studio.status === 'paused' ? 'Session paused' : 'In session'}
            {studio.remaining !== null ? ` · ${formatClock(studio.remaining)} left` : ` · ${formatClock(studio.elapsed)}`}
            <span className="block text-label text-ink-muted">Sound changes play now; length and fades apply next time.</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} aria-hidden="true" />
        </Link>
      ) : null}

      {studio.error ? (
        <p role="alert" className="mx-5 mt-4 rounded-xl bg-overlay/[0.06] px-3.5 py-2.5 text-caption leading-relaxed text-destructive">
          {studio.error}
        </p>
      ) : null}

      {badRecipe ? (
        <p role="alert" className="mx-5 mt-4 rounded-xl bg-overlay/[0.06] px-3.5 py-2.5 text-caption leading-relaxed text-destructive">
          That shared soundscape couldn’t be opened. The link may be incomplete: ask for it to be sent again.
        </p>
      ) : null}

      {!studio.supported ? (
        <p className="mx-5 mt-4 rounded-xl bg-overlay/[0.06] px-3.5 py-2.5 text-caption leading-relaxed text-ink-muted">
          This browser doesn’t support the Web Audio API, so the mixer can’t play here. You can still build and save soundscapes.
        </p>
      ) : null}

      <MixerModeSwitch mode={mode} onChange={setMode} className="mx-5 mt-5" />

      <MasterAudioControls className="mx-5 mt-4" />

      <StageBanner className="sticky top-2 z-10 mx-5 mt-4 shadow-tile" />

      <MusicSection className="mt-7 px-5" showPan={showPlacement && !simple} simple={simple} />

      <section className="mt-7 px-5" aria-labelledby="mixer-sounds">
        <div className="flex items-center justify-between">
          <h2 id="mixer-sounds" className="text-[0.9375rem] font-semibold leading-none text-ink-soft">
            Sounds
          </h2>
          {sounds.length > 0 && !full ? (
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="tap-target flex items-center gap-1 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Add sounds
            </button>
          ) : null}
        </div>

        {sounds.length === 0 && music ? (
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-dashed border-overlay/20 p-4 text-left text-caption leading-relaxed text-ink-muted transition-colors hover:border-overlay/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            Add rain, a river or other sounds under the music, or leave it as music alone.
          </button>
        ) : sounds.length === 0 ? (
          <div className="mt-3 flex flex-col items-center rounded-card bg-surface px-5 py-7 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-overlay/[0.06]">
              <AudioLines className="h-6 w-6 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p className="mt-4 text-[0.9375rem] font-medium text-ink">Start with a sound</p>
            <p className="mt-1.5 max-w-[270px] text-caption leading-relaxed text-ink-muted">
              Layer up to {MAX_LAYERS} sounds and set each one’s level. You’ll hear every change as you make it.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {STARTERS.map((soundId) => (
                <StarterChip key={soundId} soundId={soundId} />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className="solid-button mt-5 flex h-11 items-center gap-1.5 rounded-full px-5 text-caption font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Browse all sounds
            </button>
          </div>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {sounds.map((layer) => (
              <SoundMixerLayer key={layer.soundId} layer={layer} showPan={showPlacement && !simple} />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8 px-5" aria-label="Length">
        <SectionTitle>Length</SectionTitle>
        <SessionDurationPicker className="mt-4" />
      </section>

      {simple ? (
        <SimpleModeNote inUse={hiddenInUse} onShowAll={() => setMode('advanced')} className="mx-5 mt-8" />
      ) : (
        <>
          <section className="mt-8 px-5" aria-label="Guided meditation">
            <SectionTitle>Guided meditation</SectionTitle>
            <GuidePanel className="mt-4" />
          </section>

          <section className="mt-8 px-5" aria-label="Playback">
            <SectionTitle>Playback</SectionTitle>
            <PlaybackSettingsPanel className="mt-4" />
          </section>

          <section className="mt-8 px-5" aria-label="Journey">
            <SectionTitle>Journey</SectionTitle>
            <JourneyPanel className="mt-4" />
          </section>

          <section className="mt-8 px-5" aria-label="Breathing">
            <SectionTitle>Breathing</SectionTitle>
            <BreathingPanel className="mt-4" />
          </section>

          <section className="mt-8 px-5" aria-label="Bells and words">
            <SectionTitle>Bells and words</SectionTitle>
            <VoicePanel className="mt-4" />
          </section>

          <section className="mt-8 px-5" aria-label="Mantra and mala">
            <SectionTitle>Mantra and mala</SectionTitle>
            <MantraPanel className="mt-4" />
          </section>

          <section className="mt-8 px-5" aria-label="Room and scene">
            <SectionTitle>Room and scene</SectionTitle>
            <SpacePanel className="mt-4" showPlacement={showPlacement} onShowPlacement={setShowPlacement} />
          </section>
        </>
      )}

      {!inSession && draft.layers.length > 0 ? (
        <BeforeMood pairId={studio.nextMoodPairId} meditationId={studioRecordId(draft.savedId)} className="mx-5 mt-8" />
      ) : null}

      <div className="mt-6 flex gap-2.5 px-5">
        <button
          type="button"
          onClick={() => setSaveOpen(true)}
          disabled={draft.layers.length === 0 || (saved !== undefined && !unsaved)}
          className="h-[clamp(52px,7.2vh,58px)] shrink-0 rounded-full border border-overlay/20 px-6 text-[0.9375rem] font-medium text-ink transition-colors hover:border-overlay/40 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          {saved && !unsaved ? 'Saved' : 'Save'}
        </button>
        {inSession ? (
          <GradientButton onClick={() => router.push('/soundscape-player')} className="h-[clamp(52px,7.2vh,58px)] flex-1">
            Open session
          </GradientButton>
        ) : (
          <GradientButton
            onClick={() => void start()}
            disabled={draft.layers.length === 0}
            className="h-[clamp(52px,7.2vh,58px)] flex-1"
          >
            Start session
          </GradientButton>
        )}
      </div>

      {draft.layers.length > 0 ? (
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="mx-auto mt-3 block rounded-full px-4 py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          Share this soundscape
        </button>
      ) : null}

      <ShareSheet open={shareOpen} onOpenChange={setShareOpen} draft={draft} />

      <Sheet open={libraryOpen} onOpenChange={setLibraryOpen}>
        <SheetContent
          side="bottom"
          className="mx-auto h-[88dvh] max-w-[430px] overflow-y-auto border-none bg-canvas px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 text-ink"
        >
          <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
          <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">Add sounds</SheetTitle>
          <SheetDescription className="mt-1 text-caption leading-relaxed text-ink-muted">
            {draft.layers.length} of {MAX_LAYERS} chosen. Tap play to hear one first.
          </SheetDescription>
          <SoundLibrary className="mt-4" />
        </SheetContent>
      </Sheet>

      <SaveSoundscapeDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        draft={draft}
        onSaved={(soundscape, name, description) =>
          studio.setDetails({ name, description, savedId: soundscape.id })
        }
      />
    </div>
  );
}

function StarterChip({ soundId }: { soundId: string }) {
  const { addSound } = useSoundStudio();
  const label = {
    'gentle-rain': 'Rain',
    ocean: 'Ocean',
    forest: 'Forest',
    piano: 'Piano',
    'singing-bowls': 'Singing bowl',
    'brown-noise': 'Brown noise',
  }[soundId];
  return (
    <button
      type="button"
      onClick={() => addSound(soundId)}
      className="flex items-center gap-1 rounded-full bg-overlay/[0.06] px-3.5 py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
    >
      <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      {label}
    </button>
  );
}

const MODES: { value: MixerMode; label: string }[] = [
  { value: 'simple', label: 'Simple' },
  { value: 'advanced', label: 'All settings' },
];

/** Simple shows the music, the sounds and the length; All settings, everything. */
function MixerModeSwitch({
  mode,
  onChange,
  className,
}: {
  mode: MixerMode;
  onChange: (mode: MixerMode) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label="Mixer view" className={cn('flex gap-1 rounded-full bg-overlay/[0.06] p-1', className)}>
      {MODES.map((option) => {
        const active = mode === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'h-9 flex-1 rounded-full text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
              active ? 'bg-aurora-blue text-white' : 'text-ink-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Where simple mode leaves off. Hidden settings still play, so a soundscape
 * that uses them says which, rather than sound different for no visible reason.
 */
function SimpleModeNote({
  inUse,
  onShowAll,
  className,
}: {
  inUse: string[];
  onShowAll: () => void;
  className?: string;
}) {
  return (
    <div className={cn('rounded-2xl bg-surface p-4', className)}>
      <p className="text-caption leading-relaxed text-ink-muted">
        {inUse.length > 0
          ? `This soundscape also uses ${listSections(inUse)}. ${inUse.length === 1 ? 'It plays' : 'They play'} as set; open All settings to change ${inUse.length === 1 ? 'it' : 'them'}.`
          : 'Fades, breathing, a guided voice, bells, a journey that changes over time and more are in All settings.'}
      </p>
      <button
        type="button"
        onClick={onShowAll}
        className="mt-2.5 flex items-center gap-1 text-caption font-medium text-ink transition-colors hover:text-aurora-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
      >
        Show all settings
        <ChevronRight className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  );
}
