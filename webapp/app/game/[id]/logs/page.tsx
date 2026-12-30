"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
    Alert,
    Avatar,
    Box,
    Button,
    Chip,
    CircularProgress,
    Container,
    Skeleton,
    Stack,
    Typography,
    useTheme,
} from "@mui/material";
import {
    ArrowBack,
    Download,
    ExpandLess,
    ExpandMore,
} from "@mui/icons-material";
import {
    ContentLogEntry,
    ContentLogInfo,
    ContentLogSegmentInfo,
} from "@/lib/types";
import { useAuth } from "@/lib/client/useAuth";
import { useGame } from "@/lib/client/useGame";
import { useContentLogList } from "@/lib/client/useContentLogList";
import { useClientLogList } from "@/lib/client/useClientLogList";
import { PersistentPlayPanel } from "@/components/persistent-play-panel";

function contentLogUrl(contentId: number, playId: number, segmentId?: number) {
    const base = `/api/content/${contentId}/play/${playId}/logs`;
    return segmentId != null ? `${base}?segment=${segmentId}` : base;
}

function formatDateTime(date: Date | null) {
    return date ? new Date(date).toLocaleString("ja-JP") : "-";
}

const SEGMENTS_INITIAL_COUNT = 5;

function LogSegmentList({
    contentId,
    playId,
    playStatus,
    segments,
}: {
    contentId: number;
    playId: number;
    playStatus: ContentLogInfo["status"];
    segments: ContentLogSegmentInfo[];
}) {
    const theme = useTheme();
    const [showAll, setShowAll] = useState(false);
    const shown = showAll
        ? segments
        : segments.slice(0, SEGMENTS_INITIAL_COUNT);

    if (segments.length === 0) {
        return (
            <Typography variant="body2" color="textSecondary">
                まだログがありません。
            </Typography>
        );
    }

    return (
        <Stack spacing={1}>
            {shown.map((segment, i) => {
                // WHY: サーバーが落ちると、書いていた区切りは閉じられずに残る。
                // 書いている途中なのは、動いている部屋のいちばん新しい区切りだけ
                const recording =
                    segment.endedAt == null &&
                    playStatus === "ACTIVE" &&
                    i === 0;
                return (
                    <Stack
                        key={segment.id}
                        spacing={1}
                        sx={{
                            p: 1.5,
                            borderRadius: 1,
                            border: `1px solid ${theme.palette.divider}`,
                        }}
                    >
                        <Stack
                            direction="row"
                            spacing={1}
                            sx={{ alignItems: "center", flexWrap: "wrap" }}
                        >
                            <Typography variant="body2">
                                {formatDateTime(segment.startedAt)} 〜{" "}
                                {segment.endedAt
                                    ? formatDateTime(segment.endedAt)
                                    : recording
                                      ? "記録中"
                                      : "-"}
                            </Typography>
                            {segment.crashed && (
                                <Chip
                                    label="エラーで停止"
                                    color="error"
                                    size="small"
                                />
                            )}
                            {!segment.crashed && segment.errorLogged && (
                                <Chip
                                    label="エラーあり"
                                    color="warning"
                                    size="small"
                                />
                            )}
                        </Stack>
                        {segment.deletedAt != null ? (
                            <Typography variant="body2" color="textSecondary">
                                保存期間が過ぎたため、このログは削除されました
                            </Typography>
                        ) : segment.uploadedAt != null ? (
                            <Stack
                                direction="row"
                                spacing={1}
                                sx={{
                                    alignItems: "flex-start",
                                    flexWrap: "wrap",
                                }}
                            >
                                <Button
                                    variant="outlined"
                                    size="small"
                                    href={contentLogUrl(
                                        contentId,
                                        playId,
                                        segment.id,
                                    )}
                                    download={`content_log_play${playId}_${segment.id}.txt`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    sx={{
                                        borderColor:
                                            theme.palette.primary.light,
                                        color: theme.palette.primary.light,
                                    }}
                                    startIcon={<Download fontSize="small" />}
                                >
                                    ダウンロード
                                </Button>
                                {(segment.crashed || segment.errorLogged) && (
                                    <PlayErrorDetails
                                        contentId={contentId}
                                        playId={playId}
                                        segmentId={segment.id}
                                        logDeletedAt={null}
                                    />
                                )}
                            </Stack>
                        ) : (
                            <Typography variant="body2" color="textSecondary">
                                {recording
                                    ? "この区切りが終わると読めるようになります"
                                    : segment.endedAt == null
                                      ? "サーバーが止まったため、この区切りのログは保存できませんでした"
                                      : "この区切りのログは保存できませんでした"}
                            </Typography>
                        )}
                    </Stack>
                );
            })}
            {segments.length > SEGMENTS_INITIAL_COUNT && (
                <Button
                    startIcon={showAll ? <ExpandLess /> : <ExpandMore />}
                    size="small"
                    onClick={() => setShowAll((prev) => !prev)}
                    sx={{
                        alignSelf: "flex-start",
                        color: theme.palette.primary.light,
                    }}
                >
                    {showAll
                        ? "新しい区切りだけ表示"
                        : `すべての区切りを表示 (${segments.length} 件)`}
                </Button>
            )}
        </Stack>
    );
}

function PlayErrorDetails({
    contentId,
    playId,
    segmentId,
    logDeletedAt,
}: {
    contentId: number;
    playId: number;
    segmentId?: number;
    logDeletedAt: Date | null;
}) {
    const theme = useTheme();
    const [expanded, setExpanded] = useState(false);
    const [loading, setLoading] = useState(false);
    const [entries, setEntries] = useState<ContentLogEntry[] | null>(null);
    const [fetchError, setFetchError] = useState<string>();

    if (logDeletedAt != null) {
        return null;
    }

    async function handleToggle() {
        if (!expanded && entries === null && !loading) {
            setLoading(true);
            // clientLog のように useSWRMutation を使った方がシンプル。
            // 優先度低いためそのままにしている。治すならいつか治す。
            try {
                const res = await fetch(
                    `${contentLogUrl(contentId, playId, segmentId)}${segmentId != null ? "&" : "?"}filter=error&format=json`,
                );
                if (res.status === 404) {
                    setEntries([]);
                } else if (!res.ok) {
                    throw new Error(res.statusText);
                } else {
                    const text = await res.text();
                    const parsed = text
                        .split("\n")
                        .filter((l) => l.trim())
                        .map((l) => JSON.parse(l) as ContentLogEntry);
                    setEntries(parsed);
                }
            } catch {
                setFetchError("エラーログの取得に失敗しました。");
            } finally {
                setLoading(false);
            }
        }
        setExpanded((prev) => !prev);
    }

    return (
        <Box>
            <Button
                startIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                variant="outlined"
                size="small"
                onClick={handleToggle}
                sx={{
                    borderColor: theme.palette.warning.dark,
                    color: theme.palette.warning.dark,
                }}
            >
                {expanded ? "エラーログを隠す" : "エラーログを表示"}
            </Button>
            {expanded && (
                <Box sx={{ mt: 1 }}>
                    {loading && <CircularProgress size={20} />}
                    {fetchError && (
                        <Alert
                            severity="error"
                            variant="outlined"
                            sx={{ mb: 1 }}
                        >
                            {fetchError}
                        </Alert>
                    )}
                    {entries != null && entries.length === 0 && (
                        <Typography variant="body2" color="textSecondary">
                            エラーログはありません。
                        </Typography>
                    )}
                    {entries?.map((entry, i) => (
                        <Box key={i} sx={{ mb: 2 }}>
                            <Typography
                                variant="caption"
                                color="textSecondary"
                                sx={{
                                    display: "block",
                                }}
                            >
                                {new Date(entry.timestamp).toLocaleString(
                                    "ja-JP",
                                )}
                            </Typography>
                            <Box
                                component="pre"
                                sx={{
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                    m: 0,
                                    p: 1,
                                    bgcolor: theme.palette.background.default,
                                    borderRadius: 1,
                                    fontSize: "0.8rem",
                                    fontFamily: "monospace",
                                }}
                            >
                                {entry.message}
                            </Box>
                        </Box>
                    ))}
                </Box>
            )}
        </Box>
    );
}

function ClientLogDetails({
    contentId,
    playId,
    logDeletedAt,
}: {
    contentId: number;
    playId: number;
    logDeletedAt: Date | null;
}) {
    const theme = useTheme();
    const [expanded, setExpanded] = useState(false);
    const { isLoading, list, error, trigger } = useClientLogList(
        contentId,
        playId,
    );

    if (logDeletedAt != null) {
        return (
            <Typography variant="body2" color="textSecondary">
                保存期間が過ぎたため、ログデータは削除されました
            </Typography>
        );
    }

    function handleClick() {
        if (!expanded) {
            trigger();
        }
        setExpanded((prev) => !prev);
    }

    return (
        <Box>
            <Button
                startIcon={expanded ? <ExpandLess /> : <ExpandMore />}
                variant="outlined"
                size="small"
                onClick={handleClick}
                sx={{
                    borderColor: theme.palette.warning.dark,
                    color: theme.palette.warning.dark,
                }}
            >
                {expanded
                    ? "プレイヤーから報告されたログを隠す"
                    : "プレイヤーから報告されたログを表示"}
            </Button>
            {expanded && (
                <Box sx={{ mt: 1 }}>
                    {isLoading && <CircularProgress size={20} />}
                    {error && (
                        <Alert severity="error" sx={{ mb: 1 }}>
                            {error}
                        </Alert>
                    )}
                    {list?.map((submission) => (
                        <Box
                            key={submission.id}
                            sx={{
                                mb: 2,
                                p: 1,
                                borderRadius: 1,
                                bgcolor: theme.palette.background.default,
                            }}
                        >
                            <Stack
                                direction="row"
                                spacing={1}
                                sx={{
                                    mb: 0.5,
                                    alignItems: "center",
                                }}
                            >
                                {submission.reporter?.image && (
                                    <Avatar
                                        src={submission.reporter.image}
                                        sx={{
                                            width: 20,
                                            height: 20,
                                            fontSize: "0.7rem",
                                        }}
                                    />
                                )}
                                <Typography
                                    variant="caption"
                                    color="textSecondary"
                                >
                                    {submission.reporter?.name ?? "ゲスト"} —
                                    送信{" "}
                                    {new Date(
                                        submission.submittedAt,
                                    ).toLocaleString("ja-JP")}
                                </Typography>
                            </Stack>
                            {submission.comments.length > 0 && (
                                <Box sx={{ mb: 1 }}>
                                    <Typography
                                        variant="caption"
                                        color="textSecondary"
                                        sx={{
                                            display: "block",
                                        }}
                                    >
                                        コメント
                                    </Typography>
                                    <Box
                                        component="pre"
                                        sx={{
                                            whiteSpace: "pre-wrap",
                                            wordBreak: "break-word",
                                            m: 0,
                                            p: 1,
                                            bgcolor:
                                                theme.palette.background.paper,
                                            borderRadius: 1,
                                            fontSize: "0.8rem",
                                        }}
                                    >
                                        {submission.comments.join("\n---\n")}
                                    </Box>
                                </Box>
                            )}
                            {submission.entries.length === 0 ? (
                                <Typography
                                    variant="body2"
                                    color="textSecondary"
                                >
                                    出力されたログがありません。
                                </Typography>
                            ) : (
                                <Box
                                    component="pre"
                                    sx={{
                                        bgcolor: theme.palette.background.paper,
                                        borderRadius: 1,
                                        p: 1,
                                    }}
                                >
                                    {submission.entries.map((entry, i) => {
                                        if (
                                            entry.type === "truncation_marker"
                                        ) {
                                            return (
                                                <Typography
                                                    key={i}
                                                    variant="caption"
                                                    align="center"
                                                    color="textSecondary"
                                                    sx={{
                                                        display: "block",
                                                        fontSize: "0.75rem",
                                                        fontStyle: "italic",
                                                    }}
                                                >
                                                    ※
                                                    以前のログは上限超過により省略されました
                                                </Typography>
                                            );
                                        }
                                        return (
                                            <Stack
                                                key={i}
                                                direction="row"
                                                spacing={1}
                                            >
                                                <Typography
                                                    variant="caption"
                                                    sx={{
                                                        fontSize: "0.75rem",
                                                        fontFamily: "monospace",
                                                        color:
                                                            entry.level ===
                                                            "error"
                                                                ? theme.palette
                                                                      .error
                                                                      .light
                                                                : entry.level ===
                                                                    "warn"
                                                                  ? theme
                                                                        .palette
                                                                        .warning
                                                                        .light
                                                                  : theme
                                                                        .palette
                                                                        .text
                                                                        .secondary,
                                                    }}
                                                >
                                                    [{entry.level.padEnd(5)}]
                                                </Typography>
                                                <Typography
                                                    sx={{
                                                        fontSize: "0.75rem",
                                                        fontFamily: "monospace",
                                                    }}
                                                >
                                                    {new Date(
                                                        entry.timestamp,
                                                    ).toLocaleString("ja-JP")}
                                                </Typography>
                                                <Typography
                                                    component="pre"
                                                    sx={{
                                                        whiteSpace: "pre-wrap",
                                                        wordBreak: "break-word",
                                                        fontSize: "0.75rem",
                                                        fontFamily: "monospace",
                                                    }}
                                                >
                                                    {entry.message}
                                                </Typography>
                                            </Stack>
                                        );
                                    })}
                                </Box>
                            )}
                        </Box>
                    ))}
                </Box>
            )}
        </Box>
    );
}

function ContentLogCard({ info }: { info: ContentLogInfo }) {
    const theme = useTheme();
    const segments = info.segments;
    const crashed = segments ? segments.some((s) => s.crashed) : info.crashed;
    const errorLogged = segments
        ? segments.some((s) => s.errorLogged)
        : info.errorLogged;
    const hasError = crashed || errorLogged;

    return (
        <Box
            id={`play-${info.playId}`}
            sx={{
                borderRadius: 1,
                p: 2,
                backgroundColor: theme.palette.background.paper,
            }}
        >
            <Stack spacing={1}>
                <Stack
                    direction="row"
                    spacing={1}
                    sx={{
                        alignItems: "center",
                        flexWrap: "wrap",
                    }}
                >
                    <Typography
                        variant="subtitle1"
                        sx={{
                            fontWeight: "bold",
                        }}
                    >
                        {info.name}
                    </Typography>
                    {segments && info.status === "ACTIVE" && (
                        <Chip label="動作中" color="success" size="small" />
                    )}
                    {segments && info.status === "PAUSED" && (
                        <Chip label="停止中" color="warning" size="small" />
                    )}
                    {crashed && (
                        <Chip
                            label={segments ? "エラーで停止" : "強制終了"}
                            color="error"
                            size="small"
                        />
                    )}
                    {!crashed && errorLogged && (
                        <Chip label="エラーあり" color="warning" size="small" />
                    )}
                    {!hasError && (
                        <Chip
                            label="エラーなし"
                            size="small"
                            variant="outlined"
                        />
                    )}
                    {info.clientLogCount > 0 && (
                        <Chip
                            label={`プレイヤーから報告されたログ ${info.clientLogCount} 件`}
                            color="info"
                            size="small"
                            variant="outlined"
                        />
                    )}
                </Stack>

                <Stack
                    direction="row"
                    spacing={1}
                    sx={{
                        alignItems: "center",
                    }}
                >
                    {info.gameMaster.iconURL && (
                        <Avatar
                            src={info.gameMaster.iconURL}
                            sx={{ width: 20, height: 20 }}
                        />
                    )}
                    <Typography variant="body2" color="textSecondary">
                        {info.gameMaster.name}
                    </Typography>
                </Stack>

                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                    <Typography variant="body2" color="textSecondary">
                        開始: {new Date(info.createdAt).toLocaleString("ja-JP")}
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                        終了:{" "}
                        {info.endedAt
                            ? new Date(info.endedAt).toLocaleString("ja-JP")
                            : "-"}
                    </Typography>
                </Stack>

                {hasError && !segments && (
                    <PlayErrorDetails
                        contentId={info.contentId}
                        playId={info.playId}
                        logDeletedAt={info.logDeletedAt}
                    />
                )}
                {info.clientLogCount > 0 && (
                    <ClientLogDetails
                        contentId={info.contentId}
                        playId={info.playId}
                        logDeletedAt={info.logDeletedAt}
                    />
                )}

                {segments ? (
                    <LogSegmentList
                        contentId={info.contentId}
                        playId={info.playId}
                        playStatus={info.status}
                        segments={segments}
                    />
                ) : info.logDeletedAt != null ? (
                    <Typography variant="body2" color="textSecondary">
                        保存期間が過ぎたため、プレイヤーから報告されたログは削除されました
                    </Typography>
                ) : info.logUploadedAt ? (
                    <Button
                        variant="outlined"
                        size="small"
                        href={`/api/content/${info.contentId}/play/${info.playId}/logs`}
                        download={`content_log_play${info.playId}.txt`}
                        target="_blank"
                        rel="noopener noreferrer"
                        sx={{
                            alignSelf: "flex-start",
                            borderColor: theme.palette.primary.light,
                            color: theme.palette.primary.light,
                        }}
                        startIcon={<Download fontSize="small" />}
                    >
                        全てのログをダウンロード
                    </Button>
                ) : (
                    <Typography variant="body2" color="textSecondary">
                        ログ準備中 (しばらくお待ち下さい)
                    </Typography>
                )}
            </Stack>
        </Box>
    );
}

export default function ContentLogs() {
    const { id } = useParams<{ id: string }>();
    const theme = useTheme();
    const [user] = useAuth();
    const {
        isLoading: isGameLoading,
        gameInfo,
        error: gameError,
    } = useGame(id);
    const {
        isLoading: isContentLogsLoading,
        list,
        page,
        setPage,
        isEmpty,
        isEnd,
        error: contentLogsError,
    } = useContentLogList(id);

    const isPublisher = useMemo(() => {
        if (!user || user.authType !== "oauth" || !gameInfo) {
            return false;
        }
        return user.id === gameInfo.publisher.id;
    }, [user, gameInfo]);

    function handleClickMore() {
        setPage(page + 1);
    }

    if (isGameLoading) {
        return (
            <Container maxWidth="md" sx={{ py: 2 }}>
                <Skeleton variant="rectangular" height={240} />
            </Container>
        );
    }

    if (gameError || !gameInfo) {
        return (
            <Container maxWidth="md" sx={{ py: 2 }}>
                <Alert severity="error" variant="outlined">
                    {gameError ?? "読み込みに失敗しました。"}
                </Alert>
            </Container>
        );
    }

    if (!isPublisher) {
        return (
            <Container maxWidth="md" sx={{ py: 2 }}>
                <Alert severity="error" variant="outlined">
                    このページへのアクセス権がありません。
                </Alert>
            </Container>
        );
    }

    return (
        <Container maxWidth="md" sx={{ py: 2 }}>
            <Stack
                spacing={1}
                direction="row"
                sx={{
                    alignItems: "center",
                    justifyContent: "center",
                }}
            >
                <Button
                    component={Link}
                    href={`/game/${id}`}
                    variant="text"
                    size="large"
                    startIcon={<ArrowBack fontSize="large" />}
                    sx={{ flex: 1, justifyContent: "start" }}
                />
                <Avatar
                    variant="square"
                    src={gameInfo.iconURL}
                    sx={{ width: 60, height: 60 }}
                />
                <Typography variant="h5" component="h1" gutterBottom>
                    {gameInfo.title} - ログ一覧
                </Typography>
                <Box sx={{ flex: 1 }} />
            </Stack>
            {gameInfo.persistent && (
                <Box sx={{ my: 2 }}>
                    <PersistentPlayPanel
                        gameId={gameInfo.id}
                        gameTitle={gameInfo.title}
                    />
                </Box>
            )}
            <Typography variant="body2" color="textSecondary" sx={{ my: 1 }}>
                {gameInfo.persistent
                    ? "部屋のログは、一定の期間ごとと、部屋が止まったときに区切って保存します。区切りが終わったログから読めます。(反映には若干時間がかかります)"
                    : "終了した部屋のログのみ表示されます。(反映には若干時間がかかります)"}
            </Typography>
            {isContentLogsLoading ? (
                <Stack spacing={2}>
                    <Skeleton variant="rectangular" height={120} />
                    <Skeleton variant="rectangular" height={120} />
                </Stack>
            ) : contentLogsError ? (
                <Alert severity="error" variant="outlined" sx={{ mb: 2 }}>
                    {contentLogsError}
                </Alert>
            ) : !list || isEmpty ? (
                <Typography color="textSecondary">
                    まだログがありません。
                </Typography>
            ) : (
                <Stack spacing={2}>
                    {list.flat().map((info) => (
                        <ContentLogCard key={info.playId} info={info} />
                    ))}

                    {!isEnd && (
                        <Button
                            startIcon={<ExpandMore />}
                            onClick={handleClickMore}
                            sx={{
                                backgroundColor: theme.palette.background.paper,
                                borderColor: theme.palette.primary.light,
                                color: theme.palette.primary.light,
                            }}
                            size="large"
                        >
                            もっと読む
                        </Button>
                    )}
                </Stack>
            )}
        </Container>
    );
}
