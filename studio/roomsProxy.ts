import type { Plugin } from 'vite';
import { loadEnv } from 'vite';

import { createRooms, pickRoomsEnv } from './api/_lib/rooms';
import { refuseOthers } from './localGuard';

/**
 * Lets the local Studio's Rooms tab read room history without the browser
 * ever holding the database password, as supportProxy does for Support.
 *
 * The tab calls `/rooms-api` on the dev server; this middleware answers with
 * ROOMS_DATABASE_URL from studio/.env.local (kept out of git). The hosted
 * Studio gets the same answers from api/rooms-admin.ts, which also checks the
 * caller is a member of the Sanity project.
 */
export function roomsProxy(): Plugin {
  return {
    name: 'serenity-rooms-proxy',
    configureServer(server) {
      const env = pickRoomsEnv(loadEnv('development', process.cwd(), ['ROOMS_', 'SUPABASE_']), process.env);
      const rooms = createRooms(env);

      server.middlewares.use('/rooms-api', async (req, res) => {
        if (refuseOthers(req, res)) return;
        const raw = await readBody(req);
        let payload: Record<string, unknown> = {};
        try {
          payload = JSON.parse(raw || '{}') as Record<string, unknown>;
        } catch {
          // An empty or broken body is answered as an unknown request.
        }
        const reply = await rooms.safely(() => rooms.forAdmin(payload), true);
        res.statusCode = reply.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(reply.body));
      });
    },
  };
}

function readBody(req: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}
