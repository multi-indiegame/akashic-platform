import type { PassThrough } from "node:stream";
import type { Upload } from "@aws-sdk/lib-storage";
import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";
import { prisma, type PlayPauseReason } from "@multi-indiegame/persist-schema";
import type {
    PersistentPlayParameters,
    ScoreboardRecords,
    TeamState,
} from "@multi-indiegame/runner-ipc-schema";
import type { RunnerClient } from "./runnerClient";
import {
    loadScoreState,
    loadSnapshotScore,
    saveScoreState,
    saveSnapshotScore,
    settleScoreRecords,
} from "./scoreboard";
import { resetTeamSeq, saveTeams } from "./team";
import { playStorage } from "./logger";
import { withPlayBaggage } from "./playBaggage";
import { maskSecrets } from "./secretMasker";
import { createContentLogUpload } from "./s3Logger";
import type { PersistentStorageClient } from "./persistentStorage";
import type { PersistentSaveArea } from "./persistentSaveArea";
import {
    PersistentWatcher,
    type PersistentWatcherOptions,
} from "./persistentWatcher";
import { PersistentPlayError } from "./persistentError";
import {
    PersistentContentLog,
    type UploadedSegment,
} from "./persistentContentLog";
import {
    activatePlayRecord,
    closePlayRecord,
    pausePlayRecord,
} from "./playRecord";

const PLAY_DURATION_MS = 30 * 60 * 1000;
const EXTEND_WINDOW_MS = 10 * 60 * 1000;
const EXTEND_MS = 30 * 60 * 1000;
// 参加者(ブラウザ接続)が 0 人のまま継続したら部屋を自動終了する猶予時間。
// リロードや一時的な回線切れに耐えるため余裕をもたせている。
const IDLE_GRACE_MS = 5 * 60 * 1000;
// 参加者数をポーリングする間隔。猶予よりも十分短くする。
const IDLE_POLL_INTERVAL_MS = 30 * 1000;
// content-log は S3 へ確定するまでメモリ上の PassThrough に溜まるため、投稿スクリプトが
// 大量出力してもメモリと S3 オブジェクトが際限なく膨らまないよう上限を設ける。
const MAX_CONTENT_LOG_BYTES = 16 * 1024 * 1024;
// WHY: 控えから再開すると、この間隔の分の記録が巻き戻る。止めるときは必ず
// 控えるので、巻き戻るのは akashic-server が急に落ちたときだけ
const SCORE_SAVE_INTERVAL_MS = 60 * 1000;
/**
 * 常時起動型のプレイの終え方。pause は playlog を残し、close は消す
 */
export type PersistentEnding =
    { type: "pause"; reason: PlayPauseReason } | { type: "close" };

export interface RunnerParameterObject {
    publicWebappUrl: string;
    storagePublicUrl: string;
    storageAdminUrl: string;
    storageAdminToken: string;
    maxPreservingTickSize: number;
    runnerClient: RunnerClient;
    persistentStorage: PersistentStorageClient;
    persistentSaveArea: PersistentSaveArea;
    persistentWatcherOptions: PersistentWatcherOptions;
    /** 常時起動型のプレイの content-log を区切る間隔 */
    persistentLogSegmentMs: number;
    /**
     * 常時起動型のプレイなら指定する。new は最初から、resume は attachPlay() で
     * 渡したプレイを止めたところから動かす
     */
    persistent?: "new" | "resume";
    playName: string;
    contentId: number;
    contentUrl: string;
    assetBaseUrl: string;
    configurationUrl: string;
    /** ゲームに申告する in-game playerId（ゲストは guest_id を秘匿した派生値）。Join で配布される */
    playerId: string;
    /** Play.gameMasterId として永続する部屋主の生 id（webapp の identity 判定用） */
    gameMasterId: string;
    playerUserId?: string;
    playerName: string;
    isLimited: boolean;
    joinWord?: string;
    inviteHash?: string;
    requireSignIn: boolean;
    chatEnabled: boolean;
    /** コンテンツが scoreboard を宣言しているか。生やすかどうかを決める */
    scoreboard: boolean;
    /** コンテンツが team を宣言しているか。生やすかどうかを決める */
    team: boolean;
    /** 常時起動型のプレイで、コンテンツが persistent を宣言しているか。生やすかどうかを決める */
    persistentExternal?: boolean;
    onDestroy: (playId: number) => void;
    /** 常時起動型のプレイを止め終えたときに呼ぶ */
    onPersistentPaused?: (playId: number, reason: PlayPauseReason) => void;
}

