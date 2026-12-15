'use client';

import * as React from 'react';
import { Search, X } from 'lucide-react';

import { IdeaRail } from '@/components/search/idea-rail';
import { SearchHero } from '@/components/search/search-hero';
import { SearchResults } from '@/components/search/search-results';
import { useLightSystemIcons } from '@/components/layout/system-bars';
import { categories } from '@/data/categories';
import { normalizePath, useBack } from '@/hooks/use-back';
import { useBackGuard } from '@/hooks/use-back-guard';
import { searchLibrary } from '@/lib/search';
import { buildBrowse } from '@/lib/search-browse';
import { cn } from '@/lib/utils';
import { BackButton } from '@/components/shared/back-button';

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

  // With a search typed, Back (the arrow, Android's button, a swipe) clears it
  // first; the next Back leaves. Set up before the address is written below,
  // so the entry Back returns to is the bare /search, not the old words.
  useBackGuard(Boolean(query), () => setQuery(''));

  // The words live in the address (/search?q=...), so coming back from a
  // result finds the same search rather than an empty box.
  React.useEffect(() => {
    const saved = new URLSearchParams(window.location.search).get('q');
    if (saved) setQuery(saved);
  }, []);
  const queryRef = React.useRef(query);
  queryRef.current = query;
  React.useEffect(() => {
    writeQueryToAddress(query);
  }, [query]);
  // A Back step can land on an entry written before the latest words (clearing
  // and retyping quickly, say); bring the address back in line with the field.
  // After the back guard's own handling of the same step, hence the timeout.
  React.useEffect(() => {
    const onPop = () =>
      window.setTimeout(() => {
        // Only while the address is still this screen: a step that left must not carry the words along.
        if (normalizePath(window.location.pathname) === '/search') writeQueryToAddress(queryRef.current);
      }, 0);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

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
        <BackButton
          size="lg"
          tone={trimmed ? 'default' : 'media'}
          // Same as the system Back: clears a typed search first, then leaves.
          onClick={query ? () => setQuery('') : goBack}
          // Named apart from the field's own clear button, which only empties the field.
          label={query ? 'Back to browsing' : 'Go back'}
          className={cn(
            'pointer-events-auto',
            trimmed
              ? 'border border-overlay/[0.12] bg-overlay/[0.04] text-ink hover:bg-overlay/[0.08]'
              : 'bg-black/65 hover:bg-black/75',
          )}
        />

        <div
          className={cn(
            'pointer-events-auto flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3.5',
            trimmed
              ? 'border border-overlay/[0.12] bg-overlay/[0.04] focus-within:border-accent-text'
              : // Keyboard focus shows on the glass too, not only once there is text.
                'border border-white/15 bg-black/65 backdrop-blur-md focus-within:border-white/50 focus-within:ring-2 focus-within:ring-focus/70',
          )}
        >
          <Search
            className={cn('h-4 w-4 shrink-0', trimmed ? 'text-ink-muted' : 'text-white')}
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
              'h-full w-full bg-transparent text-caption outline-none [&::-webkit-search-cancel-button]:hidden',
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
        <>
          <div className="mt-3 px-5">
            <SearchResults query={trimmed} results={results} />
          </div>
          {results.total === 0 ? <MoodSuggestions onSuggest={fill} className="mt-6" /> : null}
        </>
      ) : (
        // Pulled up by the header's height (its top gap, the 40px bar and its padding) so the slider starts at the very top.
        <div className="mt-[calc(-1*(var(--header-gap)+39px))]">
          <Browse onSuggest={fill} />
        </div>
      )}
    </div>
  );
}

/** The moods, each typed into the field with a tap: under Browse, and when nothing matched. */
function MoodSuggestions({ onSuggest, className }: { onSuggest: (term: string) => void; className?: string }) {
  return (
    <section className={className}>
      <p className="px-5 text-body-sm text-ink-muted">Try searching for</p>
      <div className="rail mt-3 flex gap-2 overflow-x-auto px-5">
        {categories.map((category) => {
          const Icon = category.icon;
          return (
            <button
              key={category.slug}
              type="button"
              onClick={() => onSuggest(category.name)}
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-overlay/[0.06] px-4 py-2 text-caption font-medium text-ink-soft transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              <Icon aria-hidden="true" className="h-4 w-4 text-ink-muted" strokeWidth={1.8} />
              {category.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Keeps /search?q=… in step with the field, so coming back finds the same search. */
function writeQueryToAddress(query: string): void {
  const url = query.trim() ? `?q=${encodeURIComponent(query)}` : window.location.pathname;
  window.history.replaceState(window.history.state, '', url);
}

/**
 * What search shows before anything is typed: a slider of picks, the moods to
 * try searching for, then two rows mixing sessions, stories and programmes
 * (chosen in lib/search-browse).
 */
function Browse({ onSuggest }: { onSuggest: (term: string) => void }) {
  const { slides, mostPlayed, recommendations } = React.useMemo(buildBrowse, []);

  return (
    <>
      <SearchHero slides={slides} />

      <MoodSuggestions onSuggest={onSuggest} className="mt-7" />

      <IdeaRail eyebrow="Ideas for you" title="Most people played" tiles={mostPlayed} />
      <IdeaRail eyebrow="Picked for you" title="Recommendations" tiles={recommendations} />
    </>
  );
}
