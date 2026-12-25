import type { NativeTransport } from '@/data/v1Client';

/** 웹은 쿠키와 fetch를 그대로 쓴다. */
export const transport: NativeTransport | undefined = undefined;
