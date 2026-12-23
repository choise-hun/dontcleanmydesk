/** 네이티브 화면용 토큰. 값의 원본은 tokens.css 라이트 블록이고 tokens.test.ts가 어긋남을 막는다. */
export const tokens = {
  bg: '#ECEEF0',
  surface: '#F1F4F7',
  paper: '#F1F4F7',
  cream: '#EDF0F3',
  surface2: '#DCE0E5',
  line: '#C7CCD3',
  seamHairline: '#C7CCD3',
  panelFrosted: 'rgba(241, 244, 247, 0.76)',
  ink: '#1D1D1F',
  muted: '#61656C',
  fill1Ink: '#F1F4F7',
  fill1Solid: '#B83D00',
  selectBg: 'rgba(29, 29, 31, 0.08)',
  selectLine: 'rgba(97, 101, 108, 0.50)',
  bad: '#C62828',
  scrim: 'rgba(22, 24, 27, 0.42)',
  shadowCover: '0 8px 18px rgba(29, 29, 31, 0.10), 0 2px 4px rgba(29, 29, 31, 0.06)',
  shadowAmbient: '0 2px 6px rgba(29, 29, 31, 0.06)',
  shadowLift: '0 6px 16px rgba(29, 29, 31, 0.12)',
  gutter: 18,
  radiusBlock: 3,
  radiusCard: 0,
  radiusPill: 9999,
  radiusCover: '5px 9px 9px 5px',
} as const;

/** --art-1~8 순서의 표지 색. */
export const coverTints = ['#C34811', '#6E7861', '#5C6470', '#C9BFA9', '#82718A', '#527878', '#AA7667', '#777B86'] as const;
