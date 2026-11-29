-- BILLING-1 s3b. Part 1, the open-item core's half: lines a SUPPLIER capability
-- drafts on an open item (design note docs/design-notes/BILLING-1-s3b.md,
-- section 5). Engine-neutral: a supplier is a capability ID and its key is
-- opaque here. The core reads these rows at issue (the fence: a supplied line
-- may be issued only as it was supplied, from sources that have not moved),
-- marks them issued in the issuing transaction, and released when the item is
-- voided. A supplier releases its own lines when it withdraws them.
--
-- Part 2 (end of file) is Billing's coverage: what each service has drafted.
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
  -- Service-use owner cursors the line was derived at, each compared at issue
  -- through its registered service-use fence (design read fix 2):
  -- [{"binding", "queryId", "entityId", "recordId", "cursor"}].
  use_fences jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(use_fences) = 'array' AND jsonb_array_length(use_fences) <= 8),
  invocation_id uuid NOT NULL,
  supplied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  issued_at timestamptz,
  released_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, line_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
-- The supplier's idempotence key: one live DRAFT line per key per company
-- (design read fix 7). An issued line is not counted, so a supplemental draft
-- of an issued period, or a re-draft after a void, can be supplied.
CREATE UNIQUE INDEX open_item_supplied_lines_draft_key ON platform.open_item_supplied_lines
  (tenant_id, environment_id, legal_entity_id, supplier, supply_key) WHERE released_at IS NULL AND issued_at IS NULL;
CREATE INDEX open_item_supplied_lines_item ON platform.open_item_supplied_lines
  (tenant_id, environment_id, item_id);

-- Rows are never deleted; issued and released are set once each.
CREATE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE'
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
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
-- counterpartyId, currency, supplyKey, sources, useFences}]) and release the supplier's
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
  <<supply>> BEGIN
    INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id, line_id,
        line_revision, counterparty_id, currency, supplier, supply_key, sources, use_fences, invocation_id)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END; END $$;

