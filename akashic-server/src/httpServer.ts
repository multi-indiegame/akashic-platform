import { Server } from "node:http";
import express from "express";
import { Express, Router } from "express";
import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";
import type {
    AssetRequest,
    CycleEndedRequest,
    PlayEndedRequest,
    ScoreboardUpdateRequest,
    TeamUpdateRequest,
} from "@multi-indiegame/runner-ipc-schema";
import { RunnerManager } from "./runnerManager";
import { PersistentErrorReason, PersistentPlayError } from "./persistentError";
import { isTeamStates } from "./team";
import { logSafe } from "./logSafe";

// akashic-runner がバッファしうる量 (4MiB) に余裕をみた上限。
const LOG_BATCH_LIMIT = "8mb";
// akashic-runner の上限いっぱいのチーム構成 (約 350KB) に余裕をみた上限。
const TEAM_UPDATE_LIMIT = "1mb";
// 常時起動型のプレイには、サイクルの間に参加した人の記録がたまり続ける。
// scoreboard とスナップショット成績の 1 回の更新は、既定の 100kb を超えうる
const INTERNAL_BODY_LIMIT = "8mb";

const persistentErrorStatus: Record<PersistentErrorReason, number> = {
    NotFound: 404,
    NotPersistent: 400,
    PersistentGame: 400,
    AlreadyExists: 409,
    NotActive: 409,
    NotPaused: 409,
    Busy: 409,
    NoSavedState: 409,
};

function sendError(res: express.Response, err: unknown) {
    if (err instanceof PersistentPlayError) {
        res.status(persistentErrorStatus[err.reason]).json({
            ok: false,
            reason: err.reason,
            message: err.message,
        });
        return;
    }
    res.status(500).json({
        ok: false,
        reason: "InternalError",
        message: (err as Error).message,
    });
}

