-- EVERY-LINKED-1: a supplied line may bill a SHARE of one source line: a
-- percent of its agreed amount, the rest left for later bills. Engine-neutral;
-- no supplier name is written here. The figures are those of the press that
-- drafted it and are never changed after (the forward trigger): the percent it
-- starts from and bills, the agreed amount it was worked out from, its amount, and its part of
-- a deposit agreed for the line. A released row (withdrawn, or its item void)
-- counts no more, so its share is free again.
-- The five functions are the text of 0262 and 0275 with the marked additions; their one
-- grant (EXECUTE of the reader, to the same role) is stated again. Of the two new
-- functions open_item_shares_of reads the same rows for the same role, and
-- open_item_party_now is granted to nobody.
ALTER TABLE platform.open_item_supplied_lines
  ADD COLUMN share_line_id uuid,
  ADD COLUMN share_from numeric(7,4),
  ADD COLUMN share_percent numeric(7,4),
  ADD COLUMN share_agreed_minor bigint,
  ADD COLUMN share_minor bigint,
  ADD COLUMN share_deposit_agreed_minor bigint,
  ADD COLUMN share_deposit_minor bigint,
  ADD CONSTRAINT open_item_supplied_lines_share CHECK (
    num_nonnulls(share_line_id, share_from, share_percent, share_agreed_minor, share_minor, share_deposit_agreed_minor, share_deposit_minor) = 0
    OR (num_nonnulls(share_line_id, share_from, share_percent, share_agreed_minor, share_minor) = 5
      AND num_nonnulls(share_deposit_agreed_minor, share_deposit_minor) IN (0, 2)
      AND share_percent BETWEEN 0 AND 100 AND share_minor > 0 AND share_minor <= share_agreed_minor
      AND coalesce(share_deposit_minor BETWEEN 0 AND share_deposit_agreed_minor, true)
      AND consume_once AND quantity_line_id IS NULL));
CREATE INDEX open_item_supplied_lines_share_line ON platform.open_item_supplied_lines
  (tenant_id, environment_id, legal_entity_id, share_line_id) WHERE released_at IS NULL AND share_line_id IS NOT NULL;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND NEW.consume_once = OLD.consume_once AND NEW.header_fence = OLD.header_fence
     AND NEW.hold IS NOT DISTINCT FROM OLD.hold AND NEW.declaration_digest IS NOT DISTINCT FROM OLD.declaration_digest
     AND NEW.quantity_line_id IS NOT DISTINCT FROM OLD.quantity_line_id
     AND NEW.origin_line_id IS NOT DISTINCT FROM OLD.origin_line_id
     AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
     AND (NEW.share_line_id, NEW.share_from, NEW.share_percent, NEW.share_agreed_minor, NEW.share_minor, NEW.share_deposit_agreed_minor, NEW.share_deposit_minor)
       IS NOT DISTINCT FROM (OLD.share_line_id, OLD.share_from, OLD.share_percent, OLD.share_agreed_minor, OLD.share_minor, OLD.share_deposit_agreed_minor, OLD.share_deposit_minor)
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;

