"use server";

import { prisma } from "@multi-indiegame/persist-schema";
import { isWriteBlocked } from "./drain-state";
import { getAuth } from "./auth";
import {
    PersistentPlayActionResponse,
    requestPersistentPlay,
} from "./persistent-play-request";

export type {
    PersistentPlayActionErrorType,
    PersistentPlayActionResponse,
} from "./persistent-play-request";

interface PersistentStartForm {
    gameId: number;
    playName?: string;
    requireSignIn: boolean;
    chatEnabled: boolean;
}

/**
 * 常時起動型のゲームを、最新のバージョンで最初から動かす
 */
export async function startPersistentPlay(
    form: PersistentStartForm,
): Promise<PersistentPlayActionResponse> {
    return await requestStart("/persistent/start", form);
}

/**
 * 常時起動型のゲームの今の部屋を閉じ、最新のバージョンで最初から動かし直す
 */
export async function restartPersistentPlay(
    form: PersistentStartForm,
): Promise<PersistentPlayActionResponse> {
    return await requestStart("/persistent/restart", form);
}

/**
 * 動いている部屋を、止めたところから再開できるように止める
 */
export async function stopPersistentPlay({
    playId,
}: {
    playId: number;
}): Promise<PersistentPlayActionResponse> {
    return await requestPlayOperation("/persistent/stop", playId);
}

/**
 * 止めてある部屋を、止めたところから動かす
 */
export async function resumePersistentPlay({
    playId,
}: {
    playId: number;
}): Promise<PersistentPlayActionResponse> {
    return await requestPlayOperation("/persistent/resume", playId);
}

/**
 * 止めてある部屋の playlog を消し、終了済みにする
 */
export async function deletePersistentPlay({
    playId,
}: {
    playId: number;
}): Promise<PersistentPlayActionResponse> {
    return await requestPlayOperation("/persistent/delete", playId);
}

async function requestStart(
    path: string,
    { gameId, playName, requireSignIn, chatEnabled }: PersistentStartForm,
): Promise<PersistentPlayActionResponse> {
    if (!isValidId(gameId)) {
        return { ok: false, reason: "InvalidParams" };
    }
    const denied = await checkPublisher(gameId);
    if (denied) {
        return denied;
    }
    return await requestPersistentPlay(path, {
        gameId,
        playName: playName?.trim() || undefined,
        requireSignIn: !!requireSignIn,
        chatEnabled: !!chatEnabled,
    });
}

async function requestPlayOperation(
    path: string,
    playId: number,
): Promise<PersistentPlayActionResponse> {
    if (!isValidId(playId)) {
        return { ok: false, reason: "InvalidParams" };
    }
    const play = await prisma.play.findUnique({
        where: { id: playId },
        select: { content: { select: { gameId: true } } },
    });
    if (!play) {
        return { ok: false, reason: "NotFound" };
    }
    const denied = await checkPublisher(play.content.gameId);
    if (denied) {
        return denied;
    }
    return await requestPersistentPlay(path, { playId });
}

async function checkPublisher(
    gameId: number,
): Promise<PersistentPlayActionResponse | undefined> {
    if (isWriteBlocked()) {
        return { ok: false, reason: "Drain" };
    }
    const auth = await getAuth();
    if (auth?.authType !== "oauth") {
        return { ok: false, reason: "Forbidden" };
    }
    const game = await prisma.game.findUnique({
        where: { id: gameId },
        select: { publisherId: true, persistent: true },
    });
    if (!game || !game.persistent) {
        return { ok: false, reason: "NotFound" };
    }
    if (game.publisherId !== auth.id) {
        return { ok: false, reason: "Forbidden" };
    }
    return undefined;
}

function isValidId(id: unknown): id is number {
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0;
}
