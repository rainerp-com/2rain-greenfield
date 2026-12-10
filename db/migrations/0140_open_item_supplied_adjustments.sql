-- BILLING-RULES slice 1 (docs/design-notes/BILLING-RULES.md §4.2): the
-- evidence of what a billing rule did to a supplied line. Evidence only:
-- issue and posting read the line amount, never this column.
--
-- adjustments: {grossCents, steps:[{ruleId, kind, rate, cents}], netCents,
-- companionOf} with netCents >= 0, grossCents >= 0, netCents <= grossCents
-- and at most 12 steps. It joins the 0139 immutability comparison, so a
-- supplied row's evidence never changes after it is written.
ALTER TABLE platform.open_item_supplied_lines
  ADD COLUMN adjustments jsonb CHECK (adjustments IS NULL OR (
    jsonb_typeof(adjustments) = 'object'
    AND jsonb_typeof(adjustments->'grossCents') = 'string' AND (adjustments->>'grossCents') ~ '^[0-9]{1,18}$'
    AND jsonb_typeof(adjustments->'netCents') = 'string' AND (adjustments->>'netCents') ~ '^[0-9]{1,18}$'
    AND (adjustments->>'netCents')::numeric <= (adjustments->>'grossCents')::numeric
    AND jsonb_typeof(adjustments->'steps') = 'array' AND jsonb_array_length(adjustments->'steps') <= 12));

CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND NEW.consume_once = OLD.consume_once AND NEW.header_fence = OLD.header_fence
     AND NEW.hold IS NOT DISTINCT FROM OLD.hold AND NEW.declaration_digest IS NOT DISTINCT FROM OLD.declaration_digest
     AND NEW.adjustments IS NOT DISTINCT FROM OLD.adjustments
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
        consume_once, header_fence, hold, declaration_digest, adjustments)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END,
        coalesce((r->>'consumeOnce')::boolean, false), coalesce(r->'headerFence', '[]'::jsonb),
        CASE WHEN jsonb_typeof(r->'hold') = 'object' THEN r->'hold' END, r->>'declarationDigest',
        CASE WHEN jsonb_typeof(r->'adjustments') = 'object' THEN r->'adjustments' END
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END; END $$;
