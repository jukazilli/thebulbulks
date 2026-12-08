BEGIN;
CREATE TABLE IF NOT EXISTS weight_entries (
  user_id text NOT NULL, id uuid NOT NULL, weight_grams integer NOT NULL CHECK(weight_grams BETWEEN 1 AND 1000000),
  measured_at timestamptz NOT NULL, note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,id)
);
CREATE INDEX IF NOT EXISTS weight_entries_user_date ON weight_entries(user_id,measured_at DESC,id);
CREATE TABLE IF NOT EXISTS weight_preferences (
  user_id text PRIMARY KEY, goal_grams integer CHECK(goal_grams BETWEEN 1 AND 1000000),
  goal_date date, reminder jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
