'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Share2 } from 'lucide-react';

import { GradientButton } from '@/components/shared/gradient-button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { decodeRecipe, encodeRecipe, recipeLink } from '@/lib/sound-studio-picks';
import type { SoundscapeDraft } from '@/lib/sound-studio';
import { useSoundStudio } from '@/providers/sound-studio-provider';

const sheetClass =
  'mx-auto max-h-[92dvh] max-w-[430px] overflow-y-auto border-none bg-canvas px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 text-ink';

/**
 * Where a shared link should point. Set NEXT_PUBLIC_SITE_URL to the app's
 * website; without it, the web app links to itself and the phone app shares a
 * code instead (a phone app's own address can't be opened by anyone else).
 */
function siteUrl(): string | null {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (bridge?.isNativePlatform?.()) return null;
  return window.location.origin;
}

/** Shares a soundscape as a link (or a code) that opens it in someone else's Sound Studio. */
export function ShareSheet({
  open,
  onOpenChange,
  draft,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: SoundscapeDraft;
}) {
  const [copied, setCopied] = React.useState(false);
  const code = React.useMemo(() => (open ? encodeRecipe(draft) : ''), [open, draft]);
  const link = recipeLink(code, siteUrl());
  const text = link ?? code;
  const hasRecordings = draft.extras.cues.some((cue) => cue.kind === 'recording');
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const share = async () => {
    const title = draft.name.trim() || 'A soundscape';
    try {
      await navigator.share(
        link
          ? { title, text: `${title}, made in Serenity's Sound Studio`, url: link }
          : { title, text: `${title}, made in Serenity's Sound Studio. Open Sound Studio, tap "Open a shared soundscape" and paste this code:\n\n${code}` },
      );
    } catch {
      // Closed without sharing.
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetClass}>
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
        <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">Share this soundscape</SheetTitle>
        <SheetDescription className="mt-1 text-caption leading-relaxed text-ink-muted">
          {link
            ? 'Anyone with Serenity can open this link to hear your soundscape and make it their own.'
            : 'Send this code. In Sound Studio, they tap “Open a shared soundscape” and paste it.'}
        </SheetDescription>

        <p className="mt-4 max-h-28 overflow-y-auto break-all rounded-2xl bg-surface p-3.5 font-mono text-label leading-relaxed text-ink-soft">
          {text}
        </p>
        {hasRecordings ? (
          <p className="mt-2 text-label leading-snug text-ink-faint">
            Your voice recordings stay on this phone and aren’t included.
          </p>
        ) : null}

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={() => void copy()}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border border-overlay/20 text-caption font-medium text-ink transition-colors hover:border-overlay/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
          >
            {copied ? <Check className="h-4 w-4" strokeWidth={2} /> : <Copy className="h-4 w-4" strokeWidth={1.8} />}
            {copied ? 'Copied' : link ? 'Copy link' : 'Copy code'}
          </button>
          {canShare ? (
            <GradientButton onClick={() => void share()} className="h-12 flex-1">
              <Share2 className="mr-2 h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              Share
            </GradientButton>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Opens a soundscape someone shared, from their link or code. */
export function OpenSharedSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { loadDraft } = useSoundStudio();
  const [value, setValue] = React.useState('');
  const [failed, setFailed] = React.useState(false);

  const openIt = () => {
    const draft = decodeRecipe(value);
    if (!draft) {
      setFailed(true);
      return;
    }
    loadDraft(draft);
    onOpenChange(false);
    setValue('');
    router.push('/soundscape-mixer');
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className={sheetClass}>
        <div aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-overlay/30" />
        <SheetTitle className="mt-5 text-[1.25rem] font-medium leading-tight">Open a shared soundscape</SheetTitle>
        <SheetDescription className="mt-1 text-caption leading-relaxed text-ink-muted">
          Paste the link or code someone sent you. It opens in the mixer, to play or save as your own.
        </SheetDescription>
        <label htmlFor="shared-code" className="sr-only">
          Link or code
        </label>
        <textarea
          id="shared-code"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setFailed(false);
          }}
          rows={3}
          placeholder="Paste here"
          className="mt-4 w-full resize-none rounded-2xl bg-surface px-4 py-3 font-mono text-label leading-relaxed text-ink placeholder:font-sans placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        />
        {failed ? (
          <p role="alert" className="mt-2 text-caption leading-snug text-destructive">
            That doesn’t look like a whole soundscape. Check that all of it was copied.
          </p>
        ) : null}
        <GradientButton onClick={openIt} disabled={!value.trim()} className="mt-4 h-12 w-full">
          Open it
        </GradientButton>
      </SheetContent>
    </Sheet>
  );
}
