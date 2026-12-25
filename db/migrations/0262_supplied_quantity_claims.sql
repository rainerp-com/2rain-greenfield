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
--     sorted order before any row is touched;
--  6. what an issued, not void credit note took back of a claim, as a quantity,
--     no longer counts in 3. It frees exactly that much, never the quantity
--     line itself (1), and a credit without a quantity frees nothing. Voided,
--     it counts again; the void is refused when something of the origin line
--     was supplied after the credit and would not have been without it. A later
--     credit of the same line stands in for an earlier one, so it answers for
--     what was supplied because of the earlier one too.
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

-- Rule 6: what credit notes took back of claimed lines, one row per credit line,
-- written when the credit is issued and closed when it is void. It is no claim.
-- "beside": the live claims of the origin line that were there without any
-- credit of this line: what another live credit of it leaves out stays out.
CREATE TABLE platform.open_item_credited_claims (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  credit_id uuid NOT NULL,
  credit_line_id uuid NOT NULL,
  line_id uuid NOT NULL,
  quantity numeric(38,18) CHECK (quantity > 0),
  amount_minor bigint NOT NULL,
  beside uuid[] NOT NULL,
  credited_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  released_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, credit_line_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  FOREIGN KEY (tenant_id, environment_id, line_id)
    REFERENCES platform.open_item_supplied_lines (tenant_id, environment_id, line_id)
);
CREATE INDEX open_item_credited_claims_line ON platform.open_item_credited_claims
  (tenant_id, environment_id, line_id) WHERE released_at IS NULL;
CREATE INDEX open_item_credited_claims_credit ON platform.open_item_credited_claims
  (tenant_id, environment_id, credit_id);
CREATE FUNCTION north_star_internal.open_item_credited_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.released_at IS NULL AND NEW.released_at IS NOT NULL
     AND to_jsonb(NEW) - 'released_at' = to_jsonb(OLD) - 'released_at' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.creditedImmutable'; END $$;
CREATE TRIGGER open_item_credited_claims_forward BEFORE UPDATE OR DELETE ON platform.open_item_credited_claims
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_credited_forward();
CREATE TRIGGER open_item_credited_claims_no_truncate BEFORE TRUNCATE ON platform.open_item_credited_claims
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_credited_forward();

-- What live credits took back of one claimed line; "but": a credit left out.
CREATE FUNCTION north_star_internal.open_item_credited(line uuid, but uuid DEFAULT NULL) RETURNS numeric
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(c.quantity), 0) FROM platform.open_item_credited_claims c
    WHERE (c.tenant_id, c.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND c.line_id = line AND c.released_at IS NULL AND c.credit_id IS DISTINCT FROM but
$$;

-- The lines of one credit note that take back a claimed, issued line, as they
-- are stored now. "quantity" is null where none was given or none is declared.
CREATE FUNCTION north_star_internal.open_item_credit_claims(item jsonb, storage jsonb, credit uuid)
RETURNS TABLE(credit_line_id uuid, line_id uuid, company uuid, origin uuid, taken numeric, amount numeric,
  claimed numeric, claimed_minor bigint, earlier numeric, earlier_minor bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  quantity text := names#>>ARRAY['at', item#>>'{credits,quantityFieldId}']; BEGIN
  RETURN QUERY EXECUTE format('SELECT l.record_id, s.line_id, s.legal_entity_id, s.origin_line_id, %s, l.%I::numeric,
      s.quantity, s.amount_minor, north_star_internal.open_item_credited(s.line_id, $3),
      (SELECT coalesce(sum(p.amount_minor), 0)::bigint FROM platform.open_item_credited_claims p
        WHERE (p.tenant_id, p.environment_id, p.line_id) = (s.tenant_id, s.environment_id, s.line_id)
          AND p.released_at IS NULL AND p.credit_id <> $3)
    FROM north_star_module.%I l JOIN platform.open_item_supplied_lines s
      ON (s.tenant_id, s.environment_id, s.legal_entity_id, s.line_id) = (l.tenant_id, l.environment_id, l.legal_entity_id, l.%I)
    WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, $3) AND l.archived_at IS NULL
      AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND s.quantity_line_id IS NOT NULL ORDER BY 1',
    CASE WHEN quantity IS NULL THEN 'NULL::numeric' ELSE format('l.%I::numeric', quantity) END,
    names#>>ARRAY['at', item#>>'{lines,amountFieldId}'], names->>'table',
    names#>>ARRAY['at', item#>>'{credits,lineRelationId}'], names#>>ARRAY['at', item#>>'{lines,relationId}'])
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), credit; END $$;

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
        AND c.quantity - north_star_internal.open_item_credited(c.line_id) > o.quantity_out) THEN
    RAISE EXCEPTION 'openItem.supplyReturnedUnsettled'; END IF; END $$;

