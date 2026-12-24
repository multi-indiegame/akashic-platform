import {
    ClusterBatch,
    GlideClusterClient,
    GlideString,
} from "@valkey/valkey-glide";
import type { StartPoint } from "@akashic/amflow";
import { Tick, TickIndex } from "@akashic/playlog";
import {
    genKey,
    PermissionType,
    PERSISTENT_KEY_PREFIX,
    PersistentValkeyKey,
} from "./valkeySchema";
import {
    StartPointIndexEntry,
    ValkeyAMFlowStore,
    ValkeyAMFlowStoreParameterObject,
} from "./ValkeyAMFlowStore";

export type PersistentPlayErrorCode =
    | "AlreadyExists"
    | "NoSavedState"
    | "Running"
    | "Busy"
    | "NotRunning"
    | "StartPointNotFound"
    | "InvalidStartPoints";

export class PersistentPlayError extends Error {
    code: PersistentPlayErrorCode;

    constructor(code: PersistentPlayErrorCode, message: string) {
        super(message);
        this.name = "PersistentPlayError";
        this.code = code;
    }
}

export interface PersistentValkeyAMFlowStoreParameterObject extends ValkeyAMFlowStoreParameterObject {
    /**
     * 古い記録を消すときに、この時間内に置かれた StartPoint と、
     * そこから続く Tick を残す (ミリ秒)
     */
    pruneRetentionMs: number;
}

interface PersistentState {
    /** Tick がすべて Valkey にある最後のフレーム */
    committedFrame: number;
    nextStartPointId: number;
    /** 最後に Valkey へ書いたチャンクの番号 */
    lastChunkIndex: number;
    /** 古い記録を消したあと、Valkey に残っている最初のチャンクの番号 */
    firstChunkIndex: number;
}

export interface StartPointSummary {
    id: number;
    frame: number;
    timestamp: number;
    putAt: number;
}

export interface PersistentPlayStatus {
    /** storage がこのプレイを読み込んで動かしているか */
    loaded: boolean;
    latestFrame: number;
    committedFrame: number;
    firstStartPoint: StartPointSummary | null;
    latestStartPoint: StartPointSummary | null;
    startPointCount: number;
}

const hashTag = (playId: string) => `{${playId}}`;
const stateKey = (playId: string) =>
    genKey(PersistentValkeyKey.State, hashTag(playId));
const startPointIndexKey = (playId: string) =>
    genKey(PersistentValkeyKey.StartPointIndex, hashTag(playId));
const tokensKey = (playId: string) =>
    genKey(PersistentValkeyKey.Tokens, hashTag(playId));
const startPointKey = (playId: string, id: number) =>
    genKey(PersistentValkeyKey.StartPoint, hashTag(playId), id);
const tickChunkKey = (playId: string, chunkIndex: number) =>
    genKey(PersistentValkeyKey.TickChunk, hashTag(playId), chunkIndex);

const toStr = (value: GlideString) => value.toString();

/**
 * hgetall の結果を Record にする。クライアントの hgetall は `{ field, value }`、
 * まとめ読みの結果は `{ key, value }` の配列で返る
 */
const toHashRecord = (data: unknown) => {
    const record: Record<string, string> = {};
    const entries = (data ?? []) as {
        field?: GlideString;
        key?: GlideString;
        value: GlideString;
    }[];
    for (const { field, key, value } of entries) {
        record[toStr((field ?? key)!)] = toStr(value);
    }
    return record;
};

const parseState = (record: Record<string, string>): PersistentState => ({
    committedFrame: parseInt(record.committedFrame),
    nextStartPointId: parseInt(record.nextStartPointId),
    lastChunkIndex: parseInt(record.lastChunkIndex),
    firstChunkIndex: parseInt(record.firstChunkIndex),
});

const toStateRecord = (state: Partial<PersistentState>) => {
    const record: Record<string, string> = {};
    for (const [field, value] of Object.entries(state)) {
        record[field] = value.toString();
    }
    return record;
};

