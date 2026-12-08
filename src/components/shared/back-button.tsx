'use client';

import { ChevronsLeft } from 'lucide-react';

import { useBack } from '@/hooks/use-back';
import { cn } from '@/lib/utils';

interface BackButtonProps {
  fallbackHref?: string;
  /**
   * `default` sits on the page: muted ink, no fill. `media` sits on artwork,
   * video or a colour field: a dark glass disc with a white glyph, readable
   * over anything in either theme.
   */
  tone?: 'default' | 'media';
  /** `md` is 36px (with a 44px tap area); `lg` is 40px. */
  size?: 'md' | 'lg';
  /** Replaces the plain Back, for a screen that steps back within itself first. */
  onClick?: () => void;
  label?: string;
  className?: string;
}

/** The app's one Back control, for screens that lay out their own header. */
export function BackButton({
  fallbackHref,
  tone = 'default',
  size = 'md',
  onClick,
  label = 'Go back',
  className,
}: BackButtonProps) {
  const goBack = useBack(fallbackHref);
  return (
    <button
      type="button"
      onClick={onClick ?? goBack}
      aria-label={label}
      className={cn(
        'tap-target flex shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
        size === 'lg' ? 'h-10 w-10' : 'h-9 w-9',
        tone === 'media'
          ? 'border border-white/15 bg-black/30 text-white backdrop-blur-md hover:bg-black/45'
          : 'text-ink-muted hover:bg-overlay/[0.06] hover:text-ink',
        className,
      )}
    >
      <ChevronsLeft className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}
