// 日付に依存する条件。T1〜T3の期限が今日を基準にしていないと、「データの入れ直しが必要」で止まる
const { test, expect, OPEN, T, PINK, WHITE, titles, find, color, requireBaseDate, requireSameDay } = require('./lib/app');

test('AC-6 期限超過は、期限が今日より前の未完了だけ', async ({ app }) => {
  const day = await requireBaseDate(app);
  await app.type('txtTitleSearch1', '', { cached: true });
  // 検索を消したことが一覧に反映されたか。残っていると、[一覧] の行だけを見て合格になる
  await expect.poll(async () => (await app.visibleRows()).some(r => r.title && !r.title.startsWith('[一覧]')),
    { message: '検索を消した後、[一覧] 以外の行が出る' }).toBe(true);
  await app.select('ddViewFilter1', '期限超過');
  const rows = await app.rows({ loaded: true });
  requireSameDay(day);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.filter(r => !(r.due && r.due < day)).map(r => [r.id, r.due])).toEqual([]);
  expect(rows.filter(r => !OPEN.includes(r.status)).map(r => [r.id, r.status])).toEqual([]);
});

test('AC-7 期限超過に、昨日は出て、当日・翌日・空欄・完了は出ない', async ({ app }) => {
  const day = await requireBaseDate(app);
  await app.select('ddViewFilter1', '期限超過');
  const got = titles(await app.rows());
  requireSameDay(day);
  expect(got).toContain(T.T1);
  for (const k of ['T2', 'T3', 'T4', 'T5']) expect(got, k).not.toContain(T[k]);
});

test('AC-8 薄い赤はT1だけで、T2〜T5は白', async ({ app }) => {
  const day = await requireBaseDate(app);
  const open = await app.rows();
  await app.select('ddViewFilter1', '完了・取消');
  const closed = await app.rows();
  requireSameDay(day);
  const got = Object.fromEntries(['T1', 'T2', 'T3', 'T4'].map(k => [k, color(find(open, k))]));
  got.T5 = color(find(closed, 'T5'));
  expect(got).toEqual({ T1: PINK, T2: WHITE, T3: WHITE, T4: WHITE, T5: WHITE });
});
