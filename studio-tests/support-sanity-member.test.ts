/*
 * Who may use the Studio's private server functions (Support, Rooms,
 * Analytics): studio/api/_lib/sanity-member.ts, with a stand-in for Sanity.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { clearMemberCache, isEditorOf, isProjectMember, SANITY_PROJECT_ID } from '../studio/api/_lib/sanity-member';

const project = (members: unknown[]) => ({ id: SANITY_PROJECT_ID, members });

describe('isEditorOf', () => {
  it('lets in a person who is an administrator or editor', () => {
    expect(isEditorOf({ id: 'p1' }, project([{ id: 'p1', role: 'administrator', isRobot: false }]))).toBe(true);
    expect(isEditorOf({ id: 'p1' }, project([{ id: 'p1', roles: [{ name: 'editor', title: 'Editor' }] }]))).toBe(true);
  });

  it('keeps out viewers, robots, other people and other projects', () => {
    expect(isEditorOf({ id: 'p1' }, project([{ id: 'p1', roles: [{ name: 'viewer' }] }]))).toBe(false);
    expect(isEditorOf({ id: 'r1' }, project([{ id: 'r1', role: 'administrator', isRobot: true }]))).toBe(false);
    expect(isEditorOf({ id: 'p2' }, project([{ id: 'p1', role: 'administrator' }]))).toBe(false);
    expect(isEditorOf({ id: 'p1' }, { id: 'other', members: [{ id: 'p1', role: 'administrator' }] })).toBe(false);
  });

  it('says no to anything unexpected', () => {
    expect(isEditorOf(null, project([]))).toBe(false);
    expect(isEditorOf({}, project([{ role: 'administrator' }]))).toBe(false);
    expect(isEditorOf({ id: 'p1' }, { id: SANITY_PROJECT_ID })).toBe(false);
    expect(isEditorOf({ id: 'p1' }, project([{ id: 'p1' }]))).toBe(false);
    expect(isEditorOf({ id: 'p1' }, 'nope')).toBe(false);
  });
});

/** A stand-in for Sanity's API: who each token is, and the project's members. */
function fakeSanity(users: Record<string, { id: string } | null>, members: unknown[], status = 200) {
  const calls: string[] = [];
  const http = (async (url: string, init: RequestInit) => {
    calls.push(url);
    if (status !== 200) return new Response('{}', { status });
    const token = String((init.headers as Record<string, string>).Authorization).replace('Bearer ', '');
    if (url.endsWith('/users/me')) {
      const user = users[token];
      // Robot tokens aren't users: Sanity answers with no id.
      return user === undefined ? new Response('{}', { status: 401 }) : new Response(JSON.stringify(user ?? {}));
    }
    if (url.endsWith(`/projects/${SANITY_PROJECT_ID}`)) return new Response(JSON.stringify(project(members)));
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  return { http, calls };
}

describe('isProjectMember', () => {
  beforeEach(() => clearMemberCache());

  const members = [
    { id: 'editor', roles: [{ name: 'editor' }], isRobot: false },
    { id: 'viewer', roles: [{ name: 'viewer' }], isRobot: false },
    { id: 'robot', roles: [{ name: 'editor' }], isRobot: true },
  ];

  it('answers yes only for a human editor', async () => {
    const { http } = fakeSanity({ 'editor-token': { id: 'editor' }, 'viewer-token': { id: 'viewer' }, 'robot-token': null }, members);
    expect(await isProjectMember('editor-token', http)).toBe(true);
    expect(await isProjectMember('viewer-token', http)).toBe(false);
    expect(await isProjectMember('robot-token', http)).toBe(false);
    expect(await isProjectMember('unknown-token', http)).toBe(false);
  });

  it('remembers an answer briefly instead of asking Sanity every time', async () => {
    const { http, calls } = fakeSanity({ 'editor-token': { id: 'editor' } }, members);
    await isProjectMember('editor-token', http);
    await isProjectMember('editor-token', http);
    expect(calls).toHaveLength(2); // users/me and the project, once
  });

  it('fails closed, and says so, when Sanity is down', async () => {
    const { http } = fakeSanity({}, members, 503);
    await expect(isProjectMember('editor-token', http)).rejects.toThrow();
  });
});
