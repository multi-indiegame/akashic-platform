import {
    GetObjectCommand,
    NoSuchKey,
    PutObjectCommand,
} from "@aws-sdk/client-s3";
import { Prisma, prisma } from "@multi-indiegame/persist-schema";
import {
    ScoreFieldSetting,
    ScoreboardFormatDefinition,
    fetchFormatAt,
    fieldSetting,
} from "@multi-indiegame/scoreboard-schema";
import { getS3Client } from "./content-utils";
import { logSafe } from "./log-safe";

/**
 * 閉じた月と、常時起動型のゲームで終えたサイクルの集計を凍結して置いておく。
 *
 * WHY: 生成は**その月・サイクルのページが初めて開かれたとき**。 次からは S3 を返す。
 * 開かれないまま生レコードを消す時期が来たものは、manager-server が消す前に凍結させる。
 *
 * WHY: 凍結するのは集計済みの値と主体の鍵だけで、**表示名は入れない**。
 * 改名・退会・掲載の取りやめが、過去の月にも効くようにするため。
 */

const PREFIX = "scoreboard-archive";

/**
 * 複数ランクインの並びとして凍結する件数。
 *
 * WHY: 表示は 10 件でも、歴代と同じく表示件数を増やしたときのために余裕を持たせる。
 * 全件持つと、凍結の大きさがその月のプレイ数に比例して膨らむ。
 */
const ARCHIVE_ENTRY_LIMIT = 100;

/**
 * WHY: 公開しているコンテンツ配信用のバケットには置かない。凍結した JSON は
 * 掲載の絞り込み（投稿者が隠したキー、上位 10 件、日時を出すかどうか）を
 * 通す前の中身で、主体の鍵もそのまま持っている。**置き場所が公開されていると、
 * 鍵が `scoreboard-archive/<gameId>/<YYYY-MM>.json` と割り出せる以上、
 * 絞り込みを飛び越えて読めてしまう。** 読み出しはサーバー側からしか行わないので、
 * 公開配信する必要もない。
 */
function getArchiveBucket() {
    if (!process.env.S3_ARCHIVE_BUCKET) {
        throw new Error("S3_ARCHIVE_BUCKET is required.");
    }
    return process.env.S3_ARCHIVE_BUCKET;
}

const archiveKeyPrefix = process.env.S3_ARCHIVE_KEY_PREFIX ?? "";

/** 1 つのキーの集計。月の中での最大・最小・最後の値と、その日時 */
export interface ArchivedAggregate {
    max: number | null;
    min: number | null;
    sum: number;
    count: number;
    last: number | null;
    recordCount: number;
    trueCount: number;
    /**
     * 日時（ISO 8601）。日時を出す設定のときに使う。持つ前に凍結した分には無い
     */
    maxAt?: string | null;
    minAt?: string | null;
    lastAt?: string | null;
}

/** 主体ごとの集計。全損したときに歴代を組み直す材料でもある */
export interface ArchivedSubject extends ArchivedAggregate {
    subjectKey: string;
}

export interface ArchivedKey {
    key: string;
    subjects: ArchivedSubject[];
    /**
     * 複数ランクインの設定のときに使う、1 プレイ 1 件の並び。凍結した版の向きで
     * 上位 {@link ARCHIVE_ENTRY_LIMIT} 件だけを持つ
     */
    entries?: { subjectKey: string; value: number; at: string }[];
}

/** プレイ自体の記録。主体がいないのでキーごとに 1 件 */
export interface ArchivedPlayTotal extends ArchivedAggregate {
    key: string;
}

/** 凍結した集計。月別とサイクル別で同じ形 */
export interface ScoreArchive {
    gameId: number;
    formatVersion: number;
    format: ScoreboardFormatDefinition;
    /**
     * 凍結した日時（ISO 8601）。これより後に作り直された主体は、掲載を取りやめる
     * 前の記録の持ち主とみなして伏せる
     */
    builtAt: string;
    playCounts: { subjectKey: string; count: number }[];
    keys: ArchivedKey[];
    /** 投稿者の設定で出すかが決まる。凍結の時点では絞らない */
    playTotals?: ArchivedPlayTotal[];
}