export class Runner {
    _param: RunnerParameterObject;
    _playId?: number;
    _expiresAt?: number;
    _timeoutId?: NodeJS.Timeout;
    _idleIntervalId?: NodeJS.Timeout;
    _emptySince?: number;
    _ending = false;
    _logStream?: PassThrough;
    _upload?: Upload;
    _logDrainedPromise?: Promise<void>;
    _resolveLogDrained?: () => void;
    _lastLogSeq = 0;
    _logBytes = 0;
    _logTruncated = false;
    _startedAt?: number;
    _scoreRecords?: ScoreboardRecords;
    _lastScoreSeq = 0;
    _scoreClosed = false;
    _scoreSaveTimer?: NodeJS.Timeout;
    _savedScoreSeq = 0;
    _scoreSaving: Promise<void> = Promise.resolve();
    _snapshotRecords?: ScoreboardRecords;
    _savedSnapshotSeq = 0;
    _snapshotSaving: Promise<void> = Promise.resolve();
    /** ゲームが正常に終わったと申告し、サイクルを終えたか */
    _cycleEnded = false;
    _watcher?: PersistentWatcher;
    _segmentLog?: PersistentContentLog;
    /** 終了後に content-log を S3 へ確定している処理 */
    _logUploading?: Promise<void>;

    constructor(param: RunnerParameterObject) {
        this._param = param;
    }

    markLogDrained() {
        if (this._resolveLogDrained) {
            this._resolveLogDrained();
        }
    }

    async createPlay() {
        if (this._playId != null) {
            throw new Error(`runner (playId = "${this._playId}") has started.`);
        }
        const playId = await this._createPlayId();
        this._playId = playId;
        if (!this._param.persistent) {
            this._openLog(playId);
        }
        return playId;
    }

    /**
     * 止めてある常時起動型のプレイを、この Runner で続きから動かす
     */
    attachPlay(playId: number) {
        if (this._playId != null) {
            throw new Error(`runner (playId = "${this._playId}") has started.`);
        }
        this._playId = playId;
    }

    _openLog(playId: number) {
        const { logStream, upload } = createContentLogUpload(
            this._param.contentId,
            playId,
        );
        this._logStream = logStream;
        this._upload = upload;
        this._resetLogDrained();
    }

    /**
     * 常時起動型のプレイは、動かし始めるたびに content-log の区切りを新しく作る
     */
    async _openSegmentLog(playId: number) {
        const log = new PersistentContentLog({
            playId,
            contentId: this._param.contentId,
            segmentMs: this._param.persistentLogSegmentMs,
            maxBytes: MAX_CONTENT_LOG_BYTES,
            onUploaded: (segment) => this._onSegmentUploaded(playId, segment),
        });
        await log.open();
        this._segmentLog = log;
        this._resetLogDrained();
    }

    _resetLogDrained() {
        this._logDrainedPromise = new Promise<void>((resolve) => {
            this._resolveLogDrained = resolve;
        });
    }

    async _waitLogDrained() {
        // ログ受信完了を待ってから S3 確定。届かない場合はタイムアウト
        if (this._logDrainedPromise) {
            await Promise.race([
                this._logDrainedPromise,
                new Promise<void>((resolve) => setTimeout(resolve, 5000)),
            ]);
        }
    }

