ALTER TABLE routine_groups ADD COLUMN IF NOT EXISTS schedule jsonb;
-- statement boundary
ALTER TABLE routine_groups DROP CONSTRAINT IF EXISTS routine_groups_schedule_mode_check;
-- statement boundary
ALTER TABLE routine_groups ADD CONSTRAINT routine_groups_schedule_mode_check CHECK (schedule IS NULL OR (jsonb_typeof(schedule) = 'object' AND schedule->>'mode' IN ('cycle', 'weekly_cycles')));
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_validate_agenda(uid text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE conflict_name text;
BEGIN
 WITH active_groups AS (
  SELECT g.id, g.name, g.schedule
  FROM routine_groups g
  WHERE g.user_id = uid AND NOT g.archived AND NOT g.deleted
 ),
 active AS (
  SELECT t.id, t.payload, (t.payload->>'groupId')::uuid AS group_id, g.schedule AS group_schedule
  FROM training_items t
  JOIN active_groups g ON g.id = (t.payload->>'groupId')::uuid
  WHERE t.user_id = uid AND t.kind = 'routine' AND NOT coalesce((t.payload->>'archived')::boolean, false)
 ),
 weekly_claims AS (
  SELECT a.id AS owner_id, a.payload->>'name' AS name, d.value::int AS weekday, a.payload->>'time' AS tm,
         '0001-01-01'::text AS start_date, '9999-12-31'::text AS end_date
  FROM active a
  CROSS JOIN LATERAL (SELECT DISTINCT value FROM jsonb_array_elements_text(a.payload->'days')) d
  WHERE a.group_schedule IS NULL
 ),
 cyclic_groups AS (
  SELECT g.id, g.name, g.schedule
  FROM active_groups g
  WHERE g.schedule IS NOT NULL
    AND EXISTS (SELECT 1 FROM active a WHERE a.group_id = g.id)
 ),
 cyclic_claims AS (
  SELECT g.id AS owner_id, g.name, w.weekday, g.schedule->>'time' AS tm,
         coalesce(nullif(g.schedule->>'startDate', ''), '0001-01-01') AS start_date,
         coalesce(nullif(g.schedule->>'endDate', ''), '9999-12-31') AS end_date
  FROM cyclic_groups g
  CROSS JOIN LATERAL (
   SELECT DISTINCT value::int AS weekday
   FROM jsonb_array_elements_text(g.schedule->'days')
   WHERE g.schedule->>'mode' = 'cycle'
   UNION
   SELECT DISTINCT kv.key::int AS weekday
   FROM jsonb_array_elements(g.schedule->'weeks') wk
   CROSS JOIN LATERAL jsonb_each_text(wk) kv
   WHERE g.schedule->>'mode' = 'weekly_cycles' AND kv.value IS NOT NULL AND kv.value <> ''
  ) w
 ),
 recurring_claims AS (
  SELECT * FROM weekly_claims
  UNION ALL
  SELECT * FROM cyclic_claims
 )
 SELECT min(a.name) INTO conflict_name
 FROM recurring_claims a
 JOIN recurring_claims b
   ON a.owner_id < b.owner_id
  AND a.weekday = b.weekday
  AND a.tm = b.tm
  AND a.start_date <= b.end_date
  AND b.start_date <= a.end_date;
 IF conflict_name IS NOT NULL THEN
  RAISE EXCEPTION 'Horário ocupado por %.', conflict_name USING ERRCODE = '23505', CONSTRAINT = 'bulbulks_agenda_unique';
 END IF;

 WITH active_groups AS (
  SELECT g.id, g.name, g.schedule
  FROM routine_groups g
  WHERE g.user_id = uid AND NOT g.archived AND NOT g.deleted
 ),
 active AS (
  SELECT t.id, t.payload, (t.payload->>'groupId')::uuid AS group_id, g.schedule AS group_schedule
  FROM training_items t
  JOIN active_groups g ON g.id = (t.payload->>'groupId')::uuid
  WHERE t.user_id = uid AND t.kind = 'routine' AND NOT coalesce((t.payload->>'archived')::boolean, false)
 ),
 exceptions AS (
  SELECT a.id, a.group_id, a.payload->>'name' AS name, x->>'originalDate' AS original_date,
         x->>'date' AS dt, x->>'time' AS tm, coalesce((x->>'cancelled')::boolean, false) AS cancelled
  FROM active a
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.payload->'scheduleExceptions', '[]'::jsonb)) x
 ),
 dates AS (
  SELECT DISTINCT dt
  FROM exceptions
  WHERE dt >= to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')
 ),
 cyclic_groups AS (
  SELECT g.id, g.name, g.schedule
  FROM active_groups g
  WHERE g.schedule IS NOT NULL
    AND EXISTS (SELECT 1 FROM active a WHERE a.group_id = g.id)
 ),
 slots AS (
  SELECT a.id AS owner_id, a.payload->>'name' AS name, d.dt, d.dt AS original_date, a.payload->>'time' AS tm
  FROM active a
  CROSS JOIN dates d
  WHERE a.group_schedule IS NULL
    AND a.payload->'days' @> jsonb_build_array(extract(dow from d.dt::date)::int)
    AND NOT EXISTS (SELECT 1 FROM exceptions x WHERE x.id = a.id AND x.original_date = d.dt)
  UNION ALL
  SELECT g.id AS owner_id, g.name, d.dt, d.dt AS original_date, g.schedule->>'time' AS tm
  FROM cyclic_groups g
  CROSS JOIN dates d
  WHERE d.dt >= coalesce(nullif(g.schedule->>'startDate', ''), '0001-01-01')
    AND d.dt <= coalesce(nullif(g.schedule->>'endDate', ''), '9999-12-31')
    AND extract(dow from d.dt::date)::int IN (
     SELECT value::int FROM jsonb_array_elements_text(g.schedule->'days') WHERE g.schedule->>'mode' = 'cycle'
     UNION
     SELECT kv.key::int FROM jsonb_array_elements(g.schedule->'weeks') wk CROSS JOIN LATERAL jsonb_each_text(wk) kv WHERE g.schedule->>'mode' = 'weekly_cycles' AND kv.value IS NOT NULL AND kv.value <> ''
    )
    AND NOT EXISTS (SELECT 1 FROM exceptions x WHERE x.group_id = g.id AND x.original_date = d.dt)
  UNION ALL
  SELECT id AS owner_id, name, dt, original_date, tm
  FROM exceptions
  WHERE NOT cancelled AND dt IN (SELECT dt FROM dates)
 )
 SELECT min(a.name) INTO conflict_name
 FROM slots a
 JOIN slots b
   ON (a.owner_id, a.original_date) < (b.owner_id, b.original_date)
  AND a.dt = b.dt
  AND a.tm = b.tm;
 IF conflict_name IS NOT NULL THEN
  RAISE EXCEPTION 'Horário ocupado por %.', conflict_name USING ERRCODE = '23505', CONSTRAINT = 'bulbulks_agenda_unique';
 END IF;
