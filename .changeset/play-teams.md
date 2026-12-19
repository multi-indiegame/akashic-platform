---
"@multi-indiegame/runner-ipc-schema": minor
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/akashic-runner": minor
"@multi-indiegame/akashic-server": minor
"@multi-indiegame/webapp": minor
---

`@multi-indiegame/akashic-team` を使うゲームに対応した

- 参加しているチームの名前とメンバーを、ゲーム画面の上に表示する
- 部屋チャットで、参加しているチームのメンバーだけに発言できる。チーム宛ての発言は、発言した時点のメンバーにだけ表示する
- チームの所属は `PlayTeamState` に保存し、プレイが終了すると削除する
