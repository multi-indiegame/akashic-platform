import { setTimeout as delay } from "node:timers/promises";
import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";
import { prisma, type PlayPauseReason } from "@multi-indiegame/persist-schema";
import type { ScoreboardRecords } from "@multi-indiegame/runner-ipc-schema";
import { PersistentEnding, Runner, RunnerParameterObject } from "./runner";
import type { RunnerClient } from "./runnerClient";
import type { PersistentStorageClient } from "./persistentStorage";
import { closePlayRecord, pausePlayRecord } from "./playRecord";
import { PersistentPlayError } from "./persistentError";
import { createPlayPausedNotification } from "./persistentNotification";
import type { PersistentSaveArea } from "./persistentSaveArea";
import type { PersistentWatcherOptions } from "./persistentWatcher";
import { recordScoreCycle, settleScoreRecords } from "./scoreboard";
import { logSafe } from "./logSafe";

// 投稿者の操作と重なったとき、次のサイクルを始め直す回数と間隔
const NEXT_CYCLE_ATTEMPTS = 10;
const NEXT_CYCLE_RETRY_INTERVAL_MS = 3000;
// WHY: 落ちた原因がゲームにあると、再開してもまた落ちる。続けて再開すると
// storage や runner を巻き込み続けるので、この間にまた落ちたら投稿者に任せる
const AUTO_RESUME_COOLDOWN_MS = 30 * 60 * 1000;
// storage と runner が起動し直すのを待つ長さと、確かめる間隔
const SERVICE_WAIT_TIMEOUT_MS = 10 * 60 * 1000;
const SERVICE_WAIT_INTERVAL_MS = 5 * 1000;

/** 基盤の都合で止まった理由。投稿者の手を借りずに再開する */
const AUTO_RESUME_REASONS: PlayPauseReason[] = [
    "MAINTENANCE",
    "STORAGE_DOWN",
    "RUNNER_DOWN",
];

interface RunnerManagerParameterObject {
    publicWebappUrl: string;
    internalWebappUrl: string;
    internalContentBaseUrl: string;
    storagePublicUrl: string;
    storageAdminUrl: string;
    storageAdminToken: string;
    maxPreservingTickSize: number;
    runnerClient: RunnerClient;
    persistentStorage: PersistentStorageClient;
    persistentSaveArea: PersistentSaveArea;
    persistentWatcherOptions: PersistentWatcherOptions;
    persistentLogSegmentMs: number;
}

export type RunnerStartParameterObject = Omit<
    RunnerParameterObject,
    | "playId"
    | "playToken"
    | "publicWebappUrl"
    | "storagePublicUrl"
    | "storageAdminUrl"
    | "storageAdminToken"
    | "maxPreservingTickSize"
    | "runnerClient"
    | "persistentStorage"
    | "persistentSaveArea"
    | "persistentWatcherOptions"
    | "persistentLogSegmentMs"
    | "persistent"
>;

export interface PersistentStartParameterObject {
    gameId: number;
    /** 省略すると、作り直す前の部屋の名前、それもなければゲームのタイトル */
    playName?: string;
    requireSignIn?: boolean;
    chatEnabled?: boolean;
}

export class RunnerManager {
    _publicWebappUrl: string;
    _internalWebappUrl: string;
    _internalContentBaseUrl: string;
    _storagePublicUrl: string;
    _storageAdminUrl: string;
    _storageAdminToken: string;
    _maxPreservingTickSize: number;
    _runnerClient: RunnerClient;
    _persistentStorage: PersistentStorageClient;
    _persistentSaveArea: PersistentSaveArea;
    _persistentWatcherOptions: PersistentWatcherOptions;
    _persistentLogSegmentMs: number;
    _runners: Map<number, Runner>;
    /** 常時起動型のプレイを操作中のゲーム */
    _busyGames: Set<number>;
    /** 落ちて止まった常時起動型のプレイを、最後に自動で再開した時刻 */
    _autoResumedAt: Map<number, number>;
    _destroying = false;

    constructor(param: RunnerManagerParameterObject) {
        this._publicWebappUrl = param.publicWebappUrl;
        this._internalWebappUrl = param.internalWebappUrl;
        this._internalContentBaseUrl = param.internalContentBaseUrl;
        this._storagePublicUrl = param.storagePublicUrl;
        this._storageAdminUrl = param.storageAdminUrl;
        this._storageAdminToken = param.storageAdminToken;
        this._maxPreservingTickSize = param.maxPreservingTickSize;
        this._runnerClient = param.runnerClient;
        this._persistentStorage = param.persistentStorage;
        this._persistentSaveArea = param.persistentSaveArea;
        this._persistentWatcherOptions = param.persistentWatcherOptions;
        this._persistentLogSegmentMs = param.persistentLogSegmentMs;
        this._runners = new Map();
        this._busyGames = new Set();
        this._autoResumedAt = new Map();
    }

