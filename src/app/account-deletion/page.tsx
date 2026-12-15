import Link from 'next/link';

import { BackButton } from '@/components/shared/back-button';
import { gradientButtonClass } from '@/components/shared/gradient-button';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Delete your account — Serenity',
  description: 'How to delete your Serenity account and the data kept with it.',
};

/**
 * The public page app stores ask for: how to delete an account, readable
 * without the app installed. Deleting itself happens on Profile, after
 * signing in, in the app or on the web.
 */
export default function AccountDeletionPage() {
  return (
    <main className="min-h-full bg-canvas px-6 pb-12 pt-[calc(env(safe-area-inset-top,0px)+16px)] text-ink">
      {/* Opened from Profile (Delete account's "More about deleting"), Back returns there; opened from a store listing, it goes to Profile too. */}
      <BackButton fallbackHref="/profile" className="-ml-2.5 mb-3" />
      <h1 className="text-[1.5rem] font-medium leading-tight">Delete your Serenity account</h1>

      <ol className="mt-6 list-decimal space-y-2 pl-5 text-body-sm leading-relaxed text-ink-soft">
        <li>Open the Serenity app, or this site in your phone’s or tablet’s browser.</li>
        <li>Sign in with the email you use for your account.</li>
        <li>Go to Profile, then choose Delete account at the foot of the screen.</li>
        <li>Type DELETE to confirm.</li>
      </ol>

      <h2 className="mt-8 text-body-sm font-medium">What is deleted</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-body-sm leading-relaxed text-ink-soft">
        <li>Your sign-in and the sessions, places, ratings and likes synced to it.</li>
        <li>Your conversations with the Serenity team.</li>
        <li>Usage data shared for analytics, if you allowed it.</li>
        <li>Everything your account kept on the phone you delete it from.</li>
      </ul>
      <p className="mt-4 text-body-sm leading-relaxed text-ink-muted">
        Deletion is immediate and can’t be undone. Anything you kept on another phone without signing
        in stays on that phone until you remove the app.
      </p>

      <Link
        href="/profile"
        replace
        className={gradientButtonClass('action', 'mt-8 h-12 px-6 text-body-sm')}
      >
        Go to Profile
      </Link>
    </main>
  );
}
