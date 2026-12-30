import { prisma } from "@multi-indiegame/persist-schema";
import { getAuth } from "./auth";
import { checkPlayAccess } from "./play-access-token";
import { isBannedFromPlay } from "./ban";
import { sessionViewerId } from "./viewer-identity";

export type PlayViewerDenial = "NotFound" | "Forbidden";

/**
 * 進行中の部屋に入室済みの視聴者かを判定する。入室審査を通ったことの証明は
 * 入室時に発行したアクセス Cookie で確認し、合言葉自体は受け取らない。
 */
export async function authorizePlayViewer(playId: number): Promise<
    | {
          ok: true;
          user: NonNullable<Awaited<ReturnType<typeof getAuth>>>;
          needsRenew: boolean;
          chatEnabled: boolean;
          gameMasterId: string;
          gmUserId: string | null;
          gameId: number;
      }
    | { ok: false; reason: PlayViewerDenial }
> {
    const play = await prisma.play.findUnique({
        where: { id: playId },
        select: {
            id: true,
            status: true,
            chatEnabled: true,
            gameMasterId: true,
            gmUserId: true,
            content: { select: { gameId: true } },
        },
    });
    if (play?.status !== "ACTIVE") {
        return { ok: false, reason: "NotFound" };
    }
    const user = await getAuth();
    if (!user) {
        return { ok: false, reason: "Forbidden" };
    }
    const access = await checkPlayAccess(playId, sessionViewerId(user));
    if (!access.ok) {
        return { ok: false, reason: "Forbidden" };
    }
    // 入室ガードをすり抜けた古い Cookie を受け付けない
    if (
        await isBannedFromPlay(user, { id: play.id, gmUserId: play.gmUserId })
    ) {
        return { ok: false, reason: "Forbidden" };
    }
    return {
        ok: true,
        user,
        needsRenew: access.needsRenew,
        chatEnabled: play.chatEnabled,
        gameMasterId: play.gameMasterId,
        gmUserId: play.gmUserId,
        gameId: play.content.gameId,
    };
}
