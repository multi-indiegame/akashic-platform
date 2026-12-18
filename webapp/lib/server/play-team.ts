import { prisma } from "@multi-indiegame/persist-schema";
import { GUEST_NAME, PlayTeamInfo, User } from "../types";
import { gamePlayerId } from "./game-player-id";

/** akashic-server が PlayTeamState.teams に保存する形 */
interface StoredTeam {
    teamId: string;
    name: string;
    members: { playerId: string; name?: string }[];
}

/**
 * 視聴者が参加しているチームだけを返す。
 *
 * WHY: ほかのチームの構成は、ゲームの中で隠されていることがある。
 */
export async function fetchMyTeams(
    playId: number,
    viewer: Pick<User, "authType" | "id">,
): Promise<PlayTeamInfo[]> {
    const state = await prisma.playTeamState.findUnique({
        where: { playId },
        select: { teams: true },
    });
    const viewerPlayerId = gamePlayerId(viewer);
    const teams = ((state?.teams ?? []) as unknown as StoredTeam[]).filter(
        ({ members }) =>
            members.some(({ playerId }) => playerId === viewerPlayerId),
    );
    if (teams.length === 0) {
        return [];
    }
    const participants = await prisma.playParticipant.findMany({
        where: {
            playId,
            playerId: {
                in: teams.flatMap(({ members }) =>
                    members.map(({ playerId }) => playerId),
                ),
            },
        },
        select: {
            playerId: true,
            user: { select: { id: true, name: true, image: true } },
        },
    });
    const users = new Map(
        participants.map(({ playerId, user }) => [playerId, user]),
    );
    return teams.map(({ teamId, name, members }) => ({
        teamId,
        name,
        members: members.map(({ playerId, name: declaredName }) => {
            const user = users.get(playerId);
            return {
                playerId,
                userId: user?.id,
                name: user?.name ?? declaredName ?? GUEST_NAME,
                iconURL: user?.image ?? undefined,
                isSelf: playerId === viewerPlayerId,
            };
        }),
    }));
}
