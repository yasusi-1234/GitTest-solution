const base = require('@playwright/test');
const fs = require('fs');
const { APP, STATE } = require('./env');
const { Traffic, isIdRead } = require('./traffic');

const OPEN = ['未着手', '作業中', '保留', 'レビュー'];
const CLOSED = ['完了', '取消'];
const T = {
  T1: '[一覧] 境界 昨日', T2: '[一覧] 境界 当日', T3: '[一覧] 境界 翌日',
  T4: '[一覧] 境界 空欄', T5: '[一覧] 境界 完了', T6: "[一覧] A'B&C",
};
const PINK = 'rgb(253, 231, 233)', WHITE = 'rgb(255, 255, 255)';
const todayJst = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date());
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// 接続が切れたことによる失敗。操作を始める前に限り、開き直してよい
class Disconnected extends Error {}

class App {
  constructor(page) {
    this.page = page;
    this.traffic = new Traffic(page);
    this.frame = page.frameLocator('iframe[name="fullscreen-app-host"]');
    this.styles = new Map();
    const style = ok => r => {
      if (r.resourceType() === 'stylesheet') this.styles.set(new URL(r.url()).pathname.split('/').pop(), ok);
    };
    page.on('requestfinished', style(true));
    page.on('requestfailed', style(false));
  }
  c(name) { return this.frame.locator(`[data-control-name="${name}"]`); }

  async consentShown() {
    const sel = 'iframe[name^="consentService"]';
    if (!await this.page.locator(sel).first().isVisible().catch(() => false)) return false;
    const text = await this.page.frameLocator(sel).first().locator('body').innerText({ timeout: 1000 }).catch(() => '');
    return text.includes('許可しない');
  }

  // 接続が切れたとき(ページを開けない、スタイルの欠け、Listを読む通信の切断)だけ、操作を始める前に限り、3回まで開く。
  // Listのエラー応答、一覧が出ない、表示が落ち着かない、は実装の問題かもしれないので開き直さない。テスト自体も再試行しない。
  // 1回に最長で約135秒かかるため、60秒を過ぎたら開き直さず、テストの上限(300秒)より前に理由を出す
  async open() {
    const start = Date.now();
    for (let i = 1; ; i++) {
      try { await this.openOnce(); return; } catch (e) {
        if (!(e instanceof Disconnected)) throw e;
        if (i === 3 || Date.now() - start > 60000) throw new Error(`${e.message}。${i}回開いて、すべて失敗した`);
        console.log(`記録 開き直し ${i}回目: ${e.message}`);
      }
    }
  }
  // 一覧の1行目に文字が出るまで待つ。許可やサインインの画面では、何も押さずに止まる
  async openOnce() {
    const from = this.traffic.reads.length;
    this.styles.clear();
    await this.page.goto(APP, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => { throw new Disconnected('環境: ページを開けない'); });
    const first = this.c('lblTaskTitle1').first();
    const lost = () => [...this.styles].filter(([, ok]) => !ok).map(([n]) => n).join(', ');
    const end = Date.now() + 60000;
    let ready = false;
    while (!ready) {
      if (await this.consentShown()) throw new Error('BLOCKED: データアクセスの許可を求める画面が出ている。人の操作が必要');
      if (/^login\./.test(new URL(this.page.url()).host) && Date.now() > end - 40000) throw new Error('BLOCKED: サインインが切れている。npm run login が必要');
      this.assertReads(from);
      ready = !!(await first.innerText({ timeout: 500 }).catch(() => '')).trim();
      if (!ready && Date.now() > end) throw new Error(`BLOCKED: 60秒待っても一覧が表示されない(読み込めないスタイル: ${lost() || 'なし'})`);
      if (!ready) await this.page.waitForTimeout(300);
    }
    // Power Appsのスタイルの読み込みが切れると、一覧の高さが0になるなど、画面全体が崩れる。アプリの不具合と分ける
    // 切れたスタイルは、要素からは見分けられないことがあるため、通信の結果で見る(同じファイルは最後の結果をとる)
    if (lost()) throw new Disconnected(`環境: 画面のスタイルを読み込めない(${lost()})`);
    if (!await this.c('ddViewFilter1').count()) throw new Error('BLOCKED: ddViewFilter1 が無い。今回の版が公開されていない');
    this.traffic.assertTestList();
    await this.settle(from);
    this.traffic.assertTestList();
  }

