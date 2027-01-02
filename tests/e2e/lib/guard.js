// Listへの書き込みの見張り(段階Bのテスト用)。通信を送る前に調べ、許すもの以外はListに届く前に止める。
// 許すのは3つだけ: 作業内容がこのテストの目印([E2E] 年月日時分秒 条件の番号)で始まる登録(上限の件数まで)と、
// このテストが登録して控えた項番への更新、削除。判断できない書き込みは、すべて止める。
// 中身の値(名前、メールアドレス)は、記録にも例外の文にも出さない
const { TEST_SITE, TEST_LIST } = require('./env');
const { parse } = require('./traffic');

const json = s => { try { return JSON.parse(s); } catch { return null; } };
const lower = s => (typeof s === 'string' ? s.trim().toLowerCase() : s);

class WriteGuard {
  // max: 登録してよい件数。0なら書き込みをすべて止める
  constructor(tag, max = 0) {
    if (max > 0 && process.env.E2E_WRITE !== '1') throw new Error('停止: 書き込みの承認(E2E_WRITE=1)が無い');
    if (!/^\[E2E\] \d{14} /.test(tag)) throw new Error('停止: 目印の形が違う');
    this.tag = tag;
    this.max = max;
    this.self = null;          // 自分のサインイン名(小文字)。担当者がこれ以外の書き込みは止める
    this.failing = false;      // true の間、許される書き込みにも、送らずにエラー応答を返す(AC-18)
    this.cleaning = false;     // 片付けの間だけ true。前の違反で片付けが止まらないようにする。見張りは続ける
    this.apps = [];            // 接続先を確かめる相手
    this.tasks = new Map();    // 控えた項番 → 消したか
    this.count = { create: 0, update: 0, delete: 0, failed: 0 }; // 送った数と、わざと失敗させた数
    this.violations = [];
    this.pending = new Set();
    this.handled = new WeakSet();
    this.seen = [];
  }
  get attempts() { return this.count.create + this.count.update + this.count.delete + this.count.failed + this.violations.length; }
  get ids() { return [...this.tasks.keys()]; }
  get left() { return [...this.tasks].filter(([, gone]) => !gone).map(([id]) => id); }
  // 登録を送った数より、消したと分かった数が少ない
  get mayRemain() { return this.count.create > [...this.tasks.values()].filter(Boolean).length; }

  async install(context) {
    // 見落とさないよう、画面の部品のファイル以外は、すべての通信を調べる
    await context.route(u => !/\.(js|css|map|png|svg|gif|jpe?g|ico|woff2?|ttf)$/i.test(u.pathname), route => this.handle(route));
  }

