'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bookmark } from 'lucide-react';

import { ProgramRail } from '@/components/home/program-rail';
import { MeditationSections } from '@/components/meditations/meditation-sections';
import { LibraryHeader } from '@/components/meditations/library-header';
import { RatedTile } from '@/components/meditations/rated-tile';
import { SoundscapeGrid } from '@/components/meditations/soundscape-grid';
import { TargetCard } from '@/components/meditations/target-card';
import { MeditationCard } from '@/components/shared/meditation-card';
import { RatingStars } from '@/components/shared/rating-stars';
import { SectionTitle } from '@/components/shared/section-title';
import { ProgramCard } from '@/components/programs/program-card';
import { Skeleton, SkeletonList } from '@/components/shared/skeleton';
import { StoryCard } from '@/components/stories/story-card';
import { StoryGrid } from '@/components/stories/story-rail';
import { StorySections } from '@/components/stories/story-sections';
import { categories } from '@/data/categories';
import { meditations } from '@/data/meditations';
import { programs } from '@/data/programs';
import { soundscapeList } from '@/lib/audio/soundscapes';
import { stories } from '@/data/stories';
import { useAssessmentRanking } from '@/hooks/use-assessment-picks';
import { prioritise } from '@/lib/assessment';
import { handleRovingKey } from '@/lib/roving';
import { cn } from '@/lib/utils';
import { useApp } from '@/providers/app-provider';
import type { CategorySlug } from '@/types';

type TabId = 'all' | 'meditation' | 'programs' | 'soundscape' | 'stories';

const TABS: { id: TabId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'meditation', label: 'Meditation' },
  { id: 'programs', label: 'Programs' },
  { id: 'stories', label: 'Stories' },
  { id: 'soundscape', label: 'Soundscape' },
];

function isTabId(value: string | null): value is TabId {
  return TABS.some((tab) => tab.id === value);
}

/**
 * Category tile backgrounds, one gradient from the brand palette per mood,
 * each stop mixed 45% toward white for a lighter pastel tile.
 */
const CATEGORY_GRADIENTS: Record<CategorySlug, string> = {
  focus: 'linear-gradient(90deg, #73eaec 0%, #eafbb8 100%)',
  sleep: 'linear-gradient(90deg, #ffb4f3 0%, #73b6ff 100%)',
  anxiety: 'linear-gradient(90deg, #d2ffeb 0%, #b8e0ff 100%)',
  happiness: 'linear-gradient(90deg, #ffe596 0%, #ffb8cb 100%)',
  relaxation: 'linear-gradient(90deg, #ffbbbc 0%, #ccb8ff 100%)',
  breathing: 'linear-gradient(90deg, #c4a9ff 0%, #ffaaaa 100%)',
  'quiet-hours': 'linear-gradient(90deg, #c9b8ff 0%, #9fc8ff 100%)',
};


/**
 * The library: everything the app holds, in one place, split by what kind of
 * thing it is rather than by mood. Categories filter within the Meditation tab
 * so the tab strip stays about content type and does not mix the two axes.
 */
