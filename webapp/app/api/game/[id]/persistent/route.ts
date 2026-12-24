import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@multi-indiegame/persist-schema";
import { PersistentPlayStatusResponse } from "@/lib/types";
import { getAuth } from "@/lib/server/auth";

export async function GET(
    req: NextRequest,
    ctx: RouteContext<"/api/game/[id]/persistent">,
): Promise<NextResponse<PersistentPlayStatusResponse>> {
    const { id } = await ctx.params;
    const gameId = Number(id);
    if (!Number.isSafeInteger(gameId) || gameId <= 0) {
        return NextResponse.json({ ok: false, reason: "InvalidParams" });
    }
    const game = await prisma.game.findUnique({
        where: { id: gameId },
        select: {
            publisherId: true,
            persistent: true,
            versions: {
                select: { id: true },
                orderBy: { id: "desc" },
                take: 1,
            },
        },
    });
    if (!game || !game.persistent) {
        return NextResponse.json({ ok: false, reason: "NotFound" });
    }
    const user = await getAuth();
    if (user?.authType !== "oauth" || game.publisherId !== user.id) {
        return NextResponse.json({ ok: false, reason: "Forbidden" });
    }
    const play = await prisma.play.findFirst({
        where: {
            content: { gameId },
            status: { in: ["ACTIVE", "PAUSED"] },
        },
        select: {
            id: true,
            status: true,
            pauseReason: true,
            pausedAt: true,
            createdAt: true,
            name: true,
            requireSignIn: true,
            chatEnabled: true,
            contentId: true,
        },
    });
    if (!play || play.status === "CLOSED") {
        return NextResponse.json({ ok: true, data: {} });
    }
    return NextResponse.json({
        ok: true,
        data: {
            play: {
                id: play.id,
                status: play.status,
                pauseReason: play.pauseReason ?? undefined,
                pausedAt: play.pausedAt ?? undefined,
                createdAt: play.createdAt,
                playName: play.name,
                requireSignIn: play.requireSignIn,
                chatEnabled: play.chatEnabled,
                outdated: play.contentId !== game.versions[0]?.id,
            },
        },
    });
}
