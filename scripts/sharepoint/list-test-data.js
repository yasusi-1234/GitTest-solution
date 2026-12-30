// 検証役の「タスク一覧」Listに、一覧画面のテストで使う境界値用のタスク6件(T1〜T6)を入れる。内容は docs/design-list.md 8.2 による。
// 使い方: node list-test-data.js <サイトのURL> --date=YYYY-MM-DD          確認だけ(GETのみ。何も変えない)
//         node list-test-data.js <サイトのURL> --date=YYYY-MM-DD --apply  追加・更新する
// --date はテストする日(日本の日付)。昨日・当日・翌日は、ここから計算する。別の日にテストするときは、日付を変えてもう一度動かす。
// 検証役のサイト専用。同じ作業内容のタスクがあれば、違う項目だけを直す。2件以上あれば、何も変えずに止まる。ほかのタスクには触れない。
// 「自分」のサインイン名は実行時に読み取り、画面には出さない。変更前のタスクは、リポジトリの外に書き出す。
// サインインは tests/e2e の `npm run login` で保存した状態を使う。
require('./ipv4-only');
const { request } = require('../../tests/e2e/node_modules/@playwright/test');
const path = require('path'), os = require('os'), fs = require('fs');
const TEST = 'https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou', LIST_ID = '4aa02815-5546-44bf-80dc-b8b39680c3e1';
const [site, ...opt] = process.argv.slice(2);
const apply = opt.includes('--apply'), dates = opt.filter(o => o.startsWith('--date='));
const stop = m => { console.error('止めました: ' + m); process.exit(2); };
if (site !== TEST) stop('検証役のサイト以外のURLです');
if (opt.some(o => o !== '--apply' && !o.startsWith('--date='))) stop('不明な指定です');
if (dates.length !== 1) stop('基準日を --date=YYYY-MM-DD で1つ指定してください');
const base = dates[0].slice(7), baseUtc = new Date(base + 'T00:00:00Z');
if (!/^\d{4}-\d{2}-\d{2}$/.test(base) || isNaN(baseUtc) || baseUtc.toISOString().slice(0, 10) !== base) stop('基準日が実在する日付ではありません');

