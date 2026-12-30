// 「タスク一覧」Listに「担当者メールアドレス」列(内部名 AssigneeEmail)を加える。
// 使い方: node add-assignee-email.js <サイトのURL>                        確認だけ(GETのみ。何も変えない)
//         node add-assignee-email.js <サイトのURL> --apply                検証役に加える
//         node add-assignee-email.js <サイトのURL> --apply --production   本番役に加える(承認後だけ)
// 列が既にあれば、何も変えずに終わる。変更前の列とタスクの値は、リポジトリの外に書き出す。
// サインインは tests/e2e の `npm run login` で保存した状態を使う。
require('./ipv4-only');
const { request } = require('../../tests/e2e/node_modules/@playwright/test');
const path = require('path'), os = require('os'), fs = require('fs');
const SITES = {
  'https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou': { role: '検証役', id: '4aa02815-5546-44bf-80dc-b8b39680c3e1' },
  'https://yasutake1.sharepoint.com/sites/jouhousystem': { role: '本番役', id: '39d719be-e800-47b2-9e48-f24dc9fd128a' },
};
const [site, ...opt] = process.argv.slice(2);
const target = Object.hasOwn(SITES, site ?? '') ? SITES[site] : null;
const apply = opt.includes('--apply'), production = opt.includes('--production');
const stop = m => { console.error('止めました: ' + m); process.exit(2); };
if (!target) stop('対象外のURLです');
if (opt.some(o => !['--apply', '--production'].includes(o))) stop('不明な指定です');
if (target.role === '本番役' && apply && !production) stop('本番役には --production が必要です');
if (target.role === '検証役' && production) stop('検証役に --production は使えません');

const NAME = 'AssigneeEmail', DISPLAY = '担当者メールアドレス';
const XML = `<Field Type="Text" Name="${NAME}" StaticName="${NAME}" DisplayName="${DISPLAY}" MaxLength="255" Required="FALSE"/>`;
const L = `/_api/web/lists(guid'${target.id}')`;

(async () => {
  const c = await request.newContext({ storageState: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'), extraHTTPHeaders: { Accept: 'application/json;odata=nometadata' } });
  const get = async u => { const r = await c.get(site + u, { maxRedirects: 0, maxRetries: 6, timeout: 15000 }); if (!r.ok()) throw new Error(`GET ${r.status()} ${u}`); return r.json(); };
  const fields = async () => (await get(L + '/fields?$filter=Hidden eq false')).value;
  const find = async () => (await fields()).find(f => f.InternalName === NAME);
  try {
    const list = await get(L + '?$select=Title,ItemCount');
    if (list.Title !== 'タスク一覧') throw new Error('Listの名前が違います');
    const before = await fields();
    const same = before.filter(f => f.InternalName === NAME || f.Title === DISPLAY);
    console.log(JSON.stringify({ role: target.role, mode: apply ? 'apply' : 'check', items: list.ItemCount, exists: same.map(f => f.InternalName) }));
    if (same.length) { console.log('同じ列が既にあります。何も変えていません'); return; }
    if (!apply) { console.log('確認だけです。何も変えていません'); return; }

    const items = [];
    for (let u = L + '/items?$top=1000'; u;) { const r = await get(u); items.push(...r.value); u = r['odata.nextLink']?.replace(site, ''); }
    const dir = path.join(os.homedir(), '.playwright-auth', 'gittest', 'list-backup');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${target.id}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ fields: before, items }, null, 1));
    console.log('BACKUP', file, items.length);

    const ctx = await c.post(site + '/_api/contextinfo', { maxRetries: 6, timeout: 15000 }); // 書き込み用の一時的な値を得るだけ
    if (!ctx.ok()) throw new Error('contextinfo ' + ctx.status());
    const digest = (await ctx.json()).FormDigestValue;
    for (let n = 1; ; n++) {
      try {
        const r = await c.post(site + L + '/fields/createfieldasxml', { timeout: 30000, data: { parameters: { SchemaXml: XML, Options: 24 } }, headers: { 'X-RequestDigest': digest, 'Content-Type': 'application/json;odata=nometadata' } }); // 8=内部名を指定どおり + 16=既定のビューに追加
        if (!r.ok()) throw Object.assign(new Error(`POST ${r.status()} ${(await r.text()).slice(0, 300)}`), { fatal: true });
        break;
      } catch (e) { // 通信が切れたら、届いていないときだけもう一度送る
        if (e.fatal || n >= 4) throw e;
        if (await find()) break;
      }
    }
    const f = await find();
    console.log('ADDED', JSON.stringify([f.InternalName, f.Title, f.TypeAsString, f.MaxLength, f.Required, f.DefaultValue]));
  } finally { await c.dispose(); }
})().catch(e => { console.error('ERR', e.message.split('\n')[0]); process.exitCode = 1; });
