import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { Prisma, prisma } from "@multi-indiegame/persist-schema";
import { User } from "../types";
import { getS3Client } from "./content-utils";
import { gamePlayerId } from "./game-player-id";
import { authorizePlayViewer, PlayViewerDenial } from "./play-viewer";

const SHORT_WINDOW_SECONDS = parseInt(
    process.env.PLAY_CHAT_RATE_SHORT_WINDOW_SECONDS ?? "10",
);
const SHORT_MAX = parseInt(process.env.PLAY_CHAT_RATE_SHORT_MAX ?? "5");
const MEDIUM_WINDOW_SECONDS = parseInt(
    process.env.PLAY_CHAT_RATE_MEDIUM_WINDOW_SECONDS ?? "60",
);
const MEDIUM_MAX = parseInt(process.env.PLAY_CHAT_RATE_MEDIUM_MAX ?? "20");
const ROOM_PER_MINUTE = parseInt(
    process.env.PLAY_CHAT_RATE_ROOM_PER_MINUTE ?? "120",
);

export const PLAY_CHAT_FETCH_LIMIT = parseInt(
    process.env.PLAY_CHAT_FETCH_LIMIT ?? "200",
);

export type PlayChatDenial = PlayViewerDenial | "Disabled";

/** 部屋チャットの閲覧・投稿可否を判定する */
export async function authorizePlayChat(
    playId: number,
): Promise<
    | Extract<Awaited<ReturnType<typeof authorizePlayViewer>>, { ok: true }>
    | { ok: false; reason: PlayChatDenial }
> {
    const auth = await authorizePlayViewer(playId);
    if (auth.ok && !auth.chatEnabled) {
        return { ok: false, reason: "Disabled" };
    }
    return auth;
}

/**
 * 視聴者に見せてよい発言の条件。部屋チャットの発言を視聴者の操作で読み出す
 * ときは、必ずこの条件を付ける。
 *
 * WHY: チーム宛ての発言は、投稿時のメンバーにだけ見せる。閲覧時の所属で決めると、
 * 後から参加した人が、参加する前のやり取りを読めてしまう。
 */
export function visibleChatWhere(viewer: Pick<User, "authType" | "id">) {
    return {
        OR: [
            { teamId: null },
            { recipientPlayerIds: { has: gamePlayerId(viewer) } },
        ],
    } satisfies Prisma.PlayChatMessageWhereInput;
}

/** 入室中の部屋の発言で、自分に見せてよいものか */
export async function canViewChatMessage(message: {
    id: number;
    playId: number;
}) {
    const auth = await authorizePlayChat(message.playId);
    return (
        auth.ok &&
        (await prisma.playChatMessage.count({
            where: { id: message.id, ...visibleChatWhere(auth.user) },
        })) > 0
    );
}

type PlayChatWhere = {
    authorId?: string;
    guestId?: string;
};

async function checkWindow(
    playId: number,
    where: PlayChatWhere | undefined,
    windowSeconds: number,
    max: number,
) {
    const now = Date.now();
    const recent = await prisma.playChatMessage.findMany({
        where: {
            playId,
            ...where,
            createdAt: { gte: new Date(now - windowSeconds * 1000) },
        },
        orderBy: { createdAt: "desc" },
        take: max,
        select: { createdAt: true },
    });
    if (recent.length < max) {
        return undefined;
    }
    const oldest = recent[recent.length - 1];
    return Math.max(
        1,
        Math.ceil(
            (oldest.createdAt.getTime() + windowSeconds * 1000 - now) / 1000,
        ),
    );
}

export type RateLimitResult =
    { ok: true } | { ok: false; retryAfterSeconds: number };

export async function checkPlayChatRateLimit(
    playId: number,
    keys: { userId?: string; guestId?: string },
): Promise<RateLimitResult> {
    const poster = keys.userId
        ? { authorId: keys.userId }
        : keys.guestId
          ? { guestId: keys.guestId }
          : undefined;
    const checks: Promise<number | undefined>[] = [
        checkWindow(playId, undefined, 60, ROOM_PER_MINUTE),
    ];
    if (poster) {
        checks.push(
            checkWindow(playId, poster, SHORT_WINDOW_SECONDS, SHORT_MAX),
            checkWindow(playId, poster, MEDIUM_WINDOW_SECONDS, MEDIUM_MAX),
        );
    }
    const results = await Promise.all(checks);
    const retryAfterSeconds = results.reduce<number | undefined>(
        (acc, cur) =>
            cur == null ? acc : acc == null ? cur : Math.max(acc, cur),
        undefined,
    );
    if (retryAfterSeconds != null) {
        return { ok: false, retryAfterSeconds };
    }
    return { ok: true };
}

export interface PlayChatArchiveRecord {
    playId: number;
    authorName: string;
    userId?: string;
    guestId?: string;
    ip?: string;
    userAgent?: string;
    body: string;
    /** チーム宛ての場合のみ設定される */
    team?: { teamId: string; name: string; recipientPlayerIds: string[] };
    postedAt: Date;
}

function getAuditBucket() {
    if (!process.env.S3_AUDIT_BUCKET) {
        throw new Error("S3_AUDIT_BUCKET is required.");
    }
    return process.env.S3_AUDIT_BUCKET;
}

const auditKeyPrefix = process.env.S3_AUDIT_KEY_PREFIX ?? "";

export async function archivePlayChatMessage(record: PlayChatArchiveRecord) {
    const iso = record.postedAt.toISOString();
    const [datePart] = iso.split("T");
    const [yyyy, mm, dd] = datePart.split("-");
    const key = `${auditKeyPrefix}play-chat-messages/${yyyy}/${mm}/${dd}/${record.playId}/${iso.replace(/[:.]/g, "-")}-${randomUUID()}.json`;
    await getS3Client().send(
        new PutObjectCommand({
            Bucket: getAuditBucket(),
            Key: key,
            Body: JSON.stringify(record),
            ContentType: "application/json",
        }),
    );
}