END $$;
-- statement boundary
CREATE OR REPLACE VIEW notification_feed.routines AS
SELECT t.user_id, t.id, t.payload->'days' AS days, t.payload->>'time' AS time,
       coalesce(t.payload->'scheduleExceptions', '[]'::jsonb) AS exceptions,
       g.id AS group_id, g.schedule AS group_schedule
FROM public.training_items t
JOIN public.routine_groups g ON g.user_id = t.user_id AND g.id = (t.payload->>'groupId')::uuid
WHERE t.kind = 'routine'
  AND NOT g.archived
  AND NOT g.deleted
  AND NOT coalesce((t.payload->>'archived')::boolean, false);
-- statement boundary
ALTER TABLE diet_meals ADD COLUMN IF NOT EXISTS routine_group_id uuid;
-- statement boundary
ALTER TABLE diet_meals DROP CONSTRAINT IF EXISTS diet_meals_training_schedule_check;
-- statement boundary
ALTER TABLE diet_meals ADD CONSTRAINT diet_meals_training_schedule_check CHECK (
 (schedule_type IN ('before_workout', 'after_workout')) = ((training_id IS NOT NULL) <> (routine_group_id IS NOT NULL))
 AND (schedule_type IN ('before_workout', 'after_workout')) = (offset_seconds IS NOT NULL)
);
