CREATE TABLE "Team" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "oktaGroup" TEXT,
  "driveFolderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserTeam" (
  "userId" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'OKTA',
  CONSTRAINT "UserTeam_pkey" PRIMARY KEY ("userId", "teamId")
);

ALTER TABLE "ProcessDocument"
  ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'TEAM_ONLY',
  ADD COLUMN "teamId" TEXT;

-- Existing documents were already visible through the authenticated process catalog.
-- Preserve that behavior; future documents remain private until deliberately assigned.
UPDATE "ProcessDocument" SET "visibility" = 'GLOBAL';

CREATE UNIQUE INDEX "Team_name_key" ON "Team"("name");
CREATE UNIQUE INDEX "Team_oktaGroup_key" ON "Team"("oktaGroup");
CREATE INDEX "UserTeam_teamId_idx" ON "UserTeam"("teamId");
CREATE INDEX "ProcessDocument_visibility_teamId_idx" ON "ProcessDocument"("visibility", "teamId");

ALTER TABLE "UserTeam"
  ADD CONSTRAINT "UserTeam_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "UserTeam_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProcessDocument"
  ADD CONSTRAINT "ProcessDocument_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