    async start(param: RunnerStartParameterObject) {
        const { game } = await prisma.content.findUniqueOrThrow({
            where: { id: param.contentId },
            select: { game: { select: { persistent: true } } },
        });
        if (game.persistent) {
            throw new PersistentPlayError(
                "PersistentGame",
                "a persistent game cannot be started as a normal play.",
            );
        }
        return await this._run(this._createRunner(param), (runner) =>
            runner.createPlay(),
        );
    }

    /**
     * 常時起動型のゲームを、最新のバージョンで最初から動かす
     */
    async startPersistent(param: PersistentStartParameterObject) {
        return await this._withGameLock(param.gameId, async () => {
            return await this._startPersistent(param);
        });
    }

    /**
     * 常時起動型のゲームの今のプレイを playlog ごと閉じ、最新のバージョンで最初から動かし直す
     */
    async restartPersistent(param: PersistentStartParameterObject) {
        return await this._withGameLock(param.gameId, async () => {
            const current = await this._findOpenPersistentPlay(param.gameId);
            if (current) {
                await this._closePersistent(current.id, "GAMEMASTER");
            }
            return await this._startPersistent({
                ...param,
                playName: param.playName ?? current?.name,
                requireSignIn: param.requireSignIn ?? current?.requireSignIn,
                chatEnabled: param.chatEnabled ?? current?.chatEnabled,
            });
        });
    }

    /**
     * 止めてある常時起動型のプレイを、止めたところから動かす。
     * WHY: 投稿者がバージョンを更新していても、止めたときのバージョンで動かす。
     * playlog はそのバージョンで記録したもので、新しいバージョンでは再現できない
     */
    async resumePersistent(playId: number) {
        const play = await this._findPersistentPlay(playId);
        await this._withGameLock(play.content.gameId, async () => {
            const current = await this._findPersistentPlay(playId);
            if (current.status !== "PAUSED" || this._runners.has(playId)) {
                throw new PersistentPlayError(
                    "NotPaused",
                    "the persistent play is not paused.",
                );
            }
            const publisher = await this._findPublisher(current.content.gameId);
            const runner = this._createRunner(
                {
                    ...this._persistentRunnerParam(
                        current.contentId,
                        publisher,
                    ),
                    playName: current.name,
                    requireSignIn: current.requireSignIn,
                    chatEnabled: current.chatEnabled,
                    scoreboard: await this._hasExternal(
                        current.contentId,
                        "scoreboard",
                    ),
                    team: await this._hasExternal(current.contentId, "team"),
                    persistentExternal: await this._hasExternal(
                        current.contentId,
                        "persistent",
                    ),
                },
                "resume",
            );
            await this._run(runner, async (r) => {
                r.attachPlay(playId);
                return playId;
            });
        });
    }

    /**
     * 動いている常時起動型のプレイを、playlog を残して止める
     */
    async stopPersistent(playId: number) {
        const play = await this._findPersistentPlay(playId);
        await this._withGameLock(play.content.gameId, async () => {
            const runner = this._runners.get(playId);
            if (!runner) {
                // WHY: 止めるときに DB の更新だけが失敗すると、動かしていないのに
                // ACTIVE のまま残る。止め直せば止まった状態にそろうようにする
                const current = await this._findPersistentPlay(playId);
                if (current.status === "ACTIVE") {
                    await this._releaseOrphan(playId, "OWNER");
                    return;
                }
                throw new PersistentPlayError(
                    "NotActive",
                    "the persistent play is not running.",
                );
            }
            await runner.end("SUSPEND", true, {
                type: "pause",
                reason: "OWNER",
            });
        });
    }

    /**
     * 止めてある常時起動型のプレイの playlog を消し、終了済みにする
     */
    async deletePersistent(playId: number) {
        const play = await this._findPersistentPlay(playId);
        await this._withGameLock(play.content.gameId, async () => {
            const current = await this._findPersistentPlay(playId);
            if (current.status !== "PAUSED" || this._runners.has(playId)) {
                throw new PersistentPlayError(
                    "NotPaused",
                    "the persistent play is not paused.",
                );
            }
            await this._closePersistent(playId, "GAMEMASTER", {
                discardScore: true,
            });
        });
    }

