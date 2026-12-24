import { Server } from "node:http";
import express, { Express } from "express";
import type {
    PersistentPlayParameters,
    StartPlayRequest,
} from "@multi-indiegame/runner-ipc-schema";
import type { ExecManager } from "./execManager";

const isValidPersistentParameters = (param: PersistentPlayParameters) => {
    switch (param.type) {
        case "new":
            return true;
        case "resume":
            return (
                typeof param.passivePlayToken === "string" &&
                param.passivePlayToken !== "" &&
                Number.isInteger(param.latestFrame)
            );
        default:
            return false;
    }
};

interface HttpServerParameterObject {
    manager: ExecManager;
    apiToken: string;
}

export class HttpServer {
    _manager: ExecManager;
    _app: Express;
    _server?: Server;
    _apiToken: string;

    constructor(param: HttpServerParameterObject) {
        this._manager = param.manager;
        if (!param.apiToken) {
            throw new Error("RUNNER_SERVER_API_TOKEN is required");
        }
        this._apiToken = param.apiToken;
        this._app = this._createHttp();
    }

    listen(port: number) {
        this._server = this._app.listen(port, (err) => {
            if (err) {
                console.error(err);
            } else {
                console.log(`akashic-runner listening on port ${port}`);
            }
        });
    }

    close() {
        this._server?.close();
    }

    _createHttp() {
        const app = express();
        // WHY: 常時起動型のプレイの再開では、scoreboard とスナップショット成績の記録を
        // まとめて受け取る。akashic-server はどちらも 1 回の更新で既定の 100kb まで
        // 受け付けて保存するので、合わせた量を受け取れるようにする
        app.use(express.json({ limit: "1mb" }));
        app.use((req, res, next) => {
            if (req.header("x-akashic-internal-token") !== this._apiToken) {
                res.status(401).json({ ok: false, reason: "Unauthorized" });
                return;
            }
            next();
        });

        app.post("/plays", async (req, res) => {
            const body = req.body as Partial<StartPlayRequest>;
            if (
                // WHY: playId はログにそのまま出すので、改行などを含められないよう整数に限る
                !Number.isInteger(body.playId) ||
                !body.storagePublicUrl ||
                !body.playToken ||
                !body.contentUrl ||
                !body.assetBaseUrl ||
                !body.configurationUrl ||
                !body.playerId ||
                !body.playerName ||
                body.maxPreservingTickSize == null ||
                (body.persistent != null &&
                    !isValidPersistentParameters(body.persistent))
            ) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            try {
                await this._manager.start(body as StartPlayRequest);
                res.json({ ok: true });
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        app.get("/plays/:playId", (req, res) => {
            const playId = parseInt(req.params.playId);
            if (Number.isNaN(playId)) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            if (!this._manager.has(playId)) {
                res.status(404).json({ ok: false, reason: "NotFound" });
                return;
            }
            res.json({ ok: true });
        });

        app.post("/plays/:playId/stop", async (req, res) => {
            const playId = parseInt(req.params.playId);
            if (Number.isNaN(playId)) {
                res.status(400).json({ ok: false, reason: "BadRequest" });
                return;
            }
            try {
                const result = await this._manager.stop(playId);
                res.json(result);
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        return app;
    }
}
