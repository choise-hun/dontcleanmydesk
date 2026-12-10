// FR-CAP-04 / WP-2B-2 D-K1~K4: 포커스 시 클립보드의 링크 1개를 제안한다.
// 권한이 이미 granted일 때만 읽고, 앱이 권한 창을 먼저 띄우지 않는다(Q-18 A).
import { useCallback, useEffect, useRef, useState } from 'react';

const HISTORY_KEY = 'clipboardSuggested';
const HISTORY_MAX = 50;

export interface ClipSuggestion { url: string; host: string }

/** 앞뒤 공백을 뺀 텍스트 전체가 http(s) URL 하나일 때만 정규화한 주소를 돌려준다. */
export function parseSingleUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

async function digest(url: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  return Array.from(new Uint8Array(bytes).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readHistory(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((row): row is string => typeof row === 'string') : [];
  } catch {
    return [];
  }
}

function remember(hash: string) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([...readHistory().filter((row) => row !== hash), hash].slice(-HISTORY_MAX)));
  } catch {
    // 기록하지 못해도 제안만 다시 뜰 수 있을 뿐이다.
  }
}

async function readGrantedClipboard(): Promise<string | null> {
  try {
    if (!navigator.permissions?.query || !navigator.clipboard?.readText) return null;
    const status = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
    if (status.state !== 'granted') return null;
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

export function useClipboardSuggest({ enabled, knownUrls }: { enabled: boolean; knownUrls: readonly string[] }) {
  const [suggestion, setSuggestion] = useState<(ClipSuggestion & { hash: string }) | null>(null);
  const enabledRef = useRef(enabled);
  const knownRef = useRef(knownUrls);
  const checking = useRef(false);
  const shownRef = useRef<string | null>(null);
  useEffect(() => { enabledRef.current = enabled; knownRef.current = knownUrls; }, [enabled, knownUrls]);

  const check = useCallback(async () => {
    if (!enabledRef.current || checking.current || document.visibilityState !== 'visible') return;
    checking.current = true;
    try {
      const url = parseSingleUrl((await readGrantedClipboard()) ?? '');
      if (!url) return;
      // 저장된 주소는 원문 그대로일 수 있으므로 같은 규칙으로 정규화해 비교한다.
      if (knownRef.current.some((known) => (parseSingleUrl(known) ?? known) === url)) return;
      const hash = await digest(url);
      if (readHistory().includes(hash) || shownRef.current === hash) return;
      // 한 번 보여 준 링크는 닫기·저장과 상관없이 다시 제안하지 않는다.
      shownRef.current = hash;
      remember(hash);
      setSuggestion({ url, hash, host: new URL(url).host });
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    const onFocus = () => { void check(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    onFocus();
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [check]);

  // 초기화가 끝나 enabled가 true가 되는 시점에도 한 번 확인한다(콜드 런치).
  useEffect(() => {
    if (enabled) void check();
  }, [enabled, check]);

  const dismiss = useCallback(() => setSuggestion(null), []);
  return { suggestion: enabled ? suggestion : null, dismiss };
}
