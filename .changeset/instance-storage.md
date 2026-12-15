---
"@multi-indiegame/webapp": minor
---

`@akashic-extension/instance-storage` に対応した。ゲームが保存した値は、ゲームとプレイヤーの組ごとに S3 の非公開バケット (`S3_INSTANCE_STORAGE_BUCKET`) へ保存し、ゲームを削除すると一緒に削除する。起動前に `S3_INSTANCE_STORAGE_BUCKET` の設定が必要
