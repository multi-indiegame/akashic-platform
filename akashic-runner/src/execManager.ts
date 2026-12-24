import type {
    StartPlayRequest,
    StopPlayResponse,
} from "@multi-indiegame/runner-ipc-schema";
import type { ControlClient } from "./controlClient";
import type { PersistentResumeOptions } from "./persistentResume";
import { PlayWorker } from "./playWorker";

export interface ExecManagerParameterObject {
    control: ControlClient;
    serverUrl: string;
    serverToken: string;
    stallTimeoutMs: number;
    maxHeapMb: number;
    /**
     * 常時起動型のプレイのメモリ上限。長く動くほど状態が増えるゲームがあるため、
     * 通常のプレイとは別に決める
     */
    persistentMaxHeapMb: number;
    resumeOptions: PersistentResumeOptions;
    onChange?: (playIds: number[]) => void;
}

export class ExecManager {
    _param: ExecManagerParameterObject;
    _workers: Map<number, PlayWorker>;

    constructor(param: ExecManagerParameterObject) {
        this._param = param;
        this._workers = new Map();
    }

    async start(req: StartPlayRequest) {
        if (this._workers.has(req.playId)) {
            throw new Error(`play ${req.playId} already running`);
        }
        const worker = new PlayWorker({
            req,
            control: this._param.control,
            serverUrl: this._param.serverUrl,
            serverToken: this._param.serverToken,
            stallTimeoutMs: this._param.stallTimeoutMs,
            maxHeapMb: req.persistent
                ? this._param.persistentMaxHeapMb
                : this._param.maxHeapMb,
            resumeOptions: this._param.resumeOptions,
        });
        this._set(req.playId, worker);
        try {
            await worker.start();
        } catch (err) {
            // WHY: 起動中に停止要求が来たときは、そちらが先に取り除いている
            if (this._workers.get(req.playId) === worker) {
                this._delete(req.playId);
            }
            throw err;
        }
    }

    has(playId: number) {
        return this._workers.has(playId);
    }

    async stop(playId: number) {
        const worker = this._workers.get(playId);
        if (!worker) {
            return {
                ok: true,
                crashed: false,
                errorLogged: false,
                // WHY: 動いていない runner からは、記録が届いたと言い切れない
                scoreDelivered: false,
            } as StopPlayResponse;
        }
        this._delete(playId);
        return await worker.stop();
    }

    async destroy() {
        await Promise.all(
            [...this._workers.entries()].map(async ([playId, worker]) => {
                console.log(
                    `exec runner (playId = "${playId}") is destroying.`,
                );
                await worker.stop();
            }),
        );
        this._workers.clear();
    }

    _set(playId: number, worker: PlayWorker) {
        this._workers.set(playId, worker);
        this._param.onChange?.([...this._workers.keys()]);
    }

    _delete(playId: number) {
        this._workers.delete(playId);
        this._param.onChange?.([...this._workers.keys()]);
    }
}
