// 日付に依存しない条件
const { test, expect, OPEN, CLOSED, T, WHITE, titles, find, color } = require('./lib/app');
const names = (...keys) => keys.map(k => T[k]).sort();
const statuses = rows => [...new Set(rows.map(r => r.status))].sort();

test('AC-1 初期値と、開き直したときの戻り', async ({ app }) => {
  const initial = { ddViewFilter1: '未完了', ddStatusOpenFilter1: 'すべて', ddMineFilter1: 'すべて', ddPriorityFilter1: 'すべて', txtAssigneeFilter1: '', txtTitleSearch1: '' };
  const read = async () => {
    const o = {};
    for (const n of Object.keys(initial)) o[n] = await app.value(n);
    return o;
  };
  expect(await read()).toEqual(initial);
  await app.select('ddStatusOpenFilter1', '未着手');
  await app.select('ddPriorityFilter1', '高');
  await app.select('ddMineFilter1', '自分のタスク');
  await app.type('txtAssigneeFilter1', '検証');
  await app.type('txtTitleSearch1', '[一覧]');
  await app.select('ddViewFilter1', '期限超過');
  const changed = await read();
  for (const n of Object.keys(initial)) expect(changed[n], n).not.toBe(initial[n]);
  await app.open();
  expect(await read()).toEqual(initial);
});

test('AC-2 未完了には、4つの状態だけが、4つとも出る', async ({ app }) => {
  expect(statuses(await app.rows({ loaded: true }))).toEqual([...OPEN].sort());
});

test('AC-3 完了・取消には、2つの状態だけが、2つとも出る', async ({ app }) => {
  await app.select('ddViewFilter1', '完了・取消');
  expect(statuses(await app.rows({ loaded: true }))).toEqual([...CLOSED].sort());
  await expect(app.c('ddStatusClosedFilter1')).toBeVisible();
  await expect(app.c('ddStatusOpenFilter1')).toBeHidden();
});

test('AC-4 状態を1つ選ぶと、その状態だけになる', async ({ app }) => {
  for (const s of OPEN) {
    await app.select('ddStatusOpenFilter1', s);
    expect(statuses(await app.rows({ loaded: true })), s).toEqual([s]);
  }
  await app.select('ddViewFilter1', '完了・取消');
  for (const s of CLOSED) {
    await app.select('ddStatusClosedFilter1', s);
    expect(statuses(await app.rows({ loaded: true })), s).toEqual([s]);
  }
});

test('AC-5 期限の早い順に並ぶ', async ({ app }) => {
  const check = async view => {
    const all = (await app.rows({ loaded: true })).map(r => r.due), due = all.filter(Boolean);
    expect(due.length, view).toBeGreaterThan(1);
    expect(due, view).toEqual([...due].sort());
    const blanks = all.flatMap((d, i) => (d ? [] : [i + 1]));
    console.log(`記録 AC-5 ${view}: 読み込まれた${all.length}件、期限が空欄の行は上から ${blanks.join(',') || 'なし'} 番目`);
  };
  await check('未完了');
  await app.select('ddViewFilter1', '完了・取消');
  await check('完了・取消');
});

test('AC-9 自分のタスク', async ({ app }) => {
  await app.type('txtTitleSearch1', '[一覧]');
  await app.select('ddMineFilter1', '自分のタスク');
  expect(titles(await app.rows())).toEqual(names('T1'));
  await app.select('ddViewFilter1', '完了・取消');
  const closed = titles(await app.rows());
  expect(closed).not.toContain(T.T5);
  console.log(`記録 AC-9 大文字まじりのT6: ${closed.includes(T.T6) ? '出た' : '出ない'}(合否に含めない)`);
});

test('AC-10 担当者の前方一致', async ({ app }) => {
  await app.type('txtTitleSearch1', '[一覧]');
  await app.type('txtAssigneeFilter1', '検証 太');
  expect(titles(await app.rows())).toEqual(names('T1', 'T3'));
  await app.type('txtAssigneeFilter1', '検証');
  expect(titles(await app.rows())).toEqual(names('T1', 'T2', 'T3', 'T4'));
  await app.type('txtAssigneeFilter1', '太郎');
  expect(titles(await app.rows())).toEqual([]);
});

test('AC-11 作業内容の前方一致', async ({ app }) => {
  const inBoth = async () => {
    const open = titles(await app.rows());
    await app.select('ddViewFilter1', '完了・取消');
    const closed = titles(await app.rows());
    return { open, closed };
  };
  await app.type('txtTitleSearch1', '[一覧]');
  const hit = await inBoth();
  for (const [view, list] of Object.entries(hit)) {
    expect(list.length, view).toBeGreaterThan(0);
    expect(list.filter(t => !t.startsWith('[一覧]')), view).toEqual([]);
  }
  await app.type('txtTitleSearch1', '境界');
  const all = titles(await app.rows());
  await app.select('ddViewFilter1', '未完了');
  all.push(...titles(await app.rows()));
  expect(all.filter(t => Object.values(T).includes(t))).toEqual([]);
});

test('AC-12 記号を含む検索でT6が出る', async ({ app }) => {
  await app.select('ddViewFilter1', '完了・取消');
  await app.type('txtTitleSearch1', T.T6);
  expect(titles(await app.rows())).toContain(T.T6);
});

test('AC-13 絞り込みを重ねるとT1だけになる', async ({ app }) => {
  await app.select('ddPriorityFilter1', '高');
  await app.select('ddMineFilter1', '自分のタスク');
  await app.type('txtTitleSearch1', '[一覧]');
  expect(titles(await app.rows())).toEqual(names('T1'));
});

test('AC-14 期限が空欄のT4が出て、色は付かない', async ({ app }) => {
  await app.type('txtTitleSearch1', '[一覧]');
  const t4 = find(await app.rows(), 'T4');
  expect(t4.due).toBe('');
  expect(color(t4)).toBe(WHITE);
});

test('AC-20 列の位置と、フッターのボタン', async ({ app }) => {
  const cols = ['Title', 'Status', 'Priority', 'Assignee', 'DueDate', 'Index'];
  const box = async n => { const b = await app.c(n).first().boundingBox(); if (!b) throw new Error(`${n} の位置を読めない`); return b; };
  const head = [], row = [];
  for (const c of cols) { head.push(await box(`lblHeader${c}1`)); row.push(await box(`lblTask${c}1`)); }
  const diff = cols.map((c, i) => [c, Math.round(row[i].x - head[i].x)]);
  console.log(`記録 AC-20 行と見出しの左端の差(px): ${diff.map(d => d.join(' ')).join(', ')}`);
  // ギャラリーの行は、枠の内側に5pxの余白を持つ(TemplatePadding の既定値)。その分までを「そろう」とみなす
  expect(diff.filter(([, d]) => Math.abs(d) > 5)).toEqual([]);
  for (const list of [head, row]) {
    const xs = list.map(b => b.x);
    expect(xs, '左からの順').toEqual([...xs].sort((a, b) => a - b));
  }
  await expect(app.c('Label1')).not.toContainText('テスト受信:');
  await app.c('Button1').getByRole('button').click();
  await expect(app.c('Label1')).toContainText('テスト受信:', { timeout: 90 * 1000 });
});
