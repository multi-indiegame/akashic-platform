---
"@multi-indiegame/persist-schema": minor
"@multi-indiegame/akashic-server": minor
"@multi-indiegame/webapp": minor
"@multi-indiegame/manager-server": minor
---

常時起動型のゲームで、サイクルごとのスコアボードを見られるようにした

- `ScoreCycle` を追加。サイクルを終えたプレイ 1 つにつき 1 行を持ち、サイクルごとのスコアボードの一覧と凍結の台帳に使う。`Game#cycleCount` を追加し、サイクルの通し番号を振る
- akashic-server は、ゲームの終了でサイクルを終えると、そのサイクルを `ScoreCycle` に記録する
- webapp の統計ページに「サイクル別」を追加。サイクルを選ぶと、そのサイクルの記録だけでキーごとのランキングとゲーム自体の記録を出す。見せ方は、そのサイクルが終わったときに有効だった設定で固定する。サイクルの記録は、これまでどおり歴代・直近・月別の統計にも入る
- サイクル別の集計は、サイクルが終わってから 1 日経ったあとに開かれたときと、生レコードを消す前に S3 へ凍結する。それまでは生レコードから組み立てる
- manager-server は、統計の生レコードを消す前に、その月に記録を確定したサイクルの凍結も webapp に確かめさせる。月別アーカイブの削除では、保持期間を過ぎたサイクルの台帳も消す
