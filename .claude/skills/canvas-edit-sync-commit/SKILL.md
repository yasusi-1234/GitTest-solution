---
name: canvas-edit-sync-commit
description: >-
  canvas-authoring MCP でこのリポジトリのキャンバスアプリ「タスク一覧表示アプリ_検証用」を編集し、
  必ず sync_canvas でローカル canvas-src/Src に同期してから Git にコミット・push するまでの定型手順。
  USE WHEN ユーザーがこのアプリの画面/コントロール/データ表示などをキャンバスアプリ側で編集したいとき、
  または「MCPで編集してコミットして」「環境を直してGitに反映して」のような依頼があったとき。
  DO NOT USE WHEN ローカルYAMLだけを直接編集してコミットしたい場合（その場合は canvas-src/Src を直接編集し、
  環境側には反映されない点を明示した上で通常のgitフローを使う）。
argument-hint: "<このアプリに対して行いたい編集内容を自然言語で>"
---

# Canvas App 編集 → ローカル同期 → Git コミット

**想定ツール:** `mcp__plugin_canvas-apps_canvas-authoring__{connect, sync_canvas, compile_canvas, list_controls, describe_control, list_data_sources, get_data_source_schema}`, `Read`, `Edit`, `Write`, `Bash`, `AskUserQuestion`
（フロントマターの `allowed-tools` は VS Code skills では非対応のため、ここに明記するのみ — 強制はされない）

このSkillは、canvas-authoring MCP経由でのキャンバスアプリ編集作業を、
「環境（クラウド）」「ローカルYAML」「Git履歴」の3つが常に一致した状態に保つための定型手順です。

## 絶対に守るべき4つのルール

1. **MCPでの編集（Edit/Write + compile_canvas）は環境（クラウド側）だけを変更する。**
   `GitTest-solution/canvas-src/Src/` のYAMLファイルは自動更新されない。
2. **コミットの前に必ず `sync_canvas` を実行し、環境の最新状態を `canvas-src/Src` に上書き同期してからコミットする。**
   「自分が書いたはずの内容」ではなく「サーバーが確定させた内容」をコミットする。
3. **`canvas-src/Src/*.pa.yaml` がこのアプリのソースの正である。**
   `src/CanvasApps/*.msapp`（ソリューション側のバイナリ）やエクスポートzipは派生物であり、
   日常的な編集対象にしない。
4. **「何をしたか」の正式な記録は Git のコミットメッセージとする。**
   canvas-authoring MCP（`compile_canvas`/`sync_canvas`）にはバージョンメモ/コメントを
   指定するパラメータが存在しない。そのため、MCP経由の編集で「何をしたか」を確実に残せるのは
   Gitのコミットメッセージのみであり、これを手を抜かず具体的に書くことが必須。
   ブラウザ自動操作（`mcp__claude-in-chrome__*`）が使える場合は、追加でPhase 4.5として
   Power Apps Studio側にも「バージョンメモで保存する」を行ってよいが、これはあくまで任意・補助的な
   ステップであり（ブラウザ操作が許可されない現場環境もあるため）、実行できない/しない場合でも
   Gitコミットさえ具体的であれば本Skillの目的（何をしたか分かるようにする）は達成される。

この4つに反する順序（例: syncせずにcommitする、sync前にgit addする、
コミットメッセージを「update」のような曖昧な内容で済ませる等）は行わないこと。

---

## 接続情報（このリポジトリ固有）

| 項目 | 値 |
|---|---|
| アプリ表示名 | タスク一覧表示アプリ_検証用 |
| app_id | `f4939ca5-63fb-440e-9f50-5e070e0a5a88` |
| environment_id | `0db1f4ed-2637-ebe6-b892-29f7067990b2`（開発者環境） |
| login_hint | `yasushitakeda@yasutake1.onmicrosoft.com` |
| 同期先ディレクトリ | `<リポジトリルート>/canvas-src/Src`（このSKILL.mdから見て `../../../canvas-src/Src`） |
| Gitリモート | `origin` → `https://github.com/yasusi-1234/GitTest-solution` |

作業前に、同期先ディレクトリの絶対パスを解決しておくこと
（`Bash` で `pwd` 等により `.claude/skills/canvas-edit-sync-commit` の3階層上を確認する）。

---

## Phase 1 — Connect

`connect` でこのアプリの編集セッションに接続する。

```
connect(
  app_id = "f4939ca5-63fb-440e-9f50-5e070e0a5a88",
  environment_id = "0db1f4ed-2637-ebe6-b892-29f7067990b2",
  login_hint = "yasushitakeda@yasutake1.onmicrosoft.com"
)
```

- すでに同じアプリに接続済みの場合でも、セッションが切れている可能性があるため明示的に呼び直してよい。
- Power Apps Studio のブラウザタブが閉じられていると `compile_canvas`/`sync_canvas` が失敗する。
  失敗した場合はユーザーにタブを開き直すよう伝える。

## Phase 2 — 編集前の最新化

編集内容が既存のYAMLに依存する場合は、まず `sync_canvas` を `canvas-src/Src` に対して実行し、
環境の最新状態をローカルに反映してから編集を始める（古いYAMLを元に編集すると、
サーバー側の変更を上書きしてしまう事故を防ぐため）。

