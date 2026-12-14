-- CreateTable
CREATE TABLE "GamificationEventLog" (
    "id" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GamificationEventLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GamificationEventLog_uid_eventType_createdAt_idx" ON "GamificationEventLog"("uid", "eventType", "createdAt");
