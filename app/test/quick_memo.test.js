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
    assert.match(source, /[bB]ackground\('#F1F4F7'/);
    assert.equal(source.split('dontcleanmydesk:///?compose=1').length, 2);
  }
});
