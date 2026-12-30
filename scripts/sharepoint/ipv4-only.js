// このスクリプトの通信だけをIPv4にする。2026-12-30、SharePointへのIPv6の接続が毎回切れたため。PCの設定は変えない。
const dns = require('dns');
const lookup = dns.lookup, lookupP = dns.promises.lookup;
const v4 = o => ({ ...(typeof o === 'object' ? o : {}), family: 4 });
dns.lookup = (h, o, cb) => typeof o === 'function' ? lookup(h, { family: 4 }, o) : lookup(h, v4(o), cb);
dns.promises.lookup = (h, o) => lookupP(h, v4(o));
