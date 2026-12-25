-- DROP-SHIP-1: goods that the supplier delivers straight to the customer come in and leave in one
-- transaction, and are taken back in one: two stock postings, so two journal entries where the
-- company keeps its stock in the books (LEDGER-ENTRIES-1, 0272).
--
-- 1. platform.delivery_undo_hold: before the locks of a plan, the undo takes what the two sides'
--    bills take before the books row: the keys of the customer's lines (0262), then the clearing
--    rows of the arrival, ascending. Then it answers whether one of them is billed. It takes locks
--    and gives no right: each half still needs its own grant, review and checks. EXECUTE for the
--    runtime login, as platform.ledger_plan_entries.
-- 2. north_star_internal.ledger_entry_planned: 0273's text, and in a plan of new entries also an
--    arrival's entry and the two of the undo, only for items the plan holds. What such an entry
--    locks beside them is locked before the plan: an arrival writes new clearing rows, its undo
--    holds them by 1.
-- 3. north_star_internal.stock_ship_relief: what a slip at cost takes out of the books is still what
--    the shared allocation of 0299 says, the average, but for a slip whose every line names the
--    line of an arrival: it takes exactly the cents, unit cost and quantity that line brought in
--    this very transaction, the same item at the same place, each line of it once. A slip that
--    names an arrival of an earlier transaction is refused: its goods lie in stock. 0299's
--    function keeps its text and its privileges under another name.
--    stock_cost_trace and stock_cost_undo_plan (0261): a cost added later follows the same rule. Of
--    freight on such an arrival all goes with the delivery; of freight on other goods nothing does.
-- 4. north_star_internal.staff_part_waits: 0303's text, and this part of a design stays closed in the
--    signed-in Builder until a deployment opens it by its name, directDelivery (0289).
-- 5. platform.stock_books_claims: one claim for each stock posting of a transaction, and no longer
--    one for the transaction. A claim still covers exactly the one entry whose digest it holds, and
--    a second entry that no plan covers is still refused, by the ledger's own writer (0272).
-- No table, account, ledger role, right or grant to a person.

ALTER TABLE platform.stock_books_claims DROP CONSTRAINT stock_books_claims_pkey,
  ADD CONSTRAINT stock_books_claims_pkey PRIMARY KEY (claimed_xact, transaction_id);

CREATE FUNCTION platform.delivery_undo_hold(company uuid, slip_lines uuid[], customer_lines uuid[], arrival_lines uuid[])
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL OR company IS NULL OR slip_lines IS NULL OR customer_lines IS NULL OR arrival_lines IS NULL
    THEN RAISE EXCEPTION 'delivery.invalid'; END IF;
  -- A bill issued while this waited must be seen.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(SELECT l::text FROM unnest(customer_lines) l));
  PERFORM FROM platform.stock_clearing_entitlements r JOIN platform.inventory_movement_facts m
      USING (tenant_id, environment_id, company_id, movement_id)
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)
    ORDER BY r.movement_id FOR UPDATE OF r;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id, s.environment_id, s.legal_entity_id) = (t, e, company)
      AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND (s.quantity_line_id = ANY (slip_lines)
        OR (s.quantity_line_id IS NULL AND EXISTS (SELECT FROM jsonb_array_elements(s.sources) x
          WHERE x->>'recordId' = ANY (ARRAY(SELECT l::text FROM unnest(customer_lines) l))))))
    THEN RETURN 'customer'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_receipt_position(t, e, company, m.movement_id) p
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)
        AND m.effect = 'receive' AND m.reversal_of_movement_id IS NULL AND p.billed)
    THEN RETURN 'supplier'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION platform.delivery_undo_hold(uuid, uuid[], uuid[], uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.delivery_undo_hold(uuid, uuid[], uuid[], uuid[]) TO north_star_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN cardinality(s.mirrors) > 0
    THEN s.company_id = company AND north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
    ELSE coalesce(kind = 'posting' AND (original IS NULL OR provenance->>'reasonCode' = 'stock.shipmentMirror')
      AND s.company_id = company
      AND CASE
        -- DROP-SHIP-1: an arrival beside the slip that takes the same goods to the customer; and
        -- the undo of both: the slip put back, the goods sent back. Each item its movements name.
        WHEN provenance->>'reasonCode' IN ('stock.receipt', 'stock.shipmentPartReturn', 'stock.shipmentMirror', 'stock.supplierReturn')
          THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND (SELECT bool_and(m.item_id = ANY (s.items) AND (m.effect, m.quantity_delta > 0) IN (VALUES
              ('receive', provenance->>'reasonCode' = 'stock.receipt'),
              ('return', provenance->>'reasonCode' IN ('stock.shipmentPartReturn', 'stock.shipmentMirror')))
              AND (m.effect = 'receive') = (provenance->>'reasonCode' IN ('stock.receipt', 'stock.supplierReturn')))
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)) IS TRUE
        ELSE CASE provenance->>'reasonCode'
        -- A slip at cost: each item its stock movements name.
        WHEN 'stock.shipment' THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid))
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)
              AND (m.effect <> 'issue' OR m.item_id <> ALL (s.items)))
        -- A customer's invoice: the series its number came from.
        WHEN 'openItem.issue' THEN EXISTS (SELECT FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid) AND n.sequence_id = ANY (s.sequences))
          AND EXISTS (SELECT FROM jsonb_array_elements(lines) l
            WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'D')
          AND NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable')
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;

