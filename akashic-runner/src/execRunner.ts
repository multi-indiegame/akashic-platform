import type { AMFlow } from "@akashic/amflow";
import { EventCode, JoinEvent, MessageEvent } from "@akashic/playlog";
import { RunnerV3, type RunnerV3Game } from "@akashic/headless-driver";
import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";
import type {
    PersistentPlayResume,
    PlayEndOrigin,
    ScoreboardLimits as IpcScoreboardLimits,
    ScoreboardPatch,
    StartPlayRequest,
    TeamState,
} from "@multi-indiegame/runner-ipc-schema";
import {
    AMFlowClient,
    Session,
    SessionLike,
} from "@multi-indiegame/playlog-client";
import { ScoreboardPlugin } from "@multi-indiegame/akashic-scoreboard-plugin";
import type { ScoreboardLimits as PluginScoreboardLimits } from "@multi-indiegame/akashic-scoreboard-plugin";
import { TeamPlugin } from "@multi-indiegame/akashic-team-plugin";
import { type LogSink, playStorage } from "./logger";
import { limitTeams } from "./teamLimits";
import {
    createPersistentExternal,
    type PersistentSink,
} from "./persistentExternal";
import { PERSISTENT_MODE } from "@multi-indiegame/akashic-persistent-plugin";
import {
    catchUpAndPromote,
    PersistentResumeOptions,
    waitTickAccepted,
} from "./persistentResume";

/**
 * IPC で受け取った上限を、そのまま拡張ライブラリへ渡してよいか検める。
 *
 * WHY: IPC の型はプロセス間で交わす JSON の取り決めで、拡張ライブラリの型とは
 * 別に定めている（akashic-server にコンテンツ側の拡張を依存させないため）。
 * だが上限だけは、受け取った値をそのままプラグインへ渡している。項目名が
 * 食い違っても構造的型付けでは通ってしまい、**上限がエラーなしに効かなくなる**。
 * 双方向の代入で確かめ、ずれたらここでビルドを落とす。
 */
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _scoreboardLimitsMatchPlugin: Exact<
    Required<IpcScoreboardLimits>,
    Required<PluginScoreboardLimits>
> = true;
void _scoreboardLimitsMatchPlugin;

// `akashic-gameview` の ProtocolType と同じ。
const ProtocolType = {
    WebSocket: 0,
} as const;

const SESSION_OPEN_TIMEOUT_MS = 15000;

export interface ScoreSink {
    updatePlay(patch: ScoreboardPatch): void;
    updatePlayer(playerId: string, patch: ScoreboardPatch): void;
}

export interface TeamSink {
    updateTeams(teams: TeamState[]): void;
}

/** ExecRunner がプレイの外へ出すものの送り先 */
export interface ExecHost {
    fetchAsset(
        url: string,
        encoding: "utf-8" | "uint8array",
    ): Promise<string | Uint8Array>;
    reportPlayEnded(reason: PlayEndReason, origin: PlayEndOrigin): void;
    logSink: LogSink;
    /** 記録を受け取るときだけ指定する */
    scoreSink?: ScoreSink;
    /** チーム構成を受け取るときだけ指定する */
    teamSink?: TeamSink;
    /** ゲームの終了とスナップショット成績を受け取るときだけ指定する */
    persistentSink?: PersistentSink;
}

export const defaultPersistentResumeOptions: PersistentResumeOptions = {
    catchUpTimeoutMs: 120000,
    maxSteps: 100,
    tickCheckTimeoutMs: 10000,
};

export interface ExecResult {
    crashed: boolean;
    errorLogged: boolean;
}

export class ExecRunner {
    _param: StartPlayRequest;
    _host: ExecHost;
    _runner?: RunnerV3;
    _session?: SessionLike;
    _onPlayEndBound: (reason: PlayEndReason) => void;
    _resumeOptions: PersistentResumeOptions;
    _crashing = false;
    _errorLogged = false;
    _reported = false;
    /** 再開で追いついている途中か。アクティブに切り替えたあと、Tick が届いたと確かめるまで続く */
    _resuming = false;
    /** 再開で、パッシブとして追いついている途中か */
    _catchingUp = false;
    _resumeError?: unknown;
    /** ゲームが正常に終わったと申告したか */
    _gameEnded = false;
    /** ゲームが `g.game.terminateGame()` で止まったか */
    _terminated = false;

