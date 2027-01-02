# 設計書: 詳細・登録・編集(`edit`)

- 状態: **承認済み**(2027-01-02、ユーザー。仮決め11件を含む)。再レビューで必須の指摘なし。段階Aは2027-01-02に完了。段階Bも2027-01-02に、実装、自動テスト、手動の確認(AC-9、23、26)が済んだ。AC-31(一般社員の権限)は、ユーザーの判断で見送り(未実施)。
- 要件: `docs/requirements.md` 11.2 の3、5.2、8.1(遷移)、8.2、8.3、9.2、10章
- 実装は2回に分ける。**段階A: 詳細画面**(アプリは読み取りだけ)→ **段階B: 登録・編集・削除**。
- 「未検証」は、このアプリで動かして確かめていないことを指す。まとめは11章。
- 式の中の `DS` は `'SharePoint List（タスク一覧）'` の略。実装では正式な名前に置き換える。

## 1. 範囲と段階

| 要件 | 実現 | 段階 |
|---|---|---|
| 一覧から詳細への遷移(8.1) | 行の全体を押せるようにする | A |
| 詳細の表示6項目(8.2) | `DetailScreen1` | A |
| 一覧から登録への遷移(8.1) | `btnNewTask1` | B |
| 登録・編集(8.3) | `EditScreen1` | B |
| 編集への遷移と削除(8.2) | `DetailScreen1` にボタンを加える | B |
| 編集・削除は担当者と登録者だけ(9.2、10章) | 4章 | B |

行わないこと: フッターと `TestEchoFlow` の変更、Listの列の変更、添付ファイル、変更履歴の表示。

**削除と編集ボタンを、どちらもBに入れる理由**

- Aのアプリは読み取りだけになり、アプリの操作でListを変えるおそれがない。今のテストの「書き込みがあれば止める」仕組みも、そのまま使える。ただし、既存のテストの前に、スクリプトで期限を入れ直す(9.4)。
- 削除を試すには、消してよいタスクが要る。Bなら、アプリで登録したタスクをアプリで消せる。
- 編集ボタンは、行き先の `EditScreen1` ができるBまで置かない。権限の判定もBで加える。
- Aには社員検索の接続が要らない。Aは、接続の追加を待たずに始められる。

## 2. 画面構成

**画面は2つ作り、登録と編集は `EditScreen1` で兼ねる。** 要件8.3のとおりで、入力欄とチェックが1か所で済み、片方だけ直し忘れることがない。利用者には、次の3画面に見える。

| 見え方 | 画面 | 見出し | ボタン |
|---|---|---|---|
| 詳細 | `DetailScreen1` | タスクの詳細 | 一覧へ戻る。担当者と登録者にだけ、編集、削除 |
| 登録 | `EditScreen1`(`varEditMode = "New"`) | タスクの登録 | 登録する、取りやめ |
| 編集 | `EditScreen1`(`varEditMode = "Edit"`) | タスクの編集 | 保存する、取りやめ |

```
Screen1
├ HeaderContainer1 … 末尾に btnNewTask1                      (B)
└ TaskGallery1    … 末尾に btnTaskOpen1(TaskRowContainer1の外) (A)

DetailScreen1                                                (A)
└ DetailScreenContainer1
  ├ DetailHeaderContainer1
  │ ├ lblDetailHeading1
  │ ├ btnDetailBack1
  │ ├ btnEditTask1                                           (B。末尾に追加)
  │ └ btnDeleteTask1                                         (B。末尾に追加)
  ├ lblDetailMessage1          読み込み中、エラー、保存後の知らせ
  ├ DetailBodyContainer1       見出しと値を縦に交互に並べる
  │ └ lblDetailTitleCap1 / lblDetailTitle1 / lblDetailStatusCap1 / lblDetailStatus1 /
  │   lblDetailPriorityCap1 / lblDetailPriority1 / lblDetailAssigneeCap1 / lblDetailAssignee1 /
  │   lblDetailDueDateCap1 / lblDetailDueDate1 / lblDetailTextCap1 / lblDetailText1
  └ DeleteConfirmContainer1                                  (B。末尾に追加)
    └ lblDeleteConfirm1 / btnDeleteYes1 / btnDeleteNo1

EditScreen1                                                  (B)
└ EditScreenContainer1
  ├ EditHeaderContainer1
  │ └ lblEditHeading1 / btnSaveTask1 / btnCancelEdit1
  ├ lblEditMessage1
  └ EditBodyContainer1
    ├ EditTitleField1          lblEditTitle1 / txtEditTitle1
    ├ EditChoiceRow1           横並び
    │ ├ EditStatusField1       lblEditStatus1 / ddEditStatus1
    │ ├ EditPriorityField1     lblEditPriority1 / ddEditPriority1
    │ └ EditDueDateField1      lblEditDueDate1 / dpEditDueDate1
    ├ EditAssigneeField1
    │ ├ lblEditAssignee1
    │ ├ lblEditAssigneeValue1  選ばれている人
    │ ├ AssigneeSearchRow1     txtAssigneeSearch1 / btnAssigneeSearch1 / lblAssigneeSearchMessage1
    │ └ AssigneeResultGallery1 btnAssigneePick1
    └ EditDetailField1         lblEditDetail1 / txtEditDetail1
```

既存のコンテナーとギャラリーへの追加は、必ず末尾に入る。上の順番は、どれも末尾への追加で済むようにしてある。

## 3. 画面間の遷移

### 3.1 変数

| 変数 | 内容 | 段階 |
|---|---|---|
| `varDetailId` | 詳細で見るタスクの `ID` | A |
| `varDetailState` | `Loading` / `Ready` / `NotFound` / `LoadError` | A |
| `varDetail` | Listから読み直したタスク | A |
| `varLoadFailed` | 読み直しに失敗したか | A |
| `varCanEdit`、`varConfirmDelete`、`varDeleting`、`varDetailNotice` | 権限、削除の確認中、削除の処理中、知らせの文 | B |
| `varEditMode`、`varEditId` | `New` / `Edit`、編集するタスクの `ID` | B |
| `varEditState` | `Loading` / `Ready` / `NotFound` / `LoadError` / `Forbidden` | B |
| `varEditBase` | 編集を始めたときのタスク。登録では空 | B |
| `varAssigneeName`、`varAssigneeEmail` | 選ばれている担当者 | B |
| `varSaving`、`varEditMessage`、`varLatest`、`varSaved` | 保存中、メッセージ、保存・削除の直前に読んだタスク、保存した結果 | B |
| `colAssigneeResults`、`varSearchMessage`、`varSearching` | 社員の検索結果、そのメッセージ、検索中 | B |

### 3.2 遷移表

