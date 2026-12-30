# About

Akashic Engine のゲーム実行・終了を制御します。
ゲーム処理の実行(アクティブインスタンス)は `akashic-runner` が担います。

アクティブインスタンスと DB / S3 アクセスを分離するため、プレイの管理機能は本モジュールが担います。

## 常時起動型のプレイ

常時起動型のゲームは、ゲームごとに 1 つのプレイを投稿者の名前で動かします。時間制限・延長・参加者 0 人での終了はありません。
webapp は投稿者本人かを確かめてから、次の API を呼びます。どれも `x-akashic-internal-token` に `SERVER_WEBAPP_API_TOKEN` を付けた POST です。

| API                   | 本文                                                        | 動き                                                                                        |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `/persistent/start`   | `gameId`、`playName`・`requireSignIn`・`chatEnabled` (任意) | 最新のバージョンで最初から動かす。動いているか止めてあるプレイがあれば 409                  |
| `/persistent/stop`    | `playId`                                                    | playlog を残して止める。参加者は切断される                                                  |
| `/persistent/resume`  | `playId`                                                    | 止めたところから、止めたときのバージョンで動かす                                            |
| `/persistent/restart` | `start` と同じ                                              | 今のプレイを playlog ごと閉じ、最新のバージョンで最初から動かす。部屋の設定は省くと引き継ぐ |
| `/persistent/delete`  | `playId`                                                    | 止めてあるプレイの playlog を消し、終了済みにする                                           |

止めたプレイは同じ playId のまま再開し、最初から動かし直すと新しい playId になります。

プレイが止まると、DB の `Play.status` を `PAUSED` にし、理由を `pauseReason` に記録します。

| 止まり方                                                 | `pauseReason`   |
| -------------------------------------------------------- | --------------- |
| `/persistent/stop`、または `/end` (コンテンツの削除以外) | `OWNER`         |
| ゲームのエラー・メモリ超過                               | `GAME_ERROR`    |
| スナップショットが書かれない                             | `STALLED`       |
| akashic-storage がプレイを終えた・読み込んでいない       | `STORAGE_DOWN`  |
| akashic-runner がプレイを動かしていない                  | `RUNNER_DOWN`   |
| akashic-server の終了                                    | `MAINTENANCE`   |
| 自動で再開できなかった                                   | `RESUME_FAILED` |

`/end` の `reason` が `DEL_CONTENT` のときは、止めてあるプレイも含めて playlog ごと閉じます。

### 自動での再開

`STORAGE_DOWN`・`RUNNER_DOWN` で止まったプレイは、akashic-storage と akashic-runner に届くようになるのを待ってから、1 回だけ自動で再開します。
akashic-server は起動したときに、`MAINTENANCE`・`STORAGE_DOWN`・`RUNNER_DOWN` で止まっているプレイと、止める前に akashic-server が落ちて動いていることになっているプレイを再開します。

次のときは `pauseReason` を `RESUME_FAILED` にして止めたままにし、投稿者に通知します。

- 再開できなかった
- 10 分待っても akashic-storage か akashic-runner に届かない
- `STORAGE_DOWN`・`RUNNER_DOWN` から自動で再開して 30 分以内に、また `STORAGE_DOWN`・`RUNNER_DOWN` で止まった

### セーブ領域と生存確認

プレイの記録は Valkey に置き、S3 にはバックアップとして StartPoint を控えます。

動いている間は `PERSISTENT_SNAPSHOT_POLL_MS` ごとに akashic-storage と akashic-runner を見に行きます。

- スナップショットで新しい StartPoint が書かれていたら、akashic-storage にそれより古い記録を Valkey から消させます。
- `PERSISTENT_BACKUP_INTERVAL_MS` ごとに、最新の StartPoint を `S3_PERSISTENT_BUCKET` の `playlogs/<playId>/` に控えます。プレイを止めるときにも控えます。第 0 StartPoint は動かし始めてすぐに控えます。
- スナップショットが `PERSISTENT_STALL_TIMEOUT_MS` の間書かれなければ、プレイを止め (`STALLED`)、投稿者に通知します。自動では再開しません。
- akashic-storage がプレイを読み込んでいなければ `STORAGE_DOWN`、akashic-runner がプレイを動かしていなければ `RUNNER_DOWN` で止め、自動で再開します。どちらも、落ちて起動し直したときに起こります。

再開するとき、Valkey に記録がなければ、S3 に控えた StartPoint からプレイを作り直します。最後に控えた StartPoint のフレームまで巻き戻ります。
playlog を消すときは、控えた StartPoint も消します。

### content-log

常時起動型のプレイの content-log は、動かし始めるたび (再開を含む) と `PERSISTENT_LOG_SEGMENT_MS` ごとに区切り、区切りごとに `S3_BUCKET` の `content-logs/<contentId>/<playId>/<区切りの番号>.jsonl` へ確定します。
区切りは DB の `PlayLogSegment` に記録し、16 MB の上限も区切りごとに数えます。
区切りを確定したとき、その区切りでゲームがエラーで止まっていれば `GAME_CRASHED`、止まらずにエラーログが出ていれば `GAME_ERROR_LOGGED` を投稿者に通知します。

### サイクルとスナップショット成績

`persistent` を宣言したゲームには、akashic-runner が `g.game.external.persistent` を用意します。

| 呼び出し                                                             | 動き                                                                                                                                   |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `endGame()`                                                          | ゲームが正常に終わったと申告する。サイクルの終わりとして今のプレイを閉じて記録を確定し、最新のバージョンで新しいプレイを最初から動かす |
| `setSnapshotPlayRecord(patch)`、`setSnapshotPlayerRecord(id, patch)` | スナップショット成績を更新する。値の形と上限は scoreboard と同じ                                                                       |

`endGame()` を呼ぶゲームでは、`endGame()` から次の `endGame()` までが 1 サイクルになります。呼ばないゲームにはサイクルがなく、1 つのプレイが動き続けます。
サイクルの終わりで閉じたとき、参加者には `CYCLE_END` で終了を伝えます。新しいプレイの名前と部屋の設定は、閉じたプレイから引き継ぎます。
`endGame()` を呼ばずに `g.game.terminateGame()` でゲームが止まったとき (アセットを読み込めなかったときなど) は、ゲームのエラーとして止めます (`GAME_ERROR`)。
スナップショット成績は、届くたびに DB の `PlaySnapshotScore` を置き換えます。最新の値だけを持ち、プレイを閉じると消します。
再開で追いついている間の呼び出しは受け付けません。

### 記録 (scoreboard)

scoreboard を宣言したゲームの記録は、通常のプレイと同じく、プレイを閉じたときに 1 回だけ確定します。
動いている間は 1 分ごとに DB の `PlayScoreState` へ控え、止めるときにも控えます。再開すると控えた記録に続けて記録します。
akashic-server が急に落ちたときは、最後に控えたところまで記録が戻ります。

| 閉じ方                                  | 記録                                               |
| --------------------------------------- | -------------------------------------------------- |
| `/persistent/restart`、コンテンツの削除 | 確定する。止めてあったプレイは控えた記録で確定する |
| `/persistent/delete`                    | 確定せずに捨てる                                   |

プレイ時間は最初に動かし始めたときから数え、止めていた間も含めます。`GAME_ERROR` で止めたまま閉じたプレイは、異常終了として集計に入れません。
