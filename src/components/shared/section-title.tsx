import Link from 'next/link';

import { cn } from '@/lib/utils';

interface SectionTitleProps {
  children: React.ReactNode;
  /** Optional trailing link, styled to stay quieter than the title. */
  actionHref?: string;
  actionLabel?: string;
  /** Anything else to sit at the row's end (a count, a small button). */
  trailing?: React.ReactNode;
  /** `large` heads a screen's main block (a calendar month, a thread). */
  size?: 'default' | 'large';
  /** h2 by default; h3 for a section inside another. */
  as?: 'h2' | 'h3';
  id?: string;
  className?: string;
  titleClassName?: string;
}

/**
 * The one section heading: 15px Medium in soft ink, or the `large` 17px in
 * full ink. Use it rather than restyling an h2 inline.
 */
export function SectionTitle({
  children,
  actionHref,
  actionLabel,
  trailing,
  size = 'default',
  as: Heading = 'h2',
  id,
  className,
  titleClassName,
}: SectionTitleProps) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', className)}>
      <Heading
        id={id}
        className={cn(
          'font-medium',
          size === 'large'
            ? 'text-[1.0625rem] leading-snug text-ink'
            : 'text-[0.9375rem] leading-none text-ink-soft',
          titleClassName,
        )}
      >
        {children}
      </Heading>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="tap-target text-caption font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70"
        >
          {actionLabel}
        </Link>
      ) : null}
      {trailing}
    </div>
  );
}
