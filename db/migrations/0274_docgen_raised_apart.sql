-- MANY-MAKERS-1 (docs/execution/packets/MANY-MAKERS-1.md): more than one button may make
-- records of one type from one record, and one press may make them for many linked records.
-- The once-store of 0160 gets source_table, what a raised record answers for:
--   a line table  the button copied its lines; another button copies another table beside it
--   ''            the button copied no table: it stands for every button that raises from the
--                 whole record; or it was raised from one line (source_line_id)
--   '*'           one press on another record made it for this whole one: it stands for every
--                 button of this record that makes that type, and any of theirs for it
--   NULL          not known: raised before this migration, or by an older program. It stands
--                 for the button that made it, and for every button when the live release no
--                 longer has that one: a doubt refuses, it never raises twice
-- It names no button (0160's rule), so retiring a button and declaring it again raises
-- nothing twice. The rule is one function, held under the source's key inside the functions
-- that write and restore, so it does not rest on a press's own reading.
-- No row is changed and no right is added or widened.
ALTER TABLE platform.docgen_raised_records
  ADD COLUMN source_table text CHECK (source_table IS NULL OR source_table = ''
    OR (source_line_id IS NULL AND (source_table = '*'
      OR source_table ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$')));

-- What one press made, for its retry.
CREATE INDEX docgen_raised_records_press ON platform.docgen_raised_records
  (tenant_id, environment_id, request_key);

-- The press's own key of one source record (docgen-capability-executor.ts, step-locks.ts).
CREATE FUNCTION north_star_internal.docgen_lock_source(company uuid, source uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('northstar.docgen:["'
    || north_star_internal.trusted_tenant_id()::text || '","' || north_star_internal.trusted_environment_id()::text
    || '","' || company::text || '","' || source::text || '"]', 0))
$$;

-- One live record for each thing raised: the index for equal keys, the rule for all.
DROP INDEX platform.docgen_raised_records_once;
CREATE UNIQUE INDEX docgen_raised_records_once ON platform.docgen_raised_records
  (tenant_id, environment_id, legal_entity_id, source_record_id,
   coalesce(source_line_id, '00000000-0000-0000-0000-000000000000'::uuid), target_entity_id,
   coalesce(source_table, '?'))
  WHERE released_at IS NULL;
-- Whether two raised records are the same thing raised twice.
CREATE FUNCTION north_star_internal.docgen_raised_repeats(one platform.docgen_raised_records,
  two platform.docgen_raised_records) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (one.tenant_id, one.environment_id, one.legal_entity_id, one.source_record_id, one.target_entity_id)
      = (two.tenant_id, two.environment_id, two.legal_entity_id, two.source_record_id, two.target_entity_id)
    AND one.target_record_id <> two.target_record_id
    AND CASE
      WHEN '*' IN (coalesce(one.source_table, ''), coalesce(two.source_table, '')) THEN true
      WHEN one.source_line_id IS NOT NULL OR two.source_line_id IS NOT NULL
        THEN one.source_line_id IS NOT DISTINCT FROM two.source_line_id
      WHEN one.source_table IS NOT NULL AND two.source_table IS NOT NULL
        THEN one.source_table = two.source_table OR '' IN (one.source_table, two.source_table)
      WHEN one.operation_id = two.operation_id THEN true
      ELSE EXISTS (SELECT FROM (VALUES (one.source_table, one.operation_id), (two.source_table, two.operation_id))
          unknown(source_table, operation_id)
        WHERE unknown.source_table IS NULL AND NOT EXISTS (SELECT
          FROM platform.active_release_pointers p,
            jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(p.release_id,
              'northstar.compiler:projection-family.surface-manifest')->'documentGenerations', '[]'::jsonb)) g
          WHERE (p.tenant_id, p.environment_id) = (one.tenant_id, one.environment_id)
            AND g->>'operationId' = unknown.operation_id)) END
$$;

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
  r jsonb; live boolean; made uuid; BEGIN
  IF t IS NULL OR e IS NULL OR target_table !~ '^[a-z][a-z0-9_]{0,62}$' OR jsonb_typeof(rows) <> 'array'
    THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(rows) LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
        AND record_id=$3 AND archived_at IS NULL)', target_table)
      INTO live USING t, e, (r->>'targetRecordId')::uuid;
    IF NOT live THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
    PERFORM north_star_internal.docgen_lock_source((r->>'legalEntityId')::uuid, (r->>'sourceRecordId')::uuid); BEGIN
      INSERT INTO platform.docgen_raised_records (tenant_id, environment_id, legal_entity_id, source_entity_id,
          source_record_id, source_line_id, target_entity_id, target_record_id, operation_id, request_key,
          source_table)
        VALUES (t, e, (r->>'legalEntityId')::uuid, r->>'sourceEntityId', (r->>'sourceRecordId')::uuid,
          (r->>'sourceLineId')::uuid, r->>'targetEntityId', (r->>'targetRecordId')::uuid, r->>'operationId',
          (r->>'requestKey')::uuid, r->>'sourceTable')
        RETURNING target_record_id INTO made;
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'docgen.alreadyRaised'; END;
    IF EXISTS (SELECT FROM platform.docgen_raised_records n, platform.docgen_raised_records o
        WHERE (n.tenant_id, n.environment_id, n.target_record_id) = (t, e, made) AND o.released_at IS NULL
          AND (o.tenant_id, o.environment_id, o.source_record_id) = (n.tenant_id, n.environment_id, n.source_record_id)
          AND north_star_internal.docgen_raised_repeats(n, o)) THEN
      RAISE EXCEPTION 'docgen.alreadyRaised'; END IF; END LOOP; END $$;

-- What stands in the way of one more: the live records raised from this source that repeat
-- it, for the press to name before it makes anything. raised is a row as
-- docgen_record_raised takes it.
CREATE FUNCTION platform.docgen_raised_against(raised jsonb) RETURNS TABLE (target_record_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT o.target_record_id FROM platform.docgen_raised_records o,
      LATERAL (SELECT (jsonb_populate_record(NULL::platform.docgen_raised_records, jsonb_build_object(
        'tenant_id', o.tenant_id, 'environment_id', o.environment_id,
        'legal_entity_id', raised->>'legalEntityId', 'source_record_id', raised->>'sourceRecordId',
        'source_line_id', raised->>'sourceLineId', 'target_entity_id', raised->>'targetEntityId',
        'target_record_id', raised->>'targetRecordId', 'operation_id', raised->>'operationId',
        'source_table', raised->>'sourceTable'))).*) n
    WHERE (o.tenant_id, o.environment_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id())
      AND o.source_record_id = (raised->>'sourceRecordId')::uuid AND o.released_at IS NULL
      AND north_star_internal.docgen_raised_repeats(n, o)
$$;

-- The records one press made, whatever they were raised from.
CREATE FUNCTION platform.docgen_raised_by_press(company uuid, press uuid)
RETURNS TABLE (source_record_id uuid, target_entity_id text, target_record_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.source_record_id, d.target_entity_id, d.target_record_id FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id, d.request_key) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), press) AND d.legal_entity_id = company
$$;

