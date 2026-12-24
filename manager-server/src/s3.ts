import process from "node:process";
import {
    DeleteObjectCommand,
    DeleteObjectsCommand,
    ListObjectsV2Command,
    S3Client,
} from "@aws-sdk/client-s3";

let s3Client: S3Client | undefined;

function getS3Client() {
    if (!s3Client) {
        s3Client = new S3Client({
            region: process.env.S3_REGION ?? "us-east-1",
            endpoint: process.env.S3_ENDPOINT,
            forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
            credentials:
                process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY
                    ? {
                          accessKeyId: process.env.S3_ACCESS_KEY,
                          secretAccessKey: process.env.S3_SECRET_KEY,
                      }
                    : undefined,
        });
    }
    return s3Client;
}

function getBucket() {
    if (!process.env.S3_BUCKET) {
        throw new Error("S3_BUCKET is required.");
    }
    return process.env.S3_BUCKET;
}

const keyPrefix = process.env.S3_KEY_PREFIX ?? "";

export function contentLogKey(contentId: number, playId: number) {
    return `${keyPrefix}content-logs/${contentId}/${playId}.jsonl`;
}

export function contentLogSegmentKey(
    contentId: number,
    playId: number,
    segmentId: number,
) {
    return `${keyPrefix}content-logs/${contentId}/${playId}/${segmentId}.jsonl`;
}

export async function deleteContentLogSegment(
    contentId: number,
    playId: number,
    segmentId: number,
) {
    await getS3Client().send(
        new DeleteObjectCommand({
            Bucket: getBucket(),
            Key: contentLogSegmentKey(contentId, playId, segmentId),
        }),
    );
}

export function clientLogKey(
    contentId: number,
    playId: number,
    clientId: string,
) {
    return `${clientLogPrefix(contentId, playId)}${clientId}.jsonl`;
}

export async function deleteClientLog(
    contentId: number,
    playId: number,
    clientId: string,
) {
    await getS3Client().send(
        new DeleteObjectCommand({
            Bucket: getBucket(),
            Key: clientLogKey(contentId, playId, clientId),
        }),
    );
}

export function clientLogPrefix(contentId: number, playId: number) {
    return `${keyPrefix}client-logs/${contentId}/${playId}/`;
}

export async function deleteContentLog(contentId: number, playId: number) {
    await getS3Client().send(
        new DeleteObjectCommand({
            Bucket: getBucket(),
            Key: contentLogKey(contentId, playId),
        }),
    );
}

export async function deleteClientLogs(contentId: number, playId: number) {
    const bucket = getBucket();
    const prefix = clientLogPrefix(contentId, playId);
    let continuationToken: string | undefined;
    do {
        const res = await getS3Client().send(
            new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: prefix,
                ContinuationToken: continuationToken,
            }),
        );
        const objects = (res.Contents ?? [])
            .map((obj) => obj.Key)
            .filter((key): key is string => Boolean(key))
            .map((key) => ({ Key: key }));
        if (objects.length > 0) {
            const res = await getS3Client().send(
                new DeleteObjectsCommand({
                    Bucket: bucket,
                    Delete: { Objects: objects, Quiet: true },
                }),
            );
            if (res.Errors && res.Errors.length > 0) {
                console.warn(
                    `failed to delete some client logs (contentId = ${contentId}, playId = ${playId})`,
                    res.Errors,
                );
                throw new Error(
                    `failed to delete some client logs (contentId = ${contentId}, playId = ${playId})`,
                );
            }
        }
        continuationToken = res.NextContinuationToken;
    } while (continuationToken);
}
