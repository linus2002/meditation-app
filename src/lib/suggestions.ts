import type { Meditation } from '@/types';

/**
 * Sessions to suggest on the Saved screen: ones not saved or just played, from
 * the moods the reader saves and plays most. With nothing to go on it keeps the
 * library's own order. Stable for the same input, so the list doesn't shuffle.
 */
export function suggestSessions(
  library: readonly Meditation[],
  { saved, recent, limit = 3 }: { saved: readonly string[]; recent: readonly string[]; limit?: number },
): Meditation[] {
  const byId = new Map(library.map((item) => [item.id, item]));
  const weight = new Map<string, number>();
  // A save says more about taste than a play.
  for (const id of saved) bump(weight, byId.get(id)?.category, 2);
  for (const id of recent) bump(weight, byId.get(id)?.category, 1);

  const skip = new Set([...saved, ...recent]);
  return library
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !skip.has(item.id))
    .sort((a, b) => (weight.get(b.item.category) ?? 0) - (weight.get(a.item.category) ?? 0) || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}

function bump(weight: Map<string, number>, category: string | undefined, by: number): void {
  if (category) weight.set(category, (weight.get(category) ?? 0) + by);
}
