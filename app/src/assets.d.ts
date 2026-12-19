// expo-env.d.ts는 git에서 빠지므로 앱에서 쓰는 그림 종류만 직접 선언한다.
declare module '*.png' {
  const source: number;
  export default source;
}
