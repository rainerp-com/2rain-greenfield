-- X6 W2/W5. An ended assignment is history: no role can rewrite it. The writer
-- also refuses an actor inside recovery cool-off, as every other owner act on
-- a staff account does. Reads in a read-only snapshot resolve without locks.

CREATE FUNCTION platform.refuse_staff_record_link_rewrite() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF OLD.unlinked_at IS NOT NULL OR NEW.unlinked_at IS NULL
    OR (NEW.link_id,NEW.tenant_id,NEW.environment_id,NEW.principal_id,NEW.entity_id,NEW.record_id,
        NEW.previous_principal_id,NEW.linked_by,NEW.linked_at)
      IS DISTINCT FROM
       (OLD.link_id,OLD.tenant_id,OLD.environment_id,OLD.principal_id,OLD.entity_id,OLD.record_id,
        OLD.previous_principal_id,OLD.linked_by,OLD.linked_at) THEN
    RAISE EXCEPTION 'staff record link history is append-only'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION platform.refuse_staff_record_link_rewrite() FROM PUBLIC;
CREATE TRIGGER preserve_link_rows BEFORE UPDATE ON platform.staff_record_links
  FOR EACH ROW EXECUTE FUNCTION platform.refuse_staff_record_link_rewrite();

CREATE OR REPLACE FUNCTION platform.staff_change_record_link(handle bytea,subject uuid,record_key uuid,assigning boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := nullif(current_setting('north_star.tenant_id',true),'')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id',true),'')::uuid;
  actor uuid; s platform.staff_sessions; observed timestamptz; entity text; prior uuid; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR assigning IS NULL THEN
    RAISE EXCEPTION 'staff record link refused'; END IF;
  SELECT principal_id INTO actor FROM platform.staff_sessions
    WHERE (tenant_id,environment_id,identity_digest)=(t,e,handle);
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,actor)
    AND status='active' AND (decisions_after IS NULL OR decisions_after<=clock_timestamp()) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'staff record link refused'; END IF;
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,subject)
    AND (NOT assigning OR status='active') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'staff record link refused'; END IF;
  SELECT * INTO s FROM platform.staff_sessions
    WHERE (tenant_id,environment_id,principal_id,identity_digest)=(t,e,actor,handle) AND revoked_at IS NULL FOR SHARE;
  PERFORM FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,actor)
      AND m.legal_entity_id IS NULL AND r.role_key='staff-owner' AND m.revoked_at IS NULL AND r.revoked_at IS NULL
    FOR SHARE OF m,r;
  IF NOT FOUND THEN RAISE EXCEPTION 'staff record link refused'; END IF;
  observed := platform.staff_observed_time();
  IF s.family_id IS NULL OR observed IS NULL OR observed<s.last_activity
    OR observed>=least(s.absolute_deadline,s.last_activity+interval '30 minutes') THEN
    RAISE EXCEPTION 'staff record link refused'; END IF;

  IF assigning THEN
    entity := north_star_internal.staff_record_target(t,e,record_key,true);
    IF entity IS NULL THEN RAISE EXCEPTION 'staff record link refused'; END IF;
    SELECT principal_id INTO prior FROM platform.staff_record_links
      WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,entity,record_key) ORDER BY link_id DESC LIMIT 1;
    INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,previous_principal_id,linked_by)
      VALUES(t,e,subject,entity,record_key,prior,actor);
  ELSE
    UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(),unlinked_by=actor
      WHERE (tenant_id,environment_id,principal_id,record_id)=(t,e,subject,record_key) AND unlinked_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'staff record link refused'; END IF; END IF;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'staff record link refused'; END $$;

-- The same predicates as 0123's helper and resolver, without row locks: a
-- READ ONLY snapshot cannot take FOR SHARE. A write that must hold the link
-- keeps using the locking resolver in its own transaction.
CREATE FUNCTION north_star_internal.staff_record_target_read(t uuid,e uuid,record_key uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; eligible jsonb; related text := ''; present boolean; BEGIN
  PERFORM FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e);
  IF NOT FOUND THEN RETURN NULL; END IF;
  target := platform.document_storage(t,e)->'accountLinkTarget';
  IF target IS NULL THEN RETURN NULL; END IF;
  eligible := target->'eligibility';
  IF eligible IS NOT NULL THEN
    IF eligible->'optionsDeclared' IS DISTINCT FROM 'true'::jsonb THEN RETURN NULL; END IF;
    related := format(' AND EXISTS (SELECT FROM north_star_module.%I q
      WHERE (q.tenant_id,q.environment_id)=(p.tenant_id,p.environment_id)
      AND q.%I=p.%I AND q.%I IS NULL AND to_jsonb(q) @> $4)',
      eligible->>'table',eligible->>'relation',target->>'id',eligible->>'archivedAt'); END IF;
  EXECUTE format('SELECT true FROM north_star_module.%I p
    WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.%I=$3 AND p.%I IS NULL%s',
    target->>'table',target->>'id',target->>'archivedAt',related)
    INTO present USING t,e,record_key,eligible->'matches';
  IF present THEN RETURN target->>'entityId'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_record_target_read(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION north_star_internal.staff_linked_record_read() RETURNS TABLE(entity_id text,record_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := nullif(current_setting('north_star.tenant_id',true),'')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id',true),'')::uuid;
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  link platform.staff_record_links; BEGIN
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)
    AND status='active';
  IF NOT FOUND THEN RETURN; END IF;
  SELECT l.* INTO link FROM platform.staff_record_links l
    WHERE (l.tenant_id,l.environment_id,l.principal_id)=(t,e,p) AND l.unlinked_at IS NULL;
  IF FOUND AND north_star_internal.staff_record_target_read(t,e,link.record_id)=link.entity_id THEN
    RETURN QUERY SELECT link.entity_id,link.record_id; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_linked_record_read() FROM PUBLIC;
-- A list statement runs as the module read role, which resolves the viewer.
GRANT EXECUTE ON FUNCTION north_star_internal.staff_linked_record_read() TO north_star_runtime, north_star_module_runtime;

-- Who holds a declared target record, and whether it may be linked at all.
-- Only the declared target entity answers; any other entity yields no row.
CREATE FUNCTION platform.staff_record_link_state(target_entity text,record_key uuid)
RETURNS TABLE(eligible boolean,holder text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := nullif(current_setting('north_star.tenant_id',true),'')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id',true),'')::uuid;
  target jsonb; BEGIN
  IF t IS NULL OR e IS NULL THEN RETURN; END IF;
  target := platform.document_storage(t,e)->'accountLinkTarget';
  IF target IS NULL OR target->>'entityId' IS DISTINCT FROM target_entity THEN RETURN; END IF;
  RETURN QUERY SELECT north_star_internal.staff_record_target_read(t,e,record_key) IS NOT NULL,
    (SELECT a.display_name::text FROM platform.staff_record_links l
       JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
      WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=(t,e,target_entity,record_key)
        AND l.unlinked_at IS NULL); END $$;
REVOKE ALL ON FUNCTION platform.staff_record_link_state(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_record_link_state(text,uuid) TO north_star_runtime;
