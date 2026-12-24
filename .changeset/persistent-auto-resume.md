---
"@multi-indiegame/akashic-server": minor
"@multi-indiegame/akashic-runner": minor
---

akashic-storage や akashic-runner が落ちて止まった常時起動型のプレイを、自動で再開するようにした

- akashic-runner に `GET /plays/:playId` を追加。プレイを動かしていれば 200、動かしていなければ 404 を返す
- akashic-server は、akashic-storage がプレイを読み込んでいないときは `STORAGE_DOWN`、akashic-runner がプレイを動かしていないときは `RUNNER_DOWN` でプレイを止める。どちらも、両方に届くようになってから 1 回だけ自動で再開する
- akashic-server は起動したときに、`MAINTENANCE`・`STORAGE_DOWN`・`RUNNER_DOWN` で止まっているプレイと、動いていることになったまま残っているプレイを再開する
- 再開できなかったとき、10 分待っても届かないとき、落ちて止まったプレイを自動で再開してから 30 分以内にまた落ちたときは、`RESUME_FAILED` にして投稿者に通知する
