"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useSWRConfig } from "swr";
import { format } from "date-fns";
import {
    Alert,
    Box,
    Button,
    Card,
    CardContent,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    FormControlLabel,
    Skeleton,
    Stack,
    Switch,
    TextField,
    Typography,
    useTheme,
} from "@mui/material";
import {
    DeleteForever,
    MeetingRoom,
    Pause,
    PlayArrow,
    RestartAlt,
} from "@mui/icons-material";
import { PersistentPauseReason, PersistentPlayDetail } from "@/lib/types";
import { verticalButtonSx } from "@/lib/client/theme";
import {
    persistentPlayKey,
    usePersistentPlay,
} from "@/lib/client/usePersistentPlay";
import {
    deletePersistentPlay,
    PersistentPlayActionResponse,
    restartPersistentPlay,
    resumePersistentPlay,
    startPersistentPlay,
    stopPersistentPlay,
} from "@/lib/server/persistent-play-action";

function formatDate(date?: Date): string {
    if (!date) return "--";
    try {
        return format(new Date(date), "yyyy/MM/dd HH:mm");
    } catch {
        return "--";
    }
}

function pauseReasonMessage(reason?: PersistentPauseReason): string {
    switch (reason) {
        case "OWNER":
            return "投稿者が止めました。";
        case "MAINTENANCE":
            return "サービスのメンテナンスのため止めています。メンテナンスが終わると自動で再開します。";
        case "GAME_ERROR":
            return "ゲームでエラーが起きたか、メモリを使いすぎたため止まりました。";
        case "STALLED":
            return "ゲームの進み具合が一定時間保存されなかったため止めました。";
        case "STORAGE_DOWN":
        case "RUNNER_DOWN":
            return "サービスの不具合で止まりました。自動で再開します。";
        case "RESUME_FAILED":
            return "自動で再開できなかったため、止めたままにしています。";
        default:
            return "止まっています。";
    }
}

function errorMessage(
    res: Extract<PersistentPlayActionResponse, { ok: false }>,
): string {
    switch (res.reason) {
        case "Drain":
            return "現在臨時メンテナンス中のため、操作できません。1時間ほど時間をおいてください。";
        case "Forbidden":
            return "このゲームを管理する権限がありません。サインインし直してください。";
        case "NotFound":
            return "ゲームまたは部屋が見つかりませんでした。画面を更新してください。";
        case "AlreadyExists":
        case "NotActive":
        case "NotPaused":
            return "ゲームの状態が変わっていたため、操作できませんでした。今の状態を確かめてから、もう一度操作してください。";
        case "Busy":
            return "ほかの操作を受け付けている途中です。しばらくしてから、もう一度操作してください。";
        case "NoSavedState":
            return "止めたところから再開するためのデータが見つかりませんでした。最初からやり直してください。";
        case "InvalidParams":
            return "内部エラーが発生しました。入力内容を確認してもう一度操作してください。";
        case "InternalError":
        default:
            return "予期しないエラーが発生しました。時間をおいてリトライしてください。";
    }
}

type DialogType = "start" | "restart" | "stop" | "delete";

