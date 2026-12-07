import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_EXTRAS } from '@/lib/sound-studio-extras';
import {
  addLayer,
  createSoundscape,
  DEFAULT_SETTINGS,
  EMPTY_STORE,
  emptyDraft,
  MAX_RECENT,
  parseStore,
  type RecentPlay,
  type Soundscape,
  type StudioStore,
} from '@/lib/sound-studio';
import { mergeStudioStores, sameStudio, syncStudio } from '@/lib/sound-studio-sync';

// ---- A fake account: one backup row, with the version check the real update makes.
let row: { data: unknown; version: number } | null = null;
let beforeWrite = () => {};
const writes: number[] = [];

vi.mock('@/lib/account-scope', () => ({ isThisReader: () => true, personalKey: (key: string) => key }));
vi.mock('@/lib/supabase/client', () => ({
  getSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'anna', email: 'a@example.test' } } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: row ? structuredClone(row) : null, error: null }),
        }),
      }),
      insert: async (value: { data: unknown; version: number }) => {
        beforeWrite();
        if (row) return { error: { code: '23505' } };
        row = { data: structuredClone(value.data), version: value.version };
        writes.push(value.version);
        return { error: null };
      },
      update: (value: { data: unknown; version: number }) => ({
        eq: () => ({
          eq: (_column: string, version: number) => ({
            select: async () => {
              beforeWrite();
              if (!row || row.version !== version) return { data: [], error: null };
              row = { data: structuredClone(value.data), version: value.version };
              writes.push(value.version);
              return { data: [{ version: value.version }], error: null };
            },
          }),
        }),
      }),
    }),
  }),
}));

const soundscape = (id: string, updatedAt: number, extra: Partial<Soundscape> = {}): Soundscape => ({
  ...createSoundscape(addLayer(emptyDraft(), 'ocean'), id, updatedAt),
  name: id,
  ...extra,
});

const play = (id: string, startedAt: number, extra: Partial<RecentPlay> = {}): RecentPlay => ({
  id,
  soundscapeId: null,
  presetId: null,
  name: 'Rain',
  layers: [{ soundId: 'gentle-rain', volume: 0.7, muted: false }],
  master: 0.8,
  settings: DEFAULT_SETTINGS,
  extras: DEFAULT_EXTRAS,
  startedAt,
  seconds: 60,
  status: 'interrupted',
  ...extra,
});

const store = (extra: Partial<StudioStore>): StudioStore => ({ ...EMPTY_STORE, ...extra });

