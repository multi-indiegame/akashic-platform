---
"@multi-indiegame/akashic-runner": patch
"@multi-indiegame/webapp": patch
---

通常の部屋でも、ゲームが `g.game.terminateGame()` で止まったときにゲームのエラーとして部屋を終えるようにした

- これまでは、ゲームが止まっても部屋が開いたまま残り、時間切れか部屋主が終えるまで続いていた
- アセットを読み込めずに Akashic Engine がゲームを止めたときも同じ扱いになる。記録は統計に載らず、投稿者にゲームのエラーとして通知する
- 使い方ページに、`g.game.terminateGame()` で止まったときの扱いを載せた
