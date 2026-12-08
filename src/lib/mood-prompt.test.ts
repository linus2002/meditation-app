import { describe, expect, it } from 'vitest';

import { answerOnOpen, shouldAskMood } from '@/lib/mood-prompt';

describe('shouldAskMood', () => {
  it('asks on a day it hasn’t asked yet', () => {
    expect(shouldAskMood({ today: '2026-12-07', lastAsked: null, checkedInToday: false })).toBe(true);
    expect(shouldAskMood({ today: '2026-12-07', lastAsked: '2026-12-06', checkedInToday: false })).toBe(true);
  });

  it('asks only once a day, answered or not', () => {
    expect(shouldAskMood({ today: '2026-12-07', lastAsked: '2026-12-07', checkedInToday: false })).toBe(false);
  });

  it('doesn’t ask once today’s check-in is given, wherever it was given', () => {
    expect(shouldAskMood({ today: '2026-12-07', lastAsked: null, checkedInToday: true })).toBe(false);
  });
});

describe('answerOnOpen', () => {
  it('shows today’s answer when the question is opened on request, so it can be changed', () => {
    expect(answerOnOpen({ onDemand: true, todayScore: 4 })).toBe(4);
  });

  it('starts blank on request when nothing has been given today', () => {
    expect(answerOnOpen({ onDemand: true, todayScore: null })).toBeNull();
  });

  it('starts blank when the day’s own prompt asks', () => {
    expect(answerOnOpen({ onDemand: false, todayScore: 3 })).toBeNull();
  });
});
