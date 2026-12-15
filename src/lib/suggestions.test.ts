import { describe, expect, it } from 'vitest';

import { suggestSessions } from '@/lib/suggestions';
import type { Meditation } from '@/types';

const session = (id: string, category: string) => ({ id, category }) as unknown as Meditation;
const library = [
  session('a', 'focus'),
  session('b', 'sleep'),
  session('c', 'sleep'),
  session('d', 'anxiety'),
  session('e', 'sleep'),
];
const ids = (list: Meditation[]) => list.map((item) => item.id);

describe('suggestSessions', () => {
  it('keeps the library order when there is nothing to go on', () => {
    expect(ids(suggestSessions(library, { saved: [], recent: [] }))).toEqual(['a', 'b', 'c']);
  });

  it('leans toward the moods the reader saves, and skips what they have', () => {
    expect(ids(suggestSessions(library, { saved: ['b'], recent: [] }))).toEqual(['c', 'e', 'a']);
  });

  it('leaves out what was just played', () => {
    expect(ids(suggestSessions(library, { saved: [], recent: ['d'] }))).toEqual(['a', 'b', 'c']);
  });

  it('weighs a save above a play', () => {
    expect(ids(suggestSessions(library, { saved: ['a'], recent: ['b', 'c'], limit: 2 }))).toEqual(['e', 'd']);
  });
});
