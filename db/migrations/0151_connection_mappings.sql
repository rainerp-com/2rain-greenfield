-- INT-1a, mapping storage (INTEGRATIONS design §3.3; owner decisions D2 and D3,
-- approved 2026-12-11 "Yes, as recommended"; amends ADR-0080:19, :48, :101 and
-- plan 10.4 rung 8 / 12.3 through the OWNER-DECISIONS-2026-12-11 docs packet).
-- Kept in its own migration so it can be withheld without touching 0150.
--
-- A mapping revision is connection-scoped, versioned tenant data: for one
-- external object kind and one target record type, which source path fills
-- which target field through a closed converter set. No expressions (D2).
-- Revisions are immutable; a person confirms one, and only a confirmed revision
-- is ever returned to a run (I5). Each revision records the release root and
-- the target field ids it used, so a later release can fence it as stale.
CREATE TABLE platform.connection_mappings (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  mapping_id uuid NOT NULL, revision integer NOT NULL CHECK (revision > 0),
  object_kind text NOT NULL CHECK (object_kind ~ '^[a-z][a-z0-9_]{0,63}$'),
  target_entity_id text NOT NULL CHECK (length(target_entity_id) BETWEEN 1 AND 300),
  rules jsonb NOT NULL, release_root text NOT NULL CHECK (release_root ~ '^[a-f0-9]{64}$'),
  target_field_ids text[] NOT NULL CHECK (cardinality(target_field_ids) BETWEEN 1 AND 256),
  proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (mapping_id,revision),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connections
);
-- The confirmation of one revision, append-only; the latest per (connection,
-- kind, target) is the head.
CREATE TABLE platform.connection_mapping_confirmations (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  mapping_id uuid NOT NULL, revision integer NOT NULL, object_kind text NOT NULL, target_entity_id text NOT NULL,
  confirmed_by uuid NOT NULL, confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (mapping_id,revision),
  FOREIGN KEY (mapping_id,revision) REFERENCES platform.connection_mappings
);
CREATE INDEX connection_mapping_heads ON platform.connection_mapping_confirmations
  (tenant_id,environment_id,company_id,connection_id,object_kind,target_entity_id,sequence DESC);
DO $$ DECLARE tab regclass; BEGIN
  FOREACH tab IN ARRAY ARRAY['platform.connection_mappings','platform.connection_mapping_confirmations']::regclass[] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC,north_star_runtime,north_star_workflow_worker,north_star_connector_worker',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change()',tab); END LOOP; END $$;

-- The closed converter union: every rule names a source path, a target field
-- the revision lists, and one converter; nothing else is accepted. NULL-safe:
-- a missing key, a NULL value or a NULL listed field is a violation, and the
-- result is never NULL.
CREATE FUNCTION north_star_internal.connection_mapping_rules_closed(rules jsonb, fields text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_typeof(rules) = 'array' AND jsonb_array_length(rules) BETWEEN 1 AND 256
    AND cardinality(fields) BETWEEN 1 AND 256 AND array_position(fields, NULL) IS NULL
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(rules) r WHERE (
      jsonb_typeof(r) <> 'object'
      OR EXISTS (SELECT FROM jsonb_object_keys(r) k WHERE k NOT IN ('source','target','converter','options'))
      OR NOT (r ? 'source' AND r ? 'target' AND r ? 'converter')
      OR jsonb_typeof(r->'source') <> 'string' OR length(r->>'source') NOT BETWEEN 1 AND 200
      OR jsonb_typeof(r->'target') <> 'string' OR NOT ((r->>'target') = ANY (fields))
      OR (r->>'converter') NOT IN ('text','decimal','integer','date','datetime','boolean','choice','link','constant','skip')
      OR (r ? 'options' AND (jsonb_typeof(r->'options') <> 'object' OR octet_length((r->'options')::text) > 8192))
    ) IS NOT FALSE), false)
$$;