const day = n => new Date(baseUtc.getTime() + n * 86400000).toISOString().slice(0, 10); // 世界時だけで計算し、PCの時間帯に左右されない
const SELF = '自分', MIXED = '自分(大文字まじり)', EMPTY = '空欄';
// 記号、作業内容、状態、優先度、担当者、メール、期限
const ROWS = [
  ['T1', '[一覧] 境界 昨日', '未着手', '高', '検証 太郎', SELF, day(-1)],
  ['T2', '[一覧] 境界 当日', '作業中', '高', '検証 花子', EMPTY, day(0)],
  ['T3', '[一覧] 境界 翌日', '保留', '中', '検証 太郎', EMPTY, day(1)],
  ['T4', '[一覧] 境界 空欄', 'レビュー', '低', '検証 花子', EMPTY, null],
  ['T5', '[一覧] 境界 完了', '完了', '中', '検証 太郎', EMPTY, day(-1)],
  ['T6', "[一覧] A'B&C", '取消', '高', '検証 花子', MIXED, day(-1)],
];
const TITLES = ROWS.map(r => r[1]);
const LABEL = { Title: '作業内容', Status: '状態', Priority: '優先度', Assignee: '担当者', AssigneeEmail: 'メール', DueDate: '期限' };
const L = `/_api/web/lists(guid'${LIST_ID}')`;
const mask = s => s.replace(/[^\s"'<>]+@[^\s"'<>]+/g, '(メール)');
const pacific = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
const siteDay = iso => { // サイトの時間帯(太平洋時間、夏時間を含む)で見た日付
  if (!iso) return null;
  const p = Object.fromEntries(pacific.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
const done = [];
let current = null;

(async () => {
  const c = await request.newContext({ storageState: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'), extraHTTPHeaders: { Accept: 'application/json;odata=minimalmetadata' } });
  const get = async u => { const r = await c.get(site + u, { maxRedirects: 0, maxRetries: 6, timeout: 15000 }); if (!r.ok()) throw new Error(`GET ${r.status()} ${u}`); return r.json(); };
  const load = async () => { const a = []; for (let u = L + '/items?$top=1000'; u;) { const r = await get(u); a.push(...r.value); u = r['odata.nextLink']?.replace(site, ''); } return a; };
  try {
    if ((await get('/_api/web?$select=Url')).Url !== TEST) throw new Error('接続先が検証役ではありません');
    const list = await get(L + '?$select=Title,ItemCount');
    if (list.Title !== 'タスク一覧') throw new Error('Listの名前が違います');
    const tz = (await get('/_api/web/regionalsettings/timezone')).Information;
    if (tz?.Bias !== 480 || tz?.DaylightBias !== -60) throw new Error('サイトの時間帯が太平洋時間ではありません。何も変えていません');

    const fields = (await get(L + '/fields')).value, field = n => fields.find(f => f.InternalName === n);
    const missing = Object.keys(LABEL).filter(n => !field(n));
    if (missing.length) throw new Error(`列がありません: ${missing.join('、')}。何も変えていません`);
    for (const [name, col] of [['Status', 2], ['Priority', 3]]) {
      const lack = [...new Set(ROWS.map(r => r[col]))].filter(v => !field(name).Choices?.includes(v));
      if (lack.length) throw new Error(`${LABEL[name]}の選択肢に ${lack.join('、')} がありません。何も変えていません`);
    }

    const me = (await get('/_api/web/currentuser?$select=UserPrincipalName')).UserPrincipalName?.trim().toLowerCase();
    if (!me || !me.includes('@')) throw new Error('自分のサインイン名を取れません。何も変えていません');
    const meMixed = me.replace(/[a-z]/g, (ch, i) => i % 2 ? ch : ch.toUpperCase());
    if (meMixed === me || meMixed === me.toUpperCase()) throw new Error('大文字まじりのサインイン名を作れません。何も変えていません');
    const MAIL = { [SELF]: me, [MIXED]: meMixed, [EMPTY]: null };

    // 期限は create-task-list.js と同じく、日付の0時にサイトの標準時の差を足した時刻で書く。夏時間の間は1時になるが、日付は変わらない
    const toUtc = d => d && new Date(Date.parse(d + 'T00:00:00Z') + tz.Bias * 60000).toISOString();
    const want = ROWS.map(([id, Title, Status, Priority, Assignee, mail, due]) => ({ id, due, data: { Title, Status, Priority, Assignee, AssigneeEmail: MAIL[mail], DueDate: toUtc(due) } }));
    for (const w of want) if (siteDay(w.data.DueDate) !== w.due) throw new Error(`${w.id} の期限を正しく計算できません。何も変えていません`);

    const value = (o, k) => k === 'DueDate' ? siteDay(o[k]) : (o[k] || null);
    const label = (o, k) => {
      const v = value(o, k);
      if (v === null) return EMPTY;
      if (k !== 'AssigneeEmail') return v;
      return v === me ? SELF : v === meMixed ? MIXED : '(ほかの値)';
    };
    const diff = (item, w) => Object.keys(LABEL).filter(k => value(item, k) !== value(w.data, k));
    const find = (all, w) => all.filter(i => i.Title === w.data.Title);

    const before = await load();
    console.log(JSON.stringify({ role: '検証役', mode: apply ? 'apply' : 'check', items: list.ItemCount, read: before.length, date: base }));
    const twice = [];
    const plan = want.map(w => {
      const hit = find(before, w), all = Object.keys(LABEL);
      if (hit.length > 1) { twice.push(w.id); console.log(w.id, `同じ作業内容が ${hit.length} 件あります`); return null; }
      const item = hit[0], keys = item ? diff(item, w) : all;
      const action = !item ? '追加' : keys.length ? '更新' : '変更なし';
      const detail = keys.map(k => item ? `${LABEL[k]}: ${label(item, k)} → ${label(w.data, k)}` : `${LABEL[k]}: ${label(w.data, k)}`).join(' | ');
      console.log(w.id, item ? `あり(ID ${item.Id})` : 'なし', action, detail || `${w.data.Title} | 期限: ${label(item, 'DueDate')}`);
      return { w, item, keys, action };
    });
    if (twice.length) throw new Error(`作業内容が重なっています: ${twice.join('、')}。何も変えていません`);
    const todo = plan.filter(p => p.action !== '変更なし');
    if (!todo.length) { console.log('6件とも設計書のとおりです。何も変えていません'); return; }
    if (!apply) { console.log('確認だけです。何も変えていません'); return; }

    const dir = path.join(os.homedir(), '.playwright-auth', 'gittest', 'list-backup');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${LIST_ID}-testdata-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ items: before }, null, 1));
    console.log('BACKUP', file, before.length);

    const ctx = await c.post(site + '/_api/contextinfo', { maxRedirects: 0, maxRetries: 6, timeout: 15000 }); // 書き込み用の一時的な値を得るだけ
    if (!ctx.ok()) throw new Error('contextinfo ' + ctx.status());
    const digest = (await ctx.json()).FormDigestValue;
    // 通信が切れたら、少し待ってから届いたかを確かめ、届いていないときだけもう一度送る。二重に作らない
    const post = async (u, data, landed, h = {}) => {
      for (let n = 1; ; n++) {
        try {
          const r = await c.post(site + u, { maxRedirects: 0, timeout: 30000, data: JSON.stringify(data), headers: { 'X-RequestDigest': digest, 'Content-Type': 'application/json;odata=nometadata', ...h } });
          if (!r.ok()) throw Object.assign(new Error(`POST ${r.status()} ${(await r.text()).slice(0, 300)}`), { fatal: true });
          return;
        } catch (e) {
          if (e.fatal) throw e;
          await new Promise(ok => setTimeout(ok, 5000));
          if (await landed()) return;
          if (n >= 4) throw e;
        }
      }
    };
    for (const { w, item, keys, action } of todo) {
      current = w.id;
      if (item) { // etagを付け、読んだ後にほかの人が変えたタスクは上書きしない
        await post(`${L}/items(${item.Id})`, Object.fromEntries(keys.map(k => [k, w.data[k]])),
          async () => !diff(await get(`${L}/items(${item.Id})`), w).length, { 'X-HTTP-Method': 'MERGE', 'IF-MATCH': item['odata.etag'] });
      } else {
        await post(L + '/items', w.data, async () => find(await load(), w).length > 0);
      }
      done.push(w.id);
      current = null;
      console.log('DONE', w.id, action);
    }

    // 読み直して、6件の全項目と、ほかのタスクが変わっていないことを確かめる
    const after = await load(), errors = [];
    for (const w of want) {
      const hit = find(after, w), bad = hit.length === 1 ? diff(hit[0], w) : [];
      const ok = hit.length === 1 && !bad.length;
      console.log('AFTER', w.id, hit.length === 1 ? `ID ${hit[0].Id} 期限: ${label(hit[0], 'DueDate')} メール: ${label(hit[0], 'AssigneeEmail')}` : `${hit.length} 件`, ok ? '一致' : '不一致 ' + bad.map(k => LABEL[k]).join('、'));
      if (!ok) errors.push(w.id);
    }
    const others = a => a.filter(i => !TITLES.includes(i.Title)).map(i => `${i.Id} ${i.Modified}`).sort();
    const b = others(before), a = others(after), same = JSON.stringify(a) === JSON.stringify(b);
    console.log('ほかのタスク:', JSON.stringify({ before: b.length, after: a.length, unchanged: same }));
    if (!same) errors.push('ほかのタスク');
    if (errors.length) throw new Error('確かめた結果が違います: ' + errors.join('、'));
    console.log('完了');
  } finally { await c.dispose(); }
})().catch(e => {
  console.error('ERR', mask(e.message.split('\n')[0]));
  if (done.length || current) {
    console.error('済んだタスク:', done.join('、') || 'なし');
    if (current) console.error(`途中で止まったタスク: ${current}(届いている場合があります。--apply なしで今の状態を見てください)`);
  }
  process.exitCode = 1;
});
