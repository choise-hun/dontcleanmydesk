import { type ComponentRef, useEffect, useRef } from 'react';
import type { TextInput } from 'react-native';

/** 시트 창이 열리거나 닫히는 중에 autoFocus를 쓰면 Android에서 키보드가 뜨지 않는다. 창이 자리 잡은 뒤에 포커스한다. */
export function useLateFocus(active: boolean) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setTimeout(() => ref.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, [active]);
  return ref;
}
