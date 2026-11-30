BEGIN;
CREATE TYPE "CallType" AS ENUM (
    'VOICE',
    'VIDEO'
);
CREATE TYPE "CallStatus" AS ENUM (
    'RINGING',
    'ACCEPTED',
    'REJECTED',
    'ENDED',
    'MISSED'
);
CREATE TABLE "CallSession" (
    "id" TEXT NOT NULL,
    "callerProfileId" TEXT NOT NULL,
    "recipientProfileId" TEXT NOT NULL,
    "roomName" TEXT NOT NULL,
    "type" "CallType" NOT NULL,
    "status" "CallStatus" NOT NULL DEFAULT 'RINGING',
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CallSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CallSession_roomName_key"
ON "CallSession"("roomName");
CREATE INDEX "CallSession_callerProfileId_createdAt_idx"
ON "CallSession"("callerProfileId", "createdAt");
CREATE INDEX "CallSession_recipientProfileId_createdAt_idx"
ON "CallSession"("recipientProfileId", "createdAt");
CREATE INDEX "CallSession_status_createdAt_idx"
ON "CallSession"("status", "createdAt");
ALTER TABLE "CallSession"
ADD CONSTRAINT "CallSession_callerProfileId_fkey"
FOREIGN KEY ("callerProfileId")
REFERENCES "Profile"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CallSession"
ADD CONSTRAINT "CallSession_recipientProfileId_fkey"
FOREIGN KEY ("recipientProfileId")
REFERENCES "Profile"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;