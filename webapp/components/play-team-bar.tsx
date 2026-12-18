"use client";

import { useRef, useState } from "react";
import {
    alpha,
    Avatar,
    AvatarGroup,
    Box,
    ButtonBase,
    Container,
    Popover,
    Stack,
    Typography,
    useTheme,
} from "@mui/material";
import { Groups } from "@mui/icons-material";
import { usePlayTeams } from "@/lib/client/usePlayTeams";
import { PlayTeamInfo, PlayTeamMemberInfo } from "@/lib/types";
import { UserInline } from "./user-inline";

const ROW_HEIGHT = 34;
const AVATAR_SIZE = 24;
const MAX_AVATARS = 6;

function MemberAvatar({ member }: { member: PlayTeamMemberInfo }) {
    return (
        <Avatar
            src={member.iconURL}
            alt={member.name}
            sx={{
                width: AVATAR_SIZE,
                height: AVATAR_SIZE,
                flexShrink: 0,
                fontSize: 12,
                color: "#fff",
            }}
        >
            {Array.from(member.name)[0]}
        </Avatar>
    );
}

function TeamButton({
    team,
    onClick,
}: {
    team: PlayTeamInfo;
    onClick: (anchor: HTMLElement) => void;
}) {
    const theme = useTheme();
    return (
        <ButtonBase
            onClick={(ev) => onClick(ev.currentTarget)}
            aria-haspopup="dialog"
            aria-label={`${team.name}のメンバー ${team.members.length}人を見る`}
            sx={{
                flexShrink: 0,
                gap: 0.75,
                px: 0.75,
                height: "100%",
                borderRadius: 1,
                "&:hover": { backgroundColor: alpha("#fff", 0.12) },
            }}
        >
            <Typography
                variant="body2"
                noWrap
                sx={{
                    maxWidth: { xs: 120, sm: 240 },
                    color: theme.palette.primary.light,
                    fontWeight: "medium",
                }}
            >
                {team.name}
            </Typography>
            <AvatarGroup
                max={MAX_AVATARS}
                spacing={5}
                slotProps={{
                    surplus: {
                        sx: {
                            width: AVATAR_SIZE,
                            height: AVATAR_SIZE,
                            // 隣のアイコンに重なっても 3 桁まで読める大きさにする
                            fontSize: 10,
                            color: "#fff",
                        },
                    },
                }}
                sx={{ "& .MuiAvatar-root": { borderWidth: 1 } }}
            >
                {team.members.map((member) => (
                    <MemberAvatar key={member.playerId} member={member} />
                ))}
            </AvatarGroup>
        </ButtonBase>
    );
}

function MemberList({ team }: { team: PlayTeamInfo }) {
    return (
        <Stack spacing={1} sx={{ p: 2, minWidth: 180, maxWidth: 320 }}>
            <Typography variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>
                {team.name}（{team.members.length}人）
            </Typography>
            {team.members.map((member) => (
                <Stack
                    key={member.playerId}
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center", overflowWrap: "anywhere" }}
                >
                    <MemberAvatar member={member} />
                    <UserInline
                        user={{ id: member.userId, name: member.name }}
                        openInNewWindow
                    />
                    {member.isSelf && (
                        <Typography
                            variant="caption"
                            color="textSecondary"
                            sx={{ flexShrink: 0 }}
                        >
                            （あなた）
                        </Typography>
                    )}
                </Stack>
            ))}
        </Stack>
    );
}

/** 自分が参加しているチームとメンバーを、ゲーム画面の上に表示する */
export function PlayTeamBar({
    playId,
    fullscreen,
    roundedTop,
}: {
    playId: string;
    fullscreen: boolean;
    roundedTop: boolean;
}) {
    const theme = useTheme();
    const { teams, error } = usePlayTeams(playId);
    const containerRef = useRef<HTMLDivElement>(null);
    const [opened, setOpened] = useState<{
        teamId: string;
        anchor: HTMLElement;
    }>();
    const openedTeam = teams?.find((team) => team.teamId === opened?.teamId);
    const radius = roundedTop && !fullscreen ? theme.shape.borderRadius : 0;

    return (
        <Container
            ref={containerRef}
            component="div"
            disableGutters
            sx={{ maxWidth: fullscreen ? "none" : undefined, flexShrink: 0 }}
        >
            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    // 参加・脱退でゲーム画面の位置が動かないよう高さを固定する
                    height: ROW_HEIGHT,
                    pl: 1,
                    color: "#fff",
                    backgroundColor: alpha("#000", fullscreen ? 0.55 : 0.75),
                    borderTopLeftRadius: radius,
                    borderTopRightRadius: radius,
                }}
            >
                <Groups fontSize="small" aria-hidden sx={{ opacity: 0.7 }} />
                <Box
                    role="group"
                    aria-label="参加しているチーム"
                    sx={{
                        display: "flex",
                        alignItems: "center",
                        flexGrow: 1,
                        minWidth: 0,
                        height: "100%",
                        ml: 0.5,
                        gap: 0.5,
                        overflowX: "auto",
                        overflowY: "hidden",
                        scrollbarWidth: "none",
                    }}
                >
                    {teams?.map((team) => (
                        <TeamButton
                            key={team.teamId}
                            team={team}
                            onClick={(anchor) =>
                                setOpened({ teamId: team.teamId, anchor })
                            }
                        />
                    ))}
                    {(error || teams?.length === 0) && (
                        <Typography
                            variant="body2"
                            noWrap
                            sx={{ opacity: 0.7 }}
                        >
                            {error ?? "参加しているチームはありません"}
                        </Typography>
                    )}
                </Box>
            </Box>
            <Popover
                open={!!openedTeam}
                anchorEl={opened?.anchor}
                onClose={() => setOpened(undefined)}
                // ネイティブ全画面では、全画面要素の外に描画すると見えない
                container={() => containerRef.current}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                disableScrollLock
                slotProps={{ paper: { sx: { maxHeight: "50vh" } } }}
            >
                {openedTeam && <MemberList team={openedTeam} />}
            </Popover>
        </Container>
    );
}
