// Kotlin 서버 주소. 요청은 data/v1Client.ts가 맡는다.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