export function PersistentPlayPanel({
    gameId,
    gameTitle,
}: {
    gameId: number;
    gameTitle: string;
}) {
    const theme = useTheme();
    const { mutate: globalMutate } = useSWRConfig();
    const { isLoading, play, error, mutate } = usePersistentPlay(gameId, true);
    const [dialog, setDialog] = useState<DialogType>();
    const [actionError, setActionError] = useState<string>();
    const [isPending, startTransition] = useTransition();

    function run(action: () => Promise<PersistentPlayActionResponse>) {
        setActionError(undefined);
        startTransition(async () => {
            const res = await action();
            if (res.ok) {
                setDialog(undefined);
            } else {
                setActionError(errorMessage(res));
            }
            await Promise.all([mutate(), globalMutate(`/api/game/${gameId}`)]);
        });
    }

    function openDialog(type: DialogType) {
        setActionError(undefined);
        setDialog(type);
    }

    function closeDialog() {
        if (!isPending) {
            setDialog(undefined);
            setActionError(undefined);
        }
    }

    if (isLoading) {
        return <Skeleton variant="rectangular" height={160} />;
    }
    if (error) {
        return (
            <Alert severity="error" variant="outlined">
                {error}
            </Alert>
        );
    }

    return (
        <Card>
            <CardContent>
                <Stack spacing={2}>
                    <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: "center" }}
                    >
                        <Typography variant="h6" component="h2">
                            部屋の管理
                        </Typography>
                        {play?.status === "ACTIVE" ? (
                            <Chip label="動作中" color="success" size="small" />
                        ) : play?.status === "PAUSED" ? (
                            <Chip label="停止中" color="warning" size="small" />
                        ) : (
                            <Chip label="未起動" size="small" />
                        )}
                    </Stack>
                    {play ? (
                        <PlayDetail play={play} />
                    ) : (
                        <Typography variant="body2" color="textSecondary">
                            ゲームはまだ動いていません。始めると最新のバージョンを最初から動かし、ゲームのページから参加できるようになります。
                        </Typography>
                    )}
                    {play?.outdated && (
                        <Alert severity="info" variant="outlined">
                            最新ではないバージョンで動いています。最新のバージョンにするには、最初からやり直してください。
                        </Alert>
                    )}
                    {actionError && !dialog && (
                        <Alert severity="error" variant="outlined">
                            {actionError}
                        </Alert>
                    )}
                    <Box
                        sx={{
                            display: { xs: "grid", md: "flex" },
                            gridTemplateColumns: {
                                xs: "1fr",
                                sm: "repeat(2, 1fr)",
                            },
                            alignItems: { md: "center" },
                            gap: 1,
                            ...verticalButtonSx,
                        }}
                    >
                        {!play && (
                            <Button
                                startIcon={<PlayArrow />}
                                variant="contained"
                                onClick={() => openDialog("start")}
                            >
                                始める
                            </Button>
                        )}
                        {play?.status === "ACTIVE" && (
                            <>
                                <Button
                                    startIcon={<MeetingRoom />}
                                    variant="outlined"
                                    component={Link}
                                    href={`/play/${play.id}`}
                                    sx={{
                                        borderColor:
                                            theme.palette.primary.light,
                                        color: theme.palette.primary.light,
                                    }}
                                >
                                    参加する
                                </Button>
                                <Button
                                    startIcon={<Pause />}
                                    variant="outlined"
                                    color="inherit"
                                    onClick={() => openDialog("stop")}
                                >
                                    止める
                                </Button>
                            </>
                        )}
                        {play?.status === "PAUSED" && (
                            <Button
                                startIcon={<PlayArrow />}
                                variant="contained"
                                loading={isPending && !dialog}
                                disabled={isPending}
                                onClick={() =>
                                    run(() =>
                                        resumePersistentPlay({
                                            playId: play.id,
                                        }),
                                    )
                                }
                            >
                                再開する
                            </Button>
                        )}
                        {play && (
                            <Button
                                startIcon={<RestartAlt />}
                                variant="outlined"
                                color="inherit"
                                disabled={isPending}
                                onClick={() => openDialog("restart")}
                            >
                                最初からやり直す
                            </Button>
                        )}
                        {play?.status === "PAUSED" && (
                            <Button
                                startIcon={<DeleteForever />}
                                variant="outlined"
                                color="error"
                                disabled={isPending}
                                onClick={() => openDialog("delete")}
                            >
                                保存データを消す
                            </Button>
                        )}
                    </Box>
                </Stack>
            </CardContent>
            <StartDialog
                key={`${dialog}-${play?.id}`}
                open={dialog === "start" || dialog === "restart"}
                restart={dialog === "restart"}
                gameTitle={gameTitle}
                current={play}
                isPending={isPending}
                error={actionError}
                onClose={closeDialog}
                onSubmit={(form) =>
                    run(() =>
                        dialog === "restart"
                            ? restartPersistentPlay({ gameId, ...form })
                            : startPersistentPlay({ gameId, ...form }),
                    )
                }
            />
            <ConfirmDialog
                open={dialog === "stop"}
                title="ゲームを止めますか？"
                description="参加している人は切断されます。止めたところから、あとで再開できます。"
                submitLabel="止める"
                isPending={isPending}
                error={actionError}
                onClose={closeDialog}
                onSubmit={() =>
                    play && run(() => stopPersistentPlay({ playId: play.id }))
                }
            />
            <ConfirmDialog
                open={dialog === "delete"}
                title="保存データを消しますか？"
                description="止めたところから再開するためのデータを消し、この部屋を終了します。消したあとは再開できず、この部屋の成績も残りません。"
                submitLabel="消す"
                danger
                isPending={isPending}
                error={actionError}
                onClose={closeDialog}
                onSubmit={() =>
                    play && run(() => deletePersistentPlay({ playId: play.id }))
                }
            />
        </Card>
    );
}

function PlayDetail({ play }: { play: PersistentPlayDetail }) {
    return (
        <Stack spacing={1}>
            <Stack
                direction={{ xs: "column", sm: "row" }}
                sx={{ columnGap: 2, rowGap: 0.5 }}
            >
                <Stack direction="row" spacing={1}>
                    <Typography variant="body2" color="textSecondary">
                        部屋名
                    </Typography>
                    <Typography variant="body2">{play.playName}</Typography>
                </Stack>
                <Stack direction="row" spacing={1}>
                    <Typography variant="body2" color="textSecondary">
                        開始
                    </Typography>
                    <Typography variant="body2">
                        {formatDate(play.createdAt)}
                    </Typography>
                </Stack>
                {play.status === "PAUSED" && (
                    <Stack direction="row" spacing={1}>
                        <Typography variant="body2" color="textSecondary">
                            停止
                        </Typography>
                        <Typography variant="body2">
                            {formatDate(play.pausedAt)}
                        </Typography>
                    </Stack>
                )}
            </Stack>
            {play.status === "PAUSED" && (
                <Alert severity="warning" variant="outlined">
                    {pauseReasonMessage(play.pauseReason)}
                    再開すると、止めたところから続きを動かします。
                </Alert>
            )}
        </Stack>
    );
}

