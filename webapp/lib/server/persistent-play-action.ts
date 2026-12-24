"use server";

import { prisma } from "@multi-indiegame/persist-schema";
import { akashicServerUrl, withAkashicServerAuth } from "./akashic";
import { isWriteBlocked } from "./drain-state";
import { getAuth } from "./auth";
import { logSafe } from "./log-safe";

const errReasons = [
    "InvalidParams",
    "Drain",
    "Forbidden",
    "NotFound",
    "AlreadyExists",
    "NotActive",
    "NotPaused",
    "Busy",
    "NoSavedState",
    "InternalError",
] as const;
export type PersistentPlayActionErrorType = (typeof errReasons)[number];
export type PersistentPlayActionResponse =
    { ok: true } | { ok: false; reason: PersistentPlayActionErrorType };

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
    return await post(path, {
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
    return await post(path, { playId });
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

async function post(
    path: string,
    body: Record<string, unknown>,
): Promise<PersistentPlayActionResponse> {
    try {
        const res = await fetch(`${akashicServerUrl}${path}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...withAkashicServerAuth(),
            },
            body: JSON.stringify(body),
        });
        const json = (await res.json().catch(() => undefined)) as
            { ok: boolean; reason?: string; message?: string } | undefined;
        if (res.status === 200 && json?.ok) {
            return { ok: true };
        }
        const reason = errReasons.find((r) => r === json?.reason);
        if (!reason || reason === "InternalError") {
            console.warn(
                'failed to operate the persistent play. (path = "%s", body = %s, status = %d, message = %s)',
                path,
                logSafe(JSON.stringify(body)),
                res.status,
                logSafe(json?.message ?? ""),
            );
        }
        return { ok: false, reason: reason ?? "InternalError" };
    } catch (err) {
        console.warn(
            'failed to operate the persistent play. (path = "%s")',
            path,
            err,
        );
        return { ok: false, reason: "InternalError" };
    }
}

function isValidId(id: unknown): id is number {
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0;
}
