# 現状の設計

- 基準コミット: `dadada4eee545d05ef559fb939dd74be78557dc8`
- この資料はソースから読み取った現状であり、正式な仕様ではない。
- 操作ごとの動きは `docs/current-flow.md`、`Q-<番号>` は `docs/open-questions.md` を参照。
- `msapp内` は `src/CanvasApps/cr059__17099_DocumentUri.msapp` を展開した中身を指す。

## 改修前に知っておくこと

- **アプリは、本番役である jouhousystem のListに直接つながっている。** 開発とテストには検証役のListを使う方針だが、切り替えは未実施。環境変数の既定値とコミットの説明が示すListは、どちらとも違い、使わない。(Q-1、ユーザー回答)
- **デプロイされるのは `src/` で、画面の編集手順が更新するのは `canvas-src/` だけ。**(Q-2)
- 環境変数は定義だけがあり、使われていない。(Q-4)

## 1. 全体像

ソリューション `GitTest`(バージョン `1.0.0.0`、アンマネージド、発行者の接頭辞 `ppt`)に、次のものが入っている。(根拠: `src/Other/Solution.xml`)

| 構成要素 | 名前 | 場所 |
|---|---|---|
| キャンバスアプリ | `タスク一覧表示アプリ_検証用`(`cr059__17099`) | `src/CanvasApps/`、編集用のYAMLは `canvas-src/Src/` |
| クラウドフロー | `TestEchoFlow` | `src/Workflows/` |
| 環境変数の定義 | `ppt_SharePointURL`、`ppt_SharePointList` | `src/environmentvariabledefinitions/`。`RootComponents` には無い (Q-4) |

つながりは次の2本である。

- アプリ → SharePoint List `タスク一覧`: 読み取りだけ
- アプリ → `TestEchoFlow`: 呼び出して戻り値を表示。フローから先の接続は無い

(根拠: `src/CanvasApps/cr059__17099.meta.xml` の `ConnectionReferences` と `CdsDependencies`)

### リポジトリの構成

| 場所 | 役割 |
|---|---|
| `canvas-src/Src/*.pa.yaml` | 画面と式の編集対象 |
| `canvas-src/cr059__17099_DocumentUri.msapr` | 最初のコミットから更新されていない。現状の根拠に使わない |
| `src/` | ソリューションを展開したもの。デプロイの対象 |
| `.github/workflows/deploy-solution.yml` | 手動デプロイ |
| `.claude/skills/` | 編集とフロー追加の手順 |

基準コミットの時点で、`canvas-src/Src` とmsapp内 `Src` のYAMLに、動作に関わる違いは無い。違うのは先頭のコメントとコントロールのバージョン表記だけである。

## 2. 画面

画面は `Screen1` の1つだけである。`App` のプロパティのうち、YAMLに書かれているのは `Theme: =PowerAppsTheme` だけである。msapp内にも `OnStart` や `StartScreen` は無く、起動時の処理は無い。(根拠: `canvas-src/Src/App.pa.yaml`、`canvas-src/Src/_EditorState.pa.yaml`、msapp内 `Controls/1.json` の `App` の `Rules`)

### コントロールの階層

```
Screen1
└ ScreenContainer1            縦並びの全体枠
  ├ HeaderContainer1          横並び、高さ75
  │ ├ lblFilterPriority1      見出し「優先度」
  │ └ ddPriorityFilter1       優先度フィルター (ModernDropdown)
  ├ MainContainer1            縦並び、残りの高さを使う
  │ ├ ColumnHeaderContainer1  列見出し行、高さ36
  │ │ └ lblHeaderTitle1 / lblHeaderStatus1 / lblHeaderPriority1 /
  │ │   lblHeaderAssignee1 / lblHeaderDueDate1 / lblHeaderIndex1
  │ └ TaskGallery1            一覧 (Gallery、縦)、行の高さ64
  │   └ TaskRowContainer1     1行分の横並び
  │     └ lblTaskTitle1 / lblTaskStatus1 / lblTaskPriority1 /
  │       lblTaskAssignee1 / lblTaskDueDate1 / lblTaskIndex1
  └ FooterContainer1          横並び、高さ75
    ├ Button1                 フロー呼び出し (Classic/Button)
    └ Label1                  フローの結果表示 (Label)
```