| # | 出発 | 操作と条件 | 行き先 | 渡す値 | 行き先での初期化と表示 | 段階 |
|---|---|---|---|---|---|---|
| 1 | 一覧 | 行を押す | 詳細 | `varDetailId` = その行のID、`varDetailState` = `Loading` | 前のタスクを消し、読み直してから表示 | A |
| 2 | 詳細 | 読み直した結果、タスクが無い(ほかの人が削除) | 移らない | - | `NotFound`。「見つかりません」と出し、値は出さない。戻るだけができる | A |
| 3 | 詳細 | 読み直しに失敗 | 移らない | - | `LoadError`。同上 | A |
| 4 | 詳細 | 一覧へ戻る | 一覧 | なし(Bで `varDetailNotice` を空にする) | 絞り込みはそのまま。削除の確認を出したまま戻っても、次に詳細を開くと閉じている | A |
| 5 | 一覧 | 新規登録 | 登録 | `varEditMode` = `New`、`varEditId` = 空、`varEditState` = `Loading` | 全欄を初期値に戻す | B |
| 6 | 登録 | 登録に成功 | 詳細 | `varDetailId` = 登録したID、`varDetailNotice` | 読み直して表示し、「登録しました」と出す | B |
| 7 | 登録 | 入力の不足、登録に失敗 | 移らない | - | 理由を出す。入力は残る | B |
| 8 | 登録 | 取りやめ | 一覧 | なし | 何も保存しない。絞り込みはそのまま | B |
| 9 | 詳細 | 編集(`varCanEdit` のときだけ見える) | 編集 | `varEditMode` = `Edit`、`varEditId` = `varDetailId`、`varEditState` = `Loading`、`varDetailNotice` = 空 | 読み直した値を全欄に入れる | B |
| 10 | 編集 | 開いたとき、タスクが無い、読めない、権限が無くなっていた | 移らない | - | 入力欄を出さず、理由を出す。取りやめだけができる | B |
| 11 | 編集 | 保存に成功 | 詳細 | `varDetailId` = 保存したID、`varDetailNotice` | 読み直して表示し、「保存しました」と出す。権限も判定し直す | B |
| 12 | 編集 | 入力の不足、保存に失敗 | 移らない | - | 理由を出す。入力は残る | B |
| 13 | 編集 | 保存の直前に、ほかの人の変更・削除、権限の喪失が分かった | 移らない | - | **保存せずに**理由を出す。入力は残る | B |
| 14 | 編集 | 取りやめ | 詳細 | `varDetailState` = `Loading` | 読み直して表示。消されていれば #2 になる | B |
| 15 | 詳細 | 削除 → やめる | 移らない | - | 確認の欄を閉じる | B |
| 16 | 詳細 | 削除 → 削除する、成功 | 一覧 | `varDetailNotice` = 空 | 「削除しました」の通知。絞り込みはそのまま | B |
| 17 | 詳細 | 削除に失敗、権限の喪失 | 移らない | - | 理由を出す。タスクは残る | B |
| 18 | 詳細 | 削除の直前に、ほかの人の変更が分かった | 移らない | - | **削除せずに**、最新の内容を表示する | B |
| 19 | 詳細 | 削除の直前に、ほかの人の削除が分かった | 移らない | - | `NotFound` の表示に変える | B |

### 3.3 前回の値を残さない仕組み

