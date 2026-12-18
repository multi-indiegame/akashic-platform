"use client";

import { Chip } from "@mui/material";
import { Groups } from "@mui/icons-material";

/** チーム宛ての発言に付ける、宛先のチーム名 */
export function PlayChatTeamLabel({ name }: { name: string }) {
    return (
        <Chip
            size="small"
            variant="outlined"
            color="primary"
            icon={<Groups />}
            label={name}
            sx={{ maxWidth: 160, flexShrink: 0, textShadow: "none" }}
        />
    );
}
