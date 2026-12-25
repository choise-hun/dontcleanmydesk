import type { SharePayload } from 'expo-sharing';
import { checkFile } from '@/data/capture';
import { isValidLinkUrl, QUICK_FILE_LIMIT, type QuickItemInput } from '@/data/notes';

export type Raw = SharePayload & { originalName?: string };
export type Local = Blob & { name: string };
type Copy = (input: Raw) => Promise<Local>;
type Drop = (file: Local) => void;

export const reasons = {
  too_many_files: '10개씩 나눠서 다시 공유해 주세요.',
  too_many_attachments: '링크와 파일을 합쳐 10개씩 나눠서 다시 공유해 주세요.',
  empty: '받은 내용이 없어요.',
  token: '내부 첨부 표시가 포함된 글은 담을 수 없어요.',
  link_invalid: '올바른 http 또는 https 주소가 아니에요.',
  file_unsupported: '지원하지 않는 파일이에요.',
  file_empty: '빈 파일이에요.',
  file_too_large: '이미지 20MB, 음악 50MB, 영상 200MB까지 담을 수 있어요.',
};

export async function prepare(raw: Raw[], copy: Copy, drop: Drop, current = () => true) {
  const files: Local[] = [];
  const excluded: (keyof typeof reasons)[] = [];
  const lines: string[] = [];
  const display: string[] = [];
  const result = { files, reasons: excluded, content: '', display };
  if (raw.length > QUICK_FILE_LIMIT) {
    excluded.push(raw.every(p => p.shareType !== 'text' && p.shareType !== 'url') ? 'too_many_files' : 'too_many_attachments');
    return result;
  }
  try {
    for (const p of raw) {
      if (!current()) break;
      const v = p.value;
      if (typeof v !== 'string' || !v.trim()) excluded.push('empty');
      else if (p.shareType === 'text') {
        if (v.includes('![[')) excluded.push('token');
        else { lines.push(v); display.push(v); }
      } else if (p.shareType === 'url') {
        if (!isValidLinkUrl(v)) excluded.push('link_invalid');
        else { lines.push(`![[link:${v}]]`); display.push(v); }
      } else if (!['image', 'audio', 'video', 'file'].includes(p.shareType)
        || !/^(image|audio|video)\/[\w.+-]+$/i.test(p.mimeType ?? '')
        || (p.shareType !== 'file' && !p.mimeType?.toLowerCase().startsWith(p.shareType + '/'))) {
        excluded.push('file_unsupported');
      } else {
        const file = await copy(p);
        const check = checkFile(file);
        if (!check.ok) { drop(file); excluded.push(check.reason); }
        else {
          files.push(file);
          display.push(`${file.name} · ${file.type}`);
        }
      }
    }
    if (!raw.length) excluded.push('empty');
    result.content = lines.join('\n');
    return result;
  } catch (error) {
    files.forEach(drop);
    throw error;
  }
}

type Draft = Awaited<ReturnType<typeof prepare>>;
type Phase = 'idle' | 'loading' | 'ready' | 'copyError' | 'saving' | 'failed' | 'saved' | 'discarded';
type State = { id: number; phase: Phase; draft?: Draft; error?: unknown; clearFailed?: boolean };
export type Ports = {
  read(): Raw[];
  clear(): void;
  copy: Copy;
  drop: Drop;
  write(input: QuickItemInput): Promise<() => void>;
};

function key(raw: Raw[]) {
  return JSON.stringify(raw.map(p => [p.shareType, p.value, p.mimeType]));
}