    async run() {
        const playId = this._playId;
        if (playId == null) {
            throw new Error("createPlay() must be called before run()");
        }
        await playStorage.run(
            { playId, contentId: this._param.contentId },
            () =>
                withPlayBaggage(playId, this._param.contentId, async () => {
                    let storageStarted = false;
                    let runnerStarted = false;
                    try {
                        if (this._param.persistent) {
                            await this._openSegmentLog(playId);
                        }
                        if (this._param.persistent === "resume") {
                            await this._restoreScore(playId);
                            if (this._param.team) {
                                await resetTeamSeq(playId);
                            }
                        }
                        // WHY: 動かし始めた後に失敗しうる処理を置くと、ACTIVE にした
                        // プレイが動かないまま残る
                        const savedFrame = this._param.persistent
                            ? await readSavedFrame(playId)
                            : undefined;
                        // この呼び出しで storage 側にプレイができる
                        const { playToken, persistent } =
                            await this._openStorage(playId);
                        storageStarted = true;
                        await this._param.runnerClient.startPlay({
                            playId,
                            storagePublicUrl: this._param.storagePublicUrl,
                            playToken,
                            contentUrl: this._param.contentUrl,
                            assetBaseUrl: this._param.assetBaseUrl,
                            configurationUrl: this._param.configurationUrl,
                            playerId: this._param.playerId,
                            playerName: this._param.playerName,
                            maxPreservingTickSize:
                                this._param.maxPreservingTickSize,
                            scoreboard: this._param.scoreboard
                                ? { records: this._scoreRecords }
                                : undefined,
                            team: this._param.team,
                            persistent,
                            persistentExternal: this._param.persistentExternal
                                ? { snapshotRecords: this._snapshotRecords }
                                : undefined,
                        });
                        runnerStarted = true;
                        this._startedAt ??= Date.now();
                        if (this._param.persistent === "resume") {
                            await activatePlayRecord(playId);
                        }
                        if (savedFrame !== undefined) {
                            this._startWatcher(playId, savedFrame);
                            this._startScoreSave(playId);
                        } else {
                            this._setTimer(Date.now() + PLAY_DURATION_MS);
                            this._startIdleWatch(playId);
                        }
                    } catch (err) {
                        this._clearTimer();
                        this._clearIdleWatch();
                        this._clearScoreSave();
                        if (runnerStarted) {
                            await this._param.runnerClient
                                .stopPlay(playId)
                                .catch((e) =>
                                    console.warn(
                                        `failed to stop runner play on start failure (playId = "${playId}")`,
                                        e,
                                    ),
                                );
                        }
                        if (storageStarted) {
                            await this._abandonStorage(playId).catch((e) =>
                                console.warn(
                                    `failed to end storage play on start failure (playId = "${playId}")`,
                                    e,
                                ),
                            );
                        }
                        this._logStream?.destroy();
                        this._upload?.abort().catch((err) => {
                            console.warn(
                                `upload was aborted in initialization`,
                                err,
                            );
                        });
                        this._logStream = undefined;
                        this._upload = undefined;
                        await this._segmentLog?.abort();
                        this._segmentLog = undefined;
                        this._playId = undefined;
                        // 再開に失敗したプレイは、止めたままにしておけばまた再開できる
                        if (this._param.persistent !== "resume") {
                            this._deletePlayId(playId);
                        }
                        throw err;
                    }
                }),
        );
    }

    acceptsLog() {
        if (this._segmentLog) {
            return this._segmentLog.accepts();
        }
        return this._logStream != null && !this._logStream.writableEnded;
    }

    appendLog(body: string, seq?: number) {
        // 応答が失われた際 akashic-runner は同じバッチを再送するため、
        // 適用済みの通し番号は捨てて content-log の重複を防ぐ。
        if (seq != null) {
            if (seq <= this._lastLogSeq) {
                return;
            }
            this._lastLogSeq = seq;
        }
        if (this._segmentLog) {
            if (this._segmentLog.accepts()) {
                this._segmentLog.write(maskSecrets(body));
            }
            return;
        }
        if (!this.acceptsLog() || this._logTruncated) {
            return;
        }
        const masked = maskSecrets(body);
        const size = Buffer.byteLength(masked);
        if (this._logBytes + size > MAX_CONTENT_LOG_BYTES) {
            this._logTruncated = true;
            this._logStream!.write(
                JSON.stringify({
                    timestamp: new Date().toISOString(),
                    level: "warn",
                    playId: this._playId,
                    message: `content-log が上限 (${MAX_CONTENT_LOG_BYTES} バイト) に達したため、以降のログを打ち切りました。`,
                }) + "\n",
            );
            return;
        }
        this._logBytes += size;
        this._logStream!.write(masked);
    }

    acceptsScore() {
        // WHY: 終了処理に入っても stopPlay が済むまでは受け付ける。runner は
        // 停止の中で、間引き待ちだった最後の記録を送ってくる
        return this._playId != null && !this._scoreClosed;
    }

    /**
     * 進行中の記録を受け取る。
     *
     * WHY: 更新のたびには DB に書かない。通常のプレイでは 1 プレイに閉じた情報の
     * 欠落は許容する範囲で、常時起動型のプレイも一定の間隔で控えれば足りる。
     */
    updateScore(records: ScoreboardRecords, seq: number) {
        // 応答が失われて再送になったとき、古い内容で新しい内容を上書きしない
        if (seq <= this._lastScoreSeq) {
            return;
        }
        this._lastScoreSeq = seq;
        this._scoreRecords = records;
    }

    acceptsPersistentExternal() {
        return (
            this._playId != null &&
            !this._scoreClosed &&
            !!this._param.persistentExternal
        );
    }

