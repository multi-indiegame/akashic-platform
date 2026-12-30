import { prisma } from "@multi-indiegame/persist-schema";
import { toSubjectKey } from "@multi-indiegame/scoreboard-schema";
import { SnapshotScoreEntry, SnapshotScoreValue } from "../types";

type RawRecord = { [key: string]: unknown };

export interface SnapshotScorePlayerRow {
    subjectKey: string;
    name: string;
    userId?: string;
    iconURL?: string;
    values: SnapshotScoreEntry[];
}

export interface SnapshotScoreRows {
    playId: number;
    status: "ACTIVE" | "PAUSED";
    updatedAt: Date;
    play: SnapshotScoreEntry[];
    players: SnapshotScorePlayerRow[];
}

/**
 * 常時起動型ゲームが申告した最新の成績を、掲載してよい人の分だけ返す。
 * ゲームが常時起動型でないか、動いている部屋がなければ null。
 */
export async function fetchSnapshotScore(
    gameId: number,
): Promise<SnapshotScoreRows | null> {
    const play = await prisma.play.findFirst({
        where: {
            content: { gameId, game: { persistent: true } },
            status: { in: ["ACTIVE", "PAUSED"] },
        },
        select: {
            id: true,
            status: true,
            snapshotScore: { select: { records: true, updatedAt: true } },
        },
    });
    if (!play || play.status === "CLOSED" || !play.snapshotScore) {
        return null;
    }
    const records = (play.snapshotScore.records ?? {}) as {
        play?: RawRecord;
        players?: { [playerId: string]: RawRecord };
    };
    const playerRecords = records.players ?? {};
    // 掲載に同意した人だけを載せる。統計への掲載をやめた利用者は、同意していても載せない
    const participants = await prisma.playParticipant.findMany({
        where: {
            playId: play.id,
            playerId: { in: Object.keys(playerRecords) },
            nameConsent: true,
            OR: [{ userId: null }, { user: { scoreboardOptOut: false } }],
        },
        select: {
            playerId: true,
            userId: true,
            guestName: true,
            user: { select: { name: true, image: true } },
        },
    });
    const players = participants
        .map((participant) => ({
            subjectKey: toSubjectKey(participant),
            name: participant.user?.name ?? participant.guestName ?? "",
            userId: participant.userId ?? undefined,
            iconURL: participant.user?.image ?? undefined,
            values: toEntries(playerRecords[participant.playerId]),
        }))
        .filter((player) => player.name && player.values.length > 0);
    return {
        playId: play.id,
        status: play.status,
        updatedAt: play.snapshotScore.updatedAt,
        play: toEntries(records.play),
        players,
    };
}

/**
 * いまの記録に載っている主体と、そこでの表示名。
 *
 * WHY: いまの記録だけに載る人は ScoreSubject を持たず、統計の掲載判定では
 * ミュート・通報の対象にならない。トークンはゲームに結び付いていないので、
 * 渡されたゲームの記録に今も載っているかで確かめる。
 */
export async function snapshotSubjectNames(
    gameId: number,
    subjectKeys: string[],
): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    if (subjectKeys.length === 0) {
        return names;
    }
    const score = await fetchSnapshotScore(gameId);
    const wanted = new Set(subjectKeys);
    for (const player of score?.players ?? []) {
        if (wanted.has(player.subjectKey)) {
            names.set(player.subjectKey, player.name);
        }
    }
    return names;
}

function toEntries(record: RawRecord | undefined): SnapshotScoreEntry[] {
    if (!record) {
        return [];
    }
    return Object.entries(record)
        .filter((entry): entry is [string, SnapshotScoreValue] =>
            ["number", "string", "boolean"].includes(typeof entry[1]),
        )
        .map(([key, value]) => ({ key, value }))
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