CREATE FUNCTION platform.connection_mapping_propose(scope_company uuid, scope_connection uuid, scope_mapping uuid,
  scope_kind text, scope_target text, proposed_rules jsonb, proposed_root text, proposed_fields text[])
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c platform.connections; next_revision integer; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  c := north_star_internal.connection_row(scope_company,scope_connection,false);
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE='55000'; END IF;
  IF north_star_internal.connection_mapping_rules_closed(proposed_rules,proposed_fields) IS NOT TRUE THEN
    RAISE EXCEPTION 'mapping.expressionRefused' USING ERRCODE='22023'; END IF;
  SELECT coalesce(max(mp.revision),0) + 1 INTO next_revision FROM platform.connection_mappings mp
   WHERE mp.mapping_id = scope_mapping;
  IF next_revision > 1 AND NOT EXISTS (SELECT FROM platform.connection_mappings mo
      WHERE (mo.tenant_id,mo.environment_id,mo.company_id,mo.connection_id,mo.mapping_id,mo.object_kind,mo.target_entity_id) =
            (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_mapping,scope_kind,scope_target)) THEN
    RAISE EXCEPTION 'connection.notFound' USING ERRCODE='42704'; END IF;
  INSERT INTO platform.connection_mappings(tenant_id,environment_id,company_id,connection_id,mapping_id,revision,object_kind,
    target_entity_id,rules,release_root,target_field_ids,proposed_by)
  VALUES (c.tenant_id,c.environment_id,scope_company,c.connection_id,scope_mapping,next_revision,scope_kind,scope_target,
    proposed_rules,proposed_root,proposed_fields,north_star_internal.connection_principal());
  RETURN next_revision; END $$;

CREATE FUNCTION platform.connection_mapping_confirm(scope_company uuid, scope_mapping uuid, scope_revision integer)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE mr platform.connection_mappings; BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'manage');
  SELECT * INTO mr FROM platform.connection_mappings mc
   WHERE (mc.tenant_id,mc.environment_id,mc.company_id,mc.mapping_id,mc.revision) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,scope_mapping,scope_revision);
  IF NOT FOUND THEN RAISE EXCEPTION 'connection.notFound' USING ERRCODE='42704'; END IF;
  IF EXISTS (SELECT FROM platform.connections rc WHERE rc.connection_id = mr.connection_id AND rc.status = 'revoked') THEN
    RAISE EXCEPTION 'connection.notActive' USING ERRCODE='55000'; END IF;
  -- One confirmation at a time per (connection, kind, target); the head never
  -- moves back to a revision a person already replaced.
  PERFORM pg_advisory_xact_lock(hashtextextended('north_star.connection_mapping_head:'||mr.connection_id||':'||mr.object_kind||':'||mr.target_entity_id,0));
  IF EXISTS (SELECT FROM platform.connection_mapping_confirmations hd
      WHERE (hd.tenant_id,hd.environment_id,hd.company_id,hd.connection_id,hd.object_kind,hd.target_entity_id) =
            (mr.tenant_id,mr.environment_id,scope_company,mr.connection_id,mr.object_kind,mr.target_entity_id)
        AND hd.revision > mr.revision AND hd.mapping_id = mr.mapping_id) THEN
    RAISE EXCEPTION 'mapping.olderThanHead' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.connection_mapping_confirmations(tenant_id,environment_id,company_id,connection_id,mapping_id,revision,
    object_kind,target_entity_id,confirmed_by)
  VALUES (mr.tenant_id,mr.environment_id,scope_company,mr.connection_id,mr.mapping_id,mr.revision,mr.object_kind,
    mr.target_entity_id,north_star_internal.connection_principal())
  ON CONFLICT DO NOTHING;
  RETURN true; END $$;

-- The confirmed head only: an unconfirmed revision is never returned.
CREATE FUNCTION platform.connection_mapping_head(scope_company uuid, scope_connection uuid, scope_kind text, scope_target text)
RETURNS TABLE (mapping_id uuid, revision integer, rules jsonb, release_root text, target_field_ids text[], confirmed_by uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_guard(scope_company,'work');
  RETURN QUERY SELECT mh.mapping_id,mh.revision,mh.rules,mh.release_root,mh.target_field_ids,hc.confirmed_by
    FROM platform.connection_mapping_confirmations hc
    JOIN platform.connection_mappings mh USING (tenant_id,environment_id,company_id,connection_id,mapping_id,revision)
   WHERE (hc.tenant_id,hc.environment_id,hc.company_id,hc.connection_id,hc.object_kind,hc.target_entity_id) =
         (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,
          scope_connection,scope_kind,scope_target)
   ORDER BY hc.sequence DESC LIMIT 1; END $$;

DO $access$ DECLARE routine regprocedure; BEGIN
  FOR routine IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname IN ('north_star_internal','platform') AND left(p.proname,19) = 'connection_mapping_' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.connection_mapping_propose(uuid,uuid,uuid,text,text,jsonb,text,text[]),
  platform.connection_mapping_confirm(uuid,uuid,integer) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.connection_mapping_head(uuid,uuid,text,text)
  TO north_star_runtime, north_star_connector_worker;
