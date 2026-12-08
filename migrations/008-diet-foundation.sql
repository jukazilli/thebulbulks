BEGIN;
-- All private references include user_id; no cross-account foreign keys.
CREATE TABLE IF NOT EXISTS diet_foods (
 user_id text NOT NULL,id uuid NOT NULL,name varchar(150) NOT NULL CHECK(length(trim(name))>0),
 preparation text NOT NULL CHECK(preparation IN ('raw','prepared','packaged')),
 basis_unit text NOT NULL CHECK(basis_unit IN ('g','ml','unit','serving')),
 basis_quantity numeric(12,3) NOT NULL CHECK(basis_quantity>0 AND basis_quantity<=100000),
 energy_kcal numeric(10,3) CHECK(energy_kcal>=0),protein_g numeric(10,3) CHECK(protein_g>=0),
 carbs_g numeric(10,3) CHECK(carbs_g>=0),fat_g numeric(10,3) CHECK(fat_g>=0),
 source varchar(200) NOT NULL DEFAULT '',archived boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_plans (
 user_id text NOT NULL,id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_plan_versions (
 user_id text NOT NULL,id uuid NOT NULL,plan_id uuid NOT NULL,name varchar(150) NOT NULL CHECK(length(trim(name))>0),
 effective_from date NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,id),UNIQUE(user_id,plan_id,effective_from),
 FOREIGN KEY(user_id,plan_id) REFERENCES diet_plans(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_schedule (
 user_id text NOT NULL,weekday smallint NOT NULL CHECK(weekday BETWEEN 1 AND 7),effective_from date NOT NULL,
 version_id uuid NOT NULL,PRIMARY KEY(user_id,weekday,effective_from),
 FOREIGN KEY(user_id,version_id) REFERENCES diet_plan_versions(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_meals (
 user_id text NOT NULL,id uuid NOT NULL,version_id uuid NOT NULL,name varchar(150) NOT NULL CHECK(length(trim(name))>0),
 position integer NOT NULL CHECK(position>=0),schedule_type text NOT NULL CHECK(schedule_type IN ('fixed','flexible')),
 meal_time time(0), CHECK((schedule_type='fixed')=(meal_time IS NOT NULL)),
 PRIMARY KEY(user_id,id),UNIQUE(user_id,version_id,position),
 FOREIGN KEY(user_id,version_id) REFERENCES diet_plan_versions(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_meal_items (
 user_id text NOT NULL,id uuid NOT NULL,meal_id uuid NOT NULL,food_id uuid NOT NULL,position integer NOT NULL CHECK(position>=0),
 quantity numeric(12,3) NOT NULL CHECK(quantity>0 AND quantity<=100000),
 unit text NOT NULL CHECK(unit IN ('g','kg','ml','l','unit','serving')),
 food_name varchar(150) NOT NULL,preparation text NOT NULL,
 energy_kcal numeric(12,3),protein_g numeric(12,3),carbs_g numeric(12,3),fat_g numeric(12,3),
 PRIMARY KEY(user_id,id),UNIQUE(user_id,meal_id,position),
 FOREIGN KEY(user_id,meal_id) REFERENCES diet_meals(user_id,id),
 FOREIGN KEY(user_id,food_id) REFERENCES diet_foods(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_logs (
 user_id text NOT NULL,meal_id uuid NOT NULL,log_date date NOT NULL,completed boolean NOT NULL DEFAULT false,
 recorded_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,meal_id,log_date),
 FOREIGN KEY(user_id,meal_id) REFERENCES diet_meals(user_id,id)
);
CREATE INDEX IF NOT EXISTS diet_logs_user_day ON diet_logs(user_id,log_date);
CREATE INDEX IF NOT EXISTS diet_schedule_lookup ON diet_schedule(user_id,weekday,effective_from DESC);
COMMIT;
