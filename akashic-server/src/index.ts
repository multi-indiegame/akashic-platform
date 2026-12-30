import "./tracing";
import process from "node:process";
import { installConsoleOverride } from "./logger";
import { RunnerManager } from "./runnerManager";
import { RunnerClient } from "./runnerClient";
import { HttpServer } from "./httpServer";
import { PersistentStorageClient } from "./persistentStorage";
import { PersistentSaveArea } from "./persistentSaveArea";

installConsoleOverride();

const publicWebappUrl =
    process.env.PUBLIC_WEBAPP_URL ?? "http://localhost:3000";
const internalWebappUrl = process.env.INTERNAL_WEBAPP_URL ?? publicWebappUrl;
const internalContentBaseUrl =
    process.env.INTERNAL_CONTENT_BASE_URL ??
    "http://localhost:9000/akashic-content/cdn";
const storagePublicUrl =
    process.env.STORAGE_PUBLIC_URL ?? "http://localhost:3031";
const storageAdminUrl =
    process.env.STORAGE_ADMIN_URL ?? "http://localhost:3033";
const storageAdminToken = process.env.STORAGE_ADMIN_TOKEN ?? "";
const maxPreservingTickSize = parseInt(
    process.env.MAX_PRESERVING_TICK_SIZE ?? "0",
);
const webappApiToken = process.env.SERVER_WEBAPP_API_TOKEN ?? "";
const runnerUrl = process.env.RUNNER_URL ?? "http://localhost:3034";
const runnerServerApiToken = process.env.RUNNER_SERVER_API_TOKEN ?? "";
const serverRunnerApiToken = process.env.SERVER_RUNNER_API_TOKEN ?? "";

const persistentSnapshotPollMs = parseInt(
    process.env.PERSISTENT_SNAPSHOT_POLL_MS ?? "30000",
);
const persistentBackupIntervalMs = parseInt(
    process.env.PERSISTENT_BACKUP_INTERVAL_MS ?? `${30 * 60 * 1000}`,
);
const persistentStallTimeoutMs = parseInt(
    process.env.PERSISTENT_STALL_TIMEOUT_MS ?? `${30 * 60 * 1000}`,
);

const persistentLogSegmentMs = parseInt(
    process.env.PERSISTENT_LOG_SEGMENT_MS ?? `${24 * 60 * 60 * 1000}`,
);

const runnerClient = new RunnerClient(runnerUrl, runnerServerApiToken);
const manager = new RunnerManager({
    publicWebappUrl,
    internalWebappUrl,
    internalContentBaseUrl,
    storagePublicUrl,
    storageAdminUrl,
    storageAdminToken,
    maxPreservingTickSize,
    runnerClient,
    persistentStorage: new PersistentStorageClient(
        storageAdminUrl,
        storageAdminToken,
    ),
    persistentSaveArea: new PersistentSaveArea(
        process.env.S3_PERSISTENT_BUCKET,
    ),
    persistentWatcherOptions: {
        pollIntervalMs: persistentSnapshotPollMs,
        backupIntervalMs: persistentBackupIntervalMs,
        stallTimeoutMs: persistentStallTimeoutMs,
    },
    persistentLogSegmentMs,
});
const http = new HttpServer({
    manager,
    webappApiToken,
    serverRunnerApiToken,
    storageAdminUrl,
    storageAdminToken,
});

const exit = async () => {
    console.log("destroy server forcibly");
    http.close();
    await manager.destroy();
    process.exit(0);
};
process.on("SIGINT", async () => await exit());
process.on("SIGTERM", async () => await exit());

const port = parseInt(process.env.PORT ?? "3032");
http.listen(port);
manager
    .recover()
    .catch((err) =>
        console.warn("failed to resume persistent plays on startup", err),
    );
