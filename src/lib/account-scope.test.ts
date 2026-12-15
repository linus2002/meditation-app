import fs from 'node:fs';
import path from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { GUEST_CARRY_KEYS, accountIn, prepareStorage, scopeOf, scopedKey } from '@/lib/account-scope';

class MemoryStorage {
  data = new Map<string, string>();
  /** Set to make the next write fail, as a full store would. */
  full = false;
  getItem = (key: string) => this.data.get(key) ?? null;
  removeItem = (key: string) => void this.data.delete(key);
  setItem = (key: string, value: string) => {
    if (this.full) {
      this.full = false;
      throw new Error('QuotaExceededError');
    }
    this.data.set(key, value);
  };
}

const STATE = 'serenity.state.v1';
const anna = scopeOf({ id: 'anna', email: 'anna@example.test' });
const ben = scopeOf({ id: 'ben', email: 'ben@example.test' });

let storage: MemoryStorage;
beforeEach(() => {
  storage = new MemoryStorage();
});

const open = (scope: typeof anna, accounts = true) => prepareStorage(storage, scope, accounts);
const stateFor = (scope: typeof anna) => storage.getItem(scopedKey(STATE, scope));
const diary = JSON.stringify({ name: 'Anna', reflections: [{ answer: 'mine' }] });

describe('who an account is', () => {
  it('counts anonymous and signed-out readers as guests', () => {
    expect(scopeOf(null)).toBe('guest');
    expect(scopeOf({ id: 'x', is_anonymous: true, email: '' })).toBe('guest');
  });

  it('keeps knowing the account when its token has expired', () => {
    const raw = JSON.stringify({
      expires_at: 1,
      user: { id: 'anna', email: 'anna@example.test', user_metadata: { first_name: 'Anna' } },
    });
    expect(accountIn(raw)).toEqual({ id: 'anna', email: 'anna@example.test', firstName: 'Anna' });
  });

  it('reads damage as signed out', () => {
    expect(accountIn('{not json')).toBeNull();
    expect(accountIn(null)).toBeNull();
  });
});

describe('a shared phone', () => {
  it('gives each account and the guest a store of their own', () => {
    expect(new Set([scopedKey(STATE, anna), scopedKey(STATE, ben), scopedKey(STATE, 'guest')]).size).toBe(3);
  });

  it('shows nothing of the last account to a guest or the next account', () => {
    open(anna);
    storage.setItem(scopedKey(STATE, anna), diary);
    open('guest');
    expect(stateFor('guest')).toBeNull();
    open(ben);
    expect(stateFor(ben)).toBeNull();
    open(anna);
    expect(stateFor(anna)).toBe(diary);
  });

  it('carries what a guest did into the first account on the phone', () => {
    const guest = JSON.stringify({ favorites: ['open-heart'] });
    storage.setItem(scopedKey(STATE, 'guest'), guest);
    open(anna);
    expect(stateFor(anna)).toBe(guest);
    expect(stateFor('guest')).toBeNull();
  });

  it('does not hand a later guest’s things to the next account', () => {
    open(anna);
    storage.setItem(scopedKey(STATE, 'guest'), JSON.stringify({ favorites: ['ocean-drift'] }));
    open(ben);
    expect(stateFor(ben)).toBeNull();
  });

  it('carries a guest’s things into an account they just made, even on a phone used before', () => {
    open(anna);
    const guest = JSON.stringify({ favorites: ['ocean-drift'] });
    storage.setItem(scopedKey(STATE, 'guest'), guest);
    storage.setItem(scopedKey('serenity.storiesFinished.v1', 'guest'), '{"2026-12-01":["a"]}');
    prepareStorage(storage, ben, true, { newAccount: true });
    expect(stateFor(ben)).toBe(guest);
    expect(storage.getItem(scopedKey('serenity.storiesFinished.v1', ben))).toBe('{"2026-12-01":["a"]}');
    expect(stateFor('guest')).toBeNull();
  });

  it('does not pour a guest’s things into a new account that already has its own', () => {
    open(anna);
    storage.setItem(scopedKey(STATE, ben), diary);
    storage.setItem(scopedKey(STATE, 'guest'), JSON.stringify({ favorites: ['ocean-drift'] }));
    prepareStorage(storage, ben, true, { newAccount: true });
    expect(stateFor(ben)).toBe(diary);
  });
});