    /**
     * スナップショット成績を受け取り、DB の内容を置き換える。保存できなければ例外を投げる。
     *
     * WHY: スナップショット成績は変わったときにしか送られず、控えも DB にしかない。
     * 保存し損ねた番号は送り直しを受け付け、akashic-runner の再送で保存し直す
     */
    async updateSnapshotScore(records: ScoreboardRecords, seq: number) {
        const playId = this._playId;
        if (playId == null || seq <= this._savedSnapshotSeq) {
            return;
        }
        // WHY: 古い記録で新しい記録を上書きしないよう、書き込みは直列にする
        const saving = this._snapshotSaving.then(async () => {
            if (seq <= this._savedSnapshotSeq) {
                return;
            }
            await saveSnapshotScore(playId, records);
            this._savedSnapshotSeq = seq;
            this._snapshotRecords = records;
        });
        this._snapshotSaving = saving.catch(() => {});
        await saving;
    }

    /**
     * ゲームが正常に終わったと申告し、サイクルを終えたことを記録する。初めての申告なら true を返す
     */
    markCycleEnded() {
        if (this._cycleEnded) {
            return false;
        }
        this._cycleEnded = true;
        return true;
    }

    acceptsTeams() {
        return this._playId != null && !this._ending && this._param.team;
    }

    async updateTeams(teams: TeamState[], seq: number) {
        if (this._playId != null) {
            await saveTeams(this._playId, teams, seq);
        }
    }

    resolveAllowedAsset(url: string) {
        let target: URL;
        try {
            target = new URL(url);
        } catch {
            return null;
        }
        // configurationUrl は単一ファイル(game.json)。パス完全一致のみ許可。
        if (this._matchesFile(target, this._param.configurationUrl)) {
            return target.href;
        }
        // assetBaseUrl はディレクトリ。その配下のみ許可。
        if (this._isUnderDir(target, this._param.assetBaseUrl)) {
            return target.href;
        }
        return null;
    }

    _matchesFile(target: URL, fileUrl: string) {
        let base: URL;
        try {
            base = new URL(fileUrl);
        } catch {
            return false;
        }
        return (
            target.origin === base.origin && target.pathname === base.pathname
        );
    }

    _isUnderDir(target: URL, dirUrl: string) {
        let base: URL;
        try {
            base = new URL(dirUrl);
        } catch {
            return false;
        }
        if (target.origin !== base.origin) {
            return false;
        }
        const basePath = base.pathname.endsWith("/")
            ? base.pathname
            : `${base.pathname}/`;
        return target.pathname.startsWith(basePath);
    }

    isPersistent() {
        return this._param.persistent != null;
    }

    /**
     * プレイを終える。常時起動型のプレイは ending に従って止めるか閉じる。
     * ending を省くと、playlog を残して止める
     */
    async end(
        reason: PlayEndReason,
        notifyPlaylogServer = true,
        ending?: PersistentEnding,
    ): Promise<void> {
        if (this._playId == null || this._ending) {
            return;
        }
        if (playStorage.getStore() == null) {
            const playId = this._playId;
            return playStorage.run(
                { playId, contentId: this._param.contentId },
                () =>
                    withPlayBaggage(playId, this._param.contentId, () =>
                        this.end(reason, notifyPlaylogServer, ending),
                    ),
            );
        }
        this._ending = true;
        const playId = this._playId;
        const persistentEnding: PersistentEnding | undefined = this._param
            .persistent
            ? (ending ?? { type: "pause", reason: "GAME_ERROR" })
            : undefined;
        // WHY: 停止を待つ間 (最後の記録の送り直しを含む) や確定の再試行を待つ間を
        // プレイ時間に含めない。含めると下限を越えたり、月の境目をまたいだりする
        const endedAt = Date.now();
        this._clearTimer();
        this._clearIdleWatch();
        this._clearScoreSave();
        const watcher = this._watcher;
        this._watcher = undefined;
        await watcher?.stop();

        let crashed = false;
        let errorLogged = false;
        let scoreDelivered = false;
        try {
            const res = await this._param.runnerClient.stopPlay(playId);
            crashed = res.crashed;
            errorLogged = res.errorLogged;
            scoreDelivered = res.scoreDelivered;
        } catch (err) {
            console.warn(
                `failed to stop play on runner (playId = "${playId}")`,
                err,
            );
        }
        this._scoreClosed = true;

        // WHY: 止めている間に Valkey へ手を入れることがあっても戻せるようにする。
        // ゲームを止めたあとなので、これより新しい StartPoint は書かれない
        if (persistentEnding?.type === "pause" && watcher) {
            try {
                await watcher.backup();
            } catch (err) {
                console.warn(
                    `failed to back up persistent play (playId = "${playId}")`,
                    err,
                );
            }
        }

        if (notifyPlaylogServer) {
            try {
                await this._endPlay(
                    playId,
                    persistentEnding?.type === "pause" ? "SUSPEND" : reason,
                );
            } catch (err) {
                console.warn(`failed to end play (playId = "${playId}")`, err);
            }
        }
        if (persistentEnding?.type === "close") {
            try {
                await this._param.persistentStorage.delete(playId);
                await this._param.persistentSaveArea.remove(playId);
            } catch (err) {
                console.warn(
                    `failed to delete persistent playlog (playId = "${playId}")`,
                    err,
                );
            }
        }
        // WHY: 閉じるときに消す行を、書きかけの更新で作り直さない
        await this._snapshotSaving;
        if (persistentEnding?.type === "pause") {
            await this._saveScore(playId);
        } else {
            await this._finalizeScore(playId, endedAt, crashed, scoreDelivered);
        }
        if (persistentEnding?.type === "pause") {
            await pausePlayRecord(playId, persistentEnding.reason);
        } else {
            await closePlayRecord(playId);
        }
        this._param.onDestroy(playId);
        if (persistentEnding?.type === "pause") {
            this._param.onPersistentPaused?.(playId, persistentEnding.reason);
        }

        if (this._logStream && this._upload) {
            this._logUploading = this._runBackgroundUpload(
                playId,
                this._logStream,
                this._upload,
                crashed,
                errorLogged,
            ).catch((err) => {
                console.warn(
                    `background upload failed (playId = "${playId}")`,
                    err,
                );
            });
        }

        const segmentLog = this._segmentLog;
        this._segmentLog = undefined;
        if (segmentLog) {
            this._logUploading = this._closeSegmentLog(
                playId,
                segmentLog,
                crashed,
            ).catch((err) => {
                console.warn(
                    `failed to close content-log segment (playId = "${playId}")`,
                    err,
                );
            });
        }

        this._playId = undefined;
        this._logStream = undefined;
        this._upload = undefined;
    }

