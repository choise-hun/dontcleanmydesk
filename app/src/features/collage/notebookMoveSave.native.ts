import { Platform } from 'react-native';

export function debounceNotebookMoveSave() {
  // Android는 홈 전환 직후 프로세스가 종료될 수 있어 이동을 즉시 저장 큐에 넣는다.
  return Platform.OS !== 'android';
}