  // 見えている行。項番と作業内容の両方を含む、いちばん内側の枠を1行とみなす
  async visibleRows() {
    return this.frame.locator('[data-control-part="gallery-window"]').first().evaluate(win => {
      const q = n => `[data-control-name="${n}"]`;
      const top0 = win.getBoundingClientRect().top - win.scrollTop;
      const rows = [];
      for (const idx of win.querySelectorAll(q('lblTaskIndex1'))) {
        if (!idx.getClientRects().length) continue;
        let root = idx;
        while (root !== win && !(root.querySelector(q('lblTaskTitle1')) && (root.matches(q('TaskRowContainer1')) || root.querySelector(q('TaskRowContainer1'))))) root = root.parentElement;
        if (root === win || root.querySelectorAll(q('lblTaskIndex1')).length !== 1) throw new Error('行の区切りを判定できない');
        const text = n => (root.querySelector(q(n))?.innerText ?? '').trim();
        // 行の枠そのものの背景。中の別のコントロールは見ない
        const box = root.matches(q('TaskRowContainer1')) ? root : root.querySelector(q('TaskRowContainer1'));
        const colors = new Set();
        const walk = e => {
          const bg = getComputedStyle(e).backgroundColor;
          if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') colors.add(bg);
          for (const ch of e.children) if (!ch.hasAttribute('data-control-name')) walk(ch);
        };
        walk(box);
        rows.push({
          id: text('lblTaskIndex1'), title: text('lblTaskTitle1'), status: text('lblTaskStatus1'),
          priority: text('lblTaskPriority1'), assignee: text('lblTaskAssignee1'), due: text('lblTaskDueDate1'),
          colors: [...colors], y: Math.round(box.getBoundingClientRect().top - top0),
        });
      }
      return rows.sort((a, b) => a.y - b.y);
    });
  }

  // Listを読む通信の失敗。エラー応答と、接続の切断を分ける
  assertReads(from) {
    const reads = this.traffic.reads.slice(from);
    const refused = reads.filter(r => r.status >= 400), cut = reads.filter(r => r.failed);
    if (refused.length) throw new Error(`Listを読む通信がエラーを返した(${refused.map(r => r.status).join(', ')})`);
    if (cut.length) throw new Disconnected(`環境: Listを読む通信が切れた(${cut.map(r => r.why || '理由不明').join(', ')})`);
  }

  // 通信が終わり、見えている行が変わらなくなるまで待つ
  async settle(from, quiet = 1000) {
    const end = Date.now() + 45000;
    let sig = null, since = Date.now();
    for (;;) {
      const rows = await this.visibleRows();
      const pending = this.traffic.reads.slice(from).some(r => !r.done);
      const now = JSON.stringify([this.traffic.reads.length, pending, rows]);
      if (now !== sig || pending || rows.some(r => !r.id)) { sig = now; since = Date.now(); }
      if (Date.now() - since >= quiet) break;
      if (Date.now() > end) throw new Error('一覧の表示が落ち着かない');
      await this.page.waitForTimeout(100);
    }
    this.assertReads(from);
  }

