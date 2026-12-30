import type { AMFlow } from "@akashic/amflow";
import type { TickList } from "@akashic/playlog";
import type { RunnerV3, RunnerV3Game } from "@akashic/headless-driver";

type DriverConfiguration = NonNullable<
    Parameters<RunnerV3["changeGameDriverState"]>[0]["driverConfiguration"]
>;

/** game-driver の `ExecutionMode.Active`。headless-driver は列挙型を公開していない */
const EXECUTION_MODE_ACTIVE = 0 as NonNullable<
    DriverConfiguration["executionMode"]
>;

const TICK_CHECK_INTERVAL_MS = 500;
const TICK_RETRY_INTERVAL_MS = 500;

export interface PersistentResumeOptions {
    /** `advanceLatest()` で追いつくまで待つ時間 */
    catchUpTimeoutMs: number;
    /** `advanceLatest()` のあとに `step()` で進める回数の上限 */
    maxSteps: number;
    /** アクティブに切り替えたあと、storage が Tick を受け取るまで待つ時間 */
    tickCheckTimeoutMs: number;
}

export interface CatchUpParameters {
    runner: RunnerV3;
    game: RunnerV3Game;
    /** storage に Tick が届いている最後のフレーム */
    latestFrame: number;
    activePlayToken: string;
    options: PersistentResumeOptions;
    /** 追いつく途中でゲームが続けられなくなっていたら投げる */
    throwIfFailed: () => void;
}

/**
 * パッシブで一時停止のまま起動したプレイを storage の最新フレームまで進め、
 * 同じ接続のままアクティブに切り替える。戻り値はアクティブとして最初に作る Tick のフレーム。
 *
 * WHY: game-driver と headless-driver には、既存の playlog の途中からアクティブで
 * 始める API がない。アクティブで起動すると新しい乱数のシードで最初から始めてしまう。
 * 追いつくまでは書き込み権限のない playToken を使う。書き込み権限があると
 * `g.game.isActiveInstance()` が真になり、追いつく途中でイベントを送り直すため。
 */
export async function catchUpAndPromote(param: CatchUpParameters) {
    const { runner, game, latestFrame, activePlayToken, options } = param;
    await runner.advanceLatest(options.catchUpTimeoutMs);
    param.throwIfFailed();
    // WHY: advanceLatest() は残りの Tick が少ないと、最後の Tick を進めずに戻る
    let steps = 0;
    while (game.age <= latestFrame) {
        if (steps >= options.maxSteps) {
            throw new Error(
                `failed to catch up to frame ${latestFrame} (age = ${game.age}, steps = ${steps})`,
            );
        }
        const age = game.age;
        await runner.step();
        steps++;
        // WHY: 止まったゲームは age が進まない。step() の回数を使い切るまで待たせない
        param.throwIfFailed();
        if (game.age === age) {
            // WHY: Tick がないと返ってくると、game-driver は次に取りに行くまで 10 秒ほど待つ。
            // その間に step() の回数を使い切らないよう、間を置いて取り直す
            await new Promise((resolve) =>
                setTimeout(resolve, TICK_RETRY_INTERVAL_MS),
            );
            await runner.advanceLatest(options.catchUpTimeoutMs);
        }
    }
    const nextAge = game.age;
    // WHY: 次に作る Tick のフレームを決める公開 API がないため、内部の GameDriver を使う
    (
        runner as unknown as { driver: { setNextAge(age: number): void } }
    ).driver.setNextAge(nextAge);
    await runner.changeGameDriverState({
        driverConfiguration: {
            executionMode: EXECUTION_MODE_ACTIVE,
            playToken: activePlayToken,
        },
    });
    runner.resume();
    return nextAge;
}

/**
 * storage が `frame` の Tick を受け取るまで待つ。
 *
 * WHY: アクティブに切り替えたときの次のフレームがずれると、storage は Tick を
 * エラーなしで捨てる。ゲームは動き続けて見えるが、参加者の画面は止まる
 */
export async function waitTickAccepted(
    amflow: AMFlow,
    frame: number,
    timeoutMs: number,
) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const tickList = await new Promise<TickList | null>(
            (resolve, reject) => {
                amflow.getTickList(
                    { begin: frame, end: frame + 1 },
                    (err, result) =>
                        err ? reject(err) : resolve(result ?? null),
                );
            },
        );
        if (tickList && tickList[1] >= frame) {
            return;
        }
        if (Date.now() >= deadline) {
            throw new Error(
                `storage did not accept the tick of frame ${frame} within ${timeoutMs}ms`,
            );
        }
        await new Promise((resolve) =>
            setTimeout(resolve, TICK_CHECK_INTERVAL_MS),
        );
    }
}
