-- BILL-TAKEN-1 (design BILL-SHIPPED-1, slice 1): a supplied line may claim a
-- quantity of stock that one stock line took. Provisional number.
-- Engine-neutral: "quantity line" is the line whose movements took the stock,
-- "origin line" the record line it was taken for and is priced by.
--
-- Rules, each inside the functions that write the rows, for every caller:
--  1. once per quantity line, over every live row and every supplier (index);
--  2. a claim is never more than its quantity line still has out, when it is
--     supplied and again when its item is issued;
--  3. nothing new is supplied for an origin line while another live claim on
--     it is more than its own quantity line has out (goods came back and were
--     taken again);
--  4. an origin line is supplied whole or by quantity, never both;
--  5. 1 to 4 run under one transaction lock per origin line, taken in one
--     sorted order before any row is touched.
-- A return takes no lock: whichever commits first, the issue refuses, or the
-- issued bill stands and a correction is due. No return is ever blocked.
ALTER TABLE platform.open_item_supplied_lines
  ADD COLUMN quantity_line_id uuid,
  ADD COLUMN origin_line_id uuid,
  ADD COLUMN quantity numeric(38,18),
  ADD COLUMN amount_minor bigint,
  ADD CONSTRAINT open_item_supplied_lines_claim CHECK (
    num_nonnulls(quantity_line_id, origin_line_id, quantity, amount_minor) = 0
    OR (num_nonnulls(quantity_line_id, origin_line_id, quantity, amount_minor) = 4
      AND quantity > 0 AND amount_minor > 0 AND consume_once));

CREATE UNIQUE INDEX open_item_supplied_lines_quantity_line ON platform.open_item_supplied_lines
  (tenant_id, environment_id, legal_entity_id, quantity_line_id) WHERE released_at IS NULL;
CREATE INDEX open_item_supplied_lines_origin_line ON platform.open_item_supplied_lines
  (tenant_id, environment_id, legal_entity_id, origin_line_id) WHERE released_at IS NULL AND origin_line_id IS NOT NULL;
CREATE INDEX inventory_movement_facts_source_line ON platform.inventory_movement_facts
  (tenant_id, environment_id, company_id, source_line_id);

-- What each stock line still has out: taken less put back (a return carries
-- the same source line with the opposite sign). Lines with no movement are 0.
CREATE FUNCTION north_star_internal.stock_line_out(company uuid, lines uuid[])
RETURNS TABLE(line_id uuid, quantity_out numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.id, coalesce((SELECT -sum(m.quantity_delta) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id, m.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
        AND m.company_id = company
        AND m.source_line_id = l.id), 0)
    FROM (SELECT DISTINCT unnest(lines) AS id) l
$$;

-- Rule 5. Keys are record IDs as stored text, in one byte order.
CREATE FUNCTION north_star_internal.open_item_lock_origins(origins text[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE origin text; BEGIN
  FOR origin IN SELECT DISTINCT o COLLATE "C" FROM unnest(origins) o WHERE o IS NOT NULL ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem.origin:'
      || north_star_internal.trusted_tenant_id()::text || ':' || north_star_internal.trusted_environment_id()::text
      || ':' || origin, 0)); END LOOP; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND NEW.consume_once = OLD.consume_once AND NEW.header_fence = OLD.header_fence
     AND NEW.hold IS NOT DISTINCT FROM OLD.hold AND NEW.declaration_digest IS NOT DISTINCT FROM OLD.declaration_digest
     AND NEW.quantity_line_id IS NOT DISTINCT FROM OLD.quantity_line_id
     AND NEW.origin_line_id IS NOT DISTINCT FROM OLD.origin_line_id
     AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;

-- 0159's body, plus the claim columns and rules 1 to 5.
CREATE OR REPLACE FUNCTION platform.open_item_supply_lines(supplier text, operation text, request_key uuid,
  rows jsonb, withdrawn uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key); changed integer; BEGIN
  IF invocation IS NULL OR supplier !~ '^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$'
     OR supplier LIKE 'northstar.openitem:%' THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  -- Rule 5: before any row, the origins supplied here and those withdrawn.
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(
    SELECT (r->>'originLineId')::uuid::text FROM jsonb_array_elements(rows) r WHERE r ? 'originLineId'
    UNION ALL SELECT s->>'recordId' FROM jsonb_array_elements(rows) r, jsonb_array_elements(r->'sources') s
      WHERE NOT r ? 'originLineId' AND coalesce((r->>'consumeOnce')::boolean, false)
    UNION ALL SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)));
  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)
        AND s.supplier = open_item_supply_lines.supplier AND s.released_at IS NULL AND s.issued_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> array_length(withdrawn, 1) THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF; END IF;
  <<supply>> BEGIN
    INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id, line_id,
        line_revision, counterparty_id, currency, supplier, supply_key, sources, use_fences, invocation_id, earned_through,
        consume_once, header_fence, hold, declaration_digest, quantity_line_id, origin_line_id, quantity, amount_minor)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END,
        coalesce((r->>'consumeOnce')::boolean, false), coalesce(r->'headerFence', '[]'::jsonb),
        CASE WHEN jsonb_typeof(r->'hold') = 'object' THEN r->'hold' END, r->>'declarationDigest',
        (r->>'quantityLineId')::uuid, (r->>'originLineId')::uuid, (r->>'quantity')::numeric, (r->>'amountMinor')::bigint
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END;
  -- Rule 4, both directions, over the rows just written.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines w ON (w.tenant_id, w.environment_id, w.legal_entity_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id)
        AND w.sources @> jsonb_build_array(jsonb_build_object('recordId', n.origin_line_id::text))
        AND w.released_at IS NULL AND w.consume_once AND w.quantity_line_id IS NULL
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.quantity_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r))
     OR EXISTS (SELECT FROM platform.open_item_supplied_lines n, jsonb_array_elements(n.sources) o
      JOIN platform.open_item_supplied_lines c ON (c.tenant_id, c.environment_id) = (tenant, environment)
        AND c.origin_line_id = (o->>'recordId')::uuid AND c.released_at IS NULL
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND c.legal_entity_id = n.legal_entity_id
        AND n.quantity_line_id IS NULL AND n.consume_once
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)) THEN
    RAISE EXCEPTION 'openItem.supplyBilledOtherWay'; END IF;
  -- Rule 2.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n,
        LATERAL north_star_internal.stock_line_out(n.legal_entity_id, ARRAY[n.quantity_line_id]) o
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.quantity_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND n.quantity > o.quantity_out) THEN
    RAISE EXCEPTION 'openItem.supplyOverTaken'; END IF;
  -- Rule 3.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines c ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.origin_line_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id, n.origin_line_id)
        AND c.released_at IS NULL AND c.line_id <> n.line_id
      CROSS JOIN LATERAL north_star_internal.stock_line_out(c.legal_entity_id, ARRAY[c.quantity_line_id]) o
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment)
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND c.quantity > o.quantity_out) THEN
    RAISE EXCEPTION 'openItem.supplyReturnedUnsettled'; END IF; END $$;

