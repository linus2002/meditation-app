import { describe, expect, it } from 'vitest';

import { capSessions, MAX_SESSIONS, NO_RETIRED, saveSessionNow, withSession } from '@/lib/session-store';
import type { SessionRecord } from '@/types';

const sit = (id: string, seconds: number): SessionRecord => ({
  id,
  meditationId: 'open-heart',
  date: '2026-11-23',
  seconds,
  completed: false,
  startedAt: 1,
});

function storage(value?: string) {
  let saved = value ?? null;
  return {
    getItem: () => saved,
    setItem: (_key: string, next: string) => {
      saved = next;
    },
    read: () => JSON.parse(saved!),
  };
}

describe('withSession', () => {
  it('replaces a sitting rather than counting it twice', () => {
    expect(withSession([sit('a', 60), sit('b', 90)], sit('a', 120)).sessions).toEqual([sit('a', 120), sit('b', 90)]);
  });
});

describe('capSessions', () => {
  const at = (id: number, seconds = 60): SessionRecord => ({ ...sit(`s${id}`, seconds), startedAt: id });
  const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => at(from + count - 1 - i));

  it('keeps everything while under the limit', () => {
    const list = many(1, 5);
    expect(capSessions(list, NO_RETIRED)).toEqual({ sessions: list, retired: NO_RETIRED });
  });

  it('counts the sittings it lets go, so lifetime totals keep growing', () => {
    const { sessions, retired } = capSessions(many(1, MAX_SESSIONS + 3), NO_RETIRED);
    expect(sessions).toHaveLength(MAX_SESSIONS);
    expect(retired).toEqual({ before: 4, sessions: 3, seconds: 180, firstAt: 1 });
  });

  it('never counts a sitting twice when the account sends old ones back', () => {
    const first = capSessions(many(1, MAX_SESSIONS + 3), NO_RETIRED);
    // A sync brings back the three already counted, alongside what is kept.
    const again = capSessions([...first.sessions, at(1), at(2), at(3)], first.retired);
    expect(again.retired).toEqual(first.retired);
    expect(again.sessions).toHaveLength(MAX_SESSIONS);
  });

  it('keeps counting as new sittings push older ones out', () => {
    const first = capSessions(many(1, MAX_SESSIONS + 3), NO_RETIRED);
    const next = withSession(first.sessions, at(MAX_SESSIONS + 10), first.retired);
    expect(next.sessions).toHaveLength(MAX_SESSIONS);
    expect(next.retired.sessions).toBe(4);
    expect(next.retired.firstAt).toBe(1);
  });
});

describe('saveSessionNow', () => {
  it('is in storage the moment it returns', () => {
    const store = storage();
    saveSessionNow(store, 'state', sit('a', 70));
    expect(store.read().sessions).toEqual([sit('a', 70)]);
  });

  it('touches nothing else that is saved', () => {
    const store = storage(JSON.stringify({ name: 'Anna', reflections: [1], sessions: [sit('b', 90)] }));
    saveSessionNow(store, 'state', sit('a', 70));
    expect(store.read()).toEqual({
      name: 'Anna',
      reflections: [1],
      sessions: [sit('a', 70), sit('b', 90)],
      retiredSessions: NO_RETIRED,
    });
  });

  it('survives storage that refuses', () => {
    const store = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => saveSessionNow(store, 'state', sit('a', 70))).not.toThrow();
  });
});
