import { prisma } from "@multi-indiegame/persist-schema";
import { GUEST_NAME, PlayTeamInfo, User } from "../types";
import { gamePlayerId } from "./game-player-id";

/** akashic-server が PlayTeamState.teams に保存する形 */
interface StoredTeam {
    teamId: string;
    name: string;
    members: { playerId: string; name?: string }[];
}

async function findMyStoredTeams(
    playId: number,
    viewerPlayerId: string,
): Promise<StoredTeam[]> {
    const state = await prisma.playTeamState.findUnique({
        where: { playId },
        select: { teams: true },
    });
    return ((state?.teams ?? []) as unknown as StoredTeam[]).filter(
        ({ members }) =>
            members.some(({ playerId }) => playerId === viewerPlayerId),
    );
}

/** 発言の宛先にするチーム。視聴者が参加していなければ undefined */
export async function findChatTeam(
    playId: number,
    teamId: string,
    viewer: Pick<User, "authType" | "id">,
) {
    const team = (await findMyStoredTeams(playId, gamePlayerId(viewer))).find(
        (team) => team.teamId === teamId,
    );
    return (
        team && {
            teamId,
            name: team.name,
            recipientPlayerIds: team.members.map(({ playerId }) => playerId),
        }
    );
}

/**
 * 視聴者が参加しているチームだけを返す。
 *
 * WHY: ほかのチームの構成は、ゲームの中で隠されていることがある。
 *
 * ユーザー名は、ゲームで名前を使うと答えた人だけに付ける。匿名で遊んでいる人は、
 * サインイン利用者の userId と同じ値である playerId も含めて返さない。
 */
export async function fetchMyTeams(
    playId: number,
    viewer: Pick<User, "authType" | "id">,
): Promise<PlayTeamInfo[]> {
    const viewerPlayerId = gamePlayerId(viewer);
    const teams = await findMyStoredTeams(playId, viewerPlayerId);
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
            nameConsent: true,
            guestName: true,
            user: { select: { id: true, name: true, image: true } },
            play: { select: { requireSignIn: true } },
        },
    });
    // サインイン必須の部屋には、匿名での参加が無い
    const named = new Map(
        participants
            .filter(
                ({ nameConsent, play }) => nameConsent || play.requireSignIn,
            )
            .map((participant) => [participant.playerId, participant]),
    );
    return teams.map(({ teamId, name, members }) => ({
        teamId,
        name,
        members: members.map(({ playerId, name: declaredName }) => {
            const { user, guestName } = named.get(playerId) ?? {};
            return {
                userId: user?.id,
                // WHY: ゲームが渡す名前は参加した時点のもので、その後に入力された
                // 名前が反映されない
                name: user?.name ?? guestName ?? declaredName ?? GUEST_NAME,
                iconURL: user?.image ?? undefined,
                isSelf: playerId === viewerPlayerId,
            };
        }),
    }));
}
