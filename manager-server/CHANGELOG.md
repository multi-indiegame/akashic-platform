# CHANGELOG

## 1.3.5

### Patch Changes

- Updated dependencies [a2d38c7]
  - @multi-indiegame/persist-schema@1.30.0

## 1.3.4

### Patch Changes

- 30a1db2: 脆弱性対応のため依存パッケージを更新した。next 16.5.1、OpenTelemetry (`@opentelemetry/instrumentation-http` 0.223.2 ほか 2.x 系の最新)、prisma 7.10.1、engine.io 6.6.13、ws 8.23.2、body-parser 2.4.0、qs 6.17.2
- Updated dependencies [30a1db2]
  - @multi-indiegame/persist-schema@1.29.1

## 1.3.3

### Patch Changes

- Updated dependencies [9abebb6]
  - @multi-indiegame/persist-schema@1.29.0

## 1.3.2

### Patch Changes

- Updated dependencies [2f5c97f]
  - @multi-indiegame/persist-schema@1.28.0

## 1.3.1

### Patch Changes

- Updated dependencies [baf7f24]
  - @multi-indiegame/persist-schema@1.27.0

## 1.3.0

### Minor Changes

- 35ae604: feat: スコアボードの記録を受け取り、同意と突き合わせて歴代へ反映する

  - ゲームごとの統計ページ (歴代・直近1ヶ月・月別) と、投稿者による見せ方・称号条件の設定
  - 遊んだ人のマイページ統計、称号、共有ページ

### Patch Changes

- Updated dependencies [35ae604]
  - @multi-indiegame/persist-schema@1.26.5

## 1.2.0

- Feature
  - 終了済みの部屋に残った部屋チャットを削除する `GET /play-chats/delete` を追加

## 1.1.1

- Misc
  - Update dependencies.

## 1.1.0

- Feature
  - Content Log, Client Log を削除する `/content-logs/delete` を追加

## 1.0.0

公開
