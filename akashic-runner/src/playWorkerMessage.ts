import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";
import type {
    PlayEndOrigin,
    ScoreboardPatch,
    StartPlayRequest,
    TeamState,
} from "@multi-indiegame/runner-ipc-schema";
import type { ExecResult } from "./execRunner";
import type { PersistentResumeOptions } from "./persistentResume";

export interface PlayWorkerData {
    req: StartPlayRequest;
    serverUrl: string;
    serverToken: string;
    resumeOptions: PersistentResumeOptions;
}

/** worker からメインスレッドへ */
export type FromPlayWorker =
    | { type: "beat" }
    | { type: "started" }
    | { type: "startFailed"; message: string }
    | { type: "stopped"; result: ExecResult }
    | { type: "log"; lines: string[]; dropped: number }
    | {
          type: "score";
          play?: ScoreboardPatch;
          players: [playerId: string, patch: ScoreboardPatch][];
      }
    | {
          type: "snapshotScore";
          play?: ScoreboardPatch;
          players: [playerId: string, patch: ScoreboardPatch][];
      }
    | { type: "cycleEnded" }
    | { type: "team"; teams: TeamState[] }
    | { type: "playEnded"; reason: PlayEndReason; origin: PlayEndOrigin };

/** メインスレッドから worker へ */
export type ToPlayWorker = { type: "stop" };

export const BEAT_INTERVAL_MS = 1000;
