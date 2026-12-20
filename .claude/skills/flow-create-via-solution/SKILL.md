---
name: flow-create-via-solution
description: >-
  canvas-authoring MCP を使わず、pac CLI の solution pack/import/export/unpack だけで
  Power Automate クラウドフロー（Workflow コンポーネント、Category=5 の Modern Flow）を
  このソリューション（GitTest）に新規追加する手順。ブラウザ操作・Dataverse Web APIの生トークンも不要。
  USE WHEN ユーザーが「フローを作って」「Automateフローを追加して」のように依頼したとき、
  かつそのフローが外部コネクタ（SharePoint/Outlook/Teams等）を使わない単純な構成
  （Power Apps (V2) トリガー + Compose + Respond など）の場合。
  DO NOT USE WHEN 既存コネクタの新規接続（OAuth同意が必要なもの）が絡む場合 — その場合は
  コネクション自体をStudio UIで先に作る必要があり、このSkillの範囲外。
  また、作成済みのフローを「キャンバスアプリから呼び出せるようにする」工程（アプリにデータソースとして
  追加する作業）もこのSkillの範囲外（2026-12-20時点でMCP・pac CLI双方に該当ツールが無く、
  Studio UIでの手動追加のみ可能と確認済み）。
---

# Power Automateフローをソリューション経由で新規追加する

**想定ツール:** `Bash`（`pac` CLI）, `Read`, `Write`, `Edit`
**前提:** `pac auth list` で対象環境のプロファイルが選択済み（`pac auth select --index N`）。
このリポジトリでは開発者環境（`environment_id: 0db1f4ed-2637-ebe6-b892-29f7067990b2`）。

このSkillは2026-12-20に、外部コネクタ不要のテスト用フロー（`TestEchoFlow`）を実際に
作成・import・commitした際の試行錯誤を元にしている。**同じ失敗を繰り返さないための
正しい手順とスキーマをそのまま記載する**（公式ドキュメントが存在しないため、GitHub上の
実在するソリューションサンプルを `gh search code` で検索して仕様を逆算した）。

---

## 全体の流れ

```
① src/Workflows/ にフロー2点セット（.json + .json.data.xml）を新規作成
② src/Other/Solution.xml の <RootComponents> に1行追加
③ pac solution pack   （src/ 全体をZIP化）
④ pac solution import （環境へ反映 ← ここで実際にフローが作られる）
⑤ pac solution export → pac solution unpack （環境の確定状態でローカルを正規化）
⑥ git commit / push（ユーザーに確認してから）
```

**重要:** ④の`import`は、新規フローだけを送るのではなく**ソリューション`GitTest`一式を
丸ごと再インポートする**操作である。他のコンポーネント（アプリ本体など）に意図しない差分が
無いか、pack前に `git status` で確認すること。

---

## ①ファイルの作り方（ここが最大の落とし穴）

GUIDを新規発行する（PowerShell）:
```
pwsh -NoProfile -Command "[guid]::NewGuid().ToString()"
```

### ❌ やってはいけないこと（実際にハマった失敗）

1. **フローのメタデータを `src/Other/Customizations.xml` の `<Workflows>` 内に直接書かない。**
   どんな構造で書いても `pac solution pack` が
   `"has unexpected children in Customizations.xml"` という警告を出し、
   コンポーネントが無視される。`<Workflows />` は常に空（childless）のままにする。
   → 実際の仕様は、**`src/Workflows/` フォルダ内の「サイドカーXMLファイル」で表現する**
   （CanvasAppsが `.meta.xml` を別ファイルに持つのと同じ考え方）。

2. **GUIDは英小文字（lowercase）で統一する。** `Solution.xml` の `RootComponent id=` と
   `.json.data.xml` の `WorkflowId=` で大文字小文字が食い違うと、
   `import` 時に以下のエラーになる（pack自体は成功するので気づきにくい）。
   ```
   Error: ... component {guid} of type 29 is not declared in the solution file
   as a root component. To fix this, import again using the XML file that was
   generated when you exported the solution.
   ```
   ファイル名（`TestEchoFlow-FE8FE6DB-....json` 等）は大文字のままで問題ない。
   **属性値としてのGUIDだけ**小文字にする。

3. **フロー定義JSON（.jsonファイル）はWDL（Workflow Definition Language）を
   そのままトップレベルに書かない。** `$schema`/`triggers`/`actions`を直接トップレベルに
   置くと、importが以下のエラーになる。
   ```
   Error: ... Flow clientdata is in invalid format. Details: "Required property
   'properties' not found in JSON. ...
   ```
   正しくは `{ "properties": { "connectionReferences": {}, "definition": { ...WDL... },
   "templateName": "" }, "schemaVersion": "1.0.0.0" }` という**封筒構造**で包む。

4. **Respondアクションの `type` は `"Response"`**（`"Respond"` ではない）。
   `kind: "PowerApp"` と組み合わせる。

### ✅ 正しいファイル構成（この通りにコピーして使う）

`src/Workflows/<Name>-<GUID大文字>.json.data.xml`:
```xml
<?xml version="1.0" encoding="utf-8"?>
<Workflow WorkflowId="{<guid-lowercase>}" Name="<Name>" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <JsonFileName>/Workflows/<Name>-<GUID大文字>.json</JsonFileName>
  <Type>1</Type>
  <Subprocess>0</Subprocess>
  <Category>5</Category>
  <Mode>0</Mode>
  <Scope>4</Scope>
  <OnDemand>0</OnDemand>
  <TriggerOnCreate>0</TriggerOnCreate>
  <TriggerOnDelete>0</TriggerOnDelete>
  <AsyncAutodelete>0</AsyncAutodelete>
  <SyncWorkflowLogOnFailure>0</SyncWorkflowLogOnFailure>
  <StateCode>1</StateCode>
  <StatusCode>2</StatusCode>
  <RunAs>1</RunAs>
  <IsTransacted>1</IsTransacted>
  <IntroducedVersion>1.0.0.0</IntroducedVersion>
  <IsCustomizable>1</IsCustomizable>
  <IsCustomProcessingStepAllowedForOtherPublishers>1</IsCustomProcessingStepAllowedForOtherPublishers>
  <PrimaryEntity>none</PrimaryEntity>
  <LocalizedNames>
    <LocalizedName languagecode="1041" description="<Name>" />
  </LocalizedNames>
</Workflow>
```