-- The supplied rows of the given lines (any item), for the supplier's own
-- coverage and for the core's issue.
CREATE FUNCTION platform.open_item_supplied_state(lines uuid[]) RETURNS TABLE(line_id uuid, item_id uuid,
  legal_entity_id uuid, line_revision bigint, counterparty_id uuid, currency text, supplier text, sources jsonb,
  use_fences jsonb, issued boolean, released boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.legal_entity_id, s.line_revision, s.counterparty_id, s.currency, s.supplier, s.sources,
         s.use_fences, s.issued_at IS NOT NULL, s.released_at IS NOT NULL
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.line_id = ANY(lines)
$$;
CREATE FUNCTION platform.open_item_supplied_of(item uuid) RETURNS TABLE(line_id uuid, legal_entity_id uuid,
  line_revision bigint, counterparty_id uuid, currency text, sources jsonb, use_fences jsonb, issued boolean,
  released boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.legal_entity_id, s.line_revision, s.counterparty_id, s.currency, s.sources, s.use_fences,
         s.issued_at IS NOT NULL, s.released_at IS NOT NULL
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.item_id = item
$$;

-- Issue and void mark the item's supplied lines, only inside the issue or
-- void confirmed in THIS transaction for THIS item (its grant consumed here).
-- Issue marks exactly the supplied lines of the issued line set (lines) and
-- refuses when a supplied line still drafted on the item is not in that set
-- (archived by hand, or otherwise not issued): it would be read as billed
-- without being sent (design read fix 5). Void passes no lines.
CREATE FUNCTION platform.open_item_mark_supplied(grant_key uuid, item uuid, lines uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; changed integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.input->>'recordId' IS DISTINCT FROM item::text THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF g.capability_id = 'northstar.openitem:capability.open_item_issue' THEN
    IF lines IS NULL OR EXISTS (SELECT FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
          AND s.issued_at IS NULL AND s.released_at IS NULL AND s.line_id <> ALL(lines)) THEN
      RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
    UPDATE platform.open_item_supplied_lines s SET issued_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
        AND s.line_id = ANY(lines) AND s.issued_at IS NULL AND s.released_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> coalesce(array_length(lines, 1), 0) THEN RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
  ELSIF g.capability_id = 'northstar.openitem:capability.open_item_void' AND lines IS NULL THEN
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
      'platform.open_item_mark_supplied(uuid,uuid,uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_supply_lines(text,text,uuid,jsonb,uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_state(uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_of(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_mark_supplied(uuid,uuid,uuid[]) TO north_star_runtime;

-- Part 2, Billing's coverage (design note section 3). One row per service
-- and plan: its revision (bumped by every Generate that writes, compared
-- under the row lock) and every term pin its reviews used, kept for the
-- customer they were chosen for (design read fix 3).
CREATE TABLE platform.billing_service_coverage (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  service_entity text NOT NULL CHECK (length(service_entity) BETWEEN 1 AND 256),
  service_record uuid NOT NULL,
  plan_id text NOT NULL CHECK (length(plan_id) BETWEEN 1 AND 256),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  pins_customer text,
  term_pins jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(term_pins) = 'array'),
  PRIMARY KEY (tenant_id, environment_id, legal_entity_id, service_entity, service_record, plan_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
-- One per Generate that drafted or closed a cycle (immutable).
CREATE TABLE platform.billing_charge_sets (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  charge_set_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  service_entity text NOT NULL,
  service_record uuid NOT NULL,
  plan_id text NOT NULL,
  plan_version text NOT NULL,
  plan_digest text NOT NULL CHECK (plan_digest ~ '^[0-9a-f]{64}$'),
  quote_digest text NOT NULL CHECK (quote_digest ~ '^[0-9a-f]{64}$'),
  cycle_end timestamptz,
  document_id uuid,
  supplements jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(supplements) = 'array'),
  invocation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, charge_set_id),
  FOREIGN KEY (tenant_id, environment_id, legal_entity_id, service_entity, service_record, plan_id)
    REFERENCES platform.billing_service_coverage
);
-- A charge line's derivation. Its status (drafted, issued, released) is the
-- supplied row's: the idempotence key is enforced there, once, among live
-- DRAFT lines (fix 7); a second index here would have no status to filter
-- on and would count issued lines, the defect fix 7 names.
CREATE TABLE platform.billing_charge_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  line_id uuid NOT NULL,
  charge_set_id uuid NOT NULL,
  component_id text NOT NULL,
  occurrence text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL CHECK (period_end > period_start),
  cents bigint NOT NULL CHECK (cents > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  tax_classification text NOT NULL,
  -- The source fence: {recordId, revision, cursor, parent?}.
  fence jsonb NOT NULL CHECK (jsonb_typeof(fence) = 'object'),
  PRIMARY KEY (tenant_id, environment_id, line_id),
  FOREIGN KEY (tenant_id, environment_id, charge_set_id) REFERENCES platform.billing_charge_sets,
  FOREIGN KEY (tenant_id, environment_id, line_id) REFERENCES platform.open_item_supplied_lines (tenant_id, environment_id, line_id)
);
CREATE INDEX billing_charge_sets_service ON platform.billing_charge_sets
  (tenant_id, environment_id, legal_entity_id, service_entity, service_record);
CREATE INDEX billing_charge_lines_set ON platform.billing_charge_lines (tenant_id, environment_id, charge_set_id);

CREATE FUNCTION north_star_internal.billing_charge_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'billing.chargeImmutable'; END $$;
CREATE TRIGGER billing_charge_sets_immutable BEFORE UPDATE OR DELETE ON platform.billing_charge_sets
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.billing_charge_immutable();
CREATE TRIGGER billing_charge_lines_immutable BEFORE UPDATE OR DELETE ON platform.billing_charge_lines
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.billing_charge_immutable();
CREATE TRIGGER billing_service_coverage_kept BEFORE DELETE ON platform.billing_service_coverage
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.billing_charge_immutable();

-- Q1: the coverage row is created before it is locked (the first Generate
-- has nothing to lock), then held FOR UPDATE to commit: only Generate reads
-- coverage, under this lock.
CREATE FUNCTION platform.billing_coverage_lock(company uuid, entity text, record uuid, plan text)
RETURNS TABLE(revision bigint, pins_customer text, term_pins jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id(); BEGIN
  INSERT INTO platform.billing_service_coverage (tenant_id, environment_id, legal_entity_id, service_entity, service_record, plan_id)
    VALUES (tenant, environment, company, entity, record, plan) ON CONFLICT DO NOTHING;
  RETURN QUERY SELECT c.revision, c.pins_customer, c.term_pins FROM platform.billing_service_coverage c
    WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.service_entity, c.service_record, c.plan_id)
      = (tenant, environment, company, entity, record, plan) FOR UPDATE; END $$;

-- Everything the service's coverage holds, with each line's supplied state:
-- {"plans": [planId with a live line], "sets": [...], "lines": [...]}.
CREATE FUNCTION platform.billing_coverage_state(company uuid, entity text, record uuid, plan text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'livePlans', coalesce((SELECT jsonb_agg(DISTINCT cs.plan_id) FROM platform.billing_charge_sets cs
        JOIN platform.billing_charge_lines l USING (tenant_id, environment_id, charge_set_id)
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
        WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity, cs.service_record)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record)
          AND s.released_at IS NULL), '[]'::jsonb),
    'sets', coalesce((SELECT jsonb_agg(jsonb_build_object('chargeSetId', cs.charge_set_id, 'cycleEnd', cs.cycle_end,
          'documentId', cs.document_id) ORDER BY cs.created_at, cs.charge_set_id) FROM platform.billing_charge_sets cs
        WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity, cs.service_record, cs.plan_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record, plan)),
        '[]'::jsonb),
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('lineId', l.line_id, 'chargeSetId', l.charge_set_id,
          'documentId', s.item_id, 'lineRevision', s.line_revision, 'counterpartyId', s.counterparty_id,
          'componentId', l.component_id, 'occurrence', l.occurrence, 'periodStart', l.period_start,
          'periodEnd', l.period_end, 'cents', l.cents::text, 'fence', l.fence,
          'issued', s.issued_at IS NOT NULL, 'released', s.released_at IS NOT NULL) ORDER BY l.line_id)
        FROM platform.billing_charge_lines l
        JOIN platform.billing_charge_sets cs USING (tenant_id, environment_id, charge_set_id)
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
        WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity, cs.service_record, cs.plan_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record, plan)),
        '[]'::jsonb))
