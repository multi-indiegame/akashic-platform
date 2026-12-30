import process from "node:process";
import { ClusterScanCursor, GlideString } from "@valkey/valkey-glide";
import { createValkeyConnection } from "../createValkeyConnection";
import { NORMAL_KEY_PREFIX } from "../valkeySchema";

/**
 * 通常のプレイのキー (`amf:`) を全ノードから消す。常時起動型のプレイのキー
 * (`amfp:`) は残す。動いている通常のプレイのキーも消すので、storage を
 * 止めたあとに実行する。`--dry-run` を付けると数えるだけで消さない
 */
(async () => {
    const dryRun = process.argv.includes("--dry-run");
    const pattern = `${NORMAL_KEY_PREFIX}*`;
    const valkey = await createValkeyConnection(
        process.env.VALKEY_HOST ?? "localhost",
        parseInt(process.env.VALKEY_PORT ?? "6379"),
        process.env.VALKEY_NO_TLS?.toLowerCase() === "true",
    );
    let count = 0;
    try {
        let cursor = new ClusterScanCursor();
        while (!cursor.isFinished()) {
            let keys: GlideString[];
            [cursor, keys] = await valkey.scan(cursor, {
                match: pattern,
                count: 1000,
            });
            if (keys.length > 0 && !dryRun) {
                await valkey.unlink(keys);
            }
            count += keys.length;
        }
        console.log(
            `${dryRun ? "found" : "removed"} ${count} keys matching "${pattern}"`,
        );
    } finally {
        valkey.close();
    }
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
