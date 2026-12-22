-- UNIT-STOCK-2: a bookable unit that is also stock, in a company with stock accounting too.
--
-- 1. A hand-over or return in an enrolled company writes a neutralTransfer outcome
--    and no journal, as a legacy location transfer does (0146), so a later issue
--    of the item still finds every movement decided. No cost is computed differently.
-- 2. With no stated time, the stock movement carries the booking event's own instant
--    (to the millisecond stock keeps); the deferred pairing compares them.
-- 3. A release that removes or changes a role's stock link is not activated while a
--    unit of that role is out: its return would have no way back into stock.
-- No table, role, permission, table grant or EXECUTE grant.

-- 0165 whole, plus the transfer of a booked unit: its own reviewed grant, on an
-- operation this release declares as a transfer. It is not a valued route.
CREATE OR REPLACE FUNCTION north_star_internal.stock_check_document(c uuid,g uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c)) AND NOT EXISTS (
    SELECT FROM platform.inventory_document_grants a JOIN platform.stock_document_routes r
      USING (tenant_id,environment_id,company_id,release_id,operation_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND a.consumed_at IS NULL AND a.reviewed @> '{"stockJournal":true}'
      AND a.reviewed ? 'costDigest'
      AND north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NOT NULL)
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,a.release_id)#>'{documentStock,operations}') v
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'custody' AND NOT a.reviewed ? 'stockJournal'
        AND v->>'operationId'=a.operation_id AND v#>>'{block,effect}'='transfer')
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END $$;