(根拠: `canvas-src/Src/Screen1.pa.yaml`)

### 動作に関わる式

| コントロール | プロパティ | 式 |
|---|---|---|
| `ddPriorityFilter1` | `Items` | `Table({Value: "すべて"}, {Value: "高"}, {Value: "中"}, {Value: "低"})` (Q-6) |
| `ddPriorityFilter1` | `Default` | `{Value: "すべて"}` |
| `ddPriorityFilter1` | `ItemDisplayText` | `ThisItem.Value` |
| `Button1` | `OnSelect` | `UpdateContext({ locEchoMessage: TestEchoFlow.Run().result});` (Q-5) |
| `Label1` | `Text` | `locEchoMessage` |

`TaskGallery1.Items`:

```
If(
    ddPriorityFilter1.Selected.Value = "すべて",
    タスク一覧,
    Filter(タスク一覧, Priority.Value = ddPriorityFilter1.Selected.Value)
)
```

(根拠: `canvas-src/Src/Screen1.pa.yaml` の各コントロール。`Items` の表は改行だけ詰めた)

変数は、画面の変数 `locEchoMessage` の1つだけである。

### 一覧の列

見出しと行は別のコントロールで、幅の指定をそろえて位置を合わせている。左からの順は次のとおり。

| 順 | 見出し | 見出し側 | 行側 | 行側の `Text` | 幅 |
|---|---|---|---|---|---|
| 1 | 作業内容 | `lblHeaderTitle1` | `lblTaskTitle1` | `ThisItem.Title` | `FillPortions: =2` |
| 2 | 状態 | `lblHeaderStatus1` | `lblTaskStatus1` | `ThisItem.Status.Value` | `FillPortions: =1` |
| 3 | 優先度 | `lblHeaderPriority1` | `lblTaskPriority1` | `ThisItem.Priority.Value` | `FillPortions: =1` |
| 4 | 担当者 | `lblHeaderAssignee1` | `lblTaskAssignee1` | `ThisItem.Assignee` | `FillPortions: =1` |
| 5 | 期限 | `lblHeaderDueDate1` | `lblTaskDueDate1` | `Text(ThisItem.DueDate, "yyyy-mm-dd")` | `FillPortions: =1` |
| 6 | 項番 | `lblHeaderIndex1` | `lblTaskIndex1` | `Text(ThisItem.ID)` | `Width: =40`(`FillPortions` は既定値の0) |

- 並び順は、YAMLの記述順とmsapp内 `Controls/4.json` の `ZIndex`(1〜6)が一致している。
- 見出し行と行の枠は、どちらも `LayoutGap: =12`、左右の余白 `12` である。
- 「項番」は連番ではなく、Listの `ID` である。
- コミット `941aeed` の説明は項番を先頭に挙げているが、現在は右端である。

(根拠: `canvas-src/Src/Screen1.pa.yaml`、msapp内 `Controls/4.json`)

### YAMLに出ない既定値

動作に関わるものだけを挙げる。(根拠: msapp内 `Controls/4.json`)

- `Button1.Text` は `"ボタン"`、`Button1.AutoDisableOnSelect` は `true`
- `ddPriorityFilter1.OnChange` と、各ラベルの `OnSelect` は `false`(処理なし)
- すべてのコントロールの `Visible` は `true`、`DisplayMode` は `DisplayMode.Edit`。条件による表示の切り替えは無い

## 3. データソース

### `タスク一覧` (SharePoint List)

