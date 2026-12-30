# 理由が不明な点と食い違い

- 基準コミット: `dadada4eee545d05ef559fb939dd74be78557dc8`
- この資料はソースから読み取った現状であり、正式な仕様ではない。
- 「回答」はユーザーに確認した内容で、ソースから読み取った事実ではない。「不明な点」と「推測」は、確認前の記述をそのまま残している。
- 影響の大きい順に並べている。設計は `docs/current-design.md`、動きは `docs/current-flow.md` を参照。
- `msapp内` は `src/CanvasApps/cr059__17099_DocumentUri.msapp` を展開した中身を指す。

### Q-1: アプリの接続先が、環境変数とコミットの説明が示す本番Listと違う

- 種類: 食い違い
- 状態: 確認済み
- 回答(2026-12-30に変更、ユーザー): 本番役は jouhousystem の既存の「タスク一覧」、検証役は「情報システム部【検証用】」サイト(`https://yasutake1.sharepoint.com/sites/jouhoushisutemu_kensyou`)のList(2026-12-30に作成)。環境変数で切り替える(2026-12-30に実施済み)。下の「事実」は変更前の内容。以前の既定値とコミットの説明にある keieikikaku は、この検証では使わない。
- 事実:
  - アプリのデータソース `タスク一覧` は、サイト `https://yasutake1.sharepoint.com/sites/jouhousystem`、List `39d719be-e800-47b2-9e48-f24dc9fd128a` を直接指している。
  - 環境変数の既定値は、サイト `https://yasutake1.sharepoint.com/sites/keieikikaku`、List `d10869f7-2135-47b3-b63c-48af42941d4c` で、どちらもアプリの接続先と違う。
  - コミット `1141e3c` は「検証用List」から「本番サイト(keieikikaku)の「タスク一覧」List」へ環境変数経由で切り替え、参照名が `SharePoint List（タスク一覧）` に変わったと説明している。
  - 後のコミット `9635026` は逆に、`SharePoint List（タスク一覧）` を旧名、`タスク一覧` を「環境変数経由の本番Listへの切替(1141e3c)後の正しい参照名」と説明している。現在の参照名は `タスク一覧` である。
- 根拠:
  - アプリ側: msapp内 `References/DataSources.json` の `タスク一覧` の `DatasetName` と `TableName`、`src/CanvasApps/cr059__17099.meta.xml` の `ConnectionReferences`
  - 環境変数側: `src/environmentvariabledefinitions/ppt_SharePointURL/environmentvariabledefinition.xml` と `ppt_SharePointList/environmentvariabledefinition.xml` の `defaultvalue`
  - 経緯: コミット `1141e3c`、`9635026` の説明
- 不明な点: 現在の接続先(jouhousystem)が意図したものか、切り替えが失われた結果か。
- 推測: 切り替えが意図せず元に戻った可能性がある。理由は、`9635026` に「Studio UIでのフロー追加作業時に意図せず削除されていた」優先度フィルター、列見出し行、項番列を復元したとあり、同じときに接続先も古い状態へ戻ったと考えると、参照名が `タスク一覧` に戻っていることと合うため。また、`SharePoint List（タスク一覧）` は環境変数 `ppt_SharePointList` の表示名と同じで、`1141e3c` の時点では環境変数経由だったと考えられる。
- 改修への影響: (変更前)開発者環境のアプリは本番役のListに直接つながっていたため、登録や削除を試すと本番役のデータが変わる。YAMLには接続先が出ないため、`canvas-src/` だけを見ても気づけない。逆に、確認せず接続先を変えると、利用者に見えるデータが変わる。
- 確認相手への質問: なし(回答済み)

### Q-2: デプロイされるのは `src/` だが、日常の編集手順は `canvas-src/` しか更新しない

