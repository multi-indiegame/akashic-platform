-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "cycleCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ScoreCycle" (
    "playId" INTEGER NOT NULL,
    "gameId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,
    "s3Key" TEXT,
    "formatVersion" INTEGER,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoreCycle_pkey" PRIMARY KEY ("playId")
);

-- CreateIndex
CREATE INDEX "ScoreCycle_gameId_endedAt_idx" ON "ScoreCycle"("gameId", "endedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScoreCycle_gameId_number_key" ON "ScoreCycle"("gameId", "number");

-- AddForeignKey
ALTER TABLE "ScoreCycle" ADD CONSTRAINT "ScoreCycle_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
