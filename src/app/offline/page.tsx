import Link from 'next/link';
import { CloudOff } from 'lucide-react';

import { gradientButtonClass } from '@/components/shared/gradient-button';

/**
 * Served by the service worker when a page is requested that was never cached
 * and there is no connection. Rare — the whole app is precached on install —
 * but better than the browser's own error page.
 */
export default function OfflinePage() {
  return (
    <div className="relative flex min-h-full flex-col items-center justify-center px-8 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-overlay/[0.06]">
        <CloudOff className="h-6 w-6 text-ink-soft" strokeWidth={1.6} />
      </span>

      <h1 className="mt-5 text-[1.375rem] font-medium leading-tight tracking-[-0.015em] text-ink">
        No connection
      </h1>
      <p className="mx-auto mt-2.5 max-w-[260px] text-caption leading-relaxed text-ink-muted">
        This part of Serenity has not been saved to your device yet. Your sessions, sounds and
        reflections all still work offline.
      </p>

      <Link
        href="/home"
        className={gradientButtonClass('action', 'mt-7 h-12 px-6 text-body-sm')}
      >
        Back to Serenity
      </Link>
    </div>
  );
}