  // 絞り込みを1つ操作し、その操作で出た通信を返す。通信が無ければ、古い表示を読まないよう失敗させる。
  // 一度見た条件に戻すときだけ cached を付ける
  async act(fn, { cached = false } = {}) {
    this.traffic.assertTestList();
    const from = this.traffic.reads.length;
    await fn();
    const end = Date.now() + (cached ? 4000 : 12000);
    while (this.traffic.reads.length === from && Date.now() < end) await this.page.waitForTimeout(100);
    if (this.traffic.reads.length === from && !cached) throw new Error('操作の後に、Listを読む通信が出ない');
    await this.settle(from);
    this.traffic.assertTestList();
    return this.traffic.reads.slice(from);
  }
  select(name, value, opt) {
    return this.act(async () => {
      const box = this.c(name).getByRole('combobox');
      await box.click();
      await this.frame.getByRole('option', { name: value, exact: true }).click();
      await base.expect.poll(() => box.inputValue(), { message: `${name} の選択` }).toBe(value);
    }, opt);
  }
  type(name, value, opt) {
    return this.act(async () => {
      const box = this.c(name).getByRole('textbox');
      await box.click({ timeout: 5000 }).catch(async () => {
        const frame = name === 'txtTitleSearch1' ? 'TitleSearchContainer1' : 'AssigneeFilterContainer1';
        const b = await this.c(frame).boundingBox();
        throw new Error(`${name} を押せない(枠 ${frame} の高さ: ${b ? Math.round(b.height) : '不明'}px)`);
      });
      await box.fill(value);
      if (await box.inputValue() !== value) throw new Error(`${name} に入力できない`);
    }, opt);
  }
  value(name) { return this.c(name).locator('input').inputValue(); }

  // 一覧を上から下まで動かし、項番ごとに集める。画面の上からの順で返す。
  // loaded を付けると、始めに読み込まれていた行だけを見て、続きの読み込みは追わない(件数が多い表示用。設計書8.1)
  async rows({ loaded = false } = {}) {
    const win = this.frame.locator('[data-control-part="gallery-window"]').first();
    const seen = new Map();
    const size = await win.evaluate(e => { e.scrollTop = 0; return [e.clientHeight, e.scrollHeight]; });
    if (size[0] < 64) throw new Error(`一覧の枠がつぶれていて、行が見えない(高さ ${size[0]}px、中身 ${size[1]}px)`);
    await this.settle(this.traffic.reads.length, 400);
    const bottom = loaded ? await win.evaluate(e => e.scrollHeight) : Infinity;
    for (let i = 0; i < 300; i++) {
      await this.settle(this.traffic.reads.length, 400);
      for (const r of await this.visibleRows()) {
        const old = seen.get(r.id);
        if (old && (old.title !== r.title || Math.abs(old.y - r.y) > 10)) throw new Error(`項番 ${r.id} の行が、読む間に変わった`);
        if (r.y < bottom) seen.set(r.id, r);
      }
      const pos = await win.evaluate(e => { const b = e.scrollTop; e.scrollTop = b + Math.max(1, e.clientHeight - 80); return [b, e.scrollTop, e.clientHeight]; });
      if (pos[0] === pos[1] || pos[0] + pos[2] >= bottom - 1) {
        await win.evaluate(e => { e.scrollTop = 0; });
        return [...seen.values()].sort((a, b) => a.y - b.y);
      }
    }
    throw new Error('一覧の末尾まで動かせない');
  }