ALTER FUNCTION north_star_internal.stock_ship_relief(uuid, uuid, uuid, uuid) RENAME TO stock_ship_relief_average;
CREATE FUNCTION north_star_internal.stock_ship_relief(t uuid, e uuid, c uuid, tx uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE named bigint; lines bigint; cur text; paired bigint; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  -- The lines the person confirmed; the kernel compared them with the stored slip (0099).
  SELECT count(*) FILTER (WHERE l ? 'deliveredWith'), count(*) INTO named, lines
    FROM platform.inventory_document_grants g CROSS JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') l
    WHERE (g.tenant_id, g.environment_id, g.company_id, g.transaction_id) = (t, e, c, tx) AND NOT g.reviewed ? 'originalTransaction';
  IF coalesce(named, 0) = 0 THEN RETURN north_star_internal.stock_ship_relief_average(t, e, c, tx); END IF;
  SELECT count(DISTINCT o.movement_id), min(k.currency) INTO paired, cur
    FROM platform.inventory_document_grants g CROSS JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') l
    JOIN platform.inventory_movement_facts m ON (m.tenant_id, m.environment_id, m.company_id, m.transaction_id, m.source_line_id) =
      (t, e, c, tx, (l->>'id')::uuid) AND m.effect = 'issue' AND m.disposition = 'complete'
    JOIN platform.inventory_movement_facts o ON (o.tenant_id, o.environment_id, o.company_id, o.source_line_id) =
      (t, e, c, (l->>'deliveredWith')::uuid) AND o.effect = 'receive' AND o.reversal_of_movement_id IS NULL
      AND o.xmin = pg_current_xact_id()::xid AND o.disposition = 'complete'
      AND (o.item_id, o.location_id, o.base_unit_id, o.quantity_delta, o.effective_at) =
        (m.item_id, m.location_id, m.base_unit_id, -m.quantity_delta, m.effective_at) AND o.recorded_at < m.recorded_at
    JOIN platform.inventory_cost_components k ON (k.tenant_id, k.environment_id, k.company_id, k.movement_id) = (t, e, c, m.movement_id)
    JOIN platform.inventory_cost_components b ON (b.tenant_id, b.environment_id, b.company_id, b.movement_id, b.currency) =
      (t, e, c, o.movement_id, k.currency) AND (b.minor_scale, b.minor_delta, b.unit_cost) = (k.minor_scale, -k.minor_delta, k.unit_cost)
    WHERE (g.tenant_id, g.environment_id, g.company_id, g.transaction_id) = (t, e, c, tx);
  IF named <> lines OR paired <> lines OR cur IS NULL OR (SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) = (t, e, c, tx)) <> lines
    THEN RAISE EXCEPTION 'stockAccounting.deliveredCost'; END IF;
  RETURN cur; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_ship_relief(uuid, uuid, uuid, uuid) FROM PUBLIC;

