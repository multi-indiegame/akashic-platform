"use server";

import { prisma } from "@multi-indiegame/persist-schema";
import { DeleteGameResponse } from "../types";
import { deleteContentDir } from "./content-utils";
import { deleteGameInstanceStorage } from "./instance-storage";
import { deleteGameTitleImages } from "./title-image";
import { endPlay } from "./play-end";
import { isWriteBlocked } from "./drain-state";
import { getSignedInUser } from "./auth";
import { logSafe } from "./log-safe";

interface DeleteGameRequest {
    gameId: number;
}

interface DeleteGameForm extends DeleteGameRequest {
    publisherId: string;
}

async function validateParam(
    param: DeleteGameForm,
): Promise<{ contentIds: number[] } | DeleteGameResponse> {
    if (!param.gameId || !param.publisherId) {
        return {
            ok: false,
            reason: "InvalidParams",
        };
    }
    try {
        const game = await prisma.game.findUnique({
            where: {
                id: param.gameId,
            },
            select: {
                publisherId: true,
                versions: {
                    select: {
                        id: true,
                    },
                },
            },
        });
        if (!game) {
            return {
                ok: false,
                reason: "NotFound",
            };
        }
        if (game.publisherId !== param.publisherId) {
            return {
                ok: false,
                reason: "InvalidParams",
            };
        }
        return {
            contentIds: game.versions.map(({ id }) => id),
        };
    } catch (err) {
        console.warn(
            'failed to delete game (publisherId = "%s", gameId = "%s")',
            logSafe(param.publisherId),
            logSafe(param.gameId),
            err,
        );
        return {
            ok: false,
            reason: "InternalError",
        };
    }
}

async function endCurrentPlays(contentIds: number[]) {
    if (contentIds.length === 0) {
        return;
    }
    const playIds = await prisma.play.findMany({
        where: {
            contentId: {
                in: contentIds,
            },
        },
        select: {
            id: true,
        },
    });
    await Promise.all(
        playIds.map(async ({ id }) => {
            await endPlay({ playId: id.toString(), reason: "DEL_CONTENT" });
        }),
    );
}

export async function deleteGame(
    request: DeleteGameRequest,
): Promise<DeleteGameResponse> {
    if (isWriteBlocked()) {
        return {
            ok: false,
            reason: "Drain",
        };
    }
    // 所有者判定に使う id はクライアントから受け取らずセッションから決める
    // (理由は registerContent と同じ)
    const auth = await getSignedInUser();
    if (!auth.ok) {
        return {
            ok: false,
            reason: auth.reason,
        };
    }
    const param: DeleteGameForm = { ...request, publisherId: auth.user.id };
    const validation = await validateParam(param);
    if ("ok" in validation) {
        return validation;
    }
    try {
        const { contentIds } = validation;
        await endCurrentPlays(contentIds);
        await prisma.game.delete({
            where: {
                id: param.gameId,
            },
        });
        // WHY: 行を消した後に S3 を消し損ねても拾い直さない。残るのは公開済みの
        // コンテンツと画像、非公開のインスタンスストレージで、新たに情報が出るわけではない
        await Promise.all([
            ...contentIds.map(async (contentId) => {
                await deleteContentDir(contentId);
            }),
            deleteGameTitleImages(param.gameId),
            deleteGameInstanceStorage(param.gameId),
        ]);
        return {
            ok: true,
        };
    } catch (err) {
        console.warn(
            'failed to delete game (gameId = "%s")',
            logSafe(param.gameId),
            err,
        );
        return {
            ok: false,
            reason: "InternalError",
        };
    }
}
