# CHANGELOG

## 1.30.0

### Minor Changes

- a2d38c7: `@multi-indiegame/akashic-team` を使うゲームに対応した

  - 参加しているチームの名前とメンバーを、ゲーム画面の上に表示する
  - 部屋チャットで、参加しているチームのメンバーだけに発言できる。チーム宛ての発言は、発言した時点のメンバーにだけ表示する
  - チームの所属は `PlayTeamState` に保存し、プレイが終了すると削除する

## 1.29.1

### Patch Changes

- 30a1db2: 脆弱性対応のため依存パッケージを更新した。next 16.5.1、OpenTelemetry (`@opentelemetry/instrumentation-http` 0.223.2 ほか 2.x 系の最新)、prisma 7.10.1、engine.io 6.6.13、ws 8.23.2、body-parser 2.4.0、qs 6.17.2

## 1.29.0

### Minor Changes

- 9abebb6: マイページに「チャットなどで称号を表示しない」設定を追加し、オンのときはチャットや部屋主の名前に添える称号を、自分の分も含めて返さないようにした。あわせて、チャットなどに出す称号アイコンの段位色の枠を細くした

## 1.28.0

### Minor Changes

- 2f5c97f: `Content.scoreboard` を廃止し、scoreboard を宣言しているかは `ContentExternal` の行から判定するようにした

## 1.27.0

### Minor Changes

- baf7f24: 外部プラットフォームでの起動の許可と、使用プラグインの必須 / 任意の申告を追加。外部プラットフォーム向け API (Lambda) を追加

## 1.26.5

### Minor Changes

- 35ae604: feat: スコアボードの記録を受け取り、同意と突き合わせて歴代へ反映する

  - ゲームごとの統計ページ (歴代・直近1ヶ月・月別) と、投稿者による見せ方・称号条件の設定
  - 遊んだ人のマイページ統計、称号、共有ページ

## 1.13.1

- Improve
  - `Ban` の同一論理BAN 重複登録を防止

## 1.13.0

- Feature
  - BAN 機能として `Ban` テーブルと `BanOrigin` を追加
  - 即時 BAN 用に `PlaySession` テーブル（発行した playToken の記録）を追加

## 1.12.0

- Feature
  - 通報機能として `Report` テーブルを追加
  - 問い合わせ機能として `ContactMessage` テーブルを追加

## 1.11.0

- Feature
  - ミュート機能として `Mute` テーブルを追加

## 1.10.0

- Feature
  - 部屋チャット機能として `PlayChatMessage` テーブルを追加
  - `Play` に `chatEnabled` を追加

## 1.9.0

- Feature
  - 伝言板機能として `BoardMessage` テーブルを追加

## 1.8.0

- Feature
  - `Play` に `requireSignIn` を追加

## 1.7.0

- Feature
  - `User` に `handle` を追加

## 1.6.1

- Misc
  - Update dependencies.

## 1.6.0

- Feature
  - お気に入り機能として `Favorite` テーブルを追加

## 1.5.0

- Feature
  - `Play` にログ削除日時フィールド (`logDeletedAt`) を追加

## 1.4.0

- Feature
  - `ClientLogRecord` を追加

## 1.2.0, 1.3.0

- Feature
  - `Play` にログアップロードおよびエラー有無フィールド追加

## 1.1.0

- Feature
  - `Play` に限定部屋機能用フィールドを追加

## 1.0.2

- Bug Fix
  - `User`.`email` を Optional に

## 1.0.1

- Misc
  - `*.pem` がある場合、コンテナに含めるように

## 1.0.0

公開
