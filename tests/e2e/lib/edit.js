// 登録・編集・削除のテスト(段階B)の共通処理。どのテストにも書き込みの見張り(guard.js)を付ける。
// 名前とメールアドレスは、記録にも例外の文にも出さない。担当者は who() で「自分」かどうかだけを比べる
const fs = require('fs');
const { test: base, expect, App, STATE, todayJst } = require('./app');
const { WriteGuard } = require('./guard');
const { isIdRead } = require('./traffic');

const SAVING = ['読み込んでいます', '保存しています', '削除しています'];
const busyText = m => SAVING.some(s => m.startsWith(s));
// 1回の実行の間だけ覚える。サインイン名は、一覧の「自分のタスク」の問い合わせから読む
const me = { mail: null, name: null };

// 画面や暦の日付の文字を YYYY-MM-DD にする。読めなければ null、空なら ''
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function isoDate(text) {
  const s = (text || '').trim();
  if (!s) return '';
  const y = /\d{4}/.exec(s);
  if (!y) return null;
  let rest = s.replace(y[0], ' '), m, d;
  const jp = /(\d{1,2})\s*月/.exec(rest), en = MONTHS.findIndex(n => new RegExp(`\\b${n}`, 'i').test(rest));
  if (jp) { m = +jp[1]; rest = rest.replace(jp[0], ' '); } else if (en >= 0) m = en + 1;
  const nums = (rest.match(/\d{1,2}/g) || []).map(Number);
  if (m) [d] = nums; else [m, d] = nums; // 2027/1/2 と 1/2/2027 は、どちらも月、日の順
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${y[0]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

class EditApp extends App {
  constructor(page, guard) {
    super(page);
    this.guard = guard;
    this.traffic.guard = guard;
    guard.apps.push(this);
  }
  button(name) { return this.c(name).getByRole('button'); }
  who(text) { return !text || text === '未選択' ? text : text === me.name ? '自分' : 'ほかの値'; }

  // 自分のサインイン名を、「自分のタスク」の条件から読む。絞り込みは元に戻す
  async learnSelf() {
    if (!me.mail) {
      const reads = await this.select('ddMineFilter1', '自分のタスク');
      for (const r of reads) for (const f of r.found) {
        const m = /\bAssigneeEmail\s+eq\s+'([^'\s]+@[^'\s]+)'/.exec(f.params.$filter || '');
        if (m) me.mail = m[1].toLowerCase();
      }
      if (!me.mail) throw new Error('自分のサインイン名を、一覧の通信から読めない');
      await this.select('ddMineFilter1', 'すべて', { cached: true });
    }
    this.guard.self = me.mail;
  }

  // 登録・編集画面の今の様子
  async edit() {
    const e = await this.frame.locator('body').evaluate(body => {
      const shown = e => !!e && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 0;
      const el = n => { const all = [...body.querySelectorAll(`[data-control-name="${n}"]`)]; return all.find(shown) || all[0]; };
      const text = n => (el(n)?.innerText ?? '').trim();
      const input = n => el(n)?.querySelector('input, textarea')?.value ?? null;
      return {
        screen: shown(el('lblEditHeading1')), body: shown(el('EditBodyContainer1')),
        heading: text('lblEditHeading1'), message: text('lblEditMessage1'), save: text('btnSaveTask1'),
        title: input('txtEditTitle1'), status: input('ddEditStatus1'), priority: input('ddEditPriority1'),
        due: input('dpEditDueDate1'), detail: input('txtEditDetail1'), search: input('txtAssigneeSearch1'),
        assignee: text('lblEditAssigneeValue1'), found: text('lblAssigneeSearchMessage1'),
      };
    });
    return { ...e, due: e.due === null ? null : isoDate(e.due) };
  }
  // 比べる値だけを、担当者を伏せて返す
  values(e) { return { title: e.title, status: e.status, priority: e.priority, assignee: this.who(e.assignee), due: e.due, detail: e.detail }; }
  detailValues(d) { const v = d.values; return { title: v.title.text, status: v.status.text, priority: v.priority.text, assignee: this.who(v.assignee.text), due: v.due.text, detail: v.text.text }; }

  // look() の結果が条件を満たし、quiet の間変わらなくなるまで待つ
  async steady(what, look, why, quiet = 1000, limit = 60000) {
    const end = Date.now() + limit;
    let sig = null, since = Date.now();
    for (;;) {
      const v = await look(), bad = why(v), now = JSON.stringify([v, this.traffic.reads.length]);
      if (bad || now !== sig) { sig = now; since = Date.now(); }
      if (!bad && Date.now() - since >= quiet) return v;
      if (Date.now() > end) throw new Error(`${what}(${bad || '変わり続けている'})`);
      await this.page.waitForTimeout(100);
    }
  }
  pendingReads(from) { return this.traffic.reads.slice(from).some(r => !r.done); }
  async editReady(from, needRead) {
    const e = await this.steady('登録・編集画面の表示が済まない', () => this.edit(), v => (!v.screen ? '画面が出ない'
      : busyText(v.message) ? '読み込み中のまま' : needRead && this.traffic.reads.length === from ? 'Listを読む通信が出ない'
      : this.pendingReads(from) ? '通信が終わらない' : !v.body && !v.message ? '入力欄もメッセージも出ない' : ''), 500);
    this.assertReads(from);
    this.traffic.assertTestList();
    return e;
  }
  async openNew() {
    if (!await this.c('btnNewTask1').count()) throw new Error('BLOCKED: btnNewTask1 が無い。段階Bの版が公開されていない');
    const from = this.traffic.reads.length;
    await this.button('btnNewTask1').click();
    return this.editReady(from, false);
  }
  // 詳細画面の「編集」を押す
  async openEdit() {
    const from = this.traffic.reads.length;
    await this.button('btnEditTask1').click();
    return this.editReady(from, true);
  }
  // 登録の取りやめは一覧へ、編集の取りやめは詳細へ移る
  async cancelNew() {
    const from = this.traffic.reads.length;
    await this.button('btnCancelEdit1').click();
    await this.steady('一覧へ移らない', () => this.detail(), d => (d.list ? '' : '一覧が出ない'), 300);
    await this.settle(from);
  }
  async cancelEdit() {
    const from = this.traffic.reads.length;
    await this.button('btnCancelEdit1').click();
    const d = await this.detailSettled(from);
    this.assertReads(from);
    return d;
  }

  // secret を付けると、失敗の文に入力の値を出さない
  async fill(name, value, { secret = false } = {}) {
    const box = this.c(name).getByRole('textbox');
    try {
      await box.click();
      await box.fill(value);
    } catch (e) { if (secret) throw new Error(`${name} に入力できない`); throw e; }
    if (await box.inputValue() !== value) throw new Error(`${name} に入力した値が入らない`);
  }
  async choose(name, value) {
    const box = this.c(name).getByRole('combobox');
    await box.click();
    await this.frame.getByRole('option', { name: value, exact: true }).click();
    await expect.poll(() => box.inputValue(), { message: `${name} の選択` }).toBe(value);
  }
  async options(name) {
    const option = this.frame.getByRole('option');
    await this.c(name).getByRole('combobox').click();
    await option.first().waitFor();
    const all = (await option.allInnerTexts()).map(s => s.trim());
    await this.page.keyboard.press('Escape');
    await expect(option.first(), `${name} の選択肢が閉じる`).toBeHidden();
    return all;
  }
  // 日付の欄を押し、出てきた暦で日を選ぶ。暦の文字を読めなければ、推測せずに止める
  async pickDate(iso) {
    const input = this.c('dpEditDueDate1').locator('input');
    await input.click();
    // 前後の見えない週(aria-hidden)は、日付があっても押せないので除く
    const cells = this.frame.locator(':not([aria-hidden="true"]) > [role="gridcell"]'), manual = s => new Error(`自動で操作できない: 期限の暦(${s})`);
    await cells.first().waitFor({ timeout: 10000 }).catch(() => { throw manual('開かない'); });
    for (let i = 0; i < 24; i++) {
      const days = (await cells.evaluateAll(all => all.map(e => e.getAttribute('aria-label') || e.querySelector('[aria-label]')?.getAttribute('aria-label') || ''))).map(isoDate);
      const known = days.filter(Boolean).sort();
      if (!known.length) throw manual('日付の文字を読めない');
      const at = days.indexOf(iso);
      if (at >= 0) {
        const cell = cells.nth(at), inner = cell.locator('button');
        await (await inner.count() ? inner.first() : cell).click();
        await expect.poll(async () => (await this.edit()).due, { message: '期限の選択' }).toBe(iso);
        return;
      }
      const back = iso < known[0];
      await this.frame.getByRole('button', { name: back ? /previous month|前の月|前月|先月/i : /next month|次の月|翌月|来月/i }).first().click({ timeout: 5000 })
        .catch(() => { throw manual('月を動かせない'); });
      await expect.poll(async () => cells.first().evaluate(e => e.getAttribute('aria-label') || e.querySelector('[aria-label]')?.getAttribute('aria-label') || '').then(isoDate), { message: '暦の月が変わる' }).not.toBe(days[0]);
    }
    throw manual('その月まで動かせない');
  }
  // 検索を押し、結果の文が出るまで待つ。検索が終わると「登録する」が押せる状態に戻る
  async searchAssignee(text, opt) {
    await this.fill('txtAssigneeSearch1', text, opt);
    await this.button('btnAssigneeSearch1').click();
    const e = await this.steady('社員の検索が終わらない', async () => ({ found: (await this.edit()).found, ready: await this.button('btnSaveTask1').isEnabled() }),
      v => (!v.found ? '結果の文が出ない' : !v.ready ? '検索中のまま' : ''), 700);
    return e.found;
  }
  // 環境変数の文字で検索し、サインイン名が自分と一致する1件だけを選ぶ
  async pickSelf() {
    const q = process.env.E2E_ASSIGNEE;
    if (!q) throw new Error('BLOCKED: 環境変数 E2E_ASSIGNEE(自分を検索する文字)が無い');
    const found = await this.searchAssignee(q, { secret: true });
    if (!found.startsWith('下から選んでください')) throw new Error(`社員の検索で選べない: ${found}`);
    const all = this.c('btnAssigneePick1').getByRole('button');
    const hit = (await all.allInnerTexts()).flatMap((t, i) => (t.trim().toLowerCase().endsWith(` / ${me.mail}`) ? [i] : []));
    if (hit.length !== 1) throw new Error(`検索の結果に、自分が1件だけ出ない(${hit.length}件)。E2E_ASSIGNEE を見直す`);
    // 例外の文に、候補の名前とメールアドレスを出さない
    await all.nth(hit[0]).click().catch(() => { throw new Error('社員の候補を押せない'); });
    await expect.poll(async () => { const t = (await this.edit()).assignee; return !!t && t !== '未選択'; }, { message: '担当者の選択' }).toBe(true);
    me.name = (await this.edit()).assignee;
  }
  async fillTask({ title, status, priority, due, detail }) {
    if (title !== undefined) await this.fill('txtEditTitle1', title);
    if (status !== undefined) await this.choose('ddEditStatus1', status);
    if (priority !== undefined) await this.choose('ddEditPriority1', priority);
    if (due !== undefined) await this.pickDate(due);
    if (detail !== undefined) await this.fill('txtEditDetail1', detail);
  }

  // 保存を押した後、詳細へ移ったか、理由が出て移らなかったかを待って返す
  saveResult(from) {
    return this.steady('保存の結果が出ない', async () => ({ d: await this.detail(), e: await this.edit() }), ({ d, e }) => (d.screen ? ''
      : !e.screen ? '画面が出ない' : busyText(e.message) ? '保存中のまま' : !e.message ? 'メッセージが出ない' : this.pendingReads(from) ? '通信が終わらない' : ''))
      .then(async ({ d, e }) => {
        if (!d.screen) return { moved: false, edit: e };
        const detail = await this.detailSettled(from);
        await this.guard.idle();
        this.assertReads(from);
        this.traffic.assertTestList();
        return { moved: true, detail };
      });
  }
  async save() {
    const from = this.traffic.reads.length;
    await this.button('btnSaveTask1').click();
    return this.saveResult(from);
  }
  // 登録し、詳細に移ったところまで。項番は見張りが控える
  async create(task) {
    await this.openNew();
    await this.fillTask(task);
    await this.pickSelf();
    return this.created(await this.save());
  }
  created(result) {
    if (!result.moved) throw new Error(`登録できない: ${result.edit.message}`);
    if (this.guard.count.create !== 1) throw new Error('停止: 登録したのに、見張りが登録の通信を見ていない。Listを確かめる必要がある');
    if (this.guard.ids.length !== 1) throw new Error('登録の応答から項番を読めない');
    return { detail: result.detail, id: this.guard.ids[0] };
  }

  async buttons() {
    const shown = async n => this.c(n).first().isVisible();
    return { edit: await shown('btnEditTask1'), delete: await shown('btnDeleteTask1'), confirm: await shown('DeleteConfirmContainer1') };
  }
  async askDelete() {
    await this.button('btnDeleteTask1').click();
    await expect.poll(() => this.buttons(), { message: '削除の確認' }).toEqual({ edit: false, delete: false, confirm: true });
  }
  // 「削除する」を押した後、一覧へ移ったか、理由が出て移らなかったかを待って返す
  async confirmDelete() {
    const from = this.traffic.reads.length;
    await this.button('btnDeleteYes1').click();
    const d = await this.steady('削除の結果が出ない', async () => ({ ...await this.detail(), confirm: (await this.buttons()).confirm }), v => (!v.screen ? (v.list ? '' : '画面が出ない')
      : busyText(v.message) || v.confirm ? '削除中のまま' : !v.message ? 'メッセージが出ない' : this.pendingReads(from) ? '通信が終わらない' : ''));
    await this.guard.idle();
    if (d.screen) return { moved: false, detail: d };
    await this.settle(from);
    this.traffic.assertTestList();
    return { moved: true };
  }
  // 詳細が出ている、このテストのタスクを消す
  async remove() {
    await this.askDelete();
    const r = await this.confirmDelete();
    if (!r.moved) throw new Error(`削除できない: ${r.detail.message}`);
    if (this.guard.left.length) throw new Error('削除の応答を確かめられない');
  }

  // 一覧で、このテストのタスクを探す(目印で前方一致の検索をする)。無ければ null
  async findMine({ typed = false } = {}) {
    if (!typed) await this.type('txtTitleSearch1', this.guard.tag);
    const rows = (await this.rows()).filter(r => r.title.startsWith(this.guard.tag));
    if (rows.length > 1) throw new Error(`このテストのタスクが${rows.length}件ある(項番 ${rows.map(r => r.id).join(', ')})`);
    return rows[0] || null;
  }
  row(r) { return r && { id: r.id, title: r.title, status: r.status, priority: r.priority, assignee: this.who(r.assignee), due: r.due }; }

  // 名前の部品が一度でも見えたかを、画面の描き直しのたびに調べる
  async watchShown(name) {
    const body = this.frame.locator('body');
    await body.evaluate((b, n) => {
      const win = b.ownerDocument.defaultView, state = win.__e2eShown = { on: true, seen: false, frames: 0 };
      const see = () => {
        if (!state.on) return;
        state.frames++;
        for (const e of b.querySelectorAll(`[data-control-name="${n}"]`)) if (e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 0) state.seen = true;
        win.requestAnimationFrame(see);
      };
      see();
    }, name);
    return () => body.evaluate(b => { const s = b.ownerDocument.defaultView.__e2eShown; s.on = false; return { seen: s.seen, frames: s.frames }; });
  }

  // IDで絞った読み取りの応答の、優先度だけを空にする(AC-29)。Listは変えない。
  // 通信の失敗の文には認証の情報が入りうるため、外に出さない
  async blankPriority() {
    const n = { changed: 0, failed: 0 };
    const match = u => /\/(apim|datasets|invoke)(\/|$)/i.test(u.pathname);
    const handler = async route => {
      if (!isIdRead(route.request())) return route.fallback();
      try {
        const response = await route.fetch({ maxRetries: 3 }), j = await response.json();
        for (const item of Array.isArray(j.value) ? j.value : [j]) {
          if (!('Priority' in item)) continue;
          for (const k of ['Priority', 'Priority#Id']) if (k in item) item[k] = null;
          n.changed++;
        }
        await route.fulfill({ response, json: j });
      } catch { n.failed++; await route.abort().catch(() => {}); }
    };
    await this.page.route(match, handler);
    return { count: () => ({ ...n }), stop: () => this.page.unroute(match, handler) };
  }
}

// 残ったタスクを、新しい画面を開いてアプリの操作で消す。見張りは動いたまま
async function cleanup(guard, context) {
  await guard.idle();
  if (!guard.mayRemain) return;
  guard.failing = false;
  guard.cleaning = true;
  try {
    const app = new EditApp(await context.newPage(), guard);
    await app.open();
    await app.type('txtTitleSearch1', guard.tag);
    for (const view of ['未完了', '完了・取消']) {
      if (view !== '未完了') await app.select('ddViewFilter1', view);
      for (let i = 0; i <= guard.max; i++) {
        const row = (await app.rows()).find(r => r.title.startsWith(guard.tag));
        if (!row) break;
        guard.adopt(row.id, row.title);
        await app.openDetail(row);
        await app.askDelete();
        if (!(await app.confirmDelete()).moved) throw new Error('片付けの削除ができない');
      }
    }
  } finally { guard.cleaning = false; }
}

const stamp = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'medium' }).format(new Date()).replace(/\D/g, '');