$$;

-- Record one Generate's charge set and lines (their supplied rows already
-- written by the core in this transaction), the merged pins and their
-- customer, and bump the coverage revision: only inside Generate's accepted
-- operation, and only from the revision its review read under the lock.
CREATE FUNCTION platform.billing_record_charge_set(operation text, request_key uuid, body jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key);
  company uuid := (body->>'legalEntityId')::uuid; set_id uuid := (body->>'chargeSetId')::uuid; changed integer; BEGIN
  IF invocation IS NULL THEN RAISE EXCEPTION 'billing.generateUnbound'; END IF;
  UPDATE platform.billing_service_coverage c SET revision = c.revision + 1, pins_customer = body->>'pinsCustomer',
      term_pins = body->'termPins'
    WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.service_entity, c.service_record, c.plan_id)
      = (tenant, environment, company, body->>'serviceEntity', (body->>'serviceRecord')::uuid, body->>'planId')
      AND c.revision = (body->>'expectedRevision')::bigint;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'billing.coverageChanged'; END IF;
  INSERT INTO platform.billing_charge_sets (tenant_id, environment_id, charge_set_id, legal_entity_id, service_entity,
      service_record, plan_id, plan_version, plan_digest, quote_digest, cycle_end, document_id, supplements, invocation_id)
    VALUES (tenant, environment, set_id, company, body->>'serviceEntity', (body->>'serviceRecord')::uuid, body->>'planId',
      body->>'planVersion', body->>'planDigest', body->>'quoteDigest', (body->>'cycleEnd')::timestamptz,
      (body->>'documentId')::uuid, body->'supplements', invocation);
  INSERT INTO platform.billing_charge_lines (tenant_id, environment_id, line_id, charge_set_id, component_id, occurrence,
      period_start, period_end, cents, currency, tax_classification, fence)
    SELECT tenant, environment, (l->>'lineId')::uuid, set_id, l->>'componentId', l->>'occurrence',
      (l->>'periodStart')::timestamptz, (l->>'periodEnd')::timestamptz, (l->>'cents')::bigint, l->>'currency',
      l->>'taxClassification', l->'fence'
    FROM jsonb_array_elements(body->'lines') l; END $$;

DO $billing_access$ DECLARE routine text; tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['billing_service_coverage', 'billing_charge_sets', 'billing_charge_lines'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', tab);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab); END LOOP;
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.billing_charge_immutable()',
      'platform.billing_coverage_lock(uuid,text,uuid,text)',
      'platform.billing_coverage_state(uuid,text,uuid,text)',
      'platform.billing_record_charge_set(text,uuid,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $billing_access$;
GRANT EXECUTE ON FUNCTION platform.billing_coverage_lock(uuid,text,uuid,text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.billing_coverage_state(uuid,text,uuid,text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.billing_record_charge_set(text,uuid,jsonb) TO north_star_runtime;
