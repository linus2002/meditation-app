import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  title?: string;
  body: React.ReactNode;
  /** A next step, usually a GradientButton (give it `mt-6`). */
  action?: React.ReactNode;
  /** `card` sits the message in a surface card, for a section within a screen. */
  tone?: 'plain' | 'card';
  className?: string;
}

/** What a list says when it has nothing in it yet. One look across the app. */
export function EmptyState({ icon: Icon, title, body, action, tone = 'plain', className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center text-center',
        tone === 'card' ? 'rounded-tile bg-surface px-4 py-8' : 'py-10',
        className,
      )}
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-overlay/[0.06]">
        <Icon className="h-6 w-6 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
      </span>
      {title ? <p className="mt-4 text-[0.9375rem] font-medium text-ink">{title}</p> : null}
      <p className={cn('max-w-[260px] text-caption leading-relaxed text-ink-muted', title ? 'mt-1.5' : 'mt-4')}>{body}</p>
      {action}
    </div>
  );
}
