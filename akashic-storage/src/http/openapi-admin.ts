export const openapi = {
    openapi: "3.0.3",
    info: {
        title: "akashic-storage HTTP API (admin)",
        version: "0.1.0",
    },
    security: [{ InternalToken: [] }],
    paths: {
        "/join": {
            get: {
                summary: "Issue a passive viewer token for a play session",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PlayTokenResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/start": {
            get: {
                summary: "Start a play session on storage",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PlayTokenResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/end": {
            get: {
                summary: "End a play session",
                description:
                    "For a persistent play, writes out the chunk being written and keeps the keys so that it can be resumed.",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                    {
                        name: "reason",
                        in: "query",
                        required: false,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/EndResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/kick": {
            get: {
                summary: "Revoke a play token and disconnect its sockets",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                    {
                        name: "playToken",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description:
                            "OK. skipped is true when the play has already ended",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/OkSkippedResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "502": {
                        description: "Bad Gateway",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/send-event": {
            post: {
                summary:
                    "Inject an extension notification event into the playlog",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/SendEventRequest",
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description:
                            "OK. skipped is true when the play has already ended",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/OkSkippedResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/start": {
            get: {
                summary: "Start a persistent play from the beginning",
                description:
                    "Fails with AlreadyExists when a saved play remains. Resume or delete it first.",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK. playToken has the write permission",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PlayTokenResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "409": {
                        description: "AlreadyExists, Running or Busy",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/resume": {
            get: {
                summary:
                    "Make a persistent play resumable and issue new play tokens",
                description:
                    "If the play is loaded, revokes the write tokens and disconnects their sockets. Otherwise reloads the play from Valkey, drops the start points after the committed frame, and revokes all tokens. Start the game as passive with passivePlayToken, catch up to latestFrame, then switch to active with playToken.",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PersistentPlayTokensResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "404": {
                        description: "NoSavedState",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "409": {
                        description: "Busy",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/restore": {
            post: {
                summary:
                    "Rebuild a persistent play from start points saved outside",
                description:
                    "Discards the play's keys in Valkey. The first start point must be the zeroth one (frame 0). The frame before the last start point becomes latestFrame.",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/RestoreRequest",
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PersistentPlayTokensResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "409": {
                        description: "Running or Busy",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "413": {
                        description: "Payload Too Large",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/status": {
            get: {
                summary: "Get the state of a persistent play",
                description:
                    "For a play that is not loaded, counts only the start points usable on resume.",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PersistentPlayStatus",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "404": {
                        description: "NoSavedState",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/startpoint": {
            get: {
                summary: "Get a start point of a persistent play",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                    {
                        name: "id",
                        in: "query",
                        required: true,
                        schema: { type: "integer" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK. the start point as stored",
                        content: {
                            "application/json": { schema: { type: "object" } },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "404": {
                        description: "StartPointNotFound",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/prune": {
            get: {
                summary:
                    "Remove old start points and ticks of a running persistent play",
                description:
                    "Call with the newest start point to keep the memory usage small. Keeps the zeroth start point, the given one, the previous one, the start points put within PERSISTENT_PRUNE_RETENTION_MS, and the ticks from the oldest kept one except the zeroth.",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                    {
                        name: "startPointId",
                        in: "query",
                        required: true,
                        schema: { type: "integer" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/PruneResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "404": {
                        description: "NotRunning or StartPointNotFound",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/persistent/delete": {
            get: {
                summary: "Delete all keys of a stopped persistent play",
                security: [{ InternalToken: [] }],
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "string" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/DeleteResponse",
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Bad Request",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Unauthorized",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "409": {
                        description: "Running or Busy",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "422": {
                        description: "Unprocessable Entity",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    components: {
        securitySchemes: {
            InternalToken: {
                type: "apiKey",
                in: "header",
                name: "X-Akashic-Internal-Token",
            },
        },
        schemas: {
            PlayTokenResponse: {
                type: "object",
                required: ["playToken"],
                properties: {
                    playToken: { type: "string" },
                },
            },
            EndResponse: {
                type: "object",
                required: ["ok"],
                properties: {
                    ok: { type: "boolean" },
                },
            },
            OkSkippedResponse: {
                type: "object",
                required: ["ok"],
                properties: {
                    ok: { type: "boolean", enum: [true] },
                    skipped: { type: "boolean" },
                },
            },
            SendEventRequest: {
                type: "object",
                required: ["event"],
                properties: {
                    // playlog.Event。要素の型が位置ごとに異なるため items は指定しない
                    event: { type: "array", items: {} },
                },
            },
            PersistentPlayTokensResponse: {
                type: "object",
                required: ["playToken", "passivePlayToken", "latestFrame"],
                properties: {
                    playToken: {
                        type: "string",
                        description: "token with the write permission",
                    },
                    passivePlayToken: { type: "string" },
                    latestFrame: {
                        type: "integer",
                        description: "the last frame whose tick storage has",
                    },
                },
            },
            RestoreRequest: {
                type: "object",
                required: ["startPoints"],
                properties: {
                    startPoints: { type: "array", items: { type: "object" } },
                },
            },
            StartPointSummary: {
                type: "object",
                required: ["id", "frame", "timestamp", "putAt"],
                properties: {
                    id: { type: "integer" },
                    frame: { type: "integer" },
                    timestamp: { type: "number" },
                    putAt: {
                        type: "number",
                        description: "when storage received it (ms)",
                    },
                },
            },
            PersistentPlayStatus: {
                type: "object",
                required: [
                    "loaded",
                    "latestFrame",
                    "committedFrame",
                    "firstStartPoint",
                    "latestStartPoint",
                    "startPointCount",
                ],
                properties: {
                    loaded: { type: "boolean" },
                    latestFrame: { type: "integer" },
                    committedFrame: {
                        type: "integer",
                        description:
                            "the last frame whose ticks are all in Valkey",
                    },
                    firstStartPoint: {
                        allOf: [
                            { $ref: "#/components/schemas/StartPointSummary" },
                        ],
                        nullable: true,
                    },
                    latestStartPoint: {
                        allOf: [
                            { $ref: "#/components/schemas/StartPointSummary" },
                        ],
                        nullable: true,
                    },
                    startPointCount: { type: "integer" },
                },
            },
            PruneResponse: {
                type: "object",
                required: ["ok", "removedStartPoints", "removedChunks"],
                properties: {
                    ok: { type: "boolean", enum: [true] },
                    removedStartPoints: { type: "integer" },
                    removedChunks: { type: "integer" },
                },
            },
            DeleteResponse: {
                type: "object",
                required: ["ok", "removedKeys"],
                properties: {
                    ok: { type: "boolean", enum: [true] },
                    removedKeys: { type: "integer" },
                },
            },
            ErrorResponse: {
                type: "object",
                required: ["ok", "reason"],
                properties: {
                    ok: { type: "boolean", enum: [false] },
                    reason: { type: "string" },
                    message: { type: "string" },
                },
            },
        },
    },
} as const;

export type OpenApiDocument = typeof openapi;
