-- Immutable, typed membership of each fill. The primary key's leading columns
-- serve the duplicate check even after another release or principal takes over.
CREATE TABLE platform.line_fill_claims (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  target_entity text NOT NULL, target_id uuid NOT NULL, fill_id text NOT NULL,
  line_entity text NOT NULL, line_id uuid NOT NULL, release_id uuid NOT NULL, invocation_id uuid NOT NULL,
  UNIQUE (tenant_id, environment_id, company_id, line_entity, line_id),
  PRIMARY KEY (tenant_id, environment_id, company_id, target_entity, target_id, fill_id, line_entity, line_id)
);
ALTER TABLE platform.line_fill_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.line_fill_claims FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.line_fill_claims FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- Only a committed write's receipt can supply claims. Each generated ID must
-- also be an actual creation under that same transaction, action and company.
CREATE FUNCTION north_star_internal.seal_line_fill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE f jsonb := NEW.mutation_result->'lineFill'; inserted integer; BEGIN
  INSERT INTO platform.line_fill_claims
  SELECT NEW.tenant_id, NEW.environment_id, c.company_id, f->>'targetEntity',
         (f->>'targetId')::uuid, NEW.action_id, c.record_type, c.record_id, NEW.release_id, NEW.invocation_id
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
CREATE TRIGGER seal_line_fill AFTER INSERT ON platform.semantic_operation_receipts
  FOR EACH ROW WHEN (NEW.mutation_result ? 'lineFill')
  EXECUTE FUNCTION north_star_internal.seal_line_fill();

CREATE FUNCTION north_star_internal.line_fill_claims(company uuid, entity text, target uuid, fill text)
RETURNS TABLE (line_entity text, line_id uuid, invocation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.line_entity, c.line_id, c.invocation_id FROM platform.line_fill_claims c
   WHERE c.tenant_id = north_star_internal.trusted_tenant_id()
     AND c.environment_id = north_star_internal.trusted_environment_id()
     AND c.company_id = company AND c.target_entity = entity
     AND c.target_id = target AND c.fill_id = fill
$$;
REVOKE ALL ON FUNCTION north_star_internal.line_fill_claims(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.line_fill_claims(uuid,text,uuid,text) TO north_star_module_runtime;

CREATE FUNCTION north_star_internal.line_fill_generation(company uuid, entity text, line uuid)
RETURNS TABLE (target_entity text, target_id uuid, fill_id text, invocation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.target_entity, c.target_id, c.fill_id, c.invocation_id FROM platform.line_fill_claims c
   WHERE c.tenant_id = north_star_internal.trusted_tenant_id()
     AND c.environment_id = north_star_internal.trusted_environment_id()
     AND c.company_id = company AND c.line_entity = entity AND c.line_id = line
$$;
REVOKE ALL ON FUNCTION north_star_internal.line_fill_generation(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.line_fill_generation(uuid,text,uuid) TO north_star_module_runtime;
