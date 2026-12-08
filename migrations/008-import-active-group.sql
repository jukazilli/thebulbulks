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
 IF EXISTS(SELECT 1 FROM routine_groups WHERE user_id=NEW.user_id AND id=gid AND (archived OR deleted)) THEN SELECT id INTO gid FROM routine_groups WHERE user_id=NEW.user_id AND modality=m AND name=m AND NOT archived AND NOT deleted ORDER BY updated_at DESC LIMIT 1; IF gid IS NULL THEN gid:=gen_random_uuid(); END IF; END IF;
 INSERT INTO routine_groups(user_id,id,name,modality) VALUES(NEW.user_id,gid,m,m) ON CONFLICT DO NOTHING;
 NEW.payload:=jsonb_set(NEW.payload,'{groupId}',to_jsonb(gid::text));
 ELSE gid:=(NEW.payload->>'groupId')::uuid; END IF;
 IF NOT EXISTS(SELECT 1 FROM routine_groups g WHERE g.user_id=NEW.user_id AND g.id=gid AND g.modality=m AND (NOT g.deleted OR (TG_OP='UPDATE' AND OLD.payload->>'groupId'=gid::text))) THEN RAISE EXCEPTION 'Rotina indisponível.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
