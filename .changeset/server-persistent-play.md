---
"@multi-indiegame/akashic-server": minor
---

常時起動型のプレイを動かせるようにした

- API `/persistent/start`・`/persistent/stop`・`/persistent/resume`・`/persistent/restart`・`/persistent/delete` を追加。常時起動型のプレイには時間制限・延長・参加者 0 人での終了がない
- 止めたプレイは `Play.status` を `PAUSED` にし、止まった理由を `pauseReason` に記録する。ゲームのエラー、akashic-storage の終了、akashic-server の終了でも、playlog を残して止める
- `/end` は常時起動型のプレイを止める。`reason` が `DEL_CONTENT` のときは playlog ごと閉じる
- 常時起動型のゲームを `/start` で動かそうとすると 400 を返す
- スナップショットで新しい StartPoint が書かれたら、akashic-storage に古い記録を消させる。スナップショットが 30 分書かれなければプレイを止めて投稿者に通知する
- バックアップとして、第 0 StartPoint と最新の StartPoint を 30 分ごとと止めるときに S3 に控える。再開するとき Valkey に記録がなければ、控えた StartPoint から作り直す
- 環境変数 `S3_PERSISTENT_BUCKET`・`PERSISTENT_SNAPSHOT_POLL_MS`・`PERSISTENT_BACKUP_INTERVAL_MS`・`PERSISTENT_STALL_TIMEOUT_MS` を追加
- 環境変数 `INTERNAL_WEBAPP_URL`・`INTERNAL_CONTENT_BASE_URL` を追加。常時起動型のプレイを動かすときに akashic-runner へ渡す URL を組み立てる
