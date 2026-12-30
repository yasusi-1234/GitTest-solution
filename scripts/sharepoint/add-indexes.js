// 「タスク一覧」Listの「期限」(DueDate)と「状態」(Status)にインデックスを付ける。列のほかの設定とタスクは変えない。
// 使い方: node add-indexes.js <サイトのURL>                        確認だけ(GETのみ。何も変えない)
//         node add-indexes.js <サイトのURL> --apply                検証役に付ける
//         node add-indexes.js <サイトのURL> --apply --production   本番役に付ける(承認後だけ)
// 付いている列は飛ばす。列が無いか、型が想定と違えば、何も変えずに止まる。変更前の列の定義は、リポジトリの外に書き出す。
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

const TYPES = { DueDate: 'DateTime', Status: 'Choice' };
const KEEP = ['Id', 'InternalName', 'Title', 'TypeAsString', 'Required', 'Choices', 'FillInChoice', 'DefaultValue', 'DefaultFormula', 'DisplayFormat']; // 変わってはいけない設定
const L = `/_api/web/lists(guid'${target.id}')`;
const mask = s => s.replace(/[^\s"'<>|:;,()]+@[^\s"'<>|:;,()]+/g, '(メール)');
const done = [];
let current = null, pending = [];

(async () => {
  const c = await request.newContext({ storageState: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'), extraHTTPHeaders: { Accept: 'application/json;odata=nometadata' } });
  const get = async u => { const r = await c.get(site + u, { maxRedirects: 0, maxRetries: 6, timeout: 15000 }); if (!r.ok()) throw new Error(`GET ${r.status()} ${u}`); return r.json(); };
  const fields = async () => (await get(L + '/fields')).value; // 隠し列のインデックスも表示するため、すべて読む
  const pick = (all, name) => all.find(f => f.InternalName === name);
  const show = f => JSON.stringify({ internalName: f.InternalName, title: f.Title, type: f.TypeAsString, indexed: f.Indexed });
  const indexed = all => all.filter(f => f.Indexed).map(f => `${f.InternalName}(${f.Title})`).join('、') || 'なし';
  try {
    const list = await get(L + '?$select=Title,ItemCount');
    if (list.Title !== 'タスク一覧') throw new Error('Listの名前が違います');
    const before = await fields();
    console.log(JSON.stringify({ role: target.role, mode: apply ? 'apply' : 'check', items: list.ItemCount }));
    const problems = [];
    for (const [name, type] of Object.entries(TYPES)) {
      const f = pick(before, name);
      console.log('COLUMN', f ? show(f) : `${name}: なし`);
      if (!f) problems.push(`${name} の列がありません`);
      else if (f.TypeAsString !== type) problems.push(`${name} の型が ${type} ではなく ${f.TypeAsString} です`);
      else if (typeof f.Indexed !== 'boolean') problems.push(`${name} の Indexed を読めません`);
      else if (type === 'Choice' && !Array.isArray(f.Choices)) problems.push(`${name} の選択肢を読めません`);
    }
    console.log('インデックス付きの列:', indexed(before));
    if (problems.length) throw new Error(problems.join('、') + '。何も変えていません');

    pending = Object.keys(TYPES).filter(n => !pick(before, n).Indexed);
    console.log('これから変える列:', pending.join('、') || 'なし');
    if (!pending.length) { console.log('2列とも付いています。何も変えていません'); return; }
    if (!apply) { console.log('確認だけです。何も変えていません'); return; }

    const dir = path.join(os.homedir(), '.playwright-auth', 'gittest', 'list-backup');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${target.id}-indexes-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ fields: before }, null, 1));
    console.log('BACKUP', file);

    const ctx = await c.post(site + '/_api/contextinfo', { maxRedirects: 0, maxRetries: 6, timeout: 15000 }); // 書き込み用の一時的な値を得るだけ
    if (!ctx.ok()) throw new Error('contextinfo ' + ctx.status());
    const digest = (await ctx.json()).FormDigestValue;

    while (pending.length) {
      const name = pending[0], old = pick(before, name);
      current = name;
      for (let n = 1; ; n++) {
        try {
          const r = await c.post(site + `${L}/fields(guid'${old.Id}')`, { maxRedirects: 0, timeout: 60000, data: JSON.stringify({ Indexed: true }), headers: { 'X-RequestDigest': digest, 'Content-Type': 'application/json;odata=nometadata', 'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*' } });
          if (!r.ok()) throw Object.assign(new Error(`POST ${r.status()} ${(await r.text()).slice(0, 300)}`), { fatal: true });
          break;
        } catch (e) { // 通信が切れたら、届いていないときだけもう一度送る
          if (e.fatal) throw e;
          if (pick(await fields(), name)?.Indexed === true) break;
          if (n >= 4) throw e;
        }
      }
      // 読み直して確かめてから、次の列へ進む
      const now = pick(await fields(), name);
      if (!now) throw new Error(`${name} を読み直せません`);
      const changed = KEEP.filter(k => JSON.stringify(old[k]) !== JSON.stringify(now[k]));
      console.log('AFTER', show(now), 'ほかの設定:', changed.length ? '変化あり ' + changed.join('、') : '変化なし');
      if (now.Indexed !== true) throw new Error(`${name} の Indexed が true になっていません`);
      if (changed.length) throw new Error(`${name} のほかの設定が変わっています: ${changed.join('、')}`);
      done.push(name);
      pending.shift();
      current = null;
    }
    console.log('完了:', done.join('、'));
    console.log('インデックス付きの列:', indexed(await fields()));
  } finally { await c.dispose(); }
})().catch(e => {
  console.error('ERR', mask(e.message.split('\n')[0]));
  if (current) {
    console.error('済んだ列:', done.join('、') || 'なし');
    console.error(`途中で止まった列: ${current}(変更が届いている場合があります。引数なしの確認で今の状態を見てください)`);
    console.error('手を付けていない列:', pending.filter(n => n !== current).join('、') || 'なし');
  }
  process.exitCode = 1;
});