- 種類: 食い違い
- 状態: 未確認
- 事実:
  - デプロイは `src` フォルダをpackしてimportする。アプリの実体は `src/CanvasApps/cr059__17099_DocumentUri.msapp` である。
  - 編集手順のSkillは `canvas-src/Src/*.pa.yaml` を「ソースの正」とし、コミット対象を「基本的に `canvas-src/Src/` 配下のみ」としている。`src/` の更新は「本Skillの範囲外」である。
  - `.gitignore` のコメントは「ソースの真実は src/ と canvas-src/Src/*.pa.yaml 側」としている。
  - `canvas-src/` と `src/` の一致を確かめる処理は、デプロイのworkflowに無い。
  - 基準コミットの時点では、両者のYAMLに動作に関わる違いは無い。
  - 過去には、export/unpackをしたコミットに `.msapp` の変更が含まれていないことがあった。`941aeed`、`9602777`、`1141e3c` で画面のYAMLが変わった後、`73eae55` はsolution export/unpackで取り込んだと説明し、`cr059__17099.meta.xml` も変えているが、変更ファイルに `.msapp` は無い。`.msapp` が変わったのは `dadada4` で、変更前のサイズは最初のコミット `5727a3e` と同じ34128バイトである。
- 根拠: `.github/workflows/deploy-solution.yml` の `solution-folder: src`、`.claude/skills/canvas-edit-sync-commit/SKILL.md` のルール3・Phase 5・「注意（スコープ外）」、`.gitignore`、コミット `5727a3e`・`73eae55`・`dadada4` の説明と変更ファイル
- 不明な点: アプリを編集した後、誰がいつ `pac solution export` / `unpack` で `src/` を更新する運用なのか。`73eae55` で `.msapp` が変わらなかった理由。
- 推測: 必要なときに手作業で更新する運用。理由は、`9602777` から `9635026` までの画面変更のコミットは `canvas-src/` だけを変え、`dadada4` でまとめて `src/` を最新化しているため。
- 改修への影響: `canvas-src/` だけをコミットしてデプロイすると、デプロイ先に変更が届かない。export/unpackをしても `.msapp` が変わっていなければ、同じことが起きる。推測: `flow-create-via-solution` の手順もソリューション一式をimportするため、`src/` が古いまま実行すると、環境側のアプリが古い内容に戻る可能性がある。
- 確認相手への質問: リポジトリの管理者へ。画面を編集したら、毎回 `src/` もexport/unpackして同じコミットまたは直後のコミットに含める、という運用でよいですか。

### Q-3: デプロイ先の環境と、Managedを選んだときの扱いが分からない

- 種類: 理由不明
- 状態: 一部確認済み
- 回答(2026-12-29、ユーザー): デプロイ先は、編集用の開発者環境とは別の環境。環境名と、`Managed` を使うかどうかは未確認。
- 事実:
  - デプロイ先は GitHub の変数 `PP_ENVIRONMENT_URL` で決まり、値はリポジトリに無い。コメントに例として `https://orgf210b86a.crm7.dynamics.com` があるだけである。
  - 手動実行時に `Unmanaged`(既定)と `Managed` を選べる。`src/` のソリューションは `<Managed>0</Managed>` で、Skillのunpack手順も `--packagetype Unmanaged` である。
  - importの手順に、環境ごとの接続や環境変数の値を渡す設定は無い。
- 根拠: `.github/workflows/deploy-solution.yml` の `env`、`packagetype`、`ソリューションを import`、`src/Other/Solution.xml` の `Managed`、`.claude/skills/flow-create-via-solution/SKILL.md` の⑤
- 不明な点: デプロイ先が編集用の開発者環境と同じか別か。`Managed` での実行が実際に成功するか。
- 推測: `Managed` のpackは失敗するか、期待どおりにならない可能性がある。理由は、packする元がUnmanagedとして展開されたものだけのため。
- 改修への影響: 編集用の環境と同じなら、デプロイは編集中のアプリを上書きする(`force-overwrite: true`)。別の環境なら、Q-1の直接指定された接続先がそのまま持ち込まれる。
- 確認相手への質問: リポジトリの管理者へ。`PP_ENVIRONMENT_URL` はどの環境を指していますか。このworkflowを実行したことはありますか。`Managed` は使う予定がありますか。

### Q-4: 環境変数2つがどこからも使われず、ソリューションの構成にも載っていない

- 種類: 未使用・作りかけ
- 状態: 確認済み
- 回答(2026-12-29、ユーザー): 2つの環境変数は、検証役と本番役のListの切り替えに使うため残す。(Q-1の回答による)
- 事実:
  - `ppt_SharePointURL` と `ppt_SharePointList` は定義だけがあり、アプリの接続情報、アプリの式、フローのどこからも参照されていない。
  - `src/Other/Solution.xml` の `RootComponents` にあるのは、フロー(`type="29"`)とアプリ(`type="300"`)だけである。
  - コミット `73eae55` は、これらを「これまで環境にのみ存在しコミットされていなかった環境変数定義」として取り込んだと説明している。
- 根拠: `src/environmentvariabledefinitions/`、`src/Other/Solution.xml` の `RootComponents`、`src/CanvasApps/cr059__17099.meta.xml` の `ConnectionReferences`、msapp内 `References/DataSources.json`、`src/Workflows/TestEchoFlow-FE8FE6DB-C3EA-4F77-8121-EC7F629EE7F7.json`(いずれにも変数名なし)
- 不明な点: 今後使う予定か、不要になったものか。`RootComponents` に無い状態でpack/importしたとき、環境変数が反映されるか。
- 推測: Q-1の切り替えで使うために作られ、アプリの接続が戻ったために使われなくなった。
- 改修への影響: 環境変数の値を変えても、アプリの接続先は変わらない。不要と見なして消すと、Q-1の切り替えに必要な定義を失う。
- 確認相手への質問: アプリ所有者へ。この2つの環境変数は、接続先の切り替えに使う前提で残しますか。

### Q-5: フロー呼び出しが、入力欄のあるフローに値を渡していない

- 種類: 未使用・作りかけ
- 状態: 確認済み
- 回答(2026-12-29、ユーザー): 接続確認だけの仮機能ではなく、値を渡す機能に育てる。渡す値と業務上の目的は未確認。
- 事実:
  - フロー `TestEchoFlow` は任意の文字列入力 `text_1`(表示名「入力テキスト」)を受け取り、`テスト受信: ` に続けて返す。
  - アプリは `TestEchoFlow.Run()` と引数なしで呼んでいる。画面に入力欄は無い。
  - `Button1` の表示文字は既定値の `"ボタン"` のままである。
  - コミット `73eae55` はこのフローを「テスト用クラウドフロー」と説明し、`9635026` は「TestEchoFlow呼び出しボタンを追加」と説明している。
- 根拠: `canvas-src/Src/Screen1.pa.yaml` の `Button1.OnSelect`、msapp内 `Controls/4.json` の `Button1` の `Text`、`src/Workflows/TestEchoFlow-FE8FE6DB-C3EA-4F77-8121-EC7F629EE7F7.json` の `triggers.manual.inputs.schema` と `actions.Compose.inputs`
- 不明な点: 接続確認だけのための仮の機能か、値を渡す機能の途中か。
- 推測: 接続確認用の仮の機能。理由は、名前とコミットの説明が「テスト」で、ボタンの文字も既定のままのため。
- 改修への影響: 業務機能だと思って残すか、テスト用だと思って消すかの判断を誤る。フローはアプリの依存先として登録されている(`cr059__17099.meta.xml` の `CdsDependencies`)ため、フローだけを消すとアプリの呼び出しが壊れる。
- 確認相手への質問: アプリ所有者へ。フッターのボタンと `TestEchoFlow` は、テストが済んだら削除するものですか。それとも値を渡す機能に育てる予定ですか。

### Q-6: 優先度フィルターの選択肢が画面に直接書かれている

- 種類: 理由不明
- 状態: 未確認
- 事実:
  - `ddPriorityFilter1.Items` は `すべて`、`高`、`中`、`低` の固定の表である。
  - 絞り込みは、Listの選択肢列 `Priority` の `Value` との完全一致で行う。
  - Listの `Priority` の選択肢は接続先から動的に取得する定義で、値の一覧はソースに無い。
- 根拠: `canvas-src/Src/Screen1.pa.yaml` の `ddPriorityFilter1.Items` と `TaskGallery1.Items`、msapp内 `References/DataSources.json` の `Priority` の `x-ms-dynamic-values`
- 不明な点: List側の実際の選択肢が `高`、`中`、`低` と一致しているか。固定にした理由。
- 推測: なし
- 改修への影響: List側の選択肢を変えたり、Q-1で接続先を変えたりすると、フィルターに出ない優先度や、選んでも0件になる項目ができうる。
- 確認相手への質問: Listの管理者へ。`優先度` 列の選択肢は `高`、`中`、`低` の3つだけですか。接続先の候補である2つのListで同じですか。

### Q-7: アプリに記録されたフローの識別子が、ファイルごとに違う

- 種類: 食い違い
- 状態: 未確認
- 事実: 同じ `TestEchoFlow` に対し、ソリューション上のID(`workflowEntityId`、`fe8fe6db-c3ea-4f77-8121-ec7f629ee7f7`)はすべて一致しているが、もう一つの識別子は3か所で違う。
  - `79d15eb3-458e-4801-9ba8-ece0968caa16`: `meta.xml` の `workflowName`
  - `676453b9-2820-a951-01d4-d86a92512302`: `Properties.json` の `workflowName`
  - `bb83acbd-610f-42bb-8d33-185bd2806410`: `DataSources.json` の `FlowNameId`
- 根拠: `src/CanvasApps/cr059__17099.meta.xml` の `ConnectionReferences`、msapp内 `Properties.json` の `LocalConnectionReferences`、msapp内 `References/DataSources.json` の `TestEchoFlow`
- 不明な点: 正常な状態か。実行時にどの値が使われるか。
- 推測: 環境や発行のたびに付く内部の識別子で、呼び出し先は `workflowEntityId` で決まるため問題ない可能性がある。理由は、ソリューション上のIDだけがどこでも一致しているため。
- 改修への影響: 識別子を手で「そろえる」と、動いている呼び出しを壊すおそれがある。別の環境へデプロイした後に呼び出しが失敗した場合は、ここが調査の候補になる。
- 確認相手への質問: アプリ所有者へ。現在の環境で、発行済みアプリのフッターのボタンを押すと `テスト受信: ` と表示されますか。別の環境でも確認したことはありますか。
