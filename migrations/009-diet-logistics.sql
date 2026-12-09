BEGIN;
CREATE TABLE IF NOT EXISTS diet_purchase_settings (
 user_id text NOT NULL,food_id uuid NOT NULL,yield_percent numeric(5,2) CHECK(yield_percent>0 AND yield_percent<=100),
 price_cents bigint CHECK(price_cents BETWEEN 0 AND 999999900),price_quantity numeric(12,3) CHECK(price_quantity>0),
 batch_prepared boolean NOT NULL DEFAULT false,
 PRIMARY KEY(user_id,food_id),FOREIGN KEY(user_id,food_id) REFERENCES diet_foods(user_id,id),
 CHECK((price_cents IS NULL)=(price_quantity IS NULL))
);
CREATE TABLE IF NOT EXISTS diet_shopping_lists (
 user_id text NOT NULL,id uuid NOT NULL,week_start date NOT NULL CHECK(extract(isodow from week_start)=1),
 budget_cents bigint CHECK(budget_cents BETWEEN 0 AND 999999900),finalized boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,id),UNIQUE(user_id,week_start)
);
CREATE TABLE IF NOT EXISTS diet_shopping_items (
 user_id text NOT NULL,id uuid NOT NULL,list_id uuid NOT NULL,food_id uuid,name varchar(150) NOT NULL,
 preparation text CHECK(preparation IN ('raw','prepared','packaged')),unit text NOT NULL CHECK(unit IN ('g','kg','ml','l','unit','serving')),
 quantity numeric(15,3) NOT NULL CHECK(quantity>0),estimated_cents bigint CHECK(estimated_cents>=0),
 actual_cents bigint CHECK(actual_cents>=0),purchased boolean NOT NULL DEFAULT false,
 derived boolean NOT NULL DEFAULT false,PRIMARY KEY(user_id,id),
 FOREIGN KEY(user_id,list_id) REFERENCES diet_shopping_lists(user_id,id),
 FOREIGN KEY(user_id,food_id) REFERENCES diet_foods(user_id,id),
 CHECK(NOT derived OR food_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS diet_prep_batches (
 user_id text NOT NULL,id uuid NOT NULL,name varchar(150) NOT NULL,prep_date date NOT NULL,prep_time time(0) NOT NULL,
 duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 0 AND 3599999),
 covers_from date NOT NULL,covers_to date NOT NULL, CHECK(covers_to BETWEEN covers_from AND covers_from+13),CHECK(prep_date<=covers_from),
 PRIMARY KEY(user_id,id)
);
CREATE TABLE IF NOT EXISTS diet_prep_tasks (
 user_id text NOT NULL,id uuid NOT NULL,batch_id uuid NOT NULL,food_id uuid,name varchar(150) NOT NULL,
 quantity numeric(15,3) CHECK(quantity>0),unit text CHECK(unit IN ('g','ml','unit','serving','kg','l')),
 completed boolean NOT NULL DEFAULT false,derived boolean NOT NULL DEFAULT false,
 PRIMARY KEY(user_id,id),FOREIGN KEY(user_id,batch_id) REFERENCES diet_prep_batches(user_id,id),
 FOREIGN KEY(user_id,food_id) REFERENCES diet_foods(user_id,id),
 CHECK((quantity IS NULL)=(unit IS NULL)),CHECK(NOT derived OR food_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS diet_shopping_items_list ON diet_shopping_items(user_id,list_id);
CREATE INDEX IF NOT EXISTS diet_prep_tasks_batch ON diet_prep_tasks(user_id,batch_id);
CREATE INDEX IF NOT EXISTS diet_prep_date ON diet_prep_batches(user_id,prep_date);
COMMIT;
