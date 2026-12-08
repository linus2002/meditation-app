'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarPlus,
  ChevronDown,
  Copy,
  Heart,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { useUndo } from '@/components/layout/undo-toast';
import { SectionTitle } from '@/components/shared/section-title';
import { AssistantSheet } from '@/components/sound-studio/assistant-sheet';
import { OpenSharedSheet } from '@/components/sound-studio/share-sheet';
import { RenameSoundscapeDialog } from '@/components/sound-studio/save-dialog';
import { CardFigureArt, SoundscapeArt, SoundscapePhoto } from '@/components/sound-studio/sound-art';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  getStudioPreset,
  presetDraft,
  recommendedPresetIds,
  STUDIO_COLLECTIONS,
  TEAM_PRESETS,
} from '@/data/sound-collections';
import { moodLevels } from '@/data/moods';
import { MEDITATION_TEMPLATES } from '@/data/meditation-templates';
import { JOURNEY_DAYS, openJourneyDay } from '@/data/sound-journey';
import { useApp } from '@/providers/app-provider';
import { useRequireAccount } from '@/hooks/use-account';
import { useSoundscapes } from '@/hooks/use-soundscapes';
import { toDateKey } from '@/lib/date';
import { formatClock } from '@/lib/format';
import { dailySoundscape, madeForYou, MIN_NIGHTS_LOGGED, sleepFindings } from '@/lib/sound-studio-picks';
import { exploreFilters, type ExploreItem } from '@/lib/sound-studio-explore';
import { assignCardStyles, CARD_STYLES, soundscapeCardStyle, type CardStyle } from '@/lib/sound-studio-art';
import {
  draftFromRecent,
  draftFromSoundscape,
  durationLabel,
  layersSummary,
  type RecentPlay,
  type Soundscape,
  type SoundscapeDraft,
} from '@/lib/sound-studio';
import { cn } from '@/lib/utils';
import { useSoundStudio } from '@/providers/sound-studio-provider';

const playButton =
  'play-button flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

/** A soundscape for each mood on the check-in: gentlest when it's hardest. */
const MOOD_PRESETS: Record<number, string> = {
  1: 'ocean-meditation',
  2: 'still-water-432',
  3: 'forest-mindfulness',
  4: 'riverside-calm',
  5: 'morning-peace',
};
const MOOD_REASONS: Record<number, string> = {
  1: 'Slow swells to lean on. Go gently.',
  2: 'Soft tones to settle into',
  3: 'Somewhere green for a while',
  4: 'Calm water to stay with the good',
  5: 'Something bright to match',
};

