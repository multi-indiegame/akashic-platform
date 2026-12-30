---
"@multi-indiegame/runner-ipc-schema": minor
"@multi-indiegame/akashic-runner": minor
---

常時起動型のプレイを、最初から始めるか、止めたところから再開できるようにした

- 起動要求に `persistent` を追加。再開するときは、パッシブ用の playToken と、Tick が届いている最後のフレームを渡す
- 再開では、パッシブで追いついてからアクティブに切り替え、akashic-storage が Tick を受け取ったことを確かめてから起動要求に応答する
- 環境変数 `PERSISTENT_PLAY_MAX_HEAP_MB`・`PERSISTENT_CATCH_UP_TIMEOUT_MS`・`PERSISTENT_CATCH_UP_MAX_STEPS`・`PERSISTENT_TICK_CHECK_TIMEOUT_MS` を追加
