import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A browser's history, as much of it as the back guard touches. Back is
 * asynchronous and fires `popstate`, as in a real browser.
 */
function fakeBrowser(startUrl: string) {
  const entries: { state: unknown; url: string }[] = [{ state: { tree: 'next' }, url: startUrl }];
  let index = 0;
  const listeners: ((event: { state: unknown }) => void)[] = [];

  const history = {
    get state() {
      return entries[index].state;
    },
    pushState(state: unknown, _title: string, url: string) {
      entries.splice(index + 1);
      entries.push({ state, url });
      index += 1;
    },
    replaceState(state: unknown, _title: string, url: string) {
      entries[index] = { state, url };
    },
    back() {
      setTimeout(() => {
        if (index === 0) return;
        index -= 1;
        for (const listener of listeners) listener({ state: entries[index].state });
      }, 0);
    },
  };

  const window = {
    history,
    location: {
      get href() {
        return entries[index].url;
      },
    },
    addEventListener: (_type: string, listener: (event: { state: unknown }) => void) => {
      listeners.push(listener);
    },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  };

  return {
    window,
    /** How many entries sit below the current one. */
    depth: () => index,
    url: () => entries[index].url,
    /** What the system Back (a browser or swipe Back) does. */
    pressBack: () => history.back(),
  };
}

/** Lets pending pops and timeouts run (Windows timers tick at ~16ms). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

let browser: ReturnType<typeof fakeBrowser>;
let guard: typeof import('@/lib/back-guard');

beforeEach(async () => {
  browser = fakeBrowser('/search');
  vi.stubGlobal('window', browser.window);
  // The module keeps its guards between calls; each test starts it afresh.
  vi.resetModules();
  guard = await import('@/lib/back-guard');
});

afterEach(async () => {
  // Let the last test's own timers finish before its window goes away.
  await settle();
  vi.unstubAllGlobals();
});

describe('back guard', () => {
  it('answers the first Back itself and leaves the screen where it is', async () => {
    const onBack = vi.fn();
    guard.registerBackGuard(onBack);
    expect(browser.depth()).toBe(1);

    browser.pressBack();
    await settle();
    expect(onBack).toHaveBeenCalledTimes(1);
    // Put back for the next Back while still guarding.
    expect(browser.depth()).toBe(1);
  });

  it('takes its extra entry away when the guard comes down, so the next Back is ordinary', async () => {
    const remove = guard.registerBackGuard(() => {});
    remove();
    await settle();
    expect(browser.depth()).toBe(0);
  });

  it('runs the guard for Android’s Back button too', () => {
    const onBack = vi.fn();
    guard.registerBackGuard(onBack);
    expect(guard.runBackGuard()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('does nothing for Android’s Back when no guard is up', () => {
    expect(guard.runBackGuard()).toBe(false);
  });

  // Search: emptying the field takes the guard down, typing again at once puts
  // it back up before the first one's Back has landed.
  it('still guards after being taken down and put straight back up', async () => {
    const remove = guard.registerBackGuard(() => {});
    remove();
    const onBack = vi.fn();
    guard.registerBackGuard(onBack);
    await settle();

    // The guard's entry is on top again…
    expect(browser.depth()).toBe(1);
    // …so Back is still answered by the guard rather than leaving the screen.
    browser.pressBack();
    await settle();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(browser.depth()).toBe(1);
  });

  it('keeps the address of the screen it guards', () => {
    guard.registerBackGuard(() => {});
    expect(browser.url()).toBe('/search');
  });
});
