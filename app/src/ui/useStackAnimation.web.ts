/** 웹 전환은 CSS가 맡는다. 여기서 저장소를 읽으면 첫 화면의 모듈 순서가 바뀐다. */
export function useStackAnimation(): 'none' | 'fade' {
  return 'fade';
}
