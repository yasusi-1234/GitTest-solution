// 段階3 edit の段階B(登録・編集・削除)。条件は docs/design-edit.md 9.2。
// 「書き込まない」のテストは、書き込みの通信をすべて止めて動かす。「書き込む」のテストは E2E_WRITE=1 のときだけ動き、
// 1本につき [E2E] のタスクを1件だけ作って、最後に消す。元の12件には書き込まない(見張りは lib/guard.js)。
// AC-30 は edit-scrollbar.spec.js。AC-9、23、26、31 は手動(docs/manual-test-edit.md)。AC-25 は既存のテストを動かす
const { test, expect, todayJst } = require('./lib/edit');
const { T, addDays } = require('./lib/app');

const STATUSES = ['未着手', '作業中', '保留', 'レビュー', '完了', '取消'], PRIORITIES = ['高', '中', '低'];
const NEW = { title: '', status: '未着手', priority: '中', assignee: '未選択', due: '', detail: '' };
const rowOf = (rows, key) => {
  const hit = rows.filter(r => r.title === T[key]);
  if (hit.length !== 1) throw new Error(`データの確認が必要: ${key} の行が1件ではない(${hit.length}件)`);
  return hit[0];
};
const checkNew = (app, e, label) => {
  expect.soft(e.heading, `${label}: 見出し`).toBe('タスクの登録');
  expect.soft(e.message, `${label}: メッセージ`).toBe('');
  expect.soft(app.values(e), `${label}: 初期値`).toEqual(NEW);
  expect.soft({ search: e.search, found: e.found }, `${label}: 社員の検索`).toEqual({ search: '', found: '' });
};

test.describe('書き込まない', () => {
  test('edit AC-10 新規登録の初期値と選択肢', async ({ app }) => {
    const e = await app.openNew();
    checkNew(app, e, 'AC-10');
    expect.soft(e.save, '保存のボタン').toBe('登録する');
    expect.soft(await app.options('ddEditStatus1'), '状態の選択肢').toEqual(STATUSES);
    expect.soft(await app.options('ddEditPriority1'), '優先度の選択肢').toEqual(PRIORITIES);
  });

  test('edit AC-11 足りない項目があると、理由が出て保存しない', async ({ app, guard }) => {
    await app.openNew();
    const message = async () => {
      const r = await app.save();
      expect(r.moved, '画面を移らない').toBe(false);
      return r.edit.message;
    };
    const empty = await message();
    for (const n of ['作業内容', '担当者', '期限']) expect.soft(empty, '何も入れないとき').toContain(n);
    for (const n of ['状態', '優先度', '詳細']) expect.soft(empty, '足りている項目').not.toContain(n);
    for (const [name, blank] of [['半角の空白', '   '], ['全角の空白', '　　　']]) {
      // 文字を入れると「作業内容」が消えることを先に見る。前のメッセージを読んで合格にしないため
      await app.fill('txtEditTitle1', '文字');
      expect.soft(await message(), `${name}の前`).not.toContain('作業内容');
      await app.fill('txtEditTitle1', blank);
      expect.soft(await message(), name).toContain('作業内容');
    }
    expect(guard.attempts, '書き込みの通信の数').toBe(0);
  });

  test('edit AC-24 社員の検索で、該当なしと空欄のときに理由が出る', async ({ app }) => {
    await app.openNew();
    expect.soft(await app.searchAssignee(''), '空欄').toContain('入力してください');
    expect.soft(await app.searchAssignee('zzqxj該当なしzzqxj'), '該当なし').toContain('見つかりません');
    expect.soft((await app.edit()).assignee, '担当者は変わらない').toBe('未選択');
  });

  test('edit AC-22 メールアドレスが空欄でも、登録者には編集と削除が出て、担当者を選ぶまで保存できない', async ({ app, guard }) => {
    await app.openDetail(rowOf(await app.rows({ loaded: true }), 'T2'));
    expect(await app.buttons(), '詳細のボタン').toEqual({ edit: true, delete: true, confirm: false });
    const e = await app.openEdit();
    expect.soft(e.body, '入力欄が出る').toBe(true);
    expect.soft(e.assignee, '担当者の欄').toContain('選び直してください');
    const r = await app.save();
    expect(r.moved, '画面を移らない').toBe(false);
    expect.soft(r.edit.message, '保存のメッセージ').toContain('担当者(社員から選ぶ)');
    expect(guard.attempts, '書き込みの通信の数').toBe(0);
  });

  test('edit AC-27 削除の確認を出したまま戻っても、次のタスクでは閉じている', async ({ app, guard }) => {
    const rows = await app.rows({ loaded: true });
    await app.openDetail(rowOf(rows, 'T2'));
    await app.askDelete();
    await app.backToList();
    const shown = await app.watchShown('DeleteConfirmContainer1');
    const { detail } = await app.openDetail(rowOf(rows, 'T1'));
    const seen = await shown();
    expect(detail.values.title.text, '開いた詳細').toBe(T.T1);
    expect(seen.frames, '調べた回数').toBeGreaterThan(5);
    expect.soft(seen.seen, '削除の確認が一度でも見えた').toBe(false);
    expect.soft(await app.buttons(), '落ち着いた後のボタン').toEqual({ edit: true, delete: true, confirm: false });
    expect(guard.attempts, '書き込みの通信の数').toBe(0);
  });

  test('edit AC-29 優先度が空欄のタスクは、未選択で開き、選ぶまで保存できない', async ({ app, guard }) => {
    const row = rowOf(await app.rows({ loaded: true }), 'T1');
    const blank = await app.blankPriority();
    try {
      const { detail } = await app.openDetail(row);
      const n = blank.count();
      expect(n.failed, '環境: 応答を差し替えられなかった数').toBe(0);
      expect(n.changed, '優先度を空にした応答の数').toBeGreaterThan(0);
      expect(detail.values.priority.text, '差し替えが効いて、詳細の優先度が空になる').toBe('');
      const e = await app.openEdit();
      expect(blank.count().changed, '編集を開くときも空にした').toBeGreaterThan(n.changed);
      expect.soft(e.priority, '優先度は未選択').toBe('');
      expect.soft(e.status, '状態は元のまま').toBe(row.status);
      const r = await app.save();
      expect(r.moved, '画面を移らない').toBe(false);
      expect.soft(r.edit.message, '保存のメッセージ').toBe('次の項目を確かめてください: 優先度');
    } finally { await blank.stop(); }
    expect(guard.attempts, '書き込みの通信の数').toBe(0);
  });
});

