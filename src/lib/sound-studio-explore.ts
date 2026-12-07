import type { MeditationTemplate } from '@/data/meditation-templates';
import type { StudioCollection, StudioPreset } from '@/data/sound-collections';

/**
 * Sound Studio's Explore section: one grid of ready-made soundscapes under a
 * row of filters, in place of a rail for every collection. Each filter lists
 * a soundscape once, however many collections it belongs to.
 */

export type ExploreItem =
  | { kind: 'preset'; id: string; preset: StudioPreset }
  | { kind: 'template'; id: string; template: MeditationTemplate };

export interface ExploreFilter {
  id: string;
  label: string;
  description: string;
  items: ExploreItem[];
}

/** Short chip labels for the collections; anything new falls back to its name. */
const SHORT_LABELS: Record<string, string> = {
  'composed-music': 'Music',
  sleep: 'Sleep',
  nature: 'Nature',
  'calm-music': 'Calm',
  focus: 'Focus',
};

/** The collection that suits each part of the day, to round out "Right now". */
function collectionForHour(hour: number): string {
  if (hour >= 5 && hour < 11) return 'nature';
  if (hour >= 11 && hour < 17) return 'focus';
  if (hour >= 17 && hour < 21) return 'calm-music';
  return 'sleep';
}

const MAX_RIGHT_NOW = 6;

function uniquePresets(ids: readonly string[], lookup: (id: string) => StudioPreset | undefined): ExploreItem[] {
  const seen = new Set<string>();
  return ids.flatMap((id) => {
    const preset = lookup(id);
    if (!preset || seen.has(id)) return [];
    seen.add(id);
    return [{ kind: 'preset' as const, id, preset }];
  });
}

/**
 * What suits the hour, then its part of the day's collection, topped up from
 * the rest so the two-across grid ends on a full row: four or six.
 */
function rightNow(
  recommendedIds: readonly string[],
  forHour: StudioCollection | undefined,
  collections: readonly StudioCollection[],
  getPreset: (id: string) => StudioPreset | undefined,
): ExploreItem[] {
  const picked = uniquePresets([...recommendedIds, ...(forHour?.presetIds ?? [])], getPreset);
  const everything = uniquePresets(
    [...picked.map((item) => item.id), ...collections.flatMap((collection) => collection.presetIds)],
    getPreset,
  );
  const wanted = Math.min(MAX_RIGHT_NOW, Math.max(4, picked.length + (picked.length % 2)));
  const count = Math.min(wanted, everything.length);
  return everything.slice(0, count > 1 ? count - (count % 2) : count);
}

export function exploreFilters({
  hour,
  recommendedIds,
  collections,
  templates,
  teamPresets,
  getPreset,
}: {
  hour: number;
  recommendedIds: readonly string[];
  collections: readonly StudioCollection[];
  templates: readonly MeditationTemplate[];
  teamPresets: readonly StudioPreset[];
  getPreset: (id: string) => StudioPreset | undefined;
}): ExploreFilter[] {
  const forHour = collections.find((collection) => collection.id === collectionForHour(hour));
  const filters: ExploreFilter[] = [
    {
      id: 'now',
      label: 'Right now',
      description: 'Picked for this time of day',
      items: rightNow(recommendedIds, forHour, collections, getPreset),
    },
    {
      id: 'guided',
      label: 'Guided',
      description: 'Spoken guidance over sound you can change',
      items: templates.map((template) => ({ kind: 'template' as const, id: template.id, template })),
    },
  ];
  if (teamPresets.length > 0) {
    filters.push({
      id: 'team',
      label: 'From our team',
      description: 'Soundscapes we made, to play or make your own',
      items: teamPresets.map((preset) => ({ kind: 'preset' as const, id: preset.id, preset })),
    });
  }
  for (const collection of collections) {
    filters.push({
      id: collection.id,
      label: SHORT_LABELS[collection.id] ?? collection.name,
      description: collection.description,
      items: uniquePresets(collection.presetIds, getPreset),
    });
  }
  return filters.filter((filter) => filter.items.length > 0);
}