    get(playId: number) {
        return this._runners.get(playId);
    }

    /**
     * ゲームが正常に終わったと申告したプレイを、サイクルの終わりとして閉じ、最新のバージョンで最初から動かし直す。
     * 動かし直すのは待たずに進める。動いている常時起動型のプレイでなければ false を返す
     */
    endCycle(playId: number) {
        const runner = this._runners.get(playId);
        if (!runner?.isPersistent()) {
            return false;
        }
        if (runner.markCycleEnded()) {
            this._startNextCycle(playId, runner).catch((err) =>
                console.warn(
                    'failed to start the next cycle (playId = "%s")',
                    logSafe(playId),
                    err,
                ),
            );
        }
        return true;
    }

    /**
     * プレイを終える。常時起動型のプレイは、コンテンツの削除なら playlog ごと閉じ、
     * それ以外なら playlog を残して止める
     */
    async end(
        playId: number,
        reason: PlayEndReason,
        notifyPlaylogServer = true,
    ) {
        const runner = this._runners.get(playId);
        if (runner && !runner.isPersistent()) {
            await runner.end(reason, notifyPlaylogServer);
            return;
        }
        if (reason !== "DEL_CONTENT") {
            await runner?.end(reason, notifyPlaylogServer, {
                type: "pause",
                reason: "OWNER",
            });
            return;
        }
        const play = await prisma.play.findUnique({
            where: { id: playId },
            select: {
                status: true,
                content: { select: { game: { select: { persistent: true } } } },
            },
        });
        if (!play?.content.game.persistent || play.status === "CLOSED") {
            return;
        }
        await this._closePersistent(playId, reason);
    }

    /**
     * runner・storage がプレイを終えたと知らせてきたときに呼ぶ
     */
    async handlePlayEnded(
        playId: number,
        reason: PlayEndReason,
        origin: "runtime-error" | "storage",
    ) {
        const runner = this._runners.get(playId);
        if (!runner) {
            return;
        }
        const notifyPlaylogServer = origin !== "storage";
        if (!runner.isPersistent()) {
            await runner.end(reason, notifyPlaylogServer);
            return;
        }
        await runner.end(reason, notifyPlaylogServer, {
            type: "pause",
            reason: origin === "storage" ? "STORAGE_DOWN" : "GAME_ERROR",
        });
    }

    unregister(playId: number) {
        this._runners.delete(playId);
    }

    getRemaining(playId: number) {
        return this._runners.get(playId)?.getRemaining();
    }

    async extend(playId: number) {
        const runner = this._runners.get(playId);
        if (!runner) {
            return { ok: false, reason: "NotFound" } as const;
        }
        return await runner.extend();
    }

    /**
     * 起動したときに呼ぶ。基盤の都合で止まっていた常時起動型のプレイを再開する
     */
    async recover() {
        const plays = await prisma.play.findMany({
            where: {
                content: { game: { persistent: true } },
                OR: [
                    { status: "ACTIVE" },
                    {
                        status: "PAUSED",
                        pauseReason: { in: AUTO_RESUME_REASONS },
                    },
                ],
            },
            select: { id: true, status: true, pauseReason: true },
            orderBy: { id: "asc" },
        });
        for (const play of plays) {
            if (this._destroying) {
                return;
            }
            if (play.status === "ACTIVE") {
                await this._releaseOrphan(play.id);
            }
            await this._autoResume(play.id, play.pauseReason ?? "MAINTENANCE");
        }
    }

    async destroy() {
        this._destroying = true;
        await Promise.all(
            [...this._runners.entries()].map(async ([playId, runner]) => {
                console.log(
                    `runner (playId = "${playId}") is destroying forcibly.`,
                );
                await runner.end("INTERNAL_ERROR", true, {
                    type: "pause",
                    reason: "MAINTENANCE",
                });
                // WHY: 呼び出し元は destroy() のあとすぐにプロセスを終える
                await runner.waitLogUploaded();
            }),
        );
    }