const parseIndex = (record: Record<string, string>) =>
    Object.entries(record)
        .map(([id, value]): StartPointIndexEntry => {
            const { frame, timestamp, putAt } = JSON.parse(value) as Omit<
                StartPointIndexEntry,
                "id"
            >;
            return { id: parseInt(id), frame, timestamp, putAt };
        })
        .sort((a, b) => a.id - b.id);

const toIndexValue = (entry: StartPointIndexEntry) =>
    JSON.stringify({
        frame: entry.frame,
        timestamp: entry.timestamp,
        putAt: entry.putAt,
    });

const toSummary = (
    entry: StartPointIndexEntry | undefined,
): StartPointSummary | null =>
    entry
        ? {
              id: entry.id,
              frame: entry.frame,
              timestamp: entry.timestamp,
              putAt: entry.putAt,
          }
        : null;

const escapeGlob = (str: string) => str.replace(/[*?[\]\\]/g, "\\$&");

/**
 * アトミックなまとめ書き・まとめ読みとして実行する。
 * まとめ読みは primary に届くので、書いた直後の値を読める
 * (接続は replica を優先して読む設定にしている)
 */
const execAtomic = async (
    valkey: GlideClusterClient,
    build: (batch: ClusterBatch) => ClusterBatch,
) => {
    const result = await valkey.exec(build(new ClusterBatch(true)), true);
    return result ?? [];
};

const readSavedState = async (valkey: GlideClusterClient, playId: string) => {
    const [state, index] = await execAtomic(valkey, (batch) =>
        batch.hgetall(stateKey(playId)).hgetall(startPointIndexKey(playId)),
    );
    const stateRecord = toHashRecord(state);
    if (Object.keys(stateRecord).length === 0) {
        return null;
    }
    return {
        state: parseState(stateRecord),
        index: parseIndex(toHashRecord(index)),
    };
};

/**
 * 確定フレームより後の Tick に依存する StartPoint は、その Tick を失っているため使えない
 */
const isUsableStartPoint = (
    entry: StartPointIndexEntry,
    committedFrame: number,
) => entry.frame <= committedFrame + 1;

/**
 * 常時起動型のプレイの playlog を Valkey に置く。
 *
 * storage の再起動をまたいで続けられるよう、通常のプレイではメモリにしか
 * 持たない状態 (確定フレーム・次の StartPoint 番号・チャンク番号) と
 * StartPoint の索引も Valkey に書く。本体と状態は同じハッシュタグに置き、
 * 1 回のアトミックなまとめ書きで書く。終了時もキーは消さない。
 */
export class PersistentValkeyAMFlowStore extends ValkeyAMFlowStore {
    _pruneRetentionMs: number;
    _committedFrame: number;
    _lastChunkIndex: number;
    _firstChunkIndex: number;
    /**
     * Valkey への書き込みを受け付けた順に流す。チャンクの書き込みが
     * 前後すると、状態に残るチャンク番号と確定フレームが巻き戻るため
     */
    _writeChain: Promise<void>;
    /**
     * 書き込みに失敗したチャンク。次に書くときに一緒に書き直す。
     *
     * WHY: 確定フレームが書けなかったチャンクを越えて進むと、再開したときに
     * そのチャンクのイベントを抜いたまま再生する
     */
    _unwrittenChunks: Map<number, Tick[]>;

    constructor(param: PersistentValkeyAMFlowStoreParameterObject) {
        super(param);
        this._pruneRetentionMs = param.pruneRetentionMs;
        this._committedFrame = -1;
        this._lastChunkIndex = -1;
        this._firstChunkIndex = 0;
        this._writeChain = Promise.resolve();
        this._unwrittenChunks = new Map();
    }

