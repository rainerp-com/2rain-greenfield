-- BILLING-1 s3b, the open-item core's half: lines a SUPPLIER capability
-- drafts on an open item (design note docs/design-notes/BILLING-1-s3b.md,
-- section 5). Engine-neutral: a supplier is a capability ID and its key is
-- opaque here. The core reads these rows at issue (the fence: a supplied line
-- may be issued only as it was supplied, from sources that have not moved),
-- marks them issued in the issuing transaction, and released when the item is
-- voided. A supplier releases its own lines when it withdraws them.
--
-- Provisional number: renumbered at merge.
CREATE TABLE platform.open_item_supplied_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  item_id uuid NOT NULL,
  line_id uuid NOT NULL,
  line_revision bigint NOT NULL CHECK (line_revision >= 1),
  counterparty_id uuid NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  supplier text NOT NULL CHECK (supplier ~ '^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$'),
  supply_key text NOT NULL CHECK (length(supply_key) BETWEEN 1 AND 2048),
  -- The records the line was derived from, each at the revision read:
  -- [{"entityId", "recordId", "revision"}].
  sources jsonb NOT NULL CHECK (jsonb_typeof(sources) = 'array' AND jsonb_array_length(sources) BETWEEN 1 AND 8),
  invocation_id uuid NOT NULL,
  supplied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  issued_at timestamptz,
  released_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, line_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
-- The supplier's idempotence key: one live line per key per company.
CREATE UNIQUE INDEX open_item_supplied_lines_live_key ON platform.open_item_supplied_lines
  (tenant_id, environment_id, legal_entity_id, supplier, supply_key) WHERE released_at IS NULL;
CREATE INDEX open_item_supplied_lines_item ON platform.open_item_supplied_lines
  (tenant_id, environment_id, item_id);

-- Rows are never deleted; issued and released are set once each.
CREATE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE'
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.invocation_id, NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.invocation_id, OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;
CREATE TRIGGER open_item_supplied_lines_forward BEFORE UPDATE OR DELETE ON platform.open_item_supplied_lines
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_supplied_forward();
CREATE TRIGGER open_item_supplied_lines_no_truncate BEFORE TRUNCATE ON platform.open_item_supplied_lines
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_supplied_forward();

-- The accepted receipt of THIS transaction for the caller's operation and
-- request key: a supplier writes only inside its own accepted operation.
CREATE FUNCTION north_star_internal.open_item_supplier_invocation(operation text, request_key uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.invocation_id FROM platform.semantic_operation_receipts r
    WHERE (r.tenant_id, r.environment_id, r.principal_id, r.action_id, r.idempotency_key)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
         nullif(current_setting('north_star.principal_id', true), '')::uuid, operation, request_key)
      AND r.xmin = pg_current_xact_id()::text::xid
$$;

-- Supply lines (rows: [{legalEntityId, itemId, lineId, lineRevision,
-- counterpartyId, currency, supplyKey, sources}]) and release the supplier's
-- own withdrawn lines (withdrawn: [lineId]), in the supplier's accepted
-- operation. A withdrawn line that is issued is refused: an issued line is
-- corrected by a credit, never withdrawn.
CREATE FUNCTION platform.open_item_supply_lines(supplier text, operation text, request_key uuid,
  rows jsonb, withdrawn uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key); changed integer; BEGIN
  IF invocation IS NULL OR supplier !~ '^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$'
     OR supplier LIKE 'northstar.openitem:%' THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)
        AND s.supplier = open_item_supply_lines.supplier AND s.released_at IS NULL AND s.issued_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> array_length(withdrawn, 1) THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF; END IF;
  BEGIN
    INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id, line_id,
        line_revision, counterparty_id, currency, supplier, supply_key, sources, invocation_id)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', invocation
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END; END $$;

-- The supplied rows of the given lines (any item), for the supplier's own
-- coverage and for the core's issue.
CREATE FUNCTION platform.open_item_supplied_state(lines uuid[]) RETURNS TABLE(line_id uuid, item_id uuid,
  legal_entity_id uuid, line_revision bigint, counterparty_id uuid, currency text, supplier text, sources jsonb,
  issued boolean, released boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.legal_entity_id, s.line_revision, s.counterparty_id, s.currency, s.supplier, s.sources,
         s.issued_at IS NOT NULL, s.released_at IS NOT NULL
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.line_id = ANY(lines)
$$;
CREATE FUNCTION platform.open_item_supplied_of(item uuid) RETURNS TABLE(line_id uuid, legal_entity_id uuid,
  line_revision bigint, counterparty_id uuid, currency text, sources jsonb, issued boolean, released boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.legal_entity_id, s.line_revision, s.counterparty_id, s.currency, s.sources,
         s.issued_at IS NOT NULL, s.released_at IS NOT NULL
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.item_id = item
$$;

-- Issue and void mark the item's supplied lines, only inside the issue or
-- void confirmed in THIS transaction for THIS item (its grant consumed here).
CREATE FUNCTION platform.open_item_mark_supplied(grant_key uuid, item uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.input->>'recordId' IS DISTINCT FROM item::text THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF g.capability_id = 'northstar.openitem:capability.open_item_issue' THEN
    UPDATE platform.open_item_supplied_lines s SET issued_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
        AND s.issued_at IS NULL AND s.released_at IS NULL;
  ELSIF g.capability_id = 'northstar.openitem:capability.open_item_void' THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item) AND s.released_at IS NULL;
  ELSE RAISE EXCEPTION 'openItem.supplyUnbound'; END IF; END $$;

DO $access$ DECLARE routine text; BEGIN
  REVOKE ALL ON platform.open_item_supplied_lines FROM PUBLIC;
  ALTER TABLE platform.open_item_supplied_lines ENABLE ROW LEVEL SECURITY;
  ALTER TABLE platform.open_item_supplied_lines FORCE ROW LEVEL SECURITY;
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.open_item_supplied_forward()',
      'north_star_internal.open_item_supplier_invocation(text,uuid)',
      'platform.open_item_supply_lines(text,text,uuid,jsonb,uuid[])',
      'platform.open_item_supplied_state(uuid[])',
      'platform.open_item_supplied_of(uuid)',
      'platform.open_item_mark_supplied(uuid,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_supply_lines(text,text,uuid,jsonb,uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_state(uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_of(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_mark_supplied(uuid,uuid) TO north_star_runtime;
