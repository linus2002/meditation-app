import { describe, expect, it } from 'vitest';

import { fetchAllPages, fromResumeRow, mergeSessionLists, resumeRow, sessionsToSend } from '@/lib/cloud-sync';
import { mergeResumeMaps, RESUME_TTL_MS, resumePoint } from '@/lib/resume';
import type { SessionRecord } from '@/types';

const sit = (id: string, seconds: number, completed = false, startedAt = 1): SessionRecord => ({
  id,
  meditationId: 'open-heart',
  date: '2026-11-12',
  seconds,
  completed,
  startedAt,
});

describe('mergeSessionLists', () => {
  it('keeps one copy of each sitting, the longer one, finished if either was', () => {
    const merged = mergeSessionLists([sit('a', 60), sit('b', 300, true)], [sit('a', 120), sit('b', 200)]);
    expect(merged.find((s) => s.id === 'a')?.seconds).toBe(120);
    expect(merged.find((s) => s.id === 'b')).toMatchObject({ seconds: 300, completed: true });
    expect(merged).toHaveLength(2);
  });

  it('adds sittings from the other phone, newest first', () => {
    const merged = mergeSessionLists([sit('a', 60, false, 1)], [sit('c', 60, false, 3)]);
    expect(merged.map((s) => s.id)).toEqual(['c', 'a']);
  });
});

describe('sessionsToSend', () => {
  it('sends only what the account lacks or holds a lesser copy of', () => {
    const local = [sit('a', 60), sit('b', 120), sit('c', 90, true), sit('d', 30)];
    const remote = [sit('a', 60), sit('b', 60), sit('c', 90, false)];
    expect(sessionsToSend(local, remote).map((s) => s.id)).toEqual(['b', 'c', 'd']);
  });
});

describe('mergeResumeMaps', () => {
  it('keeps the newer place for each session and reports what to send up', () => {
    const local = { a: { seconds: 60, savedAt: 10 }, b: { seconds: 30, savedAt: 1 } };
    const remote = { b: { seconds: 90, savedAt: 5 }, c: { seconds: 45, savedAt: 3 } };
    const { merged, newerLocally } = mergeResumeMaps(local, remote, 20);
    expect(merged).toEqual({
      a: { seconds: 60, savedAt: 10 },
      b: { seconds: 90, savedAt: 5 },
      c: { seconds: 45, savedAt: 3 },
    });
    expect(newerLocally).toEqual({ a: { seconds: 60, savedAt: 10 } });
  });

  it('drops a place too old to resume, on either side', () => {
    const now = RESUME_TTL_MS + 100;
    const { merged, newerLocally } = mergeResumeMaps(
      { old: { seconds: 60, savedAt: 1 }, fresh: { seconds: 30, savedAt: now - 5 } },
      { gone: { seconds: 45, savedAt: 2 } },
      now,
    );
    expect(merged).toEqual({ fresh: { seconds: 30, savedAt: now - 5 } });
    expect(newerLocally).toEqual({ fresh: { seconds: 30, savedAt: now - 5 } });
  });

  it('never sends a support-track place up', () => {
    const { newerLocally } = mergeResumeMaps({ 'support:scan-day': { seconds: 60, savedAt: 9 } }, {});
    expect(newerLocally).toEqual({});
  });
});

describe('fetchAllPages', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => i);
  /** A stand-in for PostgREST, which answers at most `cap` rows per request. */
  const server = (total: number, cap = 1000) => {
    const asked: [number, number][] = [];
    const page = async (from: number, to: number) => {
      asked.push([from, to]);
      return { data: rows(total).slice(from, Math.min(to + 1, from + cap)), error: null };
    };
    return { page, asked };
  };

  it('reads past the server’s 1000-row cap, up to the most wanted', async () => {
    const { page, asked } = server(2500);
    const got = await fetchAllPages(page, 2000);
    expect(got).toHaveLength(2000);
    expect(got?.[1999]).toBe(1999);
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('stops at a short page', async () => {
    const { page, asked } = server(1200);
    expect(await fetchAllPages(page, 2000)).toHaveLength(1200);
    expect(asked).toHaveLength(2);
    const small = server(10);
    expect(await fetchAllPages(small.page, 2000)).toHaveLength(10);
    expect(small.asked).toHaveLength(1);
  });

  it('asks again after a full page that happens to end the list', async () => {
    const { page, asked } = server(1000);
    expect(await fetchAllPages(page, 2000)).toHaveLength(1000);
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('gives nothing rather than half a list on an error', async () => {
    let calls = 0;
    const page = async () => (++calls === 1 ? { data: rows(1000), error: null } : { data: null, error: { code: 'x' } });
    expect(await fetchAllPages(page, 2000)).toBeNull();
  });
});

describe('cleared places', () => {
  const NOW = 1_800_000_000_000;

  it('a place cleared after another phone saved it stays cleared, and is sent up', () => {
    const local = { a: { seconds: 0, savedAt: NOW - 10, cleared: true as const } };
    const remote = { a: { seconds: 300, savedAt: NOW - 1000 } };
    const { merged, newerLocally } = mergeResumeMaps(local, remote, NOW);
    expect(merged.a).toEqual(local.a);
    expect(newerLocally).toEqual(local);
  });

  it('a place saved after the clear wins over it', () => {
    const local = { a: { seconds: 0, savedAt: NOW - 1000, cleared: true as const } };
    const remote = { a: { seconds: 300, savedAt: NOW - 10 } };
    expect(mergeResumeMaps(local, remote, NOW).merged.a).toEqual(remote.a);
  });

  it('a marker from the account clears this phone’s older place', () => {
    const local = { a: { seconds: 300, savedAt: NOW - 1000 } };
    const remote = { a: { seconds: 0, savedAt: NOW - 10, cleared: true as const } };
    const { merged, newerLocally } = mergeResumeMaps(local, remote, NOW);
    expect(merged.a.cleared).toBe(true);
    expect(resumePoint(merged.a, 1800, NOW)).toBeNull();
    expect(newerLocally).toEqual({});
  });

  it('markers older than a week are forgotten', () => {
    const old = { seconds: 0, savedAt: NOW - RESUME_TTL_MS - 1, cleared: true as const };
    const { merged, newerLocally } = mergeResumeMaps({ a: old }, {}, NOW);
    expect(merged).toEqual({});
    expect(newerLocally).toEqual({});
  });

  it('are stored as position 0 with cleared_at, and read back as markers', () => {
    const marker = { seconds: 0, savedAt: NOW, cleared: true as const };
    const row = resumeRow('anna', 'calm-start', marker);
    expect(row).toEqual({
      user_id: 'anna',
      item_key: 'calm-start',
      position: 0,
      saved_at: new Date(NOW).toISOString(),
      cleared_at: new Date(NOW).toISOString(),
    });
    expect(fromResumeRow(row!)).toEqual(marker);
    expect(resumeRow('anna', 'calm-start', { seconds: 42.7, savedAt: NOW })?.cleared_at).toBeNull();
    expect(fromResumeRow({ position: 42, saved_at: new Date(NOW).toISOString() })).toEqual({ seconds: 42, savedAt: NOW });
  });
});
