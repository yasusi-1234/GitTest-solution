// 合否を決めない調査。PROBE=1 のときだけ動く。条件が通信のどこに入るかを、値を伏せて表示する
const { test } = require('./lib/app');
const { maskValues } = require('./lib/traffic');

test.skip(process.env.PROBE !== '1', 'PROBE=1 のときだけ');
test('調査 条件が入る場所(優先度: 高)', async ({ app }) => {
  const reads = await app.select('ddPriorityFilter1', '高');
  for (const r of reads) for (const f of r.found) {
    console.log(`場所=${f.source} 項目=${Object.keys(f.params).join(',')} filter=${maskValues(f.params.$filter ?? 'なし')} orderby=${f.params.$orderby ?? 'なし'} 優先度の条件=${/Priority.*'高'/.test(f.params.$filter || '')}`);
  }
  // 同じ条件に戻したときも通信が出るか(出なければ、前に読んだ結果が使われる)
  console.log('戻したときの通信', (await app.select('ddPriorityFilter1', 'すべて', { cached: true })).length);
});
