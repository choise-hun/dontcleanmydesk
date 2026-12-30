import { useEffect, useRef, useState } from 'react';

import { syncEngine, useSyncStatus } from '@/data/syncEngine';
import { canCopy, bookFields, idOf, proposal, type Review, sameWire } from '@/data/syncWrite';

const labels = { name: '이름', period: '기간', themeId: '속지', lastView: '보기 방식', coverPreset: '표지' };
const covers: Record<string, string> = { 'zine-1': '백지', 'zine-2': '콘크리트', 'zine-3': '슬레이트', 'zine-4': '먹' };
function describe(row: Review['remote']) {
  if (!row) return '없음';
  if (row.deletedAt !== null) return '삭제됨 · ' + idOf(row);
  if ('name' in row) {
    const cover =
      row.coverRemoteKey || row.coverLocalUri
        ? '사진'
        : ((Object.hasOwn(covers, row.coverPreset ?? '') ? covers[row.coverPreset!] : row.coverPreset) ?? '미지정');
    return [row.name, cover, row.themeId ?? '기본 속지', row.period, row.lastView === 'list' ? '목록' : '콜라주']
      .filter(Boolean)
      .join(' / ');
  }
  if ('content' in row) return [row.title, row.content, row.tags.join(', '), row.bookId].filter(Boolean).join(' / ');
  if ('itemId' in row) return [row.mimeType, row.bytes + ' B', row.itemId, row.id].join(' / ');
  return row.bookId + ' · ' + row.placements.length + '개 배치';
}
function options(review: Review) {
  const { local, remote, base, coverChosen } = review;
  if (canCopy(review)) return [['copy', '별도 노트로 사본 만들기']];
  if (!remote && 'coverPreset' in local && local.coverPreset && !/^(cover|solid)-[1-8]$/.test(local.coverPreset)) return [];
  if (!remote) return local.deletedAt === null ? [['new', '새 행으로 확인']] : [];
  if (local.deletedAt !== null || remote.deletedAt !== null) return [];
  if ('name' in local && 'name' in remote) {
    if (local.isDefault !== remote.isDefault || base === 'absent') return [];
    return bookFields
      .filter((f) =>
        f === 'coverPreset'
          ? (base !== 'unknown' || coverChosen) &&
            (!!local.coverRemoteKey || !!local.coverLocalUri || /^(cover|solid)-[1-8]$/.test(local.coverPreset ?? '')) &&
            (local.coverPreset !== remote.coverPreset || local.coverRemoteKey !== remote.coverRemoteKey || !!local.coverLocalUri)
          : !sameWire(local[f], remote[f]),
      )
      .map((f) => [f, '이 기기 ' + labels[f] + ' 반영']);
  }
  return [['local', '이 기기 변경 반영']];
}

export function useWriteReview() {
  const { writeBlock, reason, syncing } = useSyncStatus();
  const [review, setReview] = useState<Review>();
  const [fields, setFields] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const running = useRef(false);
  useEffect(
    () => () => {
      seq.current++;
    },
    [],
  );
  const reasonText =
    reason === 413
      ? '전송할 데이터가 너무 커요.'
      : reason === 400
        ? '전송할 데이터를 확인해 주세요.'
        : reason === 403 && writeBlock !== 'paused'
          ? '저장 권한이 없어요.'
          : reason === 429
            ? '잠시 후 다시 시도해 주세요.'
            : '';
  const status = writeBlock
    ? {
        upgrade: '앱이나 웹을 업데이트해 주세요.',
        unsupported: '서버 지원을 확인할 수 없어요.',
        paused: '표지 쓰기가 일시 중단됐어요.',
        review: '변경 확인 필요',
      }[writeBlock]
    : '';
  const reset = () => {
    setReview(undefined);
    setFields([]);
    setConfirm(false);
    setError('');
  };
  function close() {
    seq.current++;
    reset();
    running.current = false;
    setBusy(false);
  }
  async function run() {
    if (running.current || syncing) return;
    if (review && !confirm) {
      setConfirm(true);
      return;
    }
    running.current = true;
    const n = ++seq.current;
    setBusy(true);
    try {
      const rows = review ? await syncEngine.resolve(review, fields.length ? fields : null) : await syncEngine.review();
      if (n === seq.current) {
        reset();
        setReview(rows[0]);
      }
    } catch {
      if (n === seq.current) {
        reset();
        setError('연결 상태와 최신 변경, 관련 파일을 다시 확인해 주세요.');
      }
    } finally {
      if (n === seq.current) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  const target = review && ('name' in review.local ? review.local.name : idOf(review.local));
  return {
    status: [status, reasonText].filter(Boolean).join(' '),
    error,
    review,
    busy: busy || syncing,
    close,
    run,
    canReview: writeBlock === 'review' || writeBlock === 'paused',
    lines: review
      ? [
          '이 기기 · ' + describe(review.local),
          '서버 · ' + describe(review.remote),
          ...(review.dependents.length
            ? ['연결된 항목 ' + review.dependents.length + '건 · ' + review.dependents.join(', ')]
            : []),
          ...('name' in review.local && review.base === 'unknown' && !review.coverChosen && review.remote
            ? ['표지를 바꾸려면 검토 후 다시 선택해 주세요.']
            : []),
        ]
      : [],
    choices:
      review && !confirm
        ? options(review).map(([key, label]) => ({
            key,
            label,
            checked: fields.includes(key),
            toggle: () => setFields((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])),
          }))
        : [],
    result: review ? '결과 · ' + describe(proposal(review, fields.length ? fields : null)) : '',
    warning: confirm ? target + ' · 이 기기의 미선택 변경 1건을 버릴까요?' : '',
    action: busy
      ? '확인 중…'
      : confirm
        ? '버리고 계속'
        : !review
          ? '변경 확인'
          : fields.length
            ? '선택한 변경 반영'
            : review.remote
              ? '서버 값 유지'
              : '이 기기 변경 버리기',
  };
}
