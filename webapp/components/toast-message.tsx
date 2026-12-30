"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Alert, AlertColor, Snackbar } from "@mui/material";
import { messageKey, messages } from "@/lib/types";

function toMessage(message?: string | null): {
    severity: AlertColor;
    message?: string;
} {
    if (message == null) {
        return { severity: "info", message: undefined };
    }
    switch (message) {
        case messages.content.registerSuccessful:
            return { severity: "success", message: "ゲームが投稿されました" };
        case messages.content.registerStarted:
            return {
                severity: "success",
                message: "ゲームが投稿され、ゲームを動かし始めました",
            };
        case messages.content.registerStartFailed:
            return {
                severity: "warning",
                message:
                    "ゲームは投稿されましたが、動かし始められませんでした。ゲームのページの「部屋の管理」から始めてください",
            };
        case messages.content.editSuccessful:
            return { severity: "success", message: "ゲームが更新されました" };
        case messages.content.editRestarted:
            return {
                severity: "success",
                message:
                    "ゲームが更新され、新しいバージョンで最初から動かし始めました",
            };
        case messages.content.editRestartFailed:
            return {
                severity: "warning",
                message:
                    "ゲームは更新されましたが、新しいバージョンに切り替えられませんでした。ゲームのページの「部屋の管理」から最初からやり直してください",
            };
        case messages.content.deleteSuccessful:
            return { severity: "success", message: "ゲームが削除されました" };
        case messages.play.registerSuccessful:
            return { severity: "success", message: "部屋が作成されました" };
        case messages.play.endSuccessful:
            return { severity: "success", message: "部屋を終了しました" };
        default:
            return { severity: "error", message: "不明なエラーが発生しました" };
    }
}

export function ToastMessage() {
    const searchParams = useSearchParams();
    const value = searchParams?.get(messageKey);
    // WHY: レイアウトに置いた部品は画面を移っても作り直されない。
    // 投稿・更新のあとの移動で届いたメッセージも出すため、値ごとに作り直す
    return <Toast key={value ?? ""} value={value} />;
}

function Toast({ value }: { value?: string | null }) {
    const { severity, message } = toMessage(value);
    const [open, setOpen] = useState(!!message);
    const handleClose = () => {
        setOpen(false);
    };
    if (!message) {
        return null;
    }
    return (
        <Snackbar
            open={open}
            slotProps={{
                clickAwayListener: {
                    onClickAway: (event) => {
                        (event as any).defaultMuiPrevented = true;
                    },
                },
            }}
            autoHideDuration={5000}
            onClose={handleClose}
        >
            <Alert severity={severity}>{message}</Alert>
        </Snackbar>
    );
}