-- 0169 whole, plus the neutral decision.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=a.source_revision+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  counter_account uuid; incoming boolean:=coalesce(a.reviewed->>'effect'='receive',false); BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN
    IF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    RETURN; END IF;
  -- A unit's transfer moves no value: one neutral decision and no journal. Its pair
  -- was compared with the review and the stored rows by inventory_reviewed_movements.
  IF a.reviewed ? 'custody' THEN
    IF a.book_plan IS NOT NULL OR a.reviewed ? 'stockJournal'
      OR (SELECT count(*)=2 AND count(DISTINCT m.effect)=2 AND count(DISTINCT m.item_id)=1 AND sum(m.quantity_delta)=0
          AND bool_and(m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND m.basis_digest IS NULL
            AND m.operation_id=a.operation_id AND m.source_record_id=a.source_record_id)
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- As a legacy location transfer (0164): not before the company's books start.
    IF (SELECT bool_and(north_star_internal.ledger_business_day(c,m.effective_at)>=l.books_start)
        FROM platform.inventory_movement_facts m JOIN platform.ledger_companies l USING(tenant_id,environment_id,company_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
      VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,c,tx,'neutralTransfer');
    RETURN; END IF;
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}'
      OR north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,a.release_id,a.operation_id))
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  IF incoming THEN
    counter_account:=b.clearing_account;
  ELSE
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (m.disposition<>'complete' OR m.operation_id<>a.operation_id OR m.source_record_id<>a.source_record_id
          OR m.effect<>CASE WHEN incoming THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END
          OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE
          OR (SELECT count(*) FROM platform.inventory_cost_components k
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id))<>1))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  IF a.reviewed ? 'originalTransaction' THEN
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE
      (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,(a.reviewed->>'originalTransaction')::uuid);
    IF NOT FOUND OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    IF source.disposition='held' AND original IS NULL THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    -- The full movement bijection, original issue and opposite quantities
    -- were checked by inventory_reviewed_movements. Mirror each frozen cent.
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
          AND NOT EXISTS (SELECT FROM platform.inventory_cost_components v JOIN platform.inventory_movement_facts issued
              USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.reversal_of_movement_id,cur)
              AND issued.transaction_id=source.transaction_id AND issued.effect='issue'
              AND k.currency=v.currency AND k.minor_scale=v.minor_scale AND k.minor_delta=-v.minor_delta
              AND k.unit_cost=v.unit_cost AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
              AND k.value_delta=jsonb_build_object('n',(-(v.value_delta->>'n')::numeric)::text,'d',v.value_delta->>'d')))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
  ELSIF incoming THEN
    -- inventory_actual_receipt_matches has already reconciled the grant to
    -- the posted fields. Require the stored components in that one currency.
    cur:=a.reviewed#>>'{lines,0,currency}';
    IF cur IS NULL OR EXISTS (
      SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (k.currency<>cur OR k.minor_delta<0 OR m.quantity_delta<=0))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  ELSE
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx); END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  -- A mirror can legally use a retired account in the general writer.
  -- Freeze both mappings in writer order before deciding whether to hold.
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (b.asset_account,counter_account) ORDER BY account_id FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (b.asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN incoming THEN 'stock.receipt' WHEN original IS NULL THEN 'stock.shipment' ELSE 'stock.shipmentMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,source.transaction_id,ids); END $$;

-- 0169 whole, plus the neutral transfer of a document grant in this transaction.
CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE ent->>'physicalTableName'=p.movement_table AND ent ? 'factStorage'
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND p.written_xact=pg_current_xact_id()
        AND ((m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND o.disposition='neutralTransfer')
          OR (m.effect IN ('receipt','shipment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    AND NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND b.document_grant=a.grant_id AND b.document_xact=pg_current_xact_id()
        AND a.consumed_at IS NOT NULL AND a.operation_id=m.operation_id
        AND ent ? 'factStorage' AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=
          coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id) = (
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND north_star_internal.inventory_cost_matches(a,m)
        AND ((m.effect IN ('issue','return','receive') AND m.disposition='complete'
            AND o.disposition IN ('posted','held','zeroValue') AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)
          OR (m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND a.reviewed ? 'custody'
            AND o.disposition='neutralTransfer')))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;

-- 0221 whole: with no stated time, both movements carry the event's own instant.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_matches(a platform.inventory_document_grants,h platform.booking_history,phase text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.consumed_at IS NOT NULL AND (a.tenant_id,a.environment_id)=(h.tenant_id,h.environment_id)
    AND a.reviewed#>>'{custody,bookingId}'=h.booking_id::text AND a.reviewed#>>'{custody,phase}'=phase
    AND EXISTS (SELECT FROM platform.booking_receipts b WHERE
      (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id) AND NOT b.system_expiry
      AND (b.request_key::text,b.actor_id,b.release_id)=(a.reviewed#>>'{custody,requestKey}',a.principal_id,a.release_id))
    AND EXISTS (SELECT FROM platform.booking_resources d JOIN platform.booking_owner_cursors o ON o.owner_key=h.owner_key
      WHERE d.resource_key=(h.after_fact->>'resource_key')::uuid
      AND (d.entity_id,d.record_id,d.company_id,o.company_id)=(a.source_entity_id,a.source_record_id,a.company_id,a.company_id))
    AND CASE WHEN a.reviewed->>'effectiveAt' IS NOT NULL THEN (a.reviewed->>'effectiveAt')::timestamptz=h.effective_at
      ELSE (SELECT count(*)=2 AND bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at)) FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,a.transaction_id)) END
    AND north_star_internal.booking_stock_link(a.tenant_id,a.environment_id,a.release_id,h.after_fact->>'slot_id')=a.operation_id
$$;

-- How many units are out now whose stock link `was` declares and `next` removes or
-- changes. A link `was` did not declare never counts: linking again is the way back.
CREATE FUNCTION north_star_internal.booking_stock_stranded(t uuid,e uuid,was uuid,next uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH links AS (SELECT r.id,v#>>'{block,custody,slotId}' AS slot,
      jsonb_build_array(v#>'{block,header}',v#>'{block,roles}',v#>'{block,custody}') AS link
    FROM (VALUES (was),(next)) r(id) CROSS JOIN LATERAL jsonb_array_elements(
      north_star_internal.inventory_stock_plan(t,e,r.id)#>'{documentStock,operations}') v
    WHERE v#>>'{block,effect}'='transfer')
  SELECT count(*) FROM platform.booking_commitments f WHERE (f.tenant_id,f.environment_id,f.state)=(t,e,'inUse')
    AND f.slot_id IN (SELECT o.slot FROM links o WHERE o.id=was
      AND NOT EXISTS (SELECT FROM links n WHERE n.id=next AND n.slot=o.slot AND n.link=o.link))
    AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=(t,e,f.booking_id::text,'out'))
$$;

-- Inside the pointer write, for every activation and rollback. A hand-over holds the
-- pointer FOR SHARE, so one that was first has committed and is counted here.
CREATE FUNCTION north_star_internal.booking_stock_activation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE units bigint; BEGIN
  units:=north_star_internal.booking_stock_stranded(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id);
  IF units>0 THEN RAISE EXCEPTION 'booking.stockUnitsOut' USING DETAIL=units::text; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER booking_stock_activation AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.booking_stock_activation();
REVOKE ALL ON FUNCTION north_star_internal.booking_stock_stranded(uuid,uuid,uuid,uuid),
  north_star_internal.booking_stock_activation() FROM PUBLIC;
