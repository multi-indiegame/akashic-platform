import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";

export interface StartPointSummary {
    id: number;
    frame: number;
}

export interface PersistentPlayStatus {
    loaded: boolean;
    latestFrame: number;
    committedFrame: number;
    firstStartPoint: StartPointSummary | null;
    latestStartPoint: StartPointSummary | null;
}

export interface PersistentPlayTokens {
    playToken: string;
    passivePlayToken: string;
    latestFrame: number;
}

/**
 * akashic-storage の管理 API のうち、常時起動型のプレイに使うもの
 */
export class PersistentStorageClient {
    _adminUrl: string;
    _adminToken: string;

    constructor(adminUrl: string, adminToken: string) {
        this._adminUrl = adminUrl;
        this._adminToken = adminToken;
    }

    async start(playId: number) {
        const { playToken } = (await this._get(
            "/persistent/start",
            playId,
        )) as {
            playToken: string;
        };
        return playToken;
    }

    /**
     * 止めたプレイを storage に読み直させる。Valkey に記録がなければ undefined
     */
    async resume(playId: number) {
        return (await this._get("/persistent/resume", playId, {}, [404])) as
            PersistentPlayTokens | undefined;
    }

    /**
     * Valkey の記録を捨て、渡した StartPoint からプレイを作り直させる
     */
    async restore(playId: number, startPoints: unknown[]) {
        const params = new URLSearchParams({ playId: `${playId}` });
        const res = await fetch(
            `${this._adminUrl}/persistent/restore?${params}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-akashic-internal-token": this._adminToken,
                },
                body: JSON.stringify({ startPoints }),
            },
        );
        if (res.status !== 200) {
            throw new Error(
                `storage-server responded ${res.status} to /persistent/restore. (playId = "${playId}", cause = "${await res.text()}")`,
            );
        }
        return (await res.json()) as PersistentPlayTokens;
    }

    /**
     * Valkey に記録がなければ undefined
     */
    async status(playId: number) {
        return (await this._get("/persistent/status", playId, {}, [404])) as
            PersistentPlayStatus | undefined;
    }

    /**
     * StartPoint を storage が Valkey に置いた JSON のまま返す
     */
    async readStartPoint(playId: number, id: number) {
        const params = new URLSearchParams({
            playId: `${playId}`,
            id: `${id}`,
        });
        const res = await fetch(
            `${this._adminUrl}/persistent/startpoint?${params}`,
            { headers: { "x-akashic-internal-token": this._adminToken } },
        );
        if (res.status !== 200) {
            throw new Error(
                `storage-server responded ${res.status} to /persistent/startpoint. (playId = "${playId}", id = ${id}, cause = "${await res.text()}")`,
            );
        }
        return await res.text();
    }

    /**
     * 渡した StartPoint より前の記録を Valkey から消させる
     */
    async prune(playId: number, startPointId: number) {
        return (await this._get("/persistent/prune", playId, {
            startPointId: `${startPointId}`,
        })) as { removedStartPoints: number; removedChunks: number };
    }

    /**
     * storage からプレイを外す。常時起動型のプレイは Valkey に記録が残る
     */
    async end(playId: number, reason: PlayEndReason) {
        await this._get("/end", playId, { reason });
    }

    /**
     * 記録を消す。記録がもうなければ何もしない
     */
    async delete(playId: number) {
        await this._get("/persistent/delete", playId, {}, [404]);
    }

    async _get(
        path: string,
        playId: number,
        query: Record<string, string> = {},
        acceptStatuses: number[] = [],
    ) {
        const params = new URLSearchParams({ playId: `${playId}`, ...query });
        const res = await fetch(`${this._adminUrl}${path}?${params}`, {
            headers: { "x-akashic-internal-token": this._adminToken },
        });
        if (res.status === 200) {
            return (await res.json()) as unknown;
        }
        if (acceptStatuses.includes(res.status)) {
            return undefined;
        }
        throw new Error(
            `storage-server responded ${res.status} to ${path}. (playId = "${playId}", cause = "${await res.text()}")`,
        );
    }
}
