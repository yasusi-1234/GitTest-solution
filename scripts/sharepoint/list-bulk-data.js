// 検証役の「タスク一覧」Listに、2000件を超えたときの動きを確かめる大量データ2,105件を入れる・戻す。内容は docs/design-list.md 8.2 による。
// 使い方: node list-bulk-data.js --self-test --date=YYYY-MM-DD              通信せずに、作るデータの中身だけを確かめる
//         node list-bulk-data.js <サイトのURL> --date=YYYY-MM-DD            確認だけ(GETのみ。何も変えない)
//         node list-bulk-data.js <サイトのURL> --date=YYYY-MM-DD --apply    追加する
//         node list-bulk-data.js <サイトのURL> --remove                     戻す対象を見るだけ(GETのみ。何も変えない)
//         node list-bulk-data.js <サイトのURL> --remove --apply --count=<件数>  ごみ箱へ移す(完全には消さない)
// --date は登録日(日本の日付)。追加が途中で止まったら、同じ日付でもう一度動かすと、続きから入る。
// --count は、--remove だけで動かしたときに表示される対象の件数。実際の件数と違えば、何も変えずに止まる。
// 戻すのが途中で止まったら、もう一度 --remove だけで残りの件数を見てから、その件数を付けて動かす。
// 検証役のサイト専用。追加するのも戻すのも、作業内容が全体一致する2,105件だけ。戻すのは、自分が作ったものだけ。
// 「自分」のサインイン名は実行時に読み取り、画面には出さない。変更前のタスクは、リポジトリの外に書き出す。
// サインインは tests/e2e の `npm run login` で保存した状態を使う。
require('./ipv4-only');
const { request } = require('../../tests/e2e/node_modules/@playwright/test');
const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const TEST = 'https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou', LIST_ID = '4aa02815-5546-44bf-80dc-b8b39680c3e1';
const args = process.argv.slice(2), urls = args.filter(o => !o.startsWith('--')), opt = args.filter(o => o.startsWith('--'));
const apply = opt.includes('--apply'), remove = opt.includes('--remove'), selfTest = opt.includes('--self-test'), dates = opt.filter(o => o.startsWith('--date=')), counts = opt.filter(o => o.startsWith('--count='));
const stop = m => { console.error('止めました: ' + m); process.exit(2); };
if (urls.length > 1 || (urls.length ? urls[0] !== TEST : !selfTest)) stop('検証役のサイト以外のURLです');
if (opt.some(o => !['--apply', '--remove', '--self-test'].includes(o) && !o.startsWith('--date=') && !o.startsWith('--count='))) stop('不明な指定です');
if (counts.length && !(remove && apply)) stop('--count は、--remove --apply のときだけ使えます');
if (remove && apply && (counts.length !== 1 || !/^--count=[1-9]\d{0,5}$/.test(counts[0]))) stop('--remove --apply には、対象の件数を --count=<正の整数> で1つ指定してください。件数は --remove だけで動かすと分かります');
const expected = counts.length ? Number(counts[0].slice(8)) : null;
if (selfTest && (apply || remove)) stop('--self-test は、--apply や --remove と一緒に使えません');
if (remove ? dates.length : dates.length !== 1) stop(remove ? '--remove に --date は使えません' : '登録日を --date=YYYY-MM-DD で1つ指定してください');
const site = TEST, base = remove ? '2000-01-01' : dates[0].slice(7), baseUtc = new Date(base + 'T00:00:00Z'); // 戻すときは作業内容だけを使い、日付は使わない
if (!/^\d{4}-\d{2}-\d{2}$/.test(base) || isNaN(baseUtc) || baseUtc.toISOString().slice(0, 10) !== base) stop('登録日が実在する日付ではありません');

