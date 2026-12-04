import { describe, expect, it } from 'vitest';

import { emptyIndex, recordingIn, statusOf, withSaved, withoutSaved } from '@/lib/native-downloads';

const TRACK = 'https://cdn.sanity.io/files/jn0rojao/production/abc.mp3';
const OTHER = 'https://cdn.sanity.io/files/jn0rojao/production/def.mp3';

describe('saving recordings in the app', () => {
  it('finds the recording among the addresses a save is handed, not the artwork', () => {
    expect(recordingIn(['/_next/image?url=x.jpg', TRACK])).toBe(TRACK);
    expect(recordingIn(['/_next/image?url=x.jpg'])).toBeNull();
  });

  it('lists saved sessions newest first', () => {
    let index = withSaved(emptyIndex(), 'a', { url: TRACK, bytes: 72, savedAt: 1 });
    index = withSaved(index, 'b', { url: OTHER, bytes: 3, savedAt: 2 });
    expect(statusOf(index).sessions.map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(statusOf(index).bytes).toBe(75);
  });

  it('counts a recording two sessions share once', () => {
    let index = withSaved(emptyIndex(), 'a', { url: TRACK, bytes: 72, savedAt: 1 });
    index = withSaved(index, 'b', { url: TRACK, bytes: 72, savedAt: 2 });
    expect(statusOf(index).bytes).toBe(72);
  });

  it('keeps a recording another saved session still needs', () => {
    let index = withSaved(emptyIndex(), 'a', { url: TRACK, bytes: 72, savedAt: 1 });
    index = withSaved(index, 'b', { url: TRACK, bytes: 72, savedAt: 2 });
    const first = withoutSaved(index, 'a');
    expect(first.unused).toEqual([]);
    expect(withoutSaved(first.index, 'b').unused).toEqual([TRACK]);
  });

  it('saves a session with no recording as nothing to delete later', () => {
    const index = withSaved(emptyIndex(), 'timer-only', { url: null, bytes: 0, savedAt: 1 });
    expect(statusOf(index).bytes).toBe(0);
    expect(withoutSaved(index, 'timer-only')).toEqual({ index: emptyIndex(), unused: [] });
  });

  it('ignores removing what was never saved', () => {
    expect(withoutSaved(emptyIndex(), 'missing')).toEqual({ index: emptyIndex(), unused: [] });
  });
});
