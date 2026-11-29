-- Each assignment is also its audit row. A release can change its eligible
-- type without rewriting an older assignment or its original attribution.
CREATE TABLE platform.staff_record_links (
  link_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, principal_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  previous_principal_id uuid, linked_by uuid NOT NULL, linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  unlinked_by uuid, unlinked_at timestamptz,
  CHECK ((unlinked_by IS NULL) = (unlinked_at IS NULL)),
  FOREIGN KEY (tenant_id,environment_id,principal_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,previous_principal_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,linked_by) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,unlinked_by) REFERENCES platform.staff_accounts
);
CREATE UNIQUE INDEX staff_record_link_live_account ON platform.staff_record_links
  (tenant_id,environment_id,principal_id) WHERE unlinked_at IS NULL;
CREATE UNIQUE INDEX staff_record_link_live_target ON platform.staff_record_links
  (tenant_id,environment_id,entity_id,record_id) WHERE unlinked_at IS NULL;
ALTER TABLE platform.staff_record_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.staff_record_links FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_links ON platform.staff_record_links USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.staff_record_links FROM PUBLIC;
CREATE TRIGGER preserve_link_history BEFORE DELETE OR TRUNCATE ON platform.staff_record_links
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

-- Only internal callers may choose the lock strength. The live pointer pins
-- the declaration, and matching rows stay eligible until the caller commits.
CREATE FUNCTION north_star_internal.staff_record_target(t uuid,e uuid,record_key uuid,assigning boolean)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; eligible jsonb; related text := ''; present boolean; BEGIN
  PERFORM FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  target := platform.document_storage(t,e)->'accountLinkTarget';
  IF target IS NULL THEN RETURN NULL; END IF;
  eligible := target->'eligibility';
  IF eligible IS NOT NULL THEN
    IF eligible->'optionsDeclared' IS DISTINCT FROM 'true'::jsonb THEN RETURN NULL; END IF;
    related := format(' AND EXISTS (SELECT FROM north_star_module.%I q
      WHERE (q.tenant_id,q.environment_id)=(p.tenant_id,p.environment_id)
      AND q.%I=p.%I AND q.%I IS NULL AND to_jsonb(q) @> $4 FOR SHARE OF q)',
      eligible->>'table',eligible->>'relation',target->>'id',eligible->>'archivedAt'); END IF;
  EXECUTE format('SELECT true FROM north_star_module.%I p
    WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.%I=$3 AND p.%I IS NULL%s %s',
    target->>'table',target->>'id',target->>'archivedAt',related,
    CASE WHEN assigning THEN 'FOR NO KEY UPDATE OF p' ELSE 'FOR SHARE OF p' END)
    INTO present USING t,e,record_key,eligible->'matches';
  IF present THEN RETURN target->>'entityId'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_record_target(uuid,uuid,uuid,boolean) FROM PUBLIC;

-- One identity-origin writer for both actions. The actor comes from the live
-- identity handle. X42 S2 can supply a granted permission at the owner check.
CREATE FUNCTION platform.staff_change_record_link(handle bytea,subject uuid,record_key uuid,assigning boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := nullif(current_setting('north_star.tenant_id',true),'')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id',true),'')::uuid;
  actor uuid; s platform.staff_sessions; observed timestamptz; entity text; prior uuid; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR assigning IS NULL THEN
    RAISE EXCEPTION 'staff record link refused'; END IF;
  SELECT principal_id INTO actor FROM platform.staff_sessions
    WHERE (tenant_id,environment_id,identity_digest)=(t,e,handle);
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,actor)
    AND status='active' FOR SHARE;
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
REVOKE ALL ON FUNCTION platform.staff_change_record_link(bytea,uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_change_record_link(bytea,uuid,uuid,boolean) TO north_star_identity;

CREATE FUNCTION platform.staff_linked_record() RETURNS TABLE(entity_id text,record_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := nullif(current_setting('north_star.tenant_id',true),'')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id',true),'')::uuid;
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  link platform.staff_record_links; BEGIN
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)
    AND status='active' FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT l.* INTO link FROM platform.staff_record_links l
    WHERE (l.tenant_id,l.environment_id,l.principal_id)=(t,e,p) AND l.unlinked_at IS NULL FOR SHARE;
  IF FOUND AND north_star_internal.staff_record_target(t,e,link.record_id,false)=link.entity_id THEN
    RETURN QUERY SELECT link.entity_id,link.record_id; END IF; END $$;
REVOKE ALL ON FUNCTION platform.staff_linked_record() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_linked_record() TO north_star_runtime;
