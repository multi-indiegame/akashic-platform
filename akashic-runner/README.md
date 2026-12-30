# akashic-runner

安全な環境でアクティブインスタンスとしてふるまいます。

playToken は `akashic-server` が取得済みのものを受け取ります。
アクティブインスタンスの実行時ログは `akashic-server` に転送します。
スクリプトローディングは `akashic-server` が代理取得します。

投稿スクリプトはプレイごとに専用の worker thread で動かします。
worker が `PLAY_STALL_TIMEOUT_MS` (既定 15 秒) 応答しないときや、ヒープと外部メモリの合計が `PLAY_MAX_HEAP_MB` (既定 512 MB) を超えたとき、異常終了したときは、そのプレイだけを打ち切り、理由を content-log に残します。
常時起動型のプレイのメモリ上限は `PERSISTENT_PLAY_MAX_HEAP_MB` で、通常のプレイとは別に決めます。省略すると `PLAY_MAX_HEAP_MB` と同じです。
ゲームが `g.game.terminateGame()` で止まったときも、ゲームのエラーとしてプレイを打ち切ります。アセットを読み込めなかったときは、Akashic Engine がこの方法でゲームを止めます。常時起動型のプレイで、`endGame()` で終了を申告してから止まったときは打ち切らず、akashic-server がサイクルの終わりとして閉じます。

## 常時起動型のプレイの再開

起動要求の `persistent.type` が `"resume"` のとき、止めたプレイを続きから動かします。

1. パッシブ用の playToken で、パッシブとして一時停止のまま起動する
2. `latestFrame` (akashic-storage に Tick が届いている最後のフレーム) まで追いつく
3. 次に作る Tick のフレームを `latestFrame` の次に合わせ、同じ接続のままアクティブ用の playToken で認証し直してアクティブに切り替える
4. akashic-storage がそのフレームの Tick を受け取ったことを確かめてから、起動要求に応答する

途中で失敗したときは、起動の失敗として応答します。部屋主の Join と start メッセージは送り直しません。
