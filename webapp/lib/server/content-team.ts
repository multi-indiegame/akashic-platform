import { prisma } from "@multi-indiegame/persist-schema";

const TEAM_EXTERNAL = "team";

export async function fetchHasTeam(contentId: number) {
    return (
        (await prisma.contentExternal.count({
            where: { contentId, name: TEAM_EXTERNAL },
        })) > 0
    );
}
