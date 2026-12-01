ALTER TABLE "CourseQuest" ADD COLUMN "quizQuestions" JSONB;
ALTER TABLE "CourseQuest" ADD COLUMN "pathId" TEXT;

WITH target_quests AS (
  SELECT
    q.id,
    q."courseId",
    regexp_replace(q.title, '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$', '') AS base_title,
    first_value(q.id) OVER (
      PARTITION BY q."courseId", regexp_replace(q.title, '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$', '')
      ORDER BY q."order", q."createdAt", q.id
    ) AS keeper_id,
    count(*) OVER (
      PARTITION BY q."courseId", regexp_replace(q.title, '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$', '')
    ) AS total_questions
  FROM "CourseQuest" q
  JOIN "Course" c ON c.id = q."courseId"
  WHERE c.slug = 'devops-loop'
    AND q.title ~ '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$'
),
progress_groups AS (
  SELECT
    p."userId",
    target_quests.keeper_id,
    max(target_quests.total_questions)::integer AS total_questions,
    sum(p.score)::integer AS score,
    sum(p."xpEarned")::integer AS xp_earned,
    max(p."completedAt") AS completed_at
  FROM target_quests
  JOIN "Progress" p ON p."questId" = target_quests.id AND p."module" = 'devops-loop'
  GROUP BY p."userId", target_quests.keeper_id
)
INSERT INTO "Progress" (
  id, "userId", "module", "questId", score, "totalQuestions", "xpEarned", "completedAt"
)
SELECT
  md5(progress_groups."userId" || ':' || progress_groups.keeper_id),
  progress_groups."userId",
  'devops-loop',
  progress_groups.keeper_id,
  progress_groups.score,
  progress_groups.total_questions,
  progress_groups.xp_earned,
  progress_groups.completed_at
FROM progress_groups
ON CONFLICT ("userId", "module", "questId") DO UPDATE SET
  score = EXCLUDED.score,
  "totalQuestions" = EXCLUDED."totalQuestions",
  "xpEarned" = EXCLUDED."xpEarned",
  "completedAt" = EXCLUDED."completedAt";

