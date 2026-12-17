BEGIN;
CREATE TABLE IF NOT EXISTS public.body_measurements (
  user_id text NOT NULL,
  id uuid NOT NULL,
  part text NOT NULL CHECK (part IN (
    'shoulders','chest','waist','abdomen','glutes',
    'arm','forearm','thigh','calf'
  )),
  side text NOT NULL DEFAULT 'center' CHECK (side IN ('center','left','right')),
  value_mm integer NOT NULL CHECK (value_mm BETWEEN 50 AND 3000),
  measured_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  CHECK (
    (part IN ('shoulders','chest','waist','abdomen','glutes') AND side = 'center')
    OR (part IN ('arm','forearm','thigh','calf') AND side IN ('left','right'))
  )
);
CREATE INDEX IF NOT EXISTS body_measurements_user_part_date
  ON public.body_measurements (user_id, part, side, measured_at DESC, id);
COMMIT;