    _createRunner(
        param: RunnerStartParameterObject,
        persistent?: RunnerParameterObject["persistent"],
    ) {
        return new Runner({
            publicWebappUrl: this._publicWebappUrl,
            storagePublicUrl: this._storagePublicUrl,
            storageAdminUrl: this._storageAdminUrl,
            storageAdminToken: this._storageAdminToken,
            maxPreservingTickSize: this._maxPreservingTickSize,
            runnerClient: this._runnerClient,
            persistentStorage: this._persistentStorage,
            persistentSaveArea: this._persistentSaveArea,
            persistentWatcherOptions: this._persistentWatcherOptions,
            persistentLogSegmentMs: this._persistentLogSegmentMs,
            persistent,
            ...param,
        });
    }

    async _run(runner: Runner, open: (runner: Runner) => Promise<number>) {
        const playId = await open(runner);
        this._runners.set(playId, runner);
        try {
            await runner.run();
        } catch (err) {
            this._runners.delete(playId);
            throw err;
        }
        return playId;
    }

    async _startPersistent(param: PersistentStartParameterObject) {
        // WHY: 前のプレイを閉じるときに DB の更新だけが失敗していると、開いたまま残る。
        // 開始・やり直し・次のサイクルのどれからでも、開いたプレイを 2 つにしない
        if (await this._findOpenPersistentPlay(param.gameId)) {
            throw new PersistentPlayError(
                "AlreadyExists",
                "the game already has a persistent play.",
            );
        }
        const game = await prisma.game.findUnique({
            where: { id: param.gameId },
            select: {
                title: true,
                persistent: true,
                versions: {
                    select: { id: true },
                    orderBy: { id: "desc" },
                    take: 1,
                },
            },
        });
        if (!game || game.versions.length === 0) {
            throw new PersistentPlayError(
                "NotFound",
                "the game was not found.",
            );
        }
        if (!game.persistent) {
            throw new PersistentPlayError(
                "NotPersistent",
                "the game is not a persistent game.",
            );
        }
        const contentId = game.versions[0].id;
        const publisher = await this._findPublisher(param.gameId);
        const runner = this._createRunner(
            {
                ...this._persistentRunnerParam(contentId, publisher),
                playName: param.playName || game.title,
                requireSignIn: param.requireSignIn ?? false,
                chatEnabled: param.chatEnabled ?? false,
                scoreboard: await this._hasExternal(contentId, "scoreboard"),
                team: await this._hasExternal(contentId, "team"),
                persistentExternal: await this._hasExternal(
                    contentId,
                    "persistent",
                ),
            },
            "new",
        );
        const playId = await this._run(runner, (r) => r.createPlay());
        await prisma.game
            .update({
                where: { id: param.gameId },
                data: { playCount: { increment: 1 } },
            })
            .catch((err) =>
                console.warn(
                    'failed to increment play count (gameId = "%s")',
                    logSafe(param.gameId),
                    err,
                ),
            );
        return playId;
    }

    /**
     * 常時起動型のプレイを playlog ごと閉じる。動いていれば先に止める。
     * 止めてあったプレイは、控えておいた記録で確定する
     */
    async _closePersistent(
        playId: number,
        reason: PlayEndReason,
        options: { discardScore?: boolean } = {},
    ) {
        const runner = this._runners.get(playId);
        if (runner) {
            await runner.end(reason, true, { type: "close" });
            return;
        }
        // WHY: storage が読み込んだままだと記録を消せない。runner がいない
        // プレイを storage が持ち続けることはないはずだが、外してから消す
        await this._persistentStorage.end(playId, reason);
        await this._persistentStorage.delete(playId);
        await this._persistentSaveArea.remove(playId);
        if (!options.discardScore) {
            await this._settlePausedScore(playId);
        }
        await closePlayRecord(playId);
    }

    async _settlePausedScore(playId: number) {
        const play = await prisma.play.findUnique({
            where: { id: playId },
            select: {
                contentId: true,
                createdAt: true,
                pausedAt: true,
                pauseReason: true,
                scoreState: { select: { records: true } },
            },
        });
        if (!play?.scoreState) {
            return;
        }
        const endedAt = (play.pausedAt ?? new Date()).getTime();
        await settleScoreRecords({
            playId,
            contentId: play.contentId,
            records: play.scoreState.records as ScoreboardRecords,
            startedAt: play.createdAt.getTime(),
            endedAt,
            crashed: play.pauseReason === "GAME_ERROR",
            // WHY: 控えた記録のほかに確定に使えるものはない。控えたあとの
            // 数秒分が欠けうることを理由に、長く動いたプレイを集計から外さない
            scoreDelivered: true,
        });
    }

