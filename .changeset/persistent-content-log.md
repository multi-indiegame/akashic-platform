---
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/akashic-server": minor
"@multi-indiegame/manager-server": minor
---

常時起動型のプレイの content-log を区切って確定するようにした

- `PlayLogSegment` を追加。常時起動型のプレイの content-log の区切りを記録する
- akashic-server は、常時起動型のプレイを動かし始めるたびと `PERSISTENT_LOG_SEGMENT_MS` (既定は 1 日) ごとに content-log を区切り、`content-logs/<contentId>/<playId>/<区切りの番号>.jsonl` へ確定する。16 MB の上限も区切りごとに数える
- 区切りを確定したとき、その区切りでゲームがエラーで止まっていれば `GAME_CRASHED`、止まらずにエラーログが出ていれば `GAME_ERROR_LOGGED` を通知する
- manager-server の `/content-logs/delete` は、保存期間を過ぎた区切りも消し、その件数を `segments` で返す
- akashic-server を止めるときは、通常のプレイも含めて content-log を S3 に確定し終えてから終了する
