-- CreateTable
CREATE TABLE "PlayLogSegment" (
    "id" SERIAL NOT NULL,
    "playId" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "uploadedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "crashed" BOOLEAN NOT NULL DEFAULT false,
    "errorLogged" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PlayLogSegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlayLogSegment_playId_idx" ON "PlayLogSegment"("playId");

-- AddForeignKey
ALTER TABLE "PlayLogSegment" ADD CONSTRAINT "PlayLogSegment_playId_fkey" FOREIGN KEY ("playId") REFERENCES "Play"("id") ON DELETE CASCADE ON UPDATE CASCADE;

