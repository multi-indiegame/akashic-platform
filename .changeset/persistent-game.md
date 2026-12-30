---
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/webapp": minor
---

常時起動型のゲームを投稿できるようにした

- `supportedModes` が `["multi_persistent"]` のゲームを、常時起動型として `Game.persistent` に記録する。`"multi_persistent"` とほかのモードを並べた game.json は受け付けない
- 常時起動型かどうかは最初の投稿で決まる。切り替わるバージョンへの更新は受け付けない
- ゲームが一時停止されたときは、終了とは別の文言で参加者に知らせる
- 通知の種類 `PLAY_PAUSED` を追加
