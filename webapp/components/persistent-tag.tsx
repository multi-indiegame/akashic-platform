"use client";

import { Stack, Tooltip, Typography, useTheme } from "@mui/material";
import { AllInclusive } from "@mui/icons-material";

export const persistentTagDescription =
    "時間の制限なく動き続ける、常時起動型のゲームです。";

export function PersistentTag() {
    const theme = useTheme();
    return (
        <Tooltip arrow title={persistentTagDescription}>
            <Stack
                spacing={1}
                direction="row"
                sx={{
                    alignItems: "center",
                    width: "max-content",
                }}
            >
                <AllInclusive
                    fontSize="small"
                    sx={{ color: theme.palette.text.secondary }}
                />
                <Typography variant="body2" color="textSecondary">
                    常時起動
                </Typography>
            </Stack>
        </Tooltip>
    );
}