-- 0082's body, plus rules 2 and 5 at issue, and rule 6 when the item issued or
-- voided is a credit note. The void of any other item is unchanged.
CREATE OR REPLACE FUNCTION platform.open_item_mark_supplied(grant_key uuid, item uuid, lines uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; changed integer; note jsonb; storage jsonb; over record; BEGIN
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
    SELECT coalesce(op#>'{openItem,issue,item}', op#>'{openItem,item}') INTO note FROM jsonb_array_elements(
      north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
      WHERE op->>'operationId' = g.operation_id;
    IF note ? 'credits' THEN
      storage := north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.storage-target');
      PERFORM north_star_internal.open_item_lock_origins(ARRAY(
        SELECT c.origin::text FROM north_star_internal.open_item_credit_claims(note, storage, item) c));
      IF EXISTS (SELECT FROM north_star_internal.open_item_credit_claims(note, storage, item) c WHERE c.taken <= 0) THEN
        RAISE EXCEPTION 'openItemPost.creditQuantityInvalid'; END IF;
      -- Never more than was billed, over every credit of the line.
      SELECT greatest(max(c.claimed - c.earlier), 0) AS remaining, sum(c.taken) AS taken INTO over
        FROM north_star_internal.open_item_credit_claims(note, storage, item) c GROUP BY c.line_id
        HAVING sum(c.taken) > max(c.claimed - c.earlier) LIMIT 1;
      IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverQuantity: % %', trim_scale(over.remaining), trim_scale(over.taken); END IF;
      INSERT INTO platform.open_item_credited_claims
          (tenant_id, environment_id, legal_entity_id, credit_id, credit_line_id, line_id, quantity, amount_minor, beside)
        SELECT tenant, environment, c.company, item, c.credit_line_id, c.line_id, c.taken, round(c.amount * 100)::bigint,
          ARRAY(SELECT o.line_id FROM platform.open_item_supplied_lines o
            WHERE (o.tenant_id, o.environment_id, o.legal_entity_id, o.origin_line_id) = (tenant, environment, c.company, c.origin)
              AND o.released_at IS NULL
              AND NOT EXISTS (SELECT FROM platform.open_item_credited_claims p
                WHERE (p.tenant_id, p.environment_id, p.line_id) = (tenant, environment, c.line_id)
                  AND p.released_at IS NULL AND p.quantity IS NOT NULL AND o.line_id <> ALL (p.beside)))
        FROM north_star_internal.open_item_credit_claims(note, storage, item) c; END IF;
  ELSIF g.capability_id = 'northstar.openitem:capability.open_item_void' AND lines IS NULL THEN
    PERFORM north_star_internal.open_item_lock_origins(ARRAY(
      SELECT s.origin_line_id::text FROM platform.open_item_credited_claims c
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
        WHERE (c.tenant_id, c.environment_id, c.credit_id) = (tenant, environment, item) AND c.released_at IS NULL));
    IF EXISTS (SELECT FROM platform.open_item_credited_claims c
          JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
          CROSS JOIN LATERAL north_star_internal.stock_line_out(s.legal_entity_id, ARRAY[s.quantity_line_id]) o
          JOIN platform.open_item_supplied_lines n ON (n.tenant_id, n.environment_id, n.legal_entity_id, n.origin_line_id)
              = (s.tenant_id, s.environment_id, s.legal_entity_id, s.origin_line_id)
            AND n.released_at IS NULL AND n.line_id <> ALL (c.beside)
        WHERE (c.tenant_id, c.environment_id, c.credit_id) = (tenant, environment, item) AND c.released_at IS NULL
          AND c.quantity IS NOT NULL AND s.released_at IS NULL
          AND s.quantity - north_star_internal.open_item_credited(s.line_id, item) > o.quantity_out) THEN
      RAISE EXCEPTION 'openItem.creditVoidBilledSince'; END IF;
    UPDATE platform.open_item_credited_claims c SET released_at = clock_timestamp()
      WHERE (c.tenant_id, c.environment_id, c.credit_id) = (tenant, environment, item) AND c.released_at IS NULL;
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item) AND s.released_at IS NULL;
  ELSE RAISE EXCEPTION 'openItem.supplyUnbound'; END IF; END $$;

-- What a credit frees is reviewed and digested with its posting: 0241's facts and
-- plan, wrapped, so the page and the post tell and check the same quantities.
ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_credit_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE facts jsonb := north_star_internal.open_item_post_credit_facts(binding, storage, item_id, company); BEGIN
  IF NOT coalesce(binding#>'{item,credits}' ? 'quantityFieldId', false) OR facts IS NULL THEN RETURN facts; END IF;
  RETURN facts || jsonb_build_object('creditedClaims', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'taken', trim_scale(c.taken)::text, 'amount', c.amount::text, 'claimed', trim_scale(c.claimed)::text,
      'claimedMinor', c.claimed_minor::text, 'earlier', trim_scale(c.earlier)::text, 'earlierMinor', c.earlier_minor::text, 'line', c.line_id) ORDER BY c.credit_line_id), '[]')
    FROM north_star_internal.open_item_credit_claims(binding->'item', storage, item_id) c)); END $$;
ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_credit_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; over record; BEGIN
  IF NOT facts ? 'creditedClaims' THEN
    RETURN north_star_internal.open_item_post_credit_plan(binding, company, item_id, facts, components); END IF;
  plan := north_star_internal.open_item_post_credit_plan(binding, company, item_id, facts - 'creditedClaims', components);
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'creditedClaims') c WHERE (c->>'taken')::numeric <= 0) THEN
    RAISE EXCEPTION 'openItemPost.creditQuantityInvalid'; END IF;
  SELECT greatest(max((c->>'claimed')::numeric - (c->>'earlier')::numeric), 0) AS remaining, sum((c->>'taken')::numeric) AS taken
    INTO over FROM jsonb_array_elements(facts->'creditedClaims') c GROUP BY c->>'line'
    HAVING sum((c->>'taken')::numeric) > max((c->>'claimed')::numeric - (c->>'earlier')::numeric) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverQuantity: % %', trim_scale(over.remaining), trim_scale(over.taken); END IF;
  plan := (plan - 'postingDigest') || jsonb_build_object('creditedClaims', facts->'creditedClaims');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- 0159's reader of a supplier's rows, now with the claim and what credits took
