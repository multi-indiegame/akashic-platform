import { prisma } from "@multi-indiegame/persist-schema";
import type {
    TeamMemberState,
    TeamState,
} from "@multi-indiegame/runner-ipc-schema";

/**
 * チーム構成を保存する。
 *
 * WHY: 応答が失われて再送になったとき、古い内容で新しい内容を上書きしない。
 * また、行が無ければ何もしないので、終了したプレイの構成が復活することもない。
 */
export async function saveTeams(
    playId: number,
    teams: TeamState[],
    seq: number,
): Promise<void> {
    await prisma.playTeamState.updateMany({
        where: { playId, seq: { lt: seq } },
        data: { seq, teams: teams.map(toStorableTeam) },
    });
}

export function isTeamStates(value: unknown): value is TeamState[] {
    return (
        Array.isArray(value) &&
        value.every(
            (team) =>
                typeof team?.teamId === "string" &&
                TEAM_ID_PATTERN.test(team.teamId) &&
                typeof team.name === "string" &&
                Array.isArray(team.members) &&
                team.members.every(
                    (member: Partial<TeamMemberState> | null) =>
                        typeof member?.playerId === "string" &&
                        (member.name === undefined ||
                            typeof member.name === "string"),
                ),
        )
    );
}

/** @multi-indiegame/akashic-team の TEAM_ID_PATTERN */
const TEAM_ID_PATTERN = /^[a-zA-Z0-9_:-]{1,32}$/;

function toStorableTeam(team: TeamState) {
    return {
        teamId: team.teamId,
        name: toStorable(team.name),
        members: team.members
            // 保存できない文字を含む playerId のプレイヤーは実在しない
            .filter(({ playerId }) => toStorable(playerId) === playerId)
            .map(({ playerId, name }) => ({
                playerId,
                ...(name !== undefined && { name: toStorable(name) }),
            })),
    };
}

/**
 * WHY: PostgreSQL の jsonb は、NUL と対になっていないサロゲートを受け付けない。
 * 絵文字の途中で切った名前が 1 つあるだけで、全チームの保存が失敗する。
 */
function toStorable(value: string): string {
    return value.replace(/[\0\ud800-\udfff]/gu, "\ufffd");
}
