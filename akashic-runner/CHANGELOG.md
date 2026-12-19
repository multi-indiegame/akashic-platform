# CHANGELOG

## 1.3.0

### Minor Changes

- a2d38c7: `@multi-indiegame/akashic-team` を使うゲームに対応した

  - 参加しているチームの名前とメンバーを、ゲーム画面の上に表示する
  - 部屋チャットで、参加しているチームのメンバーだけに発言できる。チーム宛ての発言は、発言した時点のメンバーにだけ表示する
  - チームの所属は `PlayTeamState` に保存し、プレイが終了すると削除する

### Patch Changes

- Updated dependencies [a2d38c7]
  - @multi-indiegame/runner-ipc-schema@1.2.0

## 1.2.1

### Patch Changes

- 30a1db2: 脆弱性対応のため依存パッケージを更新した。next 16.5.1、OpenTelemetry (`@opentelemetry/instrumentation-http` 0.223.2 ほか 2.x 系の最新)、prisma 7.10.1、engine.io 6.6.13、ws 8.23.2、body-parser 2.4.0、qs 6.17.2

## 1.2.0

### Minor Changes

- 94e5123: 投稿スクリプトをプレイごとの worker thread で動かし、無限ループや異常終了が起きたときはそのプレイだけを打ち切るようにした

## 1.1.1

### Patch Changes

- b06da70: storage との接続が切れたプレイの停止が返らない問題と、storage へつながらないときに起動が返らない問題を修正
- b06da70: 投稿スクリプトの無限ループなどでメインスレッドが止まったとき、プロセスを強制終了して再起動に任せるようにした
- Updated dependencies [b06da70]
  - @multi-indiegame/playlog-client@2.0.1

## 1.1.0

### Minor Changes

- 35ae604: feat: スコアボードの記録を受け取り、同意と突き合わせて歴代へ反映する

  - ゲームごとの統計ページ (歴代・直近1ヶ月・月別) と、投稿者による見せ方・称号条件の設定
  - 遊んだ人のマイページ統計、称号、共有ページ

### Patch Changes

- Updated dependencies [35ae604]
  - @multi-indiegame/runner-ipc-schema@1.1.0

## 1.0.2

- Fix
  - content-log を分割して akashic-server に送信するよう修正

## 1.0.1

- Misc
  - `playlogClient-like` の更新に伴う再ビルド

## 1.0.0

公開
