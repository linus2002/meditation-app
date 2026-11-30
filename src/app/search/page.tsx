'use client';

import * as React from 'react';
import { ChevronLeft, Search, X } from 'lucide-react';

import { IdeaRail, type IdeaTile } from '@/components/search/idea-rail';
import { SearchHero, type HeroSlide } from '@/components/search/search-hero';
import { SearchResults } from '@/components/search/search-results';
import { useLightSystemIcons } from '@/components/layout/system-bars';
import { content } from '@/content';
import { categories } from '@/data/categories';
import { getMeditation, meditations } from '@/data/meditations';
import { featuredPrograms, getProgram, programs, type Program } from '@/data/programs';
import { recommended } from '@/data/recommended';
import { featuredStories, getStory, stories } from '@/data/stories';
import { useBack } from '@/hooks/use-back';
import { searchLibrary } from '@/lib/search';
import { cn } from '@/lib/utils';
import type { Meditation, Story } from '@/types';

/**
 * Search, on a screen of its own. Every search bar in the app is a link here.
 *
 * The field waits to be tapped rather than taking focus on arrival: the
 * keyboard would otherwise come up over the browse page straight away. The
 * bottom bar is left off — this sits outside the `(app)` shell — so results get
 * the whole screen while typing. With the field empty it shows a browse page
 * (see `Browse` below) whose slider runs up behind the search bar.
 */
export default function SearchPage() {
  const goBack = useBack();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState('');

  // The words live in the address (/search?q=...), so coming back from a
  // result finds the same search rather than an empty box.
  React.useEffect(() => {
    const saved = new URLSearchParams(window.location.search).get('q');
    if (saved) setQuery(saved);
  }, []);
  React.useEffect(() => {
    const url = query.trim() ? `?q=${encodeURIComponent(query)}` : window.location.pathname;
    window.history.replaceState(window.history.state, '', url);
  }, [query]);

  const trimmed = query.trim();
  // The slider runs up behind the phone's clock and battery, so they stay light over it.
  useLightSystemIcons(!trimmed);
  const results = React.useMemo(() => searchLibrary(query), [query]);

  /** Types `term` into the field and focuses it; an empty term clears it. */
  const fill = (term: string) => {
    setQuery(term);
    inputRef.current?.focus();
  };

  return (
    <div className="min-h-full pb-8">
      {/* Over the slider the bar floats on the artwork; with results it sits on the page. */}
      <header
        className={cn(
          'sticky top-0 z-30 flex items-center justify-center gap-2.5 px-4 pb-3 pt-[calc(var(--header-gap)-13px)]',
          // Over the slider only the controls take taps; the rest of the strip lets them through to the slide.
          !trimmed && 'pointer-events-none',
          trimmed && 'bg-canvas',
        )}
      >
        {/* Same glass as the bar, so the two read as one control strip. */}
        <button
          type="button"
          onClick={goBack}
          aria-label="Go back"
          className={cn(
            'pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
            trimmed
              ? 'border border-overlay/[0.12] bg-overlay/[0.04] text-ink hover:bg-overlay/[0.08]'
              : 'border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-black/75',
          )}
        >
          <ChevronLeft className="h-[22px] w-[22px]" strokeWidth={1.9} />
        </button>

        <div
          className={cn(
            'pointer-events-auto flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full px-4',
            trimmed
              ? 'border border-overlay/[0.12] bg-overlay/[0.04] focus-within:border-overlay/30'
              : 'border border-white/15 bg-black/65 backdrop-blur-md',
          )}
        >
          <Search
            className={cn('h-[18px] w-[18px] shrink-0', trimmed ? 'text-ink-muted' : 'text-white')}
            strokeWidth={1.9}
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search programs, sessions, stories, yoga…"
            aria-label="Search the library"
            enterKeyHint="search"
            className={cn(
              'h-full w-full bg-transparent text-body-sm outline-none [&::-webkit-search-cancel-button]:hidden',
              trimmed ? 'text-ink placeholder:text-ink-faint' : 'text-white placeholder:text-white/70',
            )}
          />
          {query ? (
            <button
              type="button"
              onClick={() => fill('')}
              aria-label="Clear search"
              className={cn(
                'tap-target flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                // Matches whichever bar it sits in, including one holding only spaces.
                trimmed ? 'text-ink-muted hover:text-ink' : 'text-white/80 hover:text-white',
              )}
            >
              <X className="h-4 w-4" strokeWidth={1.8} />
            </button>
          ) : null}
        </div>
      </header>

      {trimmed ? (
        <div className="mt-3 px-5">
          <SearchResults query={trimmed} results={results} />
        </div>
      ) : (
        // Pulled up by the header's height so the slider starts at the very top.
        <div className="mt-[calc(-1*(var(--header-gap)+47px))]">
          <Browse onSuggest={fill} />
        </div>
      )}
    </div>
  );
}

/** Anything on the browse page: a session, a story or a programme. */
type Pick =
  | { kind: 'session'; item: Meditation }
  | { kind: 'story'; item: Story }
  | { kind: 'program'; item: Program };