  // Listへの書き込みなら、その内容。読み取りと、ほかの相手への通信は null
  static read(r) {
    const h = r.headers(), method = (h['x-http-method'] || h['x-http-method-override'] || h['x-ms-request-method'] || r.method()).toUpperCase();
    if (r.method() === 'OPTIONS' || method === 'GET' || method === 'HEAD') return null;
    const places = [r.url(), h['x-ms-request-url'] || ''];
    if (places.some(p => /\$batch/i.test(p)) && /datasets|sharepoint/i.test(places.join(' ') + (r.postData() || ''))) return { method, batch: true, targets: [], paths: [] };
    const at = places.filter(p => /\/datasets\//i.test(p));
    if (!at.length) return null;
    return {
      method, targets: at.flatMap(p => parse('', p)), places: at.length,
      paths: at.map(p => (/\/tables\/[^/?]+\/items(?:\/(\d+))?\/?(?:\?|$)/i.exec(p) || [null, null])),
      body: json(r.postData() || ''),
    };
  }

  // 許すなら { kind, id }、許さないなら { why }
  judge(w) {
    if (!this.max) return { why: '書き込みを許していないテスト' };
    if (w.batch) return { why: 'まとめて送る通信で、中身を確かめられない' };
    if (!this.apps.length) return { why: '接続先を確かめていない' };
    try { for (const a of this.apps) a.traffic.assertTarget(); } catch { return { why: '接続先が検証役と確かめられない' }; }
    if (w.targets.length !== w.places || w.targets.some(t => t.site !== TEST_SITE || t.list !== TEST_LIST)) return { why: '書き込み先が検証役のListではない' };
    if (w.paths.some(p => p[0] === null) || new Set(w.paths.map(p => p[1])).size !== 1) return { why: 'タスク以外への書き込み' };
    const id = w.paths[0][1], b = w.body;
    const mine = () => (typeof b.Title === 'string' && b.Title.startsWith(this.tag) ? null : '作業内容が、このテストの目印で始まらない');
    const owner = () => (this.self && lower(b.AssigneeEmail) === this.self ? null : '担当者が自分と確かめられない');
    if (w.method === 'POST' && id === undefined) {
      if (!b || typeof b !== 'object' || Array.isArray(b)) return { why: '登録の中身を読めない' };
      const why = mine() || owner() || (this.count.create >= this.max ? `登録が上限(${this.max}件)を超える` : null);
      return why ? { why } : { kind: 'create' };
    }
    if (id === undefined || !this.tasks.has(id)) return { why: 'このテストが登録していないタスクへの書き込み' };
    if (w.method === 'DELETE') return { kind: 'delete', id };
    if (w.method === 'PATCH' || w.method === 'PUT') {
      if (!b || typeof b !== 'object' || Array.isArray(b)) return { why: '更新の中身を読めない' };
      const why = ('Title' in b || w.method === 'PUT' ? mine() : null) || ('AssigneeEmail' in b || w.method === 'PUT' ? owner() : null);
      return why ? { why } : { kind: 'update', id };
    }
    return { why: '許していない種類の書き込み' };
  }

  async handle(route) {
    const r = route.request();
    let w;
    try { w = WriteGuard.read(r); } catch { w = { method: '不明', batch: true }; }
    if (!w) return route.fallback();
    this.handled.add(r);
    // 登録の応答から項番を控え終える前に、そのタスクへの更新や削除が出ても、正しく判断できるようにする
    if (w.method !== 'POST') await this.idle();
    const d = this.judge(w);
    if (d.why) {
      this.violations.push(`${w.method}: ${d.why}`);
      return route.abort('blockedbyclient');
    }
    if (this.failing) {
      this.count.failed++;
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ status: 400, message: 'E2E intended failure' }) });
    }
    this.count[d.kind]++;
    const done = this.record(r, d).finally(() => this.pending.delete(done));
    this.pending.add(done);
    return route.fallback();
  }
  async record(r, { kind, id }) {
    try {
      const res = await r.response();
      if (!res?.ok()) return;
      if (kind === 'delete') this.tasks.set(id, true);
      if (kind !== 'create') return;
      const j = await res.json(), got = j?.ID ?? j?.Id ?? j?.ItemInternalId;
      if (/^\d+$/.test(String(got))) this.tasks.set(String(got), false);
    } catch { /* 項番が分からないときは、片付けのときに目印で探す */ }
  }
  // 登録と削除の応答を受け取り終えるまで待つ
  async idle(ms = 30000) {
    let t;
    await Promise.race([Promise.all([...this.pending]), new Promise(r => { t = setTimeout(r, ms); })]);
    clearTimeout(t);
  }
  // 項番を読めなかった登録を、一覧で見つけて控える。目印は、テストごとに違う
  adopt(id, title) {
    if (!this.count.create || !title.startsWith(this.tag) || !/^\d+$/.test(id)) throw new Error('停止: このテストが登録したタスクと確かめられない');
    if (!this.tasks.has(id)) this.tasks.set(id, false);
  }

  // ページが出した書き込み。見張りを通っていないものがあれば、止められていないので違反とする
  observed(r) { this.seen.push([r, Date.now()]); }
  assertClean() {
    if (this.cleaning) return;
    if (this.seen.some(([r, t]) => Date.now() - t > 2000 && !this.handled.has(r))) throw new Error('停止: 見張りを通らない書き込みがあった。Listを確かめる必要がある');
    if (this.violations.length) throw new Error(`停止: 許していない書き込みを止めた(${this.violations.join(' / ')})`);
  }
}
module.exports = { WriteGuard };
