import { prisma, type PlayPauseReason } from "@multi-indiegame/persist-schema";
import { logSafe } from "./logSafe";

async function runCleanup(
    task: () => Promise<unknown>,
    failureMessage: string,
) {
    try {
        await task();
    } catch (err) {
        console.warn("%s", logSafe(failureMessage), err);
    }
}

/**
 * プレイを終了済みにし、部屋に閉じた記録を消す
 */
export async function closePlayRecord(playId: number) {
    await runCleanup(
        () =>
            prisma.play.update({
                where: { id: playId },
                data: {
                    status: "CLOSED",
                    endedAt: new Date(),
                    pauseReason: null,
                },
            }),
        `failed to end play record (playId = "${playId}")`,
    );
    await runCleanup(
        () => prisma.playChatMessage.deleteMany({ where: { playId } }),
        `failed to delete play chat messages (playId = "${playId}")`,
    );
    await runCleanup(
        () => prisma.playTeamState.deleteMany({ where: { playId } }),
        `failed to delete play team state (playId = "${playId}")`,
    );
    // WHY: 進行中の記録の控えを確定に使うなら、呼び出し側が先に済ませておく
    await runCleanup(
        () => prisma.playScoreState.deleteMany({ where: { playId } }),
        `failed to delete play score state (playId = "${playId}")`,
    );
    await runCleanup(
        () => prisma.playSnapshotScore.deleteMany({ where: { playId } }),
        `failed to delete play snapshot score (playId = "${playId}")`,
    );
    // 発行済み playToken の記録は部屋終了で不要になる
    await runCleanup(
        () => prisma.playSession.deleteMany({ where: { playId } }),
        `failed to delete play sessions (playId = "${playId}")`,
    );
    // ゲスト部屋主の部屋単位 BAN は部屋終了で意味を失う
    await runCleanup(
        () => prisma.ban.deleteMany({ where: { playId } }),
        `failed to delete room-scoped bans (playId = "${playId}")`,
    );
}

/**
 * 常時起動型のプレイを停止中にする。チャット・チーム構成・BAN は再開後も使うので残す
 */
export async function pausePlayRecord(playId: number, reason: PlayPauseReason) {
    await runCleanup(
        () =>
            prisma.play.update({
                where: { id: playId },
                data: {
                    status: "PAUSED",
                    pauseReason: reason,
                    pausedAt: new Date(),
                },
            }),
        `failed to pause play record (playId = "${playId}")`,
    );
    // WHY: storage は読み直すときに playToken を作り直す。残すと webapp が
    // 使えなくなった playToken を視聴者へ渡し続ける
    await runCleanup(
        () => prisma.playSession.deleteMany({ where: { playId } }),
        `failed to delete play sessions (playId = "${playId}")`,
    );
}

export async function activatePlayRecord(playId: number) {
    await prisma.play.update({
        where: { id: playId },
        data: { status: "ACTIVE", pauseReason: null, pausedAt: null },
    });
}
