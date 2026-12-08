/**
 * How many screens deep into this visit the current history entry is, kept in
 * the entry's own state so it survives a reload and Back/Forward.
 *
 * Counting screen changes cannot tell a push from a replace: open the app (one
 * replace to /home), switch tabs (another replace), and a counter says there
 * is somewhere to go back to when there is not, so Back does nothing.
 */

const KEY = '__serenityDepth';
/** The screen (path only) an entry was opened from by a push, kept through replaces. */
const FROM_KEY = '__serenityFrom';
/** A depth handed across a full page load (a sign-in), in sessionStorage. */
export const CARRY_KEY = 'serenity.carry-depth';

type Kind = 'push' | 'replace';

export function depthOf(state: unknown): number {
  const value = state && typeof state === 'object' ? (state as Record<string, unknown>)[KEY] : undefined;
  return typeof value === 'number' && value >= 0 ? value : 0;
}

/** The screen this entry was opened from, if it was pushed from one in this visit. */
export function cameFrom(state: unknown): string | null {
  const value = state && typeof state === 'object' ? (state as Record<string, unknown>)[FROM_KEY] : undefined;
  return typeof value === 'string' ? value : null;
}

/**
 * The state to store for a new entry, given the entry it follows or replaces.
 * `here` is the address being left, noted on a push so the new entry knows
 * which screen is behind it.
 */
export function withDepth(data: unknown, kind: Kind, current: unknown, here?: string): Record<string, unknown> {
  const base = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const depth = depthOf(current) + (kind === 'push' ? 1 : 0);
  const from = kind === 'push' ? (here !== undefined ? pathOnly(here) : null) : cameFrom(current);
  return from !== null ? { ...base, [KEY]: depth, [FROM_KEY]: from } : { ...base, [KEY]: depth };
}

/** Strips the trailing slash the app build adds, and any query or hash. */
export function pathOnly(address: string): string {
  const path = address.split(/[?#]/)[0];
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** Whether the screen behind this one, in this visit, is `destination`. */
export function previousScreenIs(destination: string): boolean {
  if (typeof window === 'undefined' || depthOf(window.history.state) === 0) return false;
  return cameFrom(window.history.state) === pathOnly(destination);
}

/**
 * Steps back to the screen behind, then loads it afresh: for a sign-in opened
 * from the very screen it returns to (Profile's sign-in row), which would
 * otherwise leave that screen twice in the history, one behind the other.
 */
export function returnAndReload(): void {
  window.addEventListener('popstate', () => window.location.reload(), { once: true });
  window.history.back();
}

/** What to keep for the page about to load at `destination`, given the depth here. */
export function carryRecord(depth: number, destination: string): string {
  return JSON.stringify({ depth, path: pathOnly(destination) });
}

/**
 * The depth handed over for this page, if it was meant for it: the same
 * address, a positive depth, and only when the entry has none of its own.
 */
export function carriedDepth(raw: string | null, pathname: string, current: unknown): number | null {
  if (!raw || depthOf(current) > 0) return null;
  try {
    const record = JSON.parse(raw) as { depth?: unknown; path?: unknown };
    if (typeof record.depth !== 'number' || record.depth <= 0 || !Number.isInteger(record.depth)) return null;
    return record.path === pathOnly(pathname) ? record.depth : null;
  } catch {
    return null;
  }
}

/**
 * Before a full page load inside this visit (the fresh page after signing in,
 * see lib/account-change), keeps how deep the reader was, so Back on the new
 * page still returns to the screen before rather than to a fallback. The new
 * entry replaces the current one, so it sits at the same depth.
 */
export function carryDepthTo(destination: string): void {
  if (typeof window === 'undefined') return;
  const depth = depthOf(window.history.state);
  try {
    if (depth > 0) window.sessionStorage.setItem(CARRY_KEY, carryRecord(depth, destination));
    else window.sessionStorage.removeItem(CARRY_KEY);
  } catch {
    // Without storage Back falls back to the screen's fallback, as before.
  }
}

/** On a fresh page: takes up a depth carried over for it, once. */
function restoreCarriedDepth(write: History['replaceState']): void {
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(CARRY_KEY);
    if (raw) window.sessionStorage.removeItem(CARRY_KEY);
  } catch {
    return;
  }
  const depth = carriedDepth(raw, window.location.pathname, window.history.state);
  if (depth === null) return;
  const base = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
  write({ ...base, [KEY]: depth }, '');
}

let installed = false;
/** The browser's own replaceState, before the wrap: it writes a depth as given. */
let rawReplace: History['replaceState'] | null = null;

/**
 * Wraps the History API so every entry carries its depth. Next.js's own
 * router goes through these same two calls, so its state is kept as it is.
 */
export function trackHistoryDepth(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const { history } = window;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  rawReplace = replace;
  restoreCarriedDepth(replace);
  history.pushState = (data, unused, url) =>
    push(withDepth(data, 'push', history.state, window.location.pathname), unused, url);
  history.replaceState = (data, unused, url) => replace(withDepth(data, 'replace', history.state), unused, url);
}

/** Whether Back stays inside the app. */
export function hasEarlierScreen(): boolean {
  return typeof window !== 'undefined' && depthOf(window.history.state) > 0;
}

/**
 * For a page reached by a full load from another screen of this app, which
 * starts with no depth: an address the app doesn't have is loaded afresh
 * rather than swapped in. Counts the screen it came from, so Back returns
 * there instead of going home. Only when the browser says it came from this
 * site, by a link rather than a reload, with an entry behind it.
 */
export function adoptEarlierScreen(): boolean {
  if (typeof window === 'undefined' || hasEarlierScreen() || window.history.length < 2) return false;
  let fromHere = false;
  try {
    fromHere = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
  } catch {
    fromHere = false;
  }
  const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!fromHere || (entry && entry.type !== 'navigate')) return false;
  // Past the wrap, which would put a replace back at the current depth.
  const write = rawReplace ?? window.history.replaceState.bind(window.history);
  write(withDepth(window.history.state, 'push', window.history.state), '');
  return true;
}
