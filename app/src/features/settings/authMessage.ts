import { AuthFailure } from '@/platform/authCore';

export const CHECK_FIELDS = '이메일 형식과 비밀번호(8자 이상)를 확인해 주세요.';

/** 로그인·가입·재설정 실패 문구. 계정이 있는지는 알려 주지 않는다. 다른 계정에 묶인 자료의 안내만 플랫폼마다 다르다. */
export function authMessage(error: unknown, mismatch: string, place: '브라우저' | '기기') {
  if (error instanceof AuthFailure) {
    switch (error.code) {
      case 'invalid_credentials': return '이메일 또는 비밀번호가 맞지 않아요.';
      case 'email_not_confirmed': return '메일로 보낸 확인 링크를 먼저 열어 주세요.';
      case 'email_not_authorized': return '지금은 이 주소로 메일을 보낼 수 없어요.';
      case 'invalid_fields': return CHECK_FIELDS;
      case 'weak_password': return '더 안전한 비밀번호를 넣어 주세요. 8자 이상이어야 해요.';
      case 'same_password': return '지금 쓰는 비밀번호와 다르게 정해 주세요.';
      case 'rate_limited': return '시도 횟수가 많아요. 잠시 후 다시 시도해 주세요.';
      case 'link_expired': return '링크가 만료됐거나 이미 사용됐어요. 다시 요청해 주세요.';
      case 'other_device': return `링크는 요청한 ${place}에서 열어야 해요. 가입 확인은 끝났으니 바로 로그인할 수 있어요.`;
      case 'google_cancelled': return 'Google 로그인을 취소했어요.';
      case 'google_failed': return 'Google 로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요.';
      case 'signed_out': return '로그인이 끝났어요. 다시 로그인해 주세요.';
    }
  }
  if (error instanceof Error && error.message === 'sync_account_mismatch') return mismatch;
  return '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
