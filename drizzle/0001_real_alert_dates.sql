-- One-time fix: Alerts created by a sync used to carry the sync time instead of when the event really happened
-- (e.g. a 3-day-old LinkedIn notification showed "29m ago"). Copy the real time from the Signal that produced each Alert.
UPDATE "notifications" AS n
SET "created_at" = s."occurred_at"
FROM "signals" AS s
WHERE s."user_id" = n."user_id"
  AND abs(extract(epoch FROM (s."created_at" - n."created_at"))) < 120
  AND position(s."company_name" IN n."title") > 0
  AND (
    (n."kind" = s."kind" AND n."kind" IN ('interview', 'offer', 'recruiter_outreach'))
    OR (n."kind" = 'stage_change' AND s."kind" IN ('viewed', 'rejected'))
  )
  AND s."occurred_at" < n."created_at";
