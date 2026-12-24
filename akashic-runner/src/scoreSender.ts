import { setTimeout as delay } from "node:timers/promises";
import { isValidRecordKey } from "@multi-indiegame/akashic-scoreboard-plugin";
import type {
    ScoreboardPatch,
    ScoreboardRecords,
} from "@multi-indiegame/runner-ipc-schema";
import { warnTransport } from "./logger";

// 記録は 1 プレイの間継続して更新されるので、毎回送らず間引く。
// 落ちたときに失うのはこの間隔の分だけになる。
const DEBOUNCE_MS = 2000;
const REQUEST_TIMEOUT_MS = 5000;
const MAX_ATTEMPTS = 3;
const RETRY_INTERVAL_MS = 200;
// WHY: server は停止の応答を待ってから記録を確定する。送れないまま待たせ続けると
// プレイの終了処理が止まるので、送り直すのはこの時間までにする
const CLOSE_DEADLINE_MS = 10000;
const CLOSE_RETRY_INTERVAL_MS = 1000;

export interface ScoreSenderParameterObject {
    baseUrl: string;
    token: string;
    playId: number;
    /** 送り先。akashic-server の `/internal` からの相対パス */
    path: string;
    /** ログに出す、送る記録の呼び名 */
    name: string;
    /** server がすでに持っている記録。これに差分を重ねて送る */
    records?: ScoreboardRecords;
}

/**
 * コンテンツが申告した記録を akashic-server へ送出する。
 *
 * 記録は runner 側でまとめてから丸ごと送る。server は受け取った内容で上書き
 * するだけでよく、届く順序を気にしなくて済む。
 */
export class ScoreSender {
    _baseUrl: string;
    _token: string;
    _playId: number;
    _path: string;
    _name: string;
    _records: ScoreboardRecords = {};
    _dirty = false;
    _timer?: NodeJS.Timeout;
    _pending: Promise<void> = Promise.resolve();
    _seq = 0;
    _closed = false;
    _closing?: Promise<boolean>;
    _deadline?: number;
    _givenUp = false;

    constructor(param: ScoreSenderParameterObject) {
        this._baseUrl = param.baseUrl;
        this._token = param.token;
        this._playId = param.playId;
        this._path = param.path;
        this._name = param.name;
        const records = param.records;
        if (records?.play) {
            this.updatePlay(records.play);
        }
        for (const [playerId, patch] of Object.entries(
            records?.players ?? {},
        )) {
            this.updatePlayer(playerId, patch);
        }
        // WHY: 渡された記録は server がすでに持っている。送り直さない
        this._dirty = false;
        this._clearTimer();
    }

    updatePlay(patch: ScoreboardPatch) {
        this._records.play = merge(this._records.play, patch);
        this._touch();
    }

    updatePlayer(playerId: string, patch: ScoreboardPatch) {
        // WHY: playerId はコンテンツが決めた文字列で、`__proto__` のような名前も
        // 来うる。素のオブジェクトだと継承したプロパティに当たってしまう
        const players = (this._records.players ??= Object.create(
            null,
        ) as NonNullable<ScoreboardRecords["players"]>);
        players[playerId] = merge(players[playerId], patch);
        this._touch();
    }

    flush(): Promise<void> {
        // 古い内容で新しい内容を上書きしないよう、送信は直列化する。
        // 1 回の失敗で後続が止まらないよう、ここで必ず解消する。
        this._pending = this._pending
            .then(() => this._send())
            .catch((err) => {
                warnTransport(
                    `${this._name} の送信処理で例外が発生しました`,
                    { playId: this._playId },
                    err,
                );
            });
        return this._pending;
    }

    /** 最後の記録まで送り切れたかを返す */
    close(): Promise<boolean> {
        // WHY: 後から呼んだ側も、送り直しが終わるまで待たせる
        this._closing ??= this._close();
        return this._closing;
    }