    /**
     * end() のあと、content-log を S3 へ確定し終えるまで待つ
     */
    async waitLogUploaded() {
        await this._logUploading;
    }

    async _closeSegmentLog(
        playId: number,
        log: PersistentContentLog,
        crashed: boolean,
    ) {
        await this._waitLogDrained();
        await log.close(crashed);
    }

    _onSegmentUploaded(playId: number, segment: UploadedSegment) {
        if (segment.crashed) {
            this._createGameCrashedNortification(playId).catch((err) => {
                console.warn(
                    `failed to create GAME_CRASHED notification (playId = "${playId}")`,
                    err,
                );
            });
            return;
        }
        if (segment.errorLogged) {
            this._createGameErrorLoggedNortification(playId).catch((err) => {
                console.warn(
                    `failed to create GAME_ERROR_LOGGED notification (playId = "${playId}")`,
                    err,
                );
            });
        }
    }

    /**
     * 動いているプレイの残り時間を返す。常時起動型のプレイは時間の制限がないので空のオブジェクトを返す
     */
    getRemaining(): { remainingMs?: number; expiresAt?: number } | undefined {
        if (this._param.persistent) {
            return this._watcher ? {} : undefined;
        }
        if (this._expiresAt == null) {
            return undefined;
        }
        return {
            remainingMs: Math.max(this._expiresAt - Date.now(), 0),
            expiresAt: this._expiresAt,
        };
    }

    async extend(): Promise<
        | { ok: false; reason: "NotFound" }
        | {
              ok: false;
              reason: "TooEarly";
              remainingMs: number;
              expiresAt: number;
          }
        | { ok: true; expiresAt: number; remainingMs: number; extendMs: number }
    > {
        if (this._playId != null && playStorage.getStore() == null) {
            return playStorage.run(
                { playId: this._playId, contentId: this._param.contentId },
                () =>
                    withPlayBaggage(this._playId!, this._param.contentId, () =>
                        this.extend(),
                    ),
            );
        }
        if (this._expiresAt == null || this._playId == null) {
            return { ok: false, reason: "NotFound" } as const;
        }
        const remainingMs = this._expiresAt - Date.now();
        if (remainingMs > EXTEND_WINDOW_MS) {
            return {
                ok: false,
                reason: "TooEarly",
                remainingMs,
                expiresAt: this._expiresAt,
            } as const;
        }
        this._expiresAt += EXTEND_MS;
        this._setTimer(this._expiresAt);
        const payload = {
            expiresAt: this._expiresAt,
            remainingMs: Math.max(this._expiresAt - Date.now(), 0),
            extendMs: EXTEND_MS,
        };
        await this._notifyExtend(this._playId, payload);
        return { ok: true, ...payload } as const;
    }

