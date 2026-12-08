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
  REMOVED_TTL_MS,
  type RecentPlay,
  type Soundscape,
  type StudioStore,
} from '@/lib/sound-studio';
import { isMissingTable, mergeFavorites, mergeStudioStores, resetStudioSync, sameStudio, syncStudio } from '@/lib/sound-studio-sync';

// ---- A fake account: one backup row, with the version check the real update makes.
let row: { data: unknown; version: number } | null = null;
let readError: { code: string; message: string } | null = null;
let reads = 0;
let beforeWrite = () => {};
const writes: number[] = [];

vi.mock('@/lib/account-scope', () => ({ isThisReader: () => true, personalKey: (key: string) => key }));
vi.mock('@/lib/supabase/client', () => ({
  getSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'anna', email: 'a@example.test' } } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            reads += 1;
            if (readError) return { data: null, error: readError };
            return { data: row ? structuredClone(row) : null, error: null };
          },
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
/** A clock for merges whose removals carry small, made-up times. */
const NOW = 100;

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
      NOW,
    );
    expect(merged.soundscapes).toEqual([]);
    expect(merged.removed).toEqual([{ id: 'a', at: 15 }]);
  });

  it('keeps a soundscape edited after it was deleted elsewhere, and forgets the deletion', () => {
    const merged = mergeStudioStores(
      store({ soundscapes: [soundscape('a', 20)] }),
      store({ removed: [{ id: 'a', at: 15 }] }),
      NOW,
    );
    expect(merged.soundscapes.map((item) => item.id)).toEqual(['a']);
    expect(merged.removed).toEqual([]);
  });

  it('joins favourite sounds from older versions, which carry no marks, whatever their dates', () => {
    expect(
      mergeStudioStores(
        store({ favoriteSounds: ['ocean'], favoritesChangedAt: 9 }),
        store({ favoriteSounds: ['ocean', 'forest'], favoritesChangedAt: 3 }),
      ).favoriteSounds,
    ).toEqual(['ocean', 'forest']);
    expect(
      mergeStudioStores(store({ favoriteSounds: ['ocean'] }), store({ favoriteSounds: ['forest'] })).favoriteSounds,
    ).toEqual(['ocean', 'forest']);
  });

  it('merges favourite sounds per sound: one phone’s change never undoes another sound’s', () => {
    // The phone removed "ocean" at 5; the tablet, with a clock far ahead, added "forest" at 900.
    const phone = store({ favoriteSounds: ['forest-x'], favoriteMarks: [{ id: 'ocean', on: false, at: 5 }] });
    const tablet = store({
      favoriteSounds: ['ocean', 'forest'],
      favoriteMarks: [
        { id: 'ocean', on: true, at: 1 },
        { id: 'forest', on: true, at: 900 },
      ],
    });
    const merged = mergeFavorites(phone, tablet);
    expect(merged.favoriteSounds.sort()).toEqual(['forest', 'forest-x']);
    expect(merged.favoriteMarks).toContainEqual({ id: 'ocean', on: false, at: 5 });
  });

  it('adds a favourite back when it was re-added after the removal, and adding wins a tie', () => {
    const a = store({ favoriteSounds: [], favoriteMarks: [{ id: 'ocean', on: false, at: 5 }] });
    const b = store({ favoriteSounds: ['ocean'], favoriteMarks: [{ id: 'ocean', on: true, at: 7 }] });
    expect(mergeFavorites(a, b).favoriteSounds).toEqual(['ocean']);
    expect(mergeFavorites(b, a).favoriteSounds).toEqual(['ocean']);
    const tie = store({ favoriteSounds: ['ocean'], favoriteMarks: [{ id: 'ocean', on: true, at: 5 }] });
    expect(mergeFavorites(a, tie).favoriteSounds).toEqual(['ocean']);
  });

  it('keeps favourite marks through the account as JSON', () => {
    const one = store({ favoriteSounds: ['ocean'], favoriteMarks: [{ id: 'ocean', on: true, at: 3 }, { id: 'forest', on: false, at: 4 }] });
    const back = parseStore(JSON.stringify(one));
    expect(back.favoriteMarks).toEqual(one.favoriteMarks);
    expect(sameStudio(back, one)).toBe(true);
  });

  it('remembers deletions for months, not by count, so a long-away phone can’t bring them back', () => {
    const now = 1_800_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    // 500 removals in the last few days: more than the old cap of 200.
    const many = Array.from({ length: 500 }, (_, i) => ({ id: `gone-${i}`, at: now - i * 60_000 }));
    const deletedLongAgo = { id: 'old', at: now - 90 * day };
    const merged = mergeStudioStores(
      store({ soundscapes: [soundscape('old', now - 120 * day)] }),
      store({ removed: [...many, deletedLongAgo] }),
      now,
    );
    expect(merged.soundscapes).toEqual([]);
    expect(merged.removed).toHaveLength(501);
    // Older than REMOVED_TTL_MS: forgotten.
    const expired = mergeStudioStores(store({}), store({ removed: [{ id: 'x', at: now - REMOVED_TTL_MS - 1 }] }), now);
    expect(expired.removed).toEqual([]);
  });

  it('joins Recently Played, newest first, less what was cleared or dropped', () => {
    const merged = mergeStudioStores(
      store({ recent: [play('p3', 30), play('p1', 10)], recentClearedAt: 0 }),
      store({ recent: [play('p4', 40), play('p2', 20), play('p0', 5)], recentClearedAt: 8, removed: [{ id: 'p4', at: 41 }] }),
      NOW,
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
    readError = null;
    reads = 0;
    writes.length = 0;
    beforeWrite = () => {};
    resetStudioSync();
  });

  it('stops trying for the visit once the account says the table doesn’t exist', async () => {
    readError = { code: 'PGRST205', message: "Could not find the table 'public.studio_backups' in the schema cache" };
    expect(await syncStudio(() => store({ soundscapes: [soundscape('a', 10)] }), () => {})).toBe('skipped');
    expect(await syncStudio(() => store({ soundscapes: [soundscape('a', 10)] }), () => {})).toBe('skipped');
    expect(reads).toBe(1);
  });

  it('keeps trying after a passing failure', async () => {
    readError = { code: '500', message: 'timeout' };
    expect(await syncStudio(() => EMPTY_STORE, () => {})).toBe('failed');
    expect(await syncStudio(() => EMPTY_STORE, () => {})).toBe('failed');
    expect(reads).toBe(2);
  });

  it('knows a missing table by its code or message', () => {
    expect(isMissingTable({ code: 'PGRST205' })).toBe(true);
    expect(isMissingTable({ code: '42P01', message: 'relation "public.studio_backups" does not exist' })).toBe(true);
    expect(isMissingTable({ message: 'relation "x" does not exist' })).toBe(true);
    expect(isMissingTable({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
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
