"use server";

import { prisma } from "@multi-indiegame/persist-schema";
import { isValidInstanceStorageDocument } from "@multi-indiegame/akashic-instance-storage-plugin";
import {
    INSTANCE_STORAGE_SAVE_RATE_MAX_DEFAULT,
    INSTANCE_STORAGE_SAVE_RATE_WINDOW_SECONDS_DEFAULT,
} from "../types";
import { getAuth } from "./auth";
import { readInstanceStorage, writeInstanceStorage } from "./instance-storage";
import { logSafe } from "./log-safe";
import { sessionViewerId } from "./viewer-identity";

const RATE_WINDOW_SECONDS = parseInt(
    process.env.INSTANCE_STORAGE_SAVE_RATE_WINDOW_SECONDS ??
        `${INSTANCE_STORAGE_SAVE_RATE_WINDOW_SECONDS_DEFAULT}`,
);
const RATE_MAX = parseInt(
    process.env.INSTANCE_STORAGE_SAVE_RATE_MAX ??
        `${INSTANCE_STORAGE_SAVE_RATE_MAX_DEFAULT}`,
);

/** 窓の掃除を始める件数 */
const RATE_SWEEP_THRESHOLD = 10000;

type FailureReason =
    "Unauthorized" | "InvalidParams" | "LimitExceeded" | "InternalError";

export type LoadInstanceStorageResponse =
    | { ok: true; document: string | null }
    | { ok: false; reason: FailureReason };

export type SaveInstanceStorageResponse =
    { ok: true } | { ok: false; reason: FailureReason };

/**
 * 視聴者単位の保存の連打窓。
 *
 * WHY: 厳密な分散制御ではなく事故防止の目安なので、プロセス内で数える。
 * 視聴者が増えるだけ窓も増えるので、一定数を超えたら期限切れの窓を掃除する。
 */
const rateWindows = new Map<string, number[]>();

function consumeRateLimit(viewerId: string): boolean {
    const now = Date.now();
    const since = now - RATE_WINDOW_SECONDS * 1000;
    if (rateWindows.size > RATE_SWEEP_THRESHOLD) {
        for (const [key, times] of rateWindows) {
            if (times.every((at) => at <= since)) {
                rateWindows.delete(key);
            }
        }
    }
    const recent = (rateWindows.get(viewerId) ?? []).filter((at) => at > since);
    if (recent.length >= RATE_MAX) {
        rateWindows.set(viewerId, recent);
        return false;
    }
    recent.push(now);
    rateWindows.set(viewerId, recent);
    return true;
}

/**
 * コンテンツはこの Server Action をプラグインを経由せずに呼べる。誰の文書かは
 * クライアントから受け取らず、必ずセッションから決める。
 *
 * WHY: 置き場はコンテンツ (バージョン) ではなくゲームごとに分け、ゲームを
 * 更新しても値を引き継ぐ。
 */
async function resolve(contentId: number) {
    if (!Number.isSafeInteger(contentId) || contentId < 0) {
        return { ok: false, reason: "InvalidParams" } as const;
    }
    const user = await getAuth();
    if (!user) {
        return { ok: false, reason: "Unauthorized" } as const;
    }
    const content = await prisma.content.findUnique({
        where: { id: contentId },
        select: { gameId: true },
    });
    if (!content) {
        return { ok: false, reason: "InvalidParams" } as const;
    }
    return { ok: true, user, gameId: content.gameId } as const;
}

export async function loadInstanceStorageAction(
    contentId: number,
): Promise<LoadInstanceStorageResponse> {
    try {
        const target = await resolve(contentId);
        if (!target.ok) {
            return target;
        }
        return {
            ok: true,
            document: await readInstanceStorage(target.gameId, target.user),
        };
    } catch (err) {
        console.warn(
            "failed to load instance storage (contentId = %s)",
            logSafe(contentId),
            err,
        );
        return { ok: false, reason: "InternalError" };
    }
}

export async function saveInstanceStorageAction(
    contentId: number,
    document: string,
): Promise<SaveInstanceStorageResponse> {
    // WHY: プラグインが送る前に上限を確かめていても、ここで確かめ直す
    if (!isValidInstanceStorageDocument(document)) {
        return { ok: false, reason: "InvalidParams" };
    }
    try {
        const target = await resolve(contentId);
        if (!target.ok) {
            return target;
        }
        if (!consumeRateLimit(sessionViewerId(target.user))) {
            return { ok: false, reason: "LimitExceeded" };
        }
        await writeInstanceStorage(target.gameId, target.user, document);
        return { ok: true };
    } catch (err) {
        console.warn(
            "failed to save instance storage (contentId = %s)",
            logSafe(contentId),
            err,
        );
        return { ok: false, reason: "InternalError" };
    }
}
