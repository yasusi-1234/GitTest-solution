const { defineConfig } = require('@playwright/test');
const os = require('os'), path = require('path');
const { STATE } = require('./lib/env');

// 失敗時に画面の内容(アカウント名を含む)をファイルに残さない
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

// 合否は既定の 1366×768 で決める。E2E_VIEWPORT=1920x1080 は、画面の幅による不具合と、絞り込みの不具合を見分けるための診断用
const [width, height] = (process.env.E2E_VIEWPORT || '1366x768').split('x').map(Number);

module.exports = defineConfig({
  testDir: '.',
  testMatch: '*.spec.js',
  outputDir: path.join(os.tmpdir(), 'gittest-e2e-results'),
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 300 * 1000,
  expect: { timeout: 10 * 1000 },
  reporter: [['list']],
  use: {
    channel: 'chrome',
    viewport: { width, height },
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    storageState: STATE,
    actionTimeout: 15 * 1000,
    // 通信と画面には認証の情報やメールアドレスが入るため、記録しない
    trace: 'off', video: 'off', screenshot: 'off',
  },
});
