UPDATE "CourseQuest" AS quest
SET "learnResources" = (
  SELECT jsonb_agg(
    CASE WHEN COALESCE(resource.value->>'url', '') ILIKE '%youtube.com/results?search_query=%'
      THEN jsonb_set(
        jsonb_set(
          jsonb_set(resource.value, '{url}', to_jsonb('https://drive.google.com/file/d/1SQQvrj2hn46poviNmip_jrh-Aza3EFMi/view?usp=vids_web'::text)),
          '{type}', '"video"'::jsonb
        ),
        '{label}', to_jsonb('Course video (replace in Quest Editor)'::text)
      )
      ELSE resource.value
    END ORDER BY resource.position
  )
  FROM jsonb_array_elements(quest."learnResources") WITH ORDINALITY AS resource(value, position)
  WHERE COALESCE(resource.value->>'url', '') NOT ILIKE '%youtube.com/results?search_query=%'
     OR resource.position = (
       SELECT MIN(first_search.position)
       FROM jsonb_array_elements(quest."learnResources") WITH ORDINALITY AS first_search(value, position)
       WHERE COALESCE(first_search.value->>'url', '') ILIKE '%youtube.com/results?search_query=%'
     )
)
WHERE jsonb_typeof(quest."learnResources") = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(quest."learnResources") AS existing(value)
    WHERE COALESCE(existing.value->>'url', '') ILIKE '%youtube.com/results?search_query=%'
  );

UPDATE "CourseResource"
SET "url" = 'https://drive.google.com/file/d/1SQQvrj2hn46poviNmip_jrh-Aza3EFMi/view?usp=vids_web',
    "type" = 'video',
    "label" = 'Course video (replace in Quest Editor)'
WHERE "url" ILIKE '%youtube.com/results?search_query=%';
