import { createAnalyticsHandler, pickEnv } from './_lib/analytics.js';
import { bearer, isProjectMember } from './_lib/sanity-member.js';

/**
 * The hosted Studio's Analytics tab: the same answers as the local dev proxy,
 * from a Vercel function. vercel.json routes /posthog-api/<route> here.
 *
 * The keys sit in the Vercel project's environment variables. Because this URL
 * is public, every request must carry the caller's Sanity token, and only a
 * person who is an administrator or editor of the Sanity project gets an
 * answer (see _lib/sanity-member.ts); anyone else gets 401.
 */

const handle = createAnalyticsHandler(pickEnv(process.env));

async function respond(request: Request): Promise<Response> {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });

  const token = bearer(request);
  if (!token) return json(401, { error: 'Sign in to the Studio to see analytics.' });
  try {
    if (!(await isProjectMember(token))) return json(401, { error: 'Only Serenity editors can see analytics.' });
  } catch {
    return json(502, { error: 'Could not check your Sanity sign-in.' });
  }

  const route = '/' + (new URL(request.url).searchParams.get('route') ?? '').replace(/^\/+/, '');
  const body = request.method === 'POST' ? await request.text() : '';
  const reply = await handle(request.method, route, body);
  return json(reply.status, reply.body);
}

export const GET = respond;
export const POST = respond;
