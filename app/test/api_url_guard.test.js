'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertReleaseApiUrl } = require('../scripts/api-url-guard');

const release = { platform: 'ios', dev: false };

test('WP-7B-1 배포 번들은 HTTPS 서버 주소만 받는다', () => {
  for (const url of [undefined, '', 'localhost:8787', 'http://api.example.com', 'https']) {
    assert.throws(() => assertReleaseApiUrl(release, { EXPO_PUBLIC_API_URL: url }), /HTTPS/, String(url));
  }
  assert.doesNotThrow(() => assertReleaseApiUrl(release, { EXPO_PUBLIC_API_URL: 'https://api.example.com' }));
  assert.doesNotThrow(() => assertReleaseApiUrl(release, { ALLOW_INSECURE_API_URL: '1' }));
  for (const target of [{ platform: 'web', dev: false }, { platform: null, dev: false }, { platform: 'android', dev: true }]) {
    assert.doesNotThrow(() => assertReleaseApiUrl(target, {}), JSON.stringify(target));
  }
});
