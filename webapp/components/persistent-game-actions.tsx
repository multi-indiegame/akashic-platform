"use client";

import { useState } from "react";
import Link from "next/link";
import {
    Button,
    Dialog,
    DialogContent,
    DialogTitle,
    IconButton,
    useTheme,
} from "@mui/material";
import { Close, MeetingRoom, Tune } from "@mui/icons-material";
import { GameInfo } from "@/lib/types";
import { PersistentPlayPanel } from "./persistent-play-panel";

/**
 * 一覧で、常時起動型のゲームの部屋に参加する・部屋を管理する
 */
export function PersistentGameActions({
    game,
    manageable,
    onChanged,
}: {
    game: GameInfo;
    /** 投稿者本人に、部屋の管理を出すか */
    manageable: boolean;
    onChanged: () => Promise<void>;
}) {
    const theme = useTheme();
    const [open, setOpen] = useState(false);
    const play = game.persistentPlay;

    return (
        <>
            {play?.status === "ACTIVE" && (
                <Button
                    startIcon={<MeetingRoom />}
                    variant="outlined"
                    component={Link}
                    href={`/play/${play.id}`}
                    sx={{
                        borderColor: theme.palette.primary.light,
                        color: theme.palette.primary.light,
                    }}
                >
                    参加する
                </Button>
            )}
            {manageable && (
                <Button
                    startIcon={<Tune />}
                    variant="outlined"
                    onClick={() => setOpen(true)}
                    sx={{
                        borderColor: theme.palette.primary.light,
                        color: theme.palette.primary.light,
                    }}
                >
                    部屋の管理
                </Button>
            )}
            {manageable && (
                <Dialog
                    open={open}
                    onClose={() => setOpen(false)}
                    fullWidth
                    maxWidth="md"
                    // WHY: ゲームのページのカードと同じ背景にし、パネルの見え方をそろえる
                    slotProps={{ paper: { elevation: 1 } }}
                >
                    <DialogTitle sx={{ pr: 6 }}>
                        {game.title}
                        <IconButton
                            aria-label="閉じる"
                            onClick={() => setOpen(false)}
                            sx={{ position: "absolute", right: 8, top: 8 }}
                        >
                            <Close />
                        </IconButton>
                    </DialogTitle>
                    <DialogContent>
                        {open && (
                            <PersistentPlayPanel
                                gameId={game.id}
                                gameTitle={game.title}
                                embedded
                                onChanged={onChanged}
                            />
                        )}
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
