import type * as ExpoCrypto from 'expo-crypto';

/** React Native에는 globalThis.crypto가 없다. 단위 테스트가 네이티브 모듈을 끌어오지 않도록 쓸 때 부른다. */
export function fillRandom(bytes: Uint8Array): Uint8Array {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getRandomValues } = require('expo-crypto') as typeof ExpoCrypto;
  return getRandomValues(bytes);
}
