-- BOM-2 (design read on BOM-PLANNING-DESIGN, amendment 6): an appended fill's
-- claims record the source record and a digest of its header and line
-- revisions, so a second press of the same source image is refused. Additive
-- and nullable: an older or empty-only fill's claim records no source, and an
-- unknown source refuses an append while its lines are live.
ALTER TABLE platform.line_fill_claims
  ADD COLUMN source_id uuid,
  ADD COLUMN source_digest text,
  ADD CONSTRAINT line_fill_claims_source_pair
    CHECK ((source_id IS NULL) = (source_digest IS NULL));

CREATE OR REPLACE FUNCTION north_star_internal.seal_line_fill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE f jsonb := NEW.mutation_result->'lineFill'; inserted integer; BEGIN
  INSERT INTO platform.line_fill_claims
  SELECT NEW.tenant_id, NEW.environment_id, c.company_id, f->>'targetEntity',
         (f->>'targetId')::uuid, NEW.action_id, c.record_type, c.record_id, NEW.release_id, NEW.invocation_id,
         (f->'source'->>'id')::uuid, f->'source'->>'digest'
    FROM platform.record_creation_occurrences c
   WHERE c.tenant_id = NEW.tenant_id AND c.environment_id = NEW.environment_id
     AND c.kind = 'created' AND c.writer_xid = pg_current_xact_id() AND c.action_id = NEW.action_id
     AND c.record_type = f->>'lineEntity' AND c.company_id = (f->>'company')::uuid
     AND c.record_id IN (SELECT value::uuid FROM jsonb_array_elements_text(f->'lines'));
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted IS DISTINCT FROM jsonb_array_length(f->'lines') THEN
    RAISE EXCEPTION 'lineFill.claimMismatch'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.seal_line_fill() FROM PUBLIC;

-- The two readers gain the source columns (a changed result type is a re-create).
DROP FUNCTION north_star_internal.line_fill_claims(uuid,text,uuid,text);
CREATE FUNCTION north_star_internal.line_fill_claims(company uuid, entity text, target uuid, fill text)
RETURNS TABLE (line_entity text, line_id uuid, invocation_id uuid, source_id uuid, source_digest text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.line_entity, c.line_id, c.invocation_id, c.source_id, c.source_digest FROM platform.line_fill_claims c
   WHERE c.tenant_id = north_star_internal.trusted_tenant_id()
     AND c.environment_id = north_star_internal.trusted_environment_id()
     AND c.company_id = company AND c.target_entity = entity
     AND c.target_id = target AND c.fill_id = fill
$$;
REVOKE ALL ON FUNCTION north_star_internal.line_fill_claims(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.line_fill_claims(uuid,text,uuid,text) TO north_star_module_runtime;

DROP FUNCTION north_star_internal.line_fill_generation(uuid,text,uuid);
CREATE FUNCTION north_star_internal.line_fill_generation(company uuid, entity text, line uuid)
RETURNS TABLE (target_entity text, target_id uuid, fill_id text, invocation_id uuid, source_id uuid, source_digest text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.target_entity, c.target_id, c.fill_id, c.invocation_id, c.source_id, c.source_digest
    FROM platform.line_fill_claims c
   WHERE c.tenant_id = north_star_internal.trusted_tenant_id()
     AND c.environment_id = north_star_internal.trusted_environment_id()
     AND c.company_id = company AND c.line_entity = entity AND c.line_id = line
$$;
REVOKE ALL ON FUNCTION north_star_internal.line_fill_generation(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.line_fill_generation(uuid,text,uuid) TO north_star_module_runtime;