| 項目 | 値 |
|---|---|
| サイト | `https://yasutake1.sharepoint.com/sites/jouhousystem` |
| List | `39d719be-e800-47b2-9e48-f24dc9fd128a`(`/Lists/TaskList`) |
| コネクタ | `shared_sharepointonline` |
| 指定の方法 | 値を直接保持。環境変数は参照していない (Q-1、Q-4) |
| アプリからの読み書き | 読み取りだけ。接続の定義は書き込み可(`IsWritable: true`)だが、書き込む式は無い |

(根拠: msapp内 `References/DataSources.json`、`src/CanvasApps/cr059__17099.meta.xml` の `ConnectionReferences`)

列は次のとおり。型はアプリが保持している定義による。

| 列(内部名) | 表示名 | 型 | アプリでの使用 |
|---|---|---|---|
| `ID` | ID | 整数、読み取り専用 | 表示(項番) |
| `Title` | タイトル | 文字列、最大255 | 表示(作業内容) |
| `Status` | 状態 | 選択肢 | 表示(`.Value`) |
| `Priority` | 優先度 | 選択肢 | 表示と絞り込み(`.Value`) |
| `Assignee` | 担当者 | 文字列、最大255。ユーザー列ではない | 表示 |
| `DueDate` | 期限 | 日付 | 表示 |
| `Detail` | 詳細 | 文字列、最大255 | 未使用 |

ほかに `Created`、`Modified`、`Author`、`Editor`、添付ファイルなど、SharePoint標準の列が定義にあるが、使っていない。(根拠: msapp内 `References/DataSources.json` の `DataEntityMetadataJson`)

絞り込みを変えるときに関わる設定は次のとおり。

- List側で絞り込みに使える演算は列ごとに違う。`Status`、`Priority`、`ID` は `eq` だけ、`Title`、`Assignee`、`Detail` は `eq` と `startswith`、`DueDate` は比較も使える。(根拠: 同 `filterFunctions`)
- `DefaultConnectedDataSourceMaxGetRowsCount` は `500` である。(根拠: msapp内 `Properties.json`)推測: これはList側で処理できない式を使ったときに、アプリが取得して対象にする行数の上限で、一覧が常に500件で止まるという意味ではない。Power Appsの一般的な動作による。

Listの実データ、選択肢の値、権限は、ソースからは確認不可。

### その他

- `TestEchoFlow` はフローへの接続として登録されている。内容は次の章に書く。
- `CustomGallerySample` と `ComboBoxSample` は `IsSampleData: true` のサンプルで、どの式も使っていない。

## 4. フロー `TestEchoFlow`

| 項目 | 内容 |
|---|---|
| ID | `fe8fe6db-c3ea-4f77-8121-ec7f629ee7f7` |
| 状態 | `StateCode` 1、`StatusCode` 2。推測: 有効(`Published`)を表す。`flow-create-via-solution` のSkillの雛形が同じ値で、import後に `Published` になったことを確かめるよう求めているため。環境での今の状態はソースからは確認不可 |
| トリガー | `manual`(`Request`、`PowerAppV2`)。アプリからの呼び出し |
| 入力 | `text_1`(表示名「入力テキスト」、文字列)。`required` は空なので任意 |
| 外部への接続 | なし(`connectionReferences` は空) |

処理は、`runAfter` の順に次の2つである。

1. `Compose`: `テスト受信: @{triggerBody()?['text_1']}`
2. `Respond_to_a_PowerApp_or_flow`: `Compose` が `Succeeded` のときだけ動き、`statusCode` 200 で `result`(文字列)に `@{outputs('Compose')}` を返す

失敗時の扱いは無い。

(根拠: `src/Workflows/TestEchoFlow-FE8FE6DB-C3EA-4F77-8121-EC7F629EE7F7.json` と同 `.json.data.xml`)

### アプリとの境目

| | フロー側 | アプリ側 | 一致 |
|---|---|---|---|
| 入力 | `text_1`、任意 | `Run()` で何も渡さない | 任意なので呼び出せるが、値は届かない (Q-5) |
| 出力 | `result`、文字列 | `.result` を `locEchoMessage` に入れる | 一致 |

