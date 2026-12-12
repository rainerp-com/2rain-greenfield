-- X5-DOCGEN-3 (docs/design-notes/X5-DOCGEN-3-DESIGN.md §Store, design read am. 1, 2):
-- the once-store of Raise. "Raised from" is stored, not inferred from a back link:
-- one row per raised record, keyed by what was raised from what -- (tenant,
-- environment, company, source record, source line or none, target record type) --
-- never by the generation, so retiring and declaring a button again raises nothing
-- new. A row is live until the raised record is archived and a press releases it.
--
-- No policy and no table grant: three SECURITY DEFINER functions are the only
-- access, tenant and environment from the trusted request context (a fourth,
-- docgen_target_permitted, reads the current policy for a built-in target).
--  1. platform.docgen_record_raised: insert-only, in the target create's
--     transaction, after the creates; each named target must be a live row of the
--     named module table. A second live row for one key is refused
--     (docgen.alreadyRaised): the floor under the press's advisory lock.
--  2. platform.docgen_raised_for: the live rows of one source (the press's read).
--  3. platform.docgen_release_raised: releases rows only for targets this
--     function itself reads as archived in the target type's own table (the named
--     table must be the active storage's table of the named type; docgen.releaseRefused
--     otherwise), so nothing can release a live raised record.
--  4. north_star_internal.docgen_restore_raised (fix round, finding 7): a restore of a raised
--     record takes its line back (clears released_at), first releasing an archived
--     re-raise; while the line has a live re-raise it answers false (the unique index
--     is the floor), so the restore refuses and no line has two live raised records.
CREATE TABLE platform.docgen_raised_records (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  source_entity_id text NOT NULL
    CHECK (source_entity_id ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  source_record_id uuid NOT NULL,
  source_line_id uuid,
  target_entity_id text NOT NULL
    CHECK (target_entity_id ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  target_record_id uuid NOT NULL,
  operation_id text NOT NULL
    CHECK (operation_id ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  request_key uuid NOT NULL,
  raised_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  released_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, target_record_id)
);
-- I1: at most one live raised record per (company, source, line, target type).
CREATE UNIQUE INDEX docgen_raised_records_once ON platform.docgen_raised_records
  (tenant_id, environment_id, legal_entity_id, source_record_id,
   coalesce(source_line_id, '00000000-0000-0000-0000-000000000000'::uuid), target_entity_id)
  WHERE released_at IS NULL;
CREATE INDEX docgen_raised_records_source ON platform.docgen_raised_records
  (tenant_id, environment_id, source_record_id) WHERE released_at IS NULL;
ALTER TABLE platform.docgen_raised_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.docgen_raised_records FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.docgen_raised_records FROM PUBLIC;

-- Rows are never deleted; an update may only set released_at, or clear it (a restore).
CREATE FUNCTION north_star_internal.docgen_raised_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.released_at IS NULL) <> (NEW.released_at IS NULL)
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.source_entity_id, NEW.source_record_id,
          NEW.source_line_id, NEW.target_entity_id, NEW.target_record_id, NEW.operation_id, NEW.request_key,
          NEW.raised_at)
       IS NOT DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.source_entity_id,
          OLD.source_record_id, OLD.source_line_id, OLD.target_entity_id, OLD.target_record_id, OLD.operation_id,
          OLD.request_key, OLD.raised_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'docgen.raisedImmutable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.docgen_raised_forward() FROM PUBLIC;
CREATE TRIGGER docgen_raised_records_forward BEFORE UPDATE OR DELETE ON platform.docgen_raised_records
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.docgen_raised_forward();

CREATE FUNCTION platform.docgen_record_raised(target_table text, rows jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  r jsonb; live boolean; BEGIN
  IF t IS NULL OR e IS NULL OR target_table !~ '^[a-z][a-z0-9_]{0,62}$' OR jsonb_typeof(rows) <> 'array'
    THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(rows) LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
        AND record_id=$3 AND archived_at IS NULL)', target_table)
      INTO live USING t, e, (r->>'targetRecordId')::uuid;
    IF NOT live THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF; BEGIN
      INSERT INTO platform.docgen_raised_records (tenant_id, environment_id, legal_entity_id, source_entity_id,
          source_record_id, source_line_id, target_entity_id, target_record_id, operation_id, request_key)
        VALUES (t, e, (r->>'legalEntityId')::uuid, r->>'sourceEntityId', (r->>'sourceRecordId')::uuid,
          (r->>'sourceLineId')::uuid, r->>'targetEntityId', (r->>'targetRecordId')::uuid, r->>'operationId',
          (r->>'requestKey')::uuid);
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'docgen.alreadyRaised'; END; END LOOP; END $$;

