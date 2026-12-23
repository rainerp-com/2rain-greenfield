-- MANY-MAKERS-1 (docs/execution/packets/MANY-MAKERS-1.md): two buttons that each copy a line
-- table of their own into one new record of the same type keep what they raised apart. The
-- once-store of 0160 gets the table a raised record was copied from; none for a button that
-- copies no table, and for one that raises a record per line (the line says it). It names no
-- button (0160's rule), so retiring a button and declaring it again raises nothing twice.
--
-- A row from before this migration has none, whatever its button copied. The press reads the
-- row's operation beside it and refuses where it cannot tell (docgen-capability-executor.ts).
-- No row is changed, no grant is added or widened: the reader below is dropped and made again
-- only because its columns grow, with the same one grant.
ALTER TABLE platform.docgen_raised_records
  ADD COLUMN source_table text CHECK (source_table IS NULL
    OR (source_line_id IS NULL
      AND source_table ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'));

-- I1 of 0160, by table: at most one live raised record per (company, source, line, target
-- type, copied table).
DROP INDEX platform.docgen_raised_records_once;
CREATE UNIQUE INDEX docgen_raised_records_once ON platform.docgen_raised_records
  (tenant_id, environment_id, legal_entity_id, source_record_id,
   coalesce(source_line_id, '00000000-0000-0000-0000-000000000000'::uuid), target_entity_id,
   coalesce(source_table, ''))
  WHERE released_at IS NULL;

CREATE OR REPLACE FUNCTION north_star_internal.docgen_raised_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.released_at IS NULL) <> (NEW.released_at IS NULL)
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.source_entity_id, NEW.source_record_id,
          NEW.source_line_id, NEW.target_entity_id, NEW.target_record_id, NEW.operation_id, NEW.request_key,
          NEW.raised_at, NEW.source_table)
       IS NOT DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.source_entity_id,
          OLD.source_record_id, OLD.source_line_id, OLD.target_entity_id, OLD.target_record_id, OLD.operation_id,
          OLD.request_key, OLD.raised_at, OLD.source_table) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'docgen.raisedImmutable'; END $$;

CREATE OR REPLACE FUNCTION platform.docgen_record_raised(target_table text, rows jsonb) RETURNS void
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
          source_record_id, source_line_id, target_entity_id, target_record_id, operation_id, request_key,
          source_table)
        VALUES (t, e, (r->>'legalEntityId')::uuid, r->>'sourceEntityId', (r->>'sourceRecordId')::uuid,
          (r->>'sourceLineId')::uuid, r->>'targetEntityId', (r->>'targetRecordId')::uuid, r->>'operationId',
          (r->>'requestKey')::uuid, r->>'sourceTable');
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'docgen.alreadyRaised'; END; END LOOP; END $$;

DROP FUNCTION platform.docgen_raised_for(uuid,uuid);
CREATE FUNCTION platform.docgen_raised_for(company uuid, source uuid)
RETURNS TABLE (source_line_id uuid, target_entity_id text, target_record_id uuid, request_key uuid,
  operation_id text, source_table text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.source_line_id, d.target_entity_id, d.target_record_id, d.request_key, d.operation_id, d.source_table
    FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id())
      AND d.legal_entity_id = company AND d.source_record_id = source AND d.released_at IS NULL
$$;
REVOKE ALL ON FUNCTION platform.docgen_raised_for(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.docgen_raised_for(uuid,uuid) TO north_star_runtime;

-- A restore takes back its own table's place, and only that; a row from before this migration
-- stands for the table of the button that made it.
CREATE OR REPLACE FUNCTION north_star_internal.docgen_restore_raised(target_entity text, target uuid) RETURNS boolean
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
      AND d.source_line_id IS NOT DISTINCT FROM claim.source_line_id AND d.released_at IS NULL
      AND (d.source_table IS NOT DISTINCT FROM claim.source_table
        OR ((d.source_table IS NULL OR claim.source_table IS NULL) AND d.operation_id = claim.operation_id));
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