export function MeditationsView() {
  // `?tab=stories` opens straight onto a tab. Yoga has its own page, /yoga.
  // `?category=happiness` opens the Meditation tab on that mood (the home cards).
  const params = useSearchParams();
  const requestedTab = params.get('tab');
  const requestedCategory = params.get('category');
  const linkedCategory = categories.some((item) => item.slug === requestedCategory)
    ? (requestedCategory as CategorySlug)
    : null;
  const fromAddress: TabId = linkedCategory ? 'meditation' : isTabId(requestedTab) ? requestedTab : 'all';
  const [tab, setTabState] = React.useState<TabId>(fromAddress);
  const router = useRouter();

  // A tab or mood this screen doesn't have (an old link, a typo): the plain library, not an empty list.
  const unknownAddress =
    (requestedTab !== null && !isTabId(requestedTab)) || (requestedCategory !== null && !linkedCategory);
  React.useEffect(() => {
    if (unknownAddress) router.replace('/meditations', { scroll: false });
  }, [unknownAddress, router]);

  /*
   * The tab is written into the address (replacing, not adding, a history
   * entry), so Back from something opened here returns to the same tab. A new
   * tab starts at the top: keeping the old offset opened a short tab scrolled
   * past its end.
   */
  const setTab = React.useCallback(
    (next: TabId) => {
      setTabState(next);
      router.replace(next === 'all' ? '/meditations' : `/meditations?tab=${next}`, { scroll: false });
      document.querySelector('[data-scroll-frame]')?.scrollTo({ top: 0 });
    },
    [router],
  );

  // The address changed from outside (the bottom bar's Meditations, say): follow it.
  React.useEffect(() => {
    if (!linkedCategory) setTabState(isTabId(requestedTab) ? requestedTab : 'all');
  }, [requestedTab, linkedCategory]);
  const [category, setCategory] = React.useState<CategorySlug | 'all'>(linkedCategory ?? 'all');

  // Following another link while already on this screen still lands on its mood.
  React.useEffect(() => {
    if (!linkedCategory) return;
    setTabState('meditation');
    setCategory(linkedCategory);
  }, [linkedCategory]);

  const { favorites, favoriteStories, ratings, sessions, hydrated } = useApp();

  /*
   * There is no server, so there is no community average to rank by — and
   * inventing one is what this shelf used to do. It now ranks by whatever the
   * reader has actually given us, in order of how much that is worth: their own
   * ratings first, then what they have played most, and only failing both a
   * plain starting point that claims nothing.
   */
  const shelf = React.useMemo(() => {
    if (!hydrated) return null;

    const rated = meditations
      .filter((item) => ratings[item.id])
      .sort((a, b) => ratings[b.id] - ratings[a.id]);
    if (rated.length > 0) {
      return {
        title: 'Your highest rated',
        items: rated,
        meta: (item: (typeof meditations)[number]) => (
          <RatingStars value={ratings[item.id]} size="sm" />
        ),
      };
    }

    const plays = new Map<string, number>();
    for (const record of sessions) {
      plays.set(record.meditationId, (plays.get(record.meditationId) ?? 0) + 1);
    }
    const played = meditations
      .filter((item) => plays.has(item.id))
      .sort((a, b) => (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0));
    if (played.length > 0) {
      return {
        title: 'You come back to these',
        items: played,
        meta: (item: (typeof meditations)[number]) => {
          const count = plays.get(item.id) ?? 0;
          return `${count} ${count === 1 ? 'sit' : 'sits'}`;
        },
      };
    }

    return { title: 'Start here', items: meditations, meta: () => null };
  }, [hydrated, ratings, sessions]);

  const savedMeditations = hydrated
    ? meditations.filter((item) => favorites.includes(item.id))
    : [];
  const savedStories = hydrated
    ? stories.filter((story) => favoriteStories.includes(story.id))
    : [];
  const savedCount = savedMeditations.length + savedStories.length;

  // The assessment's suggestions lead each list, ahead of the catalogue order.
  const ranking = useAssessmentRanking();
  const orderedPrograms = prioritise(programs, ranking?.programs);
  const orderedStories = prioritise(stories, ranking?.stories);


  return (
    <div className="pb-4">
      <LibraryHeader />

      {/* Content type, not mood — the mood filter lives inside the Meditation tab. */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="rail sticky top-[calc(var(--header-gap)+43px)] z-20 flex gap-6 overflow-x-auto bg-canvas px-5"
      >
        {TABS.map(({ id, label }, index) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(event) =>
                handleRovingKey(event, index, TABS.length, (next) => setTab(TABS[next].id), {
                  vertical: false,
                })
              }
              className={cn(
                'relative shrink-0 pb-2.5 pt-1 text-[0.9375rem] font-medium leading-none transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                selected ? 'text-ink' : 'text-ink-faint hover:text-ink-muted',
              )}
            >
              {label}
              {selected ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-nav-active"
                />
              ) : null}
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className="mx-5 h-px bg-overlay/[0.07]" />

      {tab === 'all' ? (
        <>
          <div className="mt-5 px-5">
            <TargetCard />
          </div>

          <section className="mt-7 px-5">
            <SectionTitle actionHref={savedCount > 0 ? '/favorites' : undefined} actionLabel="See all">
              Saved
            </SectionTitle>

            {!hydrated ? (
              <SkeletonList count={2} className="mt-3" />
            ) : savedCount > 0 ? (
              <ul className="mt-3 space-y-2.5">
                {savedMeditations.map((meditation) => (
                  <MeditationCard key={meditation.id} meditation={meditation} />
                ))}
                {savedStories.map((story) => (
                  <StoryCard key={story.id} story={story} />
                ))}
              </ul>
            ) : (
              <div className="mt-4 flex items-center gap-4">
                <span className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full border border-dashed border-overlay/20">
                  <Bookmark className="h-6 w-6 text-ink-muted" strokeWidth={1.5} />
                </span>
                <p className="text-body-sm leading-snug text-ink-muted">
                  Tap the heart on anything you like to keep it here.
                </p>
              </div>
            )}
          </section>

          <section className="mt-8 px-5">
            <SectionTitle actionHref="/discover" actionLabel="See all">
              {shelf?.title ?? 'Start here'}
            </SectionTitle>
            {shelf ? (
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
                {shelf.items.slice(0, 6).map((meditation) => (
                  <RatedTile
                    key={meditation.id}
                    meditation={meditation}
                    meta={shelf.meta(meditation)}
                  />
                ))}
              </ul>
            ) : (
              /* Ranked by stored ratings and play counts, so it cannot be
                 ordered correctly until those have been read. */
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
                {Array.from({ length: 6 }, (_, index) => (
                  <Skeleton key={index} className="h-[62px] rounded-xl" />
                ))}
              </div>
            )}
          </section>

          <section className="mt-8">
            <SectionTitle className="px-5">Programs</SectionTitle>
            <div className="mt-3">
              <ProgramRail programs={orderedPrograms} />
            </div>
            <button
              type="button"
              onClick={() => setTab('programs')}
              className="mx-5 mt-3 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              All {programs.length} programs
            </button>
          </section>

          <section className="mt-8 px-5">
            <SectionTitle>Categories</SectionTitle>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {categories.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => {
                      setCategory(item.slug);
                      setTab('meditation');
                    }}
                    style={{ backgroundImage: CATEGORY_GRADIENTS[item.slug] }}
                    className="group relative flex h-[88px] flex-col justify-end overflow-hidden rounded-[10px] p-3 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
                  >
                    <Icon
                      aria-hidden="true"
                      className="absolute right-3 top-3 h-4 w-4 text-[#14102b]/80"
                      strokeWidth={1.8}
                    />
                    <span className="relative text-body-sm font-semibold leading-none text-[#14102b]">
                      {item.name}
                    </span>
                    <span className="relative mt-1 text-label leading-none text-[#14102b]/75">
                      {item.sessionCount} sessions
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mt-8 px-5">
            <SectionTitle>Soundscapes</SectionTitle>
            <div className="mt-3">
              <SoundscapeGrid limit={4} />
            </div>
            <button
              type="button"
              onClick={() => setTab('soundscape')}
              className="mt-3 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              All {soundscapeList.length} soundscapes
            </button>
          </section>

          <section className="mt-8 px-5">
            <SectionTitle>Stories</SectionTitle>
            <div className="mt-3">
              <StoryGrid stories={orderedStories.slice(0, 6)} />
            </div>
            <button
              type="button"
              onClick={() => setTab('stories')}
              className="mt-3 text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              All {stories.length} stories
            </button>
          </section>
        </>
      ) : null}

      {tab === 'meditation' ? <MeditationSections focus={category} className="mt-5" /> : null}

      {tab === 'programs' ? (
        <section className="mt-5 px-5">
          <p className="text-caption leading-relaxed text-ink-muted">
            Short courses of sessions on one theme, meant to be taken in order, one a day.
          </p>
          <ul className="mt-4 space-y-6">
            {orderedPrograms.map((program) => (
              <li key={program.id}>
                <ProgramCard program={program} sizes="(max-width: 430px) 100vw, 390px" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'soundscape' ? (
        <section className="mt-5 px-5">
          <p className="text-caption leading-relaxed text-ink-muted">
            Ambient beds, synthesised on the fly rather than streamed. Play one on its own, or let a
            session bring its own.
          </p>
          <div className="mt-4">
            <SoundscapeGrid />
          </div>
        </section>
      ) : null}

      {tab === 'stories' ? <StorySections className="mt-5" /> : null}
    </div>
  );
}
