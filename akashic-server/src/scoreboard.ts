import { setTimeout as delay } from "node:timers/promises";
import { type Prisma, prisma } from "@multi-indiegame/persist-schema";
import type {
    ScoreboardPatch,
    ScoreboardRecords,
} from "@multi-indiegame/runner-ipc-schema";
import { reconcilePlay } from "@multi-indiegame/scoreboard-schema";
import { logSafe } from "./logSafe";

/**
 * 集計に入れる最短のプレイ時間。部屋を作っては捨てる繰り返しで、プレイとして
 * 成立していない記録が混ざるのを防ぐ。全コンテンツ共通で、投稿者は変えられない。
 */
const MIN_PLAY_SEC = Number.parseInt(
    process.env.SCORE_MIN_PLAY_SEC ?? "30",
    10,
);

// WHY: 記録の確定・突き合わせを後から拾い直す仕組みは無い。ここで失敗したままに
// すると、同意の報告が遅れて届かない限りそのプレイの記録は掲載されない。
// 数秒で済まない障害では諦め、そのプレイが載らないことを許す（ログのアップロードと
// 同じ扱い）。永続化したタスクや起動時の走査で拾い直す仕組みは持たない
const SCORE_RETRY_DELAYS_MS = [1000, 3000];

export interface FinalizeParameterObject {
    playId: number;
    contentId: number;
    records: ScoreboardRecords;
    startedAt: number;
    endedAt: number;
    /** 投稿スクリプトの実行時エラーで終わったか */
    crashed: boolean;
    /**
     * 実行基盤が、最後の記録まで届け切ったと停止に応答したか。
     *
     * WHY: 間引き待ちだった最後の記録が届いていないと、手元にあるのは古い記録になる。
     */
    scoreDelivered: boolean;
}

/**
 * プレイの記録を確定させ、掲載してよいものを掲載用へ反映する。
 *
 * WHY: 記録が残らないことの影響はそのプレイに閉じるので、失敗しても例外を
 * 投げない。プレイの終了処理は止めない（ログのアップロードと同じ扱い）
 */
export async function settleScoreRecords(
    param: FinalizeParameterObject,
): Promise<void> {
    const finalized = await retryScoreTask(
        () => finalizeScoreRecords(param),
        `failed to finalize score records (playId = "${param.playId}")`,
    );
    if (!finalized) {
        return;
    }
    // WHY: 掲載してよいかの判定はこの呼び出しの中だけで行う。
    // ここは「揃ったので突き合わせてほしい」と伝えるだけで、
    // 同意そのものは扱わない
    await retryScoreTask(
        () => reconcilePlay(param.playId),
        `failed to reconcile score records (playId = "${param.playId}")`,
    );
}

/**
 * 常時起動型のゲームのサイクルを、サイクルごとのスコアボードの一覧に加える。
 * 同じプレイを何度渡しても 1 つにとどめる。
 *
 * WHY: 失敗しても例外を投げない。サイクルの記録は全体の統計には載るので、
 * 欠けるのはサイクルごとのスコアボードの 1 回分だけで済む
 */
export async function recordScoreCycle(playId: number): Promise<void> {
    await retryScoreTask(
        () =>
            prisma.$transaction(async (tx) => {
                const existing = await tx.scoreCycle.findUnique({
                    where: { playId },
                    select: { playId: true },
                });
                if (existing) {
                    return;
                }
                const play = await tx.play.findUniqueOrThrow({
                    where: { id: playId },
                    select: {
                        createdAt: true,
                        endedAt: true,
                        content: { select: { gameId: true } },
                    },
                });
                const gameId = play.content.gameId;
                const game = await tx.game.update({
                    where: { id: gameId },
                    data: { cycleCount: { increment: 1 } },
                    select: { cycleCount: true },
                });
                await tx.scoreCycle.create({
                    data: {
                        playId,
                        gameId,
                        number: game.cycleCount,
                        startedAt: play.createdAt,
                        endedAt: play.endedAt ?? new Date(),
                    },
                });
            }),
        `failed to record score cycle (playId = "${playId}")`,
    );
}

/**
 * 常時起動型のプレイの、進行中の記録の控えを読む
 */
export async function loadScoreState(
    playId: number,
): Promise<ScoreboardRecords | undefined> {
    const state = await prisma.playScoreState.findUnique({
        where: { playId },
        select: { records: true },
    });
    return state ? (state.records as ScoreboardRecords) : undefined;
}

/**
 * 常時起動型のプレイの、進行中の記録を控える
 */
export async function saveScoreState(
    playId: number,
    records: ScoreboardRecords,
): Promise<void> {
    const json = records as Prisma.InputJsonValue;
    await prisma.playScoreState.upsert({
        where: { playId },
        create: { playId, records: json },
        update: { records: json },
    });
}

/**
 * 常時起動型のプレイの、スナップショット成績を読む
 */
export async function loadSnapshotScore(
    playId: number,
): Promise<ScoreboardRecords | undefined> {
    const score = await prisma.playSnapshotScore.findUnique({
        where: { playId },
        select: { records: true },
    });
    return score ? (score.records as ScoreboardRecords) : undefined;
}

/**
 * 常時起動型のプレイの、スナップショット成績を置き換える
 */
export async function saveSnapshotScore(
    playId: number,
    records: ScoreboardRecords,
): Promise<void> {
    const json = records as Prisma.InputJsonValue;
    await prisma.playSnapshotScore.upsert({
        where: { playId },
        create: { playId, records: json },
        update: { records: json },
    });
}