// 화면 수명과 분리한다. 쓰기 중인 건은 완료될 때까지 임시 파일을 소유한다.
export class Incoming {
  private state: State = { id: 0, phase: 'idle' };
  protected raw: Raw[] = [];
  private pending?: Raw[];
  private blocked = new Set<string>();
  private listeners = new Set<() => void>();
  constructor(private ports: Ports) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  protected publish(state: State) {
    this.state = state;
    this.listeners.forEach(fn => fn());
  }
  receive() {
    try { this.accept(this.ports.read()); }
    catch {
      if (this.state.phase === 'idle') this.publish({ id: this.state.id + 1, phase: 'copyError' });
    }
  }
  // 시작 경로의 보충 신호는 이미 처리 중이거나 정리에 실패한 건을 다시 열지 않는다.
  isUnseen(raw = this.ports.read()) {
    const id = key(raw);
    return raw.length > 0 && !this.blocked.has(id) && id !== key(this.raw)
      && (!this.pending || id !== key(this.pending));
  }
  private accept(raw: Raw[]) {
    if (this.blocked.has(key(raw))) {
      try {
        this.ports.clear();
        this.blocked.clear();
      } catch { console.warn('[share] 이전 수신 항목 정리 실패'); }
      return;
    }
    this.blocked.clear();
    if (this.state.phase !== 'idle' && key(raw) === key(this.raw)) {
      if (this.pending) this.pending = undefined;
      return;
    }
    if (['saving', 'failed'].includes(this.state.phase)) { this.pending = raw; return; }
    void this.start(raw);
  }
  protected unreadable() {
    this.state.draft?.files.forEach(this.ports.drop);
    this.raw = [];
    this.publish({ id: this.state.id + 1, phase: 'copyError' });
  }
  retry() {
    if (this.state.phase !== 'copyError') return;
    if (this.raw.length) void this.start(this.raw);
    else { this.reset(); this.receive(); }
  }
  protected async start(raw: Raw[]) {
    const id = this.state.id + 1;
    this.state.draft?.files.forEach(this.ports.drop);
    this.raw = raw;
    this.publish({ id, phase: 'loading' });
    const current = () => id === this.state.id;
    try {
      const draft = await prepare(raw, this.ports.copy, this.ports.drop, current);
      if (current()) this.publish({ id, phase: 'ready', draft });
      else draft.files.forEach(this.ports.drop);
    } catch {
      if (current()) this.publish({ id, phase: 'copyError' });
    }
  }
  async save(id: number, bookId: string) {
    const { draft, phase } = this.state;
    if (id !== this.state.id || !bookId || !draft?.display.length || !['ready', 'failed'].includes(phase)) return;
    this.publish({ id, draft, phase: 'saving' });
    let after;
    try {
      after = await this.ports.write({ bookId, content: draft.content, files: draft.files });
    } catch (error) {
      if (id === this.state.id) this.publish({ id, draft, phase: 'failed', error });
      else draft.files.forEach(this.ports.drop);
      return;
    }
    if (id !== this.state.id) { draft.files.forEach(this.ports.drop); return; }
    this.finish('saved');
    after();
  }
  discard(id: number) {
    if (id !== this.state.id || this.state.phase === 'saving') return;
    this.state.draft?.files.forEach(this.ports.drop);
    this.finish('discarded');
  }
  protected finish(phase: 'saved' | 'discarded') {
    let clearFailed = false;
    try {
      const latest = this.ports.read();
      if (latest.length && key(latest) !== key(this.raw)) this.pending = latest;
      else if (!this.pending && latest.length) this.ports.clear();
    } catch { clearFailed = true; }
    const next = this.pending;
    this.pending = undefined;
    if (!clearFailed) this.raw = [];
    this.publish({ id: this.state.id + 1, phase, clearFailed });
    if (next) void this.start(next);
  }
  reset() {
    if (this.state.phase !== 'saving') this.state.draft?.files.forEach(this.ports.drop);
    this.pending = undefined;
    this.raw = [];
    this.publish({ id: this.state.id + 1, phase: 'idle' });
  }
  ownerChanged() {
    try {
      const latest = this.ports.read();
      if (latest.length && (this.blocked.has(key(latest)) || [this.raw, this.pending].some(p => p && key(p) === key(latest)))) this.ports.clear();
      this.blocked.clear();
    } catch {
      // 읽기 자체가 실패하면 현재 건과 보류 건 중 어느 쪽이 남았는지 알 수 없다.
      if (this.raw.length) this.blocked.add(key(this.raw));
      if (this.pending?.length) this.blocked.add(key(this.pending));
      console.warn('[share] 이전 수신 항목 정리 실패');
    }
    this.reset();
  }
}
