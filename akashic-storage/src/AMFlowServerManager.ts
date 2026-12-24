import type { Socket } from "socket.io";
import type { GlideClusterClient } from "@valkey/valkey-glide";
import type { StartPoint } from "@akashic/amflow";
import {
    InvalidStatusError,
    PlayEndReason,
    PlayExtendPayload,
} from "@multi-indiegame/amflow-server-event-schema";
import { ValkeyAMFlowStore } from "./ValkeyAMFlowStore";
import {
    PersistentPlayError,
    PersistentValkeyAMFlowStore,
} from "./PersistentValkeyAMFlowStore";
import { AMFlowServer } from "./AMFlowServer";
import { logSafe } from "./logSafe";

interface AMFlowServerManagerParameterObject {
    valkey: GlideClusterClient;
    chunkSize: number;
    memoryRetentionMs: number;
    persistentPruneRetentionMs: number;
}

export interface PersistentPlayTokens {
    playToken: string;
    passivePlayToken: string;
    /** 再開前に Tick が届いていた最後のフレーム */
    latestFrame: number;
}

export class AMFlowServerManager {
    _valkey: GlideClusterClient;
    _chunkSize: number;
    _memoryRetentionMs: number;
    _persistentPruneRetentionMs: number;
    _servers: Map<string, AMFlowServer>;
    _clients: Set<Socket>;
    /**
     * 常時起動型のプレイで、Valkey の読み書きを待っている playId。
     * 同じプレイへの開始・再開・削除が重なると、読み込んだ状態と
     * Valkey の中身が食い違うため、1 つずつ受け付ける
     */
    _persistentBusy: Set<string>;

    constructor(param: AMFlowServerManagerParameterObject) {
        this._valkey = param.valkey;
        this._chunkSize = param.chunkSize;
        this._memoryRetentionMs = param.memoryRetentionMs;
        this._persistentPruneRetentionMs = param.persistentPruneRetentionMs;
        this._servers = new Map();
        this._clients = new Set();
        this._persistentBusy = new Set();
    }

    start(playId: string) {
        if (this._servers.has(playId) || this._persistentBusy.has(playId)) {
            throw new Error(`playId "${playId}" was already started.`);
        }
        const server = new AMFlowServer({
            playId,
            store: new ValkeyAMFlowStore({
                playId,
                valkey: this._valkey,
                chunkSize: this._chunkSize,
                memoryRetentionMs: this._memoryRetentionMs,
            }),
        });
        this._servers.set(playId, server);
        return server;
    }

    /**
     * 常時起動型のプレイを最初から始め、アクティブ用の playToken を返す
     */
    async startPersistent(playId: string) {
        return await this._withPersistentLock(playId, async () => {
            this._assertNotLoaded(playId);
            const store = await PersistentValkeyAMFlowStore.create(
                this._createPersistentParam(playId),
            );
            const server = this._addServer(playId, store);
            return await server.generateToken(true);
        });
    }

    /**
     * 止めた常時起動型のプレイを続きから動かせるようにする。
     * storage が動かしたままなら、古いアクティブを切って playToken を発行し直す。
     * 止めていれば Valkey から読み直す
     */
    async resumePersistent(playId: string): Promise<PersistentPlayTokens> {
        return await this._withPersistentLock(playId, async () => {
            let server = this._servers.get(playId);
            if (server) {
                if (!server.getPersistentStore()) {
                    throw new InvalidStatusError(
                        "the play is not a persistent play.",
                    );
                }
                await server.revokeActiveTokens();
            } else {
                const store = await PersistentValkeyAMFlowStore.load(
                    this._createPersistentParam(playId),
                );
                server = this._addServer(playId, store);
            }
            return await this._issuePersistentTokens(server);
        });
    }

    /**
     * Valkey の記録を捨て、渡された StartPoint から常時起動型のプレイを作り直す
     */
    async restorePersistent(
        playId: string,
        startPoints: StartPoint[],
    ): Promise<PersistentPlayTokens> {
        return await this._withPersistentLock(playId, async () => {
            this._assertNotLoaded(playId);
            const store = await PersistentValkeyAMFlowStore.restore(
                this._createPersistentParam(playId),
                startPoints,
            );
            const server = this._addServer(playId, store);
            return await this._issuePersistentTokens(server);
        });
    }

