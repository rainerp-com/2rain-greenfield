-- MANY-MAKERS-1: one line, billed whole, on one bill. The key of a billed line names the
-- type of invoice (0159), so a line table billed onto two types of invoice was billed twice
-- and nothing refused it. From now on every new bill is refused; a bill that stands already
-- is left as it is, and the read below lists the lines that stand on two.
--
-- A row stands for a whole line when it is supplied once (consume_once), claims no quantity
-- (0262) and names one record and nothing of it: clocked time names the entries it bills, and
-- several bills may each hold some of them. The lock is 0262's, one per billed record.

-- The lines billed whole on more than one live bill, one row for each bill line; all of a
-- company, or of these records only.
CREATE FUNCTION platform.open_item_billed_twice(company uuid, records text[] DEFAULT NULL)
RETURNS TABLE (entity_id text, record_id uuid, line_id uuid, item_id uuid, issued boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH whole AS (
    SELECT s.sources->0->>'entityId' AS entity, s.sources->0->>'recordId' AS record, s.line_id, s.item_id,
        s.issued_at IS NOT NULL AS issued
      FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id, s.environment_id, s.legal_entity_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), company)
        AND s.released_at IS NULL AND s.consume_once AND s.quantity_line_id IS NULL
        AND jsonb_array_length(s.sources) = 1 AND NOT s.sources->0 ? 'entries'
        AND (records IS NULL OR s.sources @> ANY(ARRAY(
          SELECT jsonb_build_array(jsonb_build_object('recordId', r)) FROM unnest(records) r))))
  SELECT w.entity, w.record::uuid, w.line_id, w.item_id, w.issued FROM whole w
    WHERE EXISTS (SELECT FROM whole o WHERE (o.entity, o.record) = (w.entity, w.record) AND o.line_id <> w.line_id)
    ORDER BY 1, 2, 5 DESC, 3
$$;
REVOKE ALL ON FUNCTION platform.open_item_billed_twice(uuid,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_billed_twice(uuid,text[]) TO north_star_runtime;

-- 0262's body, plus the one rule above.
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
  -- MANY-MAKERS-1: a line billed whole stands on one bill, whatever kind of bill it is.
  IF EXISTS (SELECT FROM (SELECT (r->>'legalEntityId')::uuid AS company,
          array_agg(DISTINCT r->'sources'->0->>'recordId') AS records, array_agg((r->>'lineId')::uuid) AS made
        FROM jsonb_array_elements(rows) r WHERE coalesce((r->>'consumeOnce')::boolean, false)
          AND NOT r ? 'originLineId' GROUP BY 1) n
      CROSS JOIN LATERAL platform.open_item_billed_twice(n.company, n.records) t
      WHERE t.line_id = ANY(n.made)) THEN
    RAISE EXCEPTION 'openItem.supplyBilledElsewhere'; END IF;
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
        AND c.quantity - north_star_internal.open_item_credited(c.line_id) > o.quantity_out) THEN
    RAISE EXCEPTION 'openItem.supplyReturnedUnsettled'; END IF; END $$;