    async _close(): Promise<boolean> {
        this._closed = true;
        this._clearTimer();
        this._deadline = Date.now() + CLOSE_DEADLINE_MS;
        await this.flush();
        // WHY: 最後の送信が失敗したまま応答すると、server は前に届いた古い記録で
        // 確定してしまう
        while (this._dirty && !this._givenUp && this._remaining() > 0) {
            await delay(CLOSE_RETRY_INTERVAL_MS);
            await this.flush();
        }
        if (this._dirty && !this._givenUp) {
            warnTransport(`最後の ${this._name} を送り切れませんでした`, {
                playId: this._playId,
            });
        }
        return !this._dirty && !this._givenUp;
    }

    _touch() {
        if (this._closed || this._givenUp) {
            return;
        }
        this._dirty = true;
        if (this._timer) {
            return;
        }
        this._timer = setTimeout(() => {
            this._timer = undefined;
            void this.flush();
        }, DEBOUNCE_MS);
        this._timer.unref();
    }

    _remaining(): number {
        return this._deadline === undefined
            ? Infinity
            : this._deadline - Date.now();
    }

    _clearTimer() {
        if (this._timer) {
            clearTimeout(this._timer);
            this._timer = undefined;
        }
    }

    async _send() {
        if (this._givenUp || !this._dirty) {
            return;
        }
        this._dirty = false;
        // 応答が失われて再送になったとき、server が古い内容を新しい内容の後に
        // 適用しないよう通し番号を振る
        const seq = ++this._seq;
        const body = JSON.stringify({
            playId: this._playId,
            seq,
            records: this._records,
        });
        const url = `${this._baseUrl}/internal${this._path}`;
        let lastError: unknown;
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            // WHY: 1 回の送信の中でも試し直すので、停止の期限は試すたびに確かめる
            const timeout = Math.min(REQUEST_TIMEOUT_MS, this._remaining());
            if (timeout <= 0) {
                break;
            }
            try {
                const res = await fetch(url, {
                    method: "POST",
                    headers: {
                        "content-type": "application/json",
                        "x-akashic-internal-token": this._token,
                    },
                    body,
                    signal: AbortSignal.timeout(timeout),
                });
                if (res.ok) {
                    return;
                }
                if (res.status === 429) {
                    // 受け付けの上限。次のデバウンスで送り直せばよい
                    this._dirty = true;
                    return;
                }
                if (res.status < 500) {
                    // 認証誤りや play 消滅など、再送しても回復しないもの
                    this._givenUp = true;
                    warnTransport(
                        `${this._name} が受け付けられませんでした。以降の送信を打ち切ります`,
                        { playId: this._playId, status: res.status },
                    );
                    return;
                }
                lastError = new Error(`status = ${res.status}`);
            } catch (err) {
                lastError = err;
            }
            if (attempt < MAX_ATTEMPTS) {
                await delay(
                    Math.min(RETRY_INTERVAL_MS * attempt, this._remaining()),
                );
            }
        }
        // 送れなかった内容は次回も送る対象に戻す
        this._dirty = true;
        // WHY: 一度も試さずに期限を迎えたときは、close() が送り切れなかった旨を残す
        if (lastError !== undefined) {
            warnTransport(
                `${this._name} の送信に失敗しました`,
                { playId: this._playId },
                lastError,
            );
        }
    }
}

/**
 * 記録の差分を取り込む。同じキーは後から来た値で上書きし、null はキーを消す。
 *
 * WHY: 拡張ライブラリの仕様で使えないキー名（`__proto__` など）は取り込まない。
 * 拡張ライブラリでも弾いているが、受け取る側でも確かめる（PROTOCOL.md 8 章）
 */
function merge(
    target: ScoreboardPatch | undefined,
    patch: ScoreboardPatch,
): ScoreboardPatch {
    const merged: ScoreboardPatch = target ?? {};
    for (const key of Object.keys(patch)) {
        if (!isValidRecordKey(key)) {
            continue;
        }
        const value = patch[key];
        if (value === null) {
            delete merged[key];
        } else {
            merged[key] = value;
        }
    }
    return merged;
}