アプリは、フローの入出力の定義を自分の中にも持っている。現在は入力 `text_1`、出力 `result` で、フロー側と一致している。(根拠: msapp内 `References/DataSources.json` の `TestEchoFlow` の `WadlXml`)

フローの識別子の食い違いは Q-7 を参照。

## 5. 環境変数

| 名前 | 表示名 | 既定値 | 使用 |
|---|---|---|---|
| `ppt_SharePointURL` | SharePointサイトURL（タスク一覧） | `https://yasutake1.sharepoint.com/sites/keieikikaku` | なし |
| `ppt_SharePointList` | SharePoint List（タスク一覧） | `d10869f7-2135-47b3-b63c-48af42941d4c` | なし |

- どちらもSharePointコネクタ用で、`ppt_SharePointList` は `ppt_SharePointURL` を親に持つ。
- 既定値は、アプリの実際の接続先と違う。検証役でも本番役でもない、使わないListを指しており、準備段階で変える。(Q-1)
- 環境ごとの現在値は、ソースからは確認不可。

(根拠: `src/environmentvariabledefinitions/` の各 `environmentvariabledefinition.xml`。「使用なし」の根拠は Q-4)

## 6. デプロイと編集の手順

### デプロイ

GitHub Actions の `Deploy solution (manual)` を手動で実行する。(根拠: `.github/workflows/deploy-solution.yml`)

1. `src` をpackする。形式は実行時に `Unmanaged`(既定)か `Managed` を選ぶ。
2. `PP_ENVIRONMENT_URL` の環境へ、OIDC認証でimportする。`force-overwrite: true`、`publish-changes: true` なので、既存を上書きして発行まで行う。

環境、アプリID、テナントIDはGitHubの変数にあり、値はソースからは確認不可。デプロイ先とManagedについては Q-3 を参照。

### 編集と同期

| 作業 | 手順書 | 要点 |
|---|---|---|
| 画面と式の編集 | `.claude/skills/canvas-edit-sync-commit/SKILL.md` | 編集前に `sync_canvas`、編集、`compile_canvas`(成功すると環境に反映)、`sync_canvas`、コミット。`src/` は更新されない (Q-2) |
| フローの追加 | `.claude/skills/flow-create-via-solution/SKILL.md` | `src/Workflows/` に2ファイルを作り、`Solution.xml` に登録し、pack、import、export、unpack |
| `src/` の更新 | 上の2つのSkillに記載 | `pac solution export` の後に `pac solution unpack` |

接続するアプリや環境のIDは、`canvas-edit-sync-commit` のSkillの「接続情報」にある。

## 7. 改修の手引き

### 変更が環境に届く経路

経路は3つあり、`src/` の扱いがそれぞれ違う。

| 経路 | 届く先 | `src/` の扱い |
|---|---|---|
| 画面の編集(`compile_canvas`) | 接続中の開発者環境。成功した時点で反映される | 反映には不要。自動では更新されない |
| フローの追加(`pac solution import`) | `pac` で選択中の環境 | 最初に `src/Workflows/` と `src/Other/Solution.xml` を編集し、importで反映する。その後のexport/unpackで `src/` を環境の確定版にそろえる |
| GitHub Actionsのデプロイ | `PP_ENVIRONMENT_URL` の環境 (Q-3) | `src/` の内容がそのまま届く。画面の編集を届けるには、先にexport/unpackで `src/` を更新しておく (Q-2) |

- `compile_canvas` は検証だけでなく、開発者環境のアプリを実際に変える。利用者へ見せるための発行が別に要るかは、Skillに記載が無い。
- `src/` を更新したら、`src/CanvasApps/cr059__17099_DocumentUri.msapp` が実際に変わったかを `git status` などで確かめる。export/unpackをしたコミットに `.msapp` の変更が含まれていない例がある。(Q-2)