describe('the answer given on the sign-in screen', () => {
  const ANSWER = 'serenity.guest-carry.v1';
  const guest = JSON.stringify({ sessions: [{ id: 'x' }] });

  it('keeps a guest’s things apart when the reader says so, even for the first account', () => {
    storage.setItem(scopedKey(STATE, 'guest'), guest);
    storage.setItem(ANSWER, JSON.stringify({ scope: anna, carry: false }));
    open(anna);
    expect(stateFor(anna)).toBeNull();
    expect(stateFor('guest')).toBe(guest);
    expect(storage.getItem(ANSWER)).toBeNull();
  });

  it('carries them into a later account when the reader says they were theirs', () => {
    open(anna);
    storage.setItem(scopedKey(STATE, 'guest'), guest);
    storage.setItem(ANSWER, JSON.stringify({ scope: ben, carry: true }));
    open(ben);
    expect(stateFor(ben)).toBe(guest);
  });

  it('ignores an answer given for someone else', () => {
    open(anna);
    storage.setItem(scopedKey(STATE, 'guest'), guest);
    storage.setItem(ANSWER, JSON.stringify({ scope: anna, carry: true }));
    open(ben);
    expect(stateFor(ben)).toBeNull();
    expect(storage.getItem(ANSWER)).toBeNull();
  });
});

describe('what a guest can carry', () => {
  it('names every store kept with personalKey', () => {
    const root = path.resolve(__dirname, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) files.push(full);
      }
    };
    walk(root);
    const missing = new Set<string>();
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      for (const [, name] of source.matchAll(/personalKey\((\w+)\)/g)) {
        const declared = new RegExp(`const ${name} = '(serenity\\.[^']+)'`).exec(source);
        if (declared && !GUEST_CARRY_KEYS.includes(declared[1])) missing.add(declared[1]);
      }
      for (const [, literal] of source.matchAll(/personalKey\('(serenity\.[^']+)'\)/g)) {
        if (!GUEST_CARRY_KEYS.includes(literal)) missing.add(literal);
      }
    }
    // An IndexedDB database's name, not a localStorage key: it can't be moved like the others.
    missing.delete('serenity.voice-clips');
    expect([...missing]).toEqual([]);
  });
});

describe('data saved before accounts had their own stores', () => {
  beforeEach(() => storage.setItem(STATE, diary));

  it('goes to whoever is signed in', () => {
    open(anna);
    expect(stateFor(anna)).toBe(diary);
    expect(storage.getItem(STATE)).toBeNull();
  });

  it('goes to the account it last synced with, not to whoever is here now', () => {
    storage.setItem('serenity.sync-owner', 'anna');
    open(ben);
    expect(stateFor(ben)).toBeNull();
    expect(stateFor(anna)).toBe(diary);
  });

  it('is set aside, not shown or erased, when nobody can be named as its owner', () => {
    open('guest');
    expect(stateFor('guest')).toBeNull();
    expect(stateFor('unclaimed')).toBe(diary);
    open(ben);
    expect(stateFor(ben)).toBeNull();
  });

  it('sets aside a private chat even with an empty profile', () => {
    storage.removeItem(STATE);
    const chat = JSON.stringify([{ id: 'welcome' }, { id: 'you-1', text: 'private' }]);
    storage.setItem('serenity.kapwa.v1', chat);
    open('guest');
    expect(storage.getItem(scopedKey('serenity.kapwa.v1', 'guest'))).toBeNull();
    expect(storage.getItem(scopedKey('serenity.kapwa.v1', 'unclaimed'))).toBe(chat);
  });

  it('stays with the guest when it holds nothing private', () => {
    const harmless = JSON.stringify({ favorites: ['open-heart'], onboarded: true });
    storage.setItem(STATE, harmless);
    open('guest');
    expect(stateFor('guest')).toBe(harmless);
  });

  it('stays put in a build without accounts', () => {
    open('guest', false);
    expect(stateFor('guest')).toBe(diary);
  });

  it('keeps the tour and the theme with the phone', () => {
    storage.setItem(STATE, JSON.stringify({ onboarded: true, settings: { lightMode: true }, name: 'Anna' }));
    open('guest');
    expect(JSON.parse(storage.getItem('serenity.device.v1')!)).toEqual({ onboarded: true, lightMode: true });
  });

  it('loses nothing when the write fails', () => {
    storage.setItem('serenity.sync-owner', 'anna');
    const write = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === scopedKey(STATE, anna)) throw new Error('QuotaExceededError');
      write(key, value);
    };
    open(anna);
    expect(storage.getItem(STATE)).toBe(diary);

    storage.setItem = write;
    open(anna);
    expect(stateFor(anna)).toBe(diary);
  });

  it('never overwrites what is already in the account', () => {
    storage.setItem(scopedKey(STATE, anna), '{"name":"newer"}');
    open(anna);
    expect(stateFor(anna)).toBe('{"name":"newer"}');
  });

  it('can run any number of times', () => {
    open(anna);
    open(anna);
    expect(stateFor(anna)).toBe(diary);
  });
});
