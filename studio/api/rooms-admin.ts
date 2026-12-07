import { bearer, isProjectMember } from './_lib/sanity-member.js';
import { createRooms, pickRoomsEnv } from './_lib/rooms.js';

/**
 * The Studio's Rooms tab: POST /rooms-api (vercel.json routes it here) with the
 * editor's Sanity token and a JSON body { action: 'list' | 'get', ... }.
 *
 * Because this URL is public, only members of the Sanity project get an
 * answer; anyone else gets 401. See _lib/rooms.ts.
 */

const rooms = createRooms(pickRoomsEnv(process.env));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function respond(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Use POST.' });
  const token = bearer(request);
  if (!token) return json(401, { error: 'Sign in to the Studio to see rooms.' });
  try {
    if (!(await isProjectMember(token))) return json(401, { error: 'Only Serenity editors can see rooms.' });
  } catch {
    return json(502, { error: 'Could not check your Sanity sign-in.' });
  }
  const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const reply = await rooms.safely(() => rooms.forAdmin(payload), true);
  return json(reply.status, reply.body);
}

export const POST = respond;
