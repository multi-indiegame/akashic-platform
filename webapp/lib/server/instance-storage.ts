import { createHash } from "node:crypto";
import {
    DeleteObjectCommand,
    GetObjectCommand,
    NoSuchKey,
    PutObjectCommand,
} from "@aws-sdk/client-s3";
import { parseInstanceStorageDocument } from "@multi-indiegame/akashic-instance-storage-plugin";
import { User } from "../types";
import { deleteS3PrefixIn, getS3Client } from "./content-utils";
import { sessionViewerId } from "./viewer-identity";

/**
 * インスタンスストレージ（@akashic-extension/instance-storage）の文書の置き場。
 * ゲームと視聴者の組ごとに、値をまとめた JSON を 1 つ置く。
 *
 * WHY: 公開しているコンテンツ配信用のバケットには置かない。視聴者ごとの値で、
 * 本人以外に見せるものではない。
 */
function getInstanceStorageBucket() {
    if (!process.env.S3_INSTANCE_STORAGE_BUCKET) {
        throw new Error("S3_INSTANCE_STORAGE_BUCKET is required.");
    }
    return process.env.S3_INSTANCE_STORAGE_BUCKET;
}

const keyPrefix = process.env.S3_INSTANCE_STORAGE_KEY_PREFIX ?? "";

/**
 * WHY: ゲストの guest_id は認証 Cookie の秘密なので、そのままキーに出さず
 * ハッシュにする。認証種別を混ぜるのは、ゲストが他人の OAuth id を guest_id に
 * 騙っても、その人の文書に届かないようにするため。
 */
function objectKey(gameId: number, viewer: Pick<User, "authType" | "id">) {
    const viewerKey = createHash("sha256")
        .update(sessionViewerId(viewer))
        .digest("base64url");
    return `${keyPrefix}${gameId}/${viewerKey}.json`;
}

export async function readInstanceStorage(
    gameId: number,
    viewer: Pick<User, "authType" | "id">,
): Promise<string | null> {
    try {
        const res = await getS3Client().send(
            new GetObjectCommand({
                Bucket: getInstanceStorageBucket(),
                Key: objectKey(gameId, viewer),
            }),
        );
        return (await res.Body?.transformToString()) ?? null;
    } catch (err) {
        if (err instanceof NoSuchKey) {
            return null;
        }
        throw err;
    }
}

/** `document` は検証済みのもの。キーが 1 つも無ければオブジェクトごと消す */
export async function writeInstanceStorage(
    gameId: number,
    viewer: Pick<User, "authType" | "id">,
    document: string,
): Promise<void> {
    if (parseInstanceStorageDocument(document)?.size === 0) {
        await getS3Client().send(
            new DeleteObjectCommand({
                Bucket: getInstanceStorageBucket(),
                Key: objectKey(gameId, viewer),
            }),
        );
        return;
    }
    await getS3Client().send(
        new PutObjectCommand({
            Bucket: getInstanceStorageBucket(),
            Key: objectKey(gameId, viewer),
            Body: document,
            ContentType: "application/json",
        }),
    );
}

/** ゲームの文書を丸ごと消す。ゲームを消すときに呼ぶ */
export async function deleteGameInstanceStorage(gameId: number) {
    await deleteS3PrefixIn(
        getInstanceStorageBucket(),
        `${keyPrefix}${gameId}/`,
    );
}
