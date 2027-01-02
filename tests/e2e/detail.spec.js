// 段階3 edit の段階A(詳細画面)。条件は docs/design-edit.md 9.1。Listは読むだけで、書き込みがあれば lib が止める。
// AC-7 は既存のテストをすべて動かすこと、AC-8 と AC-9 は手動(docs/manual-test-edit.md)
const { test, expect, T, titles } = require('./lib/app');
const { CONDITION_SOURCE } = require('./lib/env');
const { maskValues, idOf } = require('./lib/traffic');

const PRINTER = '[検証] 共有プリンターの設定確認';
const PRINTER_TEXT = '期限を過ぎた未着手'; // scripts/sharepoint/create-task-list.js の「詳細」
const CAPS = { title: '作業内容', status: '状態', priority: '優先度', assignee: '担当者', due: '期限', text: '詳細' };
const FIELDS = ['title', 'status', 'priority', 'assignee', 'due']; // 一覧と詳細の両方に出る項目

const byTitle = (rows, title) => {
  const hit = rows.filter(r => r.title === title);
  if (hit.length !== 1) throw new Error(`データの確認が必要: 「${title}」の行が1件ではない(${hit.length}件)`);
  return hit[0];
};
const pick = (o, f = v => v) => Object.fromEntries(FIELDS.map(k => [k, f(o[k])]));
const checkValues = (label, detail, row) => {
  expect.soft(detail.body, `${label}: 値の枠が見える`).toBe(true);
  expect.soft(detail.message, `${label}: メッセージ`).toBe('');
  expect.soft(pick(detail.values, v => v.text), `${label}: 押した行と同じ値`).toEqual(pick(row));
};

// 読み取りの種類。'ID' = IDの一致だけ、'一覧' = 裏で出る一覧の読み直し(list-query.spec.js の checkAll と同じ判定)、
// それ以外 = 出てはいけないもの。値を伏せた形を返す
const kind = read => {
  const found = read.found.filter(f => f.source === CONDITION_SOURCE);
  if (!found.length) return '条件を読めない通信';
  if (found.every(f => idOf([f]) !== null)) return 'ID';
  const bad = found.find(({ params: q }) => !/\bStatus\b/.test(q.$filter || '') || !/^DueDate/i.test(q.$orderby || ''));
  return bad ? `filter=${maskValues(bad.params.$filter || 'なし')} orderby=${bad.params.$orderby || 'なし'} top=${bad.params.$top ?? 'なし'}` : '一覧';
};

// 1回の読み込みで、2つの行を続けて開いて3つの条件を見る。どれかが外れても残りを確かめるため、expect.soft を使う
test('edit AC-1 AC-2 AC-4 行を押すと、その行の詳細が、IDで絞った読み取りで出る', async ({ app }) => {
  const rows = await app.rows({ loaded: true });
  const first = byTitle(rows, PRINTER), second = byTitle(rows, T.T4);
  // 5項目とも違う行でないと、前の行の値が残っていても気づけない
  expect(FIELDS.filter(k => first[k] === second[k]), 'データの確認が必要: 2つの行で同じ値の項目').toEqual([]);

  const cover = await app.rowsNotCovered();
  expect.soft(cover.rows, '見えている行の数').toBeGreaterThan(0);
  expect.soft(cover.bad, 'AC-1 押す部分が、行の全体を覆っていない行').toEqual([]);

  const start = app.traffic.reads.length;
  for (const row of [first, second]) {
    const { detail, reads } = await app.openDetail(row);
    checkValues(`AC-1 ${row.title}`, detail, row);

    expect.soft(Object.fromEntries(Object.entries(detail.caps).map(([k, c]) => [k, c.shown ? c.text : '(見えない)'])), `AC-2 ${row.title}: 見出し`).toEqual(CAPS);
    if (row === first) expect.soft(detail.values.text.text, 'AC-2 詳細の値').toBe(PRINTER_TEXT);
    else {
      expect.soft(detail.values.due.text, 'AC-2 期限が空欄').toBe('');
      expect.soft(detail.values.text.text, '前のタスクの「詳細」が残っていない').not.toBe(PRINTER_TEXT);
    }

    const ids = reads.filter(r => kind(r) === 'ID').map(r => idOf(r.found.filter(f => f.source === CONDITION_SOURCE)));
    expect.soft([...new Set(ids)], `AC-4 ${row.title}: 読み取りを絞ったID`).toEqual([row.id]);
    console.log(`記録 AC-4 ${row.title}: 読み取り ${reads.length}件 = ${reads.map(kind).join(' / ')}`);
    await app.backToList();
  }
  // 詳細を開いてから戻るまでに、裏で出たものも含めて見る。書き込みは、openDetail と backToList の assertTestList が止める
  const bad = app.traffic.reads.slice(start).map(kind).filter(k => k !== 'ID' && k !== '一覧');
  expect.soft(bad, 'AC-4 IDの一致でも、一覧の条件でもない読み取り').toEqual([]);
});