CREATE FUNCTION platform.docgen_raised_for(company uuid, source uuid)
RETURNS TABLE (source_line_id uuid, target_entity_id text, target_record_id uuid, request_key uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.source_line_id, d.target_entity_id, d.target_record_id, d.request_key FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id())
      AND d.legal_entity_id = company AND d.source_record_id = source AND d.released_at IS NULL
$$;

CREATE FUNCTION platform.docgen_release_raised(target_table text, target_entity text, ids uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  archived integer; changed integer; BEGIN
  IF t IS NULL OR e IS NULL OR target_table !~ '^[a-z][a-z0-9_]{0,62}$' OR coalesce(array_length(ids, 1), 0) = 0
    THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF;
  -- Finding 8: the named table is the named type's own (active storage), so
  -- "archived" is never proven in some other module table.
  IF target_table IS DISTINCT FROM (SELECT v->>'physicalTableName'
      FROM jsonb_array_elements(platform.document_storage(t, e)->'entities') v
      WHERE v->>'entityId' = target_entity AND v->>'lifecycle' = 'active')
    THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF;
  EXECUTE format('SELECT count(DISTINCT record_id) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
      AND record_id = ANY($3) AND archived_at IS NOT NULL', target_table)
    INTO archived USING t, e, ids;
  IF archived <> (SELECT count(DISTINCT x) FROM unnest(ids) x) THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF;
  UPDATE platform.docgen_raised_records d SET released_at = clock_timestamp()
    WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.target_entity_id = target_entity
      AND d.target_record_id = ANY(ids) AND d.released_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed = 0 THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF; END $$;

CREATE FUNCTION north_star_internal.docgen_restore_raised(target_entity text, target uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  claim platform.docgen_raised_records; other uuid; target_table text; live boolean; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  SELECT * INTO claim FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.target_entity_id = target_entity
      AND d.target_record_id = target AND d.released_at IS NOT NULL;
  IF NOT FOUND THEN RETURN true; END IF;
  -- The line's current raise, if any: live refuses; archived (not yet released by a
  -- press) is released here, read in the target type's own table.
  SELECT d.target_record_id INTO other FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id, d.legal_entity_id, d.source_record_id, d.target_entity_id)
        = (t, e, claim.legal_entity_id, claim.source_record_id, claim.target_entity_id)
      AND d.source_line_id IS NOT DISTINCT FROM claim.source_line_id AND d.released_at IS NULL;
  IF FOUND THEN
    SELECT v->>'physicalTableName' INTO target_table
      FROM jsonb_array_elements(platform.document_storage(t, e)->'entities') v
      WHERE v->>'entityId' = target_entity AND v->>'lifecycle' = 'active';
    IF target_table IS NULL OR target_table !~ '^[a-z][a-z0-9_]{0,62}$'
      THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
        AND record_id=$3 AND archived_at IS NULL)', target_table)
      INTO live USING t, e, other;
    IF live THEN RETURN false; END IF;
    UPDATE platform.docgen_raised_records d SET released_at = clock_timestamp()
      WHERE (d.tenant_id, d.environment_id, d.target_record_id) = (t, e, other); END IF;
  UPDATE platform.docgen_raised_records d SET released_at = NULL
    WHERE (d.tenant_id, d.environment_id, d.target_record_id) = (t, e, target);
  RETURN true;
-- The unique index is the floor under a press raising the line at the same time.
EXCEPTION WHEN unique_violation THEN RETURN false; END $$;

-- X5-DOCGEN-3b (am. 7): whether the request's principal holds, in the CURRENT policy, a
-- grant (permission, resource) in this company: a press into a built-in record type also
-- needs that type's own create grant (and its line create grant), read at the press.
CREATE FUNCTION platform.docgen_target_permitted(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (g.permission_id, g.resource_id) = (permission, resource))
$$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'platform.docgen_record_raised(text,jsonb)',
      'platform.docgen_raised_for(uuid,uuid)',
      'platform.docgen_release_raised(text,text,uuid[])',
      'platform.docgen_target_permitted(uuid,text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO north_star_runtime', routine); END LOOP; END $access$;
-- The restore path runs as the module runtime role (like require_record_archivable).
REVOKE ALL ON FUNCTION north_star_internal.docgen_restore_raised(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.docgen_restore_raised(text,uuid) TO north_star_module_runtime;