test.describe('書き込む', () => {
  test.skip(process.env.E2E_WRITE !== '1', '書き込みの承認(E2E_WRITE=1)が無い');
  test.use({ creates: 1 });
  const base = (guard, more) => ({ title: `${guard.tag} 登録`, status: '未着手', priority: '中', due: todayJst(), detail: '自動テスト', ...more });

  // 最初に動かす。日付の入力、社員の選択、登録、削除の自動操作ができるかが、これで分かる
  test('edit AC-12 AC-20 登録したとおりに出て、確認のうえで削除できる', async ({ app, guard }) => {
    const task = base(guard, { status: '作業中', priority: '高' });
    const { detail, id } = await app.create(task);
    expect.soft(detail.message, 'AC-12 メッセージ').toContain('登録しました');
    expect.soft(app.detailValues(detail), 'AC-12 詳細の6項目').toEqual({ ...task, assignee: '自分' });

    await app.backToList();
    await app.select('ddMineFilter1', '自分のタスク', { cached: true });
    const { detail: _, ...listed } = task;
    expect.soft(app.row(await app.findMine()), 'AC-12 「自分のタスク」').toEqual({ id, ...listed, assignee: '自分' });
    await app.select('ddViewFilter1', '期限超過');
    expect.soft(app.row(await app.findMine({ typed: true })), 'AC-12 「期限超過」').toBeNull();
    if (todayJst() !== task.due) throw new Error('テスト中に日付が変わった。やり直しが必要');
    await app.select('ddViewFilter1', '未完了', { cached: true });

    await app.openDetail(await app.findMine({ typed: true }));
    await app.askDelete();
    await app.button('btnDeleteNo1').click();
    await expect.poll(() => app.buttons(), { message: 'AC-20 「やめる」の後' }).toEqual({ edit: true, delete: true, confirm: false });
    await app.backToList();
    const kept = await app.findMine({ typed: true });
    expect(kept?.id, 'AC-20 「やめる」では消えない').toBe(id);
    expect(guard.count.delete, 'AC-20 「やめる」での削除の通信').toBe(0);

    await app.openDetail(kept);
    await app.remove();
    expect(app.row(await app.findMine({ typed: true })), 'AC-20 「削除する」の後の一覧').toBeNull();
  });

  test('edit AC-13 作業内容は255文字まで', async ({ app, guard }) => {
    const full = `${guard.tag} `.padEnd(255, '0123456789');
    await app.openNew();
    await app.fillTask(base(guard, { title: full.slice(0, 250) }));
    await app.pickSelf();
    // 最後の6文字は、利用者と同じように1文字ずつ入れる(255文字 + 1文字)
    const box = app.c('txtEditTitle1').getByRole('textbox');
    await box.click();
    await app.page.keyboard.press('End');
    await box.pressSequentially(`${full.slice(250)}X`);
    const typed = await box.inputValue();
    console.log(`記録 AC-13: 256文字を入れた欄の文字数 ${typed.length}`);
    if (typed.length > 255) {
      const r = await app.save();
      expect(r.moved, '256文字では保存しない').toBe(false);
      expect(r.edit.message).toContain('作業内容');
      expect(guard.attempts, '256文字での書き込みの通信').toBe(0);
      await app.fill('txtEditTitle1', full);
    } else expect(typed, '256文字目は入らない').toBe(full);
    const { detail } = app.created(await app.save());
    expect.soft(detail.values.title.text, '詳細の全文').toBe(full);
    await app.remove();
  });

  test('edit AC-14 AC-15 取りやめると元の値に戻り、保存するとすべて反映される', async ({ app, guard }) => {
    const before = base(guard), shown = { ...before, assignee: '自分' };
    const after = { title: `${guard.tag} 変更後`, status: '保留', priority: '高', due: addDays(todayJst(), -10), detail: '変更後の詳細' };
    const { id } = await app.create(before);

    const first = await app.openEdit();
    expect.soft(first.heading, 'AC-14 見出し').toBe('タスクの編集');
    expect.soft(app.values(first), 'AC-14 開いたときの値').toEqual(shown);
    await app.fillTask(after);
    expect.soft(app.detailValues(await app.cancelEdit()), 'AC-15 取りやめた後の詳細').toEqual(shown);
    expect.soft(app.values(await app.openEdit()), 'AC-15 もう一度編集したときの値').toEqual(shown);
    await app.cancelEdit();
    await app.backToList();
    checkNew(app, await app.openNew(), 'AC-15 続けて新規登録');
    await app.cancelNew();
    expect(guard.count.update, 'AC-15 取りやめでの更新の通信').toBe(0);

    await app.openDetail(await app.findMine());
    await app.openEdit();
    await app.fillTask(after);
    const r = await app.save();
    expect(r.moved, `AC-14 保存できる(${r.edit?.message ?? ''})`).toBe(true);
    expect.soft(r.detail.message, 'AC-14 メッセージ').toContain('保存しました');
    expect.soft(app.detailValues(r.detail), 'AC-14 詳細').toEqual({ ...after, assignee: '自分' });
    await app.backToList();
    const { detail: _, ...listed } = after, row = await app.findMine({ typed: true });
    expect(app.row(row), 'AC-14 一覧').toEqual({ id, ...listed, assignee: '自分' });
    await app.openDetail(row);
    await app.remove();
  });

  test('edit AC-16 ほかの人が先に変更していたら、保存しない', async ({ app, guard, second }) => {
    await app.create(base(guard));
    const other = await second();
    await other.openDetail(await other.findMine());
    await other.openEdit();
    await app.page.bringToFront();
    await app.openEdit();
    await app.fillTask({ detail: '先の保存' });
    const saved = await app.save();
    expect(saved.moved, `先の保存ができる(${saved.edit?.message ?? ''})`).toBe(true);

    await other.page.bringToFront();
    await other.fillTask({ title: `${guard.tag} 後の入力`, detail: '後の入力' });
    const input = other.values(await other.edit());
    const r = await other.save();
    expect(r.moved, '後の保存では移らない').toBe(false);
    expect.soft(r.edit.message, 'メッセージ').toContain('ほかの人が先に変更した');
    expect.soft(other.values(r.edit), '入力が残る').toEqual(input);
    expect.soft(guard.count.update, '更新の通信は先の1回だけ').toBe(1);

    await app.page.bringToFront();
    await app.backToList();
    const { detail } = await app.openDetail(await app.findMine());
    expect.soft(app.detailValues(detail), 'Listは先の保存のまま').toEqual({ ...base(guard, { detail: '先の保存' }), assignee: '自分' });
    await app.remove();
  });

  test('edit AC-17 編集中にほかの人が削除したら、保存しない', async ({ app, guard, second }) => {
    await app.create(base(guard));
    const other = await second();
    await other.openDetail(await other.findMine());
    await other.openEdit();
    await app.page.bringToFront();
    await app.remove();

    await other.page.bringToFront();
    await other.fillTask({ detail: '後の入力' });
    const r = await other.save();
    expect(r.moved, '保存では移らない').toBe(false);
    expect.soft(r.edit.message, 'メッセージ').toContain('ほかの人がこのタスクを削除した');
    expect.soft(guard.count, '書き込みは、登録と削除の1回ずつだけ').toEqual({ create: 1, update: 0, delete: 1, failed: 0 });
    const d = await other.cancelEdit();
    expect.soft(d.message, '取りやめた後の詳細').toContain('見つかりません');
    expect.soft(d.body, '値の枠が見える').toBe(false);
  });

  test('edit AC-18 保存と削除の通信が失敗すると、理由が出て、入力とタスクが残る', async ({ app, guard }) => {
    const task = base(guard), shown = { ...task, assignee: '自分' };
    await app.openNew();
    await app.fillTask(task);
    await app.pickSelf();
    guard.failing = true;
    const made = await app.save();
    expect(guard.count.failed, '失敗させた登録の通信').toBeGreaterThan(0);
    expect(made.moved, '登録の失敗では移らない').toBe(false);
    expect.soft(made.edit.message, '登録の失敗').toContain('保存できませんでした');
    expect.soft(app.values(made.edit), '登録の入力が残る').toEqual(shown);
    guard.failing = false;
    app.created(await app.save());

    await app.openEdit();
    await app.fillTask({ detail: '失敗する変更' });
    let n = guard.count.failed;
    guard.failing = true;
    const edited = await app.save();
    guard.failing = false;
    expect(guard.count.failed, '失敗させた更新の通信').toBeGreaterThan(n);
    expect(edited.moved, '更新の失敗では移らない').toBe(false);
    expect.soft(edited.edit.message, '更新の失敗').toContain('保存できませんでした');
    expect.soft(app.values(edited.edit), '更新の入力が残る').toEqual({ ...shown, detail: '失敗する変更' });
    expect.soft(app.detailValues(await app.cancelEdit()), 'Listは元のまま').toEqual(shown);

    n = guard.count.failed;
    await app.askDelete();
    guard.failing = true;
    const gone = await app.confirmDelete();
    guard.failing = false;
    expect(guard.count.failed, '失敗させた削除の通信').toBeGreaterThan(n);
    expect(gone.moved, '削除の失敗では移らない').toBe(false);
    expect.soft(gone.detail.message, '削除の失敗').toContain('削除できませんでした');
    await app.backToList();
    const { detail } = await app.openDetail(await app.findMine());
    expect.soft(app.detailValues(detail), 'タスクが残る').toEqual(shown);
    await app.remove();
  });

  // 2件目の登録は、見張りが止める(Listには入らない)。その場合も不合格になる
  test('edit AC-19 「登録する」「削除する」を2回続けて押しても、1回だけ動く', async ({ app, guard }) => {
    await app.openNew();
    await app.fillTask(base(guard));
    await app.pickSelf();
    const from = app.traffic.reads.length;
    await app.button('btnSaveTask1').dblclick();
    const { id } = app.created(await app.saveResult(from));
    await app.backToList();
    const row = await app.findMine();
    expect(row?.id, '一覧に出る1件').toBe(id);
    expect(guard.attempts, '登録の通信の数').toBe(1);

    // 「削除する」も、2回続けて押して1回だけ消す
    await app.openDetail(row);
    await app.askDelete();
    const before = app.traffic.reads.length;
    await app.button('btnDeleteYes1').dblclick();
    await app.steady('削除の後、一覧へ移らない', () => app.detail(), d => (d.list && !d.screen ? '' : '一覧が出ない'), 2000);
    await guard.idle();
    await app.settle(before);
    expect(guard.count.delete, '削除の通信の数').toBe(1);
    expect(guard.left, '残ったタスク').toEqual([]);
  });

  test('edit AC-21 絞り込みに合わない登録は、詳細には出て、一覧の絞り込みは変わらない', async ({ app, guard }) => {
    await app.select('ddViewFilter1', '完了・取消');
    const { detail, id } = await app.create(base(guard));
    expect.soft(detail.values.title.text, '詳細').toBe(`${guard.tag} 登録`);
    expect.soft(detail.values.status.text, '詳細の状態').toBe('未着手');
    await app.backToList();
    expect.soft(await app.value('ddViewFilter1'), '戻った後の「表示」').toBe('完了・取消');
    expect.soft(app.row(await app.findMine()), '「完了・取消」の一覧').toBeNull();
    await app.select('ddViewFilter1', '未完了');
    const row = await app.findMine({ typed: true });
    expect(row?.id, '「未完了」の一覧').toBe(id);
    await app.openDetail(row);
    await app.remove();
  });

  test('edit AC-28 一覧を開いたままほかの人が削除したら、「見つかりません」と出る', async ({ app, guard, second }) => {
    await app.create(base(guard));
    const other = await second(), row = await other.findMine();
    expect(row, '削除の前は一覧に出ている').not.toBeNull();
    await app.page.bringToFront();
    await app.remove();
    await other.page.bringToFront();
    const { detail } = await other.openDetail(row);
    expect.soft(detail.message, 'メッセージ').toContain('見つかりません');
    expect.soft(detail.body, '値の枠が見える').toBe(false);
  });
});