    async _createPlayId() {
        return (
            await prisma.play.create({
                data: {
                    contentId: this._param.contentId,
                    gameMasterId: this._param.gameMasterId,
                    gmUserId: this._param.playerUserId,
                    name: this._param.playName,
                    isLimited: this._param.isLimited,
                    joinWord: this._param.joinWord,
                    inviteHash: this._param.inviteHash,
                    requireSignIn: this._param.requireSignIn,
                    chatEnabled: this._param.chatEnabled,
                    teamState: this._param.team ? { create: {} } : undefined,
                },
            })
        ).id;
    }

    async _deletePlayId(playId: number) {
        try {
            await prisma.play.delete({
                where: {
                    id: playId,
                },
            });
        } catch (err) {
            console.warn(`failed to delete playId "${playId}"`, err);
        }
    }

    /**
     * 止めてあった常時起動型のプレイの、控えておいた記録から続ける
     */
    async _restoreScore(playId: number) {
        const play = await prisma.play.findUniqueOrThrow({
            where: { id: playId },
            select: { createdAt: true },
        });
        // WHY: 確定するときのプレイ時間は、最初に動かし始めたときから数える
        this._startedAt = play.createdAt.getTime();
        if (this._param.scoreboard) {
            this._scoreRecords = await loadScoreState(playId);
        }
        if (this._param.persistentExternal) {
            this._snapshotRecords = await loadSnapshotScore(playId);
        }
    }

    _startScoreSave(playId: number) {
        if (!this._param.scoreboard) {
            return;
        }
        this._scoreSaveTimer = setInterval(
            () => void this._saveScore(playId),
            SCORE_SAVE_INTERVAL_MS,
        );
        this._scoreSaveTimer.unref();
    }

    _clearScoreSave() {
        if (this._scoreSaveTimer) {
            clearInterval(this._scoreSaveTimer);
            this._scoreSaveTimer = undefined;
        }
    }

    /**
     * 進行中の記録を DB に控える。前回から変わっていなければ何もしない
     */
    _saveScore(playId: number): Promise<void> {
        // WHY: 古い記録で新しい控えを上書きしないよう、控える処理は直列にする
        this._scoreSaving = this._scoreSaving.then(async () => {
            const seq = this._lastScoreSeq;
            const records = this._scoreRecords;
            if (!records || seq === this._savedScoreSeq) {
                return;
            }
            try {
                await saveScoreState(playId, records);
                this._savedScoreSeq = seq;
            } catch (err) {
                console.warn(
                    `failed to save score records (playId = "${playId}")`,
                    err,
                );
            }
        });
        return this._scoreSaving;
    }

    async _finalizeScore(
        playId: number,
        endedAt: number,
        crashed: boolean,
        scoreDelivered: boolean,
    ) {
        if (!this._scoreRecords) {
            return;
        }
        const records = this._scoreRecords;
        this._scoreRecords = undefined;
        await settleScoreRecords({
            playId,
            contentId: this._param.contentId,
            records,
            startedAt: this._startedAt ?? endedAt,
            endedAt,
            crashed,
            scoreDelivered,
        });
    }

    async _runBackgroundUpload(
        playId: number,
        logStream: PassThrough,
        upload: Upload,
        crashed: boolean,
        errorLogged: boolean,
    ): Promise<void> {
        await this._waitLogDrained();
        if (!logStream.writableEnded) {
            logStream.end();
        }

        let uploadSucceeded = false;
        try {
            await upload.done();
            uploadSucceeded = true;
        } catch (err) {
            console.warn(
                `failed to upload play log (playId = "${playId}")`,
                err,
            );
        }

        try {
            await prisma.play.update({
                where: { id: playId },
                data: {
                    crashed,
                    errorLogged,
                    ...(uploadSucceeded ? { logUploadedAt: new Date() } : {}),
                },
            });
        } catch (err) {
            console.warn(
                `failed to update play log status (playId = "${playId}")`,
                err,
            );
            return;
        }

        if (!uploadSucceeded) {
            return;
        }

        if (crashed) {
            await this._createGameCrashedNortification(playId).catch((err) => {
                console.warn(
                    `failed to create GAME_CRASHED notification (playId = "${playId}")`,
                    err,
                );
            });
        }
        if (errorLogged) {
            await this._createGameErrorLoggedNortification(playId).catch(
                (err) => {
                    console.warn(
                        `failed to create GAME_ERROR_LOGGED notification (playId = "${playId}")`,
                        err,
                    );
                },
            );
        }

        try {
            const clientLogCount = (
                await prisma.clientLogRecord.groupBy({
                    by: ["clientId"],
                    where: { playId },
                })
            ).length;
            if (clientLogCount > 0) {
                await this._createClientLogSubmittedNotification(
                    playId,
                    clientLogCount,
                );
            }
        } catch (err) {
            console.warn(
                `failed to create CLIENT_LOG_SUBMITTED notification (playId = "${playId}")`,
                err,
            );
        }
    }

