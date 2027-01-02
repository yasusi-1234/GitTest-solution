// AC-30: スクロールバーを出した幅1366×768で、行の右端が隠れないか。読むだけで、書き込みはすべて止める。
// テスト用のブラウザは既定でスクロールバーを隠すため、このファイルだけ、その指定を外して動かす
const { test, expect } = require('./lib/edit');
const { LIST } = require('./lib/app');

test.use({
  viewport: { width: 1366, height: 768 },
  // 関数で書くのは、lib/app.js の launchOptions(IPv4の指定)を残したまま足すため
  launchOptions: [async ({ launchOptions }, use) => { await use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] }); }, { scope: 'worker' }],
});

test('edit AC-30 行の枠線と青い枠の右端が、スクロールバーに隠れない', async ({ app }) => {
  const list = app.frame.locator(LIST).first();
  const size = await list.evaluate(win => {
    const left = win.getBoundingClientRect().left + win.clientLeft;
    return {
      bar: win.offsetWidth - win.clientWidth - win.clientLeft * 2, right: left + win.clientWidth,
      rows: [...win.querySelectorAll('[data-control-name="TaskRowContainer1"]')].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().right),
    };
  });
  expect(size.bar, '確かめられない: スクロールバーが出ていない(幅)').toBeGreaterThan(0);
  expect(size.rows.length, '見えている行の数').toBeGreaterThan(0);
  console.log(`記録 AC-30: スクロールバー ${size.bar}px、見える右端 ${Math.round(size.right)}px、行の右端 ${Math.round(Math.max(...size.rows))}px`);
  expect.soft(Math.max(...size.rows), '行の枠線の右端').toBeLessThanOrEqual(size.right);

  // キーボードで次の行へ移り、青い枠を出す
  await app.c('btnTaskOpen1').getByRole('button').first().focus();
  await app.page.keyboard.press('Tab');
  const ring = () => list.evaluate(win => {
    const box = win.ownerDocument.activeElement?.closest('[data-control-name="btnTaskOpen1"]');
    if (!box) return null;
    const blue = c => c.replace(/\s/g, '').includes('rgb(0,120,212)'), rights = [];
    for (const e of [box, ...box.querySelectorAll('*')]) {
      const s = getComputedStyle(e), r = e.getBoundingClientRect().right;
      if (blue(s.borderRightColor) && parseFloat(s.borderRightWidth) > 0 && s.borderRightStyle !== 'none') rights.push(r);
      if (blue(s.outlineColor) && parseFloat(s.outlineWidth) > 0 && s.outlineStyle !== 'none') rights.push(r + parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset));
    }
    return rights.length ? Math.max(...rights) : null;
  });
  await expect.poll(ring, { message: '選んだ行に青い枠が出る' }).not.toBeNull();
  const right = await ring();
  console.log(`記録 AC-30: 青い枠の右端 ${Math.round(right)}px`);
  expect.soft(right, '青い枠の右端').toBeLessThanOrEqual(size.right);
});
