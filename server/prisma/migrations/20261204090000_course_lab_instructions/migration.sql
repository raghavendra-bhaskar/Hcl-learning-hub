INSERT INTO "Setting" ("id", "key", "value")
SELECT 'course-lab-' || course."id", 'course.lab.' || course."id",
  $lab${
    "title": "Explore the DevOps Loop",
    "description": "Editable sample lab: follow a work item through the DevOps lifecycle in an approved training environment.",
    "enabled": false,
    "launchUrl": "https://ccsdevopssupport.prod.hclpnp.com/",
    "durationMinutes": 90,
    "difficulty": "Beginner",
    "overview": "Explore how planning, building, testing, deployment, and measurement connect in a DevOps Loop. These are sample instructions for the course moderator to replace with the steps for the actual lab environment.",
    "objectives": "- Identify your assigned training environment and TeamSpace.\n- Follow a sample work item through its available lifecycle records.\n- Explain how test results and feedback guide the next iteration.",
    "setup": "Before starting:\n1. Use a supported browser and confirm you can reach the HCL DevOps support environment.\n2. Obtain your assigned account and training TeamSpace from the course moderator.\n3. Use only approved sample data. Do not change production resources or share credentials.\n4. Keep this instructions page open beside the lab environment.\n\nThe estimated duration is guidance only. This Hub does not create temporary accounts or provision a timed environment.",
    "completion": "Summarize the work item's path from planning to feedback. Review your observations with the course moderator and sign out of the external environment when finished.\n\nLab tasks are not automatically graded and do not change the course completion percentage. Complete the course resources and quizzes separately.",
    "tasks": [
      {
        "id": "access-environment",
        "title": "Access your training environment",
        "instructions": "1. Click Start Lab to open the HCL DevOps support environment in a new tab.\n2. Sign in using the account assigned to you by the course moderator.\n3. Identify your training TeamSpace or assigned workspace.\n4. If access is unavailable, stop and contact the moderator rather than using another account.\n\nExpected outcome: You can identify the approved environment and workspace you will use for this lab."
      },
      {
        "id": "follow-work-item",
        "title": "Explore a sample work item",
        "instructions": "1. Ask the course moderator for an approved sample work item.\n2. Review its description, owner, and current status.\n3. Identify any linked source changes, builds, or test results that are available.\n4. Note how these records connect the planned change with the work performed.\n\nExpected outcome: You can describe the available traceability for the sample work item. The moderator will add the exact product navigation steps here."
      },
      {
        "id": "review-feedback",
        "title": "Review delivery and feedback",
        "instructions": "1. Review the sample build and test results supplied by the moderator.\n2. Identify any available deployment or measurement records.\n3. Describe one observation that could inform the next work item or iteration.\n4. Record questions about missing records or unfamiliar steps for your moderator.\n\nExpected outcome: You can explain how feedback closes the DevOps Loop. Do not trigger builds or deployments unless the moderator explicitly includes them in the lab instructions."
      }
    ]
  }$lab$::text
FROM "Course" AS course
WHERE course."slug" = 'devops-loop'
ON CONFLICT ("key") DO UPDATE
SET "value" = (EXCLUDED."value"::jsonb || "Setting"."value"::jsonb)::text;