- 移る側が `State` を `Loading` にしてから移る。値と入力欄は `Ready` のときだけ見えるので、前のタスクが一瞬見えることもない。
- 行き先の `OnVisible` が、来るたびに変数をすべて入れ直す。`State` を `Ready` にするのは、ほかの変数をすべて決めた後の、最後の1行だけにする。画面に来る経路はすべて、`varDetailId` か `varEditMode` を決めてから移る(#14だけは、変わっていない `varDetailId` をそのまま使う)。
- 入力欄は、`Default` を `varEditBase` につなぎ、`OnVisible` で `Reset` する。同じタスクをもう一度編集するときは `Default` の値が変わらないため、`Reset` が無いと前回の入力が残る。
- 読み込み中は「一覧へ戻る」と「取りやめ」を押せない。前のタスクの読み込みが、後から別のタスクの画面に入るのを防ぐ。社員の検索中も、同じ理由で「取りやめ」を押せない。

### 3.4 戻ったときの一覧

- 絞り込みは保たれる(画面を移っても、入力欄の値は残る。AC-3で確認済み)。アプリを開き直したときだけ初期値に戻る(要件9.2)。
- 登録・変更したタスクが絞り込みに合わないとき、一覧には出ない。**絞り込みを勝手に変えない。** 保存の後は必ず詳細に移り、保存した内容と「一覧の絞り込みに合わないときは、一覧に出ません」を見せる。
- 詳細を開くたびに `Refresh` するため、一覧も最新になる。その代わり、件数や内容が変わったときは、一覧のスクロール位置が先頭に戻ることがある(未検証。変わらないときは残る。10章の仮決め7)。

## 4. 権限

判定式(`varDetail` の部分は、場所により `varEditBase`、`varLatest`):

```
(!IsBlank(varDetail.担当者メールアドレス) && Lower(Trim(varDetail.担当者メールアドレス)) = Lower(User().Email)) ||
Lower(varDetail.登録者.Claims) = "i:0#.f|membership|" & Lower(User().Email)
```

- **担当者**: 両側を小文字にして比べる。`User().Email` はサインイン名で、保存する値もサインイン名の小文字(`docs/design-list.md` 5章)なので、一覧の「自分のタスク」と判定がそろう。
- **メールアドレスが空欄**: 担当者とはみなさない。名前では補わない(要件9.2)。登録者は編集できる。
- **登録者**: `Author` の `Claims` から取る。`Author.Email` は宛先のメールアドレスで、サインイン名と違う人がいるため使わない。
- `Author` の表示名は `登録者` で、`Claims` を持つ。`Modified` の表示名は `更新日時`(どちらも、公開版の `.msapp` の定義で確認済み)。`Claims` の値は `i:0#.f|membership|` + サインイン名(AC-22で確認済み)。
- 読み込み済みの1件だけを見る式で、Listへの絞り込みではない。

判定する時点は4つ: 詳細の表示(ボタンを出すか)、編集の開始、保存の直前、削除の直前。直前の2つは、読み直した最新の値で判定する。

**担当者を自分以外に変えて保存した後**: 保存はできる。詳細に移り、判定し直す。登録者でもなければ、編集と削除のボタンが消える。

## 5. 式: 段階A

### 5.1 共通の書き方

- `DetailScreenContainer1`、`EditScreenContainer1`: `ScreenContainer1` と同じプロパティ。
- ヘッダーの枠2つ: `FooterContainer1` と同じプロパティで、`Height: =64`、`LayoutGap: =8` にする。
- **ボタン**はすべて `Classic/Button`。`Button1` の `OnSelect` 以外のプロパティを写し、次を加えるか、置き換える。`BorderStyle.None` のままだと、キーボードで選んだときの枠の太さが0になり、見えない(2027-01-02、公開版で確認)。ふだんの枠は透明にする。

```yaml
AlignInContainer: =AlignInContainer.Center
BorderStyle: =BorderStyle.Solid
FillPortions: =0
FocusedBorderColor: =RGBA(50, 49, 48, 1)
FocusedBorderThickness: =2
Height: =40
LayoutMinHeight: =0
LayoutMinWidth: =0
PressedBorderColor: =RGBA(0, 0, 0, 0)
Width: =120
```

- **見出しと値**はすべて `ModernText`。次を付ける。見出しは `FontWeight: =FontWeight.Semibold`、`Size: =13`、`Height: =20`、`Wrap: =false`、値は `Size: =14`、`AutoHeight: =true`、`Wrap: =true` を加える。

```yaml
AlignInContainer: =AlignInContainer.Stretch
FillPortions: =0
LayoutMinHeight: =0
LayoutMinWidth: =0
PaddingBottom: =0
PaddingLeft: =0
PaddingRight: =0
PaddingTop: =0
```

- 画面の題(`lblDetailHeading1`、`lblEditHeading1`)は見出しの形で、`AlignInContainer: =AlignInContainer.Center`、`Size: =18`、`Width: =200`、`Height: =28`。

### 5.2 一覧の行 `btnTaskOpen1`

`TaskGallery1` の直下、`TaskRowContainer1` の後ろ(末尾)に置く。末尾は一番手前になるので、透明なボタンが行の全体を覆う。

```yaml
- btnTaskOpen1:
    Control: Classic/Button
    Properties:
      BorderColor: =RGBA(0, 0, 0, 0)
      BorderStyle: =BorderStyle.Solid
      Color: =RGBA(0, 0, 0, 0)
      DisabledBorderColor: =RGBA(0, 0, 0, 0)
      DisabledColor: =RGBA(0, 0, 0, 0)
      DisabledFill: =RGBA(0, 0, 0, 0)
      Fill: =RGBA(0, 0, 0, 0)
      FocusedBorderColor: =RGBA(0, 120, 212, 1)
      FocusedBorderThickness: =2
      Height: =Parent.TemplateHeight
      HoverBorderColor: =RGBA(0, 0, 0, 0)
      HoverColor: =RGBA(0, 0, 0, 0)
      HoverFill: =RGBA(0, 0, 0, 0.05)
      OnSelect: |-
        =Set(varDetailId, ThisItem.ID);
        Set(varDetailState, "Loading");
        Navigate(DetailScreen1, ScreenTransition.None)
      PressedBorderColor: =RGBA(0, 0, 0, 0)
      PressedColor: =RGBA(0, 0, 0, 0)
      PressedFill: =RGBA(0, 0, 0, 0.1)
      Text: |-
        ="詳細を開く: " & ThisItem.タイトル
      Width: =Parent.TemplateWidth
      X: =0
      Y: =0
```

- 文字は透明にする。画面には出ないが、読み上げとテストの手がかりになる。押した直後に一時的に無効になる間も、透明のままにする。
- キーボードで選んだ行には、太さ2の青い枠を出す。そのため `BorderStyle` は `Solid` にし、ふだんの枠は透明にする(公開した版で確認済み)。
- 行の中に「詳細」ボタンの列を足す方法はとらない。見出しと列がずれ、項番が右端でなくなる。

### 5.3 `DetailScreen1`

画面の `Fill` と `LoadingSpinnerColor` は `Screen1` と同じ。

`OnVisible`:

```
=Set(varDetailState, "Loading");
Set(varDetail, Blank());
Set(varLoadFailed, false);
Refresh(DS);
Set(varDetail, IfError(LookUp(DS, ID = varDetailId), Set(varLoadFailed, true); Blank()));
Set(varDetailState, If(varLoadFailed, "LoadError", IsBlank(varDetail), "NotFound", "Ready"))
```

一覧から受け取るのはIDだけで、値は渡さない。`Refresh` は、アプリが持っている古い値を読まないために付ける。

| コントロール | プロパティ | 値 |
|---|---|---|
| `lblDetailHeading1` | `Text` | `"タスクの詳細"` |
| `btnDetailBack1` | `Text` | `"一覧へ戻る"` |
| 同上 | `OnSelect` | `Navigate(Screen1, ScreenTransition.None)` |
| 同上 | `DisplayMode` | `If(varDetailState = "Loading", DisplayMode.Disabled, DisplayMode.Edit)` |
| `lblDetailMessage1` | 形 | 値の形。`AutoHeight` の代わりに `Height: =24` |
| `DetailBodyContainer1` | 形 | `MainContainer1` と同じプロパティに、`LayoutGap: =8`、`LayoutOverflowY: =LayoutOverflow.Scroll` を加える |
| 同上 | `Visible` | `varDetailState = "Ready"` |
| 見出し6つ | `Text` | `"作業内容"`、`"状態"`、`"優先度"`、`"担当者"`、`"期限"`、`"詳細"` |
| `lblDetailTitle1` | `Text` | `varDetail.タイトル` |
| `lblDetailStatus1` | `Text` | `varDetail.状態.Value` |
| `lblDetailPriority1` | `Text` | `varDetail.優先度.Value` |
| `lblDetailAssignee1` | `Text` | `varDetail.担当者` |
| `lblDetailDueDate1` | `Text` | `Text(varDetail.期限, "yyyy-mm-dd")` |
| `lblDetailText1` | `Text` | `varDetail.詳細` |

`lblDetailMessage1.Text`:

```
=Switch(
    varDetailState,
    "Loading", "読み込んでいます。",
    "NotFound", "このタスクは見つかりません。削除された可能性があります。一覧へ戻ってください。",
    "LoadError", "タスクを読めませんでした。一覧へ戻って、開き直してください。",
    ""
)
```

### 5.4 `App`

`App.pa.yaml` に `StartScreen: =Screen1` を加える。今は指定が無く、画面が増えると、並び順しだいで別の画面から始まるおそれがあるため。`_EditorState.pa.yaml` の `ScreensOrder` は、`Screen1`、`DetailScreen1`、`EditScreen1` の順にする。

## 6. 式: 段階B

### 6.1 `Screen1`

`HeaderContainer1` の末尾に `btnNewTask1`(5.1のボタンの形、`Text: ="新規登録"`)。

```
=Set(varEditMode, "New");
Set(varEditId, Blank());
Set(varEditState, "Loading");
Navigate(EditScreen1, ScreenTransition.None)
```

**行の右端が隠れる問題も、ここで直す**(2027-01-02、ユーザーの確認で分かった。段階Bで直すことは承認済み)。

- 一覧に縦のスクロールバーが出ると、その幅(実測15px)だけ見える範囲が狭くなり、行の枠線と、選んだときの青い枠の右端が約10px隠れる。`TaskRowContainer1` と `btnTaskOpen1` の `Width: =Parent.TemplateWidth` が、スクロールバーの幅を引いていないため。項番の文字は隠れない。
- 直し方(2027-01-02に決定): `TaskRowContainer1` と `btnTaskOpen1` の `Width` を `=Parent.TemplateWidth - 14` にし、`ColumnHeaderContainer1` の `PaddingRight` を `12` から `26` にする。見出しの灰色の帯の幅は変えない。
- 14にした理由: 幅1366では、一覧の枠の右端が1341px、行の右端が1336px。スクロールバーが17pxまでなら、見える右端は1324px以上なので、行の右端を1322pxにすれば隠れない。
- 行も見出しも、列を分ける幅が14pxずつ減るため、両者のずれは今と同じ(5px以内)で、list AC-20には影響しない計算。スクロールバーが出ないときは、行の右側に14pxの余白が増える。
- テスト用のブラウザは既定でスクロールバーを隠す。確かめるときは、`ignoreDefaultArgs: ['--hide-scrollbars']` を付けて動かす(AC-30)。

### 6.2 `DetailScreen1` に加える変更

**変えるもの**は次の4つ。Aで作ったほかの部分は変えない。

1. `OnVisible` を、次の全文に置き換える。権限を計算し終えてから、最後に `varDetailState` を決める。

```
=Set(varDetailState, "Loading");
Set(varConfirmDelete, false);
Set(varDeleting, false);
Set(varCanEdit, false);
Set(varDetail, Blank());
Set(varLoadFailed, false);
Refresh(DS);
Set(varDetail, IfError(LookUp(DS, ID = varDetailId), Set(varLoadFailed, true); Blank()));
Set(
    varCanEdit,
    !IsBlank(varDetail) && (
        (!IsBlank(varDetail.担当者メールアドレス) && Lower(Trim(varDetail.担当者メールアドレス)) = Lower(User().Email)) ||
        Lower(varDetail.登録者.Claims) = "i:0#.f|membership|" & Lower(User().Email)
    )
);
Set(varDetailState, If(varLoadFailed, "LoadError", IsBlank(varDetail), "NotFound", "Ready"))
```

2. `lblDetailMessage1.Text` の最後の `""` を `If(varDeleting, "削除しています。", varDetailNotice)` に変える。
3. `btnDetailBack1.OnSelect` を `Set(varDetailNotice, ""); Navigate(Screen1, ScreenTransition.None)` に変える。
4. `btnDetailBack1.DisplayMode` の条件を `varDetailState = "Loading" || varDeleting` に変える。

**加えるもの**

| コントロール | プロパティ | 値 |
|---|---|---|
| `btnEditTask1` | `Text` / `Visible` | `"編集"` / `varDetailState = "Ready" && varCanEdit && !varConfirmDelete` |
| `btnDeleteTask1` | `Text` / `Visible` | `"削除"` / 同上 |
| 同上 | `OnSelect` | `Set(varDetailNotice, ""); Set(varConfirmDelete, true)` |
| `DeleteConfirmContainer1` | 形 / `Visible` | ヘッダーの枠の形 / `varDetailState = "Ready" && varConfirmDelete` |
| `lblDeleteConfirm1` | `Text` | `"このタスクを削除しますか。アプリからは元に戻せません。"`。見出しの形で、`AlignInContainer: =AlignInContainer.Center`、`Width: =440` |
| `btnDeleteYes1` | `Text` / `DisplayMode` | `"削除する"` / `If(varDeleting, DisplayMode.Disabled, DisplayMode.Edit)` |
| `btnDeleteNo1` | `Text` / `DisplayMode` | `"やめる"` / 同上 |
| 同上 | `OnSelect` | `Set(varConfirmDelete, false)` |

`btnEditTask1.OnSelect`:

```
=Set(varDetailNotice, "");
Set(varEditMode, "Edit");
Set(varEditId, varDetailId);
Set(varEditState, "Loading");
Navigate(EditScreen1, ScreenTransition.None)
```

`btnDeleteYes1.OnSelect`:

```
=If(
    !varDeleting,
    Set(varDeleting, true);
    Set(varDetailNotice, "");
    Refresh(DS);
    Set(
        varLatest,
        IfError(
            LookUp(DS, ID = varDetailId),
            Set(varDetailNotice, "最新の内容を読めないため、削除していません。もう一度お試しください。");
            Blank()
        )
    );
    If(
        IsBlank(varDetailNotice),
        If(
            IsBlank(varLatest),
            Set(varDetailState, "NotFound"),
            varLatest.更新日時 <> varDetail.更新日時,
            Set(varDetail, varLatest);
            Set(
                varCanEdit,
                (!IsBlank(varLatest.担当者メールアドレス) && Lower(Trim(varLatest.担当者メールアドレス)) = Lower(User().Email)) ||
                Lower(varLatest.登録者.Claims) = "i:0#.f|membership|" & Lower(User().Email)
            );
            Set(varDetailNotice, "ほかの人が変更したため、削除していません。最新の内容を表示しています。"),
            !(
                (!IsBlank(varLatest.担当者メールアドレス) && Lower(Trim(varLatest.担当者メールアドレス)) = Lower(User().Email)) ||
                Lower(varLatest.登録者.Claims) = "i:0#.f|membership|" & Lower(User().Email)
            ),
            Set(varDetailNotice, "担当者と登録者だけが削除できます。削除していません。"),
            IfError(
                Remove(DS, varLatest),
                Set(varDetailNotice, "削除できませんでした。一覧へ戻って、残っているかを確かめてください。")
            );
            If(
                IsBlank(varDetailNotice),
                Notify("削除しました。", NotificationType.Success);
                Navigate(Screen1, ScreenTransition.None)
            )
        )
    );
    Set(varConfirmDelete, false);
    If(!IsBlank(varDetailNotice) || varDetailState <> "Ready", Set(varDeleting, false))
)
```

### 6.3 `EditScreen1`

`OnVisible`:

```
=Set(varEditState, "Loading");
Set(varEditMessage, "");
Set(varSearchMessage, "");
Set(varSearching, false);
Set(varSaving, false);
Set(varLoadFailed, false);
Set(varEditBase, Blank());
Clear(colAssigneeResults);
If(
    varEditMode = "Edit",
    Refresh(DS);
    Set(varEditBase, IfError(LookUp(DS, ID = varEditId), Set(varLoadFailed, true); Blank()))
);
Set(varAssigneeName, varEditBase.担当者);
Set(varAssigneeEmail, varEditBase.担当者メールアドレス);
Reset(txtEditTitle1);
Reset(ddEditStatus1);
Reset(ddEditPriority1);
Reset(dpEditDueDate1);
Reset(txtAssigneeSearch1);
Reset(txtEditDetail1);
Set(
    varEditState,
    If(
        varEditMode = "New", "Ready",
        varLoadFailed, "LoadError",
        IsBlank(varEditBase), "NotFound",
        (!IsBlank(varEditBase.担当者メールアドレス) && Lower(Trim(varEditBase.担当者メールアドレス)) = Lower(User().Email)) ||
        Lower(varEditBase.登録者.Claims) = "i:0#.f|membership|" & Lower(User().Email), "Ready",
        "Forbidden"
    )
)
```

登録では `varEditBase` が空なので、各欄の `Default` も空か初期値になる。

`lblEditMessage1.Text`(形は `lblDetailMessage1` と同じ):

```
=Switch(
    varEditState,
    "Loading", "読み込んでいます。",
    "NotFound", "このタスクは見つかりません。削除された可能性があります。「取りやめ」を押してください。",
    "LoadError", "タスクを読めませんでした。「取りやめ」を押して、やり直してください。",
    "Forbidden", "担当者と登録者だけが編集できます。「取りやめ」を押してください。",
    If(varSaving, "保存しています。", varEditMessage)
)
```

枠。`EditBodyContainer1` は `DetailBodyContainer1` と同じで、`LayoutGap: =12`、`Visible: =varEditState = "Ready"` にする。ほかはすべて `GroupContainer`(`AutoLayout`)で、`FillPortions: =0`、`LayoutMinHeight: =0`、`LayoutMinWidth: =0` と、次を付ける。`Height` が効くように、`AlignInContainer` は必ず書く(`docs/design-list.md` 3.4)。

| 枠 | `LayoutDirection` | `LayoutAlignItems` | `AlignInContainer` | `LayoutGap` | `Height` | `Width` |
|---|---|---|---|---|---|---|
| `EditTitleField1`、`EditDetailField1` | `Vertical` | `Stretch` | `Stretch` | 4 | 64 | 書かない |
| `EditAssigneeField1` | `Vertical` | `Stretch` | `Stretch` | 4 | 256 | 書かない |
| `EditChoiceRow1` | `Horizontal` | `Center` | `Stretch` | 16 | 64 | 書かない |
| `EditStatusField1`、`EditPriorityField1`、`EditDueDateField1` | `Vertical` | `Stretch` | `Center` | 4 | 64 | 240 |
| `AssigneeSearchRow1` | `Horizontal` | `Center` | `Stretch` | 8 | 40 | 書かない |

高さの合計は約500で、幅1366×768の画面に縦の移動なしで収まる計算(未検証)。

次の表の入力欄5つ。共通して `DisplayMode: =If(varSaving, DisplayMode.Disabled, DisplayMode.Edit)`、`AlignInContainer: =AlignInContainer.Stretch`(幅は親の枠いっぱいになるので、`Width` は書かない)、`FillPortions: =0`、`Height: =40`、`LayoutMinHeight: =0`、`LayoutMinWidth: =0`、`AccessibleLabel` は見出しと同じ文字。見出しは必須の5つに「(必須)」を付ける(例 `"作業内容(必須)"`)。

| コントロール | 種類 | プロパティ |
|---|---|---|
| `txtEditTitle1` | `ModernTextInput` | `Default: =varEditBase.タイトル`、`MaxLength: =255`、`TriggerOutput: =TriggerOutput.Keypress` |
| `txtEditDetail1` | 同上 | `Default: =varEditBase.詳細`、ほかは同上。列が1行テキストなので、1行の入力欄にする |
| `ddEditStatus1` | `ModernDropdown` | `Items: =Table({Value: "未着手"}, {Value: "作業中"}, {Value: "保留"}, {Value: "レビュー"}, {Value: "完了"}, {Value: "取消"})`、`Default: ={Value: If(varEditMode = "New", "未着手", varEditBase.状態.Value)}`、`ItemDisplayText: =ThisItem.Value` |
| `ddEditPriority1` | 同上 | `Items: =Table({Value: "高"}, {Value: "中"}, {Value: "低"})`、`Default: ={Value: If(varEditMode = "New", "中", varEditBase.優先度.Value)}`、`ItemDisplayText: =ThisItem.Value` |
| `dpEditDueDate1` | `ModernDatePicker` | `DefaultDate: =varEditBase.期限`。選んだ値は `SelectedDate`。`DateTimeZone` は既定値の `Local`(利用者の端末の時間)のまま、書かない。過去の日付も選べるままにする |

- 一覧の検索欄と違い `Keypress` にするのは、入力の直後に保存を押しても、最後の文字まで入るようにするため。
- `Default`、`DefaultDate`、`SelectedDate`、`Keypress` の名前は、`describe_control` で確認済み(2027-01-02)。`Keypress` は既定値なので、同期で省かれることがある。
- `{` を含む式は、YAMLで `|-` を使って書く(今の `ddViewFilter1` と同じ)。

ボタン:

| コントロール | プロパティ | 値 |
|---|---|---|
| `lblEditHeading1` | `Text` | `If(varEditMode = "New", "タスクの登録", "タスクの編集")` |
| `btnSaveTask1` | `Text` | `If(varEditMode = "New", "登録する", "保存する")` |
| 同上 | `DisplayMode` | `If(varEditState = "Ready" && !varSaving && !varSearching, DisplayMode.Edit, DisplayMode.Disabled)` |
| `btnCancelEdit1` | `Text` | `"取りやめ"` |
| 同上 | `DisplayMode` | `If(varEditState = "Loading" \|\| varSaving \|\| varSearching, DisplayMode.Disabled, DisplayMode.Edit)`(式では `\|\|` を `||` と書く) |
| 同上 | `OnSelect` | `If(varEditMode = "New", Navigate(Screen1, ScreenTransition.None), Set(varDetailState, "Loading"); Navigate(DetailScreen1, ScreenTransition.None))` |

### 6.4 保存 `btnSaveTask1.OnSelect`

```
=If(
    !varSaving && !varSearching,
    Set(
        varEditMessage,
        With(
            {
                wrong: Concat(
                    Filter(
                        Table(
                            {Name: "作業内容(255文字まで)", Ng: IsBlank(Trim(Substitute(txtEditTitle1.Text, UniChar(12288), " "))) || Len(txtEditTitle1.Text) > 255},
                            {Name: "状態", Ng: IsBlank(ddEditStatus1.Selected.Value)},
                            {Name: "優先度", Ng: IsBlank(ddEditPriority1.Selected.Value)},
                            {Name: "担当者(社員から選ぶ)", Ng: IsBlank(varAssigneeName) || IsBlank(varAssigneeEmail)},
                            {Name: "期限", Ng: IsBlank(dpEditDueDate1.SelectedDate)},
                            {Name: "詳細(255文字まで)", Ng: Len(txtEditDetail1.Text) > 255}
                        ),
                        Ng
                    ),
                    Name,
                    "、"
                )
            },
            If(IsBlank(wrong), "", "次の項目を確かめてください: " & wrong)
        )
    );
    If(
        IsBlank(varEditMessage),
        Set(varSaving, true);
        Set(varSaved, Blank());
        Set(varLatest, Blank());
        If(
            varEditMode = "Edit",
            Refresh(DS);
            Set(
                varLatest,
                IfError(
                    LookUp(DS, ID = varEditId),
                    Set(varEditMessage, "最新の内容を読めないため、保存していません。もう一度お試しください。");
                    Blank()
                )
            );
            If(
                IsBlank(varEditMessage),
                Set(
                    varEditMessage,
                    If(
                        IsBlank(varLatest),
                        "ほかの人がこのタスクを削除したため、保存していません。",
                        varLatest.更新日時 <> varEditBase.更新日時,
                        "ほかの人が先に変更したか、前の保存がすでに済んでいるため、保存していません。入力した内容を控えてから「取りやめ」を押し、最新の内容を見て編集し直してください。",
                        !(
                            (!IsBlank(varLatest.担当者メールアドレス) && Lower(Trim(varLatest.担当者メールアドレス)) = Lower(User().Email)) ||
                            Lower(varLatest.登録者.Claims) = "i:0#.f|membership|" & Lower(User().Email)
                        ),
                        "担当者と登録者だけが編集できます。保存していません。",
                        ""
                    )
                )
            )
        );
        If(
            IsBlank(varEditMessage),
            Set(
                varSaved,
                IfError(
                    If(
                        varEditMode = "New",
                        Patch(
                            DS,
                            Defaults(DS),
                            {
                                タイトル: TrimEnds(txtEditTitle1.Text),
                                状態: {Value: ddEditStatus1.Selected.Value},
                                優先度: {Value: ddEditPriority1.Selected.Value},
                                担当者: varAssigneeName,
                                担当者メールアドレス: Lower(Trim(varAssigneeEmail)),
                                期限: dpEditDueDate1.SelectedDate,
                                詳細: txtEditDetail1.Text
                            }
                        ),
                        Patch(
                            DS,
                            varLatest,
                            {
                                タイトル: TrimEnds(txtEditTitle1.Text),
                                状態: {Value: ddEditStatus1.Selected.Value},
                                優先度: {Value: ddEditPriority1.Selected.Value},
                                担当者: varAssigneeName,
                                担当者メールアドレス: Lower(Trim(varAssigneeEmail)),
                                期限: dpEditDueDate1.SelectedDate,
                                詳細: txtEditDetail1.Text
                            }
                        )
                    ),
                    Set(varEditMessage, "保存できませんでした。通信が切れたときは、保存だけ済んでいることがあります。一覧で確かめてから、やり直してください。");
                    Blank()
                )
            );
            If(
                IsBlank(varEditMessage) && IsBlank(varSaved.ID),
                Set(varEditMessage, "保存できたかを確かめられません。一覧で確かめてください。")
            )
        );
        If(
            IsBlank(varEditMessage),
            Set(varDetailId, varSaved.ID);
            Set(varDetailState, "Loading");
            Set(varDetailNotice, If(varEditMode = "New", "登録しました。", "保存しました。") & "一覧の絞り込みに合わないときは、一覧に出ません。");
            Navigate(DetailScreen1, ScreenTransition.None),
            Set(varSaving, false)
        )
    )
)
```

- **保存する7項目は、2つの `Patch` に同じものを直接書く。** `With` でまとめて渡すと、`compile_canvas` が「指定した列が存在しません」で失敗する(2027-01-02)。項目を変えるときは、2か所とも直す。
- **空白だけの作業内容**: 全角の空白(`UniChar(12288)`)を半角に直してから調べるので、全角だけでも空欄とみなす。保存する値は、`TrimEnds` で前後の半角の空白だけを除く。`Trim` は途中の続いた空白も1つに詰めるため、保存する値には使わない。
- **失敗したときは、画面を移らず `Reset` もしない。** 入力はそのまま残る。
- **二重押し**: `varSaving` とボタンの無効化で防ぐ。**成功したときは、`varSaving` を `false` に戻さずに詳細へ移る。** 2回目の押下は、1回目の処理が終わってから動く。先に戻すと、もう一度登録される(2027-01-02、公開版のテストで2件目の登録の通信を確認。見張りが止めたのでListには入っていない)。`varSaving` は、次に `EditScreen1` を開いたときに戻る。削除の `varDeleting` も同じ形にし、成功したときは戻さず、次に `DetailScreen1` を開いたときに戻る。
- **ほかの人の変更**: 更新日時が、編集を始めたときと同じ場合だけ保存する。読み直しから保存までの一瞬に変更された場合は防ぎきれない。
- 編集中のタスクのメールアドレスか期限が空欄なら、入れるまで保存できない(10章の仮決め4)。

### 6.5 担当者の選択

コネクタは「Office 365 ユーザー」。検索欄、検索ボタン、結果の一覧で作る。コンボボックスを使わないのは、初期値、前回の値の消し方、テストでの操作がどれも未確認で、上の部品なら使用実績があるため。

`btnAssigneeSearch1`(`Text: ="検索"`、`DisplayMode: =If(varSaving || varSearching, DisplayMode.Disabled, DisplayMode.Edit)`)の `OnSelect`:

```
=If(
    !varSaving && !varSearching,
    Clear(colAssigneeResults);
    If(
        IsBlank(Trim(txtAssigneeSearch1.Text)),
        Set(varSearchMessage, "名前の先頭の文字を入力してください。"),
        Set(varSearching, true);
        Set(varSearchMessage, "");
        IfError(
            ClearCollect(
                colAssigneeResults,
                ForAll(
                    Filter(
                        Office365ユーザー.SearchUserV2({searchTerm: Trim(txtAssigneeSearch1.Text), top: 20, isSearchTermRequired: true}).value,
                        AccountEnabled && !IsBlank(UserPrincipalName) && !IsBlank(DisplayName)
                    ),
                    {Name: DisplayName, Email: Lower(UserPrincipalName), Department: Department}
                )
            ),
            Set(varSearchMessage, "社員を検索できませんでした。もう一度お試しください。")
        );
        If(
            IsBlank(varSearchMessage),
            Set(
                varSearchMessage,
                If(IsEmpty(colAssigneeResults), "見つかりません。", "下から選んでください。20人まで出ます。")
            )
        );
        Set(varSearching, false)
    )
)
```

検索中は、検索、保存、取りやめを押せない。結果が、次に開いた画面に入るのを防ぐ。

| コントロール | 内容 |
|---|---|
| `txtAssigneeSearch1` | `ModernTextInput`。`AlignInContainer: =AlignInContainer.Center`、`FillPortions: =0`、`Height: =40`、`LayoutMinHeight: =0`、`LayoutMinWidth: =0`、`Width: =240`、`DisplayMode: =If(varSaving, DisplayMode.Disabled, DisplayMode.Edit)`、`Placeholder: ="名前の先頭の文字を入力"`、`MaxLength: =255`、`TriggerOutput: =TriggerOutput.Keypress`、`AccessibleLabel: ="担当者の検索"` |
| `lblAssigneeSearchMessage1` | 見出しの形で `FontWeight` なし、`AlignInContainer: =AlignInContainer.Center`、`Width: =400`、`Text: =varSearchMessage` |
| `lblEditAssigneeValue1` | 値の形で `Height: =24`。`Text: =If(IsBlank(varAssigneeName), "未選択", varAssigneeName & If(IsBlank(varAssigneeEmail), "(メールアドレスが無いため、選び直してください)", ""))` |
| `AssigneeResultGallery1` | `Gallery`(`Vertical`)。`Items: =colAssigneeResults`、`TemplateSize: =40`、`Height: =160`、`AlignInContainer: =AlignInContainer.Stretch`、`FillPortions: =0`、`LayoutMinHeight: =0`、`LayoutMinWidth: =0` |
| `btnAssigneePick1` | `Classic/Button`。色は `btnTaskOpen1` と同じで、`Color`、`HoverColor`、`PressedColor`、`DisabledColor` だけ `RGBA(50, 49, 48, 1)`。`DisplayMode: =If(varSaving, DisplayMode.Disabled, DisplayMode.Edit)`、`X: =0`、`Y: =0`、`Align: =Align.Left`、`Height: =Parent.TemplateHeight`、`Width: =Parent.TemplateWidth`、`Text: =ThisItem.Name & " / " & ThisItem.Department & " / " & ThisItem.Email` |
| 同上 `OnSelect` | `Set(varAssigneeName, ThisItem.Name); Set(varAssigneeEmail, ThisItem.Email); Set(varSearchMessage, ""); Clear(colAssigneeResults)` |

- **保存する値**は、表示名と、**サインイン名の小文字**。宛先のメールアドレス(`Mail`)は使わない。そのため、`Mail` が無い社員も選べる。サインイン名が無い人と、無効なアカウントは出さない。
- データソースの名前は `Office365ユーザー`。`SearchUserV2` の結果に、`AccountEnabled`、`UserPrincipalName`、`DisplayName` がある(2027-01-02、接続の追加後に `list_apis` と `describe_api` で確認済み)。

## 7. データ

### 7.1 デリゲーション

| 場所 | 読み方 | List側での処理 |
|---|---|---|
| 詳細、編集の開始、保存・削除の直前 | `LookUp(DS, ID = 変数)` | できる。`ID` は `eq` を使える(`docs/current-design.md` 3章)。右側は変数だけで、列を使わない |
| 保存、削除 | `Patch`、`Remove` | 1件を指定する操作で、絞り込みではない |
| 社員の検索 | `SearchUserV2` | Listではない。検索はコネクタ側で行い、20人で切る。その後の `Filter` は20人だけを見る |

`TaskGallery1.Items` は変えない。`docs/design-list.md` 4章の結果はそのまま有効。

### 7.2 期限の日付

- `期限` は日付だけの列で、アプリの定義も `format: date`(確認済み)。一覧の確認では、アプリは日付だけの値を送り、表示もずれなかった(`docs/design-list.md` 6章)。保存でも、期限はずれない(AC-12、14で確認済み)。
- `DateAdd` などの補正は入れない。実際にずれたと確かめてから、設計に戻す。
- 保存の後は必ず読み直して表示するので、ずれれば詳細に出る(AC-12)。

## 8. 異常時と境界値

遷移表(3.2)にあるものは省く。

| 場合 | 動き |
|---|---|
| 空白だけの作業内容(全角の空白を含む) | 空欄とみなし、保存しない。文字があれば、前後の半角の空白を除いて保存する |
| 256文字以上 | 欄に入らない。入った場合も保存しない |
| 詳細が空欄 | 保存できる |
| 期限が過去、当日 | 保存できる |
| 状態か優先度が空欄の古いタスク | 選ばれていない状態で開く(優先度はAC-29で確認済み。状態は未検証)。選ぶまで保存できない |
| 詳細画面で値が空欄 | 見出しだけが出る |
| 社員の検索の失敗、0人 | 理由を出す。ほかの入力と、選ばれている担当者は残る |
| 担当者を検索しただけで選んでいない | 担当者は変わらない |
| Listの権限が無い人の保存・削除 | 失敗のメッセージを出す |
| 入力の途中で取りやめ | 確認なしで破棄する(10章の仮決め3) |

## 9. 受け入れ条件とテスト

テスト名には、一覧のものと区別するため `edit AC-1` のように付ける。

### 9.1 段階A

| 番号 | 条件 | 区分 |
|---|---|---|
| AC-1 | 一覧の行を押すと詳細が開き、`lblDetailTitle1`、`lblDetailStatus1`、`lblDetailPriority1`、`lblDetailAssignee1`、`lblDetailDueDate1` が、押した行の文字と一致する。続けて別の行でも一致する | 自動 |
| AC-2 | 6項目の見出しがすべて出る。期限が空欄の「[一覧] 境界 空欄」では `lblDetailDueDate1` が空になる。「[検証] 共有プリンターの設定確認」では `lblDetailText1` が「期限を過ぎた未着手」になる | 自動 |
| AC-3 | 表示「完了・取消」、優先度「高」、作業内容「[一覧]」で絞り、詳細を開いて戻ると、3つの選択と一覧の行が、開く前と同じ | 自動 |
| AC-4 | 詳細を開くと、`ID` の一致だけで絞った読み取りが出る。条件の無い `$top=500` の読み取りと、Listへの書き込みは出ない | 自動 |
| AC-5 | 詳細を開くときの、IDで絞った読み取りだけを失敗させると、「タスクを読めませんでした」と出て、値は出ない。一覧へ戻り、失敗させずに開くと表示される | 自動 |
| AC-6 | 詳細画面のボタンは「一覧へ戻る」だけで、一覧に「新規登録」は無い | 自動 |
| AC-7 | 期限を入れ直した後(9.4)、既存の一覧の自動テストがすべて成功する(大量データ用の一覧AC-17〜19、22は除く) | 自動 |
| AC-8 | 幅1366×768で、一覧の見た目が変わらず、詳細の項目が重ならず切れずに見える | 手動。見た目の判断のため |
| AC-9 | デリゲーションの警告が、アプリ全体で0件(Bでも行う) | 手動。Studioを見るため |

### 9.2 段階B

| 番号 | 条件 | 区分 |
|---|---|---|
| AC-10 | 「新規登録」を押すと、見出しは「タスクの登録」、状態は「未着手」、優先度は「中」、担当者は「未選択」、ほかは空。状態の選択肢は未着手、作業中、保留、レビュー、完了、取消の6つ、優先度は高、中、低の3つだけ | 自動 |
| AC-11 | 何も入れずに「登録する」を押すと、作業内容、担当者、期限が足りないと出て、Listへの書き込みが無い。作業内容が半角の空白だけ、全角の空白だけのときも、作業内容が足りないと出る | 自動 |
| AC-12 | 自分を担当者、期限を当日として登録すると、詳細に「登録しました」と、入力したとおりの6項目が出る。一覧の「自分のタスク」に出て、「期限超過」には出ない | 自動 |
| AC-13 | 255文字の作業内容を登録でき、詳細に全文が出る。256文字は入らないか、保存されない | 自動 |
| AC-14 | 編集を開くと今の値がすべて入っている。担当者以外の5項目をすべて変え、期限は過去の日付にして保存すると、詳細に5項目とも反映され、一覧にも変更後の値が出る | 自動 |
| AC-15 | 編集で入力を変えて取りやめ、同じタスクをもう一度編集すると、元の値が出る。続けて「新規登録」を開くと、AC-10のとおりになる | 自動 |
| AC-16 | 画面2つで同じタスクの編集を開き、片方で保存した後にもう片方で保存すると、「ほかの人が先に変更した」と出る。入力は残り、Listは先の保存のまま | 自動 |
| AC-17 | 編集中にほかで削除: 画面2つの片方で編集を開き、もう片方で同じタスクを削除してから保存すると、「ほかの人がこのタスクを削除した」と出て、保存されない。「取りやめ」を押すと、詳細に「見つかりません」と出る | 自動 |
| AC-18 | 書き込みの通信を失敗させて保存すると、失敗のメッセージが出て、入力が残る。削除でも同じようにすると、メッセージが出て、タスクが残る | 自動 |
| AC-19 | 「登録する」を素早く2回押しても、登録は1件だけ | 自動 |
| AC-20 | 「削除」→「やめる」では消えない。「削除する」では一覧に移り、そのタスクが出ない | 自動 |
| AC-21 | 一覧を「完了・取消」にしてから未着手で登録すると、詳細には出る。一覧に戻ると「完了・取消」のままで、そのタスクは出ない | 自動 |
| AC-22 | メールアドレスが空欄で、自分が登録したタスクに、編集と削除のボタンが出る。編集を開いて保存を押すと、担当者を選ぶよう求められ、書き込みの通信が出ない。書き込みの通信は、テスト側で遮断しておく | 自動 |
| AC-23 | 2人で行う。(1) 2人目が `[E2E]` のタスクを、担当者を1人目にして登録できる。(2) 1人目(担当者で、登録者でない)が詳細を開くと、編集と削除が出る。(3) 1人目が担当者を2人目に変えて保存すると、詳細に2人目の名前が出て、編集と削除が消える。(4) 1人目(担当者でも登録者でもない)が一覧から開き直しても、6項目が見え、編集と削除は出ない。(5) 2人目が削除できる。2人目は管理者のロールを持つ検証用アカウントなので、**この条件では、一般社員の権限で保存できることは確かめられない**(AC-31) | 手動。サインインが2人分要るため |
| AC-24 | 社員の検索で、該当なしは「見つかりません」、空欄での検索は入力を求める文が出る | 自動 |
| AC-25 | 期限を入れ直した後(9.4)、既存の一覧の自動テスト(AC-7と同じ範囲)と、段階Aのテスト(AC-6を除く)がすべて成功する | 自動 |
| AC-26 | 幅1366×768で、登録、編集、詳細、削除の確認と、一覧の「新規登録」が、重ならず切れずに見える | 手動。見た目の判断のため |
| AC-27 | 編集できるタスクで「削除」を押し、確認を出したまま「一覧へ戻る」を押して、別の編集できるタスクを開く。開いてから表示が落ち着くまで、`DeleteConfirmContainer1` が一度も見えない。落ち着いた後は、編集と削除が出る。書き込みの通信は遮断しておく | 自動 |
| AC-28 | 一覧を開いたままほかで削除: 画面2つの片方で一覧を出したまま、もう片方でその中のタスクを削除する。片方に残っている行を押すと、「見つかりません」と出て、値は出ない | 自動 |
| AC-29 | 優先度が空欄のタスクの編集を開くと、優先度は未選択になる。そのまま保存を押すと、優先度が足りないと出る。Listを変えずに確かめるため、テスト側で読み取りの応答の優先度だけを空にし、書き込みの通信は遮断しておく | 自動 |
| AC-30 | スクロールバーを表示した幅1366×768で、行の枠線と、選んだときの青い枠の右端が、一覧の見える範囲に収まる | 自動 |
| AC-31 | 管理者のロールを持たず、Listの編集権限だけを持つ人が、`[E2E]` のタスクを登録、編集、削除できる | 手動。**未実施で、使うアカウントは未定**。AC-23とは別の確認として残す(2027-01-02、ユーザーの決定) |

日付と社員の選択が自動で操作できなければ、その操作を含む条件だけを手動に回す。

### 9.3 テストで使うコントロール名

2章の構成図の名前。特に `btnTaskOpen1`、`btnDetailBack1`、`lblDetailMessage1`、`btnNewTask1`、`btnEditTask1`、`btnDeleteTask1`、`btnDeleteYes1`、`btnDeleteNo1`、`btnSaveTask1`、`btnCancelEdit1`、`lblEditMessage1`、`txtEditTitle1`、`ddEditStatus1`、`ddEditPriority1`、`dpEditDueDate1`、`txtEditDetail1`、`txtAssigneeSearch1`、`btnAssigneeSearch1`、`btnAssigneePick1`、`lblEditAssigneeValue1`、`DeleteConfirmContainer1`。

### 9.4 テストデータ

- **A・B共通、期限の入れ直し**: 一覧のAC-6〜8は、T2の期限がテストする日でないと止まる。既存のテストの前に、承認を得て、検証役のListで次を行う。
  - 手段: `scripts/sharepoint/list-test-data.js <検証役のサイトのURL> --date=<テストする日の日本の日付>` で変更の内容を確かめ、承認の後に `--apply` を付けて動かす。実行はメイン。
  - 対象: `[一覧]` の6件のうち、T1、T5、T6(前日)、T2(当日)、T3(翌日)の**5件の期限だけ**。T4は空欄のままで、変わらない。6件とも「変更なし」なら、入れ直しは要らない。それ以外で、確認の結果がこれと違えば、動かさずにユーザーに確認する。
  - テストの日が変わったら、もう一度承認を得て行う。
- **A**: ほかに新しいデータは要らない。アプリは12件を読むだけ。
- **B**: 作業内容は `[E2E] <年月日時分秒> <条件の番号>` にする。255文字の条件も、先頭は同じにする。
- 変更・削除してよいのは、そのテストが作った `[E2E]` だけ。元の12件には書き込まない。**例外は、上の期限の入れ直しだけ。** AC-22、27、29は、書き込みの通信を遮断したうえで、既存のタスクを使ってよい(AC-22は「[一覧] 境界 当日」)。
- 自動テストの担当者は、テストで使うアカウント自身にする。ほかの人への変更は、手動のAC-23(`[E2E]` 1件)だけで行う。検索に使う文字は環境変数で実行時に渡し、コード、記録、報告に名前やメールアドレスを書かない。
- 片付けは、各テストの最後にアプリの削除で行う。失敗して残ったものは、項番を報告し、承認を得て消す。
- **Bのテストは、1回の実行ごとに、件数(1回に10件前後)を示して承認を得る。** 元の12件の数と更新日時が、期限を入れ直した後(テストの前)と、テストの後とで同じことを、読み取りだけで確かめる。
- 今の `tests/e2e/lib/traffic.js` は、書き込みがあれば止まる。この動きを既定のまま残し、書き込むテストだけが明示して許す形にする。接続先の確認は、書き込みの前にも行う。

## 10. 仮決め

| # | 内容 | 理由 | 利用者への影響 |
|---|---|---|---|
| 1 | 登録と編集は1つの画面で兼ねる | 2章 | 見出しとボタンの文字で見分ける。操作は変わらない |
| 2 | 保存した後は、一覧ではなく詳細に移る | 絞り込みに合わなくても、保存した内容を確かめられる | 続けて登録するときは、一覧に戻る操作が1回増える |
| 3 | 削除には確認を出す。入力の取りやめには出さない | 削除はアプリから戻せない。取りやめはListに影響しない | 誤って取りやめると、入力し直しになる |
| 4 | 担当者メールアドレスか期限が空欄の古いタスクは、入れるまで編集を保存できない | 要件9.2の必須に合わせる | 状態だけ変えたいときも、担当者の選び直しが要る。公開前の一括入力(要件11.2)が済めば、ほぼ起きない |
| 5 | ほかの人が先に変更したときは保存せず、編集し直してもらう | 上書きを防ぐ、いちばん単純な方法 | 入力し直しになる |
| 6 | 社員の検索は、ボタンを押して行い、20人まで。無効なアカウントは出さない | 入力のたびに通信しない | 同じ名前が多いときは、長めに入力する |
| 7 | 詳細を開くたびに、Listを読み直す | 古い値を見せない | 件数や内容が変わったときは、一覧に戻ると先頭に戻ることがある(変わらないときは、残ることを確認済み) |
| 8 | 行のどこを押しても詳細を開く | 列を増やさず、一覧の見た目を変えない | 専用のボタンは無い。指すと行の色が薄く変わる |
| 9 | 担当者でも登録者でもない人には、編集と削除のボタンを隠す | 押せないボタンを見せない | 理由の説明は出ない |
| 10 | 詳細の入力欄は1行にする | Listの列が1行テキスト | 改行は入れられない |
| 11 | 作業内容の前後の半角の空白は、除いて保存する | 前方一致の検索で見つからなくなるのを防ぐ | 入力したとおりでなく、前後の空白が消える |

## 11. 未検証の点

確認済みのこと(2027-01-02、メインが、公開版から書き出した `src/` の `.msapp` を読んだ結果):

- アプリの設定 `errorhandling` は `true` で、`IfError` を使える。
- `Author` の表示名は `登録者` で、`Claims` を持つ。`Modified` の表示名は `更新日時`。
- `DueDate` は `format: date`(日付だけ)。
- `delayloadscreens` は `true`、`keeprecentscreensloaded` は `false`。画面は遅れて読み込まれる。

公開した版(2027-01-02 17:51)で確かめたこと:

- `IfError` が、読み取りの失敗を捕まえる(AC-5)。保存と削除の失敗は下に書く。
- 新しい画面のファイルを足して `compile_canvas` で反映できる(段階A)。
- キーボードで選んだ行に青い枠が出る。`BorderStyle.None` では出ず、`Solid` に直して確かめた。Enterで詳細が開く。
- 透明なボタンを重ねても、一覧の既存テスト(AC-7)はすべて成功する。
- 詳細から戻っても、絞り込みが残る(AC-3)。スクロール位置も、件数と内容が変わらなければ残る(AC-5の記録。3回とも、開く前226px、戻った後226px)。

段階Bの公開版(2027-01-02 19:08)で確かめたこと:

- `IfError` が、保存と削除の失敗を捕まえる(AC-18)。
- `Refresh` の直後の `LookUp` が最新の値を返す(AC-16、17、28)。変数に入れたタスクから、`登録者` と `更新日時` を読める(AC-16、22)。
- 入力欄は `Reset` で戻る(AC-10、15)。優先度が空欄なら、未選択で開く(AC-29)。
- 「登録する」「削除する」を2回続けて押しても、1回だけ動く(AC-19)。「新規登録」を2回、0〜800ミリ秒の6通りの間隔で押しても、画面は止まらない。
- `新規登録` を足しても、絞り込みの欄は2段のまま(幅1366の画像)。

残っている注意(コードレビューの任意の指摘):

- 保存は成功し、直後の詳細の読み込みだけが失敗すると、「タスクを読めませんでした」だけが出て、「登録しました」が見えない。もう一度登録されるおそれがある。次にアプリを公開するときに、両方を出すように直すのがよい。
- 次の場合は、式を読んだだけで、テストしていない: 削除の直前にほかの人の変更・削除が分かったとき、直前の読み直しに失敗したとき、権限を失った後に保存・削除したとき。

| 内容 | 確かめ方 | だめだったとき | 段階 |
|---|---|---|---|
| 社員の検索の一致のしかた | AC-24 | 設計へ戻し、検索欄の案内の文を合わせる | B |
| 2人目が、共有された開発者環境のアプリを開ける | **確認済み**(2027-01-02、ユーザー。検証用アカウントで、段階Aの公開版を開けた)。段階Bの公開の後に、もう一度開く | 出た表示を見て、ライセンスか環境の権限を見直す | B |
| 削除したタスクがListのごみ箱に入る | **確認済み**(2027-01-02。テストで消した18件がすべて入っていた) | ユーザーに伝える。画面の文は「戻せません」なので変えない | B |

## 12. 既存への影響

| 対象 | 影響 |
|---|---|
| 行の見た目と最小幅 | 段階Bで、行の幅を14px短くした(6.1)。ほかは変わらない。`btnTaskOpen1` は行の枠の外にあり、列の幅の計算に入らない。指したときだけ、薄く色が変わる |
| 列見出しとの位置 | 変わらない(既存のAC-20で確かめる) |
| 絞り込みの欄 | Bで2段目の右に「新規登録」が入る。高さは128のまま |
| 既存のテスト | 前に期限の入れ直しが要る(9.4)。Aのアプリは読み取りだけなので、書き込みの見張りに触れない。行の読み取りは `TaskRowContainer1` の中だけを見るので、変わらない(Aの公開版で、17本の成功を確認済み) |
| 一覧の式 | 変えない |
| 本番役のList | 変えない。デプロイ先でも「Office 365 ユーザー」の接続が要るが、この段階では扱わない |

## 13. 変更するファイルと順番

| ファイル | A | B | 担当 |
|---|---|---|---|
| `canvas-src/Src/Screen1.pa.yaml` | 5.2 | 6.1 | `implementer` |
| `canvas-src/Src/DetailScreen1.pa.yaml` | 新規。5.3 | 6.2 | 同上 |
| `canvas-src/Src/EditScreen1.pa.yaml` | - | 新規。6.3〜6.5 | 同上 |
| `canvas-src/Src/App.pa.yaml` | 5.4 | - | 同上 |
| `canvas-src/Src/_EditorState.pa.yaml` | `DetailScreen1` | `EditScreen1` | 同上 |
| `tests/e2e/` | `detail.spec.js`、`lib/` | `edit.spec.js`、`lib/` | `tester` |
| `docs/manual-test-edit.md` | 手動の条件 | 同左 | `tester` |
| `src/` | 書き出しによる更新 | 同左 | メイン |

**段階A**

1. 人: 設計と仮決めの承認。Studioでアプリを開く
2. AI: 同期、差分の確認
3. AI: 実装と反映。デリゲーションの警告があれば、設計へ戻す
4. AI: 承認を得て公開
5. AI: 承認を得て、期限を入れ直す(9.4。検証役の5件) → AC-1〜7
6. 人: AC-8、AC-9
7. AI: コードレビュー、`src/` の更新、コミット

**段階B**

1. 人: Aの確認が済み、コミットした後に、`docs/manual-steps-edit.md` のとおり「Office 365 ユーザー」の接続を加える。**Bの実装の前に要る**
2. AI: 同期し、接続の追加のほかに差分が無いことを確かめる。`list_apis` と `describe_api` で、コネクタの名前と検索結果の項目を確かめる
3. AI: 実装と反映。警告を確かめる
4. AI: 承認を得て公開。人: アプリを開き、接続の許可を求められたら許可する
5. AI: 承認を得て、期限を入れ直す(9.4。検証役の5件) → 元の12件の数と更新日時を控える
6. AI: 承認を得て、書き込みを含む自動テスト(既存のテストも含む) → 片付けと、元の12件の確認
7. 人: AC-9、AC-23、AC-26。AC-23の2人目には、開発者環境のアプリと検証役のListを使える人が要る。2人目は、管理者のロールを持つ検証用アカウントに決まった。共有はユーザーが行う(`docs/manual-steps-edit.md` の手順3)。一般社員の権限での確認(AC-31)は残る
8. AI: コードレビュー、`src/` の更新、コミット

公開、期限の入れ直し、`[E2E]` の書き込みを含むテスト(手動のAC-23を含む)、残ったデータの削除は、設計の承認に含めず、そのつど承認を得る。