/** "Today", "Yesterday" or a short date. */
function whenLabel(timestamp: number): string {
  const day = new Date(timestamp);
  const today = new Date();
  const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(day)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Sound Studio's front page: what's playing, the reader's own soundscapes,
 * what they played lately, and ready-made ones to start from.
 */
export function StudioHome() {
  const router = useRouter();
  const studio = useSoundStudio();
  const store = useSoundscapes();
  const requireAccount = useRequireAccount();
  const offerUndo = useUndo();
  const [assistantOpen, setAssistantOpen] = React.useState(false);
  const [renaming, setRenaming] = React.useState<Soundscape | null>(null);
  const [onlyFavorites, setOnlyFavorites] = React.useState(false);

  // The hour decides what is recommended; read on the client, as pages are prerendered.
  const [hour, setHour] = React.useState<number | null>(null);
  const [today, setToday] = React.useState<string | null>(null);
  React.useEffect(() => {
    setHour(new Date().getHours());
    setToday(toDateKey(new Date()));
  }, []);
  const [openShared, setOpenShared] = React.useState(false);
  const [mood, setMood] = React.useState<number | null>(null);
  const daily = React.useMemo(() => (today ? dailySoundscape(today) : null), [today]);
  const forYou = React.useMemo(
    () => (store.ready && hour !== null ? madeForYou(store.recent, store.soundscapes, new Date()) : []),
    [store.ready, store.recent, store.soundscapes, hour],
  );

  /** Plays straight away, then opens the session screen. */
  const playNow = async (draft: SoundscapeDraft) => {
    if (!requireAccount(() => void playNow(draft))) return;
    if (await studio.startSession(draft)) router.push('/soundscape-player');
  };

  const create = () => {
    if (!requireAccount(create)) return;
    router.push('/soundscape-mixer?new=1');
  };

  const removeSoundscape = (soundscape: Soundscape) => {
    const index = store.soundscapes.findIndex((item) => item.id === soundscape.id);
    store.remove(soundscape.id);
    offerUndo({ message: `${soundscape.name} deleted`, undo: () => store.restore(soundscape, index) });
  };

  const favorites = store.soundscapes.filter((item) => item.favorite);
  const shown = onlyFavorites ? favorites : store.soundscapes;

  return (
    <div className="pb-6">
      <ScreenHeader eyebrow="Make your own" title="Sound Studio" fallbackHref="/home" />

      <p className="mx-auto mt-3 max-w-[330px] px-5 text-center text-caption leading-relaxed text-ink-muted">
        Layer rain, water, wind and gentle instruments into the atmosphere that feels like peace to you.
      </p>

      <NowPlaying />

      {daily ? (
        <TodayCard
          daily={daily}
          mood={mood}
          onMood={setMood}
          onPlay={(draft) => void playNow(draft)}
        />
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2.5 px-5">
        <button
          type="button"
          onClick={create}
          className="flex items-center gap-3 rounded-tile bg-action-pill p-3.5 text-left text-white shadow-pill transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
            <Plus className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-caption font-medium leading-tight">Create new</span>
            <span className="mt-0.5 block text-label leading-snug text-white/85">Mix your own</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => requireAccount(() => setAssistantOpen(true)) && setAssistantOpen(true)}
          className="flex items-center gap-3 rounded-tile bg-surface p-3.5 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-overlay/[0.08] text-ink">
            <Sparkles className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-caption font-medium leading-tight text-ink">Describe it</span>
            <span className="mt-0.5 block text-label leading-snug text-ink-muted">Say what you’d like</span>
          </span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => requireAccount(() => setOpenShared(true)) && setOpenShared(true)}
        className="mx-auto mt-1.5 block rounded-full px-4 py-2 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
      >
        Open a shared soundscape
      </button>

      {store.ready && store.soundscapes.length > 0 ? (
        <section className="mt-8 px-5" aria-labelledby="my-soundscapes">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="my-soundscapes" className="text-[0.9375rem] font-semibold leading-none text-ink-soft">
              My soundscapes
            </h2>
            {favorites.length > 0 ? (
              <button
                type="button"
                aria-pressed={onlyFavorites}
                onClick={() => setOnlyFavorites((current) => !current)}
                className={cn(
                  'tap-target flex items-center gap-1 rounded-full px-3 py-1 text-caption font-medium transition-colors',
                  onlyFavorites ? 'bg-aurora-blue text-white' : 'text-ink-muted hover:text-ink',
                )}
              >
                <Heart className={cn('h-3.5 w-3.5', onlyFavorites && 'fill-current')} strokeWidth={2} aria-hidden="true" />
                Favorites
              </button>
            ) : null}
          </div>

          <ul className="mt-3 space-y-2.5">
            {shown.map((soundscape) => (
              <SavedSoundscapeRow
                key={soundscape.id}
                soundscape={soundscape}
                onPlay={() => void playNow(draftFromSoundscape(soundscape))}
                onEdit={() => router.push(`/soundscape-mixer?id=${soundscape.id}`)}
                onDuplicate={() => store.duplicate(soundscape.id)}
                onRename={() => setRenaming(soundscape)}
                onDelete={() => removeSoundscape(soundscape)}
                onFavorite={() => store.toggleFavorite(soundscape.id)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {forYou.length > 0 ? (
        <section className="mt-8" aria-label="Made for you">
          <SectionTitle className="px-5">Made for you</SectionTitle>
          <ul className="rail mt-3 flex gap-2.5 overflow-x-auto px-5 pb-1">
            {forYou.flatMap((pick) => {
              const soundscape = pick.kind === 'saved' ? store.get(pick.id) : undefined;
              const preset = pick.kind === 'preset' ? getStudioPreset(pick.id) : undefined;
              const draft = soundscape ? draftFromSoundscape(soundscape) : preset ? presetDraft(preset) : null;
              if (!draft) return [];
              return [
                <li key={`${pick.kind}-${pick.id}`} className="w-[220px] shrink-0">
                  <div className="flex h-full items-center gap-3 rounded-tile bg-surface p-3">
                    <Link
                      href={soundscape ? `/soundscape-mixer?id=${soundscape.id}` : `/soundscape-mixer?preset=${pick.id}`}
                      className="flex min-w-0 flex-1 items-center gap-2.5"
                    >
                      <SoundscapeArt layers={draft.layers} className="h-10 w-10 rounded-lg" iconClassName="h-4 w-4" icons={1} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-caption font-medium leading-tight text-ink">{draft.name}</span>
                        <span className="mt-0.5 line-clamp-2 block text-label leading-tight text-ink-muted">{pick.reason}</span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => void playNow(draft)}
                      aria-label={`Play ${draft.name}`}
                      className="tap-target flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-overlay/[0.08] text-ink"
                    >
                      <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                    </button>
                  </div>
                </li>,
              ];
            })}
          </ul>
        </section>
      ) : null}

      {store.recent.length > 0 ? (
        <section className="mt-8" aria-labelledby="recently-played">
          <div className="flex items-baseline justify-between px-5">
            <h2 id="recently-played" className="text-[0.9375rem] font-semibold leading-none text-ink-soft">
              Recently played
            </h2>
            <button
              type="button"
              onClick={store.clearRecent}
              className="tap-target text-caption font-medium text-ink-muted transition-colors hover:text-ink"
            >
              Clear
            </button>
          </div>
          <ul className="rail mt-3 flex gap-2.5 overflow-x-auto px-5 pb-1">
            {store.recent.slice(0, 10).map((play) => (
              <RecentCard
                key={play.id}
                play={play}
                onPlay={() =>
                  void playNow(draftFromRecent(play, play.soundscapeId ? store.get(play.soundscapeId) : undefined))
                }
              />
            ))}
          </ul>
        </section>
      ) : null}

      <JourneyStrip today={today} onPlay={(draft) => void playNow(draft)} />

      <SleepCard />

      {hour !== null ? <ExploreSection hour={hour} onPlay={(draft) => void playNow(draft)} /> : null}

      <AssistantSheet open={assistantOpen} onOpenChange={setAssistantOpen} />
      <OpenSharedSheet open={openShared} onOpenChange={setOpenShared} />
      <RenameSoundscapeDialog soundscape={renaming} onOpenChange={(open) => !open && setRenaming(null)} />
    </div>
  );
}

/** The soundscape playing now, from wherever it was started. */
function NowPlaying() {
  const studio = useSoundStudio();
  const { status, draft } = studio;
  if (status !== 'running' && status !== 'paused' && status !== 'previewing') return null;

  const inSession = status !== 'previewing';
  const time =
    studio.remaining !== null ? `${formatClock(studio.remaining)} left` : inSession ? formatClock(studio.elapsed) : 'Previewing';

  return (
    <div className="mx-5 mt-5 flex items-center gap-3 rounded-card bg-surface p-3 animate-fade-in">
      <Link
        href={inSession ? '/soundscape-player' : '/soundscape-mixer'}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
      >
        <SoundscapeArt layers={draft.layers} className="h-14 w-14" iconClassName="h-4 w-4" icons={2} />
        <span className="min-w-0 flex-1">
          <span className="block text-label leading-none text-aurora-blue">
            {status === 'paused' ? 'Paused' : 'Now playing'}
          </span>
          <span className="mt-1 block truncate text-body-sm font-medium leading-tight text-ink">
            {draft.name.trim() || 'Untitled soundscape'}
          </span>
          <span className="mt-0.5 block truncate text-label tabular-nums leading-tight text-ink-muted">{time}</span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() =>
          status === 'running' ? studio.pause() : status === 'paused' ? void studio.resume() : void studio.togglePreview()
        }
        aria-label={status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Stop preview'}
        className={playButton}
      >
        {status === 'paused' ? <Play className="h-4 w-4 translate-x-[1px] fill-current" /> : <Pause className="h-4 w-4 fill-current" />}
      </button>
    </div>
  );
}

function SavedSoundscapeRow({
  soundscape,
  onPlay,
  onEdit,
  onDuplicate,
  onRename,
  onDelete,
  onFavorite,
}: {
  soundscape: Soundscape;
  onPlay: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onRename: () => void;
  onDelete: () => void;
  onFavorite: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-surface p-3">
      <button
        type="button"
        onClick={onEdit}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
      >
        <SoundscapeArt layers={soundscape.layers} className="h-14 w-14" icons={2} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-body-sm font-medium leading-tight text-ink">{soundscape.name}</span>
            {soundscape.favorite ? (
              <Heart className="h-3 w-3 shrink-0 fill-aurora-blue text-aurora-blue" aria-label="Favorite" />
            ) : null}
          </span>
          <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">
            {layersSummary(soundscape.layers)}
          </span>
          <span className="mt-0.5 block text-label leading-tight text-ink-faint">{durationLabel(soundscape.settings)}</span>
        </span>
      </button>
      <button type="button" onClick={onPlay} aria-label={`Play ${soundscape.name}`} className={playButton}>
        <Play className="h-4 w-4 translate-x-[1px] fill-current" />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`${soundscape.name} options`}
          className="tap-target flex h-9 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-overlay/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <MoreVertical className="h-[18px] w-[18px]" strokeWidth={2} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <SlidersHorizontal className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onFavorite}>
            <Heart className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            {soundscape.favorite ? 'Remove from favorites' : 'Add to favorites'}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onRename}>
            <Pencil className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/calendar">
              <CalendarPlus className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              Schedule in Calendar
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onDuplicate}>
            <Copy className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
            <Trash2 className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function RecentCard({ play, onPlay }: { play: RecentPlay; onPlay: () => void }) {
  const minutes = Math.max(1, Math.round(play.seconds / 60));
  return (
    <li className="w-[200px] shrink-0">
      <div className="flex h-full flex-col rounded-tile bg-surface p-3">
        <Link
          href={`/soundscape-mixer?recent=${play.id}`}
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <SoundscapeArt layers={play.layers} className="h-10 w-10 rounded-lg" iconClassName="h-4 w-4" icons={1} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-caption font-medium leading-tight text-ink">{play.name}</span>
            <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">{whenLabel(play.startedAt)}</span>
          </span>
        </Link>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-label leading-tight text-ink-faint">
            {play.seconds > 0 ? `${minutes} min · ` : ''}
            {play.status === 'completed' ? 'Completed' : 'Stopped early'}
          </span>
          <button
            type="button"
            onClick={onPlay}
            aria-label={`Play ${play.name} again`}
            className="tap-target flex h-8 w-8 items-center justify-center rounded-full bg-overlay/[0.08] text-ink transition-colors hover:bg-overlay/[0.14]"
          >
            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
          </button>
        </div>
      </div>
    </li>
  );
}

/**
 * Today's soundscape, large, with the mood check folded in: one tap to play
 * what everyone hears today, or a suggestion for how you are.
 */
function TodayCard({
  daily,
  mood,
  onMood,
  onPlay,
}: {
  daily: SoundscapeDraft;
  mood: number | null;
  onMood: (mood: number) => void;
  onPlay: (draft: SoundscapeDraft) => void;
}) {
  const suggestion = mood !== null ? getStudioPreset(MOOD_PRESETS[mood]) : undefined;
  // The same soft colour field and white figure as the Explore cards.
  const { className: field, figure } = CARD_STYLES[soundscapeCardStyle(daily.layers)];
  return (
    <section aria-label="Today’s soundscape" className="mx-5 mt-5 overflow-hidden rounded-card bg-surface">
      <div className={cn('relative', field)}>
        <Link
          href="/soundscape-mixer?daily=1"
          className="flex min-h-[15rem] flex-col p-4 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
        >
          <span className="pr-14 text-label leading-none text-white/85">Today’s soundscape</span>
          <span className="mt-2 pr-14 text-[1.5rem] font-medium leading-[1.12]">{daily.name}</span>
          <span className="flex flex-1 items-center justify-center py-3">
            <CardFigureArt
              figure={figure}
              className={figure === 'waves' ? 'w-[46%]' : figure === 'ring' ? 'w-[30%]' : 'w-[28%]'}
            />
          </span>
          <span className="flex items-end justify-between gap-3 border-t border-white/60 pt-2.5 text-label leading-snug text-white/90">
            <span className="line-clamp-2 min-w-0">{layersSummary(daily.layers)}</span>
            <span className="shrink-0">{durationLabel(daily.settings)}</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => onPlay(daily)}
          aria-label={`Play ${daily.name}`}
          className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/25 text-white backdrop-blur-sm transition-colors hover:bg-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <Play className="h-[18px] w-[18px] translate-x-[1px] fill-current" />
        </button>
      </div>

      <div className="p-4">
        <p className="text-label leading-none text-ink-muted">Not quite right? Tell us how you feel.</p>
        <div role="group" aria-label="How are you feeling?" className="rail -mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4">
          {moodLevels.map((level) => (
            <button
              key={level.value}
              type="button"
              aria-pressed={mood === level.value}
              onClick={() => onMood(level.value)}
              className={cn(
                'shrink-0 rounded-full px-3 py-1.5 text-label font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                mood === level.value ? 'bg-aurora-blue text-white' : 'bg-overlay/[0.06] text-ink-muted hover:text-ink',
              )}
            >
              {level.label}
            </button>
          ))}
        </div>
        {suggestion && mood !== null ? (
          <div className="mt-3 flex items-center gap-3 animate-fade-in">
            <SoundscapePhoto layers={suggestion.layers} className="h-11 w-11 rounded-xl" sizes="44px" icons={0} />
            <Link href={`/soundscape-mixer?preset=${suggestion.id}`} className="min-w-0 flex-1">
              <span className="block truncate text-body-sm font-medium leading-tight text-ink">{suggestion.name}</span>
              <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">{MOOD_REASONS[mood]}</span>
            </Link>
            <button
              type="button"
              onClick={() => onPlay(presetDraft(suggestion))}
              aria-label={`Play ${suggestion.name}`}
              className={playButton}
            >
              <Play className="h-4 w-4 translate-x-[1px] fill-current" />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Every ready-made soundscape in one place: a row of filters over a single
 * grid, so nothing is listed twice and the page stays short.
 */
function ExploreSection({ hour, onPlay }: { hour: number; onPlay: (draft: SoundscapeDraft) => void }) {
  const filters = React.useMemo(
    () =>
      exploreFilters({
        hour,
        recommendedIds: recommendedPresetIds(hour),
        collections: STUDIO_COLLECTIONS,
        templates: MEDITATION_TEMPLATES,
        teamPresets: TEAM_PRESETS,
        getPreset: getStudioPreset,
      }),
    [hour],
  );
  const [chosen, setChosen] = React.useState('now');
  const active = filters.find((filter) => filter.id === chosen) ?? filters[0];
  // Built once per filter, so each card's colour can differ from its neighbours'.
  const cards = React.useMemo(() => {
    if (!active) return [];
    const drafts = active.items.map((item) => (item.kind === 'template' ? item.template.build() : presetDraft(item.preset)));
    const styles = assignCardStyles(drafts);
    return active.items.map((item, index) => ({ item, draft: drafts[index], style: styles[index] }));
  }, [active]);
  if (!active) return null;

  return (
    <section className="mt-8" aria-labelledby="explore-title">
      <SectionTitle className="px-5">
        <span id="explore-title">Explore</span>
      </SectionTitle>
      <div role="radiogroup" aria-label="Show" className="rail mt-3 flex gap-1.5 overflow-x-auto px-5 pb-1">
        {filters.map((filter) => {
          const on = filter.id === active.id;
          return (
            <button
              key={filter.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setChosen(filter.id)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-2 text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                on ? 'bg-aurora-blue text-white' : 'bg-overlay/[0.06] text-ink-muted hover:text-ink',
              )}
            >
              {filter.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-5 text-label text-ink-muted">{active.description}</p>
      <ul className="mt-3 grid grid-cols-2 gap-2.5 px-5">
        {cards.map(({ item, draft, style }) => (
          <ExploreCard key={`${item.kind}-${item.id}`} item={item} draft={draft} cardStyle={style} onPlay={onPlay} />
        ))}
      </ul>
    </section>
  );
}

/**
 * A ready-made soundscape as a soft colour field (globals.css): its name large
 * at the top, a white figure for what it is, and its description and length
 * under a thin rule at the foot.
 */
function ExploreCard({
  item,
  draft,
  cardStyle,
  onPlay,
}: {
  item: ExploreItem;
  draft: SoundscapeDraft;
  cardStyle: CardStyle;
  onPlay: (draft: SoundscapeDraft) => void;
}) {
  const name = item.kind === 'template' ? item.template.name : item.preset.name;
  const description = item.kind === 'template' ? item.template.description : item.preset.description;
  const href = item.kind === 'template' ? `/soundscape-mixer?template=${item.id}` : `/soundscape-mixer?preset=${item.id}`;
  const { className, figure } = CARD_STYLES[cardStyle];

  return (
    <li className="flex">
      <div className={cn('relative flex aspect-[7/10] w-full flex-col overflow-hidden rounded-tile', className)}>
        <Link
          href={href}
          className="flex flex-1 flex-col rounded-tile p-3.5 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
        >
          <span className="line-clamp-3 pr-9 text-[1.25rem] font-medium leading-[1.12]">{name}</span>
          <span className="flex flex-1 items-center justify-center py-2">
            <CardFigureArt
              figure={figure}
              className={figure === 'waves' ? 'w-[70%]' : figure === 'ring' ? 'w-[52%]' : 'w-[50%]'}
            />
          </span>
          <span className="flex items-end justify-between gap-2 border-t border-white/60 pt-2 text-[0.6875rem] leading-snug text-white/90">
            <span className="line-clamp-2 min-w-0">{description}</span>
            <span className="shrink-0">{durationLabel(draft.settings)}</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => onPlay(draft)}
          aria-label={`Play ${name}`}
          className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/25 text-white backdrop-blur-sm transition-colors hover:bg-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
        </button>
      </div>
    </li>
  );
}

/** Sound Journey as one line: today's step and a Begin button, with the idea behind it a tap away. */
function JourneyStrip({ today, onPlay }: { today: string | null; onPlay: (draft: SoundscapeDraft) => void }) {
  const { journeyDone, ready } = useSoundscapes();
  const [open, setOpen] = React.useState(false);
  if (!ready || !today) return null;
  const next = openJourneyDay(journeyDone, today);
  const doneCount = journeyDone.length;

  /** Seven segments across the card: finished days filled, today's half-lit. */
  const progress = (
    <span aria-label={`${doneCount} of 7 days done`} role="img" className="mt-3.5 flex gap-1">
      {JOURNEY_DAYS.map((item) => (
        <span
          key={item.day}
          aria-hidden="true"
          className={cn(
            'h-1 flex-1 rounded-full',
            item.day <= doneCount
              ? 'bg-aurora-green'
              : next && item.day === next.day
                ? 'bg-aurora-blue/50'
                : 'bg-overlay/[0.12]',
          )}
        />
      ))}
    </span>
  );

  if (!next) {
    return (
      <section aria-label="Sound Journey" className="mx-5 mt-8 rounded-tile bg-surface p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-label font-medium leading-none text-aurora-blue">Sound Journey</span>
          <span className="text-label leading-none text-ink-faint">Complete</span>
        </div>
        <p className="mt-2 text-body-sm font-medium leading-tight text-ink">All seven days done</p>
        {progress}
      </section>
    );
  }

  const day = JOURNEY_DAYS[next.day - 1];
  return (
    <section aria-label="Sound Journey" className="mx-5 mt-8 rounded-tile bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-label font-medium leading-none text-aurora-blue">Sound Journey</span>
        <span className="text-label leading-none text-ink-faint">Day {day.day} of 7</span>
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span className="truncate text-body-sm font-medium leading-tight text-ink">{day.title}</span>
          <ChevronDown
            className={cn('h-4 w-4 shrink-0 text-ink-faint transition-transform', open && 'rotate-180')}
            strokeWidth={2}
            aria-hidden="true"
          />
          <span className="sr-only">{open ? 'Hide' : 'Show'} what today is about</span>
        </button>
        {next.ready ? (
          <button
            type="button"
            onClick={() => onPlay(day.build())}
            className="shrink-0 rounded-full bg-aurora-blue px-5 py-2 text-caption font-medium text-white transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {doneCount === 0 ? 'Begin' : `Begin day ${day.day}`}
          </button>
        ) : (
          <span className="shrink-0 rounded-full bg-overlay/[0.06] px-3.5 py-2 text-label text-ink-muted">Opens tomorrow</span>
        )}
      </div>

      {open ? (
        <div className="mt-3 animate-fade-in">
          <p className="text-caption leading-relaxed text-ink-muted">{day.lesson}</p>
          {next.ready ? (
            <>
              <p className="mt-2 text-label leading-snug text-ink-faint">Try this: {day.tryThis}</p>
              <Link
                href={`/soundscape-mixer?journey=${day.day}`}
                className="mt-3 inline-block rounded-full bg-overlay/[0.08] px-4 py-2 text-caption font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
              >
                Open in the mixer
              </Link>
            </>
          ) : (
            <p className="mt-2 text-label leading-snug text-ink-faint">One a day lets each one settle.</p>
          )}
        </div>
      ) : null}

      {progress}
    </section>
  );
}

/** Which soundscapes came before the most rested mornings, once there's enough to say. */
function SleepCard() {
  const { sleepLogs } = useApp();
  const { recent } = useSoundscapes();
  const result = React.useMemo(() => sleepFindings(recent, sleepLogs), [recent, sleepLogs]);
  if (!result) {
    if (sleepLogs.length === 0) return null;
    return (
      <section aria-label="What helps me sleep" className="mx-5 mt-8 rounded-tile bg-surface p-4">
        <p className="text-body-sm font-medium text-ink">What helps you sleep</p>
        <p className="mt-1 text-label leading-snug text-ink-muted">
          Log {MIN_NIGHTS_LOGGED - sleepLogs.length} more {MIN_NIGHTS_LOGGED - sleepLogs.length === 1 ? 'night' : 'nights'} in Sleep, and
          play soundscapes in the evening, to see which ones come before your most rested mornings.
        </p>
      </section>
    );
  }
  const top = result.findings.slice(0, 3);
  return (
    <section aria-label="What helps me sleep" className="mx-5 mt-8 rounded-tile bg-surface p-4">
      <p className="text-body-sm font-medium text-ink">What helps you sleep</p>
      {top.length === 0 ? (
        <p className="mt-1 text-label leading-snug text-ink-muted">
          No soundscape has been played on three logged nights yet. Keep going and a pattern may show.
        </p>
      ) : (
        <>
          <ul className="mt-2.5 space-y-2">
            {top.map((finding) => (
              <li key={finding.name} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-caption text-ink">{finding.name}</span>
                <span className="text-label tabular-nums text-ink-muted">
                  {finding.average.toFixed(1)} rested · {finding.nights} nights
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-label leading-snug text-ink-faint">
            Your average is {result.overall.toFixed(1)} out of 5. This shows what went together, not what caused it.
          </p>
        </>
      )}
    </section>
  );
}
