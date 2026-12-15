'use client';

import * as React from 'react';

import { isNativeShell } from '@/lib/offline-downloads';
import { savedRecordingUrl } from '@/lib/native-downloads';

/**
 * The address to play a session's recording from: in the native app, the copy
 * saved on the phone when there is one (so it plays with no connection),
 * otherwise the recording on Sanity's CDN. On the web the service worker
 * answers for saved copies itself, so the CDN address is always right there.
 *
 * In the native app no address is given until the phone has been checked
 * (`resolving`): handing out the CDN address meanwhile would make an early
 * tap play from the network — failing offline for a session that is saved —
 * and then restart the recording when the saved copy turned up.
 *
 * Looked up again when `saved` changes, so a session saved or removed while
 * its screen is open starts using (or stops using) the copy. A second look
 * that finds the same copy keeps the address it has, so nothing restarts.
 */
export function useSavedRecording(
  src: string | undefined,
  saved: boolean,
): { src: string | undefined; resolving: boolean } {
  const native = isNativeShell();
  /** The saved copy's address, and the recording it is for. */
  const [local, setLocal] = React.useState<{ for: string; url: string | null } | null>(null);
  const localRef = React.useRef(local);
  localRef.current = local;

  React.useEffect(() => {
    if (!src || !native) return undefined;
    let cancelled = false;
    void savedRecordingUrl(src).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      const current = localRef.current;
      if (current?.for === src && current.url && url) {
        // Still saved: the copy already in use stays, so playback isn't restarted.
        URL.revokeObjectURL(url);
        return;
      }
      if (current?.for === src && current.url) URL.revokeObjectURL(current.url);
      setLocal({ for: src, url });
    });
    return () => {
      cancelled = true;
    };
  }, [src, saved, native]);

  // The copy is let go when the recording changes or the screen closes.
  React.useEffect(
    () => () => {
      const current = localRef.current;
      if (current?.url) URL.revokeObjectURL(current.url);
      setLocal(null);
    },
    [src],
  );

  if (!src || !native) return { src, resolving: false };
  if (local?.for !== src) return { src: undefined, resolving: true };
  return { src: local.url ?? src, resolving: false };
}
