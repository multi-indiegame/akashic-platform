"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { format } from "date-fns";
import {
    Box,
    Button,
    ButtonBase,
    Card,
    CardContent,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TableSortLabel,
    Typography,
    useTheme,
} from "@mui/material";
import { ExpandMore, Timeline, VisibilityOff } from "@mui/icons-material";
import {
    SnapshotScore,
    SnapshotScorePlayer,
    SnapshotScoreResponse,
    SnapshotScoreValue,
} from "@/lib/types";
import { UserInline } from "./user-inline";
import {
    ScoreEntryMenu,
    StatsModerationProvider,
    useStatsModerationContext,
} from "./stats-moderation";

const PLAYERS_INITIAL_COUNT = 20;
const numberFormat = new Intl.NumberFormat("ja-JP");

const fetcher = async (url: string) => {
    const res = (await (await fetch(url)).json()) as SnapshotScoreResponse;
    if (!res.ok) {
        throw new Error(res.reason);
    }
    return res.data.score;
};

function formatValue(value: SnapshotScoreValue | undefined) {
    if (value == null) {
        return "—";
    }
    if (typeof value === "number") {
        return numberFormat.format(value);
    }
    if (typeof value === "boolean") {
        return value ? "✓" : "—";
    }
    return value;
}

function compareValue(a: SnapshotScoreValue, b: SnapshotScoreValue) {
    if (typeof a === "number" && typeof b === "number") {
        return a - b;
    }
    if (typeof a === "boolean" && typeof b === "boolean") {
        return Number(a) - Number(b);
    }
    return String(a).localeCompare(String(b), "ja");
}

/**
 * 常時起動型のゲームが申告した最新の成績。ゲームのページに出す
 */
export function SnapshotScorePanel({
    gameId,
    title,
}: {
    gameId: number;
    title: string;
}) {
    const { data: score } = useSWR(
        `/api/game/${gameId}/snapshot-score`,
        fetcher,
        { refreshInterval: 30000 },
    );
    if (!score || (score.play.length === 0 && score.players.length === 0)) {
        return null;
    }
    return (
        <Box id="snapshot" sx={{ mt: 3 }}>
            <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: "center", mb: 2 }}
            >
                <Timeline fontSize="large" />
                <Typography variant="h5" component="h2">
                    いまの記録
                </Typography>
            </Stack>
            <Card>
                <CardContent>
                    <Stack spacing={2}>
                        <Typography variant="body2" color="textSecondary">
                            {score.status === "PAUSED"
                                ? "ゲームを止めた時点の記録です。"
                                : "ゲームから届いた最新の記録です。"}
                            更新:{" "}
                            {format(
                                new Date(score.updatedAt),
                                "yyyy/MM/dd HH:mm",
                            )}
                        </Typography>
                        {score.play.length > 0 && (
                            <PlayRecord entries={score.play} />
                        )}
                        {score.players.length > 0 && (
                            <StatsModerationProvider
                                gameId={gameId}
                                title={title}
                                tokens={score.players
                                    .map((player) => player.subject)
                                    .sort()}
                                source="snapshot"
                            >
                                <PlayerTable players={score.players} />
                            </StatsModerationProvider>
                        )}
                    </Stack>
                </CardContent>
            </Card>
        </Box>
    );
}

function PlayRecord({ entries }: { entries: SnapshotScore["play"] }) {
    return (
        <Stack spacing={1}>
            <Typography variant="subtitle1">ゲーム全体</Typography>
            <Box
                sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    columnGap: 3,
                    rowGap: 1,
                }}
            >
                {entries.map((entry) => (
                    <Box key={entry.key}>
                        <Typography
                            variant="caption"
                            color="textSecondary"
                            component="div"
                        >
                            {entry.key}
                        </Typography>
                        <Typography
                            variant="body1"
                            sx={{ fontVariantNumeric: "tabular-nums" }}
                        >
                            {formatValue(entry.value)}
                        </Typography>
                    </Box>
                ))}
            </Box>
        </Stack>
    );
}

