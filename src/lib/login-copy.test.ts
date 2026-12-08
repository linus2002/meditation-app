import { describe, expect, it } from 'vitest';

import { LOGIN_LINE_DEFAULT, LOGIN_LINE_GENERAL, LOGIN_LINE_SESSION, loginLine } from '@/lib/login-copy';

describe('loginLine', () => {
  it('speaks of a session only when one was about to start', () => {
    expect(loginLine('/player/morning-calm')).toBe(LOGIN_LINE_SESSION);
    expect(loginLine('/player/morning-calm/?from=home')).toBe(LOGIN_LINE_SESSION);
    expect(loginLine('/stories/night-ferry')).toBe(LOGIN_LINE_SESSION);
    expect(loginLine('/yoga/gentle-flow/')).toBe(LOGIN_LINE_SESSION);
    expect(loginLine('/timer')).toBe(LOGIN_LINE_SESSION);
  });

  it('is calm and general anywhere else', () => {
    expect(loginLine('/profile')).toBe(LOGIN_LINE_GENERAL);
    expect(loginLine('/mixes')).toBe(LOGIN_LINE_GENERAL);
    expect(loginLine('/insights/')).toBe(LOGIN_LINE_GENERAL);
    // The lists themselves start nothing.
    expect(loginLine('/yoga')).toBe(LOGIN_LINE_GENERAL);
    expect(loginLine('/stories/')).toBe(LOGIN_LINE_GENERAL);
    expect(loginLine('/timers')).toBe(LOGIN_LINE_GENERAL);
  });

  it('keeps the welcome line when there is nowhere to return to', () => {
    expect(loginLine(null)).toBe(LOGIN_LINE_DEFAULT);
    expect(loginLine('')).toBe(LOGIN_LINE_DEFAULT);
  });
});
