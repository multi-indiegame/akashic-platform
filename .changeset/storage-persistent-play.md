---
"@multi-indiegame/akashic-storage": minor
---

常時起動型のプレイを、storage の再起動をまたいで続けられるようにした

- 管理 API に `/persistent/start`・`/persistent/resume`・`/persistent/restore`・`/persistent/status`・`/persistent/startpoint`・`/persistent/prune`・`/persistent/delete` を追加
- 常時起動型のプレイのキーは `amfp:` で始まる。`/end` や SIGTERM・SIGINT で止めてもキーを残し、参加者には `SUSPEND` を伝える
- 通常のプレイのキー (`amf:`) だけを全ノードから消す `npm run cleanup-keys` を追加
- 環境変数 `ADMIN_BODY_LIMIT` (既定 `64mb`)・`PERSISTENT_PRUNE_RETENTION_MS` (既定 `60000`) を追加
- イベントのない Tick が続いても、チャンクの区切りを越えた時点でチャンクを Valkey へ書き出すようにした