const day = n => new Date(baseUtc.getTime() + n * 86400000).toISOString().slice(0, 10); // 世界時だけで計算し、PCの時間帯に左右されない
const BIAS = 480, OLDEST = '2000-01-01', LATEST = day(400), LIMIT = 5000, SIZE = 100;
const SELF = '自分', EMPTY = '空欄';
const STATUS = ['未着手', '作業中', '保留', 'レビュー', '完了', '取消'], PRIORITY = ['高', '中', '低'], OPEN = STATUS.slice(0, 4);
const row = (Title, Status, Priority, Assignee, mail, due) => ({ Title, Status, Priority, Assignee, mail, due });
const BULK = Array.from({ length: 2100 }, (_, i) => {
  const n = i + 1, q = Math.floor(i / 6);
  return row(`[大量] ${String(n).padStart(4, '0')}`, STATUS[i % 6], PRIORITY[n % 3], q % 2 ? '検証 花子' : '検証 太郎', EMPTY, q % 2 ? day(350 - q) : day(-(q + 1)));
});
const LAST = [
  row('末尾確認 未完了', '保留', '低', '検証 末尾', SELF, LATEST),
  row('末尾確認 超過', '作業中', '低', '検証 末尾', EMPTY, day(-1)),
  row('末尾確認 取消', '取消', '低', '検証 末尾', EMPTY, LATEST),
  row('末尾確認 最古の未完了', '未着手', '低', '検証 末尾', EMPTY, OLDEST),
  row('末尾確認 最古の完了', '完了', '低', '検証 末尾', EMPTY, OLDEST),
];
const ALL = [...BULK, ...LAST], TITLES = new Set(ALL.map(r => r.Title)), LAST_TITLES = new Set(LAST.map(r => r.Title));
const BORDER = ['[一覧] 境界 昨日', '[一覧] 境界 当日', '[一覧] 境界 翌日', '[一覧] 境界 空欄', '[一覧] 境界 完了', "[一覧] A'B&C"]; // T1〜T6
const LABEL = { Title: '作業内容', Status: '状態', Priority: '優先度', Assignee: '担当者', AssigneeEmail: 'メール', DueDate: '期限' };
const L = `/_api/web/lists(guid'${LIST_ID}')`;
const mask = s => s.replace(/[^\s"'<>]+@[^\s"'<>]+/g, '(メール)');
const sleep = s => new Promise(ok => setTimeout(ok, s * 1000));
const pacific = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
const siteDay = iso => { // サイトの時間帯(太平洋時間、夏時間を含む)で見た日付
  if (!iso) return null;
  const p = Object.fromEntries(pacific.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
// 期限は create-task-list.js と同じく、日付の0時にサイトの標準時の差を足した時刻で書く。夏時間の間は1時になるが、日付は変わらない
const toUtc = d => new Date(Date.parse(d + 'T00:00:00Z') + BIAS * 60000).toISOString();
const tally = (a, f) => a.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] || 0) + 1 }), {});
const drift = (before, after) => { // 変わった・消えた・増えたタスクのID
  const b = new Map(before.map(i => [i.Id, i.Modified])), a = new Map(after.map(i => [i.Id, i.Modified]));
  return { 変わった: [...b.keys()].filter(id => a.has(id) && a.get(id) !== b.get(id)), 消えた: [...b.keys()].filter(id => !a.has(id)), 増えた: [...a.keys()].filter(id => !b.has(id)) };
};