-- 0082's body, plus rules 2 and 5 at issue. Void is unchanged.
CREATE OR REPLACE FUNCTION platform.open_item_mark_supplied(grant_key uuid, item uuid, lines uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; changed integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.input->>'recordId' IS DISTINCT FROM item::text THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF g.capability_id = 'northstar.openitem:capability.open_item_issue' THEN
    PERFORM north_star_internal.open_item_lock_origins(ARRAY(
      SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item) AND s.released_at IS NULL));
    IF lines IS NULL OR EXISTS (SELECT FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
          AND s.issued_at IS NULL AND s.released_at IS NULL AND s.line_id <> ALL(lines)) THEN
      RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
    IF EXISTS (SELECT FROM platform.open_item_supplied_lines s,
          LATERAL north_star_internal.stock_line_out(s.legal_entity_id, ARRAY[s.quantity_line_id]) o
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
          AND s.quantity_line_id IS NOT NULL AND s.issued_at IS NULL AND s.released_at IS NULL
          AND s.quantity > o.quantity_out) THEN
      RAISE EXCEPTION 'openItem.supplyOverTaken'; END IF;
    UPDATE platform.open_item_supplied_lines s SET issued_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
        AND s.line_id = ANY(lines) AND s.issued_at IS NULL AND s.released_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> coalesce(array_length(lines, 1), 0) THEN RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
  ELSIF g.capability_id = 'northstar.openitem:capability.open_item_void' AND lines IS NULL THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item) AND s.released_at IS NULL;
  ELSE RAISE EXCEPTION 'openItem.supplyUnbound'; END IF; END $$;

-- 0159's reader of a supplier's rows, now with the claim. PostgreSQL cannot
-- add result columns in place, so the function is replaced and 0159's one
-- grant (EXECUTE, to the same role) is stated again.
DROP FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text);
CREATE FUNCTION platform.open_item_supplied_by_key_prefix(supplier text, company uuid, prefix text)
RETURNS TABLE(line_id uuid, item_id uuid, line_revision bigint, supply_key text, counterparty_id uuid, currency text,
  sources jsonb, header_fence jsonb, hold jsonb, declaration_digest text, earned_through date, issued boolean,
  released boolean, quantity_line_id uuid, origin_line_id uuid, quantity numeric, amount_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.line_revision, s.supply_key, s.counterparty_id, s.currency, s.sources, s.header_fence,
         s.hold, s.declaration_digest, s.earned_through, s.issued_at IS NOT NULL, s.released_at IS NOT NULL,
         s.quantity_line_id, s.origin_line_id, s.quantity, s.amount_minor
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.supplier = open_item_supplied_by_key_prefix.supplier AND s.legal_entity_id = company AND s.consume_once
      AND length(prefix) BETWEEN 2 AND 2048 AND left(s.supply_key, length(prefix)) = prefix
    ORDER BY s.supplied_at, s.line_id
$$;

REVOKE ALL ON FUNCTION north_star_internal.stock_line_out(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_lock_origins(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_line_out(uuid, uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text) TO north_star_runtime;
