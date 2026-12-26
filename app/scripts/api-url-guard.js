'use strict';

/** 배포할 앱 번들에 로컬·평문 서버 주소가 들어가지 않게 막는다. 로컬 시험과 CI는 ALLOW_INSECURE_API_URL=1로 알린다. */
function assertReleaseApiUrl({ platform, dev }, env = process.env) {
  // Metro는 웹 번들에서도 빈 모듈을 찾을 때 platform을 비워 부른다. 앱 이름이 있을 때만 검사한다.
  if (dev || (platform !== 'ios' && platform !== 'android')) return;
  if (env.ALLOW_INSECURE_API_URL === '1') return;
  const missing = ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL'].filter((name) => URL.parse(env[name] ?? '')?.protocol !== 'https:');
  if (!missing.length) return;
  throw new Error(`${missing.join(', ')}에 HTTPS 주소를 넣어야 앱을 배포 빌드할 수 있습니다. 로컬 시험이면 ALLOW_INSECURE_API_URL=1을 함께 주세요.`);
}

module.exports = { assertReleaseApiUrl };