// 複数の書き込みを1回で送る形($batch)。日本語は \uXXXX にして、文字コードの違いを避ける
const ascii = s => s.replace(/[^\x00-\x7f]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
const batchBody = (id, ops) => ops.map(({ url, data }, i) => [
  `--batch_${id}`, `Content-Type: multipart/mixed; boundary=changeset_${id}_${i}`, '',
  `--changeset_${id}_${i}`, 'Content-Type: application/http', 'Content-Transfer-Encoding: binary', '',
  `POST ${url} HTTP/1.1`, 'Accept: application/json;odata=nometadata', ...(data ? ['Content-Type: application/json;odata=nometadata'] : []), '',
  data ? ascii(JSON.stringify(data)) : '', '', `--changeset_${id}_${i}--`, '',
].join('\r\n')).join('\r\n') + `\r\n--batch_${id}--\r\n`;
const batchParts = text => text.split(/^HTTP\/1\.[01] (?=\d{3})/m).slice(1).map(t => ({ status: Number(t.slice(0, 3)), wait: Number(/^Retry-After:\s*(\d+)/mi.exec(t)?.[1]) || 0, text: t }));

function checkData() {
  const errors = [], must = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log(ok ? 'OK' : 'NG', name, JSON.stringify(got), ok ? '' : '期待: ' + JSON.stringify(want)); if (!ok) errors.push(name); };
  const open = BULK.filter(r => OPEN.includes(r.Status)), dues = BULK.map(r => r.due).sort();
  must('全部の件数', ALL.length, 2105);
  must('作業内容の種類', TITLES.size, 2105);
  must('作業内容の最初と最後', [BULK[0].Title, BULK[2099].Title], ['[大量] 0001', '[大量] 2100']);
  must('状態ごと([大量])', tally(BULK, r => r.Status), Object.fromEntries(STATUS.map(s => [s, 350])));
  must('優先度ごと([大量])', PRIORITY.map(p => tally(BULK, r => r.Priority)[p]), [700, 700, 700]);
  must('担当者ごと([大量])', tally(BULK, r => r.Assignee), { '検証 太郎': 1050, '検証 花子': 1050 });
  must('期限の最小と最大([大量])', [dues[0], dues[2099]], [day(-349), day(349)]);
  must('未完了([大量])', open.length, 1400);
  must('完了・取消([大量])', BULK.length - open.length, 700);
  must('登録日時点の未完了の超過([大量])', open.filter(r => r.due < base).length, 700);
  must('サイトの時間帯で日付が変わる期限', ALL.filter(r => siteDay(toUtc(r.due)) !== r.due).length, 0);
  const ops = ALL.slice(0, 3).map(r => ({ url: 'https://example.invalid/items', data: { Title: r.Title } }));
  const sent = batchBody('x', ops), bodies = [...sent.matchAll(/^\{.*\}$/gm)].map(m => JSON.parse(m[0]).Title);
  must('まとめて送る形から読み戻した作業内容', bodies, ops.map(o => o.data.Title));
  const reply = ['--b', 'Content-Type: application/http', '', 'HTTP/1.1 201 Created', 'CONTENT-TYPE: application/json', '', '{"Id":1}', '--b', 'Content-Type: application/http', '', 'HTTP/1.1 429 Too Many Requests', 'Retry-After: 45', '', '{}', '--b--'].join('\r\n');
  must('まとめた応答の読み取り', batchParts(reply).map(p => [p.status, p.wait]), [[201, 0], [429, 45]]);
  const old = [1, 2, 3].map(Id => ({ Id, Modified: 'a' }));
  must('ほかのタスクの変化の見つけ方', [drift(old, old), drift(old, [{ Id: 1, Modified: 'a' }, { Id: 2, Modified: 'b' }, { Id: 4, Modified: 'a' }])], [{ 変わった: [], 消えた: [], 増えた: [] }, { 変わった: [2], 消えた: [3], 増えた: [4] }]);
  for (const r of LAST) console.log('  ', Object.values(r).join(' | '));
  return errors;
}
if (selfTest) {
  console.log('通信しない確認。登録日:', base);
  const errors = checkData();
  console.log(errors.length ? 'NG: ' + errors.join('、') : '完了: すべてOK');
  process.exit(errors.length ? 1 : 0);
}

const RETRY = [408, 429, 500, 502, 503, 504];
let writing = false;

