import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@multi-indiegame/persist-schema";
import { SnapshotScoreResponse } from "@/lib/types";
import { encodeSubjectToken } from "@/lib/server/score-subject";
import { fetchSnapshotScore } from "@/lib/server/snapshot-score";

export async function GET(
    _req: NextRequest,
    ctx: RouteContext<"/api/game/[id]/snapshot-score">,
): Promise<NextResponse<SnapshotScoreResponse>> {
    const { id } = await ctx.params;
    const gameId = Number(id);
    if (!Number.isSafeInteger(gameId) || gameId <= 0) {
        return NextResponse.json({ ok: false, reason: "InvalidParams" });
    }
    const game = await prisma.game.findUnique({
        where: { id: gameId },
        select: { persistent: true },
    });
    if (!game || !game.persistent) {
        return NextResponse.json({ ok: false, reason: "NotFound" });
    }
    const score = await fetchSnapshotScore(gameId);
    if (!score) {
        return NextResponse.json({ ok: true, data: {} });
    }
    return NextResponse.json({
        ok: true,
        data: {
            score: {
                ...score,
                players: score.players.map(({ subjectKey, ...player }) => ({
                    ...player,
                    subject: encodeSubjectToken(subjectKey),
                })),
            },
        },
    });
}
