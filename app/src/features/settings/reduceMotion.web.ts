import { useSyncExternalStore } from 'react';

import { localDb } from '@/data/localDb';

const QUERY = '(prefers-reduced-motion: reduce)';
const listeners = new Set<() => void>();
let preference: boolean | undefined;
let reduced = false;

function update() {
  reduced = preference ?? window.matchMedia(QUERY).matches;
  document.documentElement.toggleAttribute('data-reduce-motion', reduced);
  for (const listener of listeners) listener();
}

export function startMotionPreference() {
  const media = window.matchMedia(QUERY);
  let active = true;
  update();
  const stored = localDb.transact(['meta'], { meta: ['reduceMotion'] }, ({ meta }) => ({
    write: {}, result: meta.reduceMotion,
  }));
  void stored.then((value) => {
    if (!active || typeof value !== 'boolean') return;
    preference = value;
    update();
  }).catch((error: unknown) => {
    if (active) console.warn('[settings] 움직임 설정을 읽지 못했어요.', error);
  });
  media.addEventListener('change', update);
  return () => {
    active = false;
    media.removeEventListener('change', update);
  };
}

export async function saveMotionPreference(value: boolean) {
  await localDb.transact(['meta'], {}, () => ({ write: { meta: { reduceMotion: value } }, result: undefined }));
  preference = value;
  update();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useReduceMotion() {
  return useSyncExternalStore(subscribe, () => reduced, () => false);
}
