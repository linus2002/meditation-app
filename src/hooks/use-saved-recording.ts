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
 * Looked up again when `saved` changes, so a session saved or removed while
 * its screen is open starts using (or stops using) the copy.
 */
export function useSavedRecording(src: string | undefined, saved: boolean): string | undefined {
  const [local, setLocal] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!src || !isNativeShell()) return undefined;
    let cancelled = false;
    let created: string | null = null;
    void savedRecordingUrl(src).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      created = url;
      setLocal(url);
    });
    return () => {
      cancelled = true;
      setLocal(null);
      if (created) URL.revokeObjectURL(created);
    };
  }, [src, saved]);

  return local ?? src;
}
