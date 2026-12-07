import { getSupabase } from '@/lib/supabase/client';

/**
 * Records a room in the Studio's history (studio/api/rooms.ts): the host's
 * room and session, and each person's own attendance, under their sign-in.
 *
 * Every call fails quietly. A room works the same whether or not it is
 * recorded: without the rooms database, offline, or on any server error, it
 * simply isn't written down.
 */

const ENDPOINT =
  process.env.NEXT_PUBLIC_ROOMS_API ||
  (process.env.NEXT_PUBLIC_SUPPORT_API || 'https://serenity-studio-cms.vercel.app/api/support').replace(
    /\/api\/support$/,
    '/api/rooms',
  );

type RoomsCall =
  | { action: 'open'; code: string; title: string; name: string }
  | { action: 'attend'; code: string; name: string; joinedAt: number; leftAt?: number }
  | { action: 'session'; code: string; sessionId: string; sessionTitle: string; startedAt: number }
  | { action: 'close'; code: string };

/** The signed-in account's token, or null for a guest. */
async function accessToken(): Promise<string | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Sends one record. `keepalive` lets the last one (leaving) still go out as
 * the page closes. True if the server took it.
 */
export async function recordRoom(call: RoomsCall, { keepalive = false } = {}): Promise<boolean> {
  try {
    const token = await accessToken();
    if (!token) return false;
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(call),
      keepalive,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** The signed-in account's id, or null. */
export async function currentUserId(): Promise<string | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  const user = data.session?.user;
  return user && !user.is_anonymous ? user.id : null;
}
