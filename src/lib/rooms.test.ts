import { describe, expect, it } from 'vitest';

import {
  fromHost,
  initials,
  isNewer,
  newRoomCode,
  parseRoomInput,
  pausePlayback,
  pickHost,
  playbackElapsed,
  resumePlayback,
  ROOM_CODE,
  roomLink,
  startPlayback,
  uniqueMembers,
  type RoomMember,
} from '@/lib/rooms';

describe('room codes', () => {
  it('makes codes the server accepts', () => {
    for (let i = 0; i < 200; i++) expect(newRoomCode()).toMatch(ROOM_CODE);
  });

  it('uses every letter of the alphabet evenly', () => {
    const counter = Uint8Array.from({ length: 8 }, (_, i) => i * 37);
    expect(newRoomCode(() => counter)).toMatch(ROOM_CODE);
    expect(newRoomCode(() => new Uint8Array(8).fill(255))).toBe('9999-9999');
  });

  it('reads a code however it was typed or pasted', () => {
    expect(parseRoomInput('k7qm-4xpa')).toBe('K7QM-4XPA');
    expect(parseRoomInput(' K7QM 4XPA ')).toBe('K7QM-4XPA');
    expect(parseRoomInput('K7QM4XPA')).toBe('K7QM-4XPA');
    expect(parseRoomInput('https://serenity.app/room?code=K7QM-4XPA')).toBe('K7QM-4XPA');
    expect(roomLink('K7QM-4XPA', 'https://serenity.app/')).toBe('https://serenity.app/room?code=K7QM-4XPA');
  });

  it('refuses what isn’t a code, including look-alike letters', () => {
    expect(parseRoomInput('')).toBeNull();
    expect(parseRoomInput('K7QM-4XP0')).toBeNull();
    expect(parseRoomInput('K7QM-4XP')).toBeNull();
    expect(parseRoomInput('hello there')).toBeNull();
  });
});

describe('who leads', () => {
  const member = (userId: string, joinedAt: number, creator = false): RoomMember => ({ userId, name: userId, joinedAt, creator });

  it('is the person who opened the room while they’re here', () => {
    expect(pickHost([member('early', 1), member('opener', 5, true)])).toBe('opener');
  });

  it('passes to whoever has been here longest when they leave, and back when they return', () => {
    const others = [member('b', 20), member('a', 10)];
    expect(pickHost(others)).toBe('a');
    expect(pickHost([...others, member('opener', 30, true)])).toBe('opener');
    expect(pickHost([])).toBeNull();
  });

  it('counts a person once, however many phones they join on', () => {
    const list = uniqueMembers([member('a', 10), member('a', 5), member('b', 7)]);
    expect(list.map((m) => [m.userId, m.joinedAt])).toEqual([
      ['a', 5],
      ['b', 7],
    ]);
  });
});

describe('the shared session', () => {
  const session = { id: 'box-breathing', title: 'Box Breathing', durationSeconds: 600 };

  it('starts after a short lead-in, and runs on the clock', () => {
    const playback = startPlayback(session, 1_000_000, null);
    expect(playbackElapsed(playback, 1_000_000)).toBe(0);
    expect(playbackElapsed(playback, 1_000_000 + 1500 + 30_000)).toBe(30);
    expect(playbackElapsed(playback, 1_000_000 + 10_000_000)).toBe(600);
  });

  it('holds its place while paused and carries on from it', () => {
    const started = startPlayback(session, 0, null);
    const paused = pausePlayback(started, 61_500);
    expect(playbackElapsed(paused, 500_000)).toBe(60);
    const resumed = resumePlayback(paused, 500_000);
    expect(playbackElapsed(resumed, 510_000)).toBe(70);
    expect(resumed.version).toBe(started.version + 2);
  });

  it('plays the same moment on a phone whose clock is 40 seconds off', () => {
    const hostNow = 1_000_000;
    const playback = resumePlayback(pausePlayback(startPlayback(session, hostNow - 101_500, null), hostNow), hostNow);
    // The phone's clock reads 40 s behind the host's; the message takes 200 ms.
    const local = fromHost({ playback, sentAt: hostNow, version: playback.version }, hostNow - 40_000 + 200)!;
    expect(playbackElapsed(local, hostNow - 40_000 + 200)).toBeCloseTo(100, 5);
  });

  it('never lets an older copy undo a newer one', () => {
    expect(isNewer({ version: 3 }, { version: 2 })).toBe(true);
    expect(isNewer({ version: 2 }, { version: 2 })).toBe(false);
    expect(isNewer({ version: 1 }, null)).toBe(true);
  });
});

it('makes initials for a person’s circle', () => {
  expect(initials('Jade Cruz')).toBe('JC');
  expect(initials('sam')).toBe('S');
  expect(initials('  ')).toBe('?');
});
