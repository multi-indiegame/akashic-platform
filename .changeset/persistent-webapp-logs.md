---
"@multi-indiegame/webapp": minor
"@multi-indiegame/manager-server": minor
---

常時起動型の部屋のログを、動いている間も読めるようにした

- ログ一覧に、常時起動型の部屋を動いているものや止めてあるものも含めて出す。ログは区切りごとに、期間とエラーの有無を表示し、区切りごとにダウンロードやエラーログの表示ができる
- 区切りのログのダウンロードは、`/api/content/{id}/play/{playId}/logs` に `segment` を付けて求める
- 常時起動型の部屋でプレイヤーが不具合を報告すると、そのたびに投稿者へ通知する
- manager-server の `/content-logs/delete` は、`includeErrored` が true のとき、常時起動型の部屋のクライアントログを報告した人ごとに消す。最後の報告が保持日数を過ぎたものが対象で、件数はレスポンスの `persistentClientLogs` に出す
