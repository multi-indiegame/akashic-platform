import {
    DeleteObjectsCommand,
    GetObjectCommand,
    PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getS3Client } from "./s3Logger";

/**
 * 常時起動型のプレイのセーブ領域 (S3)。プレイごとに、第 0 StartPoint と、
 * スナップショットで書かれた最新の StartPoint を 1 つずつ持つ。
 *
 * WHY: Valkey はノードの入れ替えで中身を失い得る。Valkey から再開できない
 * ときは、ここに控えた StartPoint からプレイを作り直す
 */
export class PersistentSaveArea {
    _bucket?: string;

    constructor(bucket?: string) {
        this._bucket = bucket;
    }

    async putStartPoint(
        playId: number,
        kind: "zeroth" | "latest",
        startPoint: string,
    ) {
        await getS3Client().send(
            new PutObjectCommand({
                Bucket: this._getBucket(),
                Key: this._key(playId, kind),
                Body: startPoint,
                ContentType: "application/json",
            }),
        );
    }

    /**
     * 控えた StartPoint を、storage の restore に渡す順で返す
     * @param savedFrame 控えた最新の StartPoint のフレーム。0 なら第 0 StartPoint だけを読む
     */
    async readStartPoints(playId: number, savedFrame: number) {
        const kinds =
            savedFrame > 0
                ? (["zeroth", "latest"] as const)
                : (["zeroth"] as const);
        return await Promise.all(
            kinds.map(async (kind) => {
                const res = await getS3Client().send(
                    new GetObjectCommand({
                        Bucket: this._getBucket(),
                        Key: this._key(playId, kind),
                    }),
                );
                return JSON.parse(
                    await res.Body!.transformToString(),
                ) as unknown;
            }),
        );
    }

    async remove(playId: number) {
        await getS3Client().send(
            new DeleteObjectsCommand({
                Bucket: this._getBucket(),
                Delete: {
                    Objects: [
                        { Key: this._key(playId, "zeroth") },
                        { Key: this._key(playId, "latest") },
                    ],
                },
            }),
        );
    }

    _key(playId: number, kind: "zeroth" | "latest") {
        return `playlogs/${playId}/startpoint-${kind === "zeroth" ? "0" : "latest"}.json`;
    }

    _getBucket() {
        if (!this._bucket) {
            throw new Error("S3_PERSISTENT_BUCKET is required.");
        }
        return this._bucket;
    }
}