-- Who a customer is now: itself, or the live end of the merges its archive names (0257). A
-- record that was brought back has a later document, so its merge stands no more. Only the
-- definer functions below ask it.
CREATE FUNCTION north_star_internal.open_item_party_now(party uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE here uuid := party; leads uuid; seen uuid[] := ARRAY[party]; BEGIN
  LOOP
    SELECT (c#>>'{newState,value}')::uuid INTO leads FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE (d.tenant_id, d.environment_id, d.record_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), here::text)
        AND d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb AND c->>'fieldId' = 'mergedInto'
        AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents l
          WHERE (l.tenant_id, l.environment_id, l.record_type, l.record_id)
              = (d.tenant_id, d.environment_id, d.record_type, d.record_id) AND l.revision > d.revision);
    IF leads IS NULL OR leads = ANY(seen) THEN RETURN here; END IF;
    here := leads; seen := seen || leads; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_party_now(uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- 0275's two reads of lines billed whole: shares of one line stand on several bills.
-- BATCH-266: a credit line for time not used (CREDIT-AHEAD-1; its key starts with
-- "$unused") names the record whose time it takes back. It bills nothing, and one credit
-- has a line for the time and one for each percentage, so it is no bill of that record.
CREATE OR REPLACE FUNCTION platform.open_item_billed_whole(company uuid, records text[])
RETURNS TABLE (entity_id text, record_id uuid, line_id uuid, item_id uuid, line_revision bigint, issued boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.sources->0->>'entityId', (s.sources->0->>'recordId')::uuid, s.line_id, s.item_id, s.line_revision,
      s.issued_at IS NOT NULL
    FROM (SELECT DISTINCT r FROM unnest(records) r) asked CROSS JOIN LATERAL (
      SELECT l.* FROM platform.open_item_supplied_lines l
        WHERE l.sources @> jsonb_build_array(jsonb_build_object('recordId', asked.r)) AND l.released_at IS NULL
          AND (l.tenant_id, l.environment_id, l.legal_entity_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company)
          AND l.consume_once AND l.quantity_line_id IS NULL AND l.share_line_id IS NULL
          AND left(l.supply_key, 11) <> '["$unused",' -- BATCH-266
          AND jsonb_array_length(l.sources) = 1 AND NOT l.sources->0 ? 'entries') s
$$;

CREATE OR REPLACE FUNCTION platform.open_item_billed_twice(company uuid, records text[] DEFAULT NULL)
RETURNS TABLE (entity_id text, record_id uuid, line_id uuid, item_id uuid, issued boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT w.entity_id, w.record_id, w.line_id, w.item_id, w.issued FROM (
    SELECT o.*, count(*) OVER (PARTITION BY o.entity_id, o.record_id) AS bills FROM (
      SELECT a.entity_id, a.record_id, a.line_id, a.item_id, a.issued
        FROM platform.open_item_billed_whole(company, records) a
      UNION ALL SELECT s.sources->0->>'entityId', (s.sources->0->>'recordId')::uuid, s.line_id, s.item_id,
          s.issued_at IS NOT NULL
        FROM platform.open_item_supplied_lines s
        WHERE records IS NULL AND s.released_at IS NULL AND s.consume_once AND s.quantity_line_id IS NULL AND s.share_line_id IS NULL
          AND left(s.supply_key, 11) <> '["$unused",' -- BATCH-266
          AND (s.tenant_id, s.environment_id, s.legal_entity_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company)
          AND jsonb_array_length(s.sources) = 1 AND NOT s.sources->0 ? 'entries') o) w
    WHERE w.bills > 1 ORDER BY 1, 2, 5 DESC, 3
$$;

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
        consume_once, header_fence, hold, declaration_digest, quantity_line_id, origin_line_id, quantity, amount_minor,
        share_line_id, share_from, share_percent, share_agreed_minor, share_minor, share_deposit_agreed_minor, share_deposit_minor)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END,
        coalesce((r->>'consumeOnce')::boolean, false), coalesce(r->'headerFence', '[]'::jsonb),
        CASE WHEN jsonb_typeof(r->'hold') = 'object' THEN r->'hold' END, r->>'declarationDigest',
        (r->>'quantityLineId')::uuid, (r->>'originLineId')::uuid, (r->>'quantity')::numeric, (r->>'amountMinor')::bigint,
        (r->>'shareLineId')::uuid, (r->>'shareFrom')::numeric, (r->>'sharePercent')::numeric, (r->>'shareAgreedMinor')::bigint, (r->>'shareMinor')::bigint,
        (r->>'shareDepositAgreedMinor')::bigint, (r->>'shareDepositMinor')::bigint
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
    RAISE EXCEPTION 'openItem.supplyReturnedUnsettled'; END IF;
  -- Rule 7: a line billed in shares is billed in no other way.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines w ON (w.tenant_id, w.environment_id, w.legal_entity_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id)
        AND w.sources @> jsonb_build_array(jsonb_build_object('recordId', coalesce(n.share_line_id::text, n.sources#>>'{0,recordId}')))
        AND w.released_at IS NULL AND w.consume_once
        AND (w.share_line_id IS NULL) <> (n.share_line_id IS NULL)
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.consume_once
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)) THEN
    RAISE EXCEPTION 'openItem.supplyBilledOtherWay'; END IF;
  -- Rule 8: the live shares of a line, drafts and issued bills together, are
  -- never more than 100 %, than the agreed amount or than the agreed deposit
  -- of the share supplied now; at 100 % they are exactly the agreed amount.
  -- Each share starts where the others end, so two presses that did not see
  -- each other never both bill "up to 40 %".
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.share_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND n.share_from <> (SELECT coalesce(sum(c.share_percent), 0) FROM platform.open_item_supplied_lines c
          WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.share_line_id)
              = (n.tenant_id, n.environment_id, n.legal_entity_id, n.share_line_id)
            AND c.released_at IS NULL AND c.line_id <> n.line_id)) THEN
    RAISE EXCEPTION 'openItem.supplyShareMoved'; END IF;
  -- Rule 9: the shares of a line go to one customer, in one currency.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines c ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.share_line_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id, n.share_line_id)
        AND c.released_at IS NULL AND c.line_id <> n.line_id
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.share_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND (c.currency <> n.currency OR north_star_internal.open_item_party_now(c.counterparty_id)
          <> north_star_internal.open_item_party_now(n.counterparty_id))) THEN
    RAISE EXCEPTION 'openItem.supplyOtherParty'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      CROSS JOIN LATERAL (SELECT sum(c.share_percent) AS percent, sum(c.share_minor) AS minor,
            sum(coalesce(c.share_deposit_minor, 0)) AS deposit
          FROM platform.open_item_supplied_lines c
          WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.share_line_id)
              = (n.tenant_id, n.environment_id, n.legal_entity_id, n.share_line_id) AND c.released_at IS NULL) live
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.share_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND (live.percent > 100 OR live.minor > n.share_agreed_minor
          OR (live.percent = 100 AND live.minor <> n.share_agreed_minor)
          OR live.deposit > coalesce(n.share_deposit_agreed_minor, 0))) THEN
    RAISE EXCEPTION 'openItem.supplyOverAgreed'; END IF; END $$;

