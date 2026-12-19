import { getUrlAsync, hasUrlAsync } from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { soleUrl } from '@/data/capture';

/** 앱을 열거나 돌아왔을 때 iOS 클립보드에 링크가 있는지만 본다. 내용은 사용자가 저장을 누른 뒤 read()로 읽는다(명세 §5.3 I5). */
export function useClipboardSuggest(enabled: boolean) {
  const [offered, setOffered] = useState(false);
  const dismissed = useRef(false);

  useEffect(() => {
    // Android는 읽을 때 시스템 알림이 떠서 제안하지 않는다.
    if (Platform.OS !== 'ios' || !enabled) return undefined;
    let current = true;
    let left = false;
    const check = () => {
      if (dismissed.current) return;
      hasUrlAsync().then((has) => { if (current) setOffered(has); }, () => undefined);
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      // 붙여넣기 허용 창도 앱을 잠깐 비활성으로 만든다. 실제로 나갔다 온 때만 다시 본다.
      if (state === 'background') left = true;
      else if (state === 'active' && left) { left = false; check(); }
    });
    return () => { current = false; subscription.remove(); };
  }, [enabled]);

  const dismiss = useCallback(() => { dismissed.current = true; setOffered(false); }, []);
  const read = useCallback(async () => {
    setOffered(false);
    return soleUrl(await getUrlAsync() ?? '');
  }, []);
  return { offered, dismiss, read };
}