function StartDialog({
    open,
    restart,
    gameTitle,
    current,
    isPending,
    error,
    onClose,
    onSubmit,
}: {
    open: boolean;
    restart: boolean;
    gameTitle: string;
    current?: PersistentPlayDetail;
    isPending: boolean;
    error?: string;
    onClose: () => void;
    onSubmit: (form: {
        playName: string;
        requireSignIn: boolean;
        chatEnabled: boolean;
    }) => void;
}) {
    const [playName, setPlayName] = useState(current?.playName ?? "");
    const [requireSignIn, setRequireSignIn] = useState(
        current?.requireSignIn ?? false,
    );
    const [chatEnabled, setChatEnabled] = useState(
        current?.chatEnabled ?? false,
    );

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
            <DialogTitle>
                {restart ? "最初からやり直しますか？" : "ゲームを始める"}
            </DialogTitle>
            <DialogContent>
                <Stack spacing={2} sx={{ mt: 1 }}>
                    {restart && (
                        <DialogContentText>
                            今の部屋を終了し、最新のバージョンで最初から動かします。ここまでの進み具合は引き継がれません。参加している人は切断されます。
                        </DialogContentText>
                    )}
                    <TextField
                        label="部屋名"
                        placeholder={gameTitle}
                        value={playName}
                        onChange={(event) => setPlayName(event.target.value)}
                        fullWidth
                        slotProps={{
                            htmlInput: {
                                maxLength: 100,
                            },
                        }}
                        helperText="最大 100 文字。空のときはゲームのタイトルを使います"
                    />
                    <Stack spacing={0.5}>
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={requireSignIn}
                                    onChange={(event) =>
                                        setRequireSignIn(event.target.checked)
                                    }
                                />
                            }
                            label="ゲスト参加を禁止"
                        />
                        <Typography variant="body2" color="textSecondary">
                            有効にすると、サインインしたユーザーのみ参加でき、ユーザー名が固定で表示されます。
                        </Typography>
                    </Stack>
                    <Stack spacing={0.5}>
                        <FormControlLabel
                            control={
                                <Switch
                                    checked={chatEnabled}
                                    onChange={(event) =>
                                        setChatEnabled(event.target.checked)
                                    }
                                />
                            }
                            label="部屋チャットを有効にする"
                        />
                        <Typography variant="body2" color="textSecondary">
                            有効にすると、部屋にいる人同士でコメントをやりとりできます。
                        </Typography>
                    </Stack>
                    {error && (
                        <Alert variant="outlined" severity="error">
                            {error}
                        </Alert>
                    )}
                </Stack>
                <DialogActions>
                    <Button
                        startIcon={restart ? <RestartAlt /> : <PlayArrow />}
                        variant="contained"
                        loading={isPending}
                        disabled={isPending}
                        onClick={() =>
                            onSubmit({ playName, requireSignIn, chatEnabled })
                        }
                    >
                        {restart ? "やり直す" : "始める"}
                    </Button>
                    <Button
                        variant="outlined"
                        color="inherit"
                        disabled={isPending}
                        onClick={onClose}
                    >
                        キャンセル
                    </Button>
                </DialogActions>
            </DialogContent>
        </Dialog>
    );
}

function ConfirmDialog({
    open,
    title,
    description,
    submitLabel,
    danger,
    isPending,
    error,
    onClose,
    onSubmit,
}: {
    open: boolean;
    title: string;
    description: string;
    submitLabel: string;
    danger?: boolean;
    isPending: boolean;
    error?: string;
    onClose: () => void;
    onSubmit: () => void;
}) {
    return (
        <Dialog open={open} onClose={onClose}>
            <DialogTitle>{title}</DialogTitle>
            <DialogContent>
                <DialogContentText>{description}</DialogContentText>
                {error && (
                    <Alert variant="outlined" severity="error" sx={{ mt: 1 }}>
                        {error}
                    </Alert>
                )}
                <DialogActions>
                    <Button
                        variant="contained"
                        color={danger ? "error" : "primary"}
                        loading={isPending}
                        disabled={isPending}
                        onClick={onSubmit}
                    >
                        {submitLabel}
                    </Button>
                    <Button
                        variant="outlined"
                        color="inherit"
                        disabled={isPending}
                        onClick={onClose}
                    >
                        キャンセル
                    </Button>
                </DialogActions>
            </DialogContent>
        </Dialog>
    );
}
