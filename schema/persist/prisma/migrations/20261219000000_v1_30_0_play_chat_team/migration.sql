-- AlterTable
ALTER TABLE "PlayChatMessage" ADD COLUMN     "recipientPlayerIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "teamId" TEXT,
ADD COLUMN     "teamName" TEXT;
