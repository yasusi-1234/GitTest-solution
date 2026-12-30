const os = require('os'), path = require('path');
module.exports = {
  APP: 'https://apps.powerapps.com/play/e/0db1f4ed-2637-ebe6-b892-29f7067990b2/a/f4939ca5-63fb-440e-9f50-5e070e0a5a88',
  STATE: process.env.E2E_STORAGE_STATE || path.join(os.homedir(), '.playwright-auth', 'gittest', 'state.json'),
  // docs/team-workflow.md「環境」の検証役。全体の一致で比べる
  TEST_SITE: 'https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou',
  TEST_LIST: '4aa02815-5546-44bf-80dc-b8b39680c3e1',
  // 条件が通信のどこに入るか: 'url' | 'header'。probe.spec.js で確かめた値だけを入れる(2026-12-30に url と確認)。
  // null の間、AC-16 は必ず失敗する(推測で合格にしない)
  CONDITION_SOURCE: 'url',
};