    async _openStorage(playId: number): Promise<{
        playToken: string;
        persistent?: PersistentPlayParameters;
    }> {
        const storage = this._param.persistentStorage;
        switch (this._param.persistent) {
            case "new":
                return {
                    playToken: await storage.start(playId),
                    persistent: { type: "new" },
                };
            case "resume": {
                const tokens =
                    (await storage.resume(playId)) ??
                    (await this._restoreFromSaveArea(playId));
                return {
                    playToken: tokens.playToken,
                    persistent: {
                        type: "resume",
                        passivePlayToken: tokens.passivePlayToken,
                        latestFrame: tokens.latestFrame,
                    },
                };
            }
            default:
                return { playToken: await this._fetchPlayToken(playId) };
        }
    }

    /**
     * Valkey に記録がないので、セーブ領域に控えた StartPoint から storage に作り直させる
     */
    async _restoreFromSaveArea(playId: number) {
        const { savedFrame } = await prisma.play.findUniqueOrThrow({
            where: { id: playId },
            select: { savedFrame: true },
        });
        if (savedFrame == null) {
            throw new PersistentPlayError(
                "NoSavedState",
                "neither storage nor the save area has the playlog.",
            );
        }
        const startPoints =
            await this._param.persistentSaveArea.readStartPoints(
                playId,
                savedFrame,
            );
        const tokens = await this._param.persistentStorage.restore(
            playId,
            startPoints,
        );
        console.log("restored the persistent play from the save area", {
            playId,
            savedFrame,
        });
        return tokens;
    }

    _startWatcher(playId: number, savedFrame: number | null) {
        this._watcher = new PersistentWatcher({
            ...this._param.persistentWatcherOptions,
            playId,
            storage: this._param.persistentStorage,
            saveArea: this._param.persistentSaveArea,
            savedFrame,
            hasRunnerPlay: () => this._param.runnerClient.hasPlay(playId),
            onFailed: (failure) => {
                this.end("SUSPEND", true, {
                    type: "pause",
                    reason: failure,
                }).catch((err) =>
                    console.warn(
                        `failed to pause persistent play (playId = "${playId}")`,
                        err,
                    ),
                );
            },
        });
        this._watcher.start();
    }

    async _abandonStorage(playId: number) {
        const storage = this._param.persistentStorage;
        switch (this._param.persistent) {
            case "new":
                await storage.end(playId, "INTERNAL_ERROR");
                await storage.delete(playId);
                return;
            case "resume":
                // 記録は残し、もう一度再開できるようにする
                await storage.end(playId, "SUSPEND");
                return;
            default:
                await this._endPlay(playId, "INTERNAL_ERROR");
        }
    }

    async _fetchPlayToken(playId: number) {
        const res = await fetch(
            `${this._param.storageAdminUrl}/start?playId=${playId}`,
            {
                headers: {
                    "x-akashic-internal-token": this._param.storageAdminToken,
                },
            },
        );
        if (res.status !== 200) {
            throw new Error(
                `failed to start because of storage-server error. (cause = "${await res.text()}")`,
            );
        }
        const { playToken } = (await res.json()) as { playToken: string };
        return playToken;
    }

    async _endPlay(playId: number, reason: PlayEndReason) {
        const res = await fetch(
            `${this._param.storageAdminUrl}/end?playId=${playId}&reason=${reason}`,
            {
                headers: {
                    "x-akashic-internal-token": this._param.storageAdminToken,
                },
            },
        );
        if (res.status !== 200) {
            console.warn(
                `failed to end because of storage-server error. (cause = "${await res.text()}")`,
            );
        }
    }

    _setTimer(expiresAt: number) {
        this._clearTimer();
        this._expiresAt = expiresAt;
        const delay = Math.max(expiresAt - Date.now(), 0);
        this._timeoutId = setTimeout(async () => {
            await this.end("TIMEOUT");
        }, delay);
    }

