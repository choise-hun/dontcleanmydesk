import { V1ApiError } from '@/data/v1Client';

export const CHECK_FIELDS = '이메일 형식과 비밀번호(8자 이상)를 확인해 주세요.';

/** 로그인·가입 실패 문구. 다른 계정에 묶인 자료의 안내만 플랫폼마다 다르다. */
export function authMessage(error: unknown, mismatch: string) {
  if (error instanceof V1ApiError) {
    if (error.status === 401) return '이메일 또는 비밀번호가 맞지 않아요.';
    if (error.status === 409 && error.code === 'validation_failed') return '이미 사용 중인 이메일이에요.';
    if (error.status === 400 && error.code === 'validation_failed') return CHECK_FIELDS;
    if (error.status === 429) return '시도 횟수가 많아요. 잠시 후 다시 시도해 주세요.';
  }
  if (error instanceof Error && error.message === 'sync_account_mismatch') return mismatch;
  return '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
