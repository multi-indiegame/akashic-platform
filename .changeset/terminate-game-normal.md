---
"@multi-indiegame/akashic-runner": patch
"@multi-indiegame/webapp": patch
---

通常の部屋で、ゲームが `g.game.terminateGame()` で止まったときに、ゲームのエラーとして部屋を終えるようにした

- 部屋の記録は統計に載らず、投稿者にゲームのエラーとして通知する
- アセットを読み込めずに Akashic Engine がゲームを止めたときも同じ扱いになる
- 使い方ページに、`g.game.terminateGame()` で止まったときの扱いを載せた
