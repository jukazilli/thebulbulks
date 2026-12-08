LOCK TABLE training_items, routine_groups IN SHARE ROW EXCLUSIVE MODE;
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_routine_family(m text,n text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN m='Musculação' AND n ~* '^Musculação( [A-Z])?$' THEN 'Musculação' WHEN m='HYROX' AND n ~* '^HYROX (técnico|manhã)( [A-Z])?$' THEN 'HYROX manhã' WHEN m='HYROX' AND n ~* '^HYROX( meio[- ]dia)?( [A-Z])?$' THEN 'HYROX meio-dia' ELSE NULL END $$;
-- statement boundary
CREATE TEMP TABLE v082_group_map ON COMMIT DROP AS WITH candidates AS (SELECT t.user_id,t.id AS workout_id,g.id AS old_group,g.modality,bulbulks_routine_family(g.modality,g.name) AS family FROM training_items t JOIN routine_groups g ON g.user_id=t.user_id AND g.id::text=t.payload->>'groupId' WHERE t.kind='routine' AND NOT g.deleted AND NOT g.archived AND g.name=t.payload->>'name' AND g.id=md5(t.user_id||':bulbulks:workout-group:'||t.id::text)::uuid AND (SELECT count(*) FROM training_items x WHERE x.user_id=g.user_id AND x.kind='routine' AND x.payload->>'groupId'=g.id::text)=1) SELECT c.*,md5(c.user_id||':bulbulks:family:'||c.family)::uuid AS new_group FROM candidates c WHERE c.family IS NOT NULL;
-- statement boundary
INSERT INTO routine_groups(user_id,id,name,modality) SELECT DISTINCT user_id,new_group,family,modality FROM v082_group_map ON CONFLICT DO NOTHING;
-- statement boundary
DO $$ BEGIN IF EXISTS(SELECT 1 FROM v082_group_map m JOIN routine_groups g ON g.user_id=m.user_id AND g.id=m.new_group WHERE g.deleted OR g.archived OR g.name<>m.family OR g.modality<>m.modality) THEN RAISE EXCEPTION 'Family destination unavailable'; END IF; END $$;
-- statement boundary
UPDATE training_items t SET payload=jsonb_set(t.payload,'{groupId}',to_jsonb(m.new_group::text)),revision=t.revision+1,updated_at=now() FROM v082_group_map m WHERE t.user_id=m.user_id AND t.id=m.workout_id AND t.kind='routine';
-- statement boundary
UPDATE routine_groups g SET archived=true,deleted=true,revision=g.revision+1,updated_at=now() WHERE EXISTS(SELECT 1 FROM v082_group_map m WHERE m.user_id=g.user_id AND m.old_group=g.id) AND NOT EXISTS(SELECT 1 FROM training_items t WHERE t.user_id=g.user_id AND t.kind='routine' AND t.payload->>'groupId'=g.id::text);
-- statement boundary
CREATE OR REPLACE FUNCTION bulbulks_training_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE gid uuid; m text; family text;
BEGIN
 IF TG_OP='DELETE' THEN IF OLD.kind='routine' THEN PERFORM bulbulks_lock_agenda(OLD.user_id); END IF; RETURN OLD; END IF;
 IF NEW.kind<>'routine' THEN RETURN NEW; END IF;
 PERFORM bulbulks_lock_agenda(NEW.user_id);
 m:=NEW.payload->>'modality';
 IF NOT (NEW.payload ? 'groupId') AND TG_OP='UPDATE' AND OLD.payload ? 'groupId' AND OLD.payload->>'modality'=m THEN NEW.payload:=jsonb_set(NEW.payload,'{groupId}',OLD.payload->'groupId'); END IF;
 IF NOT (NEW.payload ? 'archived') AND TG_OP='UPDATE' AND OLD.payload ? 'archived' THEN NEW.payload:=jsonb_set(NEW.payload,'{archived}',OLD.payload->'archived'); END IF;
 IF NEW.payload->>'groupId' IS NULL THEN
 family:=bulbulks_routine_family(m,NEW.payload->>'name');
 IF family IS NOT NULL THEN
 SELECT id INTO gid FROM routine_groups WHERE user_id=NEW.user_id AND modality=m AND name=family AND NOT archived AND NOT deleted ORDER BY (id=md5(NEW.user_id||':bulbulks:family:'||family)::uuid) DESC,id LIMIT 1;
 IF gid IS NULL THEN
 gid:=md5(NEW.user_id||':bulbulks:family:'||family)::uuid;
 IF EXISTS(SELECT 1 FROM routine_groups WHERE user_id=NEW.user_id AND id=gid) THEN gid:=gen_random_uuid(); END IF;
 INSERT INTO routine_groups(user_id,id,name,modality) VALUES(NEW.user_id,gid,family,m);
 END IF;
 ELSE
 gid:=md5(NEW.user_id||':bulbulks:workout-group:'||NEW.id::text)::uuid;
 INSERT INTO routine_groups(user_id,id,name,modality) VALUES(NEW.user_id,gid,NEW.payload->>'name',m) ON CONFLICT DO NOTHING;
 END IF;
 NEW.payload:=jsonb_set(NEW.payload,'{groupId}',to_jsonb(gid::text));
 ELSE gid:=(NEW.payload->>'groupId')::uuid; END IF;
 IF NOT EXISTS(SELECT 1 FROM routine_groups g WHERE g.user_id=NEW.user_id AND g.id=gid AND g.modality=m AND ((NOT g.deleted AND NOT g.archived) OR (TG_OP='UPDATE' AND OLD.payload->>'groupId'=gid::text))) THEN RAISE EXCEPTION 'Rotina indisponível.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- statement boundary
DO $$ DECLARE u text; BEGIN FOR u IN SELECT DISTINCT user_id FROM v082_group_map LOOP PERFORM bulbulks_validate_agenda(u); END LOOP; END $$;