WITH target_quests AS (
  SELECT
    q.*,
    regexp_replace(q.title, '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$', '') AS base_title
  FROM "CourseQuest" q
  JOIN "Course" c ON c.id = q."courseId"
  WHERE c.slug = 'devops-loop'
    AND q.title ~ '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$'
),
ranked_quests AS (
  SELECT
    target_quests.*,
    first_value(id) OVER (
      PARTITION BY "courseId", base_title
      ORDER BY "order", "createdAt", id
    ) AS keeper_id,
    row_number() OVER (
      PARTITION BY "courseId", base_title
      ORDER BY "order", "createdAt", id
    ) AS quest_rank
  FROM target_quests
),
question_groups AS (
  SELECT
    "courseId",
    base_title,
    jsonb_agg(jsonb_build_object(
      'scenario', scenario,
      'optionA', "optionA",
      'optionB', "optionB",
      'optionC', "optionC",
      'optionD', "optionD",
      'correct', correct,
      'explanation', explanation,
      'xp', xp
    ) ORDER BY "order", "createdAt", id) AS quiz_questions,
    sum(xp) AS total_xp
  FROM target_quests
  GROUP BY "courseId", base_title
),
topic_entries AS (
  SELECT
    q."courseId",
    q.base_title,
    topic.value AS topic,
    lower(trim(coalesce(topic.value->>'content', topic.value->>'text', topic.value->>'body', ''))) AS content_key,
    coalesce((topic.value->>'isSolutionRequest')::boolean, false) AS is_solution_request,
    q."order" AS quest_order,
    coalesce((topic.value->>'order')::integer, topic.ordinality::integer) AS topic_order
  FROM target_quests q
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(q."learnTopics") = 'array' THEN q."learnTopics" ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS topic(value, ordinality)
),
unique_topics AS (
  SELECT DISTINCT ON ("courseId", base_title, content_key, is_solution_request)
    "courseId", base_title, topic, quest_order, topic_order
  FROM topic_entries
  WHERE content_key <> ''
  ORDER BY "courseId", base_title, content_key, is_solution_request, quest_order, topic_order
),
topic_groups AS (
  SELECT
    "courseId",
    base_title,
    jsonb_agg(topic ORDER BY quest_order, topic_order) AS learn_topics
  FROM unique_topics
  GROUP BY "courseId", base_title
),
resource_entries AS (
  SELECT
    q."courseId",
    q.base_title,
    resource.value - 'stepIndex' - 'isPlaceholder' - '_id' AS resource,
    lower(trim(coalesce(resource.value->>'url', ''))) AS url_key,
    lower(trim(coalesce(resource.value->>'type', 'link'))) || ':' ||
      lower(trim(coalesce(resource.value->>'label', resource.value->>'title', ''))) AS label_key,
    q."order" AS quest_order,
    coalesce((resource.value->>'order')::integer, resource.ordinality::integer) AS resource_order
  FROM target_quests q
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(q."learnResources") = 'array' THEN q."learnResources" ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS resource(value, ordinality)
  WHERE coalesce((resource.value->>'isPlaceholder')::boolean, false) = false
),
unique_resources AS (
  SELECT DISTINCT ON ("courseId", base_title, coalesce(nullif(url_key, ''), label_key))
    "courseId", base_title, resource, quest_order, resource_order
  FROM resource_entries
  WHERE coalesce(resource->>'url', '') <> '' OR coalesce(resource->>'label', '') <> ''
  ORDER BY "courseId", base_title, coalesce(nullif(url_key, ''), label_key), quest_order, resource_order
),
resource_groups AS (
  SELECT
    "courseId",
    base_title,
    jsonb_agg(resource ORDER BY quest_order, resource_order) AS learn_resources
  FROM unique_resources
  GROUP BY "courseId", base_title
),
first_questions AS (
  SELECT DISTINCT ON ("courseId", base_title)
    "courseId", base_title, scenario, "optionA", "optionB", "optionC", "optionD", correct, explanation
  FROM target_quests
  ORDER BY "courseId", base_title, "order", "createdAt", id
)
UPDATE "CourseQuest" keeper
SET
  title = quest_groups.base_title,
  scenario = first_questions.scenario,
  "optionA" = first_questions."optionA",
  "optionB" = first_questions."optionB",
  "optionC" = first_questions."optionC",
  "optionD" = first_questions."optionD",
  correct = first_questions.correct,
  explanation = first_questions.explanation,
  xp = question_groups.total_xp::integer,
  "quizQuestions" = question_groups.quiz_questions,
  "pathId" = CASE quest_groups.base_title
    WHEN 'DevOps Loop Fundamentals' THEN 'loop-setup'
    WHEN 'TeamSpace & Loop Creation' THEN 'loop-setup'
    WHEN 'Loop Dashboard & Value Stream' THEN 'loop-setup'
    WHEN 'DevOps Plan Overview' THEN 'devops-plan'
    WHEN 'Workitem Creation & Management' THEN 'devops-plan'
    WHEN 'State Transitions & Lifecycle' THEN 'devops-plan'
    WHEN 'Plan Architecture Deep Dive' THEN 'devops-plan'
    WHEN 'DevOps Control Overview' THEN 'devops-control'
    WHEN 'Pull Requests & Code Review' THEN 'devops-control'
    WHEN 'End-to-End Code Traceability' THEN 'devops-control'
    WHEN 'Build Pipeline Architecture' THEN 'devops-build'
    WHEN 'Build Agents & Configuration' THEN 'devops-build'
    WHEN 'Build Templates & Steps' THEN 'devops-build'
    WHEN 'CodeStation & Artifact Management' THEN 'devops-build'
    WHEN 'DevOps Deploy Architecture' THEN 'devops-deploy-test-measure'
    WHEN 'Key Elements & Snapshots' THEN 'devops-deploy-test-measure'
    WHEN 'DevOps Test Hub' THEN 'devops-deploy-test-measure'
    WHEN 'DevOps Measure & Insights' THEN 'devops-deploy-test-measure'
    ELSE NULL
  END,
  "learnTopics" = topic_groups.learn_topics,
  "learnResources" = resource_groups.learn_resources
FROM (
  SELECT DISTINCT "courseId", base_title, keeper_id FROM ranked_quests
) quest_groups
JOIN question_groups USING ("courseId", base_title)
JOIN first_questions USING ("courseId", base_title)
LEFT JOIN topic_groups USING ("courseId", base_title)
LEFT JOIN resource_groups USING ("courseId", base_title)
WHERE keeper.id = quest_groups.keeper_id;

DELETE FROM "Progress" p
USING "CourseQuest" q, "Course" c
WHERE p."questId" = q.id
  AND q."courseId" = c.id
  AND c.slug = 'devops-loop'
  AND p."module" = 'devops-loop'
  AND q.title ~ '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$';

DELETE FROM "CourseQuest" q
USING "Course" c
WHERE q."courseId" = c.id
  AND c.slug = 'devops-loop'
  AND q.title ~ '[[:space:]]+[—–-][[:space:]]+Q[0-9]+$';
