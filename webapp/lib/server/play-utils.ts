"use server";

import type { GameConfiguration } from "@akashic/game-configuration";
import { User } from "../types";
import {
    akashicServerUrl,
    internalContentBaseUrl,
    withAkashicServerAuth,
} from "./akashic";

export async function fetchPlayToken(playId: number, contentId: number) {
    const res = await fetch(`${akashicServerUrl}/join?playId=${playId}`, {
        headers: withAkashicServerAuth(),
    });
    if (res.status !== 200) {
        throw new Error(
            `playlog server responded error message. (contentId = "${contentId}", detail = "${await res.text()}")`,
        );
    }
    const json = (await res.json()) as { playToken: string };
    if (!json.playToken) {
        throw new Error(
            `playlog server responded invalid message. (contentId = "${contentId}", detail = "${json}")`,
        );
    }
    return json.playToken;
}

export async function checkLimitedPlayAccess(
    play: {
        isLimited: boolean;
        requireSignIn: boolean;
        joinWord?: string | null;
        inviteHash?: string | null;
    },
    user: User | null,
    input: {
        joinWord?: string;
        inviteHash?: string;
    },
    isOwner: boolean,
): Promise<{
    ok: false;
    reason: "JoinWordRequired" | "InvalidJoinWord" | "SignInRequired";
} | null> {
    // 部屋主は限定入室チェックを素通りする。部屋主判定は呼び出し側で
    // verifyRoomOwner（ゲストは署名 Cookie 検証）済みの結果を受け取る
    if (isOwner) {
        return null;
    }
    if (play.requireSignIn && (!user || user.authType === "guest")) {
        return {
            ok: false,
            reason: "SignInRequired",
        };
    }
    if (!play.isLimited) {
        return null;
    }
    if (
        input.inviteHash !== undefined &&
        input.inviteHash === play.inviteHash
    ) {
        return null;
    }
    if (!input.joinWord) {
        return {
            ok: false,
            reason: "JoinWordRequired",
        };
    }
    if (input.joinWord !== play.joinWord) {
        return {
            ok: false,
            reason: "InvalidJoinWord",
        };
    }
    return null;
}

export async function fetchPlayRemaining(playId: number) {
    const res = await fetch(`${akashicServerUrl}/remaining?playId=${playId}`, {
        headers: withAkashicServerAuth(),
    });
    // 終了済みの場合と他のエラーを区別。
    // 終了直後は DB の status が ACTIVE のままで、終了した部屋に関する問い合わせがくるため
    if (res.status === 404) {
        return null;
    }
    if (res.status !== 200) {
        throw new Error(
            `akashic server /remaining responded error. (playId = "${playId}", detail = "${await res.text()}")`,
        );
    }
    // 常時起動型の部屋には時間の制限がないので、どちらも返らない
    return (await res.json()) as {
        remainingMs?: number;
        expiresAt?: number;
    };
}

export async function fetchGameJson(contentId: number) {
    const id = Number(contentId);
    if (!Number.isInteger(id) || id < 0) {
        throw new Error("invalid contentId");
    }
    return (await (
        await fetch(`${internalContentBaseUrl}/${id}/game.json`)
    ).json()) as GameConfiguration;
}

export async function getContentViewSize(gameJson: GameConfiguration) {
    return {
        width: gameJson.width ?? 1280,
        height: gameJson.height ?? 720,
    };
}