  // 続きを読み込ませながら、本当の末尾まで集める(大量データ用)。固定時間は待たず、画面の範囲が行で埋まるのを待つ。
  // 続きの有無は、最後の通信の結果で決める。見落としは、呼び出し側が番号のそろい方で確かめる
  async rowsToEnd() {
    const win = this.frame.locator('[data-control-part="gallery-window"]').first();
    const seen = new Map();
    const view = () => win.evaluate(e => ({ top: e.scrollTop, h: e.clientHeight, all: e.scrollHeight }));
    const move = d => win.evaluate((e, n) => { e.scrollTop += n; }, d);
    await win.evaluate(e => { e.scrollTop = 0; });
    if ((await view()).h < 64) throw new Error('一覧の枠がつぶれていて、行が見えない');
    const check = () => {
      this.traffic.assertTestList();
      const bad = this.traffic.reads.filter(r => r.failed || r.status >= 400);
      if (bad.length) throw new Error(`環境: Listを読む通信が失敗した(${bad.map(r => r.why || r.status).join(', ')})。${seen.size}件まで集めた`);
    };
    for (;;) {
      // 1. 画面の範囲がすき間なく行で埋まり、2回続けて同じになるまで待つ。前の行の文字が残っている間は、位置の食い違いで分かる
      let sig = null, rows, why = '';
      for (const end = Date.now() + 60000; ;) {
        check();
        const v = await view();
        rows = (await this.visibleRows()).filter(r => r.y < v.top + v.h && r.y > v.top - 200);
        const moved = rows.find(r => seen.has(r.id) && (seen.get(r.id).title !== r.title || Math.abs(seen.get(r.id).y - r.y) > 10));
        const gap = rows.some((r, i) => i && r.y - rows[i - 1].y > 100);
        const covered = rows.length && rows[0].y <= v.top + 20 && rows.at(-1).y + 100 >= Math.min(v.top + v.h, v.all);
        why = moved ? `項番 ${moved.id} が2か所に出ている` : gap || !covered ? '行が埋まらない' : rows.some(r => !r.id || !r.title) ? '文字の無い行がある' : '';
        const now = JSON.stringify([v.top, rows]);
        if (!why && now === sig) break;
        sig = now;
        if (Date.now() > end) throw new Error(`一覧の表示が落ち着かない(${why || '変わり続けている'})。${seen.size}件まで集めた`);
        await this.page.waitForTimeout(50);
      }
      for (const r of rows) if (!seen.has(r.id)) seen.set(r.id, r);

      // 2. 下へ動かす。下端なら、続きが読み込まれて一覧が伸びるのを待つ
      const at = await view();
      if (at.top + at.h < at.all - 1) { await move(at.h - 80); continue; }
      const last = this.traffic.reads.at(-1), result = await last.result;
      const pending = () => this.traffic.reads.some(r => !r.done);
      // 続きが無いと分かれば終わる。結果を読めないときは、伸びないことを20秒確かめてから終わる
      if (result && !result.more && !pending() && this.traffic.reads.at(-1) === last && (await view()).all === at.all) break;
      const end = Date.now() + (result ? 60000 : 20000);
      let grown = false;
      while (!grown && (Date.now() < end || pending())) {
        check();
        await move(-100); await move(100);
        await this.page.waitForTimeout(100);
        grown = (await view()).all > at.all + 1;
        if (Date.now() > end + 60000) break;
      }
      if (!grown && result?.more) throw new Error(`続きがあるのに読み込まれない。${seen.size}件まで集めた`);
      if (!grown) break;
    }
    return [...seen.values()].sort((a, b) => a.y - b.y);
  }

  // ここから詳細画面用。settle、visibleRows、rows は一覧が見えている間だけ使えるので、詳細が出ている間は使わない

  // 詳細画面の今の様子。文字が空の欄は高さが0になることがあるため、値は見えるかどうかと分けて返す
  async detail() {
    return this.frame.locator('body').evaluate(body => {
      const shown = e => !!e && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 0;
      const el = n => { const all = [...body.querySelectorAll(`[data-control-name="${n}"]`)]; return all.find(shown) || all[0]; };
      const read = n => ({ text: (el(n)?.innerText ?? '').trim(), shown: shown(el(n)) });
      const each = (names, f) => Object.fromEntries(Object.entries(names).map(([k, n]) => [k, f(n)]));
      const names = { title: 'Title', status: 'Status', priority: 'Priority', assignee: 'Assignee', due: 'DueDate', text: 'Text' };
      return {
        screen: shown(el('lblDetailHeading1')), list: shown(body.querySelector('[data-control-part="gallery-window"]')),
        message: read('lblDetailMessage1').text, body: shown(el('DetailBodyContainer1')),
        caps: each(names, n => read(`lblDetail${n}Cap1`)), values: each(names, n => read(`lblDetail${n}1`)),
      };
    });
  }