(根拠: `.claude/skills/canvas-edit-sync-commit/SKILL.md` の「絶対に守るべき4つのルール」とPhase 3、`.claude/skills/flow-create-via-solution/SKILL.md` の「全体の流れ」と⑤、`.github/workflows/deploy-solution.yml` の `solution-folder: src`)

### 一覧の列を増やす、変える

- 触るファイル: `canvas-src/Src/Screen1.pa.yaml`
- 見出し側(`ColumnHeaderContainer1` の子)と行側(`TaskRowContainer1` の子)の両方に、同じ位置で追加する。片方だけだと列がずれる。
- 幅の指定(`FillPortions` または `Width`)を両方でそろえる。
- 選択肢の列は `.Value`、日付の列は `Text(...)` で表示している。列の型は3章の表で確かめる。
- 3章の表にある列は、アプリの定義にすでにある。List側に新しく作った列は、定義に無い。推測: Studioでデータソースを更新しないと式から参照できない。アプリが列の定義を保持しているため。
- 列は、検証役と本番役(jouhousystem)の両方のListでそろえる。検証役のListは2026-12-30に作成した。(Q-1)

### 絞り込みを変える

- 触るファイル: `canvas-src/Src/Screen1.pa.yaml` の `ddPriorityFilter1` と `TaskGallery1.Items`
- 選択肢の文字は、Listの値と完全に一致させる必要がある。(Q-6)
- `"すべて"` は、`ddPriorityFilter1` の `Items` と `Default`、`TaskGallery1.Items` の3か所にある。
- 使える演算と、List側で処理できない式での行数の上限は3章を参照。

### アプリからフローへ値を渡す

- 触るファイル: `canvas-src/Src/Screen1.pa.yaml` の `Button1.OnSelect`。値を入力させるなら入力用のコントロールも要る(現在は無い)。
- 受け取る側の `text_1` はフローにもアプリ内の定義にもあるため、文字列1つならフローの変更は要らない。
- `text_1` は任意の入力である。推測: 式は `TestEchoFlow.Run({text_1: "値"})` のように、名前付きのレコードで渡す形になる。Power Appsでは任意の引数をこの形で渡すため。`compile_canvas` で確かめる。
- このボタンとフローは、値を渡す機能に育てる方針である。渡す値と業務上の目的は未確認。(Q-5、ユーザー回答)

### フローの入力、出力、処理を変える

- 触るファイル: `src/Workflows/TestEchoFlow-FE8FE6DB-C3EA-4F77-8121-EC7F629EE7F7.json`
- 既存のフローを変更する手順書は無い。`flow-create-via-solution` のSkillは新規追加の手順である。
- 処理だけなら、アプリ側の変更は要らない。
- 入力や出力を変えたら、アプリが持つ定義(msapp内 `WadlXml`)も更新が要る。推測: Studioでフローを追加し直すか更新する。Skillに、アプリへのフロー追加はStudioでの手作業だけが手段とあるため。
- `result` の名前を変えると、`Button1.OnSelect` の `.result` が壊れる。
- importはソリューション一式が対象になる。先に `src/` のアプリが最新か確かめる。(Q-2)
- 過去にStudioでのフロー追加時に、フィルター、列見出し、項番列が意図せず消えた(コミット `9635026` の説明)。Studioで作業した後は、画面のYAMLと接続先の両方を確かめる。

### 接続先を変える

- YAMLの変更ではできない。接続情報はmsapp内にあり、データソースの追加はStudioで行う。(根拠: `.claude/skills/canvas-edit-sync-commit/SKILL.md` の「注意（スコープ外）」)
- データソースの名前が変わると、`TaskGallery1.Items` の `タスク一覧`(2か所)も直す必要がある。
- 変更後は `src/` を更新し、`cr059__17099.meta.xml` の `ConnectionReferences` で接続先を確かめる。
- 向け先は、開発者環境では検証役、本番では本番役(jouhousystem)のListで、環境変数 `ppt_SharePointURL` と `ppt_SharePointList` を経由する方針である。(Q-1、Q-4、ユーザー回答)
