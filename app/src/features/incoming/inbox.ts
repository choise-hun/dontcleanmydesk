import { Incoming, type Ports, type Raw } from './session';

const ID = /^(\d{13})-[\dA-F]{8}(-[\dA-F]{4}){3}-[\dA-F]{12}$/i;
const WRITING = '.w-';
const TRASH = '.x-';
const EXPIRY = 24 * 60 * 60 * 1000;

/** iOS 공유 확장이 수신 한 건마다 폴더를 만드는 `share-inbox`. */
export type Folder = {
  names(): string[];
  manifest(id: string): string;
  uri(id: string, file: number): string;
  rename(from: string, to: string): void;
  remove(name: string): void;
};

// 삭제는 늘 읽어 둔 ID를 지정한다. 확장이 그 사이 확정한 건에는 닿지 않는다.
export class Inbox {
  private blocked = new Set<string>();
  private cutoff = 0;
  constructor(private folder: Folder, private now: () => number = Date.now) {}

  private expired(id: string) {
    return Math.abs(this.now() - Number(ID.exec(id)?.[1])) >= EXPIRY;
  }
  private received() {
    const ids = this.folder.names().filter(name => ID.test(name)).sort().reverse();
    // 전환 때 목록을 못 읽었으면 그때까지 받은 건을 모두 이전 계정 것으로 본다.
    for (const id of ids) if (Number(ID.exec(id)?.[1]) <= this.cutoff) this.blocked.add(id);
    return ids;
  }
  /** 읽어도 되는 건을 최신순으로 준다. */
  list() { return this.received().filter(id => !this.blocked.has(id)); }

  read(id: string): Raw[] {
    const { v, payloads } = JSON.parse(this.folder.manifest(id));
    if (v !== 1 || !Array.isArray(payloads)) throw Error('manifest');
    return payloads.map(({ type, value, file, mimeType, originalName }) => {
      if (type === 'text' || type === 'url') return { shareType: type, value, mimeType };
      if (!Number.isSafeInteger(file) || file < 0) throw Error('manifest');
      return { shareType: type, value: this.folder.uri(id, file), mimeType, originalName };
    });
  }
  /** 이름을 바꾼 순간 폐기가 확정된다. 실패한 건은 실행 중 다시 읽지 않는다. */
  remove(id: string) {
    try {
      if (this.folder.names().includes(id)) this.folder.rename(id, TRASH + id);
    } catch {
      this.blocked.add(id);
      console.warn('[share] 수신 항목 정리 실패');
      return false;
    }
    this.blocked.delete(id);
    this.erase(TRASH + id);
    return true;
  }
  private erase(name: string) {
    try { if (this.folder.names().includes(name)) this.folder.remove(name); }
    catch { console.warn('[share] 수신 항목 삭제 실패'); }
  }
  /** 끝난 건과 만료된 건을 지운다. `held`는 화면이 잡고 있는 건이다. */
  sweep(held: (string | undefined)[]) {
    for (const id of this.received()) {
      if (this.blocked.has(id) || (this.expired(id) && !held.includes(id))) this.remove(id);
    }
    for (const name of this.folder.names()) {
      const id = name.slice(TRASH.length);
      if (!ID.test(id)) continue;
      if (name.startsWith(TRASH) || (name.startsWith(WRITING) && this.expired(id))) this.erase(name);
    }
  }
  purge() {
    try { this.received().forEach(id => this.remove(id)); }
    catch {
      this.cutoff = this.now();
      console.warn('[share] 이전 수신 항목 정리 실패');
    }
  }
}

/** 내용 대신 ID로 수신 건을 구분하는 iOS용 흐름. 화면 단계와 저장은 그대로 쓴다. */
export class InboxIncoming extends Incoming {
  private current?: string;
  private next?: string;
  constructor(private inbox: Inbox, ports: Pick<Ports, 'copy' | 'drop' | 'write'>) {
    super({ ...ports, read: () => [], clear: () => {} });
  }
  private unseen() {
    const held = [this.current, this.next];
    this.inbox.sweep(held);
    return this.inbox.list().filter(id => !held.includes(id));
  }
  isUnseen() { return this.unseen().length > 0; }

  // 새로 확정된 건 가운데 최신 하나만 남긴다.
  private queue() {
    const [latest, ...older] = this.unseen();
    if (!latest) return;
    if (this.next) older.push(this.next);
    this.next = latest;
    older.forEach(id => this.inbox.remove(id));
  }
  receive() {
    try { this.queue(); } catch {
      if (this.snapshot().phase === 'idle') this.unreadable();
      return;
    }
    if (!['saving', 'failed'].includes(this.snapshot().phase)) this.open();
  }
  private open() {
    if (!this.next) return;
    const id = this.next;
    const previous = this.current;
    this.current = id;
    this.next = undefined;
    let raw: Raw[] | undefined;
    try { raw = this.inbox.read(id); } catch { this.unreadable(); }
    if (raw) void this.start(raw);
    if (previous) this.inbox.remove(previous);
  }
  protected finish(phase: 'saved' | 'discarded') {
    const clearFailed = !!this.current && !this.inbox.remove(this.current);
    this.current = undefined;
    try { this.queue(); } catch { /* 새 건은 다음 수신 때 다시 찾는다. */ }
    this.raw = [];
    this.publish({ id: this.snapshot().id + 1, phase, clearFailed });
    this.open();
  }
  reset() {
    this.current = this.next = undefined;
    super.reset();
  }
  ownerChanged() {
    this.inbox.purge();
    this.reset();
  }
}
