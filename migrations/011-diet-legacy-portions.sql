BEGIN;
ALTER TABLE diet_meals ADD COLUMN IF NOT EXISTS legacy_energy_kcal numeric(10,3) CHECK(legacy_energy_kcal>=0);
ALTER TABLE diet_meals ADD COLUMN IF NOT EXISTS legacy_protein_g numeric(10,3) CHECK(legacy_protein_g>=0);
ALTER TABLE diet_meals ADD COLUMN IF NOT EXISTS schedule_note varchar(150);
CREATE TABLE IF NOT EXISTS diet_legacy_imports (
 user_id text PRIMARY KEY, imported_at timestamptz NOT NULL DEFAULT now(),source_version text NOT NULL,import_id uuid NOT NULL
);
CREATE TABLE IF NOT EXISTS diet_prep_portions (
 user_id text NOT NULL,batch_id uuid NOT NULL,id uuid NOT NULL,meal_id uuid NOT NULL,name varchar(150) NOT NULL,
 portions integer NOT NULL CHECK(portions BETWEEN 1 AND 14),assembled integer NOT NULL DEFAULT 0 CHECK(assembled>=0 AND assembled<=portions),
 ingredients jsonb NOT NULL CHECK(jsonb_typeof(ingredients)='array'),PRIMARY KEY(user_id,id),UNIQUE(user_id,batch_id,meal_id),
 FOREIGN KEY(user_id,batch_id) REFERENCES diet_prep_batches(user_id,id),FOREIGN KEY(user_id,meal_id) REFERENCES diet_meals(user_id,id)
);
ALTER TABLE diet_recipes ALTER COLUMN duration_seconds DROP NOT NULL;
ALTER TABLE diet_prep_batches ALTER COLUMN prep_time DROP NOT NULL;
ALTER TABLE diet_prep_batches ALTER COLUMN duration_seconds DROP NOT NULL;
ALTER TABLE diet_shopping_items ALTER COLUMN quantity DROP NOT NULL;
ALTER TABLE diet_shopping_items ADD COLUMN IF NOT EXISTS quantity_note varchar(150);
COMMIT;