    constructor(
        param: StartPlayRequest,
        host: ExecHost,
        resumeOptions: PersistentResumeOptions = defaultPersistentResumeOptions,
    ) {
        this._param = param;
        this._host = host;
        this._resumeOptions = resumeOptions;
        this._onPlayEndBound = this._onPlayEnd.bind(this);
    }

    async start() {
        const playId = this._param.playId;
        await playStorage.run(
            { playId, logSink: this._host.logSink },
            async () => {
                const ctx = playStorage.getStore();
                if (ctx) {
                    ctx.onError = () => {
                        if (this._crashing || this._errorLogged) return;
                        this._errorLogged = true;
                    };
                }
                const persistent = this._param.persistent;
                if (persistent?.type === "resume") {
                    await this._resume(persistent);
                    return;
                }
                this._session = this._openSession(
                    playId,
                    this._param.playToken,
                );
                const amflow = await this._createAMFlow(this._session);
                this._subscribePlayEnd(amflow);
                const runner = (this._runner = this._createRunner(
                    playId,
                    amflow,
                    "active",
                    this._param.playToken,
                ));
                const game = await runner.start({ paused: false });
                if (!game) {
                    throw new Error(
                        `failed to start runner (runnerId = "${runner.runnerId}", playId = "${playId}")`,
                    );
                }
                this._watchTermination(game);
                this._initGame(amflow);
            },
        );
    }

    /**
     * 止めた常時起動型のプレイを、パッシブで追いついてからアクティブに切り替えて続ける。
     * 切り替えたあと storage が Tick を受け取ったことを確かめてから戻る。
     * それまでのエラーはゲームの異常終了として通知せず、起動の失敗として投げる
     */
    async _resume(persistent: PersistentPlayResume) {
        const { passivePlayToken, latestFrame } = persistent;
        const playId = this._param.playId;
        this._session = this._openSession(playId, passivePlayToken);
        const amflow = await this._createAMFlow(this._session);
        this._subscribePlayEnd(amflow);
        const runner = (this._runner = this._createRunner(
            playId,
            amflow,
            "passive",
            passivePlayToken,
        ));
        this._resuming = true;
        this._catchingUp = true;
        try {
            const game = await runner.start({ paused: true });
            this._throwResumeError();
            if (!game) {
                throw new Error(
                    `failed to start runner (runnerId = "${runner.runnerId}", playId = "${this._param.playId}")`,
                );
            }
            this._watchTermination(game);
            const nextAge = await catchUpAndPromote({
                runner,
                game,
                latestFrame,
                activePlayToken: this._param.playToken,
                options: this._resumeOptions,
                throwIfFailed: () => this._throwResumeError(),
            });
            this._catchingUp = false;
            this._throwResumeError();
            await waitTickAccepted(
                amflow,
                nextAge,
                this._resumeOptions.tickCheckTimeoutMs,
            );
            this._throwResumeError();
            console.log("resumed the persistent play", {
                playId: this._param.playId,
                latestFrame,
                nextAge,
            });
        } finally {
            this._resuming = false;
            this._catchingUp = false;
        }
    }

    _throwResumeError() {
        if (this._resumeError !== undefined) {
            throw this._resumeError;
        }
    }

    async stop(): Promise<ExecResult> {
        if (this._runner) {
            this._unsubscribePlayEnd(this._runner);
            this._runner.stop();
            this._runner = undefined;
        }
        if (this._session) {
            await this._closeSession(this._session);
            this._session = undefined;
        }
        return {
            crashed: this._crashing,
            errorLogged: this._errorLogged,
        };
    }