    /**
     * 常時起動型のプレイは、投稿者を部屋主にして動かす
     */
    _persistentRunnerParam(
        contentId: number,
        publisher: { id: string; name: string | null },
    ): Omit<
        RunnerStartParameterObject,
        "playName" | "requireSignIn" | "chatEnabled" | "scoreboard" | "team"
    > {
        return {
            contentId,
            contentUrl: `${this._internalWebappUrl}/api/internal/content/${contentId}`,
            assetBaseUrl: `${this._internalContentBaseUrl}/${contentId}`,
            configurationUrl: `${this._internalContentBaseUrl}/${contentId}/game.json`,
            playerId: publisher.id,
            gameMasterId: publisher.id,
            playerUserId: publisher.id,
            playerName: publisher.name ?? "",
            isLimited: false,
            onDestroy: (playId) => this.unregister(playId),
            onPersistentPaused: (playId, reason) =>
                this._onPersistentPaused(playId, reason),
        };
    }

    _onPersistentPaused(playId: number, reason: PlayPauseReason) {
        if (reason === "STALLED") {
            const minutes = Math.ceil(
                this._persistentWatcherOptions.stallTimeoutMs / 60000,
            );
            this._notifyPaused(
                playId,
                (title) =>
                    `「${title}」のスナップショットが ${minutes} 分間保存されなかったため、ゲームを止めました。`,
            );
            return;
        }
        if (reason === "STORAGE_DOWN" || reason === "RUNNER_DOWN") {
            this._autoResume(playId, reason).catch((err) =>
                console.warn(
                    `failed to resume persistent play automatically (playId = "${playId}")`,
                    err,
                ),
            );
        }
    }

    /**
     * 基盤の都合で止まったプレイを、storage と runner に届くようになってから再開する。
     * 再開できなければ、投稿者が再開するまで止めておく
     */
    async _autoResume(playId: number, reason: PlayPauseReason) {
        const isDown = reason === "STORAGE_DOWN" || reason === "RUNNER_DOWN";
        const resumedAt = this._autoResumedAt.get(playId);
        if (
            isDown &&
            resumedAt != null &&
            Date.now() - resumedAt < AUTO_RESUME_COOLDOWN_MS
        ) {
            const minutes = Math.ceil(AUTO_RESUME_COOLDOWN_MS / 60000);
            await this._giveUpResume(
                playId,
                (title) =>
                    `「${title}」を自動で再開しましたが、${minutes} 分以内にまた止まったため、止めたままにしています。`,
            );
            return;
        }
        if (!(await this._waitForServices(playId))) {
            if (!this._destroying) {
                await this._giveUpResume(
                    playId,
                    (title) =>
                        `「${title}」が止まったため自動で再開しようとしましたが、ゲームを動かすサーバーにつながらないため、止めたままにしています。`,
                );
            }
            return;
        }
        if (isDown) {
            this._autoResumedAt.set(playId, Date.now());
        }
        try {
            await this.resumePersistent(playId);
            console.log("resumed the persistent play automatically", {
                playId,
            });
        } catch (err) {
            // 待っている間に、投稿者が再開か削除をした
            if (
                err instanceof PersistentPlayError &&
                (err.reason === "NotPaused" || err.reason === "Busy")
            ) {
                return;
            }
            console.warn(
                `failed to resume persistent play automatically (playId = "${playId}")`,
                err,
            );
            await this._giveUpResume(
                playId,
                (title) =>
                    `「${title}」が止まったため自動で再開しようとしましたが、再開できませんでした。`,
            );
        }
    }

    async _startNextCycle(playId: number, runner: Runner) {
        const play = await this._findPersistentPlay(playId);
        const gameId = play.content.gameId;
        for (let attempt = 1; ; attempt++) {
            try {
                await this._withGameLock(gameId, async () => {
                    // WHY: 申告のあとに投稿者が止めたり閉じたりしていれば、そちらに従う
                    if (
                        this._destroying ||
                        this._runners.get(playId) !== runner
                    ) {
                        return;
                    }
                    await this._closePersistent(playId, "CYCLE_END");
                    // WHY: ゲームのエラーなどで止める処理と重なると、閉じずに止まる。
                    // そのまま次を始めると、開いたプレイが 2 つになる
                    const closed = await this._findPersistentPlay(playId);
                    if (closed.status !== "CLOSED") {
                        return;
                    }
                    await recordScoreCycle(playId);
                    try {
                        await this._startPersistent({
                            gameId,
                            playName: play.name,
                            requireSignIn: play.requireSignIn,
                            chatEnabled: play.chatEnabled,
                        });
                    } catch (err) {
                        this._notifyPaused(
                            playId,
                            (title) =>
                                `「${title}」のサイクルが終わったあと、次のゲームを始められませんでした。`,
                        );
                        throw err;
                    }
                });
                return;
            } catch (err) {
                if (
                    err instanceof PersistentPlayError &&
                    err.reason === "Busy" &&
                    attempt < NEXT_CYCLE_ATTEMPTS
                ) {
                    await delay(NEXT_CYCLE_RETRY_INTERVAL_MS);
                    continue;
                }
                throw err;
            }
        }
    }