`src/Workflows/<Name>-<GUID大文字>.json`（最小構成の例。外部コネクタ無し）:
```json
{
  "properties": {
    "connectionReferences": {},
    "definition": {
      "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
      "contentVersion": "1.0.0.0",
      "parameters": {
        "$connections": { "defaultValue": {}, "type": "Object" }
      },
      "triggers": {
        "manual": {
          "type": "Request",
          "kind": "PowerAppV2",
          "inputs": {
            "schema": {
              "type": "object",
              "properties": {
                "text_1": {
                  "title": "入力テキスト",
                  "type": "string",
                  "x-ms-dynamically-added": true,
                  "description": "text_1",
                  "x-ms-content-hint": "TEXT"
                }
              },
              "required": []
            }
          }
        }
      },
      "actions": {
        "Compose": {
          "type": "Compose",
          "inputs": "テスト受信: @{triggerBody()?['text_1']}",
          "runAfter": {}
        },
        "Respond_to_a_PowerApp_or_flow": {
          "type": "Response",
          "kind": "PowerApp",
          "inputs": {
            "statusCode": 200,
            "schema": {
              "type": "object",
              "properties": { "result": { "title": "result", "type": "string" } }
            },
            "body": { "result": "@{outputs('Compose')}" }
          },
          "runAfter": { "Compose": ["Succeeded"] }
        }
      },
      "outputs": {}
    },
    "templateName": ""
  },
  "schemaVersion": "1.0.0.0"
}
```

外部コネクタ（SharePoint/Outlook/Teams等）を使うアクションが必要な場合は、
`connectionReferences` に実在のコネクション参照を追加する必要があり、
そのコネクション自体は原則Studio UIでの作成が必要（このSkillの範囲外）。

## ② Solution.xml への登録

`src/Other/Solution.xml` の `<RootComponents>` 内に1行追加する（**id は小文字GUID**）:

```xml
<RootComponent type="29" id="{<guid-lowercase>}" behavior="0" />
```

`type="29"` が Workflow コンポーネントを表す（`type="300"` がCanvasApp、他のコンポーネントと
混在していてよい）。`<Workflows />`（Customizations.xml側）は空のまま触らない。

## ③④ Pack / Import

```bash
cd <repo-root>
pac solution pack --folder src --zipfile GitTest_withflow.zip --packagetype Unmanaged
```
- 成功時、`Processing Component: Workflows` の直後に ` - <Name>` という行が出る。
  これが出ない・警告が出る場合は①のXMLをやり直す。

```bash
pac solution import --path GitTest_withflow.zip --async false
```
- 失敗した場合のエラーメッセージから①②のどこが間違っているか特定できる
  （上記の❌リストと照合する）。
- 成功後、`pac power-automate list-cloud-flows --environment <environment_id> --json` で
  `stateCode`/`statusCode` が `"Published"` になっていることを確認する。

## ⑤ Export / Unpack（ローカル正規化。commit前に必須）

```bash
pac solution export --name GitTest --path GitTest.zip --managed false --overwrite
pac solution unpack --zipfile GitTest.zip --folder src --packagetype Unmanaged --allowDelete true --allowWrite true
```
- これにより①で手書きしたファイルが、サーバー確定版（GUID表記・補完フィールドなど）に
  置き換わる。`canvas-edit-sync-commit` Skillの `sync_canvas` と同じ役割。
- このタイミングで `src/CanvasApps/*.meta.xml` の `AppVersion` 等にも無関係な差分が出るのが
  通常の挙動（ソリューションバージョンが動くため）。想定内なので気にせずcommit対象に含める。
- 副次的に、以前から環境にだけ存在しGit未反映だったコンポーネント
  （環境変数定義など）もこのタイミングで拾われることがある。差分として出てきたら、
  ユーザーに確認の上、一緒にcommitしてよい（勝手に削除しない）。

## ⑥ 後片付け・コミット

- 作業用の中間ZIP（`GitTest_withflow.zip` など）はコミット対象に含めない（`.gitignore`済みの
  `GitTest.zip` と同様に扱い、不要なら削除する）。
- commit前に必ずユーザーに**push可否**を確認する（このSkill自体はpushを自動承認しない）。

---

## 注意（スコープ外・既知の限界）

- **作成したフローをキャンバスアプリから呼び出せるようにする**（アプリのデータソースとして
  追加し `FlowName.Run()` を書けるようにする）工程は、2026-12-20時点でMCP・pac CLIどちらにも
  該当ツールが無く、**Studio UIでの手動追加が唯一の手段**と確認済み
  （`list_apis`/`list_data_sources` は参照専用。「Dataverse MCP Server」「Power Apps MCP Server」
  という別のMCPも調査したが、いずれもこの操作には対応していない）。
- 外部コネクタの新規接続（OAuth同意が必要なもの）はこのSkillでは作れない。
- `.msapp` 内部ファイルを直接編集してこの制約を回避する案は理論上あり得るが、
  既存の本番アプリバイナリを壊すリスクがあるため未検証・未実施。
