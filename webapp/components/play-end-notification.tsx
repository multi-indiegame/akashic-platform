"use client";

import { useState } from "react";
import Link from "next/link";
import {
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
} from "@mui/material";
import { ExitToApp, InfoOutlined } from "@mui/icons-material";
import type { PlayEndReason } from "@multi-indiegame/amflow-client-event-schema";

export function PlayEndNotification({
    reason,
    gameId,
}: {
    reason: PlayEndReason;
    gameId: number;
}) {
    const [open, setOpen] = useState(true);
    // 同じゲームの部屋が、再開や次のサイクルとしてゲームのページから入れるようになる
    const toGamePage = reason === "CYCLE_END" || reason === "SUSPEND";

    function toMessage(reason: PlayEndReason) {
        switch (reason) {
            case "GAMEMASTER":
                return "部屋主がゲームを終了しました。";
            case "TIMEOUT":
                return "プレイ可能な最大時間を過ぎたため、強制終了しました。";
            case "IDLE":
                return "一定期間遊ぶ人がいなかったため、自動で終了しました。";
            case "DEL_CONTENT":
                return "ゲームが削除されたため、強制終了しました。";
            case "SUSPEND":
                return "ゲームが一時停止されました。再開されたら、もう一度参加してください。";
            case "CYCLE_END":
                return "ゲームが一区切りしました。新しく始まったゲームに、もう一度参加してください。";
            case "INTERNAL_ERROR":
            default:
                return "不明なエラーが発生したため、強制終了しました。";
        }
    }

    function handleClose(ev: Event, reason?: string) {
        if (!reason) {
            setOpen(false);
        }
    }

    return (
        <Dialog
            open={open}
            onClose={handleClose}
            aria-labelledby="dialog-title"
            aria-describedby="dialog-description"
        >
            <DialogTitle id="dialog-title">
                {reason === "SUSPEND"
                    ? "ゲームが一時停止しました"
                    : "ゲームが終了しました"}
            </DialogTitle>
            <DialogContent>
                <DialogContentText id="dialog-description">
                    {toMessage(reason)}
                </DialogContentText>
                <DialogActions>
                    {toGamePage && (
                        <Button
                            startIcon={<InfoOutlined />}
                            variant="contained"
                            component={Link}
                            href={`/game/${gameId}`}
                        >
                            ゲームのページへ
                        </Button>
                    )}
                    <Button
                        startIcon={<ExitToApp />}
                        variant={toGamePage ? "outlined" : "contained"}
                        color={toGamePage ? "inherit" : "primary"}
                        component={Link}
                        href="/"
                    >
                        退出する
                    </Button>
                </DialogActions>
            </DialogContent>
        </Dialog>
    );
}
