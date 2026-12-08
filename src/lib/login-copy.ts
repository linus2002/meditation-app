/**
 * The line over the sign-in buttons, chosen from where the reader was headed
 * (the `next` address). Only a screen that starts something says "session";
 * anywhere else (Profile, Mixes, Insights) gets a calm general line.
 */

/** Screens that start a practice the moment they open. */
const SESSION_PATHS = ['/player/', '/stories/', '/yoga/', '/timer', '/mix-play', '/soundscape-player'];

export const LOGIN_LINE_SESSION = 'Sign in to start your session.';
export const LOGIN_LINE_GENERAL = 'Sign in to keep your practice with you.';
export const LOGIN_LINE_DEFAULT = 'Quiet, wherever you are.';

export function loginLine(next: string | null | undefined): string {
  if (!next) return LOGIN_LINE_DEFAULT;
  const path = next.split(/[?#]/)[0].replace(/\/+$/, '');
  const startsSession = SESSION_PATHS.some((prefix) =>
    prefix.endsWith('/') ? path.startsWith(prefix) && path.length > prefix.length : path === prefix || path.startsWith(`${prefix}/`),
  );
  return startsSession ? LOGIN_LINE_SESSION : LOGIN_LINE_GENERAL;
}
