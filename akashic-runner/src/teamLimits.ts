import type { TeamState } from "@multi-indiegame/runner-ipc-schema";

const MAX_TEAMS = 50;
/** 1 人が 2 チームに参加していれば 2 と数える */
const MAX_MEMBERSHIPS = 500;
const MAX_PLAYER_ID_LENGTH = 64;

/**
 * 保存・送信する量に上限を設ける。
 *
 * WHY: 所属の数はコンテンツが決めるもので、拡張ライブラリに上限は無い。
 */
export function limitTeams(teams: TeamState[]): {
    teams: TeamState[];
    truncated: boolean;
} {
    const limited: TeamState[] = [];
    let rest = MAX_MEMBERSHIPS;
    let truncated = teams.length > MAX_TEAMS;
    for (const team of teams.slice(0, MAX_TEAMS)) {
        const members = team.members
            .filter(({ playerId }) => playerId.length <= MAX_PLAYER_ID_LENGTH)
            .slice(0, rest);
        truncated ||= members.length < team.members.length;
        rest -= members.length;
        if (members.length > 0) {
            limited.push({ ...team, members });
        }
    }
    return { teams: limited, truncated };
}