  // 詳細の読み込みが済むまで待つ。押した後に出た通信がすべて終わり、値かメッセージが出て、変わらなくなったら済んだとみなす
  async detailSettled(from, quiet = 500) {
    const end = Date.now() + 45000;
    let sig = null, since = Date.now();
    for (;;) {
      const d = await this.detail(), reads = this.traffic.reads.slice(from);
      const why = !d.screen ? '詳細画面が出ない'
        : d.message.startsWith('読み込んでいます') ? '読み込み中のまま'
        : !reads.length ? 'Listを読む通信が出ない'
        : reads.some(r => !r.done) ? 'Listを読む通信が終わらない'
        : !d.body && !d.message ? '値もメッセージも出ない'
        : d.body && !d.values.title.text ? '作業内容の値が出ない' : '';
      const now = JSON.stringify([reads.length, d]);
      if (why || now !== sig) { sig = now; since = Date.now(); }
      if (!why && Date.now() - since >= quiet) return d;
      if (Date.now() > end) throw new Error(`詳細の表示が済まない(${why || '変わり続けている'})`);
      await this.page.waitForTimeout(100);
    }
  }

  listScroll() { return this.frame.locator('[data-control-part="gallery-window"]').first().evaluate(e => Math.round(e.scrollTop)); }

  // 一覧の行(rows() の1件)を押して、詳細を開く。failing は、IDで絞った読み取りをわざと失敗させているときだけ付ける。
  // その場合、通信の失敗は呼び出し側が確かめる
  async openDetail(row, { failing = false } = {}) {
    this.traffic.assertTestList();
    if (!await this.c('btnTaskOpen1').count()) throw new Error('BLOCKED: btnTaskOpen1 が無い。今回の版が公開されていない');
    await this.frame.locator('[data-control-part="gallery-window"]').first().evaluate((e, y) => {
      if (y < e.scrollTop || y + 64 > e.scrollTop + e.clientHeight) e.scrollTop = Math.max(0, y - 80);
    }, row.y);
    await this.settle(this.traffic.reads.length, 400);
    const scroll = await this.listScroll(), from = this.traffic.reads.length;
    await this.c('btnTaskOpen1').getByRole('button', { name: `詳細を開く: ${row.title}`, exact: true }).click();
    const detail = await this.detailSettled(from);
    if (!failing) this.assertReads(from);
    this.traffic.assertTestList();
    return { detail, reads: this.traffic.reads.slice(from), scroll };
  }

  // 「一覧へ戻る」を押し、一覧の行が出て落ち着くまで待つ。行が1件以上ある絞り込みで使う
  async backToList() {
    const from = this.traffic.reads.length;
    await this.c('btnDetailBack1').getByRole('button').click();
    await base.expect.poll(async () => { const d = await this.detail(); return d.list && !d.screen; },
      { message: '一覧へ戻る', timeout: 15000 }).toBe(true);
    await base.expect.poll(async () => (await this.visibleRows()).length, { message: '戻った一覧の行の数', timeout: 30000 }).toBeGreaterThan(0);
    await this.settle(from);
    this.traffic.assertTestList();
  }

  // IDで絞った読み取りだけに、エラー応答を返す。通信はListに届かない。使い終わったら必ず stop() を呼ぶ。
  // 400 にするのは、切断や500番台だと、アプリが自動で送り直すおそれがあるため
  async failIdReads() {
    let hits = 0;
    const match = u => /\/(apim|datasets|invoke)(\/|$)/i.test(u.pathname);
    const handler = route => {
      if (!isIdRead(route.request())) return route.fallback();
      hits++;
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ status: 400, message: 'E2E intended failure' }) });
    };
    await this.page.route(match, handler);
    return { count: () => hits, stop: () => this.page.unroute(match, handler) };
  }

  // IDで絞った読み取りを、release() まで止めておく。読み込み中の画面を見るため。中身は変えない
  async holdIdReads() {
    let hits = 0, release;
    const gate = new Promise(r => { release = r; });
    const match = u => /\/(apim|datasets|invoke)(\/|$)/i.test(u.pathname);
    const handler = async route => {
      if (isIdRead(route.request())) { hits++; await gate; }
      return route.fallback();
    };
    await this.page.route(match, handler);
    return { count: () => hits, release, stop: async () => { release(); await this.page.unroute(match, handler); } };
  }

  // 詳細の値の枠が見えている間の作業内容を、画面の描き直しのたびに記録する。一瞬だけ出た値も見つけるため
  async watchTitles() {
    const body = this.frame.locator('body');
    await body.evaluate(b => {
      const win = b.ownerDocument.defaultView, seen = win.__e2eTitles = [];
      const see = () => {
        if (win.__e2eTitles !== seen) return;
        for (const e of b.querySelectorAll('[data-control-name="lblDetailTitle1"]')) {
          const t = e.innerText.trim();
          if (t && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().height > 0 && seen.at(-1) !== t) seen.push(t);
        }
        win.requestAnimationFrame(see);
      };
      see();
    });
    return () => body.evaluate(b => { const win = b.ownerDocument.defaultView, s = win.__e2eTitles; win.__e2eTitles = null; return s; });
  }

  // 見えている行のうち、押す部分が行の枠と1px以上ずれているもの
  async rowsNotCovered() {
    return this.frame.locator('[data-control-part="gallery-window"]').first().evaluate(win => {
      const box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const all = n => [...win.querySelectorAll(`[data-control-name="${n}"]`)].filter(e => e.getClientRects().length);
      const rows = all('TaskRowContainer1').map(box), buttons = all('btnTaskOpen1').map(e => box(e.querySelector('button')));
      const bad = rows.filter(r => !buttons.some(b => b.every((v, i) => Math.abs(v - r[i]) <= 1)));
      return { rows: rows.length, bad: bad.map(r => r.map(Math.round).join(',')) };
    });
  }
}

