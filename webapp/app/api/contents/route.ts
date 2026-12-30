import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@multi-indiegame/persist-schema";
import { GameInfo, GAMELIST_LIMITS, PersistentPlayInfo } from "@/lib/types";
import { publicContentBaseUrl } from "@/lib/server/akashic";
import { fetchLicense } from "@/lib/server/game-info";
import { getFavoriteList } from "@/lib/server/favorite";
import { getAuth } from "@/lib/server/auth";
import {
    hasScoreboard,
    scoreboardCountSelect,
} from "@/lib/server/content-scoreboard";

export async function GET(req: NextRequest) {
    const keyword = req.nextUrl.searchParams.get("keyword") ?? undefined;
    const userId = req.nextUrl.searchParams.get("userId") ?? undefined;
    const limits = parseInt(
        req.nextUrl.searchParams.get("limits") ?? GAMELIST_LIMITS.toString(),
    );
    const page = parseInt(req.nextUrl.searchParams.get("page") ?? "0");

    const containsKeyword: Awaited<
        NonNullable<Parameters<typeof prisma.game.findMany>[0]>["where"]
    > = keyword
        ? {
              OR: [
                  {
                      title: {
                          contains: keyword,
                      },
                  },
                  {
                      description: {
                          contains: keyword,
                      },
                  },
              ],
          }
        : undefined;

    // 常時起動型のゲームは部屋を作らずに遊ぶため、部屋を作る画面の一覧からは外す
    const roomOnly = req.nextUrl.searchParams.get("roomOnly") === "1";

    const conditions = [
        containsKeyword,
        userId ? { publisherId: userId } : undefined,
        roomOnly ? { persistent: false } : undefined,
    ].filter((c) => c != null);

    const where: Awaited<
        NonNullable<Parameters<typeof prisma.game.findMany>[0]>["where"]
    > = conditions.length > 0 ? { AND: conditions } : undefined;

    const result = await prisma.game.findMany({
        take: limits,
        skip: page * limits,
        where,
        orderBy: {
            id: "desc",
        },
        select: {
            id: true,
            title: true,
            description: true,
            credit: true,
            streaming: true,
            persistent: true,
            playCount: true,
            publisher: {
                select: {
                    id: true,
                    name: true,
                    image: true,
                },
            },
            versions: {
                take: 1,
                select: {
                    id: true,
                    icon: true,
                    ...scoreboardCountSelect,
                    updatedAt: true,
                },
                orderBy: {
                    id: "desc",
                },
            },
            createdAt: true,
        },
    });
    const persistentGameIds = result
        .filter((game) => game.persistent)
        .map((game) => game.id);
    const persistentPlays =
        persistentGameIds.length > 0
            ? await prisma.play.findMany({
                  where: {
                      content: { gameId: { in: persistentGameIds } },
                      status: { in: ["ACTIVE", "PAUSED"] },
                  },
                  select: {
                      id: true,
                      status: true,
                      content: { select: { gameId: true } },
                  },
              })
            : [];
    const persistentPlayOf = (
        gameId: number,
    ): PersistentPlayInfo | undefined => {
        const play = persistentPlays.find((p) => p.content.gameId === gameId);
        return play && play.status !== "CLOSED"
            ? { id: play.id, status: play.status }
            : undefined;
    };
    const auth = await getAuth();
    const favoritedGameIds = new Set(
        await getFavoriteList(
            auth,
            result.map((game) => game.id),
        ),
    );
    return NextResponse.json({
        ok: true,
        data: await Promise.all(
            result.map(
                async ({
                    id,
                    title,
                    description,
                    credit,
                    streaming,
                    persistent,
                    playCount,
                    publisher,
                    versions,
                    createdAt,
                }) =>
                    ({
                        id,
                        title,
                        iconURL: `${publicContentBaseUrl}/${versions[0].id}/${versions[0].icon}`,
                        publisher: {
                            id: publisher.id,
                            name: publisher.name!,
                            image: publisher.image ?? undefined,
                        },
                        description,
                        credit,
                        streaming,
                        playCount,
                        license: await fetchLicense(versions[0].id),
                        contentId: versions[0].id,
                        isFavorited: favoritedGameIds.has(id),
                        hasScoreboard: hasScoreboard(versions[0]),
                        persistent,
                        persistentPlay: persistent
                            ? persistentPlayOf(id)
                            : undefined,
                        createdAt,
                        updatedAt: versions[0].updatedAt,
                    }) satisfies GameInfo,
            ),
        ),
    });
}
