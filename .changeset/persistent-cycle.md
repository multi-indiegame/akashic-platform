---
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/runner-ipc-schema": minor
"@multi-indiegame/akashic-server": minor
"@multi-indiegame/akashic-runner": minor
"@multi-indiegame/webapp": minor
---

常時起動型のゲームから、サイクルの区切りとスナップショット成績を受け取るようにした

- `persistent` を宣言したゲームに、akashic-runner が `g.game.external.persistent` を用意する。`endCycle()` でサイクルの区切りを、`setSnapshotPlayRecord()`・`setSnapshotPlayerRecord()` でスナップショット成績を受け取る。再開で追いついている間の呼び出しは受け付けない
- `g.game.external.persistent` は `@multi-indiegame/akashic-persistent-plugin` で組み立てる。ゲームからは拡張ライブラリ `@multi-indiegame/akashic-persistent` で呼び出せる
- akashic-server は、サイクルの区切りを受け取ると、そのプレイを閉じて記録を確定し、最新のバージョンで新しいプレイを最初から動かす
- `PlaySnapshotScore` を追加。スナップショット成績の最新の値を持ち、プレイを閉じると消す
- `StartPlayRequest#persistentExternal` を追加
- webapp は、game.json の `environment.external` の `persistent` を対応済みのプラグインとして扱う