    /**
     * 止めた常時起動型のプレイの記録を Valkey から消す
     */
    async deletePersistent(playId: string) {
        return await this._withPersistentLock(playId, async () => {
            this._assertNotLoaded(playId);
            return await PersistentValkeyAMFlowStore.remove(
                this._valkey,
                playId,
            );
        });
    }

    async prunePersistent(playId: string, startPointId: number) {
        return await this._getPersistentStore(playId).prune(startPointId);
    }

    async getPersistentStatus(playId: string) {
        const server = this._servers.get(playId);
        if (server) {
            return this._getPersistentStore(playId).getStatus();
        }
        return await PersistentValkeyAMFlowStore.readStatus(
            this._valkey,
            playId,
        );
    }

    async readPersistentStartPoint(playId: string, id: number) {
        if (this._servers.has(playId)) {
            return await this._getPersistentStore(playId).readStartPoint(id);
        }
        return await PersistentValkeyAMFlowStore.readStartPoint(
            this._valkey,
            playId,
            id,
        );
    }

    /**
     * プレイを終える。常時起動型のプレイは書きかけのチャンクを書き出し、
     * 再開できるよう Valkey のキーを残す
     */
    async end(playId: string, reason: PlayEndReason) {
        await this._servers.get(playId)?.destroy(reason);
        this._servers.delete(playId);
    }

    getServer(playId: string) {
        const server = this._servers.get(playId);
        if (!server) {
            console.warn(`invalid playId "${logSafe(playId)}" was specified.`);
            throw new InvalidStatusError("invalid playId was specified.");
        }
        return server;
    }

    broadcastPlayExtend(playId: string, payload: PlayExtendPayload) {
        this.getServer(playId).broadcastPlayExtend(payload);
    }

    async destroy() {
        await Promise.all(
            [...this._servers.values()].map(async (server) => {
                console.log(
                    `server (playId = ${server._playId}) is destroying forcibly.`,
                );
                await server.destroy(
                    server.getPersistentStore() ? "SUSPEND" : "INTERNAL_ERROR",
                );
            }),
        );
        for (const client of this._clients) {
            client.disconnect(true);
        }
        this._clients.clear();
        this._servers.clear();
    }

    onConnect(socket: Socket) {
        this._clients.add(socket);
    }

    onDisconnect(socket: Socket) {
        for (const server of this._servers.values()) {
            server.leave(socket);
        }
        this._clients.delete(socket);
    }

    _createPersistentParam(playId: string) {
        return {
            playId,
            valkey: this._valkey,
            chunkSize: this._chunkSize,
            memoryRetentionMs: this._memoryRetentionMs,
            pruneRetentionMs: this._persistentPruneRetentionMs,
        };
    }

    _addServer(playId: string, store: PersistentValkeyAMFlowStore) {
        const server = new AMFlowServer({ playId, store });
        this._servers.set(playId, server);
        return server;
    }

    async _issuePersistentTokens(
        server: AMFlowServer,
    ): Promise<PersistentPlayTokens> {
        return {
            playToken: await server.generateToken(true),
            passivePlayToken: await server.generateToken(false),
            latestFrame: server.getPersistentStore()!.getLatestFrame(),
        };
    }

    _getPersistentStore(playId: string) {
        const store = this._servers.get(playId)?.getPersistentStore();
        if (!store) {
            throw new PersistentPlayError(
                "NotRunning",
                "the persistent play is not running.",
            );
        }
        return store;
    }

    _assertNotLoaded(playId: string) {
        if (this._servers.has(playId)) {
            throw new PersistentPlayError(
                "Running",
                "the play is running. end it first.",
            );
        }
    }

    async _withPersistentLock<T>(playId: string, fn: () => Promise<T>) {
        if (this._persistentBusy.has(playId)) {
            throw new PersistentPlayError(
                "Busy",
                "another operation for the play is in progress.",
            );
        }
        this._persistentBusy.add(playId);
        try {
            return await fn();
        } finally {
            this._persistentBusy.delete(playId);
        }
    }
}
