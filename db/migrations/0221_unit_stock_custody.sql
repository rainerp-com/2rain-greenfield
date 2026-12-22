-- UNIT-STOCK-1 (ruling K1, slice 1): a bookable unit that is also stock.
--
-- A confirmed Hand over moves one base unit of the unit's item from its location
-- to its "out" location, and the confirmed Return moves it back, in ONE
-- transaction: the posting kernel (#post, the only stock writer) calls
-- platform.booking_apply on its own connection. Nothing here writes stock.
--
-- What SQL adds is the pairing, so no other door (linked step, kit, import, a
-- direct call) can commit half of it. Both checks are deferred, so the order of
-- the two halves does not matter:
--   booking_stock_paired       a booking of a stock-linked role may not enter use
--                              without its `out` transfer, and may not leave use (or
--                              change its unit) while its unit is out without `back`;
--   inventory_document_receipt a consumed transfer grant needs its booking event.
-- Neither half can commit alone, so the first to commit carried the other.
--
-- No stamp is stored: the link is read from the release that wrote the event
-- (its booking receipt), so no writer can omit or forge it. No new grant kind,
-- permission, table grant, role grant or EXECUTE grant. A company enrolled in
-- stock accounting is still refused here; the next migration of this family
-- (unit_stock_books) lets its transfers through as neutral decisions.

-- One consumed grant per booking and phase; every other document keeps one per
-- source record. `custody` in a consumed grant means exactly a transfer
-- (inventory_reviewed_movements below), so the exemption cannot be borrowed.
DROP INDEX platform.inventory_document_terminal_source;
CREATE UNIQUE INDEX inventory_document_terminal_source ON platform.inventory_document_grants
  (tenant_id,environment_id,company_id,source_entity_id,source_record_id)
  WHERE consumed_at IS NOT NULL AND NOT reviewed ? 'custody';
CREATE UNIQUE INDEX inventory_custody_terminal_source ON platform.inventory_document_grants
  (tenant_id,environment_id,(reviewed#>>'{custody,bookingId}'),(reviewed#>>'{custody,phase}'))
  WHERE consumed_at IS NOT NULL AND reviewed ? 'custody';
CREATE INDEX inventory_custody_request ON platform.inventory_document_grants
  (tenant_id,environment_id,(reviewed#>>'{custody,requestKey}')) WHERE reviewed ? 'custody';

-- The stock operation a role's unit moves through in this release, or NULL.
CREATE FUNCTION north_star_internal.booking_stock_link(t uuid,e uuid,r uuid,slot text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v->>'operationId' FROM jsonb_array_elements(
    north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE v#>>'{block,effect}'='transfer' AND v#>>'{block,custody,slotId}'=slot
$$;

-- Is this consumed grant the stock half of this booking event? Same company,
-- unit, person, release, request, instant and role.
CREATE FUNCTION north_star_internal.booking_stock_matches(a platform.inventory_document_grants,h platform.booking_history,phase text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.consumed_at IS NOT NULL AND (a.tenant_id,a.environment_id)=(h.tenant_id,h.environment_id)
    AND a.reviewed#>>'{custody,bookingId}'=h.booking_id::text AND a.reviewed#>>'{custody,phase}'=phase
    AND EXISTS (SELECT FROM platform.booking_receipts b WHERE
      (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id) AND NOT b.system_expiry
      AND (b.request_key::text,b.actor_id,b.release_id)=(a.reviewed#>>'{custody,requestKey}',a.principal_id,a.release_id))
    AND EXISTS (SELECT FROM platform.booking_resources d JOIN platform.booking_owner_cursors o ON o.owner_key=h.owner_key
      WHERE d.resource_key=(h.after_fact->>'resource_key')::uuid
      AND (d.entity_id,d.record_id,d.company_id,o.company_id)=(a.source_entity_id,a.source_record_id,a.company_id,a.company_id))
    AND ((a.reviewed->>'effectiveAt') IS NULL OR (a.reviewed->>'effectiveAt')::timestamptz=h.effective_at)
    AND north_star_internal.booking_stock_link(a.tenant_id,a.environment_id,a.release_id,h.after_fact->>'slot_id')=a.operation_id
$$;

CREATE FUNCTION north_star_internal.booking_stock_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE phase text; BEGIN
  IF (NEW.before_fact->>'state') IS DISTINCT FROM 'inUse' THEN
    phase:='out';
    IF north_star_internal.booking_stock_link(NEW.tenant_id,NEW.environment_id,(SELECT b.release_id FROM platform.booking_receipts b
      WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(NEW.tenant_id,NEW.environment_id,NEW.receipt_id)),NEW.after_fact->>'slot_id') IS NULL
      THEN RETURN NULL; END IF;
  ELSE
    -- Still in use with the same unit, or a unit that left before its role was
    -- linked to stock: no stock is out for this booking to bring back.
    IF (NEW.after_fact->>'state'='inUse' AND NEW.after_fact->>'resource_key'=NEW.before_fact->>'resource_key')
      OR NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
        AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
          (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'out')) THEN RETURN NULL; END IF;
    phase:='back';
    -- The unit left as stock and this release no longer links its role: say that,
    -- not "use Return", which is what the person did.
    IF north_star_internal.booking_stock_link(NEW.tenant_id,NEW.environment_id,(SELECT b.release_id FROM platform.booking_receipts b
      WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(NEW.tenant_id,NEW.environment_id,NEW.receipt_id)),NEW.after_fact->>'slot_id') IS NULL
      THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
    AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
      (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,phase)
    AND north_star_internal.booking_stock_matches(a,NEW,phase)) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER booking_stock_paired AFTER INSERT ON platform.booking_history
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.before_fact->>'state'='inUse' OR NEW.after_fact->>'state'='inUse')
  EXECUTE FUNCTION north_star_internal.booking_stock_paired();

-- 0166 whole, plus one branch: a unit's transfer carries its document grant and no
-- legacy row, so it is checked against that grant. Its cost stays null: value does
-- not move. A transfer with neither grant still makes the whole answer NULL.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; enrolled boolean; BEGIN
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  IF enrolled AND NOT EXISTS (SELECT FROM platform.stock_document_routes
    WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)) THEN RETURN NULL; END IF;
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect='receive' THEN
      a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
      OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
      a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
      (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
       AND m.effect IN ('receipt','shipment') AND EXISTS (
         SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
           ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
         WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
           AND m.movement_id=ANY(o.movement_ids)))) END) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('stockJournal',enrolled,'facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;

-- 0059 whole (renamed by 0091), plus the item whose stock a hand-over moves. The
-- posting locks that item's row after the booking; when the item type is itself
-- bookable, a Hold on it by the same record takes the item and the record in this
-- order, so the item takes its place in it. The posting's own lock mode; an
-- archived item is not locked and does not refuse a return.
CREATE OR REPLACE FUNCTION north_star_internal.booking_lock_endpoint_plans(t uuid,e uuid,storage jsonb,plans jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE closure jsonb; locked jsonb; node record; pass integer; live boolean; stock boolean;
  items jsonb:=(SELECT jsonb_agg(p->'stockItem') FROM jsonb_array_elements(plans) p WHERE p ? 'stockItem'); BEGIN
  FOR pass IN 1..2 LOOP
    closure:='[]';
    FOR node IN WITH endpoints AS (
      SELECT p->'binding'->>'ownerEntity' AS entity,(p->'member'->>'recordId')::uuid AS id FROM jsonb_array_elements(plans) p
      UNION SELECT p->'binding'->>'resourceEntity',(p->>'target')::uuid FROM jsonb_array_elements(plans) p
      UNION SELECT i->>'entity',(i->>'id')::uuid FROM jsonb_array_elements(items) i),
      nodes AS (SELECT DISTINCT tree.* FROM endpoints ep CROSS JOIN LATERAL
        north_star_internal.booking_endpoint_tree(t,e,storage,ep.entity,ep.id) tree)
      SELECT * FROM nodes ORDER BY north_star_internal.booking_entity_height(storage,entity_id) DESC,entity_id,record_id LOOP
      closure:=closure||jsonb_build_array(to_jsonb(node));
      IF pass=1 THEN
        stock:=coalesce(items @> jsonb_build_array(jsonb_build_object('entity',node.entity_id,'id',node.record_id)),false);
        EXECUTE format('SELECT true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL FOR %s',
          node.table_name,CASE WHEN stock THEN 'NO KEY UPDATE' ELSE 'UPDATE' END)
          INTO live USING t,e,node.record_id;
        IF live IS DISTINCT FROM true AND NOT stock THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF; END IF; END LOOP;
    IF pass=1 THEN locked:=closure; ELSIF closure<>locked THEN RAISE EXCEPTION 'booking.endpointChanged' USING ERRCODE='40001'; END IF; END LOOP; END $$;

-- The unit's own item and locations, as the hand-over's reviewed line names them.
-- Asked once, when the grant is consumed: the unit may be edited afterwards.
CREATE FUNCTION north_star_internal.inventory_custody_declared(a platform.inventory_document_grants) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id); roles jsonb; cols jsonb; ok boolean; BEGIN
  SELECT v#>'{block,roles}' INTO STRICT roles FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE v->>'operationId'=a.operation_id AND v#>>'{block,effect}'='transfer';
  SELECT jsonb_object_agg(k.key,rel#>>'{relationColumn,physicalName}') INTO cols FROM jsonb_each_text(roles) k
    JOIN jsonb_array_elements(plan->'relations') rel ON rel->>'relationId'=k.value AND rel->>'sourceEntityId'=a.source_entity_id;
  EXECUTE format('SELECT (u.%I::text,u.%I::text,u.%I::text)=($1->>''itemId'',$1->>''fromLocationId'',$1->>''toLocationId'')
      FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id,u.revision)=($2,$3,$4,$5,$6)',
    cols->>'item',cols->>'location',cols->>'outLocation',
    (SELECT ent->>'physicalTableName' FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=a.source_entity_id))
    INTO ok USING a.reviewed#>'{lines,0}',a.tenant_id,a.environment_id,a.company_id,a.source_record_id,a.source_revision;
  RETURN coalesce(ok,false); END $$;

-- The reviewed pair against the facts AND the stored stock rows: one unit out of
-- one location and into another. A return is the exact opposite of the stored
-- hand-over, whatever the unit's fields say now.
CREATE FUNCTION north_star_internal.inventory_custody_movements(a platform.inventory_document_grants,plan jsonb,route jsonb,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE movement jsonb; cols jsonb; line jsonb:=a.reviewed#>'{lines,0}'; q numeric; matched bigint; stored bigint; BEGIN
  q:=(line->>'quantity')::numeric;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v6' OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
    OR a.reviewed ?| ARRAY['costDigest','figuresDigest','stockJournal','originalTransaction','originalRecord','effect'] OR a.book_plan IS NOT NULL
    OR jsonb_array_length(a.reviewed->'lines')<>1 OR jsonb_array_length(facts)<>2 OR q IS DISTINCT FROM 1
    OR (line->>'id')::uuid IS DISTINCT FROM a.source_record_id OR a.reviewed->>'lineEntity' IS DISTINCT FROM a.source_entity_id
    OR (a.reviewed#>>'{custody,phase}') IS NULL OR a.reviewed#>>'{custody,phase}' NOT IN ('out','back')
    OR (a.reviewed#>>'{custody,bookingId}') IS NULL OR line->>'fromLocationId' IS NULL OR line->>'toLocationId' IS NULL
    OR line->>'fromLocationId'=line->>'toLocationId'
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE coalesce(x->>'cost_plan',x->>'basis_digest') IS NOT NULL
      OR x->>'reversal_of_movement_id' IS NOT NULL OR x->>'cost_object_record_id' IS NOT NULL)
    THEN RETURN false; END IF;
  IF a.reviewed#>>'{custody,phase}'='back' AND (SELECT count(*) FROM platform.inventory_document_grants sent
      JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE sent.consumed_at IS NOT NULL AND sent.reviewed ? 'custody'
        AND (sent.tenant_id,sent.environment_id,sent.reviewed#>>'{custody,bookingId}',sent.reviewed#>>'{custody,phase}')=
          (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}','out')
        AND (sent.company_id,sent.source_entity_id,sent.source_record_id)=(a.company_id,a.source_entity_id,a.source_record_id)
        AND (m.item_id::text,m.base_unit_id,abs(m.quantity_delta))=(line->>'itemId',line->>'unitId',q)
        AND m.location_id::text=CASE m.effect WHEN 'transferIn' THEN line->>'fromLocationId' WHEN 'transferOut' THEN line->>'toLocationId' END)<>2
    THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  EXECUTE format('SELECT count(DISTINCT m.record_id) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,source_line_id uuid,source_line_entity_id text,item_id uuid,location_id uuid,
      base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz,business_day date)
      ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN (VALUES (''1:out'',$2->>''fromLocationId'',-$3),(''1:in'',$2->>''toLocationId'',$3)) side(line,location,delta)
      ON m.%I::text=side.line
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($4,$5,$6) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$7 AND m.%I=$8 AND m.%I=$9
      AND (m.%I::text,m.%I::text,m.%I,m.%I)=($2->>''itemId'',side.location,$2->>''unitId'',side.delta)
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.quantity_delta)=($2->>''itemId'',side.location,$2->>''unitId'',side.delta)
      AND x.source_line_id=$10 AND x.source_line_entity_id=$11
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND x.effective_at=coalesce($12,x.recorded_at)',
    movement->>'physicalTableName',cols->>'sourceLine',cols->>'sourceType',cols->>'sourceId',cols->>'sourceRevision',cols->>'postingRole',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}')
    INTO matched USING facts,line,q,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,
      plan#>>'{documentStock,members,movement,transfer}',a.source_record_id,a.source_entity_id,(a.reviewed->>'effectiveAt')::timestamptz;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched=2 AND stored=2; END $$;

-- The shared comparison (0169), whole, plus the transfer's own branch.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants, tx uuid, facts jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; matched bigint; stored bigint;
  effect text; role_option text; reversal_column text; basis jsonb; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  effect:=route#>>'{block,effect}';
  -- UNIT-STOCK-1: a transfer, and only a transfer, carries its booking.
  IF (effect='transfer') IS DISTINCT FROM (a.reviewed ? 'custody') THEN RETURN false; END IF;
  IF effect='transfer' THEN RETURN north_star_internal.inventory_custody_movements(a,plan,route,tx,facts); END IF;
  IF effect IS NULL OR (effect='return')<>(a.reviewed ? 'originalTransaction') THEN RETURN false; END IF;
  -- Only a fresh receive may carry this review marker. Previously issued
  -- grants do not have it. Never derive the direction from an input sign.
  IF effect='receive' THEN
    IF route#>>'{block,bindingVersion}'='documentStock/v5' THEN
      IF route#>>'{block,costing}' IS DISTINCT FROM 'actual'
        OR north_star_internal.inventory_actual_receipt_matches(a,plan,route) IS DISTINCT FROM true
        OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE
          x->>'basis_digest' IS DISTINCT FROM a.reviewed->>'costDigest'
          OR (x ? 'cost_plan' AND x->>'cost_plan' IS DISTINCT FROM a.book_plan))
        THEN RETURN false; END IF;
    ELSIF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v4'
      OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
      OR a.reviewed ?| ARRAY['costDigest','figuresDigest'] OR a.book_plan IS NOT NULL
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'cost_plan' IS NOT NULL OR x->>'basis_digest' IS NOT NULL)
      THEN RETURN false; END IF;
    IF a.reviewed ? 'originalRecord'
      OR (a.reviewed ? 'stockJournal' AND
        (route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v5'
          OR a.reviewed->'stockJournal' IS DISTINCT FROM 'true'::jsonb))
      OR a.reviewed->>'effect' IS DISTINCT FROM 'receive'
      OR plan#>>'{documentStock,members,reversalField}' IS NULL
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') parent
        WHERE parent->>'relationId'=route#>>'{block,lines,relation}' AND parent->>'ownership'='parentScopedChild'
          AND parent->>'sourceEntityId'=a.reviewed->>'lineEntity' AND parent->>'targetEntityId'=a.source_entity_id)
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') cost
        WHERE cost->>'relationId'=route#>>'{block,roles,costObject}' AND cost->>'ownership'='reference'
          AND cost->>'sourceEntityId' IN (a.source_entity_id,a.reviewed->>'lineEntity')
          AND cost->>'targetEntityId'=a.reviewed->>'costEntity')
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'reversal_of_movement_id' IS NOT NULL)
      OR EXISTS (SELECT FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l ? 'originalMovementId')
      -- Count equality alone could match one input twice and miss a line.
      OR (SELECT count(DISTINCT l->>'id') FROM jsonb_array_elements(a.reviewed->'lines') l)
        <> jsonb_array_length(a.reviewed->'lines')
      OR (SELECT count(DISTINCT (x->>'source_line_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      OR (SELECT count(DISTINCT (x->>'movement_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      THEN RETURN false; END IF;
  ELSIF effect NOT IN ('issue','return') OR a.reviewed ? 'effect' THEN RETURN false; END IF;
  IF (route#>>'{block,costing}' IN ('movingAverage','actual')) IS DISTINCT FROM (a.reviewed ? 'costDigest') THEN RETURN false; END IF;
  IF effect='return' AND EXISTS (SELECT FROM platform.inventory_movement_facts src WHERE
    (src.tenant_id,src.environment_id,src.company_id,src.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,(a.reviewed->>'originalTransaction')::uuid)
    AND (src.disposition='quantityOnly') IS DISTINCT FROM (a.book_plan IS NULL)) THEN RETURN false; END IF;
  IF plan#>>'{documentStock,members,reversalField}' IS NULL THEN
    RETURN north_star_internal.inventory_legacy_reviewed_movements(a,tx,facts); END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  role_option:=plan#>>ARRAY['documentStock','members','movement',effect];
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
  IF effect='return' THEN
    basis:=north_star_internal.inventory_issue_basis(a.tenant_id,a.environment_id,a.company_id,route#>>'{block,issueOperation}',
      (SELECT v#>>'{block,header,entity}' FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
        v->>'operationId'=route#>>'{block,issueOperation}'),(a.reviewed->>'originalRecord')::uuid);
    IF basis IS NULL OR jsonb_array_length(basis)<>jsonb_array_length(facts) OR EXISTS (
      SELECT FROM jsonb_to_recordset(basis) src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
        cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
      WHERE src.transaction_id IS DISTINCT FROM (a.reviewed->>'originalTransaction')::uuid OR NOT EXISTS (
        SELECT FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,
          location_id uuid,cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,
          effective_at timestamptz,recorded_at timestamptz)
        WHERE (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,
          x.base_unit_id,x.quantity_delta)=(src.movement_id,src.source_line_id,src.item_id,src.location_id,src.cost_object_entity_id,
          src.cost_object_record_id,src.base_unit_id,-src.quantity_delta)
        AND (x.effective_at,x.recorded_at,tx,x.source_line_id,'return'::text COLLATE "C",x.movement_id)>
          (src.effective_at,src.recorded_at,src.transaction_id,src.source_line_id,'issue'::text COLLATE "C",src.movement_id)))
      THEN RETURN false; END IF; END IF;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8 AND m.%I::uuid IS NOT DISTINCT FROM x.reversal_of_movement_id
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric * $9
      AND x.reversal_of_movement_id::text IS NOT DISTINCT FROM (l->>''originalMovementId'')
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,role_option,(CASE WHEN effect IN ('return','receive') THEN 1 ELSE -1 END);
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $function$;

-- 0169 whole: a transfer writes transferOut/transferIn facts and names no cost object.
CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid, inv uuid, tx uuid, facts jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET book_plan=facts#>>'{0,cost_plan}', consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(inventory_document_grants.tenant_id,inventory_document_grants.environment_id,inventory_document_grants.release_id,inventory_document_grants.fence))
    AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE (x->>'basis_digest') IS DISTINCT FROM (a.reviewed->>'costDigest'))
    OR north_star_internal.inventory_reviewed_movements(a,tx,facts) IS NOT TRUE THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  -- Its own IF: only a hand-over has a phase, and NULL AND x still asks x.
  IF a.reviewed#>>'{custody,phase}'='out' THEN IF NOT north_star_internal.inventory_custody_declared(a) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF; END IF;
  IF a.book_plan IS NOT NULL AND EXISTS (SELECT FROM jsonb_to_recordset(facts) x(item_id uuid,effective_at timestamptz,
      recorded_at timestamptz,source_line_id uuid,movement_id uuid) JOIN platform.inventory_movement_facts m ON
      (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(a.tenant_id,a.environment_id,a.company_id,x.item_id) AND m.basis_digest IS NOT NULL
      WHERE (m.effective_at,m.recorded_at,m.transaction_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'inventory.documentCostOrder'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,coverage_reason,unvalued_quantity_delta)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,
    CASE WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END
      WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
    CASE WHEN a.book_plan IS NULL THEN 'quantityOnly' ELSE cost->>'disposition' END,x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id,
    a.reviewed->>'costDigest',cost->>'coverageReason',cost->'unvaluedQuantityDelta'
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    CROSS JOIN LATERAL (SELECT a.book_plan::jsonb->x.source_line_id::text AS cost) plan
    WHERE a.reviewed ? 'custody' OR (x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL);
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
    minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,c.currency,c."minorScale",c."minorDelta",
      c."coveredQuantityDelta",c."unitCost",c."valueDelta" FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_id uuid)
      CROSS JOIN LATERAL jsonb_to_recordset(a.book_plan::jsonb->x.source_line_id::text->'components')
        c(currency text,"minorScale" smallint,"minorDelta" numeric,"coveredQuantityDelta" jsonb,"unitCost" jsonb,"valueDelta" jsonb);
  PERFORM north_star_internal.stock_book_document(a); END $function$;

CREATE OR REPLACE FUNCTION platform.inventory_document_matches(inv uuid, tx uuid, r uuid, f bigint, op text, c uuid, entity text, record uuid, revision bigint, digest text, facts jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE
    (a.tenant_id,a.environment_id,a.principal_id,a.invocation_id,a.transaction_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,inv,tx,r,f,op,c,entity,record,revision,digest)
    AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(a.tenant_id,a.environment_id,a.release_id,a.fence))
    AND north_star_internal.inventory_reviewed_movements(a,tx,facts)
    AND jsonb_array_length(facts)>0
    AND (SELECT count(*) FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,c,tx))=jsonb_array_length(facts)
    AND NOT EXISTS (SELECT FROM jsonb_to_recordset(facts) x(basis_digest text,movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz,business_day date) WHERE NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,
        m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision,m.version,m.effect,m.movement_id,
        m.source_line_entity_id,m.source_line_id,m.item_id,m.location_id,
        m.base_unit_id,m.quantity_delta,m.effective_at,m.recorded_at,m.business_day)=
        (a.tenant_id,a.environment_id,c,tx,op,entity,record,revision,1,
        CASE WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END
          WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
        x.movement_id,x.source_line_entity_id,
        x.source_line_id,x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,
        x.effective_at,x.recorded_at,x.business_day) AND (m.cost_object_entity_id,m.cost_object_record_id) IS NOT DISTINCT FROM (x.cost_object_entity_id,x.cost_object_record_id)
        AND (a.reviewed ? 'custody' OR x.cost_object_record_id IS NOT NULL)
        AND m.reversal_of_movement_id IS NOT DISTINCT FROM x.reversal_of_movement_id AND north_star_internal.inventory_cost_matches(a,m) AND m.basis_digest IS NOT DISTINCT FROM x.basis_digest)))
$function$;

-- 0099 whole: a transfer changes no field of its unit, so its audit document names
-- the revision the unit already had, and its transition is the booking event.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_document_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.semantic_operation_receipts s
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
    WHERE (s.tenant_id,s.environment_id,s.invocation_id,s.action_id,s.principal_id,s.release_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.invocation_id,NEW.operation_id,NEW.principal_id,NEW.release_id)
    AND s.input_digest_version=7 AND s.mutation_result->>'transactionId'=NEW.transaction_id::text
    AND i.action_id=NEW.operation_id AND i.outcome='SUCCEEDED' AND i.execution_principal_id=NEW.principal_id
    AND i.channel=NEW.channel AND NEW.human_id=coalesce(i.approving_human_id,
      CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
    AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ? 'custody' THEN 0 ELSE 1 END
    AND CASE WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(NEW.tenant_id,NEW.environment_id,(NEW.reviewed#>>'{custody,bookingId}')::uuid)
        AND ((h.after_fact->>'state'='inUse')<>(coalesce(h.before_fact->>'state','')='inUse'))
        AND (h.after_fact->>'state'='inUse')=(NEW.reviewed#>>'{custody,phase}'='out')
        AND north_star_internal.booking_stock_matches(NEW,h,NEW.reviewed#>>'{custody,phase}'))
      ELSE EXISTS (SELECT FROM platform.record_creation_occurrences o JOIN platform.record_creation_batches b
      USING (tenant_id,environment_id,writer_xid,request_id,action_id) WHERE
      (o.tenant_id,o.environment_id,o.company_id,o.action_id,o.record_type,o.record_id,o.kind,b.outbox_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.operation_id,NEW.source_entity_id,NEW.source_record_id,'transitioned',s.outbox_id)) END
    AND jsonb_array_length(s.mutation_result->'movements')>0
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(s.mutation_result->'movements') v WHERE NOT EXISTS
      (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.movement_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id,(v->>'movementId')::uuid))))
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  RETURN NULL; END $function$;

-- 0141 whole, plus one refusal: on a role whose unit is stock, each of these four
-- would change who holds the unit or when without moving its stock. And one lock: a
-- stock-linked Hand over or Return locks its item with the endpoints, in their order.
CREATE OR REPLACE FUNCTION north_star_internal.booking_apply(r uuid, expected_fence bigint, action text, key uuid, input jsonb, actor jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; released_binding jsonb; storage jsonb; command text; calendar jsonb;
  target uuid := (input->>'resourceId')::uuid; owner_id uuid := (input->>'recordId')::uuid;
  target_company uuid; owner_company uuid; diary platform.booking_resources; owner_row platform.booking_owner_cursors;
  prior_receipt platform.booking_receipts; prior_fact platform.booking_commitments; fact platform.booking_commitments;
  decision timestamptz; amount numeric; term record; capacity platform.booking_pool_capacity;
  receipt uuid := gen_random_uuid(); result jsonb; expected_rev integer := (input->>'expectedRevision')::integer;
  latest integer; policy_version text; owner_table text; owner_revision bigint; approval platform.booking_approval_grants;
  dest platform.booking_resources; keys uuid[]; endpoint_keys uuid[]; imported_target uuid; locked_diary platform.booking_resources; effective timestamptz;
  classes uuid[]; blocked_units uuid[]; named_keys uuid[]; class_focus tstzrange; class_before jsonb; places integer; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'booking.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=action AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  released_binding := op->'booking'; command := released_binding->>'operation';
  IF released_binding->>'bindingVersion' IN ('booking.kit/v1','booking.exactSet/v1') THEN
    IF (command<>'hold' OR released_binding->>'bindingVersion'='booking.exactSet/v1') AND op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_kit(t,e,r,expected_fence,op,key,input,actor); END IF;
  -- G19: assignment, release, membership and outage commands on a class.
  IF released_binding->>'bindingVersion'='booking.class/v1' THEN
    IF op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_class(t,e,r,expected_fence,op,key,input,actor); END IF;
  IF released_binding->>'kind' IS NULL OR released_binding->>'kind' NOT IN ('pool','unit','class') OR command IS NULL OR
    (CASE released_binding->>'bindingVersion'
      WHEN 'booking.commitment/v1' THEN command NOT IN ('hold','confirm','cancel','changeInterval','setCapacity')
      WHEN 'booking.fulfilment/v1' THEN command NOT IN ('start','return','pause','resume','changeQuantity','noShow','swap','correctActuals','recordExisting')
      ELSE true END) OR (command<>'hold' AND op->>'confirmation' IS DISTINCT FROM 'humanRequired')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  IF command IN ('swap','changeQuantity','correctActuals','recordExisting')
    AND north_star_internal.booking_stock_link(t,e,r,released_binding->>'slotId') IS NOT NULL THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  -- Discovery reads identities only. Recheck the endpoints, including parents, under locks below.
  IF command NOT IN ('hold','setCapacity','recordExisting') THEN
    SELECT d.record_id INTO STRICT target FROM platform.booking_commitments f
      JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid)
        AND o.record_id=owner_id AND o.entity_id=released_binding->>'ownerEntity' AND f.slot_id=released_binding->>'slotId'
        AND d.entity_id=released_binding->>'resourceEntity'; END IF;
  IF command='recordExisting' THEN
    IF jsonb_typeof(input->'actuals') IS DISTINCT FROM 'array' OR jsonb_array_length(input->'actuals')>128 THEN RAISE EXCEPTION 'booking.invalidImport'; END IF;
    FOR imported_target IN SELECT target UNION SELECT (value->>'resourceId')::uuid FROM jsonb_array_elements(input->'actuals')
      WHERE value ? 'resourceId' ORDER BY 1 LOOP
      locked_diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,imported_target);
      keys:=array_append(keys,locked_diary.resource_key); END LOOP; END IF;
  diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,target);
  IF command='swap' THEN
    dest:=north_star_internal.booking_register_resource(t,e,storage,released_binding,(input->>'replacementResourceId')::uuid);
  ELSIF command='correctActuals' THEN
    SELECT d.* INTO dest FROM platform.booking_use_revisions u JOIN platform.booking_resources d ON d.resource_key=u.resource_key
      WHERE (u.tenant_id,u.environment_id,u.booking_id,u.evidence_id,u.revision)=
        (t,e,(input->>'bookingId')::uuid,(input->>'evidenceId')::uuid,(input->>'evidenceRevision')::integer); END IF;
  keys:=array_remove(keys||ARRAY[diary.resource_key,dest.resource_key],NULL);
  endpoint_keys:=keys; keys:=north_star_internal.booking_lock_diaries(keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  -- The locked class diary stabilizes its named pins. Lock their module rows
  -- together with the existing endpoints in one canonical order.
  named_keys:=endpoint_keys;
  IF diary.kind='class' AND command IN ('confirm','changeInterval','start') THEN
    named_keys:=named_keys||ARRAY(SELECT p.resource_key FROM platform.booking_commitments p
      JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
      WHERE c.resource_key=diary.resource_key AND c.booking_id=(input->>'bookingId')::uuid AND p.state<>'cancelled'); END IF;
  IF command IN ('start','return') AND released_binding ? 'stock' THEN
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,jsonb_build_array(jsonb_build_object('binding',released_binding,
      'member',jsonb_build_object('recordId',owner_id),'target',target)||coalesce((SELECT jsonb_build_object('stockItem',jsonb_build_object(
        'entity',(SELECT rel->>'targetEntityId' FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
          JOIN jsonb_array_elements(storage->'relations') rel ON rel->>'relationId'=v#>>'{block,roles,item}'
          WHERE v->>'operationId'=released_binding#>>'{stock,operationId}'),'id',g.reviewed#>>'{lines,0,itemId}'))
      FROM platform.inventory_document_grants g WHERE g.reviewed ? 'custody' AND (g.tenant_id,g.environment_id,g.principal_id,g.operation_id,
        g.reviewed#>>'{custody,requestKey}')=(t,e,principal,released_binding#>>'{stock,operationId}',key::text) ORDER BY g.attested_at DESC LIMIT 1),'{}')));
  ELSIF cardinality(named_keys)=1 THEN
    PERFORM north_star_internal.booking_lock_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,released_binding->>'resourceEntity',target);
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,named_keys); END IF;
  owner_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'ownerEntity',owner_id,false);
  target_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'resourceEntity',target,false);
  IF (diary.kind,diary.unit,diary.quantity_scale) IS DISTINCT FROM (released_binding->>'kind',released_binding->>'unit',(released_binding->>'scale')::integer)
    OR target_company IS DISTINCT FROM diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  policy_version := platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',released_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'ownerReadPermission',released_binding->>'ownerEntity');
  PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',diary.entity_id);
  IF command IN ('correctActuals','recordExisting') THEN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity'); END IF;
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(endpoint_keys) AND resource_key<>diary.resource_key LOOP
    target_company:=north_star_internal.booking_endpoint(t,e,storage,locked_diary.entity_id,locked_diary.record_id,false);
    IF (locked_diary.kind,locked_diary.unit,locked_diary.quantity_scale) IS DISTINCT FROM (diary.kind,diary.unit,diary.quantity_scale)
      OR target_company IS DISTINCT FROM locked_diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',locked_diary.entity_id); END LOOP;
  IF command='setCapacity' AND (owner_id<>target OR released_binding->>'ownerEntity'<>diary.entity_id OR diary.kind<>'pool') THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
  IF op->>'confirmation'='humanRequired' OR actor->>'channel'='WORKFLOW' THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g
      WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
        AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)
          =(t,e,principal,r,expected_fence,action,key,booking_apply.input,actor->>'channel') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    actor := actor || jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO prior_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior_receipt.actor_id,prior_receipt.operation_id,prior_receipt.input,prior_receipt.release_id)
      IS DISTINCT FROM (principal,action,input,r) THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    RETURN prior_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  IF approval.grant_id IS NOT NULL THEN
    UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id; END IF;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=released_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (input->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
  -- BOOKING-SLOT-UI slice 3: after the receipt replay and the owner revision, the operation's own state limit.
  IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,released_binding->>'ownerEntity',command,op->'precondition',owner_id)
    THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
  -- Acquire all affected owner cursor locks in one order, including other companies' due holds.
  IF command<>'setCapacity' THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,released_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,released_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key=owner_row.owner_key OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(locked_diary.resource_key,decision); END LOOP;
  -- The locked closure names every class whose promises this command can touch.
  classes:=ARRAY(SELECT resource_key FROM platform.booking_resources WHERE resource_key=ANY(keys) AND kind='class' ORDER BY resource_key);
  effective:=decision; BEGIN
  -- Refused decisions after expiry return a typed result, so due history commits even when a confirmation loses.
    IF diary.kind='class' AND command IN ('hold','changeInterval','changeQuantity','start') THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,diary.resource_key,released_binding); END IF;
    IF diary.kind='class' AND command IN ('swap','recordExisting','correctActuals') THEN RAISE EXCEPTION 'booking.unsupportedForClass'; END IF;
    IF command='recordExisting' THEN
      IF expected_rev IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      SELECT b.* INTO prior_receipt FROM platform.booking_commitments f JOIN platform.booking_history h USING (tenant_id,environment_id,booking_id)
        JOIN platform.booking_receipts b USING (tenant_id,environment_id,receipt_id)
        WHERE f.owner_key=owner_row.owner_key AND f.slot_id=released_binding->>'slotId' AND f.import_source_key=booking_apply.input->>'sourceKey' AND h.revision=1;
      IF FOUND THEN
        IF (prior_receipt.actor_id,prior_receipt.release_id,prior_receipt.operation_id,prior_receipt.input) IS DISTINCT FROM (principal,r,action,input)
          THEN RAISE EXCEPTION 'booking.sourceConflict'; END IF;
        RETURN prior_receipt.result; END IF; END IF;
    -- A command that adds planned demand to a class or a member compares the class
    -- answer before and after (Q1). Cancel, return, expiry, decrease and shorten do not.
    IF cardinality(classes)>0 AND command IN ('hold','changeInterval','changeQuantity','start','swap','recordExisting') THEN
      IF command IN ('hold','recordExisting') THEN
        SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
          FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
        SELECT occupied INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',calendar,
          CASE WHEN command='hold' THEN decision ELSE '-infinity' END,NULL);
        IF command='recordExisting' AND input->>'state'='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF;
      ELSE
        SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
          (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
        class_focus:=prior_fact.occupied_interval;
        IF command='changeInterval' THEN
          SELECT range_merge(class_focus,occupied) INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',
            prior_fact.calendar,decision,prior_fact.agreed_interval); END IF;
        IF prior_fact.state='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF; END IF;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
      class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF;
    IF command='setCapacity' THEN
      amount := (input->>'quantity')::numeric;
      IF amount IS NULL OR amount<0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount OR
        nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
      SELECT * INTO capacity FROM platform.booking_pool_capacity WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      latest := coalesce(capacity.revision,0);
      IF expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      UPDATE platform.booking_pool_capacity SET valid_to=decision WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      INSERT INTO platform.booking_pool_capacity (tenant_id,environment_id,resource_key,revision,valid_from,quantity,receipt_id)
        VALUES (t,e,diary.resource_key,latest+1,decision,amount,receipt);
      PERFORM north_star_internal.booking_check_capacity(diary.resource_key);
      IF capacity.revision IS NOT NULL AND amount<capacity.quantity THEN
        PERFORM north_star_internal.booking_check_remaining(diary,decision,tstzrange(decision,NULL,'[)'));
        IF amount<(SELECT coalesce(sum(out_quantity),0) FROM platform.booking_commitments WHERE resource_key=diary.resource_key AND state='inUse')
          THEN RAISE EXCEPTION 'booking.capacityTaken'; END IF; END IF;
      RETURN north_star_internal.booking_evidence(t,e,r,actor,action,key,input,receipt,diary.resource_key,latest+1,
        to_jsonb(capacity),to_jsonb(amount),decision,'booking.capacityChanged',
        jsonb_build_object('resourceKey',diary.resource_key,'capacityRevision',latest+1,'validFrom',decision,'validTo',null),
        jsonb_build_object('resourceKey',diary.resource_key,'revision',latest+1)); END IF;
    IF command='recordExisting' THEN
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      fact:=north_star_internal.booking_import(owner_row,diary,released_binding,input,calendar,decision);
    ELSIF command='hold' THEN
      amount := (input->>'quantity')::numeric;
      IF expected_rev IS DISTINCT FROM 0 OR amount IS NULL OR amount<=0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount
        OR (diary.kind='unit' AND amount<>1) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',calendar,decision,NULL);
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision,short_places)
        VALUES (t,e,owner_row.owner_key,released_binding->>'slotId',diary.resource_key,diary.kind,
          CASE WHEN diary.kind='unit' THEN diary.resource_key END,released_binding->>'fulfilmentMode',released_binding,calendar,input->'interval',
          term.agreed,term.occupied,amount,diary.unit,'hold',least(upper(term.occupied),decision+make_interval(secs=>coalesce((released_binding->>'holdSeconds')::integer,900))),1,
          CASE WHEN diary.kind='class' THEN 0 END)
        RETURNING * INTO STRICT fact;
    ELSE
      SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
        (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
      IF prior_fact.group_id IS NOT NULL AND command IN ('confirm','cancel','changeInterval') THEN RAISE EXCEPTION 'booking.groupOperationRequired'; END IF;
      -- A named place belongs to its class claim: only the class commands move it.
      IF prior_fact.parent_id IS NOT NULL THEN RAISE EXCEPTION 'booking.classPlaceOperationRequired'; END IF;
      IF prior_fact.kind='class' THEN
        SELECT count(*) INTO places FROM platform.booking_commitments p
          WHERE (p.tenant_id,p.environment_id,p.parent_id)=(t,e,prior_fact.booking_id) AND p.state<>'cancelled';
        -- Slice 1 hands over named units only, at the decision instant, and takes them back together.
        IF command='start' AND (input->>'effectiveAt' IS NOT NULL OR prior_fact.short_places<>0 OR places<>prior_fact.quantity)
          THEN RAISE EXCEPTION 'booking.classUnassigned'; END IF;
        IF command='return' AND input ? 'returnedQuantity' AND (input->>'returnedQuantity')::numeric IS DISTINCT FROM prior_fact.out_quantity
          THEN RAISE EXCEPTION 'booking.classPartialReturn'; END IF;
        IF command='changeQuantity' THEN
          amount:=(input->>'quantity')::numeric;
          IF amount IS NULL OR amount<=0 OR amount>='Infinity' OR amount<>trunc(amount) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
          IF amount<places THEN RAISE EXCEPTION 'booking.classPlacesAssigned'; END IF; END IF; END IF;
      IF prior_fact.state IN ('cancelled','completed','noShow','returned') AND command<>'correctActuals'
        AND NOT (prior_fact.state='noShow' AND prior_fact.fulfilment_mode='tracked' AND command='start')
        THEN RAISE EXCEPTION 'booking.closed'; END IF;
      IF expected_rev IS DISTINCT FROM prior_fact.revision THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='confirm' AND prior_fact.state<>'hold' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      IF command='confirm' AND prior_fact.kind='class' AND places<prior_fact.quantity THEN
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
        PERFORM north_star_internal.booking_check_class_confirm(prior_fact,decision,blocked_units); END IF;
      IF released_binding->>'bindingVersion'='booking.fulfilment/v1' THEN
        effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',(prior_fact.binding->>'maxBackdateDays')::integer,input->>'reason');
        fact:=north_star_internal.booking_fulfil(prior_fact,diary,dest,command,input,released_binding,decision,effective);
      ELSIF command='changeInterval' THEN
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',prior_fact.calendar,decision,prior_fact.agreed_interval);
        UPDATE platform.booking_commitments SET agreed_interval=term.agreed,occupied_interval=term.occupied,entered_interval=input->'interval',
          deadline=least(deadline,upper(term.occupied)),revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      ELSE
        IF command='cancel' AND prior_fact.state NOT IN ('hold','confirmed') THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
        UPDATE platform.booking_commitments SET state=CASE WHEN command='confirm' THEN 'confirmed' ELSE 'cancelled' END,
          revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact; END IF; END IF;
    IF command IN ('hold','changeQuantity','changeInterval','swap','recordExisting') AND upper(fact.occupied_interval)>decision
      AND (CASE WHEN command='swap' THEN dest ELSE diary END).kind<>'class' THEN
      PERFORM north_star_internal.booking_check_remaining(CASE WHEN command='swap' THEN dest ELSE diary END,
        decision,tstzrange(greatest(decision,lower(fact.occupied_interval)),upper(fact.occupied_interval),'[)')); END IF;
    IF diary.kind='pool' THEN PERFORM north_star_internal.booking_check_capacity(diary.resource_key); END IF;
    IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF;
    result := north_star_internal.booking_record_change(prior_fact,fact,r,actor,action,key,input,input->>'reason',effective,decision);
    RETURN result;
  EXCEPTION WHEN exclusion_violation THEN IF command='start' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; RETURN jsonb_build_object('refused','booking.noLongerAvailable');
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_open_unit%' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); ELSE RAISE; END IF;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); ELSE RAISE; END IF; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $function$;

REVOKE ALL ON FUNCTION north_star_internal.booking_stock_link(uuid,uuid,uuid,text),
  north_star_internal.booking_stock_matches(platform.inventory_document_grants,platform.booking_history,text),
  north_star_internal.booking_stock_paired(),
  north_star_internal.inventory_custody_declared(platform.inventory_document_grants),
  north_star_internal.inventory_custody_movements(platform.inventory_document_grants,jsonb,jsonb,uuid,jsonb) FROM PUBLIC;
