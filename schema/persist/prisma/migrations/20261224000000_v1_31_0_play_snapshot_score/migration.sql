-- CreateTable
CREATE TABLE "PlaySnapshotScore" (
    "playId" INTEGER NOT NULL,
    "records" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlaySnapshotScore_pkey" PRIMARY KEY ("playId")
);

-- AddForeignKey
ALTER TABLE "PlaySnapshotScore" ADD CONSTRAINT "PlaySnapshotScore_playId_fkey" FOREIGN KEY ("playId") REFERENCES "Play"("id") ON DELETE CASCADE ON UPDATE CASCADE;

