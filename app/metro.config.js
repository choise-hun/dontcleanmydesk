const { getDefaultConfig } = require('expo/metro-config');

const { assertReleaseApiUrl } = require('./scripts/api-url-guard');

const config = getDefaultConfig(__dirname);

// Expo Router는 앱 번들에도 src/app의 *.web.tsx를 넣는다(실행은 안 함). 그러면 CanvasKit의 `fs`까지 끌려와
// 네이티브 번들이 실패하므로 앱에서는 빈 모듈로 바꾼다. 웹 해석은 그대로다.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  assertReleaseApiUrl({ platform, dev: context.dev });
  return platform !== 'web' && /\.web\.tsx$/.test(moduleName)
    ? { type: 'empty' }
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
