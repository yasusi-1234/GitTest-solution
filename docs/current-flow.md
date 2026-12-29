# 現状の業務フロー

- 基準コミット: `dadada4eee545d05ef559fb939dd74be78557dc8`
- この資料はソースから読み取った現状であり、正式な仕様ではない。
- 式、接続先、列の詳細は `docs/current-design.md`、`Q-<番号>` は `docs/open-questions.md` を参照。

利用者ができることは、タスクの一覧を見る、優先度で絞り込む、テスト用フローを呼ぶ、の3つである。

## 1. アプリを開く

**きっかけ**: 利用者がアプリを起動する。

**処理**

1. アプリ: 起動時の独自処理は無い。`App` でYAMLに書かれているのは `Theme` だけで、msapp内にも `OnStart` や `StartScreen` は無い。(根拠: `canvas-src/Src/App.pa.yaml`、msapp内 `Controls/1.json` の `App` の `Rules`)
2. アプリ: 唯一の画面 `Screen1` を表示する。`OnVisible` は無い。(根拠: `canvas-src/Src/_EditorState.pa.yaml` の `ScreensOrder`、msapp内 `Controls/4.json` の `Screen1` の `Rules`)
3. アプリ: 優先度フィルターは初期値 `すべて` になる。(根拠: `canvas-src/Src/Screen1.pa.yaml` の `ddPriorityFilter1.Default`)
4. データソース: `TaskGallery1.Items` により、SharePoint List `タスク一覧` の行を絞り込みなしで読み込む。(根拠: 同 `TaskGallery1.Items`)

**結果**: 1行に1件、作業内容、状態、優先度、担当者、期限、項番が左から順に並ぶ。並べ替えの指定は無い。フッターのラベルは、`locEchoMessage` に値が入っていないため空である。

接続先のListについては Q-1 を参照。

**うまくいかないとき**: 処理なし。接続や権限のエラー、0件のときに、アプリ独自のメッセージを出す式は無い。

## 2. 優先度で絞り込む

**きっかけ**: 利用者がヘッダーの `ddPriorityFilter1` で `すべて`、`高`、`中`、`低` のどれかを選ぶ。

**処理**

1. アプリ: 選択が変わると `TaskGallery1.Items` が再計算される。`OnChange` に処理は無い。(根拠: msapp内 `Controls/4.json` の `ddPriorityFilter1` の `OnChange` は `false`)
2. データソース: `すべて` なら全件、それ以外なら `Priority.Value` が選択値と一致する行を返す。(根拠: `canvas-src/Src/Screen1.pa.yaml` の `TaskGallery1.Items`)

**結果**: 一覧の表示だけが変わる。Listのデータは変わらない。選択は保存されず、アプリを開き直すと `すべて` に戻る。

**うまくいかないとき**: 処理なし。一致する行が無ければ一覧は空になり、その旨のメッセージは出ない。選択肢とListの値が合わない場合も同じである。(Q-6)

## 3. フッターのボタンでテスト用フローを呼ぶ

**きっかけ**: 利用者がフッターの `Button1`(表示は「ボタン」)を押す。

**処理**

1. アプリ: `TestEchoFlow.Run()` を引数なしで呼ぶ。実行中はボタンが自動で押せなくなる。(根拠: `canvas-src/Src/Screen1.pa.yaml` の `Button1.OnSelect`、msapp内 `Controls/4.json` の `Button1` の `AutoDisableOnSelect` は `true`)
2. フロー: `manual` トリガーが起動する。任意の入力 `text_1` は渡されない。(Q-5)
3. フロー: `Compose` が `テスト受信: @{triggerBody()?['text_1']}` を組み立てる。
4. フロー: `Compose` が成功したら、`Respond_to_a_PowerApp_or_flow` が結果を `result` として返す。(根拠: 2〜4は `src/Workflows/TestEchoFlow-FE8FE6DB-C3EA-4F77-8121-EC7F629EE7F7.json` の `triggers`、`actions`、`runAfter`)
5. アプリ: 戻り値の `result` を画面の変数 `locEchoMessage` に入れる。

**結果**: `Label1` に `locEchoMessage` が表示される。推測: 表示は `テスト受信: ` だけになる。`text_1` が渡されず、`?[...]` で参照した値が空になるため。SharePointのデータは読み書きしない。

**うまくいかないとき**: 処理なし。

- アプリ側に `IfError` や `Notify` などは無い。
- フロー側に失敗時の分岐は無い。`Compose` が失敗すると、成功時だけ動く `Respond_to_a_PowerApp_or_flow` は実行されない。

業務上の目的はソースからは確認できない。(Q-5)

## 4. アプリにできないこと

次の処理は存在しない。

| 操作 | 根拠 |
|---|---|
| タスクの登録、編集、削除 | 入力フォームも、Listへ書き込む式(`Patch`、`SubmitForm` など)も無い。`Screen1` で処理が書かれた `OnSelect` は `Button1` だけ |
| タスクの詳細表示 | 行のラベルの `OnSelect` に処理が無く、画面も `Screen1` の1つだけ。List の `Detail` 列はアプリで使っていない |
| 優先度以外での絞り込み、検索、並べ替え | `TaskGallery1.Items` の条件は優先度だけ |
| 手動での再読み込み | `Refresh` を使う式が無い |
| 通知、期限の管理 | 該当する式もフローも無い。フローは `TestEchoFlow` の1つだけで、定期実行のトリガーは無い |

(根拠: `canvas-src/Src/Screen1.pa.yaml`、msapp内 `Controls/4.json`、`src/Workflows/`)

タスクのデータは、アプリの外でListに登録される必要がある。誰がどう登録しているかは、ソースからは確認不可。
