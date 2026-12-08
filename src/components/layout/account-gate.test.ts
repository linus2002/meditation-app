import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { isMemberRoute, isShellRoute, SHELL_PAGES } from './account-gate';

describe('isMemberRoute', () => {
  it('locks screens that start a practice or hold personal entries', () => {
    for (const path of [
      '/player/open-heart',
      '/timer',
      '/yoga/sun-salutation',
      '/activities',
      '/insights',
      '/stories/lighthouse',
      '/support/two-minutes',
      '/reflections',
      '/assessment',
      '/mixes',
      '/calendar',
      '/mix-play',
    ]) {
      expect(isMemberRoute(path), path).toBe(true);
    }
  });

  it('leaves browsing screens open to guests', () => {
    for (const path of ['/', '/home', '/kapwa', '/kapwa/', '/meditations', '/yoga', '/stories', '/support', '/sleep', '/discover', '/programs/calm', '/search', '/profile', '/login', '/welcome']) {
      expect(isMemberRoute(path), path).toBe(false);
    }
  });

  it('reads the mobile build’s trailing slashes the same way', () => {
    expect(isMemberRoute('/timer/')).toBe(true);
    expect(isMemberRoute('/player/open-heart/')).toBe(true);
    expect(isMemberRoute('/yoga/')).toBe(false);
    expect(isMemberRoute('/home/')).toBe(false);
  });

  it('does not match a route that only shares a prefix', () => {
    expect(isMemberRoute('/timers')).toBe(false);
    expect(isMemberRoute('/kapwa-info')).toBe(false);
  });
});

/** Every page address under app/(app), with a dynamic segment written as "x". */
function shellPageAddresses(): string[] {
  const root = join(process.cwd(), 'src', 'app', '(app)');
  const found: string[] = [];
  const walk = (dir: string, address: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, `${address}/${name.startsWith('[') ? 'x' : name}`);
      else if (name === 'page.tsx') found.push(address || '/');
    }
  };
  walk(root, '');
  return found;
}

describe('isShellRoute', () => {
  it('knows every screen drawn inside the tab shell, and no other', () => {
    const pages = shellPageAddresses();
    for (const page of pages) expect(isShellRoute(page), page).toBe(true);
    // Each entry in the list is still a page there.
    for (const entry of SHELL_PAGES) {
      const address = entry.endsWith('/') ? `${entry}x` : entry;
      expect(pages, entry).toContain(address);
    }
  });

  it('leaves out full-screen pages, whose whole screen waits instead', () => {
    for (const path of ['/player/x', '/stories/lighthouse', '/yoga/flow', '/insights', '/activities', '/timer', '/support/two-minutes', '/mixes/extra']) {
      expect(isShellRoute(path), path).toBe(false);
    }
    expect(isShellRoute('/mixes/')).toBe(true);
    expect(isShellRoute('/programs/calm/')).toBe(true);
  });
});
