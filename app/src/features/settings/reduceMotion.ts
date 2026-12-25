import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

// notes와 localDb는 서로 참조하므로 notes부터 읽는다.
import '@/data/notes';
import { localDb } from '@/data/localDb';

// reduceMotion.web.ts의 네이티브 짝. 사용자가 고른 값이 없으면 시스템 설정을 따른다.
const listeners = new Set<() => void>();
let preference: boolean | undefined;
let system = false;
const reduced = () => preference ?? system;

function update() {
  for (const listener of listeners) listener();
}

export function startMotionPreference() {
  let active = true;
  const setSystem = (value: boolean) => {
    if (!active) return;
    system = value;
    update();
  };
  void AccessibilityInfo.isReduceMotionEnabled().then(setSystem);
  const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystem);
  void localDb.transact(['meta'], { meta: ['reduceMotion'] }, ({ meta }) => ({ write: {}, result: meta.reduceMotion }))
    .then((value) => {
      if (!active || preference !== undefined || typeof value !== 'boolean') return;
      preference = value;
      update();
    }).catch((error: unknown) => console.warn('[settings] 움직임 설정을 읽지 못했어요.', error));
  return () => {
    active = false;
    subscription.remove();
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
  return useSyncExternalStore(subscribe, reduced, reduced);
}
