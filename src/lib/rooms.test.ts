import { describe, expect, it } from 'vitest';

import {
  acceptClosed,
  acceptPlayback,
  chatFromMember,
  cleanRoomTitle,
  fromHost,
  honourCreator,
  initials,
  inviteOrigin,
  isNewer,
  MAX_TITLE_LENGTH,
  nextVersion,
  readMember,
  readPlaybackMessage,
  seenVersion,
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
  type PlaybackMessage,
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
    const local = fromHost({ playback, sentAt: hostNow, version: playback.version, from: 'host' }, hostNow - 40_000 + 200)!;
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

describe('invitations', () => {
  it('point at the website when there is one, else the web app; the phone app shares only the code', () => {
    expect(inviteOrigin({ siteUrl: 'https://serenity.app', native: true, origin: 'https://localhost' })).toBe('https://serenity.app');
    expect(inviteOrigin({ siteUrl: undefined, native: false, origin: 'https://web.serenity.app' })).toBe('https://web.serenity.app');
    expect(inviteOrigin({ siteUrl: '', native: true, origin: 'https://localhost' })).toBeNull();
  });
});

describe('room names', () => {
  it('keep up to 48 characters, as the name field and the server do', () => {
    const long = 'A'.repeat(60);
    expect(cleanRoomTitle(long)).toHaveLength(MAX_TITLE_LENGTH);
    expect(MAX_TITLE_LENGTH).toBe(48);
    expect(cleanRoomTitle('  Morning   sit with friends and family, by the sea  ')).toBe('Morning sit with friends and family, by the sea');
  });
});

describe('trusting other phones', () => {
  const member = (userId: string, joinedAt: number, creator = false): RoomMember => ({ userId, name: userId, joinedAt, creator });
  const message = (from: string, version: number): PlaybackMessage => ({ playback: null, sentAt: 0, version, from });

  it('follows only the host once it holds the room’s state', () => {
    const state = { hostId: 'host', hasState: true, appliedVersion: 4 };
    expect(acceptPlayback(message('host', 5), state)).toBe(true);
    expect(acceptPlayback(message('stranger', 9), state)).toBe(false);
    expect(acceptPlayback(message('host', 4), state)).toBe(false);
    expect(acceptPlayback(message('host', 5), { ...state, hostId: null })).toBe(false);
  });

  it('takes the newest state from anyone while catching up, so a returning host learns where the room is', () => {
    const state = { hostId: 'me', hasState: false, appliedVersion: -1 };
    expect(acceptPlayback(message('old-host', 0), state)).toBe(true);
    expect(acceptPlayback(message('old-host', 7), { ...state, appliedVersion: 7 })).toBe(false);
  });

  it('closes the room only when the host says so', () => {
    expect(acceptClosed({ from: 'host' }, 'host')).toBe(true);
    expect(acceptClosed({ from: 'stranger' }, 'host')).toBe(false);
    expect(acceptClosed({}, 'host')).toBe(false);
    expect(acceptClosed({ from: 'host' }, null)).toBe(false);
  });

  it('never lets the version go backwards: a new host goes past everything seen, from anyone', () => {
    let seen = 0;
    for (const payload of [{ version: 3 }, { version: 12 }, { version: 5 }, { version: 'x' }, { version: 2 ** 60 }, null]) {
      seen = seenVersion(seen, payload);
    }
    expect(seen).toBe(12);
    expect(nextVersion(seen, 4)).toBe(13);
    expect(nextVersion(2, 9)).toBe(10);
  });

  it('refuses playback messages that aren’t well formed', () => {
    const playback = { sessionId: 'box', title: 'Box', durationSeconds: 600, startedAt: 1, pausedAt: null, version: 2 };
    expect(readPlaybackMessage({ playback, sentAt: 1, version: 2, from: 'host' })?.playback?.sessionId).toBe('box');
    expect(readPlaybackMessage({ playback: null, sentAt: 1, version: 2, from: 'host' })).toEqual({ playback: null, sentAt: 1, version: 2, from: 'host' });
    expect(readPlaybackMessage({ playback, sentAt: 1, version: 2 })).toBeNull();
    expect(readPlaybackMessage({ playback, sentAt: 1, version: -1, from: 'host' })).toBeNull();
    expect(readPlaybackMessage({ playback, sentAt: 1, version: 2 ** 60, from: 'host' })).toBeNull();
    expect(readPlaybackMessage({ playback: { ...playback, durationSeconds: 'long' }, sentAt: 1, version: 2, from: 'host' })).toBeNull();
    expect(readPlaybackMessage('hello')).toBeNull();
  });

  it('shows chat only from people in the room, under the name the room sees', () => {
    const members = [member('jade', 1)];
    const at = 1_000;
    expect(chatFromMember({ id: 'm1', userId: 'jade', name: 'The Host', text: ' hi  there ' }, members, at)).toMatchObject({
      userId: 'jade',
      name: 'jade',
      text: 'hi there',
      at,
    });
    expect(chatFromMember({ id: 'm2', userId: 'ghost', name: 'Jade', text: 'hi' }, members, at)).toBeNull();
    expect(chatFromMember({ id: 'm3', userId: 'jade', text: '   ' }, members, at)).toBeNull();
  });

  it('gives each message its own id, whatever id the sender sent', () => {
    const members = [member('jade', 1)];
    const first = chatFromMember({ id: 'same', userId: 'jade', text: 'one' }, members, 5);
    const second = chatFromMember({ id: 'same', userId: 'jade', text: 'two' }, members, 5);
    expect(first?.id).not.toBe('same');
    expect(first?.id).not.toBe(second?.id);
  });

  it('believes only the first person it saw claim to have opened the room', () => {
    const first = honourCreator([member('opener', 5, true), member('b', 1)], null);
    expect(first.trusted).toBe('opener');
    expect(pickHost(first.members)).toBe('opener');
    const later = honourCreator([member('opener', 5, true), member('b', 1), member('faker', 9, true)], first.trusted);
    expect(later.members.find((m) => m.userId === 'faker')?.creator).toBe(false);
    expect(pickHost(later.members)).toBe('opener');
    // With the opener away, the claim still isn't honoured: the longest-present leads.
    const away = honourCreator([member('b', 1), member('faker', 9, true)], first.trusted);
    expect(pickHost(away.members)).toBe('b');
  });

  it('reads presence entries defensively', () => {
    expect(readMember({ userId: 'a', name: '  Jade   Cruz ', joinedAt: 3, creator: true, title: 'T'.repeat(60) })).toEqual({
      userId: 'a',
      name: 'Jade Cruz',
      joinedAt: 3,
      creator: true,
      title: 'T'.repeat(48),
    });
    expect(readMember({ name: 'nobody' })).toBeNull();
    expect(readMember({ userId: 'b', creator: 'yes' })?.creator).toBe(false);
  });
});
