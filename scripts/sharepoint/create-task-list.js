// 検証役のサイトに「タスク一覧」Listを作る。内容は docs/team-workflow.md の「検証役に作るListの案」による。
// 使い方: node create-task-list.js <サイトのURL>          確認だけ(GETのみ。何も変えない)
//         node create-task-list.js <サイトのURL> --apply  実際に作る
// 検証役のサイト専用。ほかのURLなら止まる。同じ名前のListが既にあれば、何も変えずに止まる。
// サインインは tests/e2e の `npm run login` で保存した状態を使う。
require('./ipv4-only');
const { request } = require('../../tests/e2e/node_modules/@playwright/test');
const path = require('path'), os = require('os');
const TEST = 'https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou';
const [site, ...opt] = process.argv.slice(2);
const apply = opt.includes('--apply');
if (site !== TEST || opt.some(o => o !== '--apply')) { console.error('止めました: 検証役のサイト以外のURLか、不明な指定です'); process.exit(2); }

const LIST = 'タスク一覧';
const text = (n, d) => `<Field Type="Text" Name="${n}" StaticName="${n}" DisplayName="${d}" MaxLength="255" Required="FALSE"/>`;
const choice = (n, d, c) => `<Field Type="Choice" Name="${n}" StaticName="${n}" DisplayName="${d}" Format="Dropdown" FillInChoice="FALSE" Required="FALSE"><CHOICES>${c.map(x => `<CHOICE>${x}</CHOICE>`).join('')}</CHOICES></Field>`;
const FIELDS = [
  text('Detail', '詳細'),
  choice('Status', '状態', ['未着手', '対応中', '完了']),
  choice('Priority', '優先度', ['高', '中', '低']),
  text('Assignee', '担当者'),
  '<Field Type="DateTime" Name="DueDate" StaticName="DueDate" DisplayName="期限" Format="DateOnly" Required="FALSE"/>',
];
// 作業内容、詳細、状態、優先度、担当者、期限(作成日からの日数)。すべて架空
const ITEMS = [
  ['[検証] 共有プリンターの設定確認', '期限を過ぎた未着手', '未着手', '高', '検証 太郎', -3],
  ['[検証] 貸出PCの棚卸し', '期限が当日の対応中', '対応中', '高', '検証 花子', 0],
  ['[検証] アカウント一覧の見直し', '期限が翌日の未着手', '未着手', '中', '検証 太郎', 1],
  ['[検証] 手順書の更新', '期限が先の対応中', '対応中', '低', '検証 花子', 7],
  ['[検証] ソフトウェアの更新確認', '期限が先の未着手', '未着手', '低', '検証 太郎', 14],
  ['[検証] 会議室モニターの交換', '期限を過ぎた完了', '完了', '中', '検証 花子', -1],
];
const day = n => { const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

(async () => {
  const c = await request.newContext({ storageState: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'), extraHTTPHeaders: { Accept: 'application/json;odata=nometadata' } });
  const get = async u => { const r = await c.get(site + u, { maxRedirects: 0, maxRetries: 3, timeout: 15000 }); if (!r.ok()) throw new Error(`GET ${r.status()} ${u}`); return r.json(); };
  try {
    const web = await get('/_api/web?$select=Title,Url');
    if (web.Url !== TEST) throw new Error('接続先が検証役ではありません');
    const lists = (await get('/_api/web/lists?$select=Title,Id')).value;
    const perm = await get('/_api/web/effectivebasepermissions');
    const tz = (await get('/_api/web/regionalsettings/timezone'));
    const canManage = (Number(perm.Low) & 0x800) !== 0, exists = lists.some(l => l.Title === LIST);
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'check', site: web.Title, exists, canManageLists: canManage, timezone: tz.Description, bias: tz.Information }));
    for (const i of ITEMS) console.log([...i.slice(0, 5), day(i[5]).toISOString().slice(0, 10)].join(' | '));
    if (exists) throw new Error('同じ名前のListが既にあります。何も変えていません');
    if (!canManage) throw new Error('Listを作る権限がありません');
    if (!apply) { console.log('確認だけです。何も変えていません'); return; }

    const ctx = await c.post(site + '/_api/contextinfo', { timeout: 15000, maxRetries: 3 }); // 書き込み用の一時的な値を得るだけ
    if (!ctx.ok()) throw new Error('contextinfo ' + ctx.status());
    const digest = (await ctx.json()).FormDigestValue;
    // 通信が切れたら、届いていたかを landed で確かめ、届いていないときだけもう一度送る。二重に作らない
    const post = async (u, data, landed, h = {}) => {
      for (let n = 1; ; n++) {
        let r;
        try { r = await c.post(site + u, { data, timeout: 30000, headers: { 'X-RequestDigest': digest, 'Content-Type': 'application/json;odata=nometadata', ...h } }); }
        catch (e) {
          if (n >= 4) throw new Error(`通信が切れました ${u}`);
          const done = landed && await landed();
          if (done) return done;
          continue;
        }
        if (!r.ok()) throw new Error(`POST ${r.status()} ${u} ${(await r.text()).slice(0, 300)}`);
        return r.status() === 204 ? null : r.json();
      }
    };
    const list = await post('/_api/web/lists', { Title: LIST, BaseTemplate: 100, EnableAttachments: true, EnableVersioning: true },
      async () => (await get('/_api/web/lists?$select=Title,Id')).value.find(l => l.Title === LIST));
    console.log('LIST_ID', list.Id);
    const L = `/_api/web/lists(guid'${list.Id}')`, MERGE = { 'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*' };
    await post(L, { MajorVersionLimit: 50, ContentTypesEnabled: false }, null, MERGE);
    await post(L + "/fields/getbyinternalnameortitle('Title')", { Title: 'タイトル', Required: false }, null, MERGE);
    for (const x of FIELDS) await post(L + '/fields/createfieldasxml', { parameters: { SchemaXml: x, Options: 24 } },
      async () => (await get(L + '/fields?$select=InternalName')).value.find(f => x.includes(` Name="${f.InternalName}"`))); // 8=内部名を指定どおり + 16=既定のビューに追加
    for (const [Title, Detail, Status, Priority, Assignee, n] of ITEMS)
      await post(L + '/items', { Title, Detail, Status, Priority, Assignee, DueDate: new Date(day(n).getTime() + tz.Information.Bias * 60000).toISOString() },
        async () => (await get(L + '/items?$select=Title')).value.find(i => i.Title === Title));
    console.log('CREATED');
  } finally { await c.dispose(); }
})().catch(e => { console.error('ERR', e.message.split('\n')[0]); process.exitCode = 1; });
