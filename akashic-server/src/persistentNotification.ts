import { prisma } from "@multi-indiegame/persist-schema";

/**
 * 常時起動型のプレイが止まったことを投稿者に知らせる
 */
export async function createPlayPausedNotification(
    playId: number,
    publicWebappUrl: string,
    body: (title: string) => string,
) {
    const { content } = await prisma.play.findUniqueOrThrow({
        where: { id: playId },
        select: {
            content: {
                select: {
                    game: {
                        select: { id: true, title: true, publisherId: true },
                    },
                },
            },
        },
    });
    await prisma.notification.create({
        data: {
            userId: content.game.publisherId,
            unread: true,
            type: "PLAY_PAUSED",
            body: body(content.game.title),
            iconURL: `${publicWebappUrl}/api/game/${content.game.id}/icon`,
            link: `/game/${content.game.id}/logs#play-${playId}`,
        },
    });
}
