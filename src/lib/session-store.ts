import type { SessionRecord } from '@/types';

/** The most sittings kept on the phone. */
export const MAX_SESSIONS = 2000;

/**
 * The sittings no longer kept on the phone, as totals. Every sitting that
 * started before `before` is in these numbers and not in the list; one that
 * comes back (pulled again from the account) is recognised by its start and
 * left out, so nothing is counted twice. Lifetime figures add these on.
 */
export interface RetiredSessions {
  before: number;
  sessions: number;
  seconds: number;
  /** When the earliest of them started; 0 while there are none. */
  firstAt: number;
}

export const NO_RETIRED: RetiredSessions = { before: 0, sessions: 0, seconds: 0, firstAt: 0 };

/** A stored tally, only if it has the right shape. */
export function validRetired(value: unknown): RetiredSessions | null {
  if (!value || typeof value !== 'object') return null;
  const tally = value as Record<string, unknown>;
  const numbers = ['before', 'sessions', 'seconds', 'firstAt'].every(
    (field) => typeof tally[field] === 'number' && Number.isFinite(tally[field]) && (tally[field] as number) >= 0,
  );
  return numbers ? (tally as unknown as RetiredSessions) : null;
}

/**
 * Keeps the newest MAX_SESSIONS sittings, newest first, and folds any it lets
 * go into the tally. Sittings the tally already holds are dropped first.
 */
export function capSessions(
  sessions: SessionRecord[],
  retired: RetiredSessions,
): { sessions: SessionRecord[]; retired: RetiredSessions } {
  const fresh = sessions
    .filter((item) => item.startedAt >= retired.before)
    .sort((a, b) => b.startedAt - a.startedAt);
  if (fresh.length <= MAX_SESSIONS) return { sessions: fresh, retired };
  const kept = fresh.slice(0, MAX_SESSIONS);
  const dropped = fresh.slice(MAX_SESSIONS);
  const earliest = Math.min(...dropped.map((item) => item.startedAt));
  return {
    sessions: kept,
    retired: {
      before: kept[kept.length - 1].startedAt,
      sessions: retired.sessions + dropped.length,
      seconds: retired.seconds + dropped.reduce((total, item) => total + item.seconds, 0),
      firstAt: retired.firstAt > 0 ? Math.min(retired.firstAt, earliest) : earliest,
    },
  };
}

/** The history with this sitting in it: newest first, one copy per id. */
export function withSession(
  sessions: SessionRecord[],
  record: SessionRecord,
  retired: RetiredSessions = NO_RETIRED,
): { sessions: SessionRecord[]; retired: RetiredSessions } {
  return capSessions([record, ...sessions.filter((item) => item.id !== record.id)], retired);
}

/**
 * Writes a sitting to storage before returning.
 *
 * The provider normally saves state in an effect, and React runs no effects
 * once a page is unloading, so a sitting flushed on `pagehide` was never
 * written. This edits what is stored and leaves every other field as it is;
 * the effect writes the same sitting again whenever it next gets to run.
 */
export function saveSessionNow(
  store: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  record: SessionRecord,
): void {
  try {
    const state = JSON.parse(store.getItem(key) ?? '{}') as { sessions?: unknown; retiredSessions?: unknown };
    const sessions = Array.isArray(state.sessions) ? (state.sessions as SessionRecord[]) : [];
    const next = withSession(sessions, record, validRetired(state.retiredSessions) ?? NO_RETIRED);
    store.setItem(key, JSON.stringify({ ...state, sessions: next.sessions, retiredSessions: next.retired }));
  } catch {
    // Blocked or full storage: the sitting still counts for this visit.
  }
}