CREATE OR REPLACE FUNCTION north_star_internal.docgen_restore_raised(target_entity text, target uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  claim platform.docgen_raised_records; other uuid; target_table text; live boolean; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  SELECT * INTO claim FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.target_entity_id = target_entity
      AND d.target_record_id = target AND d.released_at IS NOT NULL;
  IF NOT FOUND THEN RETURN true; END IF;
  PERFORM north_star_internal.docgen_lock_source(claim.legal_entity_id, claim.source_record_id);
  -- What stands in its place, if anything: live refuses; archived (not yet released by a
  -- press) is released here, read in the target type's own table.
  FOR other IN SELECT d.target_record_id FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id, d.source_record_id) = (t, e, claim.source_record_id)
      AND d.released_at IS NULL AND north_star_internal.docgen_raised_repeats(claim, d) LOOP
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
      WHERE (d.tenant_id, d.environment_id, d.target_record_id) = (t, e, other); END LOOP;
  UPDATE platform.docgen_raised_records d SET released_at = NULL
    WHERE (d.tenant_id, d.environment_id, d.target_record_id) = (t, e, target);
  RETURN true;
-- The unique index is the floor under a press raising the line at the same time.
EXCEPTION WHEN unique_violation THEN RETURN false; END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'platform.docgen_raised_against(jsonb)', 'platform.docgen_raised_by_press(uuid,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO north_star_runtime', routine); END LOOP; END $access$;
REVOKE ALL ON FUNCTION north_star_internal.docgen_lock_source(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.docgen_raised_repeats(platform.docgen_raised_records,
  platform.docgen_raised_records) FROM PUBLIC;
