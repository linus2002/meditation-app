/*
 * Tests for the Studio's room history server (studio/api/_lib/rooms.ts). They
 * live outside src/ for the same reason as the support tests.
 *
 * The database is an in-memory stand-in that answers the few statements rooms
 * makes, matched by their wording, so the rules can be checked without Neon.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { ATTEND_AFTER_END_MS, attendanceOpen, createRooms, ROOMS_PER_HOUR, SIGN_IN_CACHE_MAX } from '../studio/api/_lib/rooms';

interface Room {
  code: string;
  title: string;
  host_id: string | null;
  host_name: string | null;
  created_at: Date;
  session_id: string | null;
  session_title: string | null;
  started_at: Date | null;
  ended_at: Date | null;
}
interface Attendee {
  code: string;
  user_id: string;
  display_name: string;
  joined_at: Date;
  left_at: Date | null;
}

let rooms: Room[];
let attendees: Attendee[];
let clock: number;
const NOW = Date.parse('2026-12-07T10:00:00Z');

function fakeSql(strings: TemplateStringsArray, ...values: unknown[]): Promise<Record<string, any>[]> {
  const q = strings.join('?').replace(/\s+/g, ' ');
  const at = new Date(clock);
  const run = (): Record<string, any>[] => {
    if (/^ ?create (table|index)/.test(q)) return [];
    if (q.includes('select count(*)::int as n from rooms')) {
      const [host] = values as [string];
      return [{ n: rooms.filter((r) => r.host_id === host && r.created_at.getTime() > clock - 3_600_000).length }];
    }
    if (q.includes('insert into rooms')) {
      const [code, title, host_id, host_name, created_at] = values as [string, string, string, string | null, Date];
      if (rooms.some((r) => r.code === code)) return [];
      rooms.push({ code, title, host_id, host_name, created_at, session_id: null, session_title: null, started_at: null, ended_at: null });
      return [{ code }];
    }
    if (q.includes('select host_id from rooms where code')) {
      const room = rooms.find((r) => r.code === values[0]);
      return room ? [{ host_id: room.host_id }] : [];
    }
    if (q.includes('select code, host_id, ended_at from rooms where code')) {
      const [code, hours] = values as [string, number];
      const room = rooms.find((r) => r.code === code && r.created_at.getTime() > clock - hours * 3_600_000);
      return room ? [{ code, host_id: room.host_id, ended_at: room.ended_at }] : [];
    }
    if (q.includes('insert into room_attendees')) {
      const [code, user_id, display_name, joined_at, left_at] = values as [string, string, string, Date, Date | null];
      const row = attendees.find((a) => a.code === code && a.user_id === user_id);
      if (!row) {
        attendees.push({ code, user_id, display_name, joined_at, left_at });
      } else {
        row.display_name = display_name;
        if (joined_at < row.joined_at) row.joined_at = joined_at;
        if (left_at && (!row.left_at || left_at > row.left_at)) row.left_at = left_at;
      }
      return [];
    }
    if (q.includes('update rooms set ended_at')) {
      const room = rooms.find((r) => r.code === values[1]);
      if (room) room.ended_at ??= values[0] as Date;
      return [];
    }
    if (q.includes('update rooms set session_id')) {
      const [session_id, session_title, started_at, code] = values as [string, string | null, Date, string];
      Object.assign(rooms.find((r) => r.code === code)!, { session_id, session_title, started_at });
      return [];
    }
    if (q.includes('delete from room_attendees where user_id')) {
      attendees = attendees.filter((a) => a.user_id !== values[0]);
      return [];
    }
    if (q.includes('update rooms set host_id = null')) {
      for (const room of rooms) if (room.host_id === values[0]) Object.assign(room, { host_id: null, host_name: null });
      return [];
    }
    if (q.includes('select * from rooms where code')) return rooms.filter((r) => r.code === values[0]).map((r) => ({ ...r }));
    if (q.includes('from room_attendees where code')) {
      const [hostId, code] = values as [string, string];
      return attendees
        .filter((a) => a.code === code)
        .map((a) => ({ display_name: a.display_name, joined_at: a.joined_at, left_at: a.left_at, is_host: a.user_id === hostId }));
    }
    if (q.includes('from rooms r where r.created_at')) {
      return rooms.map((r) => ({ code: r.code, title: r.title, attendees: attendees.filter((a) => a.code === r.code).length }));
    }
    throw new Error(`Unexpected query: ${q} (${at.toISOString()})`);
  };
  return Promise.resolve(run());
}

const service = () => createRooms({}, { sql: fakeSql, now: () => clock });
const host = { id: 'host-1' };
const guest = { id: 'guest-2' };
const CODE = 'K7QM-4XPA';

beforeEach(() => {
  rooms = [];
  attendees = [];
  clock = NOW;
});

describe('opening a room', () => {
  it('records the room with its host', async () => {
    const reply = await service().forUser(host, { action: 'open', code: CODE, title: 'Morning sit', name: 'Jade' });
    expect(reply.status).toBe(200);
    expect(rooms[0]).toMatchObject({ code: CODE, title: 'Morning sit', host_id: 'host-1', host_name: 'Jade' });
  });

  it('won’t let someone else take a code that’s in use', async () => {
    await service().forUser(host, { action: 'open', code: CODE });
    expect((await service().forUser(guest, { action: 'open', code: CODE })).status).toBe(409);
    expect((await service().forUser(host, { action: 'open', code: CODE })).status).toBe(200);
  });

  it('refuses codes it didn’t make', async () => {
    expect((await service().forUser(host, { action: 'open', code: 'abc' })).status).toBe(400);
    expect((await service().forUser(host, { action: 'open', code: 'K7QM-4XP0' })).status).toBe(400);
  });

  it(`limits a person to ${ROOMS_PER_HOUR} rooms an hour`, async () => {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let i = 0; i < ROOMS_PER_HOUR; i++) {
      expect((await service().forUser(host, { action: 'open', code: `AAAA-AAA${letters[i]}` })).status).toBe(200);
    }
    expect((await service().forUser(host, { action: 'open', code: 'BBBB-BBBB' })).status).toBe(429);
  });
});

describe('attendance', () => {
  beforeEach(async () => {
    await service().forUser(host, { action: 'open', code: CODE, name: 'Jade' });
  });

  it('records the caller, and only the caller', async () => {
    await service().forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: NOW, userId: 'host-1' });
    expect(attendees).toEqual([expect.objectContaining({ user_id: 'guest-2', display_name: 'Sam', left_at: null })]);
  });

  it('keeps one row a person: first join, last leave', async () => {
    const s = service();
    await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: NOW + 60_000 });
    await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: NOW, leftAt: NOW + 120_000 });
    await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: NOW + 300_000, leftAt: NOW + 900_000 });
    await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: NOW + 300_000 });
    expect(attendees).toHaveLength(1);
    expect(attendees[0].joined_at.getTime()).toBe(NOW);
    expect(attendees[0].left_at?.getTime()).toBe(NOW + 900_000);
  });

  it('only for a room that was opened, and not days later', async () => {
    expect((await service().forUser(guest, { action: 'attend', code: 'ZZZZ-ZZZZ', name: 'Sam' })).status).toBe(404);
    clock = NOW + 25 * 3_600_000;
    expect((await service().forUser(guest, { action: 'attend', code: CODE, name: 'Sam' })).status).toBe(404);
  });

  it('only while the room is open, or just after it ended; the host any time', async () => {
    const s = service();
    await s.forUser(host, { action: 'close', code: CODE });
    clock = NOW + ATTEND_AFTER_END_MS - 1000;
    expect((await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: NOW, leftAt: clock })).status).toBe(200);
    clock = NOW + ATTEND_AFTER_END_MS + 1000;
    expect((await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: clock })).status).toBe(409);
    expect((await s.forUser(host, { action: 'attend', code: CODE, name: 'Jade', joinedAt: NOW, leftAt: clock })).status).toBe(200);
  });

  it('works out whether a room is open for attendance', () => {
    expect(attendanceOpen({ host_id: 'h', ended_at: null }, 'x', NOW)).toBe(true);
    expect(attendanceOpen({ host_id: 'h', ended_at: new Date(NOW - ATTEND_AFTER_END_MS) }, 'x', NOW)).toBe(true);
    expect(attendanceOpen({ host_id: 'h', ended_at: new Date(NOW - ATTEND_AFTER_END_MS - 1) }, 'x', NOW)).toBe(false);
    expect(attendanceOpen({ host_id: 'h', ended_at: new Date(0).toISOString() }, 'h', NOW)).toBe(true);
    expect(attendanceOpen({ host_id: null, ended_at: new Date(0) }, 'x', NOW)).toBe(false);
  });

  it('uses the server’s time for times that are far off', async () => {
    await service().forUser(guest, { action: 'attend', code: CODE, name: 'Sam', joinedAt: 0 });
    expect(attendees[0].joined_at.getTime()).toBe(NOW);
  });
});

describe('the host’s records', () => {
  beforeEach(async () => {
    await service().forUser(host, { action: 'open', code: CODE });
  });

  it('only the host records the session and the end', async () => {
    const session = { action: 'session', code: CODE, sessionId: 'box-breathing', sessionTitle: 'Box Breathing', startedAt: NOW };
    expect((await service().forUser(guest, session)).status).toBe(403);
    expect((await service().forUser(guest, { action: 'close', code: CODE })).status).toBe(403);
    expect((await service().forUser(host, session)).status).toBe(200);
    expect((await service().forUser(host, { action: 'close', code: CODE })).status).toBe(200);
    expect(rooms[0]).toMatchObject({ session_id: 'box-breathing', session_title: 'Box Breathing' });
    expect(rooms[0].ended_at?.getTime()).toBe(NOW);
  });
});

describe('the Studio’s Rooms tab', () => {
  it('shows a room’s attendees, marking the host, without anyone’s account id', async () => {
    const s = service();
    await s.forUser(host, { action: 'open', code: CODE, name: 'Jade' });
    await s.forUser(host, { action: 'attend', code: CODE, name: 'Jade' });
    await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam' });
    const reply = (await s.forAdmin({ action: 'get', code: CODE })) as { status: number; body: any };
    expect(reply.status).toBe(200);
    expect(reply.body.room).not.toHaveProperty('host_id');
    expect(reply.body.attendees.map((a: any) => [a.display_name, a.is_host])).toEqual([
      ['Jade', true],
      ['Sam', false],
    ]);
  });
});

describe('deleting an account', () => {
  it('removes their attendance and their name from rooms they hosted, keeping everyone else’s', async () => {
    const s = service();
    await s.forUser(host, { action: 'open', code: CODE, name: 'Jade' });
    await s.forUser(host, { action: 'attend', code: CODE, name: 'Jade' });
    await s.forUser(guest, { action: 'attend', code: CODE, name: 'Sam' });
    await s.eraseUser('host-1');
    expect(rooms[0]).toMatchObject({ host_id: null, host_name: null });
    expect(attendees.map((a) => a.user_id)).toEqual(['guest-2']);
  });
});

it('answers plainly when the rooms database isn’t connected', async () => {
  const reply = await createRooms({}).safely(async () => ({ status: 200, body: {} }));
  expect(reply.status).toBe(503);
});

describe('checking sign-ins', () => {
  const supabase = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service' };
  let calls: number;
  const fakeFetch = (async (_url: string, init?: RequestInit) => {
    calls++;
    const token = String((init?.headers as Record<string, string>).Authorization).replace('Bearer ', '');
    return new Response(JSON.stringify({ id: `user-${token}`, email: `${token}@example.com` }), { status: 200 });
  }) as unknown as typeof fetch;

  beforeEach(() => {
    calls = 0;
  });

  it('remembers a sign-in for a minute, then asks Supabase again', async () => {
    const s = createRooms(supabase, { sql: fakeSql, fetch: fakeFetch, now: () => clock });
    expect(await s.whoIs('a')).toEqual({ id: 'user-a' });
    clock = NOW + 30_000;
    await s.whoIs('a');
    expect(calls).toBe(1);
    clock = NOW + 61_000;
    await s.whoIs('a');
    expect(calls).toBe(2);
  });

  it('forgets stale sign-ins and never holds more than the cap', async () => {
    const s = createRooms(supabase, { sql: fakeSql, fetch: fakeFetch, now: () => clock });
    for (let i = 0; i < SIGN_IN_CACHE_MAX + 20; i++) await s.whoIs(`t${i}`);
    expect(s.cachedSignIns()).toBe(SIGN_IN_CACHE_MAX);
    clock = NOW + 61_000;
    await s.whoIs('fresh');
    expect(s.cachedSignIns()).toBe(1);
  });
});
