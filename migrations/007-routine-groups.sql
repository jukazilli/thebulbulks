CREATE TABLE IF NOT EXISTS routine_groups (user_id text NOT NULL,id uuid NOT NULL,name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),modality text NOT NULL CHECK(modality IN ('Musculação','HYROX','Cardio','Boxer')), archived boolean NOT NULL DEFAULT false,deleted boolean NOT NULL DEFAULT false,revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,id));
-- statement boundary
CREATE TABLE IF NOT EXISTS agenda_write_guards (user_id text PRIMARY KEY,revision bigint NOT NULL DEFAULT 0);
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_lock_agenda(uid text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN INSERT INTO agenda_write_guards(user_id) VALUES(uid) ON CONFLICT(user_id) DO UPDATE SET revision=agenda_write_guards.revision+1; END $$;
-- statement boundary
INSERT INTO routine_groups(user_id,id,name,modality) SELECT DISTINCT user_id,md5(user_id||':bulbulks:group:'||(payload->>'modality'))::uuid,payload->>'modality',payload->>'modality' FROM training_items WHERE kind='routine' ON CONFLICT DO NOTHING;
-- statement boundary
UPDATE training_items SET payload=jsonb_set(payload,'{groupId}',to_jsonb(md5(user_id||':bulbulks:group:'||(payload->>'modality'))::uuid::text)),revision=revision+1,updated_at=now() WHERE kind='routine' AND NOT(payload ? 'groupId');
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_validate_agenda(uid text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE conflict_name text;
BEGIN
 WITH active AS (SELECT t.id,t.payload FROM training_items t JOIN routine_groups g ON g.user_id=t.user_id AND g.id=(t.payload->>'groupId')::uuid WHERE t.user_id=uid AND t.kind='routine' AND NOT g.archived AND NOT g.deleted AND NOT coalesce((t.payload->>'archived')::boolean,false)),
 weekly AS (SELECT id,payload->>'name' name,d.value::int weekday,payload->>'time' tm FROM active CROSS JOIN LATERAL (SELECT DISTINCT value FROM jsonb_array_elements_text(payload->'days')) d)
 SELECT min(a.name) INTO conflict_name FROM weekly a JOIN weekly b ON a.id<b.id AND a.weekday=b.weekday AND a.tm=b.tm;
 IF conflict_name IS NOT NULL THEN RAISE EXCEPTION 'Horário ocupado por %.',conflict_name USING ERRCODE='23505',CONSTRAINT='bulbulks_agenda_unique'; END IF;
 WITH active AS (SELECT t.id,t.payload FROM training_items t JOIN routine_groups g ON g.user_id=t.user_id AND g.id=(t.payload->>'groupId')::uuid WHERE t.user_id=uid AND t.kind='routine' AND NOT g.archived AND NOT g.deleted AND NOT coalesce((t.payload->>'archived')::boolean,false)),
 exceptions AS (SELECT a.id,a.payload->>'name' name,x->>'originalDate' original_date,x->>'date' dt,x->>'time' tm,coalesce((x->>'cancelled')::boolean,false) cancelled FROM active a CROSS JOIN LATERAL jsonb_array_elements(coalesce(a.payload->'scheduleExceptions','[]'::jsonb)) x),
 dates AS (SELECT DISTINCT dt FROM exceptions WHERE dt >= to_char(now() AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')),
 slots AS (SELECT a.id,a.payload->>'name' name,d.dt,d.dt original_date,a.payload->>'time' tm FROM active a CROSS JOIN dates d WHERE a.payload->'days' @> jsonb_build_array(extract(dow from d.dt::date)::int) AND NOT EXISTS(SELECT 1 FROM exceptions x WHERE x.id=a.id AND x.original_date=d.dt)
 UNION ALL SELECT id,name,dt,original_date,tm FROM exceptions WHERE NOT cancelled AND dt IN(SELECT dt FROM dates))
 SELECT min(a.name) INTO conflict_name FROM slots a JOIN slots b ON (a.id,a.original_date)<(b.id,b.original_date) AND a.dt=b.dt AND a.tm=b.tm;
 IF conflict_name IS NOT NULL THEN RAISE EXCEPTION 'Horário ocupado por %.',conflict_name USING ERRCODE='23505',CONSTRAINT='bulbulks_agenda_unique'; END IF;
END $$;
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_training_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE gid uuid; m text;
BEGIN
 IF TG_OP='DELETE' THEN IF OLD.kind='routine' THEN PERFORM bulbulks_lock_agenda(OLD.user_id); END IF; RETURN OLD; END IF;
 IF NEW.kind<>'routine' THEN RETURN NEW; END IF;
 PERFORM bulbulks_lock_agenda(NEW.user_id);
 m:=NEW.payload->>'modality';
 IF NOT (NEW.payload ? 'groupId') AND TG_OP='UPDATE' AND OLD.payload ? 'groupId' AND OLD.payload->>'modality'=m THEN NEW.payload:=jsonb_set(NEW.payload,'{groupId}',OLD.payload->'groupId'); END IF;
 IF NOT (NEW.payload ? 'archived') AND TG_OP='UPDATE' AND OLD.payload ? 'archived' THEN NEW.payload:=jsonb_set(NEW.payload,'{archived}',OLD.payload->'archived'); END IF;
 IF NEW.payload->>'groupId' IS NULL THEN
 gid:=md5(NEW.user_id||':bulbulks:group:'||m)::uuid;
 INSERT INTO routine_groups(user_id,id,name,modality) VALUES(NEW.user_id,gid,m,m) ON CONFLICT DO NOTHING;
 NEW.payload:=jsonb_set(NEW.payload,'{groupId}',to_jsonb(gid::text));
 ELSE gid:=(NEW.payload->>'groupId')::uuid; END IF;
 IF NOT EXISTS(SELECT 1 FROM routine_groups g WHERE g.user_id=NEW.user_id AND g.id=gid AND g.modality=m AND (NOT g.deleted OR (TG_OP='UPDATE' AND OLD.payload->>'groupId'=gid::text))) THEN RAISE EXCEPTION 'Rotina indisponível.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_training_after() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='routine' THEN PERFORM bulbulks_validate_agenda(NEW.user_id); END IF; RETURN NEW; END $$;
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_group_before() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM bulbulks_lock_agenda(NEW.user_id); IF TG_OP='UPDATE' AND (NEW.modality<>OLD.modality OR NEW.user_id<>OLD.user_id OR NEW.id<>OLD.id) THEN RAISE EXCEPTION 'Modalidade da rotina não pode ser alterada.' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_group_after() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM bulbulks_validate_agenda(NEW.user_id); RETURN NEW; END $$;
-- statement boundary
CREATE TRIGGER bulbulks_training_before_trigger BEFORE INSERT OR UPDATE OR DELETE ON training_items FOR EACH ROW EXECUTE FUNCTION bulbulks_training_before();
-- statement boundary
CREATE TRIGGER bulbulks_training_after_trigger AFTER INSERT OR UPDATE ON training_items FOR EACH ROW EXECUTE FUNCTION bulbulks_training_after();
-- statement boundary
CREATE TRIGGER bulbulks_group_before_trigger BEFORE INSERT OR UPDATE ON routine_groups FOR EACH ROW EXECUTE FUNCTION bulbulks_group_before();
-- statement boundary
CREATE TRIGGER bulbulks_group_after_trigger AFTER INSERT OR UPDATE ON routine_groups FOR EACH ROW EXECUTE FUNCTION bulbulks_group_after();
