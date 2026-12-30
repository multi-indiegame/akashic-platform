# About

Akashic Engine の実行時情報を保管するサーバー実装です。

## Requirement

- Valkey データベース

## NOTE

Amazon ElastiCache を接続先として使用できるよう、 Valkey は Cluster Mode で動作している必要があります。

## Valkey のキー

| 接頭辞  | 対象               | storage の終了時                                         |
| ------- | ------------------ | -------------------------------------------------------- |
| `amf:`  | 通常のプレイ       | 消す                                                     |
| `amfp:` | 常時起動型のプレイ | 書きかけの Tick のチャンクを書き出し、再開できるよう残す |

キーには有効期限を付けていません。異常終了などで残った通常のプレイのキーは、storage を止めたあとに次のコマンドで消します。`amf:` で始まるキーだけを全ノードから SCAN して UNLINK するので、常時起動型のプレイのキーは残ります。FLUSHDB は常時起動型のプレイの記録まで消すため使いません。

```sh
# 消す数だけを確かめる
npm run cleanup-keys -w @multi-indiegame/akashic-storage -- --dry-run
npm run cleanup-keys -w @multi-indiegame/akashic-storage
```

## 常時起動型のプレイ

常時起動型のプレイは、管理 API の `/persistent/*` で始め、止め、再開します。API の詳細は `src/http/openapi-admin.ts` にあります。

- 始める: `/persistent/start` でアクティブ用の playToken を受け取る。
- 止める: 通常のプレイと同じ `/end` を使う。参加者には終了を伝えて切断し、キーは残す。storage が SIGTERM・SIGINT を受けたときも同じように止め、参加者には `SUSPEND` を伝える。
- 再開する: `/persistent/resume` でアクティブ用とパッシブ用の playToken、Tick が届いている最後のフレーム (`latestFrame`) を受け取る。古いアクティブ用の playToken は使えなくなる。ゲームはパッシブ用の playToken で起動して `latestFrame` まで追いつき、`setNextAge` のあとアクティブ用の playToken に認証し直してアクティブに切り替える。
- 作り直す: Valkey に記録がないときは、外部に控えた StartPoint を `/persistent/restore` に渡す。先頭は第 0 StartPoint にする。
- 古い記録を消す: 新しい StartPoint が書かれたら、その番号を `/persistent/prune` に渡す。
- 記録を消す: 止めたあとに `/persistent/delete` を呼ぶ。

再開できる位置は、Tick のチャンク (`CHUNK_SIZE` フレーム) を閉じるたびに Valkey へ書き残します。storage が SIGKILL などで急に落ちたときは、最後に閉じたチャンクの終わりまで戻り、それより後の StartPoint は再開時に使いません。
