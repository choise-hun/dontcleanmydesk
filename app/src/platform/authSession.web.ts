import type { V1User } from '@/data/v1Client';

// 웹의 세션은 authPort.web.ts가 맡는다. Expo Router가 웹 번들에도 settings.tsx를 넣으므로 앱 저장소가 끌려오지 않게 한다.
export const authSession = { readUser: (): V1User | null => null };
