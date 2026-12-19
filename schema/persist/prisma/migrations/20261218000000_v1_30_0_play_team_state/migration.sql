-- CreateTable
CREATE TABLE "PlayTeamState" (
    "playId" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "teams" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "PlayTeamState_pkey" PRIMARY KEY ("playId")
);

-- AddForeignKey
ALTER TABLE "PlayTeamState" ADD CONSTRAINT "PlayTeamState_playId_fkey" FOREIGN KEY ("playId") REFERENCES "Play"("id") ON DELETE CASCADE ON UPDATE CASCADE;
