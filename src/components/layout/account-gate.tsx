'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { currentPath, loginHref, useAccountStatus } from '@/hooks/use-account';

/**
 * Screens that start a practice or hold the reader's own entries. A guest can
 * browse everything else, and is sent to sign in on opening one of these,
 * then brought straight back here afterwards.
 *
 * A trailing slash marks "anything beneath, but not the list itself": a guest
 * may look through /yoga, but not start /yoga/<session>.
 *
 * Help is open to guests: someone who can't sign in is who needs it most.
 * So is Kapwa, the centre tab: it answers from the app's own guide (and the
 * AI, which takes guests too), keeps its chat under the guest's own key on
 * this phone, and anything it offers to start is gated where it opens.
 */
const MEMBER_ROUTES = [
  '/player/',
  '/timer',
  '/yoga/',
  '/activities',
  '/insights',
  '/stories/',
  '/support/',
  '/reflections',
  '/assessment',
  '/mixes',
  '/calendar',
  '/mix-play',
  '/soundscape-mixer',
  '/soundscape-player',
];

export function isMemberRoute(pathname: string): boolean {
  // The mobile build exports with trailing slashes: /timer/ is /timer.
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  return MEMBER_ROUTES.some((route) =>
    route.endsWith('/') ? path.startsWith(route) : path === route || path.startsWith(`${route}/`),
  );
}

/**
 * Each screen served by the tab shell, app/(app): the screens drawn with the
 * bottom bar. A trailing slash marks the pages beneath (/programs/<id>), as
 * above. Kept in step with that folder by a test.
 */
export const SHELL_PAGES = [
  '/calendar',
  '/discover',
  '/downloads',
  '/favorites',
  '/help',
  '/home',
  '/kapwa',
  '/meditations',
  '/mixes',
  '/notifications',
  '/profile',
  '/programs/',
  '/reflections',
  '/rooms',
  '/sleep',
  '/sound-studio',
  '/stories',
  '/support',
  '/yoga',
];

/** Whether the screen at `pathname` is drawn inside the tab shell, bottom bar and all. */
export function isShellRoute(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  // Exact, since a story or yoga session (/stories/x) opens full screen, outside the shell.
  return SHELL_PAGES.some((page) =>
    page.endsWith('/') ? path.startsWith(page) && !path.slice(page.length).includes('/') : path === page,
  );
}

/** True while a gated screen inside the tab shell waits to know who is reading. */
const HoldContext = React.createContext(false);

export function AccountGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const status = useAccountStatus();
  const gated = isMemberRoute(pathname);

  React.useEffect(() => {
    if (gated && status === 'guest') router.replace(loginHref(currentPath()));
  }, [gated, status, router]);

  // Nothing of a gated screen renders until the account is known, so a guest
  // never hears a session start before being moved on. Inside the tab shell
  // the shell stays, bottom bar and all, and only the screen waits
  // (AccountHold); elsewhere the whole screen does.
  if (gated && status !== 'member') {
    if (isShellRoute(pathname)) return <HoldContext.Provider value>{children}</HoldContext.Provider>;
    return <div className="min-h-full bg-canvas" aria-hidden="true" />;
  }
  return <>{children}</>;
}

/**
 * The tab shell's page area: the page itself, or `placeholder` while
 * AccountGate holds a members-only screen.
 */
export function AccountHold({ children, placeholder }: { children: React.ReactNode; placeholder: React.ReactNode }) {
  return <>{React.useContext(HoldContext) ? placeholder : children}</>;
}
