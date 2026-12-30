// 「タスク一覧」Listの「状態」を6つの値にそろえる。1回に1段階だけ動かす。
//   add    : 「作業中」「保留」「レビュー」「取消」を選択肢に加える(「対応中」は残す)
//   values : タスクの「対応中」を「作業中」に書き換える
//   remove : 「対応中」を選択肢から外す(使っているタスクがあれば止まる)
// 使い方: node migrate-status.js <サイトのURL> <段階>                        確認だけ(GETのみ。何も変えない)
//         node migrate-status.js <サイトのURL> <段階> --apply                検証役に行う
//         node migrate-status.js <サイトのURL> <段階> --apply --production   本番役に行う(承認後だけ)
// values の --apply には、承認されたタスクのIDを --ids=2,4 の形で付ける。実際の対象と違えば、何も変えずに止まる。
// 選択肢が想定と違えば、何も変えずに止まる。変更前の選択肢とタスクの値は、リポジトリの外に書き出す。
// サインインは tests/e2e の `npm run login` で保存した状態を使う。
require('./ipv4-only');
const { request } = require('../../tests/e2e/node_modules/@playwright/test');
const path = require('path'), os = require('os'), fs = require('fs');
const SITES = {
  'https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou': { role: '検証役', id: '4aa02815-5546-44bf-80dc-b8b39680c3e1' },
  'https://yasutake1.sharepoint.com/sites/jouhousystem': { role: '本番役', id: '39d719be-e800-47b2-9e48-f24dc9fd128a' },
};
const OLD = '対応中', NEW = '作業中';
const START = ['未着手', OLD, '完了'];
const MIXED = ['未着手', OLD, NEW, '保留', 'レビュー', '完了', '取消'];
const GOAL = MIXED.filter(x => x !== OLD);
const STEPS = { add: { from: START, to: MIXED }, values: { from: MIXED }, remove: { from: MIXED, to: GOAL } };

const [site, step, ...opt] = process.argv.slice(2);
const target = Object.hasOwn(SITES, site ?? '') ? SITES[site] : null;
const plan = Object.hasOwn(STEPS, step ?? '') ? STEPS[step] : null;
const apply = opt.includes('--apply'), production = opt.includes('--production');
const ids = opt.find(o => /^--ids=\d+(,\d+)*$/.test(o))?.slice(6).split(',').map(Number).sort((a, b) => a - b);
const stop = m => { console.error('止めました: ' + m); process.exit(2); };
if (!target) stop('対象外のURLです');
if (!plan) stop('段階は add、values、remove のどれかです');
if (opt.some(o => !['--apply', '--production'].includes(o) && !(ids && o.startsWith('--ids=')))) stop('不明な指定です');
if (step === 'values' && apply && !ids) stop('書き換えるタスクのIDを --ids= で指定してください');
if (target.role === '本番役' && apply && !production) stop('本番役には --production が必要です');
if (target.role === '検証役' && production) stop('検証役に --production は使えません');

const L = `/_api/web/lists(guid'${target.id}')`, FIELD = L + "/fields/getbyinternalnameortitle('Status')";
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const c = await request.newContext({ storageState: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'), extraHTTPHeaders: { Accept: 'application/json;odata=minimalmetadata' } });
  const get = async u => { const r = await c.get(site + u, { maxRedirects: 0, maxRetries: 6, timeout: 15000 }); if (!r.ok()) throw new Error(`GET ${r.status()} ${u}`); return r.json(); };
  const choices = async () => (await get(FIELD)).Choices;
  const load = async () => { const a = []; for (let u = L + '/items?$top=1000'; u;) { const r = await get(u); a.push(...r.value); u = r['odata.nextLink']?.replace(site, ''); } return a; };
  const count = a => a.reduce((m, i) => ({ ...m, [i.Status]: (m[i.Status] || 0) + 1 }), {});
  try {
    if ((await get(L + '?$select=Title')).Title !== 'タスク一覧') throw new Error('Listの名前が違います');
    const field = await get(FIELD), items = await load(), olds = items.filter(i => i.Status === OLD);
    console.log(JSON.stringify({ role: target.role, step, mode: apply ? 'apply' : 'check', choices: field.Choices, tasks: count(items) }));
    if (plan.to && eq(field.Choices, plan.to)) { console.log('この段階は済んでいます。何も変えていません'); return; }
    if (!eq(field.Choices, plan.from)) throw new Error('選択肢が想定と違います。何も変えていません');
    const odd = items.filter(i => !MIXED.includes(i.Status));
    if (odd.length) throw new Error(`想定外の状態のタスクが ${odd.length} 件あります。何も変えていません`);
    if (step === 'remove' && olds.length) throw new Error(`「${OLD}」のタスクが ${olds.length} 件残っています。何も変えていません`);
    console.log(plan.to ? '変更後の選択肢: ' + plan.to.join('、') : `書き換えるタスクのID: ${olds.map(i => i.Id).join(', ') || 'なし'}`);
    if (step === 'values' && ids && !eq(olds.map(i => i.Id).sort((a, b) => a - b), ids)) throw new Error('対象のタスクが --ids と違います。何も変えていません');
    if (!apply) { console.log('確認だけです。何も変えていません'); return; }

    const dir = path.join(os.homedir(), '.playwright-auth', 'gittest', 'list-backup');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${target.id}-status-${step}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ field, items }, null, 1));
    console.log('BACKUP', file, items.length);

    const ctx = await c.post(site + '/_api/contextinfo', { maxRetries: 6, timeout: 15000 }); // 書き込み用の一時的な値を得るだけ
    if (!ctx.ok()) throw new Error('contextinfo ' + ctx.status());
    const digest = (await ctx.json()).FormDigestValue;
    // 通信が切れたら、届いていないときだけもう一度送る
    const merge = async (u, data, type, etag, landed) => {
      for (let n = 1; ; n++) {
        try {
          const r = await c.post(site + u, { data, timeout: 30000, headers: { 'X-RequestDigest': digest, 'Content-Type': type, 'X-HTTP-Method': 'MERGE', 'IF-MATCH': etag } });
          if (!r.ok()) throw Object.assign(new Error(`POST ${r.status()} ${(await r.text()).slice(0, 300)}`), { fatal: true });
          return;
        } catch (e) { if (e.fatal || n >= 4) throw e; if (await landed()) return; }
      }
    };
    if (plan.to) {
      await merge(FIELD, JSON.stringify({ __metadata: { type: 'SP.FieldChoice' }, Choices: { results: plan.to } }), 'application/json;odata=verbose', '*', async () => eq(await choices(), plan.to));
    } else {
      for (const i of olds) { // etagを付け、読んだ後にほかの人が変えたタスクは上書きしない
        await merge(`${L}/items(${i.Id})`, JSON.stringify({ Status: NEW }), 'application/json;odata=nometadata', i['odata.etag'], async () => (await get(`${L}/items(${i.Id})?$select=Status`)).Status === NEW);
        console.log('CHANGED', i.Id);
      }
    }
    // 状態以外の値が変わっていないかも確かめる
    const after = await load(), key = i => JSON.stringify([i.Id, i.Title, i.Detail, i.Priority, i.Assignee, i.DueDate, i.AssigneeEmail]);
    console.log('AFTER', JSON.stringify({ choices: await choices(), tasks: count(after), othersUnchanged: eq(items.map(key), after.map(key)) }));
  } finally { await c.dispose(); }
})().catch(e => { console.error('ERR', e.message.split('\n')[0]); process.exitCode = 1; });
