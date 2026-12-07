import { personalKey } from '@/lib/account-scope';

/**
 * The daily mood question that opens over the app: at most once a day for
 * each account, and not at all on a day the reader has already checked in.
 * Asking counts whether or not it's answered, so "Not now" means not again
 * until tomorrow.
 */

const STORAGE_KEY = 'serenity.mood-prompt.v1';

/** Whether to ask today, given the day it was last asked and today's check-in. */
export function shouldAskMood({
  today,
  lastAsked,
  checkedInToday,
}: {
  today: string;
  lastAsked: string | null;
  checkedInToday: boolean;
}): boolean {
  return !checkedInToday && lastAsked !== today;
}

/** The day the question was last shown on this phone, for this account. */
export function readLastAsked(): string | null {
  try {
    const value = window.localStorage.getItem(personalKey(STORAGE_KEY));
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function markAsked(today: string): void {
  try {
    window.localStorage.setItem(personalKey(STORAGE_KEY), today);
  } catch {
    // Storage blocked: it may ask again on the next launch, which is harmless.
  }
}
