import type {
    AssetRequest,
    CycleEndedRequest,
    PlayEndedRequest,
    ScoreboardRecords,
} from "@multi-indiegame/runner-ipc-schema";
import { LogSender } from "./logSender";
import { ScoreSender } from "./scoreSender";
import { TeamSender } from "./teamSender";

export class ControlClient {
    _baseUrl: string;
    _token: string;

    constructor(baseUrl: string, token: string) {
        this._baseUrl = baseUrl;
        this._token = token;
    }

    async fetchAsset(
        playId: number,
        url: string,
        encoding: "utf-8" | "uint8array",
    ): Promise<string | Uint8Array> {
        const res = await fetch(`${this._baseUrl}/internal/asset`, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "x-akashic-internal-token": this._token,
            },
            body: JSON.stringify({ playId, url } satisfies AssetRequest),
        });
        if (res.status !== 200) {
            throw new Error(
                `asset proxy failed (status = ${res.status}, url = "${url}")`,
            );
        }
        if (encoding === "uint8array") {
            return new Uint8Array(await res.arrayBuffer());
        }
        return await res.text();
    }

    openLogSender(playId: number) {
        return new LogSender(this._baseUrl, this._token, playId);
    }

    openScoreSender(playId: number, records?: ScoreboardRecords) {
        return new ScoreSender({
            baseUrl: this._baseUrl,
            token: this._token,
            playId,
            path: "/scoreboard",
            name: "scoreboard",
            records,
        });
    }

    openSnapshotScoreSender(playId: number, records?: ScoreboardRecords) {
        return new ScoreSender({
            baseUrl: this._baseUrl,
            token: this._token,
            playId,
            path: "/persistent/snapshot-score",
            name: "スナップショット成績",
            records,
        });
    }

    openTeamSender(playId: number) {
        return new TeamSender(this._baseUrl, this._token, playId);
    }

    async reportCycleEnded(payload: CycleEndedRequest) {
        const res = await fetch(
            `${this._baseUrl}/internal/persistent/cycle-ended`,
            {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "x-akashic-internal-token": this._token,
                },
                body: JSON.stringify(payload),
            },
        );
        if (res.status !== 200) {
            throw new Error(
                `failed to report cycle end (status = ${res.status}, playId = ${payload.playId})`,
            );
        }
    }

    async reportPlayEnded(payload: PlayEndedRequest) {
        const res = await fetch(`${this._baseUrl}/internal/play-ended`, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "x-akashic-internal-token": this._token,
            },
            body: JSON.stringify(payload),
        });
        if (res.status !== 200) {
            console.warn("failed to report play-ended", {
                playId: payload.playId,
                status: res.status,
            });
        }
    }
}
