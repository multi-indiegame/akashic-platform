# CHANGELOG

## 2.4.0

### Minor Changes

- a2d38c7: `@multi-indiegame/akashic-team` を使うゲームに対応した

  - 参加しているチームの名前とメンバーを、ゲーム画面の上に表示する
  - 部屋チャットで、参加しているチームのメンバーだけに発言できる。チーム宛ての発言は、発言した時点のメンバーにだけ表示する
  - チームの所属は `PlayTeamState` に保存し、プレイが終了すると削除する

### Patch Changes

- Updated dependencies [a2d38c7]
  - @multi-indiegame/runner-ipc-schema@1.2.0
  - @multi-indiegame/persist-schema@1.30.0
  - @multi-indiegame/scoreboard-schema@1.1.5

## 2.3.5

### Patch Changes

- 30a1db2: 脆弱性対応のため依存パッケージを更新した。next 16.5.1、OpenTelemetry (`@opentelemetry/instrumentation-http` 0.223.2 ほか 2.x 系の最新)、prisma 7.10.1、engine.io 6.6.13、ws 8.23.2、body-parser 2.4.0、qs 6.17.2
- Updated dependencies [30a1db2]
  - @multi-indiegame/persist-schema@1.29.1
  - @multi-indiegame/scoreboard-schema@1.1.4

## 2.3.4

### Patch Changes

- Updated dependencies [9abebb6]
  - @multi-indiegame/persist-schema@1.29.0
  - @multi-indiegame/scoreboard-schema@1.1.3

## 2.3.3

### Patch Changes

- Updated dependencies [2f5c97f]
  - @multi-indiegame/persist-schema@1.28.0
  - @multi-indiegame/scoreboard-schema@1.1.2

## 2.3.2

### Patch Changes

- Updated dependencies [baf7f24]
  - @multi-indiegame/persist-schema@1.27.0
  - @multi-indiegame/scoreboard-schema@1.1.1

## 2.3.1

### Patch Changes

- b06da70: storage との接続が切れたプレイの停止が返らない問題と、storage へつながらないときに起動が返らない問題を修正

## 2.3.0

### Minor Changes

- 35ae604: feat: スコアボードの記録を受け取り、同意と突き合わせて歴代へ反映する

  - ゲームごとの統計ページ (歴代・直近1ヶ月・月別) と、投稿者による見せ方・称号条件の設定
  - 遊んだ人のマイページ統計、称号、共有ページ

### Patch Changes

- Updated dependencies [35ae604]
  - @multi-indiegame/persist-schema@1.26.5
  - @multi-indiegame/runner-ipc-schema@1.1.0
  - @multi-indiegame/scoreboard-schema@1.1.0

## 2.2.1

- Misc
  - `@multi-indiegame/akashic-player-ban` プラグイン対応のために `akashic-storage` への中継APIを追加

## 2.2.0

- Feature
  - 即時 BAN 用に webapp 認証の `/kick?playId&playToken` を追加し、storage admin の `/kick` へ転送する

## 2.1.2

- Fix
  - akashic-runner から content-log を分割して受信するよう修正

## 2.1.1

- Misc
  - `playlogClient-like` の更新に伴う再ビルド

## 2.1.0

- Feature
  - 部屋作成時に部屋チャット有効・無効設定を受け取れるよう修正

## 2.0.0

- Change
  - 環境変数名変更
    - `SERVER_API_TOKEN` -> `SERVER_WEBAPP_API_TOKEN`

- Refactor
  - アクティブインスタンス機能を `akashic-runner` に委譲

## 1.5.0

- Feature
  - ゲスト参加禁止部屋を作成できるように

## 1.4.1

- Improve
  - 5分間参加者がいなければ自動部屋終了

## 1.4.0

- Feature
  - トレース記録用設定追加

## 1.3.6

- Improve
  `playlogClient` の `maxPreservingTickSize` を設定する環境変数 (`MAX_PRESERVING_TICK_SIZE`) を追加。未設定時は `0`

## 1.3.5

- Misc
  - Update dependencies.

## 1.3.4

- Improve
  - HTTPレスポンス時、明示的に Content-Type を指定するよう修正

## 1.3.3

- Improve
  - `console.error` 出力の場合、スタックトレースを追加出力するよう修正

## 1.3.2

- Feature
  - プレイ終了時、プレイヤーからログ報告があった場合、ゲーム投稿主に通知するよう修正

## 1.3.1

- Feature
  - プレイのゲームログを S3 にアップロードする機能を追加
  - アクティブインスタンスが異常終了（`errorTrigger` でcatch）するか、プレイ中に `console.error` が出力された場合、通知レコードを作成するよう修正

## 1.3.0

- Feature
  - ユーザー投稿ゲームのログに PlayID, ContentID を埋め込む機能を追加

## 1.2.0

- Feature
  - 入室にキーワードが必要な限定部屋を作成する機能を追加

## 1.1.0

- Misc
  - `akashic-storage` の Socket.IO 接続先 URL 変更にともなう接続先変更

## 1.0.2

- Misc
  - `*.pem` をカレントディレクトリに配置するよう修正

## 1.0.1

- Misc
  - `*.pem` がある場合、コンテナに含めるように

## 1.0.0

公開
