import { prisma } from "@multi-indiegame/persist-schema";
import type {
    PersistentStorageClient,
    StartPointSummary,
} from "./persistentStorage";
import type { PersistentSaveArea } from "./persistentSaveArea";

export interface PersistentWatcherOptions {
    /** storage に新しい StartPoint があるか見に行く間隔 */
    pollIntervalMs: number;
    /** 最新の StartPoint をセーブ領域に控える間隔 */
    backupIntervalMs: number;
    /** スナップショットがこの時間書かれなければ、プレイを止める */
    stallTimeoutMs: number;
}

/**
 * 見張りで見つけた、プレイを続けられない理由
 */
export type PersistentWatchFailure = "STALLED" | "STORAGE_DOWN" | "RUNNER_DOWN";

interface PersistentWatcherParameterObject extends PersistentWatcherOptions {
    playId: number;
    storage: PersistentStorageClient;
    saveArea: PersistentSaveArea;
    /** セーブ領域に控えた最新の StartPoint のフレーム。まだ何も控えていなければ null */
    savedFrame: number | null;
    /** runner がプレイを動かしているか。runner に届かなければ例外を投げる */
    hasRunnerPlay: () => Promise<boolean>;
    onFailed: (failure: PersistentWatchFailure) => void;
}

/**
 * 動いている常時起動型のプレイを見張る。
 *
 * - スナップショットで新しい StartPoint が書かれたら、Valkey から古い記録を消させる
 * - 一定の間隔で、最新の StartPoint をセーブ領域に控える。第 0 StartPoint は最初に控える
 * - スナップショットが長く書かれなければ、ゲームが止まっているとみなす
 * - storage や runner がプレイを持っていなければ、落ちて起動し直したとみなす
 */
export class PersistentWatcher {
    _param: PersistentWatcherParameterObject;
    _savedFrame: number | null;
    _seenFrame?: number;
    _lastSnapshotAt = 0;
    _lastBackupAt = 0;
    _intervalId?: NodeJS.Timeout;
    _checking?: Promise<void>;

    constructor(param: PersistentWatcherParameterObject) {
        this._param = param;
        this._savedFrame = param.savedFrame;
    }

    start() {
        // WHY: 動かし始めた時点から数える。止めていた間はスナップショットを書けない
        this._lastSnapshotAt = Date.now();
        this._lastBackupAt = Date.now();
        this._intervalId = setInterval(() => {
            if (!this._checking) {
                this._checking = this._check().finally(() => {
                    this._checking = undefined;
                });
            }
        }, this._param.pollIntervalMs);
    }

    async stop() {
        if (this._intervalId) {
            clearInterval(this._intervalId);
            this._intervalId = undefined;
        }
        await this._checking;
    }

    /**
     * 間隔を待たずに、最新の StartPoint をセーブ領域に控える
     */
    async backup() {
        const status = await this._param.storage.status(this._param.playId);
        if (!status) {
            return;
        }
        await this._backupZeroth(status.firstStartPoint);
        await this._backupLatest(status.latestStartPoint);
    }

    async _check() {
        const { playId } = this._param;
        let failure: PersistentWatchFailure | undefined;
        try {
            failure = await this._watch();
        } catch (err) {
            console.warn(
                `failed to watch persistent play (playId = "${playId}")`,
                err,
            );
        }
        if (
            !failure &&
            Date.now() - this._lastSnapshotAt >= this._param.stallTimeoutMs
        ) {
            console.warn(
                `no snapshot was written for ${this._param.stallTimeoutMs} ms (playId = "${playId}")`,
            );
            failure = "STALLED";
        }
        if (failure && this._intervalId) {
            clearInterval(this._intervalId);
            this._intervalId = undefined;
            this._param.onFailed(failure);
        }
    }

    async _watch(): Promise<PersistentWatchFailure | undefined> {
        const { playId, storage } = this._param;
        const status = await storage.status(playId);
        // WHY: 起動し直した storage は、Valkey に記録が残っていてもプレイを読み込んでいない
        if (!status?.loaded) {
            console.warn(
                `storage does not hold the persistent play (playId = "${playId}")`,
            );
            return "STORAGE_DOWN";
        }
        if (!(await this._param.hasRunnerPlay())) {
            console.warn(
                `runner does not hold the persistent play (playId = "${playId}")`,
            );
            return "RUNNER_DOWN";
        }
        const { firstStartPoint, latestStartPoint } = status;
        await this._backupZeroth(firstStartPoint);
        if (!latestStartPoint) {
            return undefined;
        }
        if (this._seenFrame == null) {
            this._seenFrame = latestStartPoint.frame;
        } else if (latestStartPoint.frame > this._seenFrame) {
            this._seenFrame = latestStartPoint.frame;
            this._lastSnapshotAt = Date.now();
            try {
                await storage.prune(playId, latestStartPoint.id);
            } catch (err) {
                // 消せなかった記録は、次のスナップショットのときにまとめて消える
                console.warn(
                    `failed to prune persistent play (playId = "${playId}")`,
                    err,
                );
            }
        }
        if (Date.now() - this._lastBackupAt >= this._param.backupIntervalMs) {
            await this._backupLatest(latestStartPoint);
            this._lastBackupAt = Date.now();
        }
        return undefined;
    }

    async _backupZeroth(firstStartPoint: StartPointSummary | null) {
        const { playId, storage, saveArea } = this._param;
        if (this._savedFrame != null || firstStartPoint?.frame !== 0) {
            return;
        }
        await saveArea.putStartPoint(
            playId,
            "zeroth",
            await storage.readStartPoint(playId, firstStartPoint.id),
        );
        await prisma.play.update({
            where: { id: playId },
            data: { savedFrame: 0 },
        });
        this._savedFrame = 0;
    }

    async _backupLatest(latestStartPoint: StartPointSummary | null) {
        const { playId, storage, saveArea } = this._param;
        if (
            this._savedFrame == null ||
            !latestStartPoint ||
            latestStartPoint.frame <= this._savedFrame
        ) {
            return;
        }
        await saveArea.putStartPoint(
            playId,
            "latest",
            await storage.readStartPoint(playId, latestStartPoint.id),
        );
        await prisma.play.update({
            where: { id: playId },
            data: {
                savedFrame: latestStartPoint.frame,
                snapshotSavedAt: new Date(),
            },
        });
        this._savedFrame = latestStartPoint.frame;
    }
}
