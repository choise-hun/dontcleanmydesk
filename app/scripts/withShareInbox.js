const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// scripts/ios/ShareIntoViewController.swift가 바탕으로 삼은 expo-sharing 58.0.19 템플릿.
const TEMPLATE_SHA256 = 'c7c77563a6293b2baa895c6e4058afa6a4d8b9465ce25ff538a872ee74cafa5a';
const NAME = 'ShareIntoViewController.swift';

// 먼저 등록한 dangerous mod가 나중에 실행된다. expo-sharing보다 앞에 있어야 SDK 파일을 덮는다.
module.exports = config => {
  const names = (config.plugins ?? []).map(p => Array.isArray(p) ? p[0] : p);
  const own = names.findIndex(n => typeof n === 'string' && n.endsWith('/withShareInbox'));
  if (own < 0 || own > names.indexOf('expo-sharing')) {
    throw Error('withShareInbox는 app.json plugins에서 expo-sharing보다 앞에 있어야 합니다.');
  }
  return withDangerousMod(config, ['ios', mod => {
    const target = path.join(mod.modRequest.platformProjectRoot, 'expo-sharing-extension', NAME);
    const hash = createHash('sha256').update(fs.readFileSync(target)).digest('hex');
    if (hash !== TEMPLATE_SHA256) {
      throw Error('expo-sharing 템플릿이 바뀌었습니다. scripts/ios의 공유 확장을 대조한 뒤 해시를 고치세요.');
    }
    fs.copyFileSync(require.resolve('./ios/' + NAME), target);
    return mod;
  }]);
};
