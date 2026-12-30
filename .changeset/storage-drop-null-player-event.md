---
"@multi-indiegame/akashic-storage": patch
---

tick の書き込み権限がない接続から届いた、playerId が null のイベントを捨てるようにした。playerId が null のイベントは active インスタンスが送ったものとして扱われるため。視聴側のクライアントは自分の playerId を付けて送るので、影響しない
