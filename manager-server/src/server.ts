import { Server } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import express from "express";
import { Express, NextFunction, Request, Response } from "express";
import { prisma } from "@multi-indiegame/persist-schema";
import {
    deleteClientLog,
    deleteClientLogs,
    deleteContentLog,
    deleteContentLogSegment,
} from "./s3";

const WEBAPP_URL = process.env.WEBAPP_URL ?? "http://localhost:3000";
const hmacSecret = process.env.HMAC_SECRET;

if (!hmacSecret) {
    throw new Error("HMAC_SECRET is required");
}

function createSignature(rawBody: string) {
    const timestamp = Date.now().toString();
    const requestId = randomUUID();
    const signature = createHmac("sha256", hmacSecret!)
        .update(`${timestamp}.${rawBody}`)
        .digest("hex");
    return { timestamp, requestId, signature };
}

async function postSignedToWebapp(
    path: string,
    headerPrefix: string,
    body: unknown,
) {
    const rawBody = JSON.stringify(body);
    const { timestamp, requestId, signature } = createSignature(rawBody);
    const response = await fetch(`${WEBAPP_URL}${path}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            [`${headerPrefix}-timestamp`]: timestamp,
            [`${headerPrefix}-id`]: requestId,
            [`${headerPrefix}-signature`]: signature,
        },
        body: rawBody,
    });
    const text = await response.text();
    try {
        return {
            status: response.status,
            data: JSON.parse(text),
        };
    } catch (err) {
        console.warn(`failed to parse response`, text, err);
        return {
            status: response.status,
            data: { raw: text },
        };
    }
}

async function postDrainToWebapp(body: { enabled: boolean; reason?: string }) {
    return await postSignedToWebapp("/api/internal/drain", "x-drain", body);
}

/**
 * 月別アーカイブと、その月に記録を確定したサイクルの凍結を webapp に行わせる。
 *
 * - `archived`: 凍結済み
 * - `empty`: アーカイブに載せる情報が無い
 * - `failed`: 凍結できなかった
 *
 */
async function archiveScoreboardOnWebapp(
    gameId: number,
    month: string,
): Promise<"archived" | "empty" | "failed"> {
    try {
        const response = await postSignedToWebapp(
            "/api/internal/scoreboard-archive",
            "x-internal",
            { gameId, month },
        );
        const result = response.data?.result;
        if (
            response.status === 200 &&
            (result === "archived" || result === "empty")
        ) {
            return result;
        }
        console.warn(
            `failed to archive scoreboard (gameId = ${gameId}, month = ${month})`,
            response.status,
            response.data,
        );
        return "failed";
    } catch (err) {
        console.warn(
            `failed to archive scoreboard (gameId = ${gameId}, month = ${month})`,
            err,
        );
        return "failed";
    }
}

export class HttpServer {
    _app: Express;
    _server?: Server;

    constructor() {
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

    _createHttp() {
        const app = express();
        app.use(
            express.json({
                limit: "16kb",
            }),
        );

        app.get("/health", (_req: Request, res: Response) => {
            res.set("Cache-Control", "no-store");
            res.json({ ok: true });
        });

        app.get("/drain", async (req: Request, res: Response) => {
            const reason = req.query.reason?.toString();
            try {
                const result = await postDrainToWebapp({
                    enabled: true,
                    reason,
                });
                res.status(result.status).json({
                    ok: result.status === 200,
                    forwarded: true,
                    webapp: result.data,
                });
                return;
            } catch (err) {
                res.status(502).json({
                    ok: false,
                    reason: "ForwardFailed",
                    message: (err as Error).message,
                });
                return;
            }
        });

        app.get("/content-logs/delete", async (req: Request, res: Response) => {
            const retentionDays = Number(req.query.retentionDays ?? 30);
            const includeErrored = req.query.includeErrored === "true";

            if (!Number.isInteger(retentionDays) || retentionDays < 1) {
                res.status(400).json({
                    ok: false,
                    reason: "InvalidParams",
                    message: "retentionDays must be a positive integer",
                });
                return;
            }

            const cutoff = new Date(
                Date.now() - retentionDays * 24 * 60 * 60 * 1000,
            );

            try {
                const candidates = await prisma.play.findMany({
                    where: {
                        status: "CLOSED",
                        logUploadedAt: {
                            not: null,
                        },
                        logDeletedAt: null,
                        endedAt: {
                            lt: cutoff,
                        },
                        ...(!includeErrored
                            ? {
                                  crashed: false,
                                  errorLogged: false,
                              }
                            : {}),
                    },
                    select: {
                        id: true,
                        contentId: true,
                    },
                });

                let targets = candidates;
                if (!includeErrored && candidates.length > 0) {
                    const clientLoggedPlayIds = await prisma.clientLogRecord
                        .findMany({
                            where: {
                                playId: {
                                    in: candidates.map((p) => p.id),
                                },
                            },
                            select: {
                                playId: true,
                            },
                            distinct: ["playId"],
                        })
                        .then((rows) => new Set(rows.map((r) => r.playId)));
                    targets = candidates.filter(
                        (p) => !clientLoggedPlayIds.has(p.id),
                    );
                }

                const deletedAt = new Date();
                let succeeded = 0;
                let failed = 0;

                for (const play of targets) {
                    try {
                        await deleteContentLog(play.contentId, play.id);
                        await deleteClientLogs(play.contentId, play.id);
                        await prisma.play.update({
                            where: {
                                id: play.id,
                            },
                            data: {
                                logDeletedAt: deletedAt,
                            },
                        });
                        succeeded++;
                    } catch (err) {
                        console.warn(
                            `failed to delete logs (playId = ${play.id})`,
                            err,
                        );
                        failed++;
                    }
                }

                const segments = await deleteOldLogSegments(
                    cutoff,
                    includeErrored,
                    deletedAt,
                );
                const persistentClientLogs = includeErrored
                    ? await deleteOldPersistentClientLogs(cutoff)
                    : { total: 0, succeeded: 0, failed: 0 };

                res.json({
                    ok: true,
                    retentionDays,
                    includeErrored,
                    cutoff: cutoff.toISOString(),
                    total: targets.length,
                    succeeded,
                    failed,
                    segments,
                    persistentClientLogs,
                });
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        app.get("/play-chats/delete", async (_req: Request, res: Response) => {
            try {
                const { count } = await prisma.playChatMessage.deleteMany({
                    where: {
                        play: {
                            status: "CLOSED",
                        },
                    },
                });
                res.json({ ok: true, deleted: count });
            } catch (err) {
                res.status(500).json({
                    ok: false,
                    reason: "InternalError",
                    message: (err as Error).message,
                });
            }
        });

        app.get(
            "/score-records/delete",
            async (req: Request, res: Response) => {
                const retentionDays = Number(
                    req.query.retentionDays ??
                        process.env.SCORE_RAW_RETENTION_DAYS ??
                        90,
                );
                if (!Number.isInteger(retentionDays) || retentionDays < 1) {
                    res.status(400).json({
                        ok: false,
                        reason: "InvalidParams",
                        message: "retentionDays must be a positive integer",
                    });
                    return;
                }
                const cutoff = new Date(
                    Date.now() - retentionDays * 24 * 60 * 60 * 1000,
                );

                // 月がまるごと保持期間を過ぎたものだけを対象にする
                const cutoffMonth = new Date(
                    Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth(), 1),
                );

                try {
                    const targets = await prisma.$queryRaw<
                        { gameId: number; month: string }[]
                    >`
                        SELECT DISTINCT "gameId", to_char("endedAt", 'YYYY-MM') AS "month"
                        FROM "ScoreRecord"
                        WHERE "endedAt" < ${cutoffMonth}
                        ORDER BY "gameId", "month"
                    `;
                    let deleted = 0;
                    const months: string[] = [];
                    const archivedNow: string[] = [];
                    const skipped: string[] = [];
                    for (const { gameId, month } of targets) {
                        const id = `${gameId}:${month}`;
                        // WHY: 生レコードを消してよいのは、その月の集計を凍結し終えたか、
                        // 凍結すべき情報が無い分だけ。台帳に行があっても S3 の実体が
                        // 残っているとは限らないので、凍結済みの月も webapp に確かめさせる
                        const result = await archiveScoreboardOnWebapp(
                            gameId,
                            month,
                        );
                        if (result === "failed") {
                            skipped.push(id);
                            continue;
                        }
                        if (result === "archived") {
                            archivedNow.push(id);
                        }
                        const [year, mon] = month.split("-").map(Number);
                        const { count } = await prisma.scoreRecord.deleteMany({
                            where: {
                                gameId,
                                endedAt: {
                                    gte: new Date(Date.UTC(year, mon - 1, 1)),
                                    lt: new Date(Date.UTC(year, mon, 1)),
                                },
                            },
                        });
                        if (count > 0) {
                            deleted += count;
                            months.push(id);
                        }
                    }
                    res.json({
                        ok: true,
                        retentionDays,
                        cutoff: cutoff.toISOString(),
                        deleted,
                        months,
                        archived: archivedNow,
                        skipped,
                    });
                } catch (err) {
                    res.status(500).json({
                        ok: false,
                        reason: "InternalError",
                        message: (err as Error).message,
                    });
                }
            },
        );

        app.get(
            "/score-archives/delete",
            async (req: Request, res: Response) => {
                const retentionMonths = Number(
                    req.query.retentionMonths ??
                        process.env.SCORE_ARCHIVE_RETENTION_MONTHS ??
                        48,
                );
                if (!Number.isInteger(retentionMonths) || retentionMonths < 1) {
                    res.status(400).json({
                        ok: false,
                        reason: "InvalidParams",
                        message: "retentionMonths must be a positive integer",
                    });
                    return;
                }
                const now = new Date();
                const cutoffDate = new Date(
                    Date.UTC(
                        now.getUTCFullYear(),
                        now.getUTCMonth() - retentionMonths,
                        1,
                    ),
                );
                const cutoff = `${cutoffDate.getUTCFullYear()}-${String(cutoffDate.getUTCMonth() + 1).padStart(2, "0")}`;

                try {
                    // WHY: S3 の実体はライフサイクルポリシーで消えるので、
                    // ここでは月の一覧に出さないよう DB のレコードだけ消す
                    const { count } = await prisma.scoreboardArchive.deleteMany(
                        {
                            where: { month: { lt: cutoff } },
                        },
                    );
                    const cycles = await prisma.scoreCycle.deleteMany({
                        where: { endedAt: { lt: cutoffDate } },
                    });
                    res.json({
                        ok: true,
                        retentionMonths,
                        cutoff,
                        deleted: count,
                        deletedCycles: cycles.count,
                    });
                } catch (err) {
                    res.status(500).json({
                        ok: false,
                        reason: "InternalError",
                        message: (err as Error).message,
                    });
                }
            },
        );

        app.use((req: Request, res: Response) => {
            res.status(404).json({
                ok: false,
                reason: "NotFound",
            });
        });

        app.use(
            (
                err: Error & { type?: string; status?: number },
                _req: Request,
                res: Response,
                _next: NextFunction,
            ) => {
                if (err.type === "entity.too.large" || err.status === 413) {
                    res.status(413).json({
                        ok: false,
                        reason: "PayloadTooLarge",
                    });
                    return;
                }
                res.status(400).json({
                    ok: false,
                    reason: "InvalidJson",
                });
            },
        );

        return app;
    }
}

/**
 * 常時起動型のプレイの content-log は区切りごとに消す。クライアントのログは
 * 報告した人ごとの単位なので、ここでは消さない
 */
async function deleteOldLogSegments(
    cutoff: Date,
    includeErrored: boolean,
    deletedAt: Date,
) {
    const targets = await prisma.playLogSegment.findMany({
        where: {
            uploadedAt: { not: null },
            deletedAt: null,
            endedAt: { lt: cutoff },
            ...(!includeErrored ? { crashed: false, errorLogged: false } : {}),
        },
        select: {
            id: true,
            playId: true,
            play: { select: { contentId: true } },
        },
    });
    let succeeded = 0;
    let failed = 0;
    for (const segment of targets) {
        try {
            await deleteContentLogSegment(
                segment.play.contentId,
                segment.playId,
                segment.id,
            );
            await prisma.playLogSegment.update({
                where: { id: segment.id },
                data: { deletedAt },
            });
            succeeded++;
        } catch (err) {
            console.warn(
                `failed to delete log segment (playId = ${segment.playId}, segmentId = ${segment.id})`,
                err,
            );
            failed++;
        }
    }
    return { total: targets.length, succeeded, failed };
}

/**
 * 常時起動型のプレイは終わらないことがあるため、クライアントのログを報告した人ごとに消す。
 * 最後の報告が保持期間を過ぎたものが対象
 */
async function deleteOldPersistentClientLogs(cutoff: Date) {
    const groups = await prisma.clientLogRecord.groupBy({
        by: ["playId", "contentId", "clientId"],
        _max: { submittedAt: true },
        having: { submittedAt: { _max: { lt: cutoff } } },
    });
    const persistentPlayIds = new Set(
        (
            await prisma.play.findMany({
                where: {
                    id: { in: [...new Set(groups.map((g) => g.playId))] },
                    content: { game: { persistent: true } },
                },
                select: { id: true },
            })
        ).map((p) => p.id),
    );
    const targets = groups.filter((g) => persistentPlayIds.has(g.playId));
    let succeeded = 0;
    let failed = 0;
    let skipped = 0;
    for (const target of targets) {
        try {
            // WHY: 対象を決めてから消すまでの間に、同じ人が報告し直していれば残す。
            // 確かめてから消すまでの数ミリ秒に届いた報告のログは消える。失われるのは
            // 不具合報告に添えたログだけなので、webapp の受け付けとは直列にしない
            const reported = await prisma.clientLogRecord.count({
                where: {
                    playId: target.playId,
                    clientId: target.clientId,
                    submittedAt: { gte: cutoff },
                },
            });
            if (reported > 0) {
                skipped++;
                continue;
            }
            await deleteClientLog(
                target.contentId,
                target.playId,
                target.clientId,
            );
            await prisma.clientLogRecord.deleteMany({
                where: {
                    playId: target.playId,
                    clientId: target.clientId,
                    submittedAt: { lt: cutoff },
                },
            });
            succeeded++;
        } catch (err) {
            console.warn(
                `failed to delete client log (playId = ${target.playId}, clientId = ${target.clientId})`,
                err,
            );
            failed++;
        }
    }
    return { total: targets.length - skipped, succeeded, failed };
}
