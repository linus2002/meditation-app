'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail } from 'lucide-react';

import { CreateAccountSheet, EmailSignInSheet } from '@/components/auth/auth-sheets';
import { SerenityMark } from '@/components/onboarding/serenity-mark';
import { GradientButton } from '@/components/shared/gradient-button';
import { Sheet, SheetContent, SheetDescription, SheetHandle, SheetTitle } from '@/components/ui/sheet';
import { useAccountStatus } from '@/hooks/use-account';
import { useBack } from '@/hooks/use-back';
import { followAccountChange } from '@/lib/account-change';
import { answerGuestCarry, guestCarryQuestion } from '@/lib/account-scope';
import { loginLine } from '@/lib/login-copy';
import { safePath } from '@/lib/safe-path';

type OpenSheet = 'email' | 'create' | null;

/**
 * Sign in, straight after the onboarding tour or from Profile: the mark over a slow glow of the
 * app's blue and green, with Continue with Email, Create Account and a way to
 * skip. Each of the two opens as a sheet sliding up over this screen, and each
 * can hand over to the other.
 *
 * A guest may browse, but starting a session, the timer, yoga, a story or any
 * personal tool needs an account (see AccountGate). Skip goes to the home
 * screen to browse, or back to the screen they were on when sent here. Arriving with `?next=/player/x`, as a guest who tried to
 * start something does, comes back to it once signed in.
 *
 * Pinned to the dark palette, like the tour before it.
 */
