import { setTimeout as delay } from "node:timers/promises";
import type {
    TeamState,
    TeamUpdateRequest,
} from "@multi-indiegame/runner-ipc-schema";
import { warnTransport } from "./logger";

const INTERVAL_MS = 500;
const MAX_RETRY_INTERVAL_MS = 10000;
const REQUEST_TIMEOUT_MS = 5000;

/**
 * コンテンツが決めたチーム構成を akashic-server へ送出する。
 *
 * WHY: 所属は、誰に何を見せるかを決める。脱退した相手に見せ続けないよう、
 * 送れなかったときは次の変更を待たずに送り直す。
 */
export class TeamSender {
    _baseUrl: string;
    _token: string;
    _playId: number;
    _teams?: TeamState[];
    _seq = 0;
    _running = false;
    _closing = new AbortController();

    constructor(baseUrl: string, token: string, playId: number) {
        this._baseUrl = baseUrl;
        this._token = token;
        this._playId = playId;
    }

    update(teams: TeamState[]) {
        if (this._closing.signal.aborted) {
            return;
        }
        this._teams = teams;
        if (!this._running) {
            this._running = true;
            void this._run();
        }
    }

    /** WHY: チーム構成はプレイの終了で破棄されるので、未送信の分は送らない */
    close() {
        this._teams = undefined;
        this._closing.abort();
    }

    async _run() {
        let failures = 0;
        while (this._teams) {
            const teams = this._teams;
            this._teams = undefined;
            try {
                await this._send(teams);
                failures = 0;
            } catch (err) {
                if (this._closing.signal.aborted) {
                    break;
                }
                if (failures === 0) {
                    warnTransport(
                        "チーム構成の送信に失敗しました。成功するまで送り直します",
                        { playId: this._playId },
                        err,
                    );
                }
                failures++;
                this._teams ??= teams;
            }
            await delay(
                Math.min(INTERVAL_MS * 2 ** failures, MAX_RETRY_INTERVAL_MS),
                undefined,
                { signal: this._closing.signal },
            ).catch(() => {});
        }
        this._running = false;
    }

    async _send(teams: TeamState[]) {
        const res = await fetch(`${this._baseUrl}/internal/teams`, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "x-akashic-internal-token": this._token,
            },
            body: JSON.stringify({
                playId: this._playId,
                seq: ++this._seq,
                teams,
            } satisfies TeamUpdateRequest),
            signal: AbortSignal.any([
                this._closing.signal,
                AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            ]),
        });
        // WHY: 読み捨てないと接続が再利用されない
        await res.arrayBuffer();
        if (res.ok) {
            return;
        }
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
            // 認証誤りや play 消滅など、再送しても回復しないもの
            warnTransport(
                "チーム構成が受け付けられませんでした。以降の送信を打ち切ります",
                { playId: this._playId, status: res.status },
            );
            this.close();
            return;
        }
        throw new Error(`status = ${res.status}`);
    }
}
