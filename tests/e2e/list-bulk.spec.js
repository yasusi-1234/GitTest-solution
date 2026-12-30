// 大量データ(設計書8.2の2,105件)があるときだけの条件。無ければ「未実施」としてスキップする。
// データを入れた後は E2E_BULK=1 を付ける。付けると、M1が見つからないときにスキップせず、漏れとして不合格にする
const { test, expect } = require('./lib/app');
const { CONDITION_SOURCE } = require('./lib/env');

const M = {
  M1: '末尾確認 未完了', M2: '末尾確認 超過', M3: '末尾確認 取消',
  M4: '末尾確認 最古の未完了', M5: '末尾確認 最古の完了',
};
const inOrder = rows => rows.map(r => r.title);

// 作業内容「末尾確認」で絞った状態で返る
async function requireBulk(app) {
  const loaded = (await app.visibleRows()).some(r => r.title.startsWith('[大量]'));
  await app.type('txtTitleSearch1', '末尾確認');
  const rows = await app.rows();
  if (inOrder(rows).includes(M.M1)) return rows;
  // 大量データがあるのにM1が出ないのは、絞り込みの漏れ。スキップで隠さない
  if (loaded || process.env.E2E_BULK === '1') throw new Error('大量データがあるはずなのに、「末尾確認」でM1が出ない');
  test.skip(true, '未実施(大量データなし)');
}

test('AC-17 最後に登録したM1が、どの絞り込みでも出る', async ({ app }) => {
  expect(inOrder(await requireBulk(app)), '作業内容').toContain(M.M1);
  // 前の絞り込みの表示を読まないよう、1つごとに開き直す
  await app.open();
  await app.type('txtAssigneeFilter1', '検証 末');
  expect(inOrder(await app.rows()), '担当者').toContain(M.M1);
  await app.open();
  await app.select('ddMineFilter1', '自分のタスク');
  expect(inOrder(await app.rows()), '自分のタスク').toContain(M.M1);
  await app.open();
  await app.select('ddPriorityFilter1', '低');
  await app.select('ddStatusOpenFilter1', '保留');
  await app.type('txtTitleSearch1', '末尾確認');
  expect(inOrder(await app.rows()), '優先度と状態').toContain(M.M1);
});

test('AC-18 末尾確認の、期限超過はM4・M2、完了・取消はM5・M3の順', async ({ app }) => {
  await requireBulk(app);
  await app.select('ddViewFilter1', '期限超過');
  expect(inOrder(await app.rows())).toEqual([M.M4, M.M2]);
  await app.select('ddViewFilter1', '完了・取消');
  expect(inOrder(await app.rows())).toEqual([M.M5, M.M3]);
});

test('AC-19 期限のいちばん早いタスクが先頭に出る', async ({ app }) => {
  await requireBulk(app);
  await app.open();
  const first = async () => (await app.rows({ loaded: true })).find(r => r.due)?.title;
  expect(await first(), '未完了').toBe(M.M4);
  // 「未完了」でも先頭はM4なので、期限の比較が送られたことも確かめる。通信の中身は出さず、有無だけを比べる
  const reads = await app.select('ddViewFilter1', '期限超過');
  const sent = reads.flatMap(r => r.found.filter(f => f.source === CONDITION_SOURCE).map(f => /\bDueDate\s+lt\s/.test(f.params.$filter || '')));
  expect(sent.length > 0 && sent.every(Boolean), '期限の比較(DueDate lt)が送られた').toBe(true);
  expect(await first(), '期限超過').toBe(M.M4);
  await app.select('ddViewFilter1', '完了・取消');
  expect(await first(), '完了・取消').toBe(M.M5);
});

test('AC-22 未完了を末尾まで、欠けも重なりもなく読める', async ({ app }) => {
  test.setTimeout(30 * 60 * 1000);
  await requireBulk(app);
  const from = app.traffic.reads.length;
  await app.open();
  const start = Date.now();
  const rows = await app.rowsToEnd();
  const reads = app.traffic.reads.slice(from);
  const counts = await Promise.all(reads.map(async r => (await r.result)?.count ?? '不明'));
  console.log(`記録 AC-22 ${rows.length}行を${Math.round((Date.now() - start) / 1000)}秒で収集。Listを読む通信 ${reads.length}回(続き ${reads.filter(r => r.next).length}回)、取得した件数 ${counts.join(',')}`);

  // 状態は (n − 1) ÷ 6 の余りが 0〜3 なら未完了
  const want = [];
  for (let n = 1; n <= 2100; n++) if ((n - 1) % 6 <= 3) want.push(`[大量] ${String(n).padStart(4, '0')}`);
  expect(want.length).toBe(1400);
  const bulk = inOrder(rows).filter(t => t.startsWith('[大量]')), got = new Set(bulk);
  const diff = {
    件数: bulk.length, 重複: bulk.length - got.size,
    欠け: want.filter(t => !got.has(t)).length, 余分: [...got].filter(t => !want.includes(t)).length,
  };
  console.log('記録 AC-22 欠けの例:', want.filter(t => !got.has(t)).slice(0, 5).join(' / ') || 'なし');
  expect(diff).toEqual({ 件数: 1400, 重複: 0, 欠け: 0, 余分: 0 });

  const dated = rows.filter(r => r.due);
  const back = dated.filter((r, i) => i && r.due < dated[i - 1].due).map(r => `${r.title} ${r.due}`);
  expect(back.slice(0, 5), '前の行より期限が早い行').toEqual([]);
  expect(dated.at(-1).title, '最後の行').toBe(M.M1);
});
