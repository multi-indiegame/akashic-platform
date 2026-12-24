-- CreateEnum
CREATE TYPE "PlayStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "PlayPauseReason" AS ENUM ('OWNER', 'MAINTENANCE', 'GAME_ERROR', 'STALLED', 'STORAGE_DOWN', 'RUNNER_DOWN', 'RESUME_FAILED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'PLAY_PAUSED';

-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "persistent" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Play" ADD COLUMN     "pauseReason" "PlayPauseReason",
ADD COLUMN     "pausedAt" TIMESTAMP(3),
ADD COLUMN     "savedFrame" INTEGER,
ADD COLUMN     "snapshotSavedAt" TIMESTAMP(3),
ADD COLUMN     "status" "PlayStatus" NOT NULL DEFAULT 'ACTIVE';

UPDATE "Play" SET "status" = 'CLOSED' WHERE "isActive" = false;

ALTER TABLE "Play" DROP COLUMN "isActive";
