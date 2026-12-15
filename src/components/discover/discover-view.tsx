'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookOpen, ChevronRight, Leaf, SlidersHorizontal, Timer } from 'lucide-react';

import { ScreenHeader } from '@/components/layout/screen-header';
import { SearchBarLink } from '@/components/search/search-bar-link';
import { CategoryTile } from '@/components/shared/category-tile';
import { ChipGroup } from '@/components/shared/chip';
import { EmptyState } from '@/components/shared/empty-state';
import { GradientButton } from '@/components/shared/gradient-button';
import { MeditationCard } from '@/components/shared/meditation-card';
import { SectionTitle } from '@/components/shared/section-title';
import { categories } from '@/data/categories';
import { meditations } from '@/data/meditations';

/**
 * Browse: category chips, the two shortcuts and every session. The search bar
 * at the top opens the search screen, which covers the whole library —
 * sessions, stories and soundscapes.
 */
export function DiscoverView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get('category');
  // A category this library doesn't have (an old link, a typo) shows everything.
  const known = requested === null || categories.some((item) => item.slug === requested);
  const activeCategory = known ? requested : null;
  React.useEffect(() => {
    if (!known) router.replace('/discover', { scroll: false });
  }, [known, router]);
  const browseResults = React.useMemo(
    () =>
      activeCategory
        ? meditations.filter((item) => item.category === activeCategory)
        : meditations,
    [activeCategory],
  );

  // A category chosen by a link may sit off the end of the chip row; bring it into view.
  const railRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const chip = railRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    chip?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeCategory]);

  const selectCategory = (slug: string | null) => {
    router.replace(slug ? `/discover?category=${slug}` : '/discover', { scroll: false });
  };

  // A mood tile sits below the list it filters, so take the reader up to that list.
  const listRef = React.useRef<HTMLDivElement>(null);
  const showCategory = (slug: string) => {
    selectCategory(slug);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    listRef.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <div className="pb-4">
      <ScreenHeader eyebrow="Sessions" title="Discover" />

      <div className="mt-5 px-5">
        <SearchBarLink />
      </div>

      <div ref={railRef} className="mt-4">
        <ChipGroup
          label="Category"
          scroll
          className="mx-0 pb-1"
          options={[
            { value: null, label: 'All' },
            ...categories.map((category) => ({ value: category.slug, label: category.name })),
          ]}
          value={activeCategory}
          onChange={selectCategory}
        />
      </div>

      <div className="mt-6 px-5">
        <Link
          href="/timer"
          className="group mb-4 flex items-center gap-3.5 rounded-tile bg-surface p-4 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-action-pill">
            <Timer className="h-5 w-5 text-white" strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-medium leading-tight text-ink">
              Unguided timer
            </span>
            <span className="mt-0.5 block text-label leading-tight text-ink-muted">
              Your own length, bells at the start and end
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} />
        </Link>

        <Link
          href="/sound-studio"
          className="group mb-4 flex items-center gap-3.5 rounded-tile bg-surface p-4 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-action-pill">
            <SlidersHorizontal className="h-5 w-5 text-white" strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-medium leading-tight text-ink">
              Sound Studio
            </span>
            <span className="mt-0.5 block text-label leading-tight text-ink-muted">
              Mix nature, ambience and music into your own soundscape
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} />
        </Link>

        <Link
          href="/stories"
          className="group mb-4 flex items-center gap-3.5 rounded-tile bg-surface p-4 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-action-pill">
            <BookOpen className="h-5 w-5 text-white" strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-medium leading-tight text-ink">
              Stories
            </span>
            <span className="mt-0.5 block text-label leading-tight text-ink-muted">
              Calm stories, read to you or read yourself
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} />
        </Link>

        <div ref={listRef} className="scroll-mt-4" />
        <SectionTitle actionHref="/favorites" actionLabel="Saved">
          {activeCategory
            ? `${categories.find((item) => item.slug === activeCategory)?.name ?? 'Sessions'}`
            : 'All sessions'}
        </SectionTitle>

        {browseResults.length > 0 ? (
          <ul className="mt-3 space-y-2.5">
            {browseResults.map((meditation) => (
              <MeditationCard key={meditation.id} meditation={meditation} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Leaf}
            title="No sessions here yet"
            body="New sessions are added often. Try another mood, or see them all."
            action={
              <GradientButton type="button" onClick={() => selectCategory(null)} className="mt-6 h-11 px-7 text-body-sm">
                See all sessions
              </GradientButton>
            }
            className="mt-3"
          />
        )}
      </div>

      <div className="mt-7 px-5">
        <SectionTitle>Browse by mood</SectionTitle>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {categories.map((category) => (
            <CategoryTile key={category.slug} category={category} onSelect={() => showCategory(category.slug)} />
          ))}
        </div>
      </div>
    </div>
  );
}