    /**
     * アクティブインスタンスの `g.game.external` に入れる値を作る。
     *
     * WHY: 拡張ライブラリ側も `g.game.isActiveInstance()` で報告元を絞るので
     * 二重だが、宣言していないコンテンツに生やさなければ、そもそも無駄な
     * 処理も通信も起きない。
     */
    _createExternalValue() {
        const { scoreSink, teamSink, persistentSink } = this._host;
        return {
            ...(scoreSink && {
                scoreboard: this._createScoreboardExternal(scoreSink),
            }),
            ...(teamSink && { team: this._createTeamExternal(teamSink) }),
            ...(persistentSink && {
                persistent: createPersistentExternal({
                    playId: this._param.playId,
                    sink: {
                        endGame: () => {
                            this._gameEnded = true;
                            persistentSink.endGame();
                        },
                        updateSnapshotPlay: (patch) =>
                            persistentSink.updateSnapshotPlay(patch),
                        updateSnapshotPlayer: (playerId, patch) =>
                            persistentSink.updateSnapshotPlayer(
                                playerId,
                                patch,
                            ),
                    },
                    limits: this._param.persistentExternal?.limits,
                    accepts: () => !this._catchingUp,
                }),
            }),
        };
    }

    _createScoreboardExternal(scoreSink: ScoreSink) {
        const plugin = new ScoreboardPlugin({
            limits: this._param.scoreboard?.limits,
            backend: {
                record: (subject, patch, rejected) => {
                    if (rejected.length > 0) {
                        // WHY: 黙って消すと、投稿者が「値は送っているのに
                        // 記録されない」で行き詰まる。調査の手がかりを残す
                        for (const entry of rejected) {
                            console.warn("scoreboard の値を破棄しました", {
                                playId: this._param.playId,
                                key: entry.key,
                                reason: entry.reason,
                            });
                        }
                    }
                    if (subject.kind === "play") {
                        scoreSink.updatePlay(patch);
                    } else {
                        scoreSink.updatePlayer(subject.playerId, patch);
                    }
                },
            },
        });
        return plugin.createExternal();
    }

    _createTeamExternal(teamSink: TeamSink) {
        let warned = false;
        const plugin = new TeamPlugin({
            update: (teams) => {
                const limited = limitTeams(teams);
                if (limited.truncated && !warned) {
                    // WHY: 投稿者が content-log で原因を調べられるようにする
                    warned = true;
                    console.warn(
                        "チームの所属が上限を超えたため、一部を画面に表示しません",
                        { playId: this._param.playId },
                    );
                }
                teamSink.updateTeams(limited.teams);
            },
        });
        return plugin.createExternal();
    }

    _openSession(playId: number, playToken: string) {
        const session = (this._session = Session(
            `${this._param.storagePublicUrl}/socket.io`,
            {
                socketType: ProtocolType.WebSocket,
                validationData: {
                    playId: playId.toString(),
                    token: playToken,
                },
            },
        ));
        session.on("error", (err) => {
            console.error("error on session", err);
        });
        return session;
    }

    async _closeSession(session: SessionLike) {
        await new Promise<void>((resolve) => {
            session.close((msg) => {
                if (msg) {
                    console.log(
                        `session of playId = "${this._param.playId}" was ended.`,
                        msg,
                    );
                }
                resolve();
            });
        });
    }

    async _createAMFlow(session: SessionLike) {
        return await new Promise<AMFlowClient>((resolve, reject) => {
            // WHY: storage へつながらない間、socket.io は再接続を繰り返すだけで
            // open の失敗を返さない
            const timer = setTimeout(() => {
                reject(
                    new Error(
                        `failed to connect to storage within ${SESSION_OPEN_TIMEOUT_MS}ms`,
                    ),
                );
            }, SESSION_OPEN_TIMEOUT_MS);
            session.open((err) => {
                clearTimeout(timer);
                if (err) {
                    reject(err);
                } else {
                    session.createClient(
                        {
                            usePrimaryChannel: true,
                            maxPreservingTickSize:
                                this._param.maxPreservingTickSize,
                        },
                        (err, client) => {
                            if (err) {
                                reject(err);
                            } else {
                                resolve(client!);
                            }
                        },
                    );
                }
            });
        });
    }

    _subscribePlayEnd(amflow: AMFlowClient) {
        amflow.onPlayEnd(this._onPlayEndBound);
    }

    _unsubscribePlayEnd(runner: RunnerV3) {
        (runner.amflow as AMFlowClient).offPlayEnd(this._onPlayEndBound);
    }

