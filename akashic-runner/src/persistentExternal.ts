import {
    PersistentPlugin,
    type PersistentExternal,
    type ScoreboardLimits,
} from "@multi-indiegame/akashic-persistent-plugin";
import type { ScoreboardPatch } from "@multi-indiegame/runner-ipc-schema";

/** `g.game.external.persistent` が受け取ったものの送り先 */
export interface PersistentSink {
    endGame(): void;
    updateSnapshotPlay(patch: ScoreboardPatch): void;
    updateSnapshotPlayer(playerId: string, patch: ScoreboardPatch): void;
}

export interface PersistentExternalParameterObject {
    playId: number;
    sink: PersistentSink;
    limits?: ScoreboardLimits;
    /**
     * ゲームからの申告を受け付けるか。
     *
     * WHY: 再開で追いついている間は、止める前と同じ処理をゲームがやり直すので、
     * 申告済みの終了をもう一度申告しうる。受け付けると、続きから動かした
     * プレイをすぐに閉じてしまう
     */
    accepts: () => boolean;
}

/** 常時起動型のプレイで、アクティブインスタンスの `g.game.external.persistent` に入れる値を作る */
export function createPersistentExternal(
    param: PersistentExternalParameterObject,
): PersistentExternal {
    const { sink, accepts } = param;
    const plugin = new PersistentPlugin({
        limits: param.limits,
        backend: {
            endGame: () => sink.endGame(),
            record: (subject, patch, rejected) => {
                for (const entry of rejected) {
                    console.warn("スナップショット成績の値を破棄しました", {
                        playId: param.playId,
                        key: entry.key,
                        reason: entry.reason,
                    });
                }
                if (subject.kind === "play") {
                    sink.updateSnapshotPlay(patch);
                } else {
                    sink.updateSnapshotPlayer(subject.playerId, patch);
                }
            },
        },
    });
    const external = plugin.createExternal();
    return {
        endGame: () => {
            if (accepts()) {
                external.endGame();
            }
        },
        setSnapshotPlayRecord: (patch) => {
            if (accepts()) {
                external.setSnapshotPlayRecord(patch);
            }
        },
        setSnapshotPlayerRecord: (playerId, patch) => {
            if (accepts()) {
                external.setSnapshotPlayerRecord(playerId, patch);
            }
        },
        ...(external.limits && { limits: external.limits }),
    };
}
