import { accountHasChanged, storedAccount } from '@/lib/account-scope';
import { track } from '@/lib/analytics';
import { carryDepthTo, previousScreenIs, returnAndReload } from '@/lib/history-depth';
import { safePath } from '@/lib/safe-path';

const JUST_SIGNED_IN = 'serenity.just-signed-in';

let leaving = false;

/**
 * Loads a fresh page when someone signs in or out, here or in another tab,
 * which is what keeps readers apart (see lib/account-scope). From the sign-in
 * screen that page is where they were headed. Returns whether it is happening.
 */
export function followAccountChange(): boolean {
  if (typeof window === 'undefined' || !accountHasChanged()) return false;
  if (leaving) return true;
  leaving = true;

  if (storedAccount()) {
    try {
      window.sessionStorage.setItem(JUST_SIGNED_IN, '1');
    } catch {
      // Only the analytics event is lost.
    }
  } else {
    track('signed_out');
  }

  const { pathname, search } = window.location;
  const here = pathname.replace(/\/$/, '');
  // The new page replaces this entry, so it keeps this entry's depth: Back
  // from it still returns to the screen before (lib/history-depth).
  if (here === '/login' || here === '/welcome') {
    const destination = safePath(new URLSearchParams(search).get('next')) ?? '/home';
    if (previousScreenIs(destination)) {
      // Opened from that very screen: step back onto it rather than stack it again.
      returnAndReload();
    } else {
      carryDepthTo(destination);
      window.location.replace(destination);
    }
  } else {
    carryDepthTo(pathname);
    window.location.reload();
  }
  return true;
}

/** True once, on the page that follows a sign-in. */
export function takeJustSignedIn(): boolean {
  try {
    const value = window.sessionStorage.getItem(JUST_SIGNED_IN) === '1';
    window.sessionStorage.removeItem(JUST_SIGNED_IN);
    return value;
  } catch {
    return false;
  }
}
