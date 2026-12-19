// 수집 분류·검사·절차 얼굴 순수 규칙(WP-2-3 D5~D9·D12). 네트워크·DOM·시계를 쓰지 않는다.
import type { ItemType } from '@/core/types';

import type { Item } from './notes';

export type AttachmentKind = 'image' | 'video' | 'music';

export const LINK_HOSTS: Readonly<{ video: readonly string[]; music: readonly string[] }> = {
  video: ['youtube.com', 'youtu.be', 'vimeo.com'],
  music: ['open.spotify.com', 'music.apple.com', 'soundcloud.com'],
};

const MB = 1024 * 1024;
export const FILE_LIMIT_BYTES: Readonly<Record<AttachmentKind, number>> = {
  image: 20 * MB,
  music: 50 * MB,
  video: 200 * MB,
};

export function soleUrl(text: string): string | null {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) return null;
    return value;
  } catch {
    return null;
  }
}

function matches(host: string, list: readonly string[]): boolean {
  return list.some((h) => host === h || host.endsWith('.' + h));
}

export function classifyUrl(url: string): 'video' | 'music' | 'link' {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/\.+$/, '');
  } catch {
    return 'link';
  }
  if (matches(host, LINK_HOSTS.music)) return 'music';
  if (matches(host, LINK_HOSTS.video)) return 'video';
  return 'link';
}

export function classifyText(text: string): { type: ItemType; sourceUrl: string | null } {
  const url = soleUrl(text);
  return url ? { type: classifyUrl(url), sourceUrl: url } : { type: 'text', sourceUrl: null };
}

export function classifyMime(mime: string): AttachmentKind | null {
  const value = mime.toLowerCase();
  if (value.startsWith('image/')) return 'image';
  if (value.startsWith('video/')) return 'video';
  if (value.startsWith('audio/')) return 'music';
  return null;
}

const EXTENSION_MIME = new Map(Object.entries({
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac',
}));

/** 앱 선택기가 MIME을 비우거나 뭉뚱그려 주면 확장자로 보완한다. */
export function mimeOf(mime: string | null | undefined, name: string): string {
  if (mime && classifyMime(mime)) return mime.toLowerCase();
  return EXTENSION_MIME.get(name.slice(name.lastIndexOf('.') + 1).toLowerCase()) ?? mime ?? '';
}

const PLAYABLE_EXTENSION = new Map([
  ...[...EXTENSION_MIME].map(([extension, mime]) => [mime, extension] as const),
  ['audio/x-m4a', 'm4a'], ['audio/m4a', 'm4a'], ['audio/x-wav', 'wav'], ['audio/wave', 'wav'], ['audio/vnd.wave', 'wav'],
]);

/** iOS는 확장자로 영상·음성 형식을 정한다. 모르는 종류는 기기가 내용을 살펴 여는 mp4·mp3로 둔다. */
export function playableExtension(mime: string): string {
  return PLAYABLE_EXTENSION.get(mime.toLowerCase()) ?? (classifyMime(mime) === 'video' ? 'mp4' : 'mp3');
}

export type FileCheck =
  | { ok: true; kind: AttachmentKind }
  | { ok: false; reason: 'file_unsupported' | 'file_empty' | 'file_too_large'; kind: AttachmentKind | null };

export function checkFile(file: { type: string; size: number }): FileCheck {
  const kind = classifyMime(file.type);
  if (!kind) return { ok: false, reason: 'file_unsupported', kind: null };
  if (file.size === 0) return { ok: false, reason: 'file_empty', kind };
  if (file.size > FILE_LIMIT_BYTES[kind]) return { ok: false, reason: 'file_too_large', kind };
  return { ok: true, kind };
}

function fnv1a(value: string): number {
  const normalized = value.normalize('NFC');
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) hash = Math.imul(hash ^ normalized.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

const TYPE_GLYPH: Record<ItemType, string> = { text: 'T', image: 'I', video: 'V', music: 'M', link: 'L' };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function proceduralFace(
  item: Pick<Item, 'type' | 'content' | 'title' | 'sourceUrl'>,
): { pattern: 0 | 1 | 2 | 3; glyph: string } {
  const basis = item.sourceUrl ? hostOf(item.sourceUrl)
    : item.type === 'text' ? item.content : item.title ?? item.type;
  const pattern = (fnv1a(item.type + '\n' + basis) % 4) as 0 | 1 | 2 | 3;
  const first = Array.from(basis.trim())[0];
  const glyph = first ? first.toLocaleUpperCase('en') : TYPE_GLYPH[item.type];
  return { pattern, glyph };
}
