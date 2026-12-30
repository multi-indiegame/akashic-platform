-- CreateTable
CREATE TABLE "PlayScoreState" (
    "playId" INTEGER NOT NULL,
    "records" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayScoreState_pkey" PRIMARY KEY ("playId")
);

-- AddForeignKey
ALTER TABLE "PlayScoreState" ADD CONSTRAINT "PlayScoreState_playId_fkey" FOREIGN KEY ("playId") REFERENCES "Play"("id") ON DELETE CASCADE ON UPDATE CASCADE;

