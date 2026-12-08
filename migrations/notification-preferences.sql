CREATE TABLE IF NOT EXISTS public.weight_entries (
 user_id text NOT NULL,id uuid NOT NULL,weight_grams integer NOT NULL CHECK(weight_grams BETWEEN 1 AND 1000000),
 measured_at timestamptz NOT NULL,note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,id)
);
CREATE INDEX IF NOT EXISTS weight_entries_user_date ON public.weight_entries(user_id,measured_at DESC,id);
CREATE TABLE IF NOT EXISTS public.weight_preferences (
 user_id text PRIMARY KEY,goal_grams integer CHECK(goal_grams BETWEEN 1 AND 1000000),
 goal_date date,reminder jsonb,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.notification_preferences (
 user_id text PRIMARY KEY, prompted boolean NOT NULL DEFAULT false,
 training boolean NOT NULL DEFAULT false,weighing boolean NOT NULL DEFAULT false,
 timezone text NOT NULL DEFAULT 'UTC',updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.notification_devices (
 endpoint text PRIMARY KEY,user_id text NOT NULL,subscription jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_devices_user ON public.notification_devices(user_id);
CREATE SCHEMA IF NOT EXISTS notification_feed;
CREATE OR REPLACE VIEW notification_feed.preferences AS SELECT n.user_id,n.training,n.weighing,n.timezone,w.reminder FROM public.notification_preferences n LEFT JOIN public.weight_preferences w USING(user_id);
CREATE OR REPLACE VIEW notification_feed.devices AS SELECT user_id,endpoint,subscription FROM public.notification_devices;
CREATE OR REPLACE VIEW notification_feed.weight_dates AS SELECT user_id,measured_at FROM public.weight_entries;
CREATE OR REPLACE VIEW notification_feed.routines AS SELECT t.user_id,t.id,t.payload->'days' AS days,t.payload->>'time' AS time,coalesce(t.payload->'scheduleExceptions','[]'::jsonb) AS exceptions FROM public.training_items t JOIN public.routine_groups g ON g.user_id=t.user_id AND g.id=(t.payload->>'groupId')::uuid WHERE t.kind='routine' AND NOT g.archived AND NOT g.deleted AND NOT coalesce((t.payload->>'archived')::boolean,false);
CREATE OR REPLACE VIEW notification_feed.workouts AS SELECT user_id,payload->>'occurrenceKey' AS occurrence_key,payload->>'routineId' AS routine_id,CASE WHEN jsonb_typeof(payload->'startedAt')='number' THEN to_timestamp((payload->>'startedAt')::double precision/1000) END AS started_at FROM public.training_items WHERE kind='workout';
