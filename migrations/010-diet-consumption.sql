BEGIN;
CREATE TABLE IF NOT EXISTS diet_targets (
 user_id text NOT NULL,effective_from date NOT NULL,energy_kcal numeric(10,3) CHECK(energy_kcal>0),protein_g numeric(10,3) CHECK(protein_g>0),carbs_g numeric(10,3) CHECK(carbs_g>0),fat_g numeric(10,3) CHECK(fat_g>0),
 PRIMARY KEY(user_id,effective_from)
);
CREATE TABLE IF NOT EXISTS diet_recipes (
 user_id text NOT NULL,id uuid NOT NULL,name varchar(150) NOT NULL,servings integer NOT NULL CHECK(servings BETWEEN 1 AND 1000),duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 0 AND 3599999),instructions varchar(5000) NOT NULL DEFAULT '',archived boolean NOT NULL DEFAULT false,
 PRIMARY KEY(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_recipe_items (
 user_id text NOT NULL,recipe_id uuid NOT NULL,position integer NOT NULL CHECK(position>=0),food_id uuid NOT NULL,quantity numeric(12,3) NOT NULL CHECK(quantity>0),unit text NOT NULL CHECK(unit IN ('g','kg','ml','l','unit','serving')),
 PRIMARY KEY(user_id,recipe_id,position),FOREIGN KEY(user_id,recipe_id) REFERENCES diet_recipes(user_id,id),FOREIGN KEY(user_id,food_id) REFERENCES diet_foods(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_consumption (
 user_id text NOT NULL,id uuid NOT NULL,meal_id uuid,log_date date NOT NULL,name varchar(150) NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,id),UNIQUE(user_id,meal_id,log_date),FOREIGN KEY(user_id,meal_id) REFERENCES diet_meals(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_consumption_items (
 user_id text NOT NULL,consumption_id uuid NOT NULL,position integer NOT NULL,food_id uuid NOT NULL,food_name varchar(150) NOT NULL,quantity numeric(12,3) NOT NULL CHECK(quantity>0),unit text NOT NULL CHECK(unit IN ('g','kg','ml','l','unit','serving')),
 energy_kcal numeric(12,3),protein_g numeric(12,3),carbs_g numeric(12,3),fat_g numeric(12,3),
 PRIMARY KEY(user_id,consumption_id,position),FOREIGN KEY(user_id,consumption_id) REFERENCES diet_consumption(user_id,id) ON DELETE CASCADE,FOREIGN KEY(user_id,food_id) REFERENCES diet_foods(user_id,id)
);
CREATE INDEX IF NOT EXISTS diet_consumption_day ON diet_consumption(user_id,log_date);
COMMIT;