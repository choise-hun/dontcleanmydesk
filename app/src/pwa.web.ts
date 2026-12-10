// 웹 수집 보완: PWA 설치(매니페스트 + 서비스 워커). 설치하면 안드로이드 공유 시트(share_target)에도 뜬다.
export function setupPwa() {
  if (typeof document === 'undefined') return;
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/manifest.webmanifest';
    document.head.appendChild(link);
  }
  // D-P1: 프로덕션 빌드(expo export)에서만 등록한다. 개발 서버는 오래된 번들 캐시를 막기 위해 제외.
  if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