describe('mergeStudioStores', () => {
  it('keeps soundscapes from both phones, the later edit of each', () => {
    const merged = mergeStudioStores(
      store({ soundscapes: [soundscape('a', 10, { name: 'Old name', playCount: 4 }), soundscape('b', 5)] }),
      store({ soundscapes: [soundscape('a', 20, { name: 'New name', playCount: 1 }), soundscape('c', 7)] }),
    );
    expect(merged.soundscapes.map((item) => item.id)).toEqual(['c', 'a', 'b']);
    const a = merged.soundscapes.find((item) => item.id === 'a');
    expect(a?.name).toBe('New name');
    // Plays were counted on each phone: keep the higher count rather than lose some.
    expect(a?.playCount).toBe(4);
  });

  it('does not bring back a soundscape deleted on the other phone', () => {
    const merged = mergeStudioStores(
      store({ soundscapes: [soundscape('a', 10)] }),
      store({ removed: [{ id: 'a', at: 15 }] }),
    );
    expect(merged.soundscapes).toEqual([]);
    expect(merged.removed).toEqual([{ id: 'a', at: 15 }]);
  });

  it('keeps a soundscape edited after it was deleted elsewhere, and forgets the deletion', () => {
    const merged = mergeStudioStores(
      store({ soundscapes: [soundscape('a', 20)] }),
      store({ removed: [{ id: 'a', at: 15 }] }),
    );
    expect(merged.soundscapes.map((item) => item.id)).toEqual(['a']);
    expect(merged.removed).toEqual([]);
  });

  it('takes the favourite sounds changed last, and both lists when neither has a date', () => {
    expect(
      mergeStudioStores(
        store({ favoriteSounds: ['ocean'], favoritesChangedAt: 9 }),
        store({ favoriteSounds: ['ocean', 'forest'], favoritesChangedAt: 3 }),
      ).favoriteSounds,
    ).toEqual(['ocean']);
    expect(
      mergeStudioStores(store({ favoriteSounds: ['ocean'] }), store({ favoriteSounds: ['forest'] })).favoriteSounds,
    ).toEqual(['ocean', 'forest']);
  });

  it('joins Recently Played, newest first, less what was cleared or dropped', () => {
    const merged = mergeStudioStores(
      store({ recent: [play('p3', 30), play('p1', 10)], recentClearedAt: 0 }),
      store({ recent: [play('p4', 40), play('p2', 20), play('p0', 5)], recentClearedAt: 8, removed: [{ id: 'p4', at: 41 }] }),
    );
    expect(merged.recent.map((item) => item.id)).toEqual(['p3', 'p2', 'p1']);
  });

  it('keeps the fuller copy of one listen, finished if either phone saw it finish', () => {
    const merged = mergeStudioStores(
      store({ recent: [play('p', 1, { seconds: 600 })] }),
      store({ recent: [play('p', 1, { seconds: 300, status: 'completed' })] }),
    );
    expect(merged.recent).toEqual([play('p', 1, { seconds: 600, status: 'completed' })]);
  });

  it('keeps no more than Recently Played holds', () => {
    const many = (from: number) => Array.from({ length: MAX_RECENT }, (_, i) => play(`p${from + i}`, from + i));
    expect(mergeStudioStores(store({ recent: many(0) }), store({ recent: many(100) })).recent).toHaveLength(MAX_RECENT);
  });

  it('keeps every Sound Journey day, with the earliest date', () => {
    const merged = mergeStudioStores(
      store({ journeyDone: [{ day: 2, date: '2026-12-03' }] }),
      store({ journeyDone: [{ day: 1, date: '2026-12-01' }, { day: 2, date: '2026-12-02' }] }),
    );
    expect(merged.journeyDone).toEqual([
      { day: 1, date: '2026-12-01' },
      { day: 2, date: '2026-12-02' },
    ]);
  });

  it('merging a studio with itself changes nothing', () => {
    const one = store({
      soundscapes: [soundscape('a', 10), soundscape('b', 12)],
      recent: [play('p', 3)],
      favoriteSounds: ['ocean'],
      favoritesChangedAt: 2,
    });
    expect(sameStudio(mergeStudioStores(one, one), one)).toBe(true);
  });

  it('survives the round trip through the account as JSON', () => {
    const one = store({ soundscapes: [soundscape('a', 10)], removed: [{ id: 'b', at: 4 }], recentClearedAt: 1 });
    expect(sameStudio(parseStore(JSON.stringify(one)), one)).toBe(true);
  });
});

describe('syncStudio', () => {
  beforeEach(() => {
    row = null;
    writes.length = 0;
    beforeWrite = () => {};
  });

  it('creates the backup from this phone, then has nothing more to send', async () => {
    let local = store({ soundscapes: [soundscape('a', 10)] });
    const write = (next: StudioStore) => {
      local = next;
    };
    expect(await syncStudio(() => local, write)).toBe('synced');
    expect(writes).toEqual([1]);
    expect(await syncStudio(() => local, write)).toBe('synced');
    expect(writes).toEqual([1]);
  });

  it('brings down what another phone backed up', async () => {
    row = { data: store({ soundscapes: [soundscape('from-the-tablet', 10)] }), version: 3 };
    let local = store({ soundscapes: [soundscape('a', 10)] });
    await syncStudio(
      () => local,
      (next) => {
        local = next;
      },
    );
    expect(local.soundscapes.map((item) => item.id)).toEqual(['from-the-tablet', 'a']);
    expect(writes).toEqual([4]);
  });

  it('does not write an empty studio to an account that has none', async () => {
    expect(await syncStudio(() => EMPTY_STORE, () => {})).toBe('synced');
    expect(row).toBeNull();
  });

  it('when another phone writes first, reads again and keeps both', async () => {
    row = { data: store({ soundscapes: [soundscape('first', 10)] }), version: 1 };
    let raced = false;
    beforeWrite = () => {
      if (raced) return;
      raced = true;
      // The tablet saves between this phone's read and its write.
      row = { data: store({ soundscapes: [soundscape('first', 10), soundscape('tablet', 12)] }), version: 2 };
    };
    let local = store({ soundscapes: [soundscape('phone', 11)] });
    expect(
      await syncStudio(
        () => local,
        (next) => {
          local = next;
        },
      ),
    ).toBe('synced');
    const saved = parseStore(JSON.stringify(row?.data));
    expect(saved.soundscapes.map((item) => item.id).sort()).toEqual(['first', 'phone', 'tablet']);
    expect(row?.version).toBe(3);
  });
});