const titles = rows => rows.map(r => r.title).sort();
const find = (rows, key) => {
  const hit = rows.filter(r => r.title === T[key]);
  if (hit.length !== 1) throw new Error(`${key} の行が1件ではない(${hit.length}件)`);
  return hit[0];
};
const color = row => {
  if (row.colors.length !== 1) throw new Error(`背景色を1つに決められない(${row.colors.length}色)`);
  return row.colors[0];
};

// 基準日(T2の期限)が今日か。違えば不具合ではなく、データの入れ直しが要る。作業内容「[一覧]」で絞った状態で返る
async function requireBaseDate(app) {
  await app.type('txtTitleSearch1', '[一覧]');
  const rows = await app.rows();
  const due = k => (rows.find(r => r.title === T[k]) || {}).due;
  const day = due('T2'), today = todayJst();
  if (!/^\d{4}-\d\d-\d\d$/.test(day || '')) throw new Error('データの確認が必要: T2の期限を読めない');
  if (day !== today || due('T1') !== addDays(day, -1) || due('T3') !== addDays(day, 1)) {
    throw new Error(`データの入れ直しが必要: 今日は ${today}、T1〜T3の期限は ${due('T1')} / ${day} / ${due('T3')}`);
  }
  return day;
}
const requireSameDay = day => { if (todayJst() !== day) throw new Error('データの入れ直しが必要: テスト中に日付が変わった'); };

const test = base.test.extend({
  // Power Appsの画面部品の置き場所だけを、IPv4でつなぐ。2026-12-31、このPCではIPv6の接続が何度も切れたため(IPv4では失敗0件)。PCの設定は変えない
  launchOptions: [async ({ launchOptions }, use) => {
    const host = 'content.powerapps.com';
    const found = await require('dns').promises.lookup(host, { family: 4 }).catch(e => {
      console.log(`記録 IPv4に固定せずに続ける: ${host} の名前解決に失敗した(${e.code})`);
      return null;
    });
    await use(found ? { ...launchOptions, args: [...(launchOptions.args || []), `--host-resolver-rules=MAP ${host} ${found.address}`] } : launchOptions);
  }, { scope: 'worker' }],
  app: async ({ page }, use) => {
    // 状態のファイルが無いときは、中身に触れずに理由を示して止める
    if (!fs.existsSync(STATE)) throw new Error('BLOCKED: サインイン状態のファイルが無い。npm run login が必要');
    const app = new App(page);
    await app.open();
    await use(app);
    app.traffic.assertTestList();
  },
});

module.exports = { test, expect: base.expect, OPEN, CLOSED, T, PINK, WHITE, titles, find, color, requireBaseDate, requireSameDay };
