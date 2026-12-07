import { bearer } from './_lib/sanity-member.js';
import { createRooms, pickRoomsEnv } from './_lib/rooms.js';

/**
 * Serenity Rooms' history, for the app (web and phone): POST /api/rooms with
 * the person's Supabase sign-in as a Bearer token and a JSON body
 * { action: 'open' | 'attend' | 'session' | 'close', code, ... }.
 *
 * People record only their own attendance, and only a room's host its details;
 * see _lib/rooms.ts. Like /api/support it answers any origin: it uses no
 * cookies, only the token.
 */

const rooms = createRooms(pickRoomsEnv(process.env));

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function respond(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return json(405, { error: 'Use POST.' });

  const token = bearer(request);
  if (!token) return json(401, { error: 'Sign in to join rooms.' });

  const reply = await rooms.safely(async () => {
    const user = await rooms.whoIs(token);
    if (!user) return { status: 401, body: { error: 'Sign in with your email to join rooms.' } };
    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return rooms.forUser(user, payload);
  });
  return json(reply.status, reply.body);
}

export const POST = respond;
export const OPTIONS = respond;
