import { akashicServerUrl, withAkashicServerAuth } from "./akashic";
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

/**
 * akashic-server に常時起動型のプレイの操作を頼む。投稿者かどうかは呼び出し側で確かめる
 */
export async function requestPersistentPlay(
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
