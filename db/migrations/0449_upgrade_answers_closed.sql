-- UPGRADE-REPAIR-1: answering a newer version of ours stays closed in the real
-- sign-in until its own yes. The server refuses it; here the row itself does, so
-- that no other way in opens it. One later migration takes this trigger off.
-- What the sign-in is asked for is whether this company has staff accounts.
CREATE FUNCTION north_star_internal.upgrade_answers_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF convert_from(NEW.payload,'UTF8')::jsonb ? 'answers'
    AND EXISTS (SELECT FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id)) THEN
    RAISE EXCEPTION 'upgrade.answersClosed' USING DETAIL='Answering a new version is not open here yet.'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.upgrade_answers_closed() FROM PUBLIC;
CREATE TRIGGER upgrade_answers_closed BEFORE INSERT ON platform.customization_upgrades
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.upgrade_answers_closed();