    /**
     * 新しいプレイを始める。続きのプレイが残っているときは始めない
     */
    static async create(param: PersistentValkeyAMFlowStoreParameterObject) {
        const { valkey, playId } = param;
        if (await readSavedState(valkey, playId)) {
            throw new PersistentPlayError(
                "AlreadyExists",
                "saved play already exists. resume or delete it first.",
            );
        }
        await PersistentValkeyAMFlowStore.remove(valkey, playId);
        const state: PersistentState = {
            committedFrame: -1,
            nextStartPointId: 1,
            lastChunkIndex: -1,
            firstChunkIndex: 0,
        };
        await valkey.hset(stateKey(playId), toStateRecord(state));
        const store = new PersistentValkeyAMFlowStore(param);
        store._applyState(state, [], []);
        return store;
    }

    /**
     * Valkey に残る状態からプレイを読み直す。
     * 確定フレームより後の StartPoint を外し、発行済みの playToken をすべて失効させる
     */
    static async load(param: PersistentValkeyAMFlowStoreParameterObject) {
        const { valkey, playId, chunkSize } = param;
        const saved = await readSavedState(valkey, playId);
        if (!saved) {
            throw new PersistentPlayError(
                "NoSavedState",
                "no saved state was found.",
            );
        }
        const { state } = saved;
        const usable = saved.index.filter((entry) =>
            isUsableStartPoint(entry, state.committedFrame),
        );
        const unusable = saved.index.filter(
            (entry) => !isUsableStartPoint(entry, state.committedFrame),
        );
        // WHY: 書き込みの失敗や古い記録の削除が重なると、Valkey の記録だけでは
        // 再生できないことがある。第 0 StartPoint (乱数のシードと開始時刻) と、
        // そのあとの Tick が残る StartPoint の両方がなければ、記録がないものとして
        // 扱い、外部の控えから作り直させる
        const firstTickFrame = state.firstChunkIndex * chunkSize;
        if (
            !usable.some((entry) => entry.frame === 0) ||
            !usable.some((entry) => entry.frame >= firstTickFrame)
        ) {
            throw new PersistentPlayError(
                "NoSavedState",
                "no startpoint to replay from was found.",
            );
        }
        await execAtomic(valkey, (batch) => {
            batch.del([tokensKey(playId)]);
            if (unusable.length > 0) {
                batch
                    .unlink(
                        unusable.map((entry) =>
                            startPointKey(playId, entry.id),
                        ),
                    )
                    .hdel(
                        startPointIndexKey(playId),
                        unusable.map((entry) => entry.id.toString()),
                    );
            }
            return batch;
        });

        let ticks: Tick[] = [];
        const currentChunkIndex =
            state.committedFrame < 0
                ? -1
                : Math.floor(state.committedFrame / chunkSize);
        if (
            currentChunkIndex !== -1 &&
            currentChunkIndex === state.lastChunkIndex
        ) {
            const [value] = await execAtomic(valkey, (batch) =>
                batch.get(tickChunkKey(playId, currentChunkIndex)),
            );
            if (value != null) {
                ticks = (
                    JSON.parse(toStr(value as GlideString)) as Tick[]
                ).filter(
                    (tick) => tick[TickIndex.Frame] <= state.committedFrame,
                );
            }
        }
        const store = new PersistentValkeyAMFlowStore(param);
        store._applyState(state, usable, ticks);
        return store;
    }

