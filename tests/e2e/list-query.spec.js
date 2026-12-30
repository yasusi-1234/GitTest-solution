// AC-16: 選んだ条件が、Listへの問い合わせに入っているか。失敗の文に値を出さないよう、欠けた条件の名前だけを比べる
const { test, expect, OPEN, CLOSED } = require('./lib/app');
const { CONDITION_SOURCE } = require('./lib/env');
const { maskValues } = require('./lib/traffic');

const status = s => [`状態 = ${s}`, new RegExp(`\\bStatus\\s+eq\\s+'${s}'`)];
const starts = (label, col, v) => [label, new RegExp(`startswith\\(\\s*${col}\\s*,\\s*'${v.replace(/[[\]]/g, '\\$&')}'\\s*\\)`, 'i')];
const C = {
  high: ['優先度 = 高', /\bPriority\s+eq\s+'高'/],
  // 値は小文字のサインイン名のはず。空や大文字まじりなら不一致になる
  mine: ['メール = 小文字のサインイン名', /\bAssigneeEmail\s+eq\s+'[^'A-Z\s]+@[^'A-Z\s]+'/],
  assignee: starts('担当者の前方一致', 'Assignee', '検証 太'),
  title: starts('作業内容の前方一致', 'Title', '[一覧]'),
  overdue: ['期限 < 値', /\bDueDate\s+lt\s+\S+/],
};
const open = OPEN.map(status), closed = CLOSED.map(status);

// 選んでいない状態が混ざっていないかも見る
const extraStatus = (f, wanted) => [...new Set([...f.matchAll(/\bStatus\s+eq\s+'([^']*)'/g)].map(m => m[1]))]
  .filter(s => !wanted.some(([n]) => n === `状態 = ${s}`)).map(s => `余分な状態 ${s}`);
const queries = reads => reads.flatMap(r => r.found.filter(f => f.source === CONDITION_SOURCE).map(f => f.params));
function check(label, reads, wanted) {
  const qs = queries(reads);
  expect(qs.length, `${label}: 条件を読めた通信の数`).toBeGreaterThan(0);
  for (const q of qs) {
    const f = q.$filter || '';
    const missing = wanted.filter(([, re]) => !re.test(f)).map(([n]) => n);
    if (!/^DueDate(\s+asc)?$/i.test((q.$orderby || '').trim())) missing.push('並び順 = 期限の昇順');
    missing.push(...extraStatus(f, wanted));
    expect(missing, `${label}: 通信に欠けている条件、余分な状態`).toEqual([]);
  }
  const lt = (qs[0].$filter.match(/DueDate\s+lt\s+([^\s)]+)/) || [])[1];
  console.log(`記録 AC-16 ${label}: ${maskValues(qs[0].$filter)} / ${qs[0].$orderby} / top=${qs[0].$top ?? 'なし'}${lt ? ` / 期限の比較値 ${lt}` : ''}`);
}

test.beforeEach(() => {
  if (!['url', 'header'].includes(CONDITION_SOURCE)) {
    throw new Error('未確認: 条件が通信のどこに入るかを、probe.spec.js で調べてから lib/env.js に書く');
  }
});
// どの時点でも、条件や並び順の無い問い合わせが出ていないこと
const checkAll = app => {
  const bad = app.traffic.reads.filter(r => {
    const qs = queries([r]);
    return !qs.length || qs.some(q => !/\bStatus\b/.test(q.$filter || '') || !/^DueDate/i.test(q.$orderby || ''));
  });
  expect(bad.length, '条件か並び順の無い問い合わせの数').toBe(0);
};

test('AC-16 絞り込みを1つずつ', async ({ app }) => {
  const back = { cached: true };
  check('初期表示', app.traffic.reads, open);
  check('優先度', await app.select('ddPriorityFilter1', '高'), [...open, C.high]);
  await app.select('ddPriorityFilter1', 'すべて', back);
  check('自分のタスク', await app.select('ddMineFilter1', '自分のタスク'), [...open, C.mine]);
  await app.select('ddMineFilter1', 'すべて', back);
  check('状態(未着手)', await app.select('ddStatusOpenFilter1', '未着手'), [status('未着手')]);
  await app.select('ddStatusOpenFilter1', 'すべて', back);
  check('期限超過', await app.select('ddViewFilter1', '期限超過'), [...open, C.overdue]);
  check('完了・取消', await app.select('ddViewFilter1', '完了・取消'), closed);
  check('状態(取消)', await app.select('ddStatusClosedFilter1', '取消'), [status('取消')]);
  await app.select('ddViewFilter1', '未完了', back);
  check('担当者', await app.type('txtAssigneeFilter1', '検証 太'), [...open, C.assignee]);
  await app.type('txtAssigneeFilter1', '', back);
  check('作業内容', await app.type('txtTitleSearch1', '[一覧]'), [...open, C.title]);
  checkAll(app);
});

test('AC-16 すべて重ねる', async ({ app }) => {
  await app.select('ddPriorityFilter1', '高');
  await app.select('ddMineFilter1', '自分のタスク');
  await app.select('ddStatusOpenFilter1', '未着手');
  await app.type('txtAssigneeFilter1', '検証 太');
  await app.type('txtTitleSearch1', '[一覧]');
  const rest = [C.high, C.mine, C.assignee, C.title];
  check('期限超過に全部', await app.select('ddViewFilter1', '期限超過'), [status('未着手'), C.overdue, ...rest]);
  check('完了・取消に全部', await app.select('ddViewFilter1', '完了・取消'), [...closed, ...rest]);
  checkAll(app);
});
