import type { PassThrough } from "node:stream";
import type { Upload } from "@aws-sdk/lib-storage";
import { prisma } from "@multi-indiegame/persist-schema";
import { createLogUpload, getPersistentContentLogS3Key } from "./s3Logger";

interface Segment {
    id: number;
    stream: PassThrough;
    upload: Upload;
    bytes: number;
    truncated: boolean;
    errorLogged: boolean;
}

export interface UploadedSegment {
    id: number;
    crashed: boolean;
    errorLogged: boolean;
}

export interface PersistentContentLogParameterObject {
    playId: number;
    contentId: number;
    /** この間隔で区切り、それまでの分を S3 に確定する */
    segmentMs: number;
    /** 1 つの区切りに書く上限 */
    maxBytes: number;
    onUploaded: (segment: UploadedSegment) => void;
}

/**
 * 常時起動型のプレイの content-log を、区切りごとに S3 へ確定する
 */
export class PersistentContentLog {
    _param: PersistentContentLogParameterObject;
    _current?: Segment;
    _intervalId?: NodeJS.Timeout;
    _closed = false;
    _rotating?: Promise<void>;

    constructor(param: PersistentContentLogParameterObject) {
        this._param = param;
    }

    async open() {
        this._current = await this._openSegment();
        this._intervalId = setInterval(() => {
            if (!this._rotating) {
                this._rotating = this._rotate()
                    .catch((err) =>
                        console.warn(
                            `failed to rotate content-log (playId = "${this._param.playId}")`,
                            err,
                        ),
                    )
                    .finally(() => {
                        this._rotating = undefined;
                    });
            }
        }, this._param.segmentMs);
    }

    accepts() {
        return !this._closed && this._current != null;
    }

    write(text: string) {
        const segment = this._current;
        if (!segment || segment.truncated) {
            return;
        }
        const size = Buffer.byteLength(text);
        if (segment.bytes + size > this._param.maxBytes) {
            segment.truncated = true;
            segment.stream.write(
                JSON.stringify({
                    timestamp: new Date().toISOString(),
                    level: "warn",
                    playId: this._param.playId,
                    message: `content-log が上限 (${this._param.maxBytes} バイト) に達したため、この区切りの残りのログを打ち切りました。`,
                }) + "\n",
            );
            return;
        }
        segment.bytes += size;
        if (!segment.errorLogged && hasErrorLine(text)) {
            segment.errorLogged = true;
        }
        segment.stream.write(text);
    }

    /**
     * 今の区切りを確定し、以降は書かない
     */
    async close(crashed: boolean) {
        if (this._closed) {
            return;
        }
        this._stop();
        await this._rotating;
        const segment = this._current;
        this._current = undefined;
        if (segment) {
            await this._finish(segment, crashed);
        }
    }

    /**
     * 起動に失敗したときに呼ぶ。今の区切りを確定せずに捨てる
     */
    async abort() {
        this._stop();
        await this._rotating;
        const segment = this._current;
        this._current = undefined;
        if (segment) {
            await this._discard(segment);
        }
    }

    _stop() {
        this._closed = true;
        if (this._intervalId) {
            clearInterval(this._intervalId);
            this._intervalId = undefined;
        }
    }

    async _rotate() {
        const next = await this._openSegment();
        if (this._closed) {
            await this._discard(next);
            return;
        }
        const previous = this._current;
        this._current = next;
        if (previous) {
            await this._finish(previous, false);
        }
    }

    async _openSegment(): Promise<Segment> {
        const { playId, contentId } = this._param;
        const { id } = await prisma.playLogSegment.create({
            data: { playId },
            select: { id: true },
        });
        const { logStream, upload } = createLogUpload(
            getPersistentContentLogS3Key(contentId, playId, id),
        );
        return {
            id,
            stream: logStream,
            upload,
            bytes: 0,
            truncated: false,
            errorLogged: false,
        };
    }

    async _finish(segment: Segment, crashed: boolean) {
        const endedAt = new Date();
        segment.stream.end();
        let uploaded = false;
        try {
            await segment.upload.done();
            uploaded = true;
        } catch (err) {
            console.warn(
                `failed to upload content-log segment (playId = "${this._param.playId}", segmentId = ${segment.id})`,
                err,
            );
        }
        await prisma.playLogSegment.update({
            where: { id: segment.id },
            data: {
                endedAt,
                crashed,
                errorLogged: segment.errorLogged,
                ...(uploaded ? { uploadedAt: new Date() } : {}),
            },
        });
        if (uploaded) {
            this._param.onUploaded({
                id: segment.id,
                crashed,
                errorLogged: segment.errorLogged,
            });
        }
    }

    async _discard(segment: Segment) {
        segment.stream.destroy();
        await segment.upload.abort().catch((err) => {
            console.warn(
                `failed to abort content-log segment (playId = "${this._param.playId}", segmentId = ${segment.id})`,
                err,
            );
        });
        await prisma.playLogSegment
            .delete({ where: { id: segment.id } })
            .catch((err) => {
                console.warn(
                    `failed to delete content-log segment (playId = "${this._param.playId}", segmentId = ${segment.id})`,
                    err,
                );
            });
    }
}

function hasErrorLine(text: string) {
    for (const line of text.split("\n")) {
        if (!line) {
            continue;
        }
        try {
            if ((JSON.parse(line) as { level?: unknown }).level === "error") {
                return true;
            }
        } catch {
            // 行として読めないログは、エラーかどうかを決めない
        }
    }
    return false;
}
