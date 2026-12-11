-- X5-DOCGEN slice 2 (docs/design-notes/X5-DOCGEN.md §3.1): the open-item
-- core's half of "bill a record's lines onto an invoice". Engine-neutral: no
-- supplier name is written here; a supplier opts in per row.
--
-- 1. consume_once (A6, one-way door 3): a row supplied with consume_once is
--    counted among live DRAFT and ISSUED rows under its key, so a line is
--    billed once until its item is voided (released). Billing keeps the
--    draft-only key of 0082.
-- 2. header_fence (A3, N4): up to 12 {entityId, recordId, key, value} cells of
--    the source header the row was drafted from (a field ID, a link ID, or
--    "$company"), compared at issue: a changed customer, currency or company
--    refuses openItem.lineSourceChanged; any other header edit does not.
-- 3. hold (N5): {entityId, recordId, fieldId, states}: the source must still
--    be in one of states at issue.
-- 4. declaration_digest (N3): the digest of the declaration a row was drafted
--    under, compared by the supplier's review (never at issue).
-- 5. Readers by supply key prefix and by source record (A7, W2c).
ALTER TABLE platform.open_item_supplied_lines
  ADD COLUMN consume_once boolean NOT NULL DEFAULT false,
  ADD COLUMN header_fence jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(header_fence) = 'array' AND jsonb_array_length(header_fence) <= 12),
  ADD COLUMN hold jsonb CHECK (hold IS NULL OR (jsonb_typeof(hold) = 'object'
    AND jsonb_typeof(hold->'states') = 'array' AND jsonb_array_length(hold->'states') BETWEEN 1 AND 24)),
  ADD COLUMN declaration_digest text CHECK (declaration_digest IS NULL OR declaration_digest ~ '^[0-9a-f]{64}$');

-- A6: one live (draft or issued, not released) consume-once row per key.
CREATE UNIQUE INDEX open_item_supplied_lines_consumed_key ON platform.open_item_supplied_lines
  (tenant_id, environment_id, legal_entity_id, supplier, supply_key) WHERE released_at IS NULL AND consume_once;
CREATE INDEX open_item_supplied_lines_supplier ON platform.open_item_supplied_lines
  (tenant_id, environment_id, supplier, legal_entity_id) WHERE consume_once;
CREATE INDEX open_item_supplied_lines_sources ON platform.open_item_supplied_lines
  USING gin (sources jsonb_path_ops) WHERE released_at IS NULL;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND NEW.consume_once = OLD.consume_once AND NEW.header_fence = OLD.header_fence
     AND NEW.hold IS NOT DISTINCT FROM OLD.hold AND NEW.declaration_digest IS NOT DISTINCT FROM OLD.declaration_digest
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;

CREATE OR REPLACE FUNCTION platform.open_item_supply_lines(supplier text, operation text, request_key uuid,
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
        line_revision, counterparty_id, currency, supplier, supply_key, sources, use_fences, invocation_id, earned_through,
        consume_once, header_fence, hold, declaration_digest)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END,
        coalesce((r->>'consumeOnce')::boolean, false), coalesce(r->'headerFence', '[]'::jsonb),
        CASE WHEN jsonb_typeof(r->'hold') = 'object' THEN r->'hold' END, r->>'declarationDigest'
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END; END $$;

-- The issue fence's extra cells of the item's live rows (header fence, hold).
CREATE FUNCTION platform.open_item_supplied_fences(item uuid) RETURNS TABLE(line_id uuid, header_fence jsonb,
  hold jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.header_fence, s.hold FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.item_id = item AND s.released_at IS NULL
$$;

-- A7, W2c: a supplier's consume-once rows of one company whose key starts
-- with prefix (the source record's part of the key), live and released.
CREATE FUNCTION platform.open_item_supplied_by_key_prefix(supplier text, company uuid, prefix text)
RETURNS TABLE(line_id uuid, item_id uuid, line_revision bigint, supply_key text, counterparty_id uuid, currency text,
  sources jsonb, header_fence jsonb, hold jsonb, declaration_digest text, earned_through date, issued boolean,
  released boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.line_revision, s.supply_key, s.counterparty_id, s.currency, s.sources, s.header_fence,
         s.hold, s.declaration_digest, s.earned_through, s.issued_at IS NOT NULL, s.released_at IS NOT NULL
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.supplier = open_item_supplied_by_key_prefix.supplier AND s.legal_entity_id = company AND s.consume_once
      AND length(prefix) BETWEEN 2 AND 2048 AND left(s.supply_key, length(prefix)) = prefix
    ORDER BY s.supplied_at, s.line_id
$$;

-- A7: the live (not released) supplied rows derived from one source record:
-- the `invoiced` read (on an invoice; on an issued one).
CREATE FUNCTION platform.open_item_supplied_by_source(entity text, record uuid) RETURNS TABLE(line_id uuid,
  item_id uuid, issued boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.issued_at IS NOT NULL FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.released_at IS NULL
      AND s.sources @> jsonb_build_array(jsonb_build_object('entityId', entity, 'recordId', record::text))
$$;

-- The same read for the line write guard, which runs under the module role
-- inside the interpreter's write: each live row's item line and whether it
-- is issued (the guard skips a draft row whose item line was archived).
CREATE FUNCTION north_star_internal.open_item_line_invoiced(entity text, record uuid) RETURNS TABLE(line_id uuid,
  issued boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.issued_at IS NOT NULL
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.released_at IS NULL
      AND s.sources @> jsonb_build_array(jsonb_build_object('entityId', entity, 'recordId', record::text))
$$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'platform.open_item_supplied_fences(uuid)',
      'platform.open_item_supplied_by_key_prefix(text,uuid,text)',
      'platform.open_item_supplied_by_source(text,uuid)',
      'north_star_internal.open_item_line_invoiced(text,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_fences(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_by_key_prefix(text,uuid,text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_by_source(text,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.open_item_line_invoiced(text,uuid) TO north_star_runtime, north_star_module_runtime;