/**
 * プレイの記録を確定させる。
 *
 * WHY: ここでは**誰の記録かを決めない**。同意はブラウザにしか現れず、実行基盤
 * からは見えないため、subjectKey は後段の突き合わせで埋まる。この段の仕事は
 * 「届いた記録を、あとから引ける形にして残す」ことに限る。
 *
 * WHY: すでに確定したプレイでは何もしない。確定の成否が呼び出し側へ届かず
 * 再試行されたとき、反映済みの行を置き換えると掲載用の印が消える。
 */
export async function finalizeScoreRecords(
    param: FinalizeParameterObject,
): Promise<void> {
    const entries = collectEntries(param.records);
    if (entries.length === 0) {
        return;
    }
    const content = await prisma.content.findUnique({
        where: { id: param.contentId },
        select: { gameId: true },
    });
    if (!content) {
        return;
    }
    const endedAt = new Date(param.endedAt);
    const durationSec = Math.max(
        0,
        Math.floor((param.endedAt - param.startedAt) / 1000),
    );
    // 集計に入れない記録も、印を付けて残す。後から方針を変えても作り直せる
    const excluded =
        param.crashed || !param.scoreDelivered || durationSec < MIN_PLAY_SEC;
    // WHY: 途中で失敗したら 1 件も残さない。一部だけ残ると、呼び出し側が
    // 丸ごと試し直すまでの間に、そのプレイの記録が欠けたまま突き合わされうる。
    // 1 件でも残っていれば、確定は済んでいる
    await prisma.$transaction(async (tx) => {
        const finalized = await tx.scoreRecord.findFirst({
            where: { playId: param.playId },
            select: { id: true },
        });
        if (finalized) {
            return;
        }
        for (const entry of entries) {
            await saveRecord(tx, {
                playId: param.playId,
                playerId: entry.playerId,
                gameId: content.gameId,
                contentId: param.contentId,
                endedAt,
                durationSec,
                excluded,
                patch: entry.patch,
            });
        }
    });
}

interface RecordEntry {
    playerId: string | null;
    patch: ScoreboardPatch;
}

function collectEntries(records: ScoreboardRecords): RecordEntry[] {
    const entries: RecordEntry[] = [];
    if (records.play && Object.keys(records.play).length > 0) {
        entries.push({ playerId: null, patch: records.play });
    }
    for (const [playerId, patch] of Object.entries(records.players ?? {})) {
        if (patch && Object.keys(patch).length > 0) {
            entries.push({ playerId, patch });
        }
    }
    return entries;
}

interface SaveRecordParameterObject {
    playId: number;
    playerId: string | null;
    gameId: number;
    contentId: number;
    endedAt: Date;
    durationSec: number;
    excluded: boolean;
    patch: ScoreboardPatch;
}

async function saveRecord(
    tx: Prisma.TransactionClient,
    param: SaveRecordParameterObject,
): Promise<void> {
    const data = {
        playId: param.playId,
        playerId: param.playerId,
        gameId: param.gameId,
        contentId: param.contentId,
        endedAt: param.endedAt,
        durationSec: param.durationSec,
        excluded: param.excluded,
    };
    const record = await tx.scoreRecord.create({ data, select: { id: true } });
    const values = Object.entries(param.patch).flatMap(([key, value]) => {
        if (!isValidRecordKey(key)) {
            return [];
        }
        const column = toColumn(value);
        if (!column) {
            return [];
        }
        return [
            {
                recordId: record.id,
                gameId: param.gameId,
                contentId: param.contentId,
                key,
                endedAt: param.endedAt,
                ...column,
            },
        ];
    });
    if (values.length > 0) {
        await tx.scoreValue.createMany({ data: values });
    }
}

/** @multi-indiegame/akashic-scoreboard の RECORD_KEY_PATTERN */
const RECORD_KEY_PATTERN = /^[a-zA-Z0-9_:-]{1,32}$/;

/** @multi-indiegame/akashic-scoreboard の RESERVED_RECORD_KEYS */
const RESERVED_RECORD_KEYS = ["__proto__"];

/**
 * キー名が拡張ライブラリの仕様に合うか。
 *
 * WHY: 拡張ライブラリでも弾いているが、値の型と同じく受け取る側でも確かめる
 * （PROTOCOL.md 8 章）
 */
function isValidRecordKey(key: string): boolean {
    return !RESERVED_RECORD_KEYS.includes(key) && RECORD_KEY_PATTERN.test(key);
}

/**
 * 値を、並べ替えや範囲指定ができる列へ振り分ける。
 *
 * WHY: 型が合わない値はここで落とす。runner と拡張ライブラリでも検証しているが、
 * external は同一オリジンなら直接叩けるので、受け取る側でも確かめる
 * （PROTOCOL.md 8 章）。
 */
function toColumn(
    value: ScoreboardPatch[string],
): { numValue: number } | { strValue: string } | { boolValue: boolean } | null {
    if (typeof value === "number") {
        return Number.isFinite(value) ? { numValue: value } : null;
    }
    if (typeof value === "string") {
        return { strValue: value };
    }
    if (typeof value === "boolean") {
        return { boolValue: value };
    }
    return null;
}

async function retryScoreTask(
    task: () => Promise<unknown>,
    failureMessage: string,
): Promise<boolean> {
    for (let attempt = 0; ; attempt++) {
        try {
            await task();
            return true;
        } catch (err) {
            if (attempt >= SCORE_RETRY_DELAYS_MS.length) {
                console.warn("%s", logSafe(failureMessage), err);
                return false;
            }
            await delay(SCORE_RETRY_DELAYS_MS[attempt]);
        }
    }
}