    _clearTimer() {
        if (this._timeoutId) {
            clearTimeout(this._timeoutId);
            this._timeoutId = undefined;
        }
        this._expiresAt = undefined;
    }

    // 参加者(ブラウザ接続)が 0 人のまま IDLE_GRACE_MS を超えて続いたら部屋を自動終了する。
    // 終了は正規パスである this.end() に合流させ、DB 更新・akashic-runner停止・ログ upload を行う。
    // 作成直後に部屋主のブラウザが接続するまでの数秒の 0 人は、5 分の猶予が十分に吸収する。
    _startIdleWatch(playId: number) {
        this._clearIdleWatch();
        this._emptySince = undefined;
        this._idleIntervalId = setInterval(async () => {
            let participants: number;
            try {
                const res = await fetch(
                    `${this._param.storagePublicUrl}/participants?playId=${playId}`,
                );
                if (res.status !== 200) {
                    throw new Error(await res.text());
                }
                participants = ((await res.json()) as { participants: number })
                    .participants;
            } catch (err) {
                // 取得に失敗したら参加者数不明として保守的に何もしない(閉じない)。
                console.warn(
                    `failed to get participants for idle watch (playId = "${playId}")`,
                    err,
                );
                return;
            }
            if (participants > 0) {
                this._emptySince = undefined;
                return;
            }
            if (this._emptySince == null) {
                this._emptySince = Date.now();
                return;
            }
            if (Date.now() - this._emptySince >= IDLE_GRACE_MS) {
                console.log(
                    `idle watch triggers auto close (playId = "${playId}")`,
                );
                await this.end("IDLE");
            }
        }, IDLE_POLL_INTERVAL_MS);
    }

    _clearIdleWatch() {
        if (this._idleIntervalId) {
            clearInterval(this._idleIntervalId);
            this._idleIntervalId = undefined;
        }
        this._emptySince = undefined;
    }

    async _createClientLogSubmittedNotification(
        playId: number,
        count: number,
    ): Promise<void> {
        const content = await prisma.content.findUniqueOrThrow({
            where: { id: this._param.contentId },
            select: {
                game: {
                    select: { id: true, title: true, publisherId: true },
                },
            },
        });
        await prisma.notification.create({
            data: {
                userId: content.game.publisherId,
                unread: true,
                type: "CLIENT_LOG_SUBMITTED",
                body: `「${content.game.title}」について、プレイヤーから不具合の詳細情報が ${count} 件報告されました。`,
                iconURL: `${this._param.publicWebappUrl}/api/game/${content.game.id}/icon`,
                link: `/game/${content.game.id}/logs#play-${playId}`,
            },
        });
    }

    async _createGameCrashedNortification(playId: number): Promise<void> {
        const content = await prisma.content.findUniqueOrThrow({
            where: { id: this._param.contentId },
            select: {
                game: {
                    select: { id: true, title: true, publisherId: true },
                },
            },
        });
        await prisma.notification.create({
            data: {
                userId: content.game.publisherId,
                unread: true,
                type: "GAME_CRASHED",
                body: `「${content.game.title}」がエラーで異常終了しました。`,
                iconURL: `${this._param.publicWebappUrl}/api/game/${content.game.id}/icon`,
                link: `/game/${content.game.id}/logs#play-${playId}`,
            },
        });
    }

    async _createGameErrorLoggedNortification(playId: number): Promise<void> {
        const content = await prisma.content.findUniqueOrThrow({
            where: { id: this._param.contentId },
            select: {
                game: {
                    select: { id: true, title: true, publisherId: true },
                },
            },
        });
        await prisma.notification.create({
            data: {
                userId: content.game.publisherId,
                unread: true,
                type: "GAME_ERROR_LOGGED",
                body: `「${content.game.title}」の実行中にエラーログが出力されました。`,
                iconURL: `${this._param.publicWebappUrl}/api/game/${content.game.id}/icon`,
                link: `/game/${content.game.id}/logs#play-${playId}`,
            },
        });
    }

    async _notifyExtend(
        playId: number,
        payload: { expiresAt: number; remainingMs: number; extendMs: number },
    ) {
        const res = await fetch(`${this._param.storagePublicUrl}/extend`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                playId: playId.toString(),
                ...payload,
            }),
        });
        if (res.status !== 200) {
            console.warn(
                `failed to notify extend. (playId = "${playId}", cause = "${await res.text()}")`,
            );
        }
    }
}

async function readSavedFrame(playId: number) {
    const { savedFrame } = await prisma.play.findUniqueOrThrow({
        where: { id: playId },
        select: { savedFrame: true },
    });
    return savedFrame;
}