export interface MonthlyArchive extends ScoreArchive {
    month: string;
}

export interface CycleArchive extends ScoreArchive {
    playId: number;
    /** ゲームの中でのサイクルの通し番号 */
    number: number;
}

/**
 * サイクルが終わってから凍結するまでの時間。それまでは生レコードから組み立てて返す。
 *
 * WHY: 名前の掲載への同意は、プレイが終わったあとに届いて反映されることがある。
 * 終わってすぐに凍結すると、そのあとに反映された記録がサイクル別に載らない
 */
const CYCLE_FREEZE_DELAY_MS = 24 * 60 * 60 * 1000;

/** 凍結する範囲 */
type ArchiveScope =
    | { kind: "month"; month: string }
    | { kind: "cycle"; playId: number; endedAt: Date };

/** `YYYY-MM` として妥当か */
export function isValidMonth(month: string): boolean {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

/** その月がもう閉じているか。閉じていない月は凍結しない */
export function isClosedMonth(month: string, now = new Date()): boolean {
    return month < toMonth(now);
}

export function toMonth(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthRange(month: string): { from: Date; to: Date } {
    const [year, mon] = month.split("-").map(Number);
    return {
        from: new Date(Date.UTC(year, mon - 1, 1)),
        to: new Date(Date.UTC(year, mon, 1)),
    };
}

/**
 * その月のアーカイブを返す。無ければ作る。
 *
 * 閉じていない月は凍結できないので null を返す（呼び出し側が生レコードから出す）。
 * S3 から一時的に読めなかったときは例外を投げる。
 */
export async function fetchMonthlyArchive(
    gameId: number,
    month: string,
): Promise<MonthlyArchive | null> {
    return (await loadArchive(gameId, month))?.archive ?? null;
}

/**
 * その月を凍結し、結果を返す。
 *
 * - `archived`: 凍結済み。S3 から読めたか、書き込めた
 * - `empty`: アーカイブに載せる情報が無い。生レコードを消しても失うものは無い
 * - `failed`: 凍結できなかった
 *
 * WHY: 凍結はその月のページが開かれたときに行うので、誰も開かない月は凍結
 * されないまま生レコードの保持期間を過ぎうる。生レコードを消す前に呼ぶ
 *
 * WHY: 台帳に行があるだけでは凍結済みとみなさない。S3 の実体が消えていれば、
 * 生レコードが残っているうちに作り直す
 */
export async function ensureMonthlyArchive(
    gameId: number,
    month: string,
): Promise<"archived" | "empty" | "failed"> {
    try {
        const loaded = await loadArchive(gameId, month);
        if (!loaded) {
            return "empty";
        }
        return loaded.stored ? "archived" : "failed";
    } catch (err) {
        console.warn(
            "failed to ensure scoreboard archive (gameId = %s, month = %s)",
            logSafe(gameId),
            logSafe(month),
            err,
        );
        return "failed";
    }
}

/** `stored` は、返した中身が S3 に置かれていることを表す */
async function loadArchive(
    gameId: number,
    month: string,
): Promise<{ archive: MonthlyArchive; stored: boolean } | null> {
    if (!isValidMonth(month) || !isClosedMonth(month)) {
        return null;
    }
    const existing = await prisma.scoreboardArchive.findUnique({
        where: { gameId_month: { gameId, month } },
        select: { s3Key: true, createdAt: true },
    });
    if (!existing) {
        return await buildArchive(gameId, month);
    }
    // WHY: 一時的に読めなかっただけなら作り直さず例外にする。凍結後に反映された
    // 記録や掲載の取りやめが混ざった内容で、凍結済みの中身を上書きしてしまう
    const stored = await readArchive<MonthlyArchive>(existing.s3Key);
    if (stored !== "missing") {
        // WHY: builtAt を持つ前に凍結した分は、台帳を作った日時で代える。
        // 凍結と同じ処理の中で作っているので、ずれは書き込みにかかる時間だけ
        return {
            archive: {
                ...stored,
                builtAt: stored.builtAt ?? existing.createdAt.toISOString(),
            },
            stored: true,
        };
    }
    const built = await buildArchive(gameId, month);
    if (!built) {
        // WHY: S3 の実体がライフサイクルポリシーで先に消えうる
        await prisma.scoreboardArchive.deleteMany({
            where: { gameId, month },
        });
    }
    return built;
}

async function buildArchive(
    gameId: number,
    month: string,
): Promise<{ archive: MonthlyArchive; stored: boolean } | null> {
    const collected = await collectArchive(gameId, { kind: "month", month });
    if (!collected) {
        return null;
    }
    const archive: MonthlyArchive = { ...collected, month };
    return {
        archive,
        stored: await writeArchive(
            gameId,
            month,
            archive.formatVersion,
            archive,
        ),
    };
}

/**
 * 範囲の中の記録を集計する。載せる情報が 1 つも無ければ null を返す
 */
async function collectArchive(
    gameId: number,
    scope: ArchiveScope,
): Promise<ScoreArchive | null> {
    // WHY: Prisma は undefined の条件を無視する。範囲に合う条件だけを効かせる
    const endedAt =
        scope.kind === "month"
            ? {
                  gte: monthRange(scope.month).from,
                  lt: monthRange(scope.month).to,
              }
            : undefined;
    const playId = scope.kind === "cycle" ? scope.playId : undefined;
    // WHY: 値を読む前の時点にする。読んでいる最中に作り直された主体も伏せる側に倒す
    const builtAt = new Date().toISOString();
    // WHY: その月の終わり・そのサイクルの終わりに有効だった版で固める。あとで
    // 投稿者が設定を変えても、過去の月・サイクルの見え方は変わらない
    const format = await fetchFormatAt(
        gameId,
        scope.kind === "month" ? monthRange(scope.month).to : scope.endedAt,
    );
    // WHY: 前の月の記録が遅れて反映されうる。別々の時点で読むと、値とプレイ回数が
    // 食い違ったまま凍結されるので、同じ時点のデータで読む
    const { values, playValues, playCounts } = await prisma.$transaction(
        async (tx) => ({
            values: await tx.scoreValue.findMany({
                where: {
                    gameId,
                    subjectKey: { not: null },
                    endedAt,
                    record: playId === undefined ? undefined : { playId },
                },
                select: {
                    key: true,
                    subjectKey: true,
                    numValue: true,
                    boolValue: true,
                    endedAt: true,
                },
                // WHY: 後から読んだ値を「最後の値」とするので、終わった順に並べる
                orderBy: [{ endedAt: "asc" }, { id: "asc" }],
            }),
            // WHY: プレイ自体の記録も同じ月に凍結する。生レコードが消えたあとでも、
            // 月別の表示が組み立てられるようにする
            playValues: await tx.scoreValue.findMany({
                where: {
                    gameId,
                    endedAt,
                    record: { playerId: null, excluded: false, playId },
                },
                select: {
                    key: true,
                    numValue: true,
                    boolValue: true,
                    endedAt: true,
                },
                orderBy: [{ endedAt: "asc" }, { id: "asc" }],
            }),
            // WHY: 1 サイクルは 1 プレイなので、サイクル別ではプレイ回数を数えない
            playCounts:
                scope.kind === "month"
                    ? await tx.scoreRecord.groupBy({
                          by: ["subjectKey"],
                          where: {
                              gameId,
                              // WHY: 歴代（ScorePlayCount）と揃え、サインイン利用者だけ数える
                              subjectKey: { startsWith: "u:" },
                              endedAt,
                          },
                          _count: { _all: true },
                      })
                    : [],
        }),
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const byKey = new Map<string, Map<string, ArchivedSubject>>();
    const entries = new Map<
        string,
        { subjectKey: string; value: number; at: string }[]
    >();
    for (const value of values) {
        const subjectKey = value.subjectKey!;
        const subjects = byKey.get(value.key) ?? new Map();
        byKey.set(value.key, subjects);
        const subject = subjects.get(subjectKey) ?? {
            subjectKey,
            ...emptyAggregate(),
        };
        accumulate(subject, value);
        if (value.numValue != null) {
            const list = entries.get(value.key) ?? [];
            list.push({
                subjectKey,
                value: value.numValue,
                at: value.endedAt.toISOString(),
            });
            entries.set(value.key, list);
        }
        subjects.set(subjectKey, subject);
    }
    // WHY: 載せる情報が 1 つも無いときだけ凍結しない。値が 1 つも受け付けられ
    // なかった記録でも、掲載に同意したサインイン利用者の分はプレイ回数に数える
    if (
        values.length === 0 &&
        playValues.length === 0 &&
        playCounts.length === 0
    ) {
        return null;
    }
    const playTotals = new Map<string, ArchivedPlayTotal>();
    for (const value of playValues) {
        const total = playTotals.get(value.key) ?? {
            key: value.key,
            ...emptyAggregate(),
        };
        accumulate(total, value);
        playTotals.set(value.key, total);
    }
    return {
        gameId,
        formatVersion: format.version,
        format,
        builtAt,
        playCounts: playCounts.map((row) => ({
            subjectKey: row.subjectKey!,
            count: row._count._all,
        })),
        keys: [...byKey.entries()].map(([key, subjects]) => ({
            key,
            subjects: [...subjects.values()],
            entries: topEntries(entries.get(key), fieldSetting(format, key)),
        })),
        playTotals: [...playTotals.values()],
    };
}

/**
 * 凍結した版の向きで上位だけを残す。
 *
 * WHY: 凍結した版はあとから変わらず、表示もこの版の向きで同じ順に並べるので、
 * 上位を切り出しても表示される並びは変わらない。掲載を取りやめた主体は表示の
 * 段で名前を伏せるだけで行は残すため、ここで切っても件数は減らない。
 */
function topEntries(
    list: { subjectKey: string; value: number; at: string }[] | undefined,
    setting: ScoreFieldSetting,
): { subjectKey: string; value: number; at: string }[] | undefined {
    if (!list || setting.dedupe !== "all") {
        return undefined;
    }
    // 同値のときは先に達成したほうを上位に置く。表示の並べ替えと揃える
    return [...list]
        .sort((a, b) =>
            setting.direction === "high"
                ? b.value - a.value || Date.parse(a.at) - Date.parse(b.at)
                : a.value - b.value || Date.parse(a.at) - Date.parse(b.at),
        )
        .slice(0, ARCHIVE_ENTRY_LIMIT);
}

function emptyAggregate(): ArchivedAggregate {
    return {
        max: null,
        min: null,
        sum: 0,
        count: 0,
        last: null,
        recordCount: 0,
        trueCount: 0,
        maxAt: null,
        minAt: null,
        lastAt: null,
    };
}

/**
 * 終わった順に 1 件ずつ積む。
 *
 * WHY: 最大・最小が同じ値のときは先に達成したほうの日時を残す。歴代と揃える
 */
function accumulate(
    aggregate: ArchivedAggregate,
    value: {
        numValue: number | null;
        boolValue: boolean | null;
        endedAt: Date;
    },
): void {
    const at = value.endedAt.toISOString();
    const num = value.numValue;
    aggregate.recordCount++;
    aggregate.lastAt = at;
    // WHY: 数値でない記録が最後なら null にする。歴代・直近と揃える
    aggregate.last = num;
    if (value.boolValue === true) {
        aggregate.trueCount++;
    }
    if (num == null) {
        return;
    }
    aggregate.count++;
    aggregate.sum += num;
    if (aggregate.max == null || num > aggregate.max) {
        aggregate.max = num;
        aggregate.maxAt = at;
    }
    if (aggregate.min == null || num < aggregate.min) {
        aggregate.min = num;
        aggregate.minAt = at;
    }
}

function toKey(gameId: number, month: string): string {
    return `${PREFIX}/${gameId}/${month}.json`;
}

async function writeArchive(
    gameId: number,
    month: string,
    formatVersion: number,
    archive: MonthlyArchive,
): Promise<boolean> {
    const key = toKey(gameId, month);
    try {
        await getS3Client().send(
            new PutObjectCommand({
                Bucket: getArchiveBucket(),
                Key: `${archiveKeyPrefix}${key}`,
                Body: JSON.stringify(archive),
                ContentType: "application/json",
            }),
        );
        await prisma.scoreboardArchive.upsert({
            where: { gameId_month: { gameId, month } },
            create: { gameId, month, formatVersion, s3Key: key },
            update: { formatVersion, s3Key: key },
        });
        return true;
    } catch (err) {
        // WHY: 凍結できなくても表示はできる（その場で組み立てた結果を返す）。
        // 次に開かれたときに作り直せばよい
        console.warn(
            "failed to write scoreboard archive (gameId = %s, month = %s)",
            logSafe(gameId),
            logSafe(month),
            err,
        );
        return false;
    }
}

async function readArchive<T extends ScoreArchive>(
    key: string,
): Promise<T | "missing"> {
    try {
        const res = await getS3Client().send(
            new GetObjectCommand({
                Bucket: getArchiveBucket(),
                Key: `${archiveKeyPrefix}${key}`,
            }),
        );
        const body = await res.Body?.transformToString();
        if (!body) {
            throw new Error("scoreboard archive has no body");
        }
        return JSON.parse(body) as T;
    } catch (err) {
        if (err instanceof NoSuchKey) {
            return "missing";
        }
        throw err;
    }
}

/**
 * 統計ページに出す、選べる月の一覧
 *
 * WHY: 凍結はその月が開かれたときに行う。凍結済みの月だけを並べると、まだ
 * 凍結していない月へたどり着けず、いつまでも凍結されない。生レコードが残る
 * 閉じた月も並べる
 */
export async function listArchivedMonths(gameId: number): Promise<string[]> {
    const [archived, raw] = await Promise.all([
        prisma.scoreboardArchive.findMany({
            where: { gameId },
            select: { month: true },
        }),
        prisma.$queryRaw<{ month: string }[]>`
            SELECT DISTINCT to_char("endedAt", 'YYYY-MM') AS "month"
            FROM "ScoreRecord"
            WHERE "gameId" = ${gameId}
              AND "endedAt" < ${monthRange(toMonth(new Date())).from}
        `,
    ]);
    return [...new Set([...archived, ...raw].map((row) => row.month))].sort(
        (a, b) => b.localeCompare(a),
    );
}

/** 統計ページに出す、選べるサイクル */
export interface ArchivedCycle {
    number: number;
    startedAt: Date;
    endedAt: Date;
}

/**
 * 統計ページに出す、選べるサイクルの一覧（新しい順）
 */
export async function listCycles(gameId: number): Promise<ArchivedCycle[]> {
    return await prisma.scoreCycle.findMany({
        where: { gameId },
        select: { number: true, startedAt: true, endedAt: true },
        orderBy: { number: "desc" },
    });
}

/**
 * そのサイクルの集計を返す。終わってから {@link CYCLE_FREEZE_DELAY_MS} が経っていれば
 * 凍結し、まだなら生レコードから組み立てるだけにする。
 *
 * 載せる情報が無いサイクルは null を返す。S3 から一時的に読めなかったときは例外を投げる。
 */
export async function fetchCycleArchive(
    gameId: number,
    number: number,
): Promise<CycleArchive | null> {
    const cycle = await prisma.scoreCycle.findUnique({
        where: { gameId_number: { gameId, number } },
        select: cycleSelect,
    });
    if (!cycle) {
        return null;
    }
    return (await loadCycleArchive(cycle))?.archive ?? null;
}

/**
 * その月に生レコードを持つサイクルを凍結し、まとめた結果を返す。結果の意味は
 * {@link ensureMonthlyArchive} と同じで、1 つでも凍結できなければ `failed` にする。
 *
 * WHY: 生レコードは月ごとに消す。サイクルの記録も同じ時に消えるので、
 * 月を消す前に、その月に終えたサイクルを凍結し終えておく
 */
export async function ensureCycleArchives(
    gameId: number,
    month: string,
): Promise<"archived" | "empty" | "failed"> {
    try {
        const { from, to } = monthRange(month);
        const plays = await prisma.scoreRecord.findMany({
            where: { gameId, endedAt: { gte: from, lt: to } },
            distinct: ["playId"],
            select: { playId: true },
        });
        const cycles = await prisma.scoreCycle.findMany({
            where: { gameId, playId: { in: plays.map((play) => play.playId) } },
            select: cycleSelect,
        });
        let result: "archived" | "empty" | "failed" = "empty";
        for (const cycle of cycles) {
            const loaded = await loadCycleArchive(cycle);
            if (!loaded) {
                continue;
            }
            if (!loaded.stored) {
                return "failed";
            }
            result = "archived";
        }
        return result;
    } catch (err) {
        console.warn(
            "failed to ensure scoreboard cycle archives (gameId = %s, month = %s)",
            logSafe(gameId),
            logSafe(month),
            err,
        );
        return "failed";
    }
}

const cycleSelect = {
    playId: true,
    gameId: true,
    number: true,
    endedAt: true,
    s3Key: true,
} as const;

interface CycleLedger {
    playId: number;
    gameId: number;
    number: number;
    endedAt: Date;
    s3Key: string | null;
}

/** `stored` は、返した中身が S3 に置かれていることを表す */
async function loadCycleArchive(
    cycle: CycleLedger,
): Promise<{ archive: CycleArchive; stored: boolean } | null> {
    if (cycle.s3Key) {
        // WHY: 一時的に読めなかっただけなら作り直さず例外にする。月別と同じ
        const stored = await readArchive<CycleArchive>(cycle.s3Key);
        if (stored !== "missing") {
            return { archive: stored, stored: true };
        }
    }
    const collected = await collectArchive(cycle.gameId, {
        kind: "cycle",
        playId: cycle.playId,
        endedAt: cycle.endedAt,
    });
    if (!collected) {
        if (cycle.s3Key) {
            // WHY: S3 の実体がライフサイクルポリシーで先に消えうる
            await prisma.scoreCycle.update({
                where: { playId: cycle.playId },
                data: { s3Key: null, formatVersion: null, archivedAt: null },
            });
        }
        return null;
    }
    const archive: CycleArchive = {
        ...collected,
        playId: cycle.playId,
        number: cycle.number,
    };
    if (Date.now() - cycle.endedAt.getTime() < CYCLE_FREEZE_DELAY_MS) {
        return { archive, stored: false };
    }
    return { archive, stored: await writeCycleArchive(archive) };
}

function toCycleKey(gameId: number, playId: number): string {
    return `${PREFIX}/${gameId}/cycle/${playId}.json`;
}

async function writeCycleArchive(archive: CycleArchive): Promise<boolean> {
    const key = toCycleKey(archive.gameId, archive.playId);
    try {
        await getS3Client().send(
            new PutObjectCommand({
                Bucket: getArchiveBucket(),
                Key: `${archiveKeyPrefix}${key}`,
                Body: JSON.stringify(archive),
                ContentType: "application/json",
            }),
        );
        await prisma.scoreCycle.update({
            where: { playId: archive.playId },
            data: {
                s3Key: key,
                formatVersion: archive.formatVersion,
                archivedAt: new Date(archive.builtAt),
            },
        });
        return true;
    } catch (err) {
        // WHY: 凍結できなくても表示はできる。月別と同じく、次に開かれたときに作り直す
        console.warn(
            "failed to write scoreboard cycle archive (gameId = %s, playId = %s)",
            logSafe(archive.gameId),
            logSafe(archive.playId),
            err,
        );
        return false;
    }
}
