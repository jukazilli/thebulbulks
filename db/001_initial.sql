CREATE TABLE IF NOT EXISTS training_items (user_id text NOT NULL, id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('routine','workout')), payload jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,id));
ALTER TABLE training_items ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS training_items_user_kind ON training_items(user_id,kind,updated_at DESC);
