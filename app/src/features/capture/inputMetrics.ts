const PADDING = 20;

/** 백지 입력창의 줄 높이와 기본·최대 높이. 글자를 키워도 안내 문구 두 줄이 들어간다. lineHeight는 글자 배율이 곱해지기 전 값이다. */
export function inputMetrics(fontScale: number) {
  const lineHeight = fontScale > 2 ? 20 : 24;
  const height = Math.max(98, Math.ceil(lineHeight * fontScale * 2) + PADDING);
  return { lineHeight, height, maxHeight: Math.max(150, height) };
}
