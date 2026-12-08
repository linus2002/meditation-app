'use client';

import * as React from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    className={cn(
      'fixed inset-0 z-50 bg-canvas-deep/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
    ref={ref}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

const sheetVariants = cva(
  'fixed z-50 bg-canvas text-ink shadow-tile transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:duration-500',
  {
    variants: {
      side: {
        top: 'inset-x-0 top-0 border-b border-overlay/10 data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top',
        /*
         * The agreed bottom sheet: the page's own canvas, one 2rem radius, the
         * phone column's width, and room for the gesture bar. Sheets add only
         * their height limits and scrolling.
         */
        bottom:
          'inset-x-0 bottom-0 mx-auto max-w-[430px] rounded-t-[2rem] border-none px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-3 data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom',
        left: 'inset-y-0 left-0 h-full w-3/4 border-r border-overlay/10 data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm',
        right:
          'inset-y-0 right-0 h-full w-3/4 border-l border-overlay/10 data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm',
      },
    },
    defaultVariants: { side: 'bottom' },
  },
);

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = 'bottom', className, children, ...props }, ref) => (
  <SheetPrimitive.Portal>
    {/*
     * The overlay is portalled to <body>, outside any themed wrapper, so a sheet
     * that pins its own theme (the sign-in sheets are always dark) hands it to
     * the overlay too; otherwise a light-mode reader gets a pale veil over a
     * dark screen.
     */}
    <SheetOverlay data-theme={(props as { 'data-theme'?: string })['data-theme']} />
    <SheetPrimitive.Content ref={ref} className={cn(sheetVariants({ side }), className)} {...props}>
      {children}
      {/* A 44px target; on sheets that reach the top of the screen, below the status bar. */}
      <SheetPrimitive.Close className={cn(
        side === 'bottom' ? 'top-2.5' : 'top-[calc(env(safe-area-inset-top,0px)+10px)]',
        'absolute right-2.5 flex h-11 w-11 items-center justify-center rounded-full text-ink-muted opacity-80 transition hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
      )}>
        <X className="h-4 w-4" />
        <span className="sr-only">Close</span>
      </SheetPrimitive.Close>
    </SheetPrimitive.Content>
  </SheetPrimitive.Portal>
));
SheetContent.displayName = SheetPrimitive.Content.displayName;

/** The grab handle at the top of every bottom sheet. */
const SheetHandle = ({ className }: { className?: string }) => (
  <div aria-hidden="true" className={cn('relative mx-auto mb-5 h-1 w-10 rounded-full bg-overlay/30', className)} />
);
SheetHandle.displayName = 'SheetHandle';

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col space-y-1.5 p-6 text-left', className)} {...props} />
);
SheetHeader.displayName = 'SheetHeader';

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn('text-[1.25rem] font-medium leading-tight text-ink', className)}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn('mt-1 text-caption leading-relaxed text-ink-muted', className)}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHandle,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetOverlay,
};
