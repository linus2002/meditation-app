import Link from 'next/link';
import { Compass } from 'lucide-react';

import { NotFoundBack } from '@/components/layout/not-found-back';
import { gradientButtonClass } from '@/components/shared/gradient-button';

/**
 * Any address the app does not have: a mistyped link, or a session removed
 * since a reminder or a shared link pointed at it.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-full flex-1 flex-col items-center justify-center bg-canvas px-8 text-center">
      <NotFoundBack />
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-overlay/[0.06]">
        <Compass className="h-6 w-6 text-ink-soft" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-[1.375rem] font-medium leading-tight text-ink">This page isn’t here</h1>
      <p className="mt-2 max-w-[300px] text-body-sm leading-relaxed text-ink-muted">
        It may have moved, or the session it showed is no longer in Serenity.
      </p>
      <Link
        href="/home"
        replace
        className={gradientButtonClass('action', 'mt-7 h-12 px-6 text-body-sm')}
      >
        Go to Home
      </Link>
    </div>
  );
}