-- The takes of these items that went straight to a customer, each with the arrival movement whose cents
-- it took: the slip's line names the arrival's line (above), as the person confirmed it.
CREATE FUNCTION north_star_internal.stock_delivered_with(c uuid, items uuid[]) RETURNS TABLE(movement_id uuid, arrival uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT m.movement_id, o.movement_id
    FROM platform.inventory_movement_facts m
    JOIN platform.inventory_document_grants g ON (g.tenant_id, g.environment_id, g.company_id, g.transaction_id) =
      (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) AND jsonb_path_exists(g.reviewed, '$.lines[*].deliveredWith')
    CROSS JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') l
    JOIN platform.inventory_movement_facts o ON (o.tenant_id, o.environment_id, o.company_id, o.source_line_id) =
      (m.tenant_id, m.environment_id, m.company_id, (l->>'deliveredWith')::uuid) AND o.effect = 'receive' AND o.reversal_of_movement_id IS NULL
    WHERE (m.tenant_id, m.environment_id, m.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c) AND m.item_id = ANY (items)
      AND m.effect = 'issue' AND m.reversal_of_movement_id IS NULL AND (l->>'id')::uuid = m.source_line_id
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_delivered_with(uuid, uuid[]) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- 0261's body whole, but for goods that went straight to a customer: they left at their own arrival's
-- cents, so they take all of what is added to that arrival and nothing of what is added to any other.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_trace(c uuid,receipt uuid,item uuid,share numeric) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; fine constant numeric:=('1'||repeat('0',60))::numeric;
  items uuid[]:=ARRAY(SELECT north_star_internal.stock_cost_items(c,item)); held numeric[]:=array_fill(0::numeric,ARRAY[cardinality(items)]);
  stays numeric[]:=held; m record; seen boolean:=false; q numeric; part numeric; rest numeric; units numeric; own integer; at integer;
  ids uuid[]:='{}'; whose integer[]:='{}'; went numeric[]:='{}'; took numeric[]:='{}'; back numeric[]:='{}'; restored numeric[]:='{}';
  pairs text[]:='{}'; moved numeric[]:='{}'; straight uuid[]; mine uuid[]; kept integer; BEGIN
  SELECT coalesce(array_agg(d.movement_id),'{}'),coalesce(array_agg(d.movement_id) FILTER (WHERE d.arrival=receipt),'{}') INTO straight,mine
    FROM north_star_internal.stock_delivered_with(c,items) d;
  FOR m IN SELECT * FROM north_star_internal.stock_cost_movements(c,items) x ORDER BY x.n LOOP
    q:=trunc(m.quantity*quantum); own:=array_position(items,m.item_id);
    IF m.movement_id=receipt THEN stays[own]:=stays[own]+share*fine; seen:=true;
    ELSIF m.effect='mergeIn' THEN
      at:=array_position(pairs,m.merged);
      IF at IS NOT NULL THEN stays[own]:=stays[own]+moved[at]; END IF;
    ELSIF m.movement_id=ANY(straight) AND m.movement_id<>ALL(mine) THEN NULL;
    ELSIF m.reverses IS NULL AND q<0 THEN
      IF held[own]+q<0 THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
      part:=CASE WHEN m.movement_id=ANY(mine) THEN stays[own] ELSE div(stays[own]*(-q),held[own]) END; stays[own]:=stays[own]-part;
      IF m.effect='mergeOut' THEN pairs:=pairs||m.merged; moved:=moved||part;
      ELSE ids:=ids||m.movement_id; whose:=whose||own; went:=went||(-q); took:=took||part; back:=back||0::numeric; restored:=restored||0::numeric; END IF;
    ELSIF m.reverses IS NOT NULL THEN
      at:=array_position(ids,m.reverses);
      IF at IS NOT NULL THEN
        back[at]:=back[at]+q; part:=div(took[at]*back[at],went[at])-restored[at];
        restored[at]:=restored[at]+part; stays[own]:=stays[own]+part; END IF; END IF;
    held[own]:=held[own]+q;
    IF held[own]=0 AND stays[own]>0 THEN
      -- What the customer keeps of a delivery is what is left of its arrival: the rest is on it alone.
      kept:=(SELECT min(n) FROM unnest(ids,whose,went,back) WITH ORDINALITY x(id,i,w,b,n) WHERE i=own AND w<>b AND id=ANY(mine));
      rest:=stays[own]; units:=(SELECT sum(w-b) FROM unnest(whose,went,back) WITH ORDINALITY x(i,w,b,n) WHERE i=own AND n=coalesce(kept,n));
      IF coalesce(units,0)=0 THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
      FOR i IN 1..cardinality(ids) LOOP CONTINUE WHEN whose[i]<>own OR went[i]=back[i] OR i<>coalesce(kept,i);
        -- Counted anew from what is still out, so that a later return brings its own part of the rest only.
        went[i]:=went[i]-back[i]; part:=div(rest*went[i],units); took[i]:=took[i]-restored[i]+part;
        rest:=rest-part; units:=units-went[i]; back[i]:=0; restored[i]:=0; END LOOP;
      stays[own]:=0; END IF; END LOOP;
  IF NOT seen THEN RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
  IF (SELECT count(*) FROM unnest(stays) v WHERE v>0)>1 THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  RETURN jsonb_build_object('stays',(SELECT sum(v)::text FROM unnest(stays) v),
    'stands',coalesce((SELECT i FROM unnest(items,stays) x(i,v) WHERE v>0),item),
    'gone',coalesce((SELECT jsonb_agg(jsonb_build_object('movement',i,'part',(t-r)::text))
    FROM unnest(ids,took,restored) x(i,t,r) WHERE t-r>0),'[]')); END $$;

-- 0261's body whole, but for the same goods.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_undo_plan(c uuid,entity text,record uuid,addition uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.stock_cost_additions; books platform.ledger_companies; undone date; plan jsonb; BEGIN
  SELECT * INTO a FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id,x.source_entity_id,x.source_record_id)=
    (t,e,c,addition,entity,record) AND x.undoes IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  IF NOT north_star_internal.stock_cost_standing(c,addition) THEN RAISE EXCEPTION 'stockCost.alreadyUndone'; END IF;
  -- Merged into another part since: the cents went along, and nothing brings them back.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
        AND m.effect='mergeOut' AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)) THEN
    RAISE EXCEPTION 'stockCost.mergedSince'; END IF;
  -- Cents that went into stock leave only while no stock of that item left after them. A delivery
  -- straight to a customer took its own arrival's cents and none of these.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
        AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND m.quantity_delta<0
        AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
        AND m.movement_id NOT IN (SELECT d.movement_id FROM north_star_internal.stock_delivered_with(c,ARRAY[s.item_id]) d)
        AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'stockCost.stockLeftSince'; END IF;
  -- What came back since but waits for the books is not in the stock account yet.
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT s.item_id FROM platform.stock_cost_shares s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition))) THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  -- On the day of the cost; when stock went out with it and came back since, on the day it was all
  -- back in the books: before that day the stock account needs those cents.
  SELECT greatest(a.accounting_date,max(b.day)) INTO undone FROM platform.stock_cost_shares s
    CROSS JOIN LATERAL north_star_internal.stock_cost_booked(c,s.item_id) b
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
      AND b.reverses IS NOT NULL AND (b.effective_at,b.recorded_at)>(s.effective_at,s.recorded_at);
  -- Goods sent back to the supplier since left at their own cost, so on some day the rest may have been
  -- worth less than these cents, even when goods or another cost that came later hide it now.
  IF EXISTS (SELECT FROM (SELECT s.item_id,sum(s.stocked_minor) AS added FROM platform.stock_cost_shares s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0 GROUP BY s.item_id) z
      WHERE north_star_internal.stock_cost_lowest(c,z.item_id,undone)<z.added) THEN
    RAISE EXCEPTION 'stockCost.undoLeavesLess'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND undone<=books.closed_through THEN
    RAISE EXCEPTION 'stockCost.closed: % %',undone,books.closed_through; END IF;
  plan:=jsonb_build_object('addition',addition,'entry',a.entry_id,'currency',a.currency_code,'scale',a.minor_scale,'amount',a.amount_minor::text,
    'date',undone,'stocked',(SELECT sum(s.stocked_minor)::text FROM platform.stock_cost_shares s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition)));
  -- The stocked part is a cost: it follows from the addition, so the digest need not carry it to somebody it is withheld from.
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to((plan-'stocked')::text,'UTF8')),'hex')); END $$;

-- 0303's body whole, with the supplier's delivery to the customer among the parts opened by name.
-- CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime" || @.kind == "correctedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
