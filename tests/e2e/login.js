// 人がサインインするための画面を開き、状態をリポジトリの外に保存する。入力内容やURLのパラメーターは記録しない。
// 保存先: 環境変数 E2E_STORAGE_STATE、無ければ %USERPROFILE%\.playwright-auth\gittest\state.json
const { chromium } = require('@playwright/test');
const path = require('path'), os = require('os'), fs = require('fs'), dns = require('dns').promises;
const OUT = process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json');
const APP = 'https://apps.powerapps.com/play/e/0db1f4ed-2637-ebe6-b892-29f7067990b2/a/f4939ca5-63fb-440e-9f50-5e070e0a5a88';
const SP = 'https://yasutake1.sharepoint.com/sites/';
const MIN = 60 * 1000;
const where = p => { try { const u = new URL(p.url()); return u.host + u.pathname; } catch { return '?'; } };
(async () => {
  // このPCではIPv6の通信が切れることがあるため、次の2つはIPv4のアドレスで開く。証明書は、元の名前のまま確かめられる
  const rules = [];
  for (const h of ['yasutake1.sharepoint.com', 'content.powerapps.com']) {
    const a = await dns.lookup(h, { family: 4 }).catch(() => null);
    if (a) rules.push(`MAP ${h} ${a.address}`);
  }
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: rules.length ? [`--host-resolver-rules=${rules.join(',')}`] : [] });
  // 保存済みの状態があれば引き継ぐ。切れていれば、画面でサインインし直す
  const c = await b.newContext({ locale: 'ja-JP', viewport: null, ...(fs.existsSync(OUT) ? { storageState: OUT } : {}) });
  const p = await c.newPage();
  const save = async s => { fs.mkdirSync(path.dirname(OUT), { recursive: true }); await c.storageState({ path: OUT }); console.log('SAVED', s); };
  try {
    // 1. SharePointで先にサインインする。表示するだけ
    await p.goto(SP + 'jouhousystem', { waitUntil: 'domcontentloaded' }).catch(() => {});
    console.log('WAITING_FOR_SIGNIN');
    await p.waitForURL(u => u.host === 'yasutake1.sharepoint.com' && u.pathname.startsWith('/sites/jouhousystem'), { timeout: 7 * MIN, waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(3000);
    const r = await p.goto(SP + 'jouhoushisutemu_kensyou', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
    console.log('TEST_SITE', r ? r.status() : 'ERR', where(p));
    await save('sharepoint');
    // 2. アプリを開く。認証の戻り先のページで止まったら開き直す
    const gallery = p.frameLocator('iframe[name="fullscreen-app-host"]').locator('[data-control-name="TaskGallery1"]').first();
    let ok = false;
    for (let i = 1; i <= 4 && !ok; i++) {
      await p.goto(APP, { waitUntil: 'domcontentloaded' }).catch(() => {});
      ok = await gallery.waitFor({ timeout: 40000 }).then(() => true, () => false);
      console.log('APP_TRY', i, ok, where(p));
    }
    // 3. 枠だけでは許可の前でも表示されるため、1行目に文字が出るまで待つ。許可の画面が出たら人が押す(自動では押さない)
    if (ok) {
      console.log('WAITING_FOR_DATA (許可の画面が出たら、内容を確かめて人が押す)');
      ok = await gallery.locator('[data-control-name="lblTaskTitle1"]').filter({ hasText: /\S/ }).first().waitFor({ timeout: 7 * MIN }).then(() => true, () => false);
      console.log('DATA', ok);
    }
    if (ok) { await p.waitForTimeout(3000); await save('app'); } else { process.exitCode = 1; }
  } catch (e) { console.log('STOPPED', where(p), e.name); process.exitCode = 1; }
  await b.close();
})();