const test = base.extend({
  creates: [0, { option: true }], // 登録してよい件数。0なら、書き込みはすべて止まる
  guard: [async ({ context, creates }, use, testInfo) => {
    const guard = new WriteGuard(`[E2E] ${stamp()} ${(/AC-\d+/.exec(testInfo.title) || ['AC'])[0]}`, creates);
    await guard.install(context);
    await use(guard);
    let why = '';
    try { await cleanup(guard, context); } catch (e) { why = String(e.message).split('\n')[0]; }
    if (guard.count.create) console.log(`記録 書き込み: 登録 ${guard.count.create}、更新 ${guard.count.update}、削除 ${guard.count.delete}(項番 ${guard.ids.join(', ') || '不明'})`);
    if (guard.left.length || guard.mayRemain || why) {
      const text = `残った可能性のあるテスト用のタスク: 項番 ${guard.left.join(', ') || '不明'}、作業内容の先頭「${guard.tag}」${why ? `(${why})` : ''}`;
      console.log(text);
      throw new Error(text);
    }
    guard.assertClean();
  }, { timeout: 280 * 1000 }],
  app: async ({ page, guard, creates }, use) => {
    if (!fs.existsSync(STATE)) throw new Error('BLOCKED: サインイン状態のファイルが無い。npm run login が必要');
    const app = new EditApp(page, guard);
    await app.open();
    if (creates) await app.learnSelf();
    await use(app);
    app.traffic.assertTestList();
  },
  // 2つ目の画面を開く関数。同じサインインで、見張りも同じものを使う
  second: async ({ context, guard }, use) => {
    await use(async () => {
      const app = new EditApp(await context.newPage(), guard);
      await app.open();
      return app;
    });
  },
});

module.exports = { test, expect, isoDate, todayJst };
