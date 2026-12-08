/**
 * Whether a Sanity token belongs to a person who edits Serenity's Sanity
 * project. The Studio's own server functions (Support, Rooms, Analytics)
 * answer only those people.
 *
 * Seeing the project is not enough: robot (API) tokens and viewer-only
 * members can see it too. So the check is:
 *   1. GET /users/me with the token: it must be a person (robot tokens are
 *      not users, and get no id back);
 *   2. GET /projects/<id> with the token: that person must be listed among
 *      the members, not as a robot, with the administrator or editor role.
 * Anything unexpected in either answer means no.
 */

export const SANITY_PROJECT_ID = 'jn0rojao';
const API = 'https://api.sanity.io/v2021-06-07';

/** Roles that may use the Studio's private tabs. */
const ALLOWED_ROLES = new Set(['administrator', 'editor']);

/** Answers already worked out, by a hash of the token (never the token itself). */
const checked = new Map<string, { at: number; allowed: boolean }>();
const CHECKED_FOR_MS = 30_000;
const CHECKED_MAX = 200;

async function tokenKey(token: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

interface Member {
  id?: unknown;
  role?: unknown;
  roles?: unknown;
  isRobot?: unknown;
}

/** The role names a project member has, from either shape Sanity answers with. */
function roleNames(member: Member): string[] {
  const names: string[] = [];
  if (typeof member.role === 'string') names.push(member.role);
  if (Array.isArray(member.roles)) {
    for (const role of member.roles) {
      if (typeof role === 'string') names.push(role);
      else if (role && typeof role === 'object' && typeof (role as { name?: unknown }).name === 'string') {
        names.push((role as { name: string }).name);
      }
    }
  }
  return names.map((name) => name.toLowerCase());
}

/**
 * The pure part of the check: given Sanity's two answers, may this token in?
 * Exported for tests.
 */
export function isEditorOf(me: unknown, project: unknown, projectId: string = SANITY_PROJECT_ID): boolean {
  if (!me || typeof me !== 'object' || !project || typeof project !== 'object') return false;
  const userId = (me as { id?: unknown }).id;
  if (typeof userId !== 'string' || !userId) return false;
  const { id, members } = project as { id?: unknown; members?: unknown };
  if (id !== projectId || !Array.isArray(members)) return false;
  const member = (members as Member[]).find((m) => m && typeof m === 'object' && m.id === userId);
  if (!member || member.isRobot === true) return false;
  return roleNames(member).some((name) => ALLOWED_ROLES.has(name));
}

/** Asks Sanity. Throws only when Sanity can't be reached or errs; any refusal is false. */
async function askSanity(token: string, http: typeof fetch): Promise<boolean> {
  const headers = { Authorization: `Bearer ${token}` };
  const meRes = await http(`${API}/users/me`, { headers });
  if (!meRes.ok) {
    if (meRes.status >= 500) throw new Error(`Sanity answered ${meRes.status}`);
    return false;
  }
  const me = await meRes.json().catch(() => null);
  if (!me || typeof (me as { id?: unknown }).id !== 'string') return false;
  const projectRes = await http(`${API}/projects/${SANITY_PROJECT_ID}`, { headers });
  if (!projectRes.ok) {
    if (projectRes.status >= 500) throw new Error(`Sanity answered ${projectRes.status}`);
    return false;
  }
  const project = await projectRes.json().catch(() => null);
  return isEditorOf(me, project);
}

/**
 * Whether the token belongs to a human administrator or editor of the
 * project. Kept under its old name so every caller gets the stricter check.
 */
export async function isProjectMember(token: string, http: typeof fetch = fetch): Promise<boolean> {
  if (!token) return false;
  const key = await tokenKey(token);
  const now = Date.now();
  const hit = checked.get(key);
  if (hit && now - hit.at < CHECKED_FOR_MS) return hit.allowed;
  checked.delete(key);

  const allowed = await askSanity(token, http);
  // Stale answers go first, then the oldest, so the cache stays small.
  for (const [k, entry] of checked) if (now - entry.at >= CHECKED_FOR_MS) checked.delete(k);
  checked.set(key, { at: now, allowed });
  while (checked.size > CHECKED_MAX) checked.delete(checked.keys().next().value as string);
  return allowed;
}

/** Forgets every cached answer. For tests. */
export function clearMemberCache(): void {
  checked.clear();
}

export function bearer(request: Request): string | undefined {
  return request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
}