    /**
     * Valkey の記録を捨て、外部に控えた StartPoint からプレイを作り直す。
     * 先頭は第 0 StartPoint (フレーム 0) とし、最後の StartPoint の直前までを
     * 進んだフレームとみなす
     */
    static async restore(
        param: PersistentValkeyAMFlowStoreParameterObject,
        startPoints: StartPoint[],
    ) {
        const { valkey, playId, chunkSize } = param;
        if (
            startPoints.length === 0 ||
            startPoints[0].frame !== 0 ||
            startPoints.some(
                (sp, i) => i > 0 && sp.frame <= startPoints[i - 1].frame,
            )
        ) {
            throw new PersistentPlayError(
                "InvalidStartPoints",
                "startPoints must begin with frame 0 and be in ascending order of frame.",
            );
        }
        await PersistentValkeyAMFlowStore.remove(valkey, playId);
        const now = Date.now();
        const entries = startPoints.map((sp, i): StartPointIndexEntry => ({
            id: i + 1,
            frame: sp.frame,
            timestamp: sp.timestamp,
            putAt: now,
        }));
        const lastFrame = startPoints[startPoints.length - 1].frame;
        const state: PersistentState = {
            committedFrame: lastFrame - 1,
            nextStartPointId: entries.length + 1,
            lastChunkIndex: -1,
            firstChunkIndex: Math.floor(lastFrame / chunkSize),
        };
        await execAtomic(valkey, (batch) => {
            startPoints.forEach((sp, i) =>
                batch.set(startPointKey(playId, i + 1), JSON.stringify(sp)),
            );
            return batch
                .hset(
                    startPointIndexKey(playId),
                    Object.fromEntries(
                        entries.map((entry) => [
                            entry.id.toString(),
                            toIndexValue(entry),
                        ]),
                    ),
                )
                .hset(stateKey(playId), toStateRecord(state));
        });
        return await PersistentValkeyAMFlowStore.load(param);
    }

    /**
     * プレイのキーをすべて消す。キーは同じハッシュタグにあり 1 つのノードに
     * 集まるので、そのノードだけを SCAN する
     */
    static async remove(valkey: GlideClusterClient, playId: string) {
        const pattern = `${PERSISTENT_KEY_PREFIX}*${escapeGlob(hashTag(playId))}*`;
        const route = {
            type: "primarySlotKey",
            key: stateKey(playId),
        } as const;
        let cursor = "0";
        let removed = 0;
        do {
            const [next, keys] = (await valkey.customCommand(
                ["SCAN", cursor, "MATCH", pattern, "COUNT", "1000"],
                { route },
            )) as [GlideString, GlideString[]];
            cursor = toStr(next);
            if (keys.length > 0) {
                await valkey.unlink(keys);
                removed += keys.length;
            }
        } while (cursor !== "0");
        return removed;
    }

    /**
     * 読み込んでいないプレイの状態を Valkey から読む。再開したときに使える
     * StartPoint だけを数える
     */
    static async readStatus(
        valkey: GlideClusterClient,
        playId: string,
    ): Promise<PersistentPlayStatus | null> {
        const saved = await readSavedState(valkey, playId);
        if (!saved) {
            return null;
        }
        const usable = saved.index.filter((entry) =>
            isUsableStartPoint(entry, saved.state.committedFrame),
        );
        return {
            loaded: false,
            latestFrame: saved.state.committedFrame,
            committedFrame: saved.state.committedFrame,
            firstStartPoint: toSummary(usable[0]),
            latestStartPoint: toSummary(usable[usable.length - 1]),
            startPointCount: usable.length,
        };
    }

    static async readStartPoint(
        valkey: GlideClusterClient,
        playId: string,
        id: number,
    ) {
        const [value] = await execAtomic(valkey, (batch) =>
            batch.get(startPointKey(playId, id)),
        );
        return value == null ? null : toStr(value as GlideString);
    }

    _applyState(
        state: PersistentState,
        index: StartPointIndexEntry[],
        currentChunkTicks: Tick[],
    ) {
        this._committedFrame = state.committedFrame;
        this._latestTickFrame = state.committedFrame;
        this._nextSnapshotId = state.nextStartPointId;
        this._lastChunkIndex = state.lastChunkIndex;
        this._firstChunkIndex = state.firstChunkIndex;
        this._startPointIndex = index;
        this._currentChunkIndex =
            state.committedFrame < 0
                ? -1
                : Math.floor(state.committedFrame / this._chunkSize);
        this._currentChunkTicks = currentChunkTicks;
    }

    getStatus(): PersistentPlayStatus {
        const index = this._startPointIndex;
        return {
            loaded: true,
            latestFrame: this._latestTickFrame,
            committedFrame: this._committedFrame,
            firstStartPoint: toSummary(index[0]),
            latestStartPoint: toSummary(index[index.length - 1]),
            startPointCount: index.length,
        };
    }

