-- RECORD-ID-COMPANY-SCOPE: a company-owned record ID names one record per
-- tenant and environment, not one per company.
--
-- A company-owned table keys on (tenant, environment, company, record), and a
-- create takes a caller-chosen ID. Booking, archive checks and other definer
-- reads find a record by ID alone (for example the STRICT owner revision read in
-- booking_apply), so a twin in a second company froze or crossed the first.
-- Every governed create of a company-owned record already names it through
-- record_creations (ADR-0073 A1; census test/architecture/record-creation-writers).
-- That one function now claims the ID for its table and refuses an ID another
-- company already holds there, with the same SQLSTATE a repeated ID in the same
-- company gets, so the writer reports the same uniqueness refusal.

CREATE TABLE platform.record_id_claims (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  physical_table text NOT NULL, record_id uuid NOT NULL, company_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, physical_table, record_id)
);
ALTER TABLE platform.record_id_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_id_claims FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_id_claims FROM PUBLIC;

-- Pre-tenant (ADR-0066): an existing twin is refused, never merged or renamed.
-- Then every stored company-owned row claims its ID.
DO $claims$
DECLARE tbl text; twin record; BEGIN
  FOR tbl IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'north_star_module' AND c.relkind IN ('r','p') AND NOT c.relispartition
        AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'legal_entity_id' AND NOT a.attisdropped)
        AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'record_id' AND NOT a.attisdropped)
        AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
        AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'environment_id' AND NOT a.attisdropped)
      ORDER BY c.relname LOOP
    EXECUTE format('SELECT tenant_id, record_id FROM north_star_module.%I WHERE legal_entity_id IS NOT NULL
        GROUP BY tenant_id, environment_id, record_id HAVING count(DISTINCT legal_entity_id) > 1 LIMIT 1', tbl) INTO twin;
    IF twin.record_id IS NOT NULL THEN
      RAISE EXCEPTION 'record ID % is stored in more than one company of tenant % (table %). A record ID must name one record per tenant: re-baseline (ADR-0066) or remove the twin, then migrate again.',
        twin.record_id, twin.tenant_id, tbl; END IF;
    EXECUTE format('INSERT INTO platform.record_id_claims (tenant_id, environment_id, physical_table, record_id, company_id)
        SELECT DISTINCT tenant_id, environment_id, %L, record_id, legal_entity_id FROM north_star_module.%I
         WHERE tenant_id IS NOT NULL AND environment_id IS NOT NULL AND record_id IS NOT NULL AND legal_entity_id IS NOT NULL
        ON CONFLICT DO NOTHING', tbl, tbl); END LOOP; END $claims$;

CREATE OR REPLACE FUNCTION north_star_internal.record_creations(
  physical_table text, identity_column text, record_type text, company uuid, record_ids uuid[]
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  action text := nullif(current_setting('north_star.creation_action', true), '');
  recorded integer; taken uuid; BEGIN
  -- A creation outside a governed write, or after its command was sealed,
  -- would never reach a subscriber: refuse it by name instead of recording 0.
  IF action IS NULL THEN
    RAISE EXCEPTION 'record creation outside a governed write' USING ERRCODE = 'P0001'; END IF;
  IF action = 'sealed' THEN
    RAISE EXCEPTION 'record creation after its command was sealed' USING ERRCODE = 'P0001'; END IF;
  IF record_type !~ '^[a-z][a-z0-9_.:-]{0,190}$' THEN
    RAISE EXCEPTION 'record creation type is not a canonical ID'; END IF;
  IF company IS NULL OR cardinality(record_ids) IS NULL THEN
    RAISE EXCEPTION 'record creation names no company or record'; END IF;
  -- Company-owned tables key on (tenant, environment, company, record): the
  -- same record ID may exist in another company and is not this creation.
  EXECUTE format(
    'INSERT INTO platform.record_creation_occurrences
       (tenant_id, environment_id, writer_xid, request_id, action_id, record_type, record_id, company_id)
     SELECT r.tenant_id, r.environment_id, pg_current_xact_id(),
            nullif(current_setting(''north_star.request_id'', true), '''')::uuid,
            $1, $2, r.%1$I, r.legal_entity_id
       FROM north_star_module.%2$I AS r
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND r.legal_entity_id = $3
        AND r.%1$I = ANY($4)', identity_column, physical_table)
    USING action, record_type, company, record_ids;
  GET DIAGNOSTICS recorded = ROW_COUNT;
  IF recorded <> cardinality(record_ids) THEN
    RAISE EXCEPTION 'a claimed record creation is not stored in this scope'; END IF;
  -- RECORD-ID-COMPANY-SCOPE: the ID is this company's in this table, or the create
  -- is refused. A concurrent claim by another company waits on the key (READ
  -- COMMITTED re-reads it below) or fails serialization (REPEATABLE READ).
  INSERT INTO platform.record_id_claims (tenant_id, environment_id, physical_table, record_id, company_id)
    SELECT north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record_creations.physical_table, id, record_creations.company
      FROM unnest(record_ids) AS id
    ON CONFLICT DO NOTHING;
  SELECT c.record_id INTO taken FROM platform.record_id_claims AS c
   WHERE (c.tenant_id, c.environment_id, c.physical_table) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record_creations.physical_table)
     AND c.record_id = ANY(record_ids) AND c.company_id <> record_creations.company
   LIMIT 1;
  IF taken IS NOT NULL THEN
    RAISE EXCEPTION 'record ID % is already used by another company', taken USING ERRCODE = 'unique_violation'; END IF;
  RETURN recorded; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_creations(text, text, text, uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.record_creations(text, text, text, uuid, uuid[])
  TO north_star_runtime, north_star_module_runtime;
