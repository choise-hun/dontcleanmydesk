const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('QuickMemo uses one fixed small target on each platform', () => {
  const [, config] = require('../app.json').expo.plugins.find(p => p[0] === 'expo-widgets');
  assert.equal(config.enableAndroid, true);
  assert.equal(config.widgets.length, 1);
  const [widget] = config.widgets;
  assert.equal(widget.name, 'QuickMemo');
  assert.deepEqual(widget.ios.supportedFamilies, ['systemSmall']);
  assert.equal(widget.android.resizeMode, 'none');
  for (const platform of ['ios', 'android']) {
    const source = fs.readFileSync(widget[platform].initialLayout, 'utf8');
    assert.match(source, /메모 쓰기/);
    // 글자색이 고정이라 배경도 고정해야 다크 모드에서 읽힌다.
    assert.match(source, /[bB]ackground\('#F8F9F9'/);
    assert.equal(source.split('dontcleanmydesk:///?compose=1').length, 2);
  }
});

test('DEF-040 공유 확장 교체는 SDK 템플릿과 플러그인 순서가 맞을 때만 된다', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const withShareInbox = require('../scripts/withShareInbox');
  const { plugins } = require('../app.json').expo;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'share-'));
  const target = path.join(root, 'expo-sharing-extension/ShareIntoViewController.swift');
  const sdk = path.join(path.dirname(require.resolve('expo-sharing/package.json')), 'plugin/template-files/ios/ShareIntoViewController.swift');
  const run = () => withShareInbox({ name: 'x', slug: 'x', plugins }).mods.ios.dangerous({
    modRequest: { platformProjectRoot: root }, modResults: {},
  });
  try {
    fs.mkdirSync(path.dirname(target));
    fs.copyFileSync(sdk, target);
    await run();
    assert.equal(fs.readFileSync(target, 'utf8'), fs.readFileSync('scripts/ios/ShareIntoViewController.swift', 'utf8'));
    fs.writeFileSync(target, fs.readFileSync(sdk, 'utf8') + '\n');
    await assert.rejects(run, /템플릿이 바뀌었습니다/);
    assert.throws(() => withShareInbox({ plugins: [...plugins].reverse() }), /앞에 있어야/);
  } finally { fs.rmSync(root, { recursive: true }); }
});
