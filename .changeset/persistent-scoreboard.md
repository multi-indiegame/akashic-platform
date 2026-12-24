---
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/runner-ipc-schema": minor
"@multi-indiegame/akashic-server": minor
"@multi-indiegame/akashic-runner": minor
---

常時起動型のプレイで scoreboard の記録を受け取るようにした

- `PlayScoreState` を追加。常時起動型のプレイの進行中の記録を控える
- akashic-server は、動いている間 1 分ごとと止めるときに記録を控え、再開したら控えた記録から続ける。記録はプレイを閉じたときに確定する。止めてあったプレイを閉じたときは控えた記録で確定し、`/persistent/delete` では確定せずに捨てる
- `StartPlayRequest#scoreboard.records` を追加。akashic-runner はこの記録に差分を重ねて送る
