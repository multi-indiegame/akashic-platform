import "./tracing";
import process from "node:process";
import { PlayManager } from "./PlayManager";
import { HttpServer } from "./HttpServer";
import { SocketServer } from "./SocketServer";
import { createValkeyConnection } from "./createValkeyConnection";
import { AMFlowServerManager } from "./AMFlowServerManager";

(async () => {
    const valkey = await createValkeyConnection(
        process.env.VALKEY_HOST ?? "localhost",
        parseInt(process.env.VALKEY_PORT ?? "6379"),
        process.env.VALKEY_NO_TLS?.toLowerCase() === "true",
    );

    const amfManager = new AMFlowServerManager({
        valkey,
        chunkSize: parseInt(process.env.CHUNK_SIZE ?? "1800"),
        memoryRetentionMs: parseInt(
            process.env.CHUNK_MEMORY_RETENTION_MS ?? "15000",
        ),
        persistentPruneRetentionMs: parseInt(
            process.env.PERSISTENT_PRUNE_RETENTION_MS ?? "60000",
        ),
    });
    const playManager = new PlayManager({ amfManager });

    const allowOrigins = [process.env.CLIENT_ORIGIN].filter(
        (str) => str,
    ) as string[];
    const basePath = process.env.BASE_PATH ?? "/";
    const http = new HttpServer({
        basePath,
        amfManager,
        playManager,
        allowOrigins,
        adminApiToken: process.env.STORAGE_ADMIN_TOKEN ?? "",
        adminBodyLimit: process.env.ADMIN_BODY_LIMIT ?? "64mb",
    });
    new SocketServer({
        basePath,
        http: http.getPublicHttp(),
        amfManager,
        allowOrigins,
        transfer: {
            ackTimeoutMs: parseInt(
                process.env.TRANSFER_ACK_TIMEOUT_MS ?? "30000",
            ),
            startPointChunkSize: parseInt(
                process.env.STARTPOINT_CHUNK_SIZE ?? "262144",
            ),
        },
    });

    const exit = async () => {
        console.log("destroy server forcibly");
        http.close();
        await amfManager.destroy();
        try {
            valkey.close();
        } catch (err) {
            console.error(err);
        }
        process.exit(0);
    };
    process.on("SIGINT", async () => await exit());
    process.on("SIGTERM", async () => await exit());

    http.listen(
        parseInt(process.env.PUBLIC_PORT ?? "3031"),
        parseInt(process.env.ADMIN_PORT ?? "3033"),
    );
})();