    async _waitForServices(playId: number) {
        const deadline = Date.now() + SERVICE_WAIT_TIMEOUT_MS;
        for (;;) {
            // WHY: 終了の途中の storage や runner は、まだ応答を返すことがある
            await delay(SERVICE_WAIT_INTERVAL_MS);
            if (this._destroying) {
                return false;
            }
            try {
                await this._persistentStorage.status(playId);
                await this._runnerClient.hasPlay(playId);
                return true;
            } catch (err) {
                if (Date.now() >= deadline) {
                    console.warn(
                        `storage or runner is unreachable (playId = "${playId}")`,
                        err,
                    );
                    return false;
                }
            }
        }
    }

    async _giveUpResume(playId: number, body: (title: string) => string) {
        const { count } = await prisma.play.updateMany({
            where: { id: playId, status: "PAUSED" },
            data: { pauseReason: "RESUME_FAILED" },
        });
        if (count > 0) {
            this._notifyPaused(playId, body);
        }
    }

    _notifyPaused(playId: number, body: (title: string) => string) {
        createPlayPausedNotification(playId, this._publicWebappUrl, body).catch(
            (err) =>
                console.warn(
                    'failed to create PLAY_PAUSED notification (playId = "%s")',
                    logSafe(playId),
                    err,
                ),
        );
    }

    /**
     * 止める前に akashic-server が落ちて、動いていることになったまま残ったプレイを止める。
     * runner と storage がまだ動かしているかもしれない
     */
    async _releaseOrphan(
        playId: number,
        reason: PlayPauseReason = "MAINTENANCE",
    ) {
        await this._runnerClient
            .stopPlay(playId)
            .catch((err) =>
                console.warn(
                    `failed to stop orphaned play on runner (playId = "${playId}")`,
                    err,
                ),
            );
        await this._persistentStorage
            .end(playId, "SUSPEND")
            .catch((err) =>
                console.warn(
                    `failed to end orphaned play on storage (playId = "${playId}")`,
                    err,
                ),
            );
        await pausePlayRecord(playId, reason);
    }

    async _findPublisher(gameId: number) {
        const { publisher } = await prisma.game.findUniqueOrThrow({
            where: { id: gameId },
            select: { publisher: { select: { id: true, name: true } } },
        });
        return publisher;
    }

    async _hasExternal(
        contentId: number,
        name: "scoreboard" | "team" | "persistent",
    ) {
        return (
            (await prisma.contentExternal.count({
                where: { contentId, name },
            })) > 0
        );
    }

    async _findOpenPersistentPlay(gameId: number) {
        return await prisma.play.findFirst({
            where: {
                content: { gameId, game: { persistent: true } },
                status: { in: ["ACTIVE", "PAUSED"] },
            },
            select: {
                id: true,
                name: true,
                requireSignIn: true,
                chatEnabled: true,
            },
        });
    }

    async _findPersistentPlay(playId: number) {
        const play = await prisma.play.findUnique({
            where: { id: playId },
            select: {
                id: true,
                contentId: true,
                name: true,
                status: true,
                requireSignIn: true,
                chatEnabled: true,
                content: {
                    select: {
                        gameId: true,
                        game: { select: { persistent: true } },
                    },
                },
            },
        });
        if (!play) {
            throw new PersistentPlayError(
                "NotFound",
                "the play was not found.",
            );
        }
        if (!play.content.game.persistent) {
            throw new PersistentPlayError(
                "NotPersistent",
                "the play is not a persistent play.",
            );
        }
        return play;
    }

    async _withGameLock<T>(gameId: number, fn: () => Promise<T>) {
        if (this._busyGames.has(gameId)) {
            throw new PersistentPlayError(
                "Busy",
                "another operation on the persistent play is in progress.",
            );
        }
        this._busyGames.add(gameId);
        try {
            return await fn();
        } finally {
            this._busyGames.delete(gameId);
        }
    }
}