const sessionPick = (item: Meditation): Pick => ({ kind: 'session', item });
const storyPick = (item: Story): Pick => ({ kind: 'story', item });
const programPick = (item: Program): Pick => ({ kind: 'program', item });
const pickKey = (pick: Pick) => `${pick.kind}-${pick.item.id}`;

function pickHref(pick: Pick): string {
  if (pick.kind === 'session') return `/player/${pick.item.id}`;
  if (pick.kind === 'story') return `/stories/${pick.item.id}`;
  return pick.item.href;
}

/**
 * Each item's own artwork: a session's card art and a story's poster, both
 * made for that title. Only programmes use photography.
 */
function pickImage(pick: Pick) {
  if (pick.kind === 'story') return pick.item.cover ?? pick.item.image;
  return pick.item.image;
}

const EYEBROW: Record<Pick['kind'], string> = {
  session: 'Meditation',
  story: 'Sleep story',
  program: 'Program',
};

/** How many tiles each row shows. */
const ROW_LENGTH = 10;

/** Artwork made for one title has that title printed on it; programme photos don't. */
const hasLetteredArt = (pick: Pick) => pick.kind !== 'program';

/**
 * Search's "Most people played" row, as picked in the Studio (Home screen →
 * Search: Most people played). The app doesn't count plays across people, so
 * the row is only shown when someone has filled that list in.
 */
function mostPlayedPicks(): Pick[] {
  return (content.home.mostPlayed ?? []).flatMap((ref): Pick[] => {
    if (ref.kind === 'meditation') {
      const item = getMeditation(ref.id);
      return item ? [sessionPick(item)] : [];
    }
    if (ref.kind === 'story') {
      const item = getStory(ref.id);
      return item ? [storyPick(item)] : [];
    }
    const item = getProgram(ref.id);
    return item ? [programPick(item)] : [];
  });
}

/**
 * What search shows before anything is typed: a slider of picks, the moods to
 * try searching for, then two rows mixing sessions, stories and programmes.
 */
function Browse({ onSuggest }: { onSuggest: (term: string) => void }) {
  const { slides, mostPlayed, recommendations } = React.useMemo(() => {
    // The slider: two sessions, three stories, two programmes, favouring the
    // ones picked for the home screen.
    const slidePicks = [
      ...(recommended.length ? recommended.map((pick) => pick.meditation) : meditations)
        .slice(0, 2)
        .map(sessionPick),
      ...(featuredStories.length >= 3 ? featuredStories : stories).slice(0, 3).map(storyPick),
      ...(featuredPrograms.length >= 2 ? featuredPrograms : programs).slice(0, 2).map(programPick),
    ];
    const popular = mostPlayedPicks().slice(0, ROW_LENGTH);
    const taken = new Set([...slidePicks, ...popular].map(pickKey));
    const notTaken = (pick: Pick) => !taken.has(pickKey(pick));

    // Recommendations: everything else, taking a session, a story and a
    // programme in turn so the row isn't all one kind.
    const queues = [
      meditations.map(sessionPick).filter(notTaken),
      stories.map(storyPick).filter(notTaken),
      programs.map(programPick).filter(notTaken),
    ];
    const mixed: Pick[] = [];
    while (mixed.length < ROW_LENGTH && queues.some((queue) => queue.length)) {
      for (const queue of queues) {
        const next = queue.shift();
        if (next && mixed.length < ROW_LENGTH) mixed.push(next);
      }
    }

    return {
      slides: slidePicks.map<HeroSlide>((pick) => ({
        key: pickKey(pick),
        href: pickHref(pick),
        image: pickImage(pick),
        eyebrow: EYEBROW[pick.kind],
        title: pick.item.title,
        showTitle: !hasLetteredArt(pick),
      })),
      mostPlayed: popular.map(toTile),
      recommendations: mixed.map(toTile),
    };
  }, []);

  return (
    <>
      <SearchHero slides={slides} />

      {/* The moods, each typed into the field with a tap. */}
      <section className="mt-7">
        <p className="px-5 text-body-sm text-ink-muted">Try searching for</p>
        <div className="rail mt-3 flex gap-2 overflow-x-auto px-5">
          {categories.map((category) => {
            const Icon = category.icon;
            return (
              <button
                key={category.slug}
                type="button"
                onClick={() => onSuggest(category.name)}
                className="flex shrink-0 items-center gap-2 rounded-full bg-overlay/[0.06] px-4 py-2 text-caption font-medium text-ink-soft transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
              >
                <Icon aria-hidden="true" className="h-4 w-4 text-ink-muted" strokeWidth={1.8} />
                {category.name}
              </button>
            );
          })}
        </div>
      </section>

      <IdeaRail eyebrow="Ideas for you" title="Most people played" tiles={mostPlayed} />
      <IdeaRail eyebrow="Picked for you" title="Recommendations" tiles={recommendations} />
    </>
  );
}
function toTile(pick: Pick): IdeaTile {
  return {
    key: pickKey(pick),
    href: pickHref(pick),
    image: pickImage(pick),
    title: pick.item.title,
  };
}
