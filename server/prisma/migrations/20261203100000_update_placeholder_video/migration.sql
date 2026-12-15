UPDATE "CourseQuest" AS quest
SET "learnResources" = (
  SELECT jsonb_agg(
    CASE WHEN resource.value->>'url' ~ '^https://drive\.google\.com/file/d/1SQQvrj2hn46poviNmip_jrh-Aza3EFMi(/|$)'
      AND resource.value->>'label' = 'Course video (replace in Quest Editor)'
    THEN jsonb_set(resource.value, '{url}', to_jsonb('https://drive.google.com/file/d/10z3oG3SImwqMedaqB2M9VzppYF9CHPxB/view?usp=drive_link'::text))
    ELSE resource.value END ORDER BY resource.position
  )
  FROM jsonb_array_elements(quest."learnResources") WITH ORDINALITY AS resource(value, position)
)
WHERE jsonb_typeof(quest."learnResources") = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(quest."learnResources") AS existing(value)
    WHERE existing.value->>'url' ~ '^https://drive\.google\.com/file/d/1SQQvrj2hn46poviNmip_jrh-Aza3EFMi(/|$)'
      AND existing.value->>'label' = 'Course video (replace in Quest Editor)'
  );

UPDATE "CourseResource"
SET "url" = 'https://drive.google.com/file/d/10z3oG3SImwqMedaqB2M9VzppYF9CHPxB/view?usp=drive_link'
WHERE "url" ~ '^https://drive\.google\.com/file/d/1SQQvrj2hn46poviNmip_jrh-Aza3EFMi(/|$)'
  AND "label" = 'Course video (replace in Quest Editor)';