function parseId(value: unknown) {
    const id = typeof value === "number" ? value : Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function optionalBoolean(value: unknown) {
    return value == null ? undefined : !!value;
}

interface HttpServerParameterObject {
    manager: RunnerManager;
    webappApiToken: string;
    serverRunnerApiToken: string;
    storageAdminUrl: string;
    storageAdminToken: string;
}

export class HttpServer {
    _manager: RunnerManager;
    _app: Express;
    _server?: Server;
    _webappApiToken: string;
    _serverRunnerApiToken: string;
    _storageAdminUrl: string;
    _storageAdminToken: string;

    constructor(param: HttpServerParameterObject) {
        this._manager = param.manager;
        if (!param.webappApiToken) {
            throw new Error("SERVER_WEBAPP_API_TOKEN is required");
        }
        if (!param.serverRunnerApiToken) {
            throw new Error("SERVER_RUNNER_API_TOKEN is required");
        }
        this._webappApiToken = param.webappApiToken;
        this._serverRunnerApiToken = param.serverRunnerApiToken;
        this._storageAdminUrl = param.storageAdminUrl;
        this._storageAdminToken = param.storageAdminToken;
        this._app = this._createHttp();
    }

    listen(port: number) {
        this._server = this._app.listen(port, (err) => {
            if (err) {
                console.error(err);
            } else {
                console.log(`start to listen port ${port}`);
            }
        });
    }

    close() {
        if (this._server) {
            this._server.close();
        }
    }

    _authWith(token: string) {
        return (
            req: express.Request,
            res: express.Response,
            next: express.NextFunction,
        ) => {
            if (req.header("x-akashic-internal-token") !== token) {
                res.status(401).json({ ok: false, reason: "Unauthorized" });
                return;
            }
            next();
        };
    }

    _createHttp() {
        const app = express();

        app.post(
            "/internal/logs",
            this._authWith(this._serverRunnerApiToken),
            express.text({ type: "*/*", limit: LOG_BATCH_LIMIT }),
            (req, res) => {
                const playId = parseInt(String(req.query.playId));
                if (Number.isNaN(playId)) {
                    res.status(400).json({ ok: false, reason: "BadRequest" });
                    return;
                }
                const runner = this._manager.get(playId);
                if (!runner || !runner.acceptsLog()) {
                    res.status(404).json({ ok: false, reason: "NotFound" });
                    return;
                }
                const seq = Number.parseInt(String(req.query.seq), 10);
                const body = typeof req.body === "string" ? req.body : "";
                // 行単位で送出されるため、シークレットがバッチ境界で分断されることはない。
                if (body) {
                    runner.appendLog(body, Number.isNaN(seq) ? undefined : seq);
                }
                if (req.query.final === "1") {
                    runner.markLogDrained();
                }
                res.json({ ok: true });
            },
        );

        app.post(
            "/internal/teams",
            this._authWith(this._serverRunnerApiToken),
            express.json({ limit: TEAM_UPDATE_LIMIT }),
            async (req, res) => {
                const { playId, seq, teams } = (req.body ??
                    {}) as Partial<TeamUpdateRequest>;
                if (
                    typeof playId !== "number" ||
                    typeof seq !== "number" ||
                    !isTeamStates(teams)
                ) {
                    res.status(400).json({ ok: false, reason: "BadRequest" });
                    return;
                }
                const runner = this._manager.get(playId);
                if (!runner || !runner.acceptsTeams()) {
                    res.status(404).json({ ok: false, reason: "NotFound" });
                    return;
                }
                try {
                    await runner.updateTeams(teams, seq);
                    res.json({ ok: true });
                } catch (err) {
                    console.warn("failed to save teams", { playId }, err);
                    res.status(500).json({
                        ok: false,
                        reason: "InternalError",
                    });
                }
            },
        );

        app.use("/internal", express.json({ limit: INTERNAL_BODY_LIMIT }));
        app.use(express.json());

        app.use("/internal", this._authWith(this._serverRunnerApiToken));
        app.use("/internal", this._createInternalRouter());

        app.use(this._authWith(this._webappApiToken));
        this._registerControlRoutes(app);

        return app;
    }

    _createInternalRouter() {
        const router = Router();

        router.post("/asset", async (req, res) => {
            const { playId, url } = req.body as Partial<AssetRequest>;
            if (playId == null || !url) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            const runner = this._manager.get(playId);
            const safeUrl = runner?.resolveAllowedAsset(url);
            if (!runner || !safeUrl) {
                res.status(403).json({ ok: false, reason: "Forbidden" });
                return;
            }
            try {
                const upstream = await fetch(safeUrl, { redirect: "error" });
                if (!upstream.ok) {
                    res.status(502).json({ ok: false, reason: "BadGateway" });
                    return;
                }
                const body = Buffer.from(await upstream.arrayBuffer());
                res.setHeader(
                    "content-type",
                    upstream.headers.get("content-type") ??
                        "application/octet-stream",
                );
                res.send(body);
            } catch (err) {
                res.status(502).json({
                    ok: false,
                    reason: "BadGateway",
                    message: (err as Error).message,
                });
            }
        });

        router.post("/scoreboard", (req, res) => {
            const { playId, seq, records } =
                req.body as Partial<ScoreboardUpdateRequest>;
            if (playId == null || typeof seq !== "number" || !records) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            // contentId はリクエストから受け取らず、server が持つ Runner から決める
            const runner = this._manager.get(playId);
            if (!runner || !runner.acceptsScore()) {
                res.status(404).json({ ok: false, reason: "NotFound" });
                return;
            }
            runner.updateScore(records, seq);
            res.json({ ok: true });
        });

        router.post("/persistent/snapshot-score", async (req, res) => {
            const { playId, seq, records } =
                req.body as Partial<ScoreboardUpdateRequest>;
            if (playId == null || typeof seq !== "number" || !records) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            const runner = this._manager.get(playId);
            if (!runner || !runner.acceptsPersistentExternal()) {
                res.status(404).json({ ok: false, reason: "NotFound" });
                return;
            }
            try {
                await runner.updateSnapshotScore(records, seq);
            } catch (err) {
                console.warn(
                    'failed to save snapshot score (playId = "%s")',
                    logSafe(playId),
                    err,
                );
                res.status(503).json({ ok: false, reason: "SaveFailed" });
                return;
            }
            res.json({ ok: true });
        });

        router.post("/persistent/cycle-ended", (req, res) => {
            const { playId } = req.body as Partial<CycleEndedRequest>;
            if (playId == null) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            const runner = this._manager.get(playId);
            if (
                !runner?.acceptsPersistentExternal() ||
                !this._manager.endCycle(playId)
            ) {
                res.status(404).json({ ok: false, reason: "NotFound" });
                return;
            }
            res.json({ ok: true });
        });

        router.post("/play-ended", async (req, res) => {
            const { playId, reason, origin } =
                req.body as Partial<PlayEndedRequest>;
            if (playId == null || !reason || !origin) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            res.json({ ok: true });
            this._manager
                .handlePlayEnded(playId, reason as PlayEndReason, origin)
                .catch((err) => {
                    console.warn(
                        "failed to handle play-ended",
                        { playId },
                        err,
                    );
                });
        });

        return router;
    }

    _registerControlRoutes(app: Express) {
        app.post("/start", async (req, res) => {
            const {
                playName,
                contentId,
                contentUrl,
                assetBaseUrl,
                configurationUrl,
                playerId,
                gameMasterId,
                playerUserId,
                playerName,
                joinWord,
                inviteHash,
                requireSignIn,
                chatEnabled,
                scoreboard,
                team,
            } = req.body;
            if (
                !playName?.toString() ||
                contentId == null ||
                !contentUrl?.toString() ||
                !assetBaseUrl?.toString() ||
                !configurationUrl?.toString() ||
                !playerId?.toString() ||
                !gameMasterId?.toString() ||
                !playerName?.toString()
            ) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            try {
                const playId = await this._manager.start({
                    playName: playName.toString(),
                    contentId,
                    contentUrl: contentUrl.toString(),
                    assetBaseUrl: assetBaseUrl.toString(),
                    configurationUrl: configurationUrl.toString(),
                    playerId: playerId.toString(),
                    gameMasterId: gameMasterId.toString(),
                    playerUserId: playerUserId?.toString(),
                    playerName: playerName.toString(),
                    isLimited: !!(
                        inviteHash?.toString() && joinWord?.toString()
                    ),
                    joinWord: joinWord?.toString(),
                    inviteHash: inviteHash?.toString(),
                    requireSignIn: !!requireSignIn,
                    chatEnabled: !!chatEnabled,
                    scoreboard: !!scoreboard,
                    team: !!team,
                    onDestroy: (playId) => this._manager.unregister(playId),
                });
                res.json({ playId });
            } catch (err) {
                sendError(res, err);
            }
        });

        this._registerPersistentRoutes(app);

        app.get("/end", async (req, res) => {
            const playId = req.query.playId;
            const reason = req.query.reason;
            if (!playId?.toString()) {
                res.status(400).json({ ok: false, reason: "MissingPlayId" });
            } else {
                try {
                    await this._manager.end(
                        parseInt(playId.toString()),
                        (reason?.toString() ??
                            "INTERNAL_ERROR") as PlayEndReason,
                    );
                    res.json({ ok: true });
                } catch (err) {
                    res.status(500).json({
                        ok: false,
                        reason: "InternalError",
                        message: (err as Error).message,
                    });
                }
            }
        });

        // 視聴者トークンの発行を storage admin へ転送する。webapp は入室・BAN
        // 判定を通した後にここを呼ぶため、トークンが認可の背後に置かれる。
        app.get("/join", async (req, res) => {
            const playId = req.query.playId;
            if (!playId?.toString()) {
                res.status(400).json({ ok: false, reason: "MissingPlayId" });
                return;
            }
            try {
                const upstream = await fetch(
                    `${this._storageAdminUrl}/join?playId=${encodeURIComponent(
                        playId.toString(),
                    )}`,
                    {
                        headers: {
                            "x-akashic-internal-token": this._storageAdminToken,
                        },
                    },
                );
                if (!upstream.ok) {
                    res.status(502).json({
                        ok: false,
                        reason: "InternalError",
                        message: `storage join responded ${upstream.status}`,
                    });
                    return;
                }
                res.json(await upstream.json());
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        // webapp からの BAN 即時切断を storage admin へ転送する。
        // storage admin (3033) へは akashic-server のみ到達可能としたいため。
        app.get("/kick", async (req, res) => {
            const playId = req.query.playId;
            const playToken = req.query.playToken;
            if (!playId?.toString() || !playToken?.toString()) {
                res.status(400).json({ ok: false, reason: "InvalidParams" });
                return;
            }
            try {
                const upstream = await fetch(
                    `${this._storageAdminUrl}/kick?playId=${encodeURIComponent(
                        playId.toString(),
                    )}&playToken=${encodeURIComponent(playToken.toString())}`,
                    {
                        headers: {
                            "x-akashic-internal-token": this._storageAdminToken,
                        },
                    },
                );
                if (!upstream.ok) {
                    res.status(502).json({
                        ok: false,
                        reason: "InternalError",
                        message: `storage kick responded ${upstream.status}`,
                    });
                    return;
                }
                res.json({ ok: true });
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        // webapp からの拡張向け通知イベントを storage admin へ転送する。
        // storage admin (3033) へは akashic-server のみ到達可能としたいため。
        app.post("/send-event", async (req, res) => {
            const playId = req.query.playId;
            const { event } = req.body as { event?: unknown };
            if (!playId?.toString() || !Array.isArray(event)) {
                res.status(400).json({ ok: false, reason: "InvalidParams" });
                return;
            }
            try {
                const upstream = await fetch(
                    `${this._storageAdminUrl}/send-event?playId=${encodeURIComponent(
                        playId.toString(),
                    )}`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "x-akashic-internal-token": this._storageAdminToken,
                        },
                        body: JSON.stringify({ event }),
                    },
                );
                if (!upstream.ok) {
                    res.status(502).json({
                        ok: false,
                        reason: "InternalError",
                        message: `storage send-event responded ${upstream.status}`,
                    });
                    return;
                }
                res.json({ ok: true });
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        app.get("/remaining", (req, res) => {
            const playId = req.query.playId;
            if (!playId?.toString()) {
                res.status(400).json({ ok: false, reason: "MissingPlayId" });
                return;
            }
            const remaining = this._manager.getRemaining(
                parseInt(playId.toString()),
            );
            if (!remaining) {
                res.status(404).json({ ok: false, reason: "NotFound" });
                return;
            }
            res.json({
                ok: true,
                ...remaining,
            });
        });

        app.post("/extend", async (req, res) => {
            const { playId } = req.body as { playId?: string };
            if (!playId?.toString()) {
                res.status(400).json({ ok: false, reason: "MissingPlayId" });
                return;
            }
            try {
                const result = await this._manager.extend(
                    parseInt(playId.toString()),
                );
                if (!result.ok && result.reason === "NotFound") {
                    res.status(404).json({ ok: false, reason: "NotFound" });
                    return;
                }
                if (!result.ok && result.reason === "TooEarly") {
                    res.status(409).json(result);
                    return;
                }
                res.json(result);
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });
    }

    /**
     * 常時起動型のプレイの操作。webapp が投稿者かどうかを確かめてから呼ぶ
     */
    _registerPersistentRoutes(app: Express) {
        const startParam = (body: Record<string, unknown>) => {
            const gameId = parseId(body.gameId);
            if (gameId == null) {
                return undefined;
            }
            return {
                gameId,
                playName: body.playName?.toString() || undefined,
                requireSignIn: optionalBoolean(body.requireSignIn),
                chatEnabled: optionalBoolean(body.chatEnabled),
            };
        };

        app.post("/persistent/start", async (req, res) => {
            const param = startParam(req.body ?? {});
            if (!param) {
                res.status(400).json({ ok: false, reason: "InvalidParams" });
                return;
            }
            try {
                res.json({
                    ok: true,
                    playId: await this._manager.startPersistent(param),
                });
            } catch (err) {
                sendError(res, err);
            }
        });

        app.post("/persistent/restart", async (req, res) => {
            const param = startParam(req.body ?? {});
            if (!param) {
                res.status(400).json({ ok: false, reason: "InvalidParams" });
                return;
            }
            try {
                res.json({
                    ok: true,
                    playId: await this._manager.restartPersistent(param),
                });
            } catch (err) {
                sendError(res, err);
            }
        });

        const playOperations = {
            "/persistent/stop": (playId: number) =>
                this._manager.stopPersistent(playId),
            "/persistent/resume": (playId: number) =>
                this._manager.resumePersistent(playId),
            "/persistent/delete": (playId: number) =>
                this._manager.deletePersistent(playId),
        };
        for (const [path, operate] of Object.entries(playOperations)) {
            app.post(path, async (req, res) => {
                const playId = parseId(req.body?.playId);
                if (playId == null) {
                    res.status(400).json({
                        ok: false,
                        reason: "InvalidParams",
                    });
                    return;
                }
                try {
                    await operate(playId);
                    res.json({ ok: true });
                } catch (err) {
                    sendError(res, err);
                }
            });
        }
    }
}