test('edit AC-3 詳細から戻ると、絞り込みと一覧が開く前と同じ', async ({ app }) => {
  const wanted = { ddViewFilter1: '完了・取消', ddPriorityFilter1: '高', txtTitleSearch1: '[一覧]' };
  const filters = async () => { const o = {}; for (const n of Object.keys(wanted)) o[n] = await app.value(n); return o; };
  const list = async () => (await app.rows()).map(({ y, ...r }) => r); // 位置は合否に含めない
  await app.select('ddViewFilter1', wanted.ddViewFilter1);
  await app.select('ddPriorityFilter1', wanted.ddPriorityFilter1);
  await app.type('txtTitleSearch1', wanted.txtTitleSearch1);
  expect(await filters(), '開く前の絞り込み').toEqual(wanted);
  const rows = await app.rows(), before = rows.map(({ y, ...r }) => r);
  expect(titles(before), '開く前の一覧').toEqual([T.T6]);

  const { detail } = await app.openDetail(byTitle(rows, T.T6));
  expect(detail.values.title.text, '開いた詳細').toBe(T.T6);
  await app.backToList();
  expect.soft(await filters(), '戻った後の絞り込み').toEqual(wanted);
  expect.soft(await list(), '戻った後の一覧').toEqual(before);
});

test('edit AC-5 読み取りに失敗すると理由だけが出て、開き直すと表示される', async ({ app }) => {
  const rows = await app.rows({ loaded: true });
  const other = rows.at(-1), row = rows[0];
  expect(rows.length, 'データの確認が必要: 一覧の行の数').toBeGreaterThan(1);

  // 先に別のタスクを開いておく。失敗したときに、前のタスクの値が出ないことも確かめるため
  const opened = await app.openDetail(other);
  checkValues('失敗させる前', opened.detail, other);
  await app.backToList();
  console.log(`記録 スクロール位置: 開く前 ${opened.scroll}px、戻った後 ${await app.listScroll()}px(合否に含めない。開く前が0pxなら比べられない)`);

  const fail = await app.failIdReads();
  try {
    const { detail, reads } = await app.openDetail(row, { failing: true });
    expect(fail.count(), '失敗させた通信の数').toBeGreaterThan(0);
    const ids = reads.filter(r => idOf(r.found) !== null);
    expect(ids.filter(r => r.status !== 400).length, 'IDで絞った読み取りのうち、失敗しなかったもの').toBe(0);
    // 意図しない失敗が混ざっていれば、不具合とせずに分ける
    const others = reads.filter(r => idOf(r.found) === null && (r.failed || r.status >= 400));
    expect(others.length, '環境: IDで絞った読み取り以外の、通信の失敗').toBe(0);

    expect.soft(detail.message, '失敗のメッセージ').toContain('タスクを読めませんでした');
    expect.soft(detail.body, '値の枠が見える').toBe(false);
    expect.soft(Object.keys(CAPS).filter(k => detail.values[k].shown || detail.caps[k].shown), '見えている項目').toEqual([]);
  } finally {
    await fail.stop();
  }

  await app.backToList();
  const again = await app.openDetail(row);
  checkValues('開き直した後', again.detail, row);
});

// 設計書3.3。前のタスクの読み込みや値が、次のタスクの画面に混ざるのを防ぐ仕組み
test('edit 3.3 読み込み中は、前のタスクの値が出ず、一覧へ戻れない', async ({ app }) => {
  const rows = await app.rows({ loaded: true });
  const before = byTitle(rows, PRINTER), row = byTitle(rows, T.T4);
  await app.openDetail(before);
  await app.backToList();

  const titlesSeen = await app.watchTitles(), hold = await app.holdIdReads();
  let opened;
  try {
    opened = app.openDetail(row);
    opened.catch(() => {}); // 途中で止まったときも、下の確かめの結果を先に出す
    await expect.poll(hold.count, { message: '止めた通信の数', timeout: 20000 }).toBeGreaterThan(0);
    const now = await app.detail();
    expect.soft(now.screen, '詳細画面が出ている').toBe(true);
    expect.soft(now.message, 'メッセージ').toBe('読み込んでいます。');
    expect.soft(now.body, '値の枠が見える').toBe(false);
    await expect.soft(app.c('btnDetailBack1').getByRole('button'), '「一覧へ戻る」').toBeDisabled();
  } finally {
    await hold.stop();
  }
  checkValues('読み込みの後', (await opened).detail, row);
  await expect.soft(app.c('btnDetailBack1').getByRole('button'), '読み込みの後の「一覧へ戻る」').toBeEnabled();
  expect(await titlesSeen(), '開いてから見えた作業内容').toEqual([row.title]);
});

// 段階Bで「編集」「削除」「新規登録」を加えると役目を終える。段階Bの実装のときに、このテストを消す(設計書 AC-25)
test('edit AC-6 詳細のボタンは「一覧へ戻る」だけで、一覧に「新規登録」は無い', async ({ app }) => {
  const rows = await app.rows({ loaded: true });
  await expect.soft(app.c('btnNewTask1'), '一覧の btnNewTask1').toHaveCount(0);
  await expect.soft(app.frame.getByText('新規登録'), '一覧の「新規登録」の文字').toHaveCount(0);

  await app.openDetail(rows[0]);
  const buttons = await app.frame.locator('body').evaluate(body => [...body.querySelectorAll('button, [role="button"], input[type="button"]')]
    .filter(e => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 0)
    .map(e => `${e.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '(アプリの部品ではない)'}: ${(e.innerText || e.value || '').trim()}`));
  expect(buttons, '詳細画面に見えるボタン').toEqual(['btnDetailBack1: 一覧へ戻る']);
});
