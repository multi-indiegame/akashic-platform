import { NextRequest, NextResponse } from "next/server";
import { PlayTeamsResponse } from "@/lib/types";
import { logSafe } from "@/lib/server/log-safe";
import { setPlayAccessCookie } from "@/lib/server/play-access-token";
import { fetchMyTeams } from "@/lib/server/play-team";
import { authorizePlayViewer } from "@/lib/server/play-viewer";
import { sessionViewerId } from "@/lib/server/viewer-identity";

export async function GET(
    req: NextRequest,
    ctx: RouteContext<"/api/play/[id]/teams">,
): Promise<NextResponse<PlayTeamsResponse>> {
    const { id } = await ctx.params;
    const playId = parseInt(id);
    if (!Number.isSafeInteger(playId)) {
        return NextResponse.json({ ok: false, reason: "InvalidParams" });
    }
    try {
        const auth = await authorizePlayViewer(playId);
        if (!auth.ok) {
            return NextResponse.json({ ok: false, reason: auth.reason });
        }
        const res = NextResponse.json<PlayTeamsResponse>({
            ok: true,
            data: await fetchMyTeams(playId, auth.user),
        });
        // チャットが無効な部屋では、ここでしか期限を延長できない
        if (auth.needsRenew) {
            setPlayAccessCookie(
                res,
                playId,
                sessionViewerId(auth.user),
                req.cookies.getAll(),
            );
        }
        return res;
    } catch (err) {
        console.warn(
            "failed to fetch play teams (playId = %s)",
            logSafe(playId),
            err,
        );
        return NextResponse.json({ ok: false, reason: "InternalError" });
    }
}
