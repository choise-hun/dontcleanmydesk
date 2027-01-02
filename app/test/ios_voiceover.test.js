const test = require('node:test');
const assert = require('node:assert/strict');
const { expo } = require('../app.json');

test('D3 본 앱 언어와 React Native 한국어 낭독 플러그인을 함께 유지한다', () => {
  assert.equal(expo.ios.infoPlist.CFBundleDevelopmentRegion, 'ko');
  assert.deepEqual(expo.ios.infoPlist.CFBundleLocalizations, ['ko']);
  assert.equal(expo.plugins.filter(p => p === './scripts/withKoreanVoiceOver').length, 1);
  // 번역 키는 RN의 영문 원문과 설명에 의존하므로 버전 변경 시 다시 대조한다.
  assert.equal(require('react-native/package.json').version, '0.88.0');
});

test('D3 번역 단계는 본 앱의 프레임워크 삽입 전에 한 번만 실행한다', async () => {
  const plugin = require('../scripts/withKoreanVoiceOver');
  const embed = { comment: '[CP] Embed Pods Frameworks' };
  const phases = [embed];
  const project = {
    getTarget(type) {
      assert.equal(type, 'com.apple.product-type.application');
      return { uuid: 'main', target: { buildPhases: phases } };
    },
    addBuildPhase(files, type, comment, uuid, options) {
      assert.equal(uuid, 'main');
      assert.equal(type, 'PBXShellScriptBuildPhase');
      assert.match(options.shellScript, /korean-voiceover\.sh/);
      phases.push({ comment });
    },
  };
  for (let i = 0; i < 2; i++) {
    const config = plugin({ name: 'desk', slug: 'desk' });
    await config.mods.ios.xcodeproj({ ...config, modResults: project, modRequest: { platform: 'ios' } });
  }
  assert.equal(phases.length, 2);
  assert.equal(phases[1], embed);
});