export default function LoginPage() {
  const router = useRouter();
  const [sheet, setSheet] = React.useState<OpenSheet>(null);
  const [prefill, setPrefill] = React.useState('');

  // Where to return after signing in. Read once on mount; only an in-app path
  // is accepted, never another site.
  const [next, setNext] = React.useState<string | null>(null);
  React.useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('next');
    setNext(safePath(value));
  }, []);

  // Browsing on: back to where they were when a session asked them to sign in
  // (the yoga list, say), or home straight after the tour.
  const goHome = useBack('/home');
  const goOn = React.useCallback(() => router.replace(next ?? '/home'), [router, next]);

  // Already signed in (an old link, or Back onto this screen): nothing to do
  // here, so straight on to where they were headed. Read from the address
  // itself, since `next` above is only set after the first render.
  const accountStatus = useAccountStatus();
  // Once a sign-in sheet has opened, finishing is `signedIn`'s job: it may ask
  // a question first, which this jump would skip past.
  const signingInRef = React.useRef(false);
  if (sheet !== null) signingInRef.current = true;
  React.useEffect(() => {
    if (accountStatus !== 'member' || signingInRef.current) return;
    router.replace(safePath(new URLSearchParams(window.location.search).get('next')) ?? '/home');
  }, [accountStatus, router]);

  // Opening one sheet closes the other; the short pause lets the first slide
  // away before the next one slides up.
  const switchTo = (next: Exclude<OpenSheet, null>) => {
    setSheet(null);
    window.setTimeout(() => setSheet(next), 320);
  };

  // A new account means a fresh page, which also picks up the name on it
  // (see AppProvider). Writing the name here would save it as the guest's.
  const finish = () => {
    if (!followAccountChange()) goOn();
  };
  // Signed in to an existing account on a phone used as a guest: whose that
  // activity was is the reader's to say, before the page moves it.
  const [carryAsk, setCarryAsk] = React.useState<{ sittings: number } | null>(null);
  const signedIn = () => {
    const question = guestCarryQuestion();
    if (!question) {
      finish();
      return;
    }
    setSheet(null);
    setCarryAsk(question);
  };
  const answer = (carry: boolean) => {
    answerGuestCarry(carry);
    setCarryAsk(null);
    finish();
  };

  return (
    <div data-theme="dark" className="relative flex min-h-full flex-1 flex-col overflow-hidden bg-canvas">
      {/* The glow: blue drifting high, green low, both easing slowly about. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-1/3 -top-[12%] h-[65%] w-[140%] animate-drift rounded-full bg-[radial-gradient(closest-side,rgba(29,159,218,0.7),rgba(29,159,218,0))] blur-2xl" />
        <div className="absolute -right-1/3 bottom-[8%] h-[50%] w-[120%] animate-drift rounded-full bg-[radial-gradient(closest-side,rgba(97,166,68,0.5),rgba(97,166,68,0))] blur-2xl [animation-delay:-9s]" />
        <div className="absolute inset-0 bg-[radial-gradient(90%_55%_at_50%_45%,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0)_100%)]" />
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center px-7 pt-[calc(env(safe-area-inset-top,0px)+48px)]">
        <SerenityMark />
      </div>

      <div className="relative px-7 pb-7">
        <p className="text-center text-body-sm font-medium text-ink-soft">
          {loginLine(next)}
        </p>

        <GradientButton onClick={() => setSheet('email')} className="mt-5 h-[54px] w-full gap-2.5">
          <Mail className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
          Continue with Email
        </GradientButton>

        <button
          type="button"
          onClick={() => {
            setPrefill('');
            setSheet('create');
          }}
          className="mt-3 h-[54px] w-full rounded-full border border-overlay/30 text-[0.9375rem] font-medium text-ink transition-colors duration-150 hover:border-overlay/55 hover:bg-overlay/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          Create Account
        </button>

        <button
          type="button"
          onClick={goHome}
          className="mx-auto mt-6 flex min-h-10 items-center rounded-full px-4 text-body-sm font-medium text-ink transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          Browse as a guest
        </button>
        <p className="mt-1.5 text-center text-label text-ink-muted">
          Guests can look around. Sign in to start sessions.
        </p>
        <Link
          href="/help"
          className="mx-auto mt-3 flex min-h-10 w-fit items-center rounded-full px-4 text-label font-medium text-ink-muted underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          Trouble signing in? Get help
        </Link>
      </div>

      <EmailSignInSheet
        open={sheet === 'email'}
        onOpenChange={(open) => setSheet(open ? 'email' : null)}
        onSignedIn={signedIn}
        onCreateAccount={(email) => {
          setPrefill(email);
          switchTo('create');
        }}
      />
      <CreateAccountSheet
        open={sheet === 'create'}
        onOpenChange={(open) => setSheet(open ? 'create' : null)}
        initialEmail={prefill}
        onCreated={signedIn}
        onUseEmailSignIn={() => switchTo('email')}
      />

      <Sheet
        open={carryAsk !== null}
        // Dismissed: kept apart, the choice that gives nothing of anyone's away.
        onOpenChange={(open) => {
          if (!open && carryAsk) answer(false);
        }}
      >
        <SheetContent side="bottom" data-theme="dark" className="px-6 pb-[calc(env(safe-area-inset-bottom,0px)+28px)]">
          <SheetHandle />
          <SheetTitle className="mt-4 text-center">Add this phone’s activity to your account?</SheetTitle>
          <SheetDescription className="mx-auto mt-2 max-w-[320px] text-center text-body-sm leading-relaxed">
            {carryAsk && carryAsk.sittings > 0
              ? `Before you signed in, this phone recorded ${carryAsk.sittings} ${carryAsk.sittings === 1 ? 'sitting' : 'sittings'} and other activity.`
              : 'Before you signed in, this phone saved some activity.'}{' '}
            If it was you, add it to your account. If someone else used the phone, keep it separate.
          </SheetDescription>
          <div className="mt-6 flex flex-col gap-2">
            <GradientButton onClick={() => answer(true)} className="h-12 w-full">
              Add it to my account
            </GradientButton>
            <button
              type="button"
              onClick={() => answer(false)}
              className="h-12 w-full rounded-full text-body-sm font-medium text-ink-soft transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
            >
              Keep it separate
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
