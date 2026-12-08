import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';

import { cn } from '@/lib/utils';

interface GradientButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean;
  /** `action` is the full-width Get Started pill; `analytics` is the bleed pill. */
  tone?: 'action' | 'analytics';
}

/**
 * The primary call-to-action pill's classes, for a server-rendered link that
 * cannot take the component.
 */
export function gradientButtonClass(tone: 'action' | 'analytics' = 'action', className?: string) {
  return cn(
    'relative inline-flex items-center justify-center rounded-full text-[0.9375rem] font-medium text-white',
    'transition-[transform,filter] duration-200 ease-out hover:brightness-105 active:scale-[0.985]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
    'disabled:pointer-events-none disabled:opacity-60',
    tone === 'action' ? 'bg-aurora-blue-strong shadow-pill' : 'bg-aurora-blue-strong',
    className,
  );
}

/**
 * The primary call-to-action pill. Filled with the deep brand blue rather
 * than #1D9FDA so its white label reads at 5.0:1 (the bright blue gave ~3:1).
 */
export const GradientButton = React.forwardRef<HTMLButtonElement, GradientButtonProps>(
  ({ className, asChild = false, tone = 'action', ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp ref={ref} className={gradientButtonClass(tone, className)} {...props} />;
  },
);
GradientButton.displayName = 'GradientButton';
