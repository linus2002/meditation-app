'use client';

import * as React from 'react';

import { useAccountStatus } from '@/hooks/use-account';
import { syncStudioWithAccount } from '@/hooks/use-soundscapes';
import { fetchResume, memberId, pushResume, syncSessions, watchResumeChanges } from '@/lib/cloud-sync';
import { mergeRemoteResume } from '@/lib/resume';
import { claimGuestLikes } from '@/lib/video-likes';
import { useApp } from '@/providers/app-provider';

/**
 * Brings this phone and the reader's account level, once per launch and again
 * on signing in: sittings, the places sessions were left and Sound Studio go
 * up, and what another phone added comes down. After that, each change follows on its own
 * (see lib/cloud-sync). The app can stay open for days on a phone, so the
 * sittings and places are levelled again when the connection comes back and
 * when the app returns to the screen (at most every few minutes): a sitting
 * that failed to go up offline gets another try, and another phone's arrive.
 *
 * Only ever this reader's own history: each account has its own store on the
 * phone, and `memberId` refuses any other (see lib/account-scope).
 */
/** Back online: soon, but not on every flicker of the signal. */
const ONLINE_GAP_MS = 60_000;
/** Back on screen: the history is read in full, so not on every glance. */
const FOREGROUND_GAP_MS = 10 * 60_000;

export function CloudSync() {
  const { hydrated, sessions, mergeSessions } = useApp();
  const status = useAccountStatus();
  const sessionsRef = React.useRef(sessions);
  sessionsRef.current = sessions;
  const syncedForRef = React.useRef<string | null>(null);
  /** When the sittings were last levelled, for spacing out the catch-ups. */
  const lastSyncRef = React.useRef(0);
  const syncingRef = React.useRef(false);

  React.useEffect(() => {
    if (!hydrated || status !== 'member') return;
    watchResumeChanges();
    let cancelled = false;

    void (async () => {
      const userId = await memberId();
      if (!userId || cancelled || syncedForRef.current === userId) return;
      syncedForRef.current = userId;

      // Sound Studio has its own store and backup, so it doesn't wait on the practice history.
      void syncStudioWithAccount();

      lastSyncRef.current = Date.now();
      const merged = await syncSessions(() => sessionsRef.current);
      if (cancelled || merged === null) return;
      mergeSessions(merged);

      const remote = await fetchResume();
      if (remote) await pushResume(mergeRemoteResume(remote));
      await claimGuestLikes(() => undefined);
    })();

    return () => {
      cancelled = true;
    };
  }, [hydrated, status, mergeSessions]);

  // Catching up later in a long-lived app: back online, or back on screen.
  React.useEffect(() => {
    if (!hydrated || status !== 'member') return;
    let cancelled = false;
    const catchUp = async (minGapMs: number) => {
      if (syncingRef.current || !syncedForRef.current) return;
      if (Date.now() - lastSyncRef.current < minGapMs) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      syncingRef.current = true;
      lastSyncRef.current = Date.now();
      try {
        const merged = await syncSessions(() => sessionsRef.current);
        if (cancelled || merged === null) return;
        mergeSessions(merged);
        const remote = await fetchResume();
        if (!cancelled && remote) await pushResume(mergeRemoteResume(remote));
      } finally {
        syncingRef.current = false;
      }
    };
    const onOnline = () => void catchUp(ONLINE_GAP_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void catchUp(FOREGROUND_GAP_MS);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hydrated, status, mergeSessions]);

  // Signing out lets the next sign-in, whoever it is, sync afresh.
  React.useEffect(() => {
    if (status === 'guest') syncedForRef.current = null;
  }, [status]);

  return null;
}
