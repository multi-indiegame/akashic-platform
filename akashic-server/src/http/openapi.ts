export const openapi = {
    openapi: "3.0.3",
    info: {
        title: "akashic-server HTTP API",
        version: "0.1.0",
    },
    security: [{ InternalToken: [] }],
    paths: {
        "/start": {
            post: {
                summary: "Start a play session",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/StartRequest",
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
                                    $ref: "#/components/schemas/StartResponse",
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
                    "500": {
                        description: "Internal Server Error",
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
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "integer", format: "int32" },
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
                    "500": {
                        description: "Internal Server Error",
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
        "/join": {
            get: {
                summary: "Issue a passive viewer token via storage admin",
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "integer", format: "int32" },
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
                    "500": {
                        description: "Internal Server Error",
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
        "/kick": {
            get: {
                summary: "Revoke a play token and disconnect its sockets",
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "integer", format: "int32" },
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
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/OkResponse",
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
                    "500": {
                        description: "Internal Server Error",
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
                summary: "Relay an extension notification event to the playlog",
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "integer", format: "int32" },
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
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/OkResponse",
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
                    "500": {
                        description: "Internal Server Error",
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
        "/remaining": {
            get: {
                summary: "Get remaining time of a play session",
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "integer", format: "int32" },
                    },
                ],
                responses: {
                    "200": {
                        description: "OK",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/RemainingResponse",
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
                        description: "Not Found",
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
        "/extend": {
            post: {
                summary: "Extend a play session",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/ExtendRequest",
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
                                    $ref: "#/components/schemas/ExtendResponse",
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
                        description: "Not Found",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "409": {
                        description: "Too Early",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ExtendTooEarlyResponse",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/internal/asset": {
            post: {
                summary:
                    "[internal] Proxy an asset fetch for akashic-runner (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "akashic-runner からのアセット取得プロキシ。 akashic-server が assetBaseUrl/configurationUrl の prefix を検証して取得し返す。",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/AssetProxyRequest",
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description:
                            "OK。S3/CDN のアセットを素通しで返す。Content-Type は上流のものを中継する。",
                        content: {
                            "application/octet-stream": {
                                schema: { type: "string", format: "binary" },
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
                    "403": {
                        description: "Forbidden (disallowed url)",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "502": {
                        description: "Bad Gateway (upstream fetch failed)",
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
        "/internal/scoreboard": {
            post: {
                summary:
                    "[internal] Receive in-progress scoreboard records from akashic-runner (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "akashic-runner が投稿スクリプトから受け取った記録を送出する。 差分ではなくそのプレイの記録の全体が毎回送られ、 akashic-server はメモリ上の内容を置き換える。 確定は終了処理でまとめて行うため、この呼び出しでは永続化しない。 常時起動型のプレイでは、 1 分ごとと止めるときに DB へ控える。 どのコンテンツの記録かはリクエストから受け取らず、 akashic-server が playId から決める。",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/ScoreboardUpdateRequest",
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
                                    $ref: "#/components/schemas/OkResponse",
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
                        description:
                            "Not Found (unknown playId, or the play is already ending)",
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
        "/internal/teams": {
            post: {
                summary:
                    "[internal] Receive the current teams from akashic-runner (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "akashic-runner が投稿スクリプトから受け取ったチームの所属を送出する。 差分ではなくそのプレイの全チームが毎回送られ、 akashic-server は DB の内容を置き換える。 プレイが終了すると削除する。",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/TeamUpdateRequest",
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
                                    $ref: "#/components/schemas/OkResponse",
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
                        description:
                            "Not Found (unknown playId, the content does not declare team, or the play is already ending)",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/ErrorResponse",
                                },
                            },
                        },
                    },
                    "500": {
                        description: "Internal Server Error",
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
        "/internal/logs": {
            post: {
                summary:
                    "[internal] Receive a content-log batch from akashic-runner (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "akashic-runner が投稿スクリプトの content-log を ndjson のバッチで送出する。 akashic-server がマスクして S3 へ流す。 長命リクエストは HTTP サーバーの既定タイムアウトで切断されるため、短命な POST を繰り返す。",
                parameters: [
                    {
                        name: "playId",
                        in: "query",
                        required: true,
                        schema: { type: "integer", format: "int32" },
                    },
                    {
                        name: "seq",
                        in: "query",
                        required: false,
                        description:
                            "プレイ内で 1 から連番のバッチ番号。応答が失われた際の再送は同じ番号で送られ、 akashic-server は適用済みの番号を捨てて重複を防ぐ。",
                        schema: { type: "integer", format: "int32" },
                    },
                    {
                        name: "final",
                        in: "query",
                        required: false,
                        description:
                            '"1" のとき、このプレイの最終バッチであることを示す。 akashic-server はこれを受けて S3 への確定を開始する。',
                        schema: { type: "string", enum: ["1"] },
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/x-ndjson": {
                            schema: {
                                type: "string",
                                description:
                                    "改行区切り JSON のログ行 (行単位で区切られたバッチ)",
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
                                    $ref: "#/components/schemas/OkResponse",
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
                        description: "Not Found (unknown playId)",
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
        "/internal/persistent/snapshot-score": {
            post: {
                summary:
                    "[internal] Receive the snapshot score of a persistent play from akashic-runner (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "akashic-runner が投稿スクリプトから受け取ったスナップショット成績を送出する。 差分ではなくそのプレイの記録の全体が毎回送られ、 akashic-server は DB の内容を置き換える。 プレイを閉じると削除する。",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/ScoreboardUpdateRequest",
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
                                    $ref: "#/components/schemas/OkResponse",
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
                        description:
                            "Not Found (unknown playId, not a persistent play, the content does not declare persistent, or the play is already ending)",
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
        "/internal/persistent/cycle-ended": {
            post: {
                summary:
                    "[internal] Receive the normal end of a persistent game, which ends the cycle (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "常時起動型のゲームが正常に終わったと申告したことを伝える。 akashic-server はこれをサイクルの終わりとして扱い、 すぐに応答してから、 そのプレイを閉じて記録を確定し、 最新のバージョンで新しいプレイを最初から動かす。 2 回目以降の申告は何もしない。",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/CycleEndedRequest",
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
                                    $ref: "#/components/schemas/OkResponse",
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
                        description:
                            "Not Found (unknown playId, not a persistent play, the content does not declare persistent, or the play is already ending)",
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
        "/internal/play-ended": {
            post: {
                summary:
                    "[internal] Notify a play end event from akashic-runner (X-Akashic-Internal-Token = SERVER_RUNNER_API_TOKEN)",
                description:
                    "akashic-runner が観測したプレイ終了(実行時エラー / storage 発)を通知する。 akashic-server が origin から storage への再通知要否を導出する。",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/PlayEndedRequest",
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
                                    $ref: "#/components/schemas/OkResponse",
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
            StartRequest: {
                type: "object",
                required: [
                    "playName",
                    "contentId",
                    "contentUrl",
                    "assetBaseUrl",
                    "configurationUrl",
                    "playerId",
                    "playerName",
                ],
                properties: {
                    playName: { type: "string" },
                    contentId: { type: "string" },
                    contentUrl: { type: "string", format: "uri" },
                    assetBaseUrl: { type: "string", format: "uri" },
                    configurationUrl: { type: "string", format: "uri" },
                    playerId: { type: "string" },
                    playerUserId: { type: "string" },
                    playerName: { type: "string" },
                    joinWord: { type: "string" },
                    inviteHash: { type: "string" },
                    requireSignIn: { type: "boolean" },
                    chatEnabled: { type: "boolean" },
                    scoreboard: {
                        type: "boolean",
                        description:
                            "コンテンツが scoreboard を宣言しているか。 true のときだけ akashic-runner が投稿スクリプトに `g.game.external.scoreboard` を生やし、 記録を受け取る。",
                    },
                    team: {
                        type: "boolean",
                        description:
                            "コンテンツが team を宣言しているか。 true のときだけ akashic-runner が投稿スクリプトに `g.game.external.team` を生やし、 チームの所属を受け取る。",
                    },
                },
            },
            StartResponse: {
                type: "object",
                required: ["playId"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                },
            },
            EndResponse: {
                type: "object",
                required: ["ok"],
                properties: {
                    ok: { type: "boolean" },
                },
            },
            RemainingResponse: {
                type: "object",
                description:
                    "動いている常時起動型のプレイには時間の制限がないので、 remainingMs と expiresAt を含まない。",
                required: ["ok"],
                properties: {
                    ok: { type: "boolean" },
                    remainingMs: { type: "integer", format: "int64" },
                    expiresAt: { type: "integer", format: "int64" },
                },
            },
            ExtendRequest: {
                type: "object",
                required: ["playId"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                },
            },
            ExtendResponse: {
                type: "object",
                required: ["ok", "remainingMs", "expiresAt", "extendMs"],
                properties: {
                    ok: { type: "boolean" },
                    remainingMs: { type: "integer", format: "int64" },
                    expiresAt: { type: "integer", format: "int64" },
                    extendMs: { type: "integer", format: "int64" },
                },
            },
            ExtendTooEarlyResponse: {
                type: "object",
                required: ["ok", "reason", "remainingMs", "expiresAt"],
                properties: {
                    ok: { type: "boolean" },
                    reason: { type: "string" },
                    remainingMs: { type: "integer", format: "int64" },
                    expiresAt: { type: "integer", format: "int64" },
                },
            },
            PlayTokenResponse: {
                type: "object",
                required: ["playToken"],
                properties: {
                    playToken: { type: "string" },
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
            ErrorResponse: {
                type: "object",
                required: ["ok", "reason"],
                properties: {
                    ok: { type: "boolean", enum: [false] },
                    reason: { type: "string" },
                    message: { type: "string" },
                },
            },
            OkResponse: {
                type: "object",
                required: ["ok"],
                properties: {
                    ok: { type: "boolean", enum: [true] },
                },
            },
            AssetProxyRequest: {
                type: "object",
                required: ["playId", "url"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                    url: { type: "string", format: "uri" },
                },
            },
            PlayEndedRequest: {
                type: "object",
                required: ["playId", "reason", "origin"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                    reason: { type: "string" },
                    origin: {
                        type: "string",
                        enum: ["runtime-error", "storage"],
                    },
                },
            },
            ScoreboardUpdateRequest: {
                type: "object",
                required: ["playId", "seq", "records"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                    seq: {
                        type: "integer",
                        format: "int32",
                        description:
                            "プレイ内で単調に増える通し番号。 応答が失われた際の再送で古い内容が新しい内容を上書きしないよう、 akashic-server は前回以下の番号を破棄する。",
                    },
                    records: {
                        $ref: "#/components/schemas/ScoreboardRecords",
                    },
                },
            },
            CycleEndedRequest: {
                type: "object",
                required: ["playId"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                },
            },
            TeamUpdateRequest: {
                type: "object",
                required: ["playId", "seq", "teams"],
                properties: {
                    playId: { type: "integer", format: "int32" },
                    seq: {
                        type: "integer",
                        format: "int32",
                        description:
                            "プレイ内で単調に増える通し番号。 akashic-server は前回以下の番号を破棄する。",
                    },
                    teams: {
                        type: "array",
                        items: { $ref: "#/components/schemas/TeamState" },
                    },
                },
            },
            TeamState: {
                type: "object",
                required: ["teamId", "name", "members"],
                properties: {
                    teamId: { type: "string" },
                    name: { type: "string" },
                    members: {
                        type: "array",
                        description: "参加した順",
                        items: {
                            type: "object",
                            required: ["playerId"],
                            properties: {
                                playerId: {
                                    type: "string",
                                    description: "in-game playerId",
                                },
                                name: {
                                    type: "string",
                                    description:
                                        "投稿スクリプトが申告した表示名",
                                },
                            },
                        },
                    },
                },
            },
            ScoreboardRecords: {
                type: "object",
                description:
                    "そのプレイの記録の全体。 play はプレイそのものの記録、 players は in-game playerId ごとの記録。",
                properties: {
                    play: { $ref: "#/components/schemas/ScoreboardPatch" },
                    players: {
                        type: "object",
                        additionalProperties: {
                            $ref: "#/components/schemas/ScoreboardPatch",
                        },
                    },
                },
            },
            ScoreboardPatch: {
                type: "object",
                description:
                    "キーごとの値。 null はそのキーを記録しないことを表す。",
                additionalProperties: {
                    nullable: true,
                    oneOf: [
                        { type: "number" },
                        { type: "string" },
                        { type: "boolean" },
                    ],
                },
            },
        },
    },
} as const;

export type OpenApiDocument = typeof openapi;
