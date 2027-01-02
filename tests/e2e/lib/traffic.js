// Listへの通信を見張る。値(メールアドレス、認証)は、記録にも例外の文にも出さない
const { TEST_SITE, TEST_LIST } = require('./env');

const decodeAll = s => {
  let v = s;
  for (let i = 0; i < 5 && /%[0-9a-f]{2}/i.test(v); i++) {
    try { v = decodeURIComponent(v); } catch { break; }
  }
  return v;
};
// 文字列の値を伏せ、列と演算の形だけを残す
const maskValues = s => String(s)
  .replace(/'(?:[^']|'')*'/g, "'…'")
  .replace(/[\w.+-]+@[\w.-]+/g, '<mail>');

const PATH = /\/datasets\/([^/?\s"]+)\/tables\/([^/?\s"]+)(\/items)?(?:\?([^\s"]*))?/g;

function parse(source, text) {
  const out = [];
  for (const m of text.matchAll(PATH)) {
    const params = {};
    if (m[3] && m[4]) {
      for (const [k, v] of new URLSearchParams(m[4])) params[decodeAll(k)] = decodeAll(v);
    }
    out.push({ source, site: decodeAll(m[1]), list: decodeAll(m[2]).toLowerCase(), items: !!m[3], params });
  }
  return out;
}

// IDの一致だけで絞った読み取りなら、そのID。ほかの条件が混ざるもの、条件の無いものは null
const idOf = found => {
  for (const f of found) {
    const m = f.items && /^\(*\s*ID\s+eq\s+(\d+)(?:\.0+)?\s*\)*$/i.exec((f.params.$filter || '').trim());
    if (m) return m[1];
  }
  return null;
};
// 送る前の通信が、IDで絞った読み取りか(AC-5で、それだけを失敗させるため)
const isIdRead = r => {
  const h = r.headers();
  if (r.method() === 'OPTIONS' || (h['x-ms-request-method'] || r.method()).toUpperCase() !== 'GET') return false;
  return idOf([...parse('url', r.url()), ...parse('header', h['x-ms-request-url'] || '')]) !== null;
};

class Traffic {
  constructor(page) {
    this.reads = [];     // Listのタスクを読む通信
    this.targets = [];   // 見えた接続先のすべて
    this.wrote = false;
    this.guard = null;   // 書き込むテストだけが付ける見張り(lib/guard.js)。無ければ、書き込みを一切許さない
    this.byRequest = new Map();
    page.on('request', r => this.onRequest(r));
    page.on('response', r => { const e = this.byRequest.get(r.request()); if (!e) return;
      e.status = r.status();
      // 件数と、続きがあるかだけを残す。中身は残さない。読めなければ null
      e.result = r.json().then(j => (Array.isArray(j?.value) ? { count: j.value.length, more: !!(j['@odata.nextLink'] || j['odata.nextLink'] || j.nextLink) } : null), () => null);
    });
    page.on('requestfinished', r => { const e = this.byRequest.get(r); if (e) e.done = true; });
    page.on('requestfailed', r => { const e = this.byRequest.get(r); if (e) { e.done = true; e.failed = true; e.why = r.failure()?.errorText; } });
  }
  onRequest(r) {
    if (r.method() === 'OPTIONS') return;
    const h = r.headers();
    // 本文は見ない。利用状況を送る別の通信が、過去の問い合わせの写しを本文に持つため
    const found = [
      ...parse('url', r.url()),
      ...parse('header', h['x-ms-request-url'] || ''),
    ];
    if (!found.length) return;
    this.targets.push(...found.map(f => ({ site: f.site, list: f.list })));
    const items = found.filter(f => f.items);
    if (!items.length) return;
    const method = (h['x-ms-request-method'] || r.method()).toUpperCase();
    if (method !== 'GET' && this.guard) { this.guard.observed(r); return; }
    if (method !== 'GET') this.wrote = true;
    const entry = { found: items, done: false, failed: false, status: 0, result: null, next: items.some(f => Object.keys(f.params).some(k => /skip/i.test(k))) };
    this.byRequest.set(r, entry);
    this.reads.push(entry);
  }
  // 検証役のサイトとListだけにつながっているか。違えば操作の前に止める
  assertTestList() {
    if (this.wrote) throw new Error('停止: Listに書き込む通信があった');
    if (this.guard) this.guard.assertClean();
    this.assertTarget();
  }
  assertTarget() {
    if (!this.reads.length) throw new Error('停止: Listを読む通信が見えず、接続先を確かめられない');
    const bad = this.targets.filter(t => t.site !== TEST_SITE || t.list !== TEST_LIST);
    if (bad.length) {
      const site = bad.some(t => t.site !== TEST_SITE), list = bad.some(t => t.list !== TEST_LIST);
      throw new Error(`停止: 接続先が検証役と一致しない(サイト: ${site ? '不一致' : '一致'}、List: ${list ? '不一致' : '一致'})`);
    }
  }
}
module.exports = { Traffic, maskValues, idOf, isIdRead, parse };