    getLatestFrame() {
        return this._latestTickFrame;
    }

    async readStartPoint(id: number) {
        if (!this._startPointIndex.some((entry) => entry.id === id)) {
            return null;
        }
        return await this._restoreRawStartPoint(id);
    }

    async listTokens(permissionType: PermissionType) {
        const record = toHashRecord(
            await this._valkey.hgetall(tokensKey(this.playId)),
        );
        return Object.entries(record)
            .filter(([, type]) => type === permissionType)
            .map(([token]) => token);
    }

    /**
     * 渡された StartPoint より前の記録を消す。
     * 渡された StartPoint とその直前の StartPoint、直前の StartPoint から続く
     * Tick を残す。途中から参加する人が直前の StartPoint を受け取ったあと、
     * 続きの Tick を読み終える前に消さないため。間隔の短い StartPoint でも
     * 参加に間に合うよう、`pruneRetentionMs` 内に置かれたものも残す。
     * 第 0 StartPoint は乱数のシードと開始時刻を持つので消さない
     */
    prune(startPointId: number) {
        return this._enqueue(async () => {
            const index = this._startPointIndex;
            const savedPos = index.findIndex(
                (entry) => entry.id === startPointId,
            );
            if (savedPos === -1) {
                throw new PersistentPlayError(
                    "StartPointNotFound",
                    `startPoint (id = ${startPointId}) was not found.`,
                );
            }
            const threshold = Date.now() - this._pruneRetentionMs;
            let retainedPos = -1;
            index.forEach((entry, i) => {
                if (entry.putAt <= threshold) {
                    retainedPos = i;
                }
            });
            // WHY: storage が落ちて読み直すときは、確定フレームまでの Tick と
            // 書き込みが終わった StartPoint しか残らない。そこから再生できる
            // StartPoint を消さない
            let committedPos = -1;
            index.forEach((entry, i) => {
                if (
                    isUsableStartPoint(entry, this._committedFrame) &&
                    !this._pendingStartPoints.has(entry.id)
                ) {
                    committedPos = i;
                }
            });
            const keepFrom = Math.min(
                Math.max(savedPos - 1, 0),
                retainedPos,
                committedPos,
            );
            if (keepFrom <= 0) {
                return { removedStartPoints: 0, removedChunks: 0 };
            }
            const removingStartPoints = index.slice(1, keepFrom);
            const keepChunkIndex = Math.min(
                Math.floor(index[keepFrom].frame / this._chunkSize),
                this._currentChunkIndex,
            );
            const removingChunks: number[] = [];
            for (let i = this._firstChunkIndex; i < keepChunkIndex; i++) {
                removingChunks.push(i);
            }
            if (
                removingStartPoints.length === 0 &&
                removingChunks.length === 0
            ) {
                return { removedStartPoints: 0, removedChunks: 0 };
            }
            await execAtomic(this._valkey, (batch) => {
                const keys = [
                    ...removingStartPoints.map((entry) =>
                        this._startPointKey(entry.id),
                    ),
                    ...removingChunks.map((i) => this._tickChunkKey(i)),
                ];
                if (keys.length > 0) {
                    batch.unlink(keys);
                }
                if (removingStartPoints.length > 0) {
                    batch.hdel(
                        startPointIndexKey(this.playId),
                        removingStartPoints.map((entry) => entry.id.toString()),
                    );
                }
                return batch.hset(
                    stateKey(this.playId),
                    toStateRecord({
                        firstChunkIndex: Math.max(
                            this._firstChunkIndex,
                            keepChunkIndex,
                        ),
                    }),
                );
            });
            const removedIds = new Set(
                removingStartPoints.map((entry) => entry.id),
            );
            this._startPointIndex = index.filter(
                (entry) => !removedIds.has(entry.id),
            );
            for (const id of removedIds) {
                this._pendingStartPoints.delete(id);
            }
            for (const i of removingChunks) {
                this._retainedChunks.delete(i);
                this._unwrittenChunks.delete(i);
            }
            this._firstChunkIndex = Math.max(
                this._firstChunkIndex,
                keepChunkIndex,
            );
            return {
                removedStartPoints: removingStartPoints.length,
                removedChunks: removingChunks.length,
            };
        });
    }

