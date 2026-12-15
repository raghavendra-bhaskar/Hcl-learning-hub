INSERT INTO "Team" ("id", "name", "oktaGroup", "driveFolderId", "updatedAt")
VALUES
  ('team-devops-deploy-urbancode', 'DevOps Deploy (UrbanCode)', NULL, NULL, CURRENT_TIMESTAMP),
  ('team-devops-test-testing', 'DevOps Test (Testing)', NULL, NULL, CURRENT_TIMESTAMP),
  ('team-devops-ccm', 'DevOps CCM', NULL, NULL, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

UPDATE "ProcessDocument"
SET
  "visibility" = 'TEAM_ONLY',
  "teamId" = (
    SELECT "id" FROM "Team"
    WHERE "name" = 'DevOps Deploy (UrbanCode)'
  );