    _onPlayEnd(reason: PlayEndReason) {
        this._report(reason, "storage");
    }

    _createRunner(
        playId: number,
        amflow: AMFlow,
        executionMode: "active" | "passive",
        playToken: string,
    ) {
        const runner = new RunnerV3({
            contentUrl: this._param.contentUrl,
            assetBaseUrl: this._param.assetBaseUrl,
            configurationUrl: this._param.configurationUrl,
            playId: playId.toString(),
            playToken,
            runnerId: playId.toString(),
            amflow,
            executionMode,
            trusted: true,
            external: {},
            externalValue: this._createExternalValue(),
            loadFileHandler: (url, encoding, cb) => {
                if (
                    !url.startsWith(this._param.assetBaseUrl) &&
                    !url.startsWith(this._param.configurationUrl)
                ) {
                    cb(new Error(`unallowed url ${url}`));
                    return;
                }
                this._host
                    .fetchAsset(url, encoding)
                    .then((data) => cb(null, data))
                    .catch((err) => cb(err));
            },
        });
        runner.errorTrigger.add((err) => {
            if (!this._resuming) {
                this._crashing = true;
            }
            console.error(
                "error on runner",
                { runnerId: runner.runnerId, playId },
                err,
                (err as { cause?: unknown }).cause,
            );
            if (this._resuming) {
                this._resumeError ??= err;
                return;
            }
            this._report("INTERNAL_ERROR", "runtime-error");
        });
        return runner;
    }

    /**
     * ゲームが `g.game.terminateGame()` で止まったことを知る。
     *
     * WHY: エンジンは止まったことを外へ知らせない。止まったゲームはエラーを出さずに
     * 進まなくなるだけで、プレイは開いたまま残る。知る手段が公開されていないため、
     * エンジンが止まるときに呼ぶ内部のメソッドを差し替える
     */
    _watchTermination(game: RunnerV3Game) {
        const engine = game as unknown as {
            _isTerminated?: boolean;
            _terminateGame: () => void;
        };
        const terminate = engine._terminateGame.bind(engine);
        engine._terminateGame = () => {
            terminate();
            this._onTerminated();
        };
        // WHY: 最初のシーンのアセットを読み込めないと、起動を待つ間に止まっている
        if (engine._isTerminated) {
            this._onTerminated();
        }
    }

    /**
     * 終了を申告して止まったゲームは、申告を受けた akashic-server がプレイを閉じる。
     * 申告せずに止まったゲームは、アセットを読み込めなかったときなどにエンジンが
     * 止めたものとして、エラーで止まったプレイと同じに扱う。
     * 通常の部屋には終了を申告する手段がないので、止まれば常にエラーとして扱う
     */
    _onTerminated() {
        if (this._terminated) {
            return;
        }
        this._terminated = true;
        if (this._gameEnded) {
            return;
        }
        if (this._resuming) {
            this._resumeError ??= new Error(
                "the game was terminated while resuming",
            );
            return;
        }
        this._crashing = true;
        console.error(
            this._param.persistent
                ? "ゲームが終了を申告せずに止まりました。アセットを読み込めなかったか、g.game.terminateGame() を直接呼んだ可能性があります。ゲームを終えるときは @multi-indiegame/akashic-persistent の endGame() を使ってください。"
                : "ゲームが止まりました。アセットを読み込めなかったか、g.game.terminateGame() が呼ばれた可能性があります。",
            { playId: this._param.playId },
        );
        this._report("INTERNAL_ERROR", "runtime-error");
    }

    _initGame(amflow: AMFlow) {
        amflow.sendEvent([
            EventCode.Join,
            0,
            this._param.playerId,
            this._param.playerName,
        ] as JoinEvent);
        amflow.sendEvent([
            EventCode.Message,
            0,
            ":akashic",
            {
                type: "start",
                parameters: {
                    mode: this._param.persistent ? PERSISTENT_MODE : "multi",
                    service: "nicolive",
                },
            },
        ] as MessageEvent);
    }

    _report(reason: PlayEndReason, origin: PlayEndOrigin) {
        if (this._reported) {
            return;
        }
        this._reported = true;
        this._host.reportPlayEnded(reason, origin);
    }
}
