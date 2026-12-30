import type { Permission } from "@akashic/amflow";
import { InvalidStatusError } from "@multi-indiegame/amflow-server-event-schema";

const keys = ["amf:token", "amf:startpoint", "amf:ticks"] as const;
type KeyType = (typeof keys)[number];

const keyNames = ["Token", "StartPoint", "TickChunk"] as const;
type KeyNameType = (typeof keyNames)[number];

export const ValkeyKey = {
    Token: "amf:token",
    TickChunk: "amf:ticks",
    StartPoint: "amf:startpoint",
} as const satisfies Record<KeyNameType, KeyType>;

/**
 * 常時起動型のプレイのキー。通常のプレイの `amf:` とは接頭辞を分け、
 * 通常のプレイの消し残りを `amf:*` の SCAN でまとめて消せるようにする。
 * 1 プレイのキーはすべて同じハッシュタグ `{playId}` に置き、本体と状態を
 * アトミックなまとめ書きで更新する
 */
export const PersistentValkeyKey = {
    /** playToken をフィールド、権限の種類を値に持つハッシュ */
    Tokens: "amfp:tokens",
    TickChunk: "amfp:ticks",
    StartPoint: "amfp:startpoint",
    /** StartPoint の番号をフィールド、フレームと時刻を値に持つハッシュ */
    StartPointIndex: "amfp:spindex",
    /** 再開に要る状態を持つハッシュ */
    State: "amfp:state",
} as const;

export const PERSISTENT_KEY_PREFIX = "amfp:";
export const NORMAL_KEY_PREFIX = "amf:";

export const genKey = (type: string, ...params: (string | number)[]) =>
    `${type}:${params
        .map((v) => {
            if (typeof v === "number") {
                return v.toString();
            } else {
                return v;
            }
        })
        .join(":")}`;

const activePermission: Permission = {
    readTick: true,
    writeTick: true,
    sendEvent: true,
    subscribeEvent: true,
    subscribeTick: true,
    maxEventPriority: 2,
};

const passivePermission: Permission = {
    readTick: true,
    writeTick: false,
    sendEvent: true,
    subscribeEvent: false,
    subscribeTick: true,
    maxEventPriority: 2,
};

const permissionType = ["active", "passive"] as const;
export type PermissionType = (typeof permissionType)[number];

export const toPermission = (permissionType: PermissionType) => {
    switch (permissionType) {
        case "active":
            return activePermission;
        case "passive":
            return passivePermission;
        default:
            console.warn(
                `invalid permissionType "${permissionType}" was specified.`,
            );
            // message はクライアントに送り返すのでセキュリティリスクを考慮し、入れていない
            throw new InvalidStatusError();
    }
};
