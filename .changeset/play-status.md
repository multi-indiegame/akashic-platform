---
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/webapp": patch
"@multi-indiegame/akashic-server": patch
"@multi-indiegame/manager-server": patch
---

`Play` の `isActive` を `status` (`ACTIVE`・`PAUSED`・`CLOSED`) に置き換えた。マイグレーションで、`isActive` が true の行は `ACTIVE`、false の行は `CLOSED` に移す。`PAUSED` は常時起動型のプレイが止まっている間の状態で、止まった理由と時刻を `pauseReason`・`pausedAt` に記録する。常時起動型のプレイがセーブ領域に控えた StartPoint の位置と時刻を `savedFrame`・`snapshotSavedAt` に記録する
