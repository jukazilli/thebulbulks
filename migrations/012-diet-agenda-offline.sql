BEGIN;
ALTER TABLE diet_meals ADD COLUMN IF NOT EXISTS training_id uuid;
ALTER TABLE diet_meals ADD COLUMN IF NOT EXISTS offset_seconds integer CHECK(offset_seconds BETWEEN 0 AND 86400);
ALTER TABLE diet_meals DROP CONSTRAINT IF EXISTS diet_meals_schedule_type_check;
ALTER TABLE diet_meals ADD CONSTRAINT diet_meals_schedule_type_check CHECK(schedule_type IN ('fixed','flexible','before_workout','after_workout'));
ALTER TABLE diet_meals ADD CONSTRAINT diet_meals_training_schedule_check CHECK ((schedule_type IN ('before_workout','after_workout'))=(training_id IS NOT NULL) AND (training_id IS NULL)=(offset_seconds IS NULL));
ALTER TABLE diet_logs ADD COLUMN IF NOT EXISTS sync_revision uuid NOT NULL DEFAULT gen_random_uuid();
COMMIT;