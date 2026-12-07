'use client';

import * as React from 'react';

import { personalKey } from '@/lib/account-scope';
import { parseMixerMode, type MixerMode } from '@/lib/sound-studio-view';

/**
 * Which view of the mixer the reader prefers, Simple or All settings, kept on
 * this phone under their account. Simple until they choose otherwise.
 */

const STORAGE_KEY = 'serenity.mixer-mode.v1';
const listeners = new Set<() => void>();

function read(): MixerMode {
  try {
    return parseMixerMode(window.localStorage.getItem(personalKey(STORAGE_KEY)));
  } catch {
    return 'simple';
  }
}

let memory: MixerMode | null = null;

function snapshot(): MixerMode {
  return memory ?? read();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === personalKey(STORAGE_KEY)) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function write(mode: MixerMode) {
  try {
    window.localStorage.setItem(personalKey(STORAGE_KEY), mode);
    memory = null;
  } catch {
    // Storage blocked: remember it for this visit.
    memory = mode;
  }
  listeners.forEach((listener) => listener());
}

export function useMixerMode(): [MixerMode, (mode: MixerMode) => void] {
  const mode = React.useSyncExternalStore(subscribe, snapshot, () => 'simple' as MixerMode);
  return [mode, write];
}