DROP FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text);
CREATE FUNCTION platform.open_item_supplied_by_key_prefix(supplier text, company uuid, prefix text)
RETURNS TABLE(line_id uuid, item_id uuid, line_revision bigint, supply_key text, counterparty_id uuid, currency text,
  sources jsonb, header_fence jsonb, hold jsonb, declaration_digest text, earned_through date, issued boolean,
  released boolean, quantity_line_id uuid, origin_line_id uuid, quantity numeric, amount_minor bigint,
  credited numeric, credited_minor bigint, credits jsonb,
  share_percent numeric, share_agreed_minor bigint, share_minor bigint, share_deposit_agreed_minor bigint, share_deposit_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.line_revision, s.supply_key, s.counterparty_id, s.currency, s.sources, s.header_fence,
         s.hold, s.declaration_digest, s.earned_through, s.issued_at IS NOT NULL, s.released_at IS NOT NULL,
         s.quantity_line_id, s.origin_line_id, s.quantity, s.amount_minor,
         north_star_internal.open_item_credited(s.line_id), c.amount_minor, c.credits,
         s.share_percent, s.share_agreed_minor, s.share_minor, s.share_deposit_agreed_minor, s.share_deposit_minor
    FROM platform.open_item_supplied_lines s
    CROSS JOIN LATERAL (SELECT coalesce(sum(q.amount_minor) FILTER (WHERE q.quantity IS NOT NULL), 0)::bigint AS amount_minor,
          coalesce(jsonb_agg(jsonb_build_object('credit', q.credit_id, 'amountMinor', q.amount_minor::text,
              'quantity', trim_scale(q.quantity)::text,
              'at', to_char(q.credited_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'))
            ORDER BY q.credited_at, q.credit_line_id), '[]') AS credits
        FROM platform.open_item_credited_claims q
        WHERE (q.tenant_id, q.environment_id, q.line_id) = (s.tenant_id, s.environment_id, s.line_id) AND q.released_at IS NULL) c
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.supplier = open_item_supplied_by_key_prefix.supplier AND s.legal_entity_id = company AND s.consume_once
      AND length(prefix) BETWEEN 2 AND 2048 AND left(s.supply_key, length(prefix)) = prefix
    ORDER BY s.supplied_at, s.line_id
$$;

-- The live shares of source lines, of every supplier, button and kind of item.
CREATE FUNCTION platform.open_item_shares_of(company uuid, lines uuid[])
RETURNS TABLE(line_id uuid, item_id uuid, line_revision bigint, share_line_id uuid, issued boolean, share_percent numeric,
  share_agreed_minor bigint, share_minor bigint, share_deposit_agreed_minor bigint, share_deposit_minor bigint,
  currency text, counterparty_now uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.line_revision, s.share_line_id, s.issued_at IS NOT NULL, s.share_percent,
         s.share_agreed_minor, s.share_minor, s.share_deposit_agreed_minor, s.share_deposit_minor,
         s.currency, north_star_internal.open_item_party_now(s.counterparty_id)
    FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND s.legal_entity_id = company AND s.share_line_id = ANY(lines) AND s.released_at IS NULL
    ORDER BY s.supplied_at, s.line_id
$$;
REVOKE ALL ON FUNCTION platform.open_item_shares_of(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_shares_of(uuid, uuid[]) TO north_star_runtime;
REVOKE ALL ON FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text) TO north_star_runtime;