```
sync_canvas(directoryPath = "<repo-root>/canvas-src/Src")
```

## Phase 3 — アプリを編集する

1. 必要なら `list_controls` / `describe_control` / `list_data_sources` / `get_data_source_schema` で
   コントロールやデータソースの仕様を確認する。
2. `Read` で対象の `.pa.yaml`（`canvas-src/Src/Screen1.pa.yaml` など）を読み、`Edit`/`Write` で変更を適用する。
3. `compile_canvas` を同じディレクトリに対して実行し、検証する。

```
compile_canvas(directoryPath = "<repo-root>/canvas-src/Src")
```

- エラーが出た場合は該当ファイルを `Read` → `Edit` で修正し、クリーンになるまで繰り返す。
- `compile_canvas` が成功した時点で、変更は環境（クラウド側）にも反映されている
  （このMCPには別途「push」する手順は存在しない — 検証成功がそのまま環境への反映を意味する）。

## Phase 4 — 必ず sync_canvas で同期する（コミット前の必須ステップ）

**どんな小さな変更でも、コミットの前に必ずこのステップを実行する。**

```
sync_canvas(directoryPath = "<repo-root>/canvas-src/Src")
```

- これにより、サーバーが確定させた最終状態（フォーマットの正規化やサーバー側の補完を含む）で
  ローカルYAMLが上書きされる。
- Phase 3で自分が書いた内容とこの結果が食い違っていないか、必要なら `git diff` で軽く確認する。

## Phase 4.5 — （任意・ブラウザ操作が使える場合のみ）Studioで「バージョンメモで保存する」を実行する

**必須ではない。** `mcp__claude-in-chrome__*` のようなブラウザ自動操作ツールが使える環境でのみ実施する。
使えない/許可されていない現場環境では、このPhaseは丸ごとスキップしてPhase 5に進んでよい
（その場合、「何をしたか」の記録はGitコミットメッセージのみに委ねられる＝ルール4参照）。

canvas-authoring MCP（`compile_canvas`/`sync_canvas`）にはバージョンメモを残す手段が無いため、
Power Platform環境側のバージョン履歴（`アプリ > バージョン`）にも変更内容を残したい場合は、
このPhaseでStudio UIを直接操作してメモを追加する。

手順（Phase 1でconnect済みのPower Apps Studio ブラウザタブを対象にする）:

1. Studioタブをアクティブにする（閉じられていたら、アプリ一覧 → 対象アプリの「編集」から開き直す）。
2. 画面右上、保存アイコン（フロッピーディスク）の右にある「∨」をクリックしてメニューを開く。
3. メニューから **「バージョンメモで保存する」** をクリックする
   （直前に未保存の変更が無いとグレーアウトして押せない。その場合は
   「名前を付けて保存」も不可なので、単に保存済みであることを意味する＝問題ない）。
4. 開いたダイアログのメモ欄に、今回の編集内容を一言（日本語・1行程度）で記入して保存する。
   例: 「優先度フィルター（Dropdown）をヘッダーに追加」
   - compile_canvas/sync_canvasで使った文言をそのまま流用してよい。
5. 保存が完了したことをスクリーンショット等で確認する。

## Phase 5 — Git へコミット・push

```bash
cd <repo-root>
git status            # canvas-src/Src 以外に意図しない変更が無いか確認
git add canvas-src/Src
git commit -m "<変更内容を要約した日本語メッセージ>"
git push origin master
```

- コミット対象は基本的に `canvas-src/Src/` 配下のみ。
  `src/`（ソリューションXML）や `GitTest.zip` はこのSkillの対象外
  （ソリューション側を更新したい場合は `pac solution export`/`unpack` の別フローを使う）。
- コミットメッセージは「何を」ではなく編集内容の要約でよい（例:「Screen1: ギャラリーに検索ボックスを追加」）。
- push先が存在しない/認証エラーの場合は `gh auth status` を確認し、ユーザーに報告する。

---

## このSkillを実行した後の報告フォーマット

作業完了時は以下を簡潔に報告する:

```
## 編集完了

- 編集内容: [1-2行]
- compile_canvas: [N] 回のパスでクリーン
- sync_canvas: 実施済み（<repo-root>/canvas-src/Src を環境の最新状態で上書き）
- バージョンメモ: "<Studioに保存したメモ文言>"（Phase 4.5を実施した場合のみ。未実施なら「未実施（ブラウザ操作なし）」と明記）
- commit: <commit hash> "<message>"
- push: origin/master へ反映済み
```

## 注意（スコープ外）

- データソース/接続の追加は Studio 上でしか行えない（別Skill: `add-data-source` を参照）。
- ソリューション本体（`src/`）やエクスポートzipの更新は、本Skillの範囲外。
  ソリューションバージョンを上げたい/配布用zipを作りたい場合は、ユーザーに確認してから
  `pac solution export` → `pac solution unpack` の手順を別途実行する。
- Power Automateクラウドフローの新規追加は本Skillの範囲外（別Skill: `flow-create-via-solution` を参照）。
  MCPにはフロー編集機能が無いため、`pac solution pack/import` 経由で追加する。