    /**
     * 書きかけのチャンクを書き出し、キーを残して止める
     */
    override async destroy() {
        if (this._isDestroyed) {
            return;
        }
        this._isDestroyed = true;
        await this._trackWrite(
            this._flushCurrentChunk(),
            `failed to flush tick chunk to valkey (playId = ${this.playId}, chunkIndex = ${this._currentChunkIndex})`,
        );
        await Promise.all([...this._inflightWrites]);
    }

    _flushCurrentChunk() {
        const committedFrame = this._latestTickFrame;
        if (committedFrame < 0) {
            return null;
        }
        const chunkIndex = this._currentChunkIndex;
        const ticks = this._currentChunkTicks;
        if (ticks.length === 0) {
            return this._persistCommittedFrame(committedFrame);
        }
        return this._persistChunk(chunkIndex, ticks, committedFrame);
    }

    _enqueue<T>(op: () => Promise<T>) {
        const result = this._writeChain.then(op);
        this._writeChain = result.then(
            () => undefined,
            () => undefined,
        );
        return result;
    }

    protected override _tickChunkKey(chunkIndex: number) {
        return tickChunkKey(this.playId, chunkIndex);
    }

    protected override _startPointKey(id: number) {
        return startPointKey(this.playId, id);
    }

    protected override _persistChunk(
        chunkIndex: number,
        ticks: Tick[],
        committedFrame: number,
    ) {
        return this._enqueue(async () => {
            this._unwrittenChunks.set(chunkIndex, ticks);
            await this._writeChunks(committedFrame);
        });
    }

    protected override _persistCommittedFrame(committedFrame: number) {
        return this._enqueue(() => this._writeChunks(committedFrame));
    }

    /**
     * 書き込みに失敗したチャンクと確定フレームを、まとめて書く
     */
    async _writeChunks(committedFrame: number) {
        const chunks = [...this._unwrittenChunks];
        const lastChunkIndex = Math.max(
            this._lastChunkIndex,
            ...chunks.map(([i]) => i),
        );
        await execAtomic(this._valkey, (batch) => {
            for (const [i, ticks] of chunks) {
                batch.set(this._tickChunkKey(i), JSON.stringify(ticks));
            }
            return batch.hset(
                stateKey(this.playId),
                toStateRecord({ committedFrame, lastChunkIndex }),
            );
        });
        for (const [i] of chunks) {
            this._unwrittenChunks.delete(i);
            const retained = this._retainedChunks.get(i);
            if (retained) {
                retained.persisted = true;
            }
        }
        this._committedFrame = committedFrame;
        this._lastChunkIndex = lastChunkIndex;
    }

    protected override _persistStartPoint(
        entry: StartPointIndexEntry,
        startPoint: StartPoint,
    ) {
        return this._enqueue(async () => {
            await execAtomic(this._valkey, (batch) =>
                batch
                    .set(
                        this._startPointKey(entry.id),
                        JSON.stringify(startPoint),
                    )
                    .hset(startPointIndexKey(this.playId), {
                        [entry.id.toString()]: toIndexValue(entry),
                    })
                    .hset(
                        stateKey(this.playId),
                        toStateRecord({ nextStartPointId: entry.id + 1 }),
                    ),
            );
        });
    }

    protected override async _readTokenPermission(token: string) {
        return await this._valkey.hget(tokensKey(this.playId), token);
    }

    protected override async _writeToken(
        token: string,
        permissionType: PermissionType,
    ) {
        await this._valkey.hset(tokensKey(this.playId), {
            [token]: permissionType,
        });
    }

    protected override async _deleteToken(token: string) {
        await this._valkey.hdel(tokensKey(this.playId), [token]);
    }
}
