'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { followAccountChange } from '@/lib/account-change';
import { storedAccount } from '@/lib/account-scope';
import { accountsAvailable, AUTH_CHANGE_EVENT } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase/client';

/**
 * Whether the reader is signed in.
 *
 * `member` is a real account with an email. An anonymous Supabase account (the
 * kind video likes create) is still a `guest`. A build with no way to sign in
 * at all treats everyone as a member, so missing keys never lock the app.
 */
export type AccountStatus = 'loading' | 'guest' | 'member';

let status: AccountStatus = 'loading';
let started = false;
const listeners = new Set<() => void>();

function set(next: AccountStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

function refresh() {
  // A different reader gets a fresh page; this one must not redraw as theirs.
  if (followAccountChange()) return;
  set(storedAccount() ? 'member' : 'guest');
}

/** Starts watching once, for the life of the page. */
function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  if (!accountsAvailable()) {
    set('member');
    return;
  }
  refresh();
  // Supabase asks that its own calls are not made inside this callback, so the
  // re-read waits a tick.
  getSupabase()?.auth.onAuthStateChange(() => window.setTimeout(refresh, 0));
  window.addEventListener(AUTH_CHANGE_EVENT, refresh);
  // Signed in or out in another tab, or this page brought back from history.
  window.addEventListener('storage', refresh);
  window.addEventListener('pageshow', refresh);
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAccountStatus(): AccountStatus {
  return React.useSyncExternalStore(
    subscribe,
    () => status,
    () => 'loading',
  );
}

/** The sign-in screen, set to come back to `next` afterwards. */
export function loginHref(next?: string): string {
  return next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
}

/** The current path and query, for `loginHref`. */
export function currentPath(): string {
  return window.location.pathname + window.location.search;
}

/**
 * For a control that starts something in place (a soundscape, say): returns a
 * check that is true for a member, and otherwise sends a guest to sign in.
 *
 * A tap that lands while the account is still being read (the first moments
 * after the app opens) isn't dropped: it waits for the answer. Pass `proceed`,
 * the action to run once the reader turns out to be a member; a guest is sent
 * to sign in either way. `proceed` only runs in that waiting case: when the
 * check returns true the caller carries on itself, as before.
 */
export function useRequireAccount(): (proceed?: () => void) => boolean {
  const accountStatus = useAccountStatus();
  const router = useRouter();
  // The latest tap made while waiting, if any; null when nothing is waiting.
  const pending = React.useRef<{ proceed?: () => void } | null>(null);
  // Read when called, not when made, so a `proceed` from an earlier render
  // that checks again sees the answer rather than the wait.
  const statusRef = React.useRef(accountStatus);
  statusRef.current = accountStatus;

  React.useEffect(() => {
    const waiting = pending.current;
    if (!waiting || accountStatus === 'loading') return;
    pending.current = null;
    if (accountStatus === 'member') waiting.proceed?.();
    else router.push(loginHref(currentPath()));
  }, [accountStatus, router]);

  return React.useCallback(
    (proceed?: () => void) => {
      const now = statusRef.current;
      if (now === 'member') return true;
      if (now === 'guest') router.push(loginHref(currentPath()));
      else pending.current = { proceed };
      return false;
    },
    [router],
  );
}
