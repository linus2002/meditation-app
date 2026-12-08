/**
 * Who a Kapwa message counts against. Plain TypeScript, no Deno APIs, so the
 * app's tests cover it.
 */

/** A positive whole number from the environment, or the fallback: never "no limit". */
export function parseLimit(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/**
 * The quotas one message is taken from: the sender's own, and everyone's
 * together (the ceiling on the whole bill).
 *
 * Every caller has a Supabase account: a real one, or the anonymous kind the
 * app makes for someone signed out. Counting by address is not used: the
 * address a caller reports (the first x-forwarded-for value) is theirs to
 * choose. An anonymous account costs nothing to make, so it gets a smaller
 * allowance; Supabase Auth limits how many anonymous accounts one address
 * can create an hour, and the global ceiling bounds the rest.
 */
export function quotaSubjects({ userId, anonymous }: { userId: string; anonymous: boolean }): string[] {
  return [anonymous ? `anon:${userId}` : `user:${userId}`, 'global'];
}

/**
 * The app's context (its features and this reader's progress) as the model
 * sees it: data in a user message between fixed tags, never instructions. Any
 * tag-like text inside is removed so the data can't close the wrapper early.
 */
export function cleanContext(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<\/?\s*app_context\s*>/gi, '').slice(0, max).trim();
}