(async () => {
  const c = await request.newContext({ storageState: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'), extraHTTPHeaders: { Accept: 'application/json;odata=nometadata' } });
  const retryAfter = r => Number(r.headers()['retry-after']) || 0;
  const pause = async (s, why) => { console.log(`${why}。${s} 秒待ちます`); await sleep(s); };
  // 要求が多すぎると言われたら、指示された時間だけ待つ
  const call = async (what, f) => {
    for (let n = 1; ; n++) {
      const r = await f();
      if (r.ok()) return r;
      if (![429, 503].includes(r.status()) || n >= 6) throw Object.assign(new Error(`${what} ${r.status()}`), { status: r.status() });
      await pause(Math.max(retryAfter(r), 10), `${r.status()} が返りました`);
    }
  };
  const get = async u => (await call('GET ' + u.split('?')[0], () => c.get(site + u, { maxRedirects: 0, maxRetries: 6, timeout: 60000 }))).json();
  const pages = async u => { const a = []; while (u) { const r = await get(u); a.push(...r.value); u = r['odata.nextLink']?.replace(site, ''); } return a; };
  const load = () => pages(L + '/items?$top=1000');

  let digest = null, digestUntil = 0;
  const getDigest = async () => { // 書き込み用の一時的な値。期限の半分を過ぎたら取り直す
    if (!digest || Date.now() > digestUntil) {
      const j = await (await call('contextinfo', () => c.post(site + '/_api/contextinfo', { maxRedirects: 0, maxRetries: 6, timeout: 30000 }))).json();
      digest = j.FormDigestValue;
      digestUntil = Date.now() + (j.FormDigestTimeoutSeconds || 1800) * 500;
    }
    return digest;
  };
  const batch = async ops => {
    const id = crypto.randomUUID(), key = await getDigest();
    let r, text;
    try {
      r = await c.post(site + '/_api/$batch', { maxRedirects: 0, timeout: 180000, data: Buffer.from(batchBody(id, ops)), headers: { 'X-RequestDigest': key, 'Content-Type': `multipart/mixed; boundary=batch_${id}` } });
      text = await r.text();
    } catch { return { why: '通信が切れました' }; }
    if (r.status() === 403) return { why: '403 が返りました', denied: true };
    if (!r.ok()) return { why: `${r.status()} が返りました`, wait: retryAfter(r), fatal: !RETRY.includes(r.status()) && (text || '応答の本文なし') };
    const parts = batchParts(text), bad = parts.filter(p => p.status < 200 || p.status > 299); // 全体が200でも、中の1件ごとの成否を見る
    if (parts.length === ops.length && !bad.length) return { ok: true };
    if (!bad.length) return { why: `応答が ${ops.length} 件のはずが ${parts.length} 件でした` };
    const worst = bad.find(p => !RETRY.includes(p.status) && p.status !== 403 && !(remove && p.status === 404));
    return { why: `${bad.length} 件が失敗しました(${[...new Set(bad.map(p => p.status))].join('、')})`, wait: Math.max(...bad.map(p => p.wait)), denied: bad.some(p => p.status === 403), fatal: worst && worst.text };
  };
  // 失敗したら、遅れて届く分が無くなるまで待って読み直し、残っている分だけを送り直す。二重に作らない
  const settle = async () => {
    let old = (await load()).length;
    for (let n = 1; n <= 20; n++) { await sleep(10); const now = await load(); if (now.length === old) return now; old = now.length; }
    throw new Error('Listの件数が落ち着きません');
  };
  const run = async (left, toOp, stillLeft, name) => {
    const total = left.length;
    for (let stuck = 0, denied = 0; left.length;) {
      const r = await batch(left.slice(0, SIZE).map(toOp));
      if (r.ok) { left = left.slice(SIZE); stuck = denied = 0; }
      else {
        if (r.fatal) throw new Error(`${r.why} ${r.fatal.replace(/\s+/g, ' ').slice(0, 300)}`);
        if (r.denied) { digest = null; if (++denied > 1) throw new Error('書き込みを断られました(403)'); }
        if (++stuck > 6) throw new Error(`続けて失敗しました: ${r.why}`);
        await pause(Math.max(r.wait || 0, 10), r.why);
        const next = stillLeft(left, await settle());
        if (next.length < left.length) stuck = 0;
        left = next;
      }
      console.log(`${name} ${total - left.length} / ${total}`);
    }
  };
  const backup = items => {
    const dir = path.join(os.homedir(), '.playwright-auth', 'gittest', 'list-backup');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${LIST_ID}-bulk-${remove ? 'remove' : 'add'}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ items }, null, 1));
    console.log('BACKUP', file, items.length);
  };
  const checkOthers = (before, after) => { // 対象以外のタスクの件数と更新日時。変わっていれば、その場でIDを示す
    const d = drift(before, after), same = !Object.values(d).some(x => x.length);
    console.log('ほかのタスク:', JSON.stringify({ before: before.length, after: after.length, unchanged: same }));
    if (!same) {
      for (const [name, x] of Object.entries(d)) if (x.length) console.error(`ほかのタスクで${name}もの: ${x.length} 件(ID ${x.slice(0, 10).join(', ')}${x.length > 10 ? ' ほか' : ''})`);
      console.error('この異常は、もう一度動かしても表示されません。上のIDを控え、BACKUP のファイルと見比べてください。実行中にほかの人が変えた場合も、ここに出ます');
    }
    return same;
  };
  const othersChanged = what => Object.assign(new Error(`${what}は終わりましたが、ほかのタスクが変わっています`), { finished: true });

  try {
    if ((await get('/_api/web?$select=Url')).Url !== TEST) throw new Error('接続先が検証役ではありません');
    const list = await get(L + '?$select=Title,RootFolder/ServerRelativeUrl&$expand=RootFolder');
    if (list.Title !== 'タスク一覧') throw new Error('Listの名前が違います');
    const user = await get('/_api/web/currentuser?$select=Id,UserPrincipalName'), me = user.UserPrincipalName?.trim().toLowerCase();
    if (!me || !me.includes('@') || !Number.isInteger(user.Id)) throw new Error('自分のサインイン名を取れません。何も変えていません');
    const before = await load(), mine = i => i.AuthorId === user.Id;
    const matched = before.filter(i => TITLES.has(i.Title));
    console.log(JSON.stringify({ role: '検証役', mode: (remove ? 'remove-' : '') + (apply ? 'apply' : 'check'), items: before.length, ...(remove ? {} : { date: base }) }));

    if (remove) {
      const targets = matched.filter(mine).sort((a, b) => a.Id - b.Id), ids = new Set(targets.map(i => i.Id));
      const count = a => ({ 大量: a.filter(i => !LAST_TITLES.has(i.Title)).length, 末尾確認: a.filter(i => LAST_TITLES.has(i.Title)).length });
      console.log('ごみ箱へ移す対象:', targets.length, JSON.stringify(count(targets)));
      const shown = targets.length > 10 ? [...targets.slice(0, 5), null, ...targets.slice(-5)] : targets;
      for (const i of shown) console.log(i ? `  ID ${i.Id} ${i.Title}` : '  …');
      if (matched.length > targets.length) console.log(`作業内容は同じでも、作成者が自分ではないため残すタスク: ${matched.length - targets.length} 件`);
      console.log('移さないタスク:', before.length - targets.length);
      if (apply && targets.length !== expected) throw new Error(`対象は ${targets.length} 件で、--count の ${expected} 件と違います。何も変えていません`);
      if (!targets.length) { console.log('対象がありません。何も変えていません'); return; }
      if (!apply) { console.log(`確認だけです。何も変えていません。ごみ箱へ移すときに付ける指定: --remove --apply --count=${targets.length}`); return; }
      backup(before);
      writing = true;
      // 後ろから移す。途中で止まっても M1〜M5 だけが残らず、追加をやり直せる
      await run([...targets].reverse(), i => ({ url: `${site}${L}/items(${i.Id})/recycle()` }), (left, all) => { const now = new Set(all.map(i => i.Id)); return left.filter(i => now.has(i.Id)); }, 'ごみ箱へ');
      const after = await load(), rest = after.filter(i => TITLES.has(i.Title) && mine(i));
      console.log('残り:', rest.length);
      const same = checkOthers(before.filter(i => !ids.has(i.Id)), after.filter(i => !ids.has(i.Id)));
      if (rest.length) throw new Error(`対象が ${rest.length} 件残っています`);
      if (!same) throw othersChanged('ごみ箱への移動');
      console.log('完了');
      return;
    }

    const tz = (await get('/_api/web/regionalsettings/timezone')).Information;
    if (tz?.Bias !== BIAS || tz?.DaylightBias !== -60) throw new Error('サイトの時間帯が太平洋時間ではありません。何も変えていません');
    if (ALL.some(r => siteDay(toUtc(r.due)) !== r.due)) throw new Error('期限を正しく計算できません。何も変えていません');
    const fields = (await get(L + '/fields')).value, field = n => fields.find(f => f.InternalName === n);
    const missing = Object.keys(LABEL).filter(n => !field(n));
    if (missing.length) throw new Error(`列がありません: ${missing.join('、')}。何も変えていません`);
    for (const [name, values] of [['Status', STATUS], ['Priority', PRIORITY]]) {
      const lack = values.filter(v => !field(name).Choices?.includes(v));
      if (lack.length) throw new Error(`${LABEL[name]}の選択肢に ${lack.join('、')} がありません。何も変えていません`);
    }

    // ごみ箱。サイト コレクション全体(2段階目を含む)を読めなければ、このサイトの分だけを数える
    const bin = async () => {
      const q = '/recyclebin?$select=Id,DirName,ItemType&$top=5000';
      let all, scope = 'サイト コレクション全体';
      try { all = await pages('/_api/site' + q); }
      catch (e) { if (![401, 403].includes(e.status)) throw e; all = await pages('/_api/web' + q); scope = 'このサイトの、自分に見える分だけ(少なく数えている場合があります)'; }
      const dir = list.RootFolder.ServerRelativeUrl.replace(/^\/|\/$/g, '').toLowerCase();
      const here = all.filter(i => { const d = String(i.DirName ?? '').replace(/^\/|\/$/g, '').toLowerCase(); return d === dir || d.startsWith(dir + '/'); });
      return { count: here.length, all: all.length, scope };
    };
    const trash = await bin();

    const want = ALL.map(r => ({ Title: r.Title, Status: r.Status, Priority: r.Priority, Assignee: r.Assignee, AssigneeEmail: r.mail === SELF ? me : null, DueDate: toUtc(r.due) }));
    const wantBulk = want.slice(0, BULK.length), wantLast = want.slice(BULK.length);
    const value = (o, k) => k === 'DueDate' ? siteDay(o[k]) : (o[k] || null);
    const group = all => { const m = new Map(); for (const i of all) if (TITLES.has(i.Title)) m.set(i.Title, [...(m.get(i.Title) || []), i]); return m; };
    const lacking = (wants, all) => { const m = group(all); return wants.filter(w => !m.has(w.Title)); };
    const verify = (wants, all) => { // 無い、重なっている、項目が違うものを数える
      const m = group(all), r = { ok: 0, none: 0, twice: 0, differ: 0 }, columns = new Set();
      for (const w of wants) {
        const hit = m.get(w.Title) || [];
        if (!hit.length) r.none++; else if (hit.length > 1) r.twice++;
        else { const bad = Object.keys(LABEL).filter(k => value(hit[0], k) !== value(w, k)); if (bad.length) { r.differ++; bad.forEach(k => columns.add(LABEL[k])); } else r.ok++; }
      }
      return { ...r, columns: [...columns].join('、') };
    };

    const others = before.filter(i => !TITLES.has(i.Title)), needBulk = lacking(wantBulk, before), needLast = lacking(wantLast, before);
    const add = needBulk.length + needLast.length, state = verify(want, before), total = before.length + trash.count + add;
    const border = BORDER.map((t, i) => `T${i + 1}:${before.filter(x => x.Title === t).length ? 'あり' : 'なし'}`).join(' ');
    console.log('既にある大量データ:', JSON.stringify({ 大量: matched.filter(i => !LAST_TITLES.has(i.Title)).length, 末尾確認: matched.filter(i => LAST_TITLES.has(i.Title)).length }));
    console.log('境界値用のタスク:', border);
    console.log(`ごみ箱にあるこのListの分: ${trash.count}(ごみ箱の全体 ${trash.all}、範囲: ${trash.scope})。元の場所で見分けており、数え方は未検証です`);
    console.log(`追加する件数: ${add}。追加後の合計: List ${before.length + add} + ごみ箱 ${trash.count} = ${total}`);

    const problems = [];
    const far = others.filter(i => { const d = siteDay(i.DueDate); return d && (d <= OLDEST || d >= LATEST); });
    if (far.length) problems.push(`期限が ${OLDEST} 以前か ${LATEST} 以降のタスクがあります(ID ${far.slice(0, 10).map(i => i.Id).join(', ')})`);
    if (total > LIMIT) problems.push(`合計が ${LIMIT} 件を超えます`);
    const noIndex = ['DueDate', 'Status'].filter(n => field(n).Indexed !== true);
    if (noIndex.length) problems.push(`インデックスがありません: ${noIndex.map(n => LABEL[n]).join('、')}`);
    if (state.twice) problems.push(`作業内容が重なっている大量データが ${state.twice} 件あります`);
    if (state.differ) problems.push(`設計書の値と違う大量データが ${state.differ} 件あります(${state.columns})。前と違う登録日を指定していないか確かめてください`);
    if (matched.some(i => !mine(i))) problems.push('同じ作業内容で、自分以外が作ったタスクがあります');
    if (needBulk.length && needLast.length < LAST.length) problems.push('[大量] がそろう前に M1〜M5 が入っています。--remove で戻してからやり直してください');
    if (problems.length) { for (const p of problems) console.log('追加できない理由:', p); throw new Error('追加できません。何も変えていません'); }
    if (!add) { console.log('2,105件とも設計書のとおりに入っています。何も変えていません'); return; }
    if (!apply) { console.log('追加できます。確認だけなので、何も変えていません'); return; }

    backup(before);
    writing = true;
    const toOp = data => ({ url: `${site}${L}/items`, data });
    await run(needBulk, toOp, lacking, '[大量]');
    const middle = verify(wantBulk, await load());
    console.log('[大量] の読み直し:', JSON.stringify(middle));
    if (middle.ok !== BULK.length) throw new Error('[大量] がそろっていないため、M1〜M5は入れていません');
    await run(needLast, toOp, lacking, 'M1〜M5');

    const after = await load(), result = verify(want, after);
    console.log('全体の読み直し:', JSON.stringify(result));
    const same = checkOthers(others, after.filter(i => !TITLES.has(i.Title)));
    if (result.ok !== want.length) throw new Error('確かめた結果が違います');
    if (!same) throw othersChanged('追加');
    console.log('完了: 2,105件');
  } finally { await c.dispose(); }
})().catch(e => {
  console.error('ERR', mask(e.message.split('\n')[0]));
  if (writing && !e.finished) console.error('途中まで変わっている場合があります。' + (remove
    ? '--remove だけで残りの件数を見てから、その件数を --count= に付けて動かすと、続きから進みます'
    : '--apply なしで今の状態を見てから、同じ指定でもう一度動かすと、続きから進みます'));
  process.exitCode = 1;
});
