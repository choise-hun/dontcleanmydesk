import type { CollageState } from '@/data/notes';

interface CollageWriterDeps {
  save(state: CollageState): Promise<unknown>;
  /** 계정이 바뀐 뒤에는 false. 늦은 저장을 버린다. */
  allowed(): boolean;
  /** 저장이 끝날 때까지 화면이 보여 줄 배치. 저장되면 null */
  onOptimistic(state: CollageState | null): void;
  onError(): void;
}

/** 콜라주 배치 저장의 순서·실패 처리. 기다리지 않고 저장해야 300ms 안에 끝난다(FR-COL-07). 웹과 앱이 함께 쓴다. */
export function createCollageWriter({ save, allowed, onOptimistic, onError }: CollageWriterDeps) {
  let pending: CollageState | null = null;
  let latest: CollageState | null = null;
  let queue = Promise.resolve();
  let seq = 0;

  function flush() {
    const change = pending;
    if (!change) return;
    pending = null;
    const request = seq;
    queue = queue.then(async () => {
      if (!allowed()) return;
      try {
        await save(change);
        if (request === seq) {
          latest = null;
          onOptimistic(null);
        }
      } catch {
        if (request === seq) {
          pending ??= change;
          onError();
        }
      }
    });
  }

  return {
    flush,
    commit(next: CollageState) {
      seq++;
      pending = next;
      latest = next;
      onOptimistic(next);
      flush();
    },
    /** 아직 저장이 확인되지 않은 마지막 배치 */
    latest: () => latest,
    /** 앞선 배치 저장이 끝난 뒤에 실행한다. */
    after(task: () => Promise<unknown>) {
      queue = queue.then(async () => {
        if (!allowed()) return;
        await task();
      });
    },
    /** 화면을 떠났다. 남은 저장은 이어 가되 결과를 화면에 알리지 않는다. */
    detach() {
      seq++;
    },
  };
}
