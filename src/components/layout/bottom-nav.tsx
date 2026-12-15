'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Flower2, Home, Moon, PersonStanding, type LucideIcon } from 'lucide-react';

import { KapwaIcon } from '@/components/kapwa/kapwa-icon';
import { isTabRoot, normalizePath } from '@/hooks/use-back';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  icon?: LucideIcon;
  /** The raised centre button, drawn with Kapwa's own mark. */
  featured?: boolean;
}

/**
 * Five destinations, each named for what the screen actually holds: the home
 * feed, the meditations library, Kapwa (the built-in guide, raised in the
 * middle), yoga and the sleep screen. Profile lives behind the avatar at the
 * top of the home screen instead. Icon over label, so the glyph is never the
 * only thing telling you where a tab goes.
 */
const NAV_ITEMS: NavItem[] = [
  { href: '/home', label: 'Home', icon: Home },
  { href: '/meditations', label: 'Meditations', icon: Flower2 },
  { href: '/kapwa', label: 'Kapwa', featured: true },
  { href: '/yoga', label: 'Yoga', icon: PersonStanding },
  { href: '/sleep', label: 'Sleep', icon: Moon },
];

/** Screens under a tab without being inside its path, lit as that tab. */
const PARENT_TAB: { prefix: string; tab: string }[] = [
  { prefix: '/programs', tab: '/meditations' },
  { prefix: '/discover', tab: '/meditations' },
  { prefix: '/stories', tab: '/sleep' },
];

function tabFor(path: string): string {
  const parent = PARENT_TAB.find(({ prefix }) => path === prefix || path.startsWith(`${prefix}/`));
  return parent ? parent.tab : path;
}

export function BottomNav() {
  const pathname = usePathname();

  // The highlight moves on tap rather than when the route commits. Waiting for
  // the commit makes a tab bar feel unresponsive even when the swap is quick.
  const [tapped, setTapped] = React.useState<string | null>(null);
  React.useEffect(() => setTapped(null), [pathname]);

  const activePath = tabFor(normalizePath(tapped ?? pathname));

  // Hopping between tabs swaps the screen instead of stacking it, so Back
  // doesn't replay every tab visited. Leaving a deeper screen (a program, say)
  // via the bar still pushes, so Back can return to it.
  const onTabRoot = isTabRoot(pathname);

  // Shares the bar's height as --nav-h, so a chat's message box (ChatDock) can
  // sit right above it.
  const navRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return undefined;
    const write = () =>
      document.documentElement.style.setProperty('--nav-h', `${Math.round(nav.getBoundingClientRect().height)}px`);
    write();
    const observer = new ResizeObserver(write);
    observer.observe(nav);
    return () => {
      observer.disconnect();
      // Off the tab screens there is no bar: toasts and docks fall back to their default.
      document.documentElement.style.removeProperty('--nav-h');
    };
  }, []);

  return (
    <nav
      ref={navRef}
      aria-label="Primary"
      className="sticky bottom-0 z-20 shrink-0 bg-canvas px-2 pb-3.5 pt-2 max-[374px]:px-1"
    >
      {/* Shared gradient definition for whichever destination is active. */}
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <defs>
          <linearGradient id="nav-active-gradient" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#1D9FDA" />
            <stop offset="100%" stopColor="#61A644" />
          </linearGradient>
        </defs>
      </svg>

      <ul className="grid grid-cols-5">
        {NAV_ITEMS.map(({ href, label, icon: Icon, featured }) => {
          const isActive = activePath === href || activePath.startsWith(`${href}/`);
          return (
            <li key={href} className="flex justify-center">
              <Link
                href={href}
                prefetch
                replace={onTabRoot}
                aria-current={normalizePath(pathname) === href ? 'page' : undefined}
                onClick={() => setTapped(href)}
                className={cn(
                  'flex w-full flex-col items-center gap-1 rounded-2xl px-0.5 py-1.5',
                  'transition-transform duration-100',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/70',
                  isActive ? 'scale-105' : 'scale-100 hover:scale-105',
                )}
              >
                {featured ? (
                  // Raised above the bar, so the guide reads as the centre of the app.
                  // The slot is icon-sized and the button floats out of it, so
                  // this label sits on the same line as the others.
                  <span className="relative h-[22px] w-[22px]">
                    <span
                      className={cn(
                        // The brand blue into green, glassed over: a sheen from the
                        // top-left, a deeper tint at the bottom-right and a thin
                        // bright rim. No drop shadow.
                        'absolute bottom-1.5 left-1/2 flex h-[52px] w-[52px] -translate-x-1/2 items-center justify-center overflow-hidden rounded-full',
                        'bg-[linear-gradient(135deg,#1D9FDA_0%,#2FB8B4_52%,#61A644_100%)]',
                        isActive
                          ? 'ring-2 ring-aurora-blue/60 ring-offset-2 ring-offset-canvas'
                          : 'ring-1 ring-inset ring-white/35',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 bg-[radial-gradient(120%_90%_at_22%_12%,rgba(255,255,255,0.55)_0%,rgba(255,255,255,0.12)_42%,rgba(255,255,255,0)_62%)]"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 bg-[radial-gradient(90%_80%_at_85%_95%,rgba(6,40,60,0.35)_0%,rgba(6,40,60,0)_60%)]"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -left-2 top-[46%] h-3 w-[140%] -rotate-[24deg] bg-white/15 blur-[2px]"
                      />
                      {/* The mark in white, so it reads on the gradient. */}
                      <KapwaIcon className="relative h-8 w-8 brightness-0 invert" />
                    </span>
                  </span>
                ) : Icon ? (
                  <Icon
                    className="h-[22px] w-[22px]"
                    strokeWidth={isActive ? 2 : 1.8}
                    stroke={isActive ? 'url(#nav-active-gradient)' : 'rgb(var(--nav-idle))'}
                    fill="none"
                  />
                ) : null}
                {/* The active label picks up the same gradient as its icon. */}
                <span
                  className={cn(
                    // Never under 12px. Up to 374px wide the letters close up a little
                    // and the bar's side padding shrinks, so "Meditations" clears the
                    // Kapwa button on a 360px phone without a smaller size.
                    'whitespace-nowrap text-label font-medium leading-none tracking-[0.01em] max-[374px]:tracking-[-0.02em]',
                    isActive
                      ? 'bg-nav-active bg-clip-text text-transparent'
                      : 'text-[rgb(var(--nav-idle))]',
                  )}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