-- back of it ("credits": each live credit of the line, the oldest first, with
-- its quantity, null where none was given, its amount and when it was issued,
-- so that one rule in the application says which of them lowered which).
-- PostgreSQL cannot
-- add result columns in place, so the function is replaced and 0159's one
-- grant (EXECUTE, to the same role) is stated again.
DROP FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text);
CREATE FUNCTION platform.open_item_supplied_by_key_prefix(supplier text, company uuid, prefix text)
RETURNS TABLE(line_id uuid, item_id uuid, line_revision bigint, supply_key text, counterparty_id uuid, currency text,
  sources jsonb, header_fence jsonb, hold jsonb, declaration_digest text, earned_through date, issued boolean,
  released boolean, quantity_line_id uuid, origin_line_id uuid, quantity numeric, amount_minor bigint,
  credited numeric, credited_minor bigint, credits jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, s.line_revision, s.supply_key, s.counterparty_id, s.currency, s.sources, s.header_fence,
         s.hold, s.declaration_digest, s.earned_through, s.issued_at IS NOT NULL, s.released_at IS NOT NULL,
         s.quantity_line_id, s.origin_line_id, s.quantity, s.amount_minor,
         north_star_internal.open_item_credited(s.line_id), c.amount_minor, c.credits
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

REVOKE ALL ON FUNCTION north_star_internal.stock_line_out(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_lock_origins(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_line_out(uuid, uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_by_key_prefix(text, uuid, text) TO north_star_runtime;

ALTER TABLE platform.open_item_credited_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_credited_claims FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_credited_claims FROM PUBLIC;
DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['open_item_credited_forward()', 'open_item_credited(uuid,uuid)',
      'open_item_credit_claims(jsonb,jsonb,uuid)', 'open_item_post_facts(jsonb,jsonb,uuid,uuid)',
      'open_item_post_credit_facts(jsonb,jsonb,uuid,uuid)', 'open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)',
      'open_item_post_credit_plan(jsonb,uuid,uuid,jsonb,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION north_star_internal.%s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine); END LOOP; END $access$;