function PlayerTable({ players }: { players: SnapshotScore["players"] }) {
    const theme = useTheme();
    const keys = useMemo(
        () =>
            [
                ...new Set(players.flatMap((p) => p.values.map((v) => v.key))),
            ].sort(),
        [players],
    );
    const [sortKey, setSortKey] = useState<string | undefined>(keys[0]);
    const [ascending, setAscending] = useState(false);
    const [showAll, setShowAll] = useState(false);

    const rows = useMemo(() => {
        const withMap = players.map((player) => ({
            player,
            values: new Map(player.values.map((v) => [v.key, v.value])),
        }));
        if (!sortKey) {
            return withMap;
        }
        return [...withMap].sort((a, b) => {
            const va = a.values.get(sortKey);
            const vb = b.values.get(sortKey);
            // 値がない人は、並べる向きによらず下にまとめる
            if (va == null || vb == null) {
                return Number(va == null) - Number(vb == null);
            }
            const diff = compareValue(va, vb);
            return ascending ? diff : -diff;
        });
    }, [players, sortKey, ascending]);
    const shown = showAll ? rows : rows.slice(0, PLAYERS_INITIAL_COUNT);

    function handleSort(key: string) {
        if (key === sortKey) {
            setAscending((prev) => !prev);
        } else {
            setSortKey(key);
            setAscending(false);
        }
    }

    return (
        <Stack spacing={1}>
            <Typography variant="subtitle1">プレイヤー</Typography>
            <TableContainer>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell>名前</TableCell>
                            {keys.map((key) => (
                                <TableCell key={key} align="right">
                                    <TableSortLabel
                                        active={key === sortKey}
                                        direction={
                                            key === sortKey && ascending
                                                ? "asc"
                                                : "desc"
                                        }
                                        onClick={() => handleSort(key)}
                                    >
                                        {key}
                                    </TableSortLabel>
                                </TableCell>
                            ))}
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {shown.map(({ player, values }) => (
                            <PlayerRow
                                key={player.subject}
                                player={player}
                                values={values}
                                keys={keys}
                            />
                        ))}
                    </TableBody>
                </Table>
            </TableContainer>
            {rows.length > PLAYERS_INITIAL_COUNT && !showAll && (
                <Button
                    startIcon={<ExpandMore />}
                    size="small"
                    onClick={() => setShowAll(true)}
                    sx={{
                        alignSelf: "flex-start",
                        color: theme.palette.primary.light,
                    }}
                >
                    すべて表示 ({rows.length} 人)
                </Button>
            )}
            <Typography variant="caption" color="textSecondary">
                名前で参加したプレイヤーの記録だけを表示しています。
            </Typography>
        </Stack>
    );
}

/**
 * WHY: 並べ替えた位置は他の人の画面と同じにしておきたいので、ミュートした人の
 * 行も詰めずに残し、名前と記録だけを伏せる。
 */
function PlayerRow({
    player,
    values,
    keys,
}: {
    player: SnapshotScorePlayer;
    values: Map<string, SnapshotScoreValue>;
    keys: string[];
}) {
    const moderation = useStatsModerationContext();
    const [revealed, setRevealed] = useState(false);
    const muted = moderation?.isMuted(player) ?? false;

    if (muted && !revealed) {
        return (
            <TableRow>
                <TableCell colSpan={keys.length + 1}>
                    <ButtonBase
                        onClick={() => setRevealed(true)}
                        sx={{ borderRadius: 1, px: 0.5 }}
                    >
                        <Stack
                            direction="row"
                            spacing={0.75}
                            sx={{ alignItems: "center" }}
                        >
                            <VisibilityOff
                                fontSize="inherit"
                                color="disabled"
                            />
                            <Typography variant="caption" color="textSecondary">
                                ミュート中の人です（クリックで表示）
                            </Typography>
                        </Stack>
                    </ButtonBase>
                </TableCell>
            </TableRow>
        );
    }

    return (
        <TableRow sx={muted ? { opacity: 0.6 } : undefined}>
            <TableCell>
                <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{ alignItems: "center" }}
                >
                    <Box sx={{ minWidth: 0 }}>
                        <UserInline
                            user={{
                                id: player.userId,
                                name: player.name,
                                image: player.iconURL,
                            }}
                            avatarSize={20}
                        />
                        {muted && (
                            <ButtonBase
                                onClick={() => setRevealed(false)}
                                sx={{ display: "block" }}
                            >
                                <Typography
                                    variant="caption"
                                    color="textSecondary"
                                >
                                    ミュート中の人を表示しています（クリックで隠す）
                                </Typography>
                            </ButtonBase>
                        )}
                    </Box>
                    {moderation && (
                        <ScoreEntryMenu
                            entry={player}
                            moderation={moderation}
                        />
                    )}
                </Stack>
            </TableCell>
            {keys.map((key) => (
                <TableCell
                    key={key}
                    align="right"
                    sx={{ fontVariantNumeric: "tabular-nums" }}
                >
                    {formatValue(values.get(key))}
                </TableCell>
            ))}
        </TableRow>
    );
}
