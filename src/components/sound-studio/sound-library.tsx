'use client';

import * as React from 'react';
import { Check, Heart, Pause, Play, Plus, Search, X } from 'lucide-react';

import { SoundIcon } from '@/components/sound-studio/sound-art';
import { SOUND_CATEGORIES, STUDIO_SOUNDS, type SoundCategoryId, type StudioSound } from '@/data/sound-library';
import { useSoundscapes } from '@/hooks/use-soundscapes';
import { MAX_LAYERS } from '@/lib/sound-studio';
import { cn } from '@/lib/utils';
import { useSoundStudio } from '@/providers/sound-studio-provider';

type Filter = 'all' | 'favorites' | SoundCategoryId;

const chip = (active: boolean) =>
  cn(
    'shrink-0 rounded-full px-3.5 py-2 text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
    active ? 'bg-aurora-blue text-white' : 'bg-overlay/[0.06] text-ink-muted hover:text-ink',
  );

const roundButton =
  'tap-target flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70';

function matches(sound: StudioSound, query: string): boolean {
  if (!query) return true;
  const haystack = [sound.name, sound.description, ...sound.keywords].join(' ').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/**
 * Every sound, by category, with search, favorites and a 12-second audition.
 * Adding a sound puts it straight into the loaded soundscape, and into the
 * running mix if it is playing.
 */
export function SoundLibrary({ className }: { className?: string }) {
  const studio = useSoundStudio();
  const { favoriteSounds, toggleFavoriteSound } = useSoundscapes();
  const [filter, setFilter] = React.useState<Filter>('all');
  const [query, setQuery] = React.useState('');

  // An audition should not outlive the library.
  const { stopAudition } = studio;
  React.useEffect(() => () => stopAudition(), [stopAudition]);

  const inMix = new Set(studio.draft.layers.map((layer) => layer.soundId));
  const full = studio.draft.layers.length >= MAX_LAYERS;

  const shown = STUDIO_SOUNDS.filter(
    (sound) =>
      (filter === 'all' ||
        (filter === 'favorites' ? favoriteSounds.includes(sound.id) : sound.category === filter)) &&
      matches(sound, query.trim()),
  );

  // Searching looks across everything; categories only group what is shown.
  const groups =
    filter === 'all' && !query.trim()
      ? SOUND_CATEGORIES.map((category) => ({
          title: category.name,
          sounds: shown.filter((sound) => sound.category === category.id),
        }))
      : [{ title: null, sounds: shown }];

  return (
    <div className={className}>
      <label className="flex h-11 items-center gap-2 rounded-2xl bg-surface px-3.5">
        <Search className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.8} aria-hidden="true" />
        <span className="sr-only">Search sounds</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search sounds, like rain or piano"
          className="min-w-0 flex-1 bg-transparent text-body-sm text-ink placeholder:text-ink-faint focus-visible:outline-none"
        />
        {query ? (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-ink-faint hover:text-ink">
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        ) : null}
      </label>

      <div role="group" aria-label="Sound categories" className="rail -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')} className={chip(filter === 'all')}>
          All
        </button>
        <button
          type="button"
          aria-pressed={filter === 'favorites'}
          onClick={() => setFilter('favorites')}
          className={cn(chip(filter === 'favorites'), 'flex items-center gap-1.5')}
        >
          <Heart className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Favorites
        </button>
        {SOUND_CATEGORIES.map((category) => (
          <button
            key={category.id}
            type="button"
            aria-pressed={filter === category.id}
            onClick={() => setFilter(category.id)}
            className={chip(filter === category.id)}
          >
            {category.name}
          </button>
        ))}
      </div>

      {full ? (
        <p className="mt-3 rounded-xl bg-overlay/[0.06] px-3.5 py-2.5 text-caption leading-relaxed text-ink-muted">
          This soundscape has {MAX_LAYERS} sounds, the most it can hold. Remove one to add another.
        </p>
      ) : null}

      {shown.length === 0 ? (
        <p className="py-10 text-center text-caption leading-relaxed text-ink-muted">
          {filter === 'favorites' && !query
            ? 'Tap the heart on any sound to keep it here.'
            : 'No sounds match that. Try another word, like “water” or “bells”.'}
        </p>
      ) : (
        groups.map((group) =>
          group.sounds.length === 0 ? null : (
            <section key={group.title ?? 'results'} className="mt-4">
              {group.title ? <h3 className="text-label font-medium text-ink-faint">{group.title}</h3> : null}
              <ul className={cn('space-y-1.5', group.title && 'mt-2')}>
                {group.sounds.map((sound) => (
                  <SoundCard
                    key={sound.id}
                    sound={sound}
                    added={inMix.has(sound.id)}
                    canAdd={!full}
                    favorite={favoriteSounds.includes(sound.id)}
                    auditioning={studio.auditioning === sound.id}
                    onToggle={() => (inMix.has(sound.id) ? studio.removeSound(sound.id) : studio.addSound(sound.id))}
                    onFavorite={() => toggleFavoriteSound(sound.id)}
                    onAudition={() =>
                      studio.auditioning === sound.id ? studio.stopAudition() : void studio.audition(sound.id)
                    }
                  />
                ))}
              </ul>
            </section>
          ),
        )
      )}
    </div>
  );
}

function SoundCard({
  sound,
  added,
  canAdd,
  favorite,
  auditioning,
  onToggle,
  onFavorite,
  onAudition,
}: {
  sound: StudioSound;
  added: boolean;
  canAdd: boolean;
  favorite: boolean;
  auditioning: boolean;
  onToggle: () => void;
  onFavorite: () => void;
  onAudition: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-surface py-2 pl-2 pr-1.5">
      <SoundIcon soundId={sound.id} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-medium leading-tight text-ink">{sound.name}</span>
        <span className="mt-0.5 block truncate text-label leading-tight text-ink-muted">
          {auditioning ? 'Playing a preview…' : sound.description}
        </span>
      </span>
      <button
        type="button"
        onClick={onFavorite}
        aria-pressed={favorite}
        aria-label={`${favorite ? 'Remove' : 'Add'} ${sound.name} ${favorite ? 'from' : 'to'} favorites`}
        className={cn(roundButton, favorite ? 'text-aurora-blue' : 'text-ink-faint hover:text-ink')}
      >
        <Heart className={cn('h-4 w-4', favorite && 'fill-current')} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={onAudition}
        aria-pressed={auditioning}
        aria-label={auditioning ? `Stop previewing ${sound.name}` : `Preview ${sound.name}`}
        className={cn(roundButton, auditioning ? 'bg-overlay/[0.1] text-ink' : 'text-ink-muted hover:text-ink')}
      >
        {auditioning ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 translate-x-[1px] fill-current" />}
      </button>
      <button
        type="button"
        onClick={onToggle}
        disabled={!added && !canAdd}
        aria-pressed={added}
        aria-label={added ? `Remove ${sound.name} from the soundscape` : `Add ${sound.name} to the soundscape`}
        className={cn(
          roundButton,
          'disabled:opacity-30',
          added ? 'bg-aurora-green text-white' : 'bg-overlay/[0.08] text-ink hover:bg-overlay/[0.14]',
        )}
      >
        {added ? <Check className="h-4 w-4" strokeWidth={2.2} /> : <Plus className="h-4 w-4" strokeWidth={2.2} />}
      </button>
    </li>
  );
}
