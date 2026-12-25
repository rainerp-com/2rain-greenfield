-- COUNT-BOOKS-1: a count, scrap or damage posts its difference in a company that keeps stock in its books.
--
-- The owner ratified the account on 2026-12-24 (ADR-0093 section 3): "Stock differences", among the costs.
-- Each company adds its own; no starter chart has it, and without it nothing posts.
--   missing: debit Stock differences, credit Inventory, at the item's average cost over all places, by the
--            one function that values a shipment (stock_ship_relief);
--   found:   the reverse, at that same average; when the item has none, at a cost a person states, bound by
--            their yes; without one the whole count is refused, in words, and stock does not change;
--   reversed: the exact mirror of the first entry.
-- One entry for each document, two lines for each difference. A closed month refuses the document.
-- What is shown before the yes and what is posted are worked out by the same function.
-- No role, permission or table grant. The two functions of the application login ask the document's own
-- permission again.
INSERT INTO platform.ledger_core_roles (role_id, role_class, normal_balance, control_subledger_id) VALUES
  ('northstar.ledger:role.stock_differences','expense','D',NULL);
-- Only a claimed posting of this file writes to such an account (0251 made the function and the trigger).
CREATE TRIGGER stock_differences_origin AFTER INSERT ON platform.ledger_accounts
  FOR EACH ROW WHEN (NEW.kind_role_id='northstar.ledger:role.stock_differences')
  EXECUTE FUNCTION north_star_internal.ledger_price_difference_origin();

-- Open here, or not: the installer's stored word, with the owner's ruling (0277, `staff open-kinds`). No word is no.
CREATE FUNCTION north_star_internal.stock_differences_open(t uuid,e uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce('stockDifferences'=ANY(north_star_internal.staff_open_change_kinds(t,e)),false)
$$;

-- The company's one active account of the kind.
CREATE FUNCTION north_star_internal.stock_difference_account(c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE found uuid[]; BEGIN
  SELECT array_agg(account_id) INTO found FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,'northstar.ledger:role.stock_differences') AND active;
  IF found IS NULL THEN RAISE EXCEPTION 'stockDifference.noAccount'; END IF;
  IF cardinality(found)>1 THEN RAISE EXCEPTION 'stockDifference.manyAccounts'; END IF;
  RETURN found[1]; END $$;

DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
-- 0258 whole, plus a valued difference.
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='receive' AND quantity_delta<>0 AND (reversal_of_movement_id IS NOT NULL OR quantity_delta>0)
      AND (reversal_of_movement_id IS NULL OR disposition='complete')
      AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NOT NULL)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment') AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('mergeOut','mergeIn') AND disposition<>'quantityOnly' AND cost_object_record_id IS NULL
      AND reversal_of_movement_id IS NULL AND (quantity_delta<0)=(effect='mergeOut') AND quantity_delta<>0)
    OR (effect IN ('count','correction','adjustment') AND disposition='complete' AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- One count can miss and find the same value: the entry has its lines, and the document adds up to nothing.
ALTER TABLE platform.stock_accounting_outcomes DROP CONSTRAINT stock_accounting_outcomes_check2,
  ADD CONSTRAINT stock_accounting_outcomes_check2 CHECK ((disposition<>'zeroValue' OR known_minor=0)
    AND (known_minor<>0 OR disposition IN ('zeroValue','posted')));
-- Of every other kind of movement an entry that adds up to nothing stays impossible, as 0104 had it.
CREATE FUNCTION north_star_internal.stock_posted_of_nothing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id) HAVING bool_and(m.effect IN ('count','correction','adjustment'))) THEN
    RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_posted_of_nothing() FROM PUBLIC;
CREATE TRIGGER posted_of_nothing BEFORE INSERT OR UPDATE ON platform.stock_accounting_outcomes
  FOR EACH ROW WHEN (NEW.disposition='posted' AND NEW.known_minor=0) EXECUTE FUNCTION north_star_internal.stock_posted_of_nothing();

-- 0258 whole, plus the differences: fully valued, in the outcome, one component each. A line of a count
-- that found nothing different moves nothing and is worth nothing, so it needs no evidence.
CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (p.tenant_id,p.environment_id)=(t,e) AND ent ? 'factStorage'
        AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric=0)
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
          OR (m.effect IN ('receipt','shipment','count','correction','adjustment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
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
        AND ((m.effect IN ('mergeOut','mergeIn') AND a.reviewed ? 'merge' AND m.disposition='complete'
            AND o.disposition='zeroValue' AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)
          OR (m.effect IN ('issue','return','receive') AND m.disposition='complete'
            AND o.disposition IN ('posted','held','zeroValue') AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)
          OR (m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND a.reviewed ? 'custody'
            AND o.disposition='neutralTransfer')))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.booking_stock_keep(to_jsonb(NEW),coalesce(pg_partition_root(TG_RELID),TG_RELID));
  RETURN NULL; END $function$;

-- 0288 whole, plus the differences beside the two older effects of the confirmed built-in documents.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history_movements(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; enrolled boolean; BEGIN
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  IF enrolled AND NOT EXISTS (SELECT FROM platform.stock_document_routes
    WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)) THEN RETURN NULL; END IF;
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect='receive' THEN
      a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
      OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
      a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
      (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
       AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (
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
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $function$;

-- The same, for the value page. A difference is worth the average of every action that moved the item, so
-- it is shown, like a merge, only to a person who may read them all.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_value_costs_movements(c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  enrolled boolean; every_action boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN
  SELECT coalesce(array_agg(v->>'operationId'),'{}') INTO readable
    FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE north_star_internal.inventory_valued_route(v->>'operationId',c,r) IS NOT NULL;
  -- Nothing readable: say nothing, not even which movements have a cost.
  IF cardinality(readable)=0 THEN RETURN NULL; END IF;
  every_action:=NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE v#>>'{block,costing}'<>'quantityOnly' AND v->>'operationId'<>ALL(readable)
      AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.operation_id)=(t,e,c,v->>'operationId')));
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  WITH judged AS (
    SELECT m.movement_id,m.disposition<>'quantityOnly' AS costed,
      CASE WHEN m.effect IN ('mergeOut','mergeIn','count','correction','adjustment') THEN every_action
        ELSE m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) END AS allowed,
      CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END AS cost,
      CASE WHEN m.effect='receive' THEN
        a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
        OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('issue','return') THEN
        a.grant_id IS NULL OR a.operation_id<>m.operation_id OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
        a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
        OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
        (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
         AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (
           SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
             ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
           WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
             AND m.movement_id=ANY(o.movement_ids)))) END AS broken
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
  )
  SELECT coalesce(bool_or(j.broken),false),
      coalesce(jsonb_object_agg(j.movement_id,j.cost) FILTER (WHERE j.allowed OR NOT j.costed),'{}'),
      coalesce(jsonb_agg(j.movement_id ORDER BY j.movement_id) FILTER (WHERE j.costed AND NOT j.allowed),'[]')
    INTO damaged,facts,withheld FROM judged j;
  IF damaged THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('facts',facts,'withheld',withheld,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)); END $function$;

-- 0261 whole, plus the differences: what is missing takes its share of the item's book as a shipment does
-- (what was found, in the same count, is no part of the demand), and both count in the history after it.
-- Source names as the value page orders them (compareCostMovements).
CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid, e uuid, c uuid, tx uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE quantum constant numeric:=1000000000000000000; pools jsonb; cur text; minor_digits smallint;
  document boolean; valid boolean; expected bigint; written bigint; denom numeric; shared_d numeric:=1; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  document:=EXISTS (SELECT FROM platform.inventory_movement_facts
    WHERE (tenant_id,environment_id,company_id,transaction_id,effect)=(t,e,c,tx,'issue'));
  -- Include every affected item's history across locations. A neutral transfer cannot fund
  -- relief. Any missing evidence, unbooked dependency or mixed currency refuses the document.
  WITH demand AS (
    SELECT item_id,min(base_unit_id) AS unit,-sum(quantity_delta) AS needed,count(*) AS lines,
      count(DISTINCT base_unit_id)=1 AND bool_and((effect=CASE WHEN document THEN 'issue' ELSE 'shipment' END OR (NOT document AND effect IN ('count','correction','adjustment'))) AND disposition='complete'
        AND quantity_delta<0 AND reversal_of_movement_id IS NULL) AS fresh
    FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
      AND (effect NOT IN ('count','correction','adjustment') OR quantity_delta<0)
    GROUP BY item_id
  ), book AS (
    SELECT m.item_id,m.movement_id,m.quantity_delta,k.currency,k.minor_scale,k.minor_delta,
      m.effect IN ('transferIn','transferOut') AS transfer,
      m.base_unit_id=d.unit AND CASE WHEN m.effect IN ('transferIn','transferOut')
        THEN m.disposition='quantityOnly' AND o.disposition='neutralTransfer' AND k.movement_id IS NULL
        ELSE m.effect IN ('receipt','shipment','issue','return','receive','mergeOut','mergeIn','count','correction','adjustment') AND m.disposition='complete'
          AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
          AND k.minor_delta*m.quantity_delta>=0 AND k.currency=o.currency_code AND k.minor_scale=lc.minor_unit
          AND m.movement_id=ANY(o.movement_ids)
          AND (o.disposition='posted' OR (o.disposition='zeroValue' AND (k.minor_delta=0 OR m.effect IN ('mergeOut','mergeIn')))
            OR (o.disposition='held' AND r.entry_id IS NOT NULL AND r.currency_code=k.currency)) END AS funded,
      false AS added,m.disposition<>'quantityOnly' AS valued,m.effective_at AS k1,m.recorded_at AS k2,
      (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C" AS k3,
      (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END) AS k4,m.source_line_id AS k5,
      m.effect COLLATE "C" AS k6
    FROM platform.inventory_movement_facts m JOIN demand d ON d.item_id=m.item_id
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.ledger_currencies lc ON lc.currency_code=k.currency
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.transaction_id<>tx
    UNION ALL
    -- FREIGHT-COST-1: the cents added to received lines, each at its own place.
    SELECT s.item_id,s.movement_id,0,a.currency_code,a.minor_scale,s.stocked_minor,false,a.minor_scale=lc.minor_unit,true,true,
      s.effective_at,s.recorded_at,'stockCost' COLLATE "C",s.addition_id,s.movement_id,'cost' COLLATE "C"
    FROM platform.stock_cost_shares s JOIN demand d ON d.item_id=s.item_id
    JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    JOIN platform.ledger_currencies lc ON lc.currency_code=a.currency_code
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c)
  ), history AS (
    SELECT *,sum(quantity_delta) FILTER (WHERE valued) OVER book_order AS running_q,
      sum(minor_delta) OVER book_order AS running_minor
    FROM book WINDOW book_order AS (PARTITION BY item_id ORDER BY k1,k2,k3 COLLATE "C",k4,k5,k6 COLLATE "C",movement_id)
  ), balances AS (
    SELECT item_id,min(currency) AS currency,min(minor_scale) AS digits,
      sum(quantity_delta) AS available,sum(minor_delta) AS capacity,
      count(*) FILTER (WHERE NOT added)=count(DISTINCT movement_id) FILTER (WHERE NOT added) AND count(DISTINCT currency)=1
        AND coalesce(sum(quantity_delta) FILTER (WHERE transfer),0)=0
        AND bool_and(funded IS TRUE AND (transfer OR (running_q>=0 AND running_minor>=0
          AND (running_q<>0 OR running_minor=0))) IS TRUE) AS complete
    FROM history GROUP BY item_id
  )
  SELECT jsonb_agg(jsonb_build_object('item',d.item_id,'qty',trunc(b.available*quantum),
      'capacity',b.capacity,'exhausted',d.needed=b.available)),min(b.currency),min(b.digits),sum(d.lines),
    count(DISTINCT b.currency)=1 AND bool_and((d.fresh AND b.complete AND b.capacity>=0 AND d.needed<=b.available) IS TRUE)
    INTO pools,cur,minor_digits,expected,valid
    FROM demand d LEFT JOIN balances b USING(item_id);
  IF valid IS NOT TRUE OR cur IS NULL OR minor_digits IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  -- The common denominator makes both the half-up target and every remainder
  -- comparison exact. Bound its size before products approach numeric's limit.
  FOR denom IN SELECT DISTINCT p.qty FROM jsonb_to_recordset(pools) p(qty numeric,exhausted boolean)
      WHERE NOT p.exhausted LOOP
    shared_d:=lcm(shared_d,denom);
    IF length(shared_d::text)>32768 THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF; END LOOP;

  -- As in allocateRelief, exhausted items each return exactly their remaining cents.
  -- The open items share one round. Skip a row when its item's capacity is spent.
  WITH exact AS (
    SELECT m.movement_id,m.source_line_id,m.quantity_delta,p.item,p.capacity,
      CASE WHEN p.exhausted THEN p.item END AS bucket,
      CASE WHEN p.exhausted THEN p.qty ELSE shared_d END AS divisor,
      p.capacity*quantum AS unit_n,p.qty*('1'||repeat('0',minor_digits))::numeric AS value_d,
      trunc(m.quantity_delta*quantum)*p.capacity AS value_n,p.qty
    FROM platform.inventory_movement_facts m
    JOIN jsonb_to_recordset(pools) p(item uuid,qty numeric,capacity numeric,exhausted boolean) ON p.item=m.item_id
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      AND (m.effect NOT IN ('count','correction','adjustment') OR m.quantity_delta<0)
  ), shares AS (
    SELECT *,div(-value_n,qty) AS base_minor,mod(-value_n,qty)*div(divisor,qty) AS remainder_n,
      gcd(unit_n,value_d) AS unit_g,gcd(value_n,value_d) AS value_g
    FROM exact
  ), candidates AS (
    SELECT *,remainder_n>0 AND row_number() OVER (PARTITION BY item ORDER BY remainder_n DESC,source_line_id)
      <=capacity-sum(base_minor) OVER (PARTITION BY item) AS eligible,
      div(2*sum(remainder_n) OVER (PARTITION BY bucket)+divisor,2*divisor) AS residual
    FROM shares
  ), ranked AS (
    SELECT *,row_number() OVER (PARTITION BY bucket ORDER BY eligible DESC,remainder_n DESC,source_line_id) AS rank
    FROM candidates
  ), calculated(movement_id,minor_delta,covered_quantity_delta,unit_cost,value_delta) AS (
    SELECT movement_id,-base_minor-CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(quantity_delta),
      jsonb_build_object('n',div(unit_n,unit_g)::text,'d',div(value_d,unit_g)::text),
      jsonb_build_object('n',div(value_n,value_g)::text,'d',div(value_d,value_g)::text)
    FROM ranked WHERE eligible OR rank>residual
  ), inserted AS (
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,minor_digits,minor_delta,covered_quantity_delta,unit_cost,value_delta
      FROM calculated WHERE NOT document RETURNING movement_id
  )
  -- Documents already froze the reviewed components. Compare every line to
  -- the same funded allocation used by shipments, without overwriting it.
  SELECT CASE WHEN document THEN (SELECT count(*) FROM calculated v JOIN platform.inventory_cost_components k
      ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,v.movement_id,cur)
      AND (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta)=
          (minor_digits,v.minor_delta,v.covered_quantity_delta,v.unit_cost,v.value_delta))
    ELSE (SELECT count(*) FROM inserted) END INTO written;
  IF written<>expected THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  RETURN cur; END $function$;

-- 0258 whole, plus the differences.
CREATE OR REPLACE FUNCTION north_star_internal.stock_require_append(t uuid, e uuid, c uuid, tx uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  -- Valued facts append in the frozen seven-key order (X9 rule, INVENTORY_DOCUMENT_COST_ORDER).
  IF EXISTS (SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(x.tenant_id,x.environment_id,x.company_id,x.item_id)
      AND m.basis_digest IS NOT NULL AND m.transaction_id<>tx
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('count','correction') THEN 'stockCount' WHEN x.effect='adjustment' THEN 'inventoryTransaction' WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  -- A held inflow or reversal may have acquired a journal on a later
  -- business day. Neither relief nor a mirror can book ahead of that entry.
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts prior
      USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=(t,e,c,prior.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (x.effect IN ('shipment','issue','mergeOut','count','correction','adjustment') OR x.reversal_of_movement_id IS NOT NULL)
      AND north_star_internal.ledger_business_day(c,rel.accounting_instant)>north_star_internal.ledger_business_day(c,x.effective_at))
    THEN RAISE EXCEPTION 'stockAccounting.beforeFunding'; END IF; END $function$;

-- 0258 whole. A shortage took its share of a receipt, so the receipt waits for it as for a shipment. For
-- the reversal of a count only what was found has to be there still.
CREATE OR REPLACE FUNCTION north_star_internal.stock_require_receipt_returnable(t uuid, e uuid, c uuid, src uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x
    JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.inventory_cost_components v
      ON (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.movement_id,k.currency)
    JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,src) AND x.quantity_delta>0
      AND ((o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases r
             WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,m.transaction_id)))
        OR ((m.effect IN ('shipment','issue','mergeOut') OR (m.effect IN ('count','correction','adjustment') AND m.quantity_delta<0)) AND m.reversal_of_movement_id IS NULL
          AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
          (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('count','correction') THEN 'stockCount' WHEN x.effect='adjustment' THEN 'inventoryTransaction' WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return','mergeOut','mergeIn') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id)
          -- RETURN-PART-1: still out until everything taken is back.
          AND coalesce((SELECT sum(back.quantity_delta) FROM platform.inventory_movement_facts back
            WHERE (back.tenant_id,back.environment_id,back.company_id,back.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta)))
    THEN RAISE EXCEPTION 'stockAccounting.receiptInUse'; END IF; END $function$;

-- 0261 whole, plus the differences: the lines of one item on one document are one movement of their sum, as they
-- are booked. Short in one place and found in another, nothing left and nothing came. A reversal is summed the
-- same way and takes back the movement its original counts as.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_movements(c uuid, items uuid[])
 RETURNS TABLE(n bigint, movement_id uuid, item_id uuid, quantity numeric, reverses uuid, effect text, merged text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  WITH counted AS (SELECT f.movement_id,first_value(f.movement_id) OVER (PARTITION BY f.transaction_id,f.item_id ORDER BY f.quantity_delta,f.movement_id) AS one,
      sum(f.quantity_delta) OVER (PARTITION BY f.transaction_id,f.item_id) AS quantity
    FROM platform.inventory_movement_facts f WHERE (f.tenant_id,f.environment_id,f.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND f.item_id=ANY(items)
      AND f.effect IN ('count','correction','adjustment'))
  SELECT row_number() OVER (ORDER BY m.effective_at,m.recorded_at,
      (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('count','correction') THEN 'stockCount' WHEN m.effect='adjustment' THEN 'inventoryTransaction' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
      (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),
      m.effect='mergeIn',m.source_line_id,m.effect COLLATE "C",m.movement_id),
    m.movement_id,m.item_id,coalesce(d.quantity,m.quantity_delta),coalesce(o.one,m.reversal_of_movement_id),m.effect,
    CASE WHEN m.effect IN ('mergeOut','mergeIn') THEN m.transaction_id::text||m.location_id::text END
  FROM platform.inventory_movement_facts m
    LEFT JOIN counted d ON d.movement_id=m.movement_id LEFT JOIN counted o ON o.movement_id=m.reversal_of_movement_id
  WHERE (m.tenant_id,m.environment_id,m.company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND m.item_id=ANY(items)
    AND m.effect NOT IN ('transferIn','transferOut') AND (d.movement_id IS NULL OR (d.one=m.movement_id AND d.quantity<>0))
$function$;

-- How much of an item the document of one movement took out: a difference with every line of the item on it.
CREATE FUNCTION north_star_internal.stock_left_with(m platform.inventory_movement_facts) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN m.effect NOT IN ('count','correction','adjustment') THEN m.quantity_delta ELSE (SELECT sum(x.quantity_delta)
    FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id,x.item_id)=
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.item_id)) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_left_with(platform.inventory_movement_facts) FROM PUBLIC;

-- 0261 and 0288 whole, but for one thing: short here and found there is not stock that left since.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_undo_plan(c uuid, entity text, record uuid, addition uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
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
  -- Cents that went into stock leave only while no stock of that item left after them.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
        AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND north_star_internal.stock_left_with(m)<0
        AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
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
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to((plan-'stocked')::text,'UTF8')),'hex')); END $function$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_undo_plan(c uuid, original uuid, quantity numeric, day date, own uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  f platform.stock_finishes; a platform.stock_cost_additions; books platform.ledger_companies; earliest date; plan jsonb; BEGIN
  SELECT * INTO f FROM platform.stock_finishes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original);
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF quantity IS DISTINCT FROM f.quantity THEN RAISE EXCEPTION 'stockFinish.undoWhole: %',trim_scale(f.quantity); END IF;
  -- Goods of this item that went elsewhere since and are not back, for instance out on hire: which of them are
  -- these is not known, so the undo would take somebody else's from the shelf.
  IF (SELECT sum(m.quantity_delta) FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
        ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,f.movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id,m.location_id)=(t,e,c,o.item_id,o.location_id)
        AND m.effect IN ('transferIn','transferOut') AND (m.effective_at,m.recorded_at)>(o.effective_at,o.recorded_at))<0 THEN RAISE EXCEPTION 'stockFinish.movedSince'; END IF;
  SELECT * INTO a FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id)=(t,e,c,f.addition_id);
  IF a.addition_id IS NOT NULL THEN
    IF NOT north_star_internal.stock_cost_standing(c,a.addition_id) THEN RAISE EXCEPTION 'stockFinish.undone'; END IF; END IF;
  -- A cost put on these goods later would stay behind on other goods of the item.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,f.movement_id)
      AND s.addition_id IS DISTINCT FROM f.addition_id AND north_star_internal.stock_cost_standing(c,s.addition_id)) THEN RAISE EXCEPTION 'stockFinish.costAdded'; END IF;
  IF a.addition_id IS NOT NULL THEN
    -- The cents went along with a merge, or with stock that left since.
    IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,a.addition_id) AND m.effect='mergeOut'
          AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)) THEN RAISE EXCEPTION 'stockFinish.merged'; END IF;
    IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,a.addition_id) AND m.transaction_id IS DISTINCT FROM own
          AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND north_star_internal.stock_left_with(m)<0
          AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
          AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
            WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
      RAISE EXCEPTION 'stockFinish.stockLeft'; END IF;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,f.item_id) AND m.transaction_id IS DISTINCT FROM own AND m.effect NOT IN ('transferIn','transferOut')
          AND (m.disposition<>'complete' OR o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
    -- Not before the day it went in, nor before the day the last goods that took a part were back in the books.
    SELECT greatest(a.accounting_date,max(b.day)) INTO earliest FROM platform.stock_cost_shares s
      CROSS JOIN LATERAL north_star_internal.stock_cost_booked(c,s.item_id) b
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,a.addition_id) AND b.reverses IS NOT NULL
        AND b.reverses<>f.movement_id AND (b.effective_at,b.recorded_at)>(s.effective_at,s.recorded_at);
    IF day<earliest THEN RAISE EXCEPTION 'stockFinish.undoEarlier: %',earliest; END IF;
    IF north_star_internal.stock_cost_lowest(c,f.item_id,day)<a.amount_minor THEN RAISE EXCEPTION 'stockFinish.undoLeavesLess'; END IF; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  plan:=jsonb_build_object('act','undo','company',c,'entity',f.order_entity_id,'record',f.order_record_id,'item',f.item_id,'quantity',trim_scale(f.quantity)::text,
    'addition',a.addition_id,'entry',a.entry_id,'currency',a.currency_code,'scale',a.minor_scale,'amount',coalesce(a.amount_minor,0)::text,'date',day,
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',k.account_code,'label',k.label,'share',CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END::text) ORDER BY l.line_number),'[]')
      FROM platform.ledger_lines l JOIN platform.ledger_accounts k USING (tenant_id,environment_id,company_id,account_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,a.entry_id) AND l.dimension_set_id IS NOT NULL));
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $function$;

-- 0288 whole, plus the differences: each against its own two lines, the stock account and the account
-- that was of the kind Stock differences, the reversal against the lines of what it takes back.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile_movements(c uuid)
 RETURNS TABLE(currency_code text, fact_minor bigint, asset_minor bigint, held_minor bigint, entitlement_minor bigint, clearing_minor bigint, first_movement uuid, difference bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,o.returns_of,m.movement_id,
      m.effect='receive' AND m.reversal_of_movement_id IS NULL AS actual_receipt,m.quantity_delta,m.item_id,m.base_unit_id,m.source_record_id,m.source_entity_id,
      CASE WHEN m.effect='receive' AND m.reversal_of_movement_id IS NULL THEN
        o.mirror_of IS NOT NULL OR m.movement_id<>ALL(o.movement_ids) OR k.currency IS DISTINCT FROM o.currency_code OR NOT EXISTS (
          SELECT FROM platform.inventory_document_grants a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,m.transaction_id)
            AND north_star_internal.stock_receipt_line_matches(a,m)
            AND north_star_internal.inventory_cost_matches(a,m))
        ELSE false END AS changed_cost,
      CASE WHEN m.effect IN ('issue','return') THEN 'shipment' WHEN m.effect='receive' THEN 'receipt' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN (SELECT y.* FROM platform.stock_accounting_outcomes y WHERE y.currency_code IS NOT NULL) o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  -- Mirrors copy the original ledger ordering, even when their own line
  -- identifiers sort differently. Zero-value lines never have journal pairs.
  issued AS (SELECT f.movement_id,f.entry,f.minor,
      2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.effect='shipment' AND f.reverses IS NULL AND f.minor<>0),
  -- COUNT-BOOKS-1: two lines for each difference, the debit first.
  differences AS (SELECT f.movement_id,f.entry,f.minor,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS credit_line
    FROM facts f WHERE f.effect IN ('count','correction','adjustment') AND f.reverses IS NULL AND f.minor<>0),
  -- RETURN-PART-1: a part return has its own lines, in its own order.
  parts AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.returns_of IS NOT NULL AND f.minor<>0),
  -- What came back of one issued movement is worth its share of the issue's cents.
  unshared AS (SELECT i.movement_id FROM facts i JOIN facts back ON back.reverses=i.movement_id AND back.code=i.code
    WHERE i.effect='shipment' AND i.reverses IS NULL GROUP BY i.movement_id,i.minor,i.quantity_delta
    HAVING bool_or(back.returns_of IS NOT NULL) AND sum(back.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(-i.minor,-i.quantity_delta,0,sum(back.quantity_delta))),
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  -- A held component contributes to both the fact and the held amount.
  -- Compare against the independent decision even before a journal exists.
  document_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn','count','correction','adjustment') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
      OR f.actual_receipt GROUP BY f.transaction_id,f.entry,f.code),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- SUPPLIER-CREDIT-1: goods sent back out of a receipt have their own journal,
  -- in their own order. Their settlement names them.
  sent AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS clearing_line
    FROM facts f JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id WHERE f.minor<>0),
  -- What is gone of one receipt line never passes its cents, and is all of them
  -- once every unit is gone.
  unshared_receipts AS (SELECT coalesce(o.reverses,o.movement_id) AS receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts o ON o.movement_id=f.reverses JOIN facts r ON r.movement_id=coalesce(o.reverses,o.movement_id)
    GROUP BY 1,r.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND r.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-r.minor)),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (NOT f.actual_receipt OR (r.quantity=f.quantity_delta
          AND (r.transaction_id,r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id)=
            (f.transaction_id,f.source_entity_id,f.source_record_id,f.source_line_id,f.item_id,f.base_unit_id)))
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.changed_cost OR (f.effect='shipment' AND f.minor IS NULL)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.returns_of IS NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM issued i CROSS JOIN platform.stock_accounting_companies b
      JOIN platform.stock_cost_of_sales_accounts s USING(tenant_id,environment_id,company_id)
      JOIN platform.stock_books_claims claim USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines a USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines x USING(tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND i.movement_id=coalesce(f.reverses,f.movement_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN i.entry END
        AND i.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.entry_id,a.currency_code,a.line_number,a.account_id,a.amount)=(f.entry,f.code,i.asset_line,b.asset_account,abs(f.minor))
        AND a.role_id='northstar.ledger:role.inventory_asset' AND a.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND (x.line_number,x.account_id,x.amount)=(i.asset_line-1,s.cost_account,abs(f.minor))
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    -- A booked part: debit stock, credit cost of sales, on the accounts and the
    -- record of the line it puts back, for its own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.returns_of IS NOT NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM parts p JOIN issued i ON i.movement_id=f.reverses
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NULL
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line-1)
      JOIN platform.ledger_lines oa ON (oa.tenant_id,oa.environment_id,oa.company_id,oa.entry_id,oa.currency_code,oa.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line)
      JOIN platform.ledger_lines ox ON (ox.tenant_id,ox.environment_id,ox.company_id,ox.entry_id,ox.currency_code,ox.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line-1)
      WHERE p.movement_id=f.movement_id AND (a.side,a.amount,x.side,x.amount)=('D',f.minor,'C',f.minor)
        AND (a.account_id,a.role_id,x.account_id,x.role_id)=(oa.account_id,oa.role_id,ox.account_id,ox.role_id)
        AND x.dimension_set_id IS NOT DISTINCT FROM ox.dimension_set_id)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect IN ('count','correction','adjustment') AND (f.minor IS NULL OR (f.minor<>0 AND NOT EXISTS (
      SELECT FROM differences o JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN o.entry END
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 1 ELSE 0 END)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 0 ELSE 1 END)
      WHERE o.movement_id=coalesce(f.reverses,f.movement_id) AND o.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END,abs(f.minor))
        AND (x.role_id,x.side,x.amount)=('northstar.ledger:role.stock_differences',CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f JOIN unshared u ON u.movement_id=f.movement_id
    UNION ALL
    -- Goods sent back, or in again: the stock account against the clearing
    -- account their receipt was booked on, for their own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id JOIN facts o ON o.movement_id=f.reverses
    WHERE f.minor IS NOT NULL AND (EXISTS (SELECT FROM unshared_receipts u WHERE u.receipt_movement=coalesce(o.reverses,o.movement_id))
      OR s.clearing_minor IS DISTINCT FROM -f.minor OR s.quantity IS DISTINCT FROM -f.quantity_delta
      OR (f.minor<>0 AND NOT EXISTS (
        SELECT FROM sent p JOIN platform.stock_clearing_entitlements r
          ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(o.reverses,o.movement_id))
        JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
        JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line-1)
        JOIN platform.ledger_lines g ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.currency_code,g.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line)
        WHERE p.movement_id=f.movement_id AND s.receipt_movement=f.reverses AND s.account_id=r.clearing_account_id
          AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor<0 THEN 'C' ELSE 'D' END,abs(f.minor))
          AND (g.account_id,g.side,g.amount)=(r.clearing_account_id,CASE WHEN f.minor<0 THEN 'D' ELSE 'C' END,abs(f.minor)))))),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN document_totals z ON z.transaction_id=f.transaction_id
    WHERE (z.damaged OR (z.entry IS NOT NULL AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,z.entry,z.code))))
      AND NOT EXISTS (SELECT FROM wrong w JOIN facts related ON related.movement_id=w.movement_id
        WHERE related.transaction_id=f.transaction_id)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM problems w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $function$;

-- 0164 whole, plus the differences: they need the opening, the account and a confirmed review, whatever the release
-- says of the other built-in documents.
CREATE OR REPLACE FUNCTION north_star_internal.stock_check_fresh(c uuid, effect text, grant_key uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF effect IN ('count','correction','adjustment') AND EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN
    IF NOT north_star_internal.stock_differences_open(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) THEN
      RAISE EXCEPTION 'stockDifference.notOpen'; END IF;
    PERFORM north_star_internal.stock_difference_account(c);
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
    RETURN; END IF;
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(b.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op ? 'stockBinding'
      AND north_star_internal.stock_route_permitted(b.release_id,op,c))) THEN
    IF NOT (effect IS NOT DISTINCT FROM 'shipment' AND EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
        WHERE (tenant_id,environment_id,company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c))) THEN
      IF effect IS DISTINCT FROM 'transfer' AND effect IS DISTINCT FROM 'receipt' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END IF;
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF; END IF; END $function$;

-- 0248 whole. A line of a count that found nothing different is a movement of nothing and has no fact.
CREATE OR REPLACE FUNCTION north_star_internal.stock_legacy_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.inventory_legacy_grants a JOIN platform.semantic_operation_receipts s
      USING (tenant_id,environment_id,principal_id,release_id) JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
    WHERE (a.grant_id,s.invocation_id,s.action_id,s.mutation_result->>'transactionId')=
      (NEW.grant_id,NEW.invocation_id,CASE WHEN a.reviewed->'sendBack'='true'::jsonb THEN (
        SELECT DISTINCT p.action_id FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
            ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
          JOIN platform.inventory_legacy_posts p ON (p.tenant_id,p.environment_id,p.company_id,p.transaction_id)=
            (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id))
        ELSE NEW.action_id END,NEW.transaction_id::text)
      AND EXISTS (SELECT FROM platform.trust_business_change_documents d WHERE
        (d.tenant_id,d.environment_id,d.invocation_id,d.record_id,d.revision)=(a.tenant_id,a.environment_id,s.invocation_id,
          a.reviewed->>'record',(a.reviewed->>'revision')::bigint+1))
      AND i.action_id=s.action_id AND i.outcome='SUCCEEDED' AND i.channel=a.channel AND i.execution_principal_id=a.principal_id AND a.human_id=
        coalesce(i.approving_human_id,CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
      AND ((SELECT array_agg(m.movement_id ORDER BY m.movement_id) FROM platform.inventory_movement_facts m WHERE
        (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id))
        =(SELECT array_agg((v->>'movementId')::uuid ORDER BY (v->>'movementId')::uuid) FROM jsonb_array_elements(s.mutation_result->'movements') v)
        OR a.reviewed->>'effect' IN ('count','correction','adjustment') AND (SELECT array_agg(m.movement_id ORDER BY m.movement_id) FROM platform.inventory_movement_facts m WHERE
        (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id))
        IS NOT DISTINCT FROM (SELECT array_agg((v->>'movementId')::uuid ORDER BY (v->>'movementId')::uuid) FROM jsonb_array_elements(s.mutation_result->'movements') v
          WHERE (v->>'quantityDelta')::numeric<>0)))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $function$;


-- What an item's stock is worth before this document: its units, cents and one currency, or nothing when
-- that is not known (none left, a cost that waits for the books, two currencies).
CREATE FUNCTION north_star_internal.stock_difference_average(c uuid,item uuid,tx uuid,OUT units numeric,OUT minor numeric,OUT cur text,OUT digits smallint)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); known boolean; many bigint; BEGIN
  SELECT coalesce(sum(m.quantity_delta),0),coalesce(bool_and(m.disposition='complete' AND k.movement_id IS NOT NULL AND o.disposition IS NOT NULL
      AND (o.disposition<>'held' OR r.entry_id IS NOT NULL)),false) INTO units,known
    FROM platform.inventory_movement_facts m
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,item) AND m.transaction_id<>tx
      AND m.effect NOT IN ('transferIn','transferOut');
  SELECT coalesce(sum(z.minor),0),min(z.currency),count(DISTINCT z.currency) INTO minor,cur,many FROM (
    SELECT k.minor_delta AS minor,k.currency FROM platform.inventory_movement_facts m
      JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,item) AND m.transaction_id<>tx
    UNION ALL SELECT s.stocked_minor,a.currency_code FROM platform.stock_cost_shares s
      JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(t,e,c,item)) z;
  SELECT minor_unit INTO digits FROM platform.ledger_currencies WHERE currency_code=cur;
  IF NOT known OR many<>1 OR units<=0 OR minor<0 OR digits IS NULL THEN units:=NULL; minor:=NULL; cur:=NULL; digits:=NULL; END IF; END $$;

-- The currencies an item was ever costed in, outside this document.
CREATE FUNCTION north_star_internal.stock_item_currencies(c uuid,item uuid,tx uuid) RETURNS SETOF text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT k.currency FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
      AND m.transaction_id<>tx
  UNION SELECT a.currency_code FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
$$;

-- The frozen cents of every difference of one document whose facts are written; its currency, or null when
-- it has no difference. `stated`: by source line, the cost a person gave for what was found.
CREATE FUNCTION north_star_internal.stock_difference_value(c uuid,tx uuid,stated jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  cur text; other text; f record; avg record; gone record; digits smallint; q numeric; u numeric; whole numeric; cents numeric; given jsonb; used integer:=0;
  found jsonb:='{}'; before numeric; back numeric; BEGIN
  IF EXISTS (SELECT FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND quantity_delta<0) THEN BEGIN
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'stockAccounting.costHoldRefused' THEN RAISE; END IF;
      RAISE EXCEPTION 'stockDifference.costUnknown'; END; END IF;
  FOR f IN SELECT m.* FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      AND m.quantity_delta>0 ORDER BY m.source_line_id LOOP
    SELECT * INTO avg FROM north_star_internal.stock_difference_average(c,f.item_id,tx);
    given:=stated->f.source_line_id::text; q:=trunc(f.quantity_delta*quantum);
    IF given IS NOT NULL THEN used:=used+1; END IF;
    IF avg.units IS NOT NULL THEN
      IF given IS NOT NULL THEN RAISE EXCEPTION 'stockDifference.costKnown'; END IF;
      -- One average for the whole document, the one before it. What is missing of the same item on it and found
      -- again brings back the very cents that left, the last of them the rest; anything more, its share, half up.
      u:=trunc(avg.units*quantum); other:=avg.cur; digits:=avg.digits; whole:=('1'||repeat('0',digits))::numeric;
      SELECT coalesce(-sum(m.quantity_delta),0) AS units,coalesce(-sum(k.minor_delta),0) AS minor INTO gone FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.item_id)=(t,e,c,tx,f.item_id) AND m.quantity_delta<0;
      before:=coalesce((found->>f.item_id::text)::numeric,0); back:=greatest(0,least(f.quantity_delta,gone.units-before));
      cents:=CASE WHEN back>0 THEN north_star_internal.stock_part_minor(gone.minor,gone.units,before,back) ELSE 0 END
        +north_star_internal.stock_part_minor(avg.minor,avg.units,greatest(0,before-gone.units),f.quantity_delta-back);
      found:=found||jsonb_build_object(f.item_id,(before+f.quantity_delta)::text);
      INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
        VALUES(t,e,c,f.movement_id,other,digits,cents,north_star_internal.stock_rational_of(f.quantity_delta),
          jsonb_build_object('n',div(avg.minor*quantum,gcd(avg.minor*quantum,u*whole))::text,'d',div(u*whole,gcd(avg.minor*quantum,u*whole))::text),
          jsonb_build_object('n',div(q*avg.minor,gcd(q*avg.minor,u*whole))::text,'d',div(u*whole,gcd(q*avg.minor,u*whole))::text));
    ELSE
      IF given IS NULL THEN RAISE EXCEPTION 'stockDifference.costNeeded'; END IF;
      IF jsonb_typeof(given->'unitCost') IS DISTINCT FROM 'string' OR given->>'unitCost' !~ '^[0-9]{1,12}([.][0-9]{1,6})?$' THEN
        RAISE EXCEPTION 'stockDifference.costInvalid'; END IF;
      other:=given->>'currency'; SELECT minor_unit INTO digits FROM platform.ledger_currencies WHERE currency_code=other;
      IF digits IS NULL THEN RAISE EXCEPTION 'stockDifference.costInvalid'; END IF;
      -- An item has one currency for good: with two, nothing could leave at a cost again.
      IF EXISTS (SELECT FROM north_star_internal.stock_item_currencies(c,f.item_id,tx) x WHERE x<>other) THEN
        RAISE EXCEPTION 'stockDifference.otherCurrency: %',(SELECT string_agg(x,' or ' ORDER BY x) FROM north_star_internal.stock_item_currencies(c,f.item_id,tx) x); END IF;
      u:=(given->>'unitCost')::numeric; whole:=('1'||repeat('0',digits))::numeric;
      INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
        VALUES(t,e,c,f.movement_id,other,digits,round(f.quantity_delta*u*whole),north_star_internal.stock_rational_of(f.quantity_delta),
          north_star_internal.stock_rational_of(u),north_star_internal.stock_rational_of(f.quantity_delta*u)); END IF;
    IF cur IS DISTINCT FROM other AND cur IS NOT NULL THEN RAISE EXCEPTION 'stockDifference.currencies'; END IF;
    cur:=other; END LOOP;
  -- A cost for a line that found nothing is a review of something else.
  IF used<>(SELECT count(*) FROM jsonb_object_keys(coalesce(stated,'{}'))) THEN RAISE EXCEPTION 'stockDifference.changed'; END IF;
  RETURN cur; END $$;

-- May this person read what every item of the company is worth? Only then are amounts shown, and only then
-- may a cost be stated for what was found. In a release where stock comes in by the built-in receipt alone, that
-- is who may read the value page and every list it is worked out from.
CREATE FUNCTION north_star_internal.stock_difference_costs_read(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH queries AS MATERIALIZED (SELECT q FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') q),
    page AS (SELECT q FROM queries WHERE q->>'queryType'='get' AND q#>>'{readModel,binding}' LIKE '%:read\_model.item\_cost')
  SELECT coalesce((SELECT costs->'withheld'='[]'::jsonb FROM (SELECT north_star_internal.inventory_value_costs(c,released) AS costs) x),false)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),released)#>'{documentStock,operations}') v WHERE v#>>'{block,costing}'<>'quantityOnly')
      AND EXISTS (SELECT FROM page) AND NOT EXISTS (SELECT FROM page CROSS JOIN queries need
        WHERE (need.q->>'queryId'=page.q->>'queryId' OR need.q->>'queryId' IN (SELECT x.value->>'targetId' FROM jsonb_each(page.q#>'{readModel,queries}') x))
          AND NOT north_star_internal.stock_route_permitted(released,jsonb_build_object('readBackQueryId',need.q->>'queryId','permissionId',need.q->>'permissionId',
            'stockBinding',jsonb_build_object('familyId',need.q->>'sourceEntityId')),c))
$$;

-- What a person read and what is posted, as one short text to compare.
CREATE FUNCTION north_star_internal.stock_difference_digest(c uuid,tx uuid,account uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object('account',account,'lines',coalesce(jsonb_agg(jsonb_build_array(m.source_line_id,m.item_id,
      trim_scale(m.quantity_delta)::text,k.currency,k.minor_delta::text) ORDER BY m.source_line_id),'[]'))::text,'UTF8')),'hex')
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,tx)
$$;

-- The same for a person who reads no amounts, and it holds none, nor anything an amount could be guessed from: which
-- movements and later costs of these items there are. An amount changes only when one of them is added.
CREATE FUNCTION north_star_internal.stock_difference_unseen(c uuid,tx uuid,account uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
    own AS (SELECT m.* FROM at JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(at.t,at.e,c,tx))
  SELECT encode(sha256(convert_to(jsonb_build_object('account',account,
    'lines',(SELECT jsonb_agg(jsonb_build_array(o.source_line_id,o.item_id,trim_scale(o.quantity_delta)::text) ORDER BY o.source_line_id) FROM own o),
    'movements',(SELECT jsonb_agg(m.movement_id ORDER BY m.movement_id) FROM at JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id)=(at.t,at.e,c)
      WHERE m.transaction_id<>tx AND m.item_id IN (SELECT o.item_id FROM own o)),
    'costs',(SELECT jsonb_agg(DISTINCT s.addition_id) FROM at JOIN platform.stock_cost_shares s ON (s.tenant_id,s.environment_id,s.company_id)=(at.t,at.e,c)
      WHERE s.item_id IN (SELECT o.item_id FROM own o)))::text,'UTF8')),'hex')
$$;

-- The day the difference is booked on, open, under the lock the ledger's writer takes itself.
CREATE FUNCTION north_star_internal.stock_difference_day(c uuid,instant timestamptz) RETURNS date
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE books platform.ledger_companies; day date; BEGIN
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) FOR SHARE;
  day:=north_star_internal.ledger_business_day(c,instant);
  IF day<books.books_start THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
  IF day<=books.closed_through THEN RAISE EXCEPTION 'stockDifference.closed: % %',day,books.closed_through; END IF;
  RETURN day; END $$;

-- The operation is this release's own, bound to no other stock rule than that of a transfer, for this type of document, and the person
-- holds its permission and the one that reads the document back (0104 asks the same of a bound route).
CREATE FUNCTION north_star_internal.stock_difference_permitted(r uuid,operation text,entity text,c uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'operationId'=operation AND op->>'lifecycle'='active' AND op->>'confirmation'='humanRequired'
      AND op#>>'{effect,capability,targetId}' IS NOT NULL AND NOT op ? 'documentPosting' AND coalesce(op#>>'{stockBinding,effect}','transfer')='transfer'
      AND north_star_internal.stock_route_permitted(r,jsonb_set(op,'{stockBinding}',jsonb_build_object('familyId',entity)),c))
$$;

-- Books one confirmed document of differences, in the transaction that posts it.
CREATE FUNCTION north_star_internal.stock_book_difference(a platform.inventory_legacy_grants,tx uuid,shown boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; b platform.stock_accounting_companies; instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz;
  account uuid; cur text; back bigint; facts bigint; original uuid; source platform.stock_accounting_outcomes; total bigint; pairs bigint; ids uuid[]; legs jsonb; prov jsonb; entry uuid; day date; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  day:=north_star_internal.stock_difference_day(c,instant);
  account:=north_star_internal.stock_difference_account(c);
  SELECT count(*),count(m.reversal_of_movement_id) INTO facts,back FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  -- Counted, and nothing is different.
  IF facts=0 THEN RETURN; END IF;
  IF back=0 THEN
    cur:=north_star_internal.stock_difference_value(c,tx,coalesce(a.reviewed->'foundCosts','{}'));
    IF a.reviewed->>'differenceDigest' IS DISTINCT FROM (CASE WHEN shown THEN north_star_internal.stock_difference_digest(c,tx,account)
      ELSE north_star_internal.stock_difference_unseen(c,tx,account) END) THEN RAISE EXCEPTION 'stockDifference.changed'; END IF;
  ELSE
    -- A whole mirror of one booked document: every difference of it, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition IS NULL OR source.disposition NOT IN ('posted','zeroValue') OR EXISTS (SELECT FROM
        (SELECT * FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT *,count(*) OVER (PARTITION BY x.reversal_of_movement_id) AS copies FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta OR m.copies<>1 OR o.reversal_of_movement_id IS NOT NULL
          OR o.effect NOT IN ('count','correction','adjustment') OR o.disposition<>'complete'
          OR (o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.item_id,m.location_id,m.base_unit_id))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    <<still_here>> BEGIN
    -- What was found must be here still: stock that left since took a part of its cost.
    PERFORM north_star_internal.stock_require_receipt_returnable(t,e,c,original);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'stockAccounting.receiptInUse' THEN RAISE; END IF;
      RAISE EXCEPTION 'stockDifference.leftSince'; END;
    cur:=source.currency_code;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,
        jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),k.unit_cost,
        jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) i
        CROSS JOIN LATERAL north_star_internal.stock_cost_pool(c,i.item_id) p WHERE p.units<0 OR p.minor<0 OR (p.units=0 AND p.minor<>0))
      THEN RAISE EXCEPTION 'stockDifference.leftSince'; END IF; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT sum(k.minor_delta),count(*) FILTER (WHERE k.minor_delta<>0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,pairs,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF pairs=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',(a.reviewed->>'revision')::bigint+1,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN back=0 THEN 'stock.difference' ELSE 'stock.differenceMirror' END);
  IF back=0 THEN
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN k.minor_delta>0 THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',account,'roleId','northstar.ledger:role.stock_differences',
          'side',CASE WHEN k.minor_delta>0 THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
        'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,source.entry_id,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,a.release_id,source.entry_id,north_star_internal.ledger_entry_digest(c,'posting',cur,day,legs,prov));
  entry:=north_star_internal.ledger_write_entry(a.release_id,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN back=0 THEN legs END,prov,source.entry_id);
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,entry_id,mirror_of,movement_ids)
    VALUES(t,e,c,tx,'posted',cur,total,entry,source.transaction_id,ids); END $$;

-- The confirmed document: its stored movements against the grant, one fact for each difference, the entry.
CREATE FUNCTION platform.stock_finish_difference(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; storage jsonb; ent jsonb; cols jsonb; row_image jsonb; image jsonb; line jsonb; source_key text;
  header_table text; capability text:=current_setting('north_star.creation_action',true); source_live boolean; shown boolean; n integer:=0; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    OR image->>'effect' IS NULL OR image->>'effect' NOT IN ('count','correction','adjustment') OR (image->>'transaction')::uuid IS DISTINCT FROM tx
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
        AND op#>>'{effect,capability,targetId}'=capability)
    OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    OR NOT north_star_internal.stock_difference_permitted(a.release_id,a.operation_id,image->>'entity',a.company_id)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  PERFORM north_star_internal.stock_check_fresh(a.company_id,image->>'effect',g);
  -- Asked before the first fact: a book with half a document in it is shown to nobody.
  shown:=north_star_internal.stock_difference_costs_read(a.company_id,a.release_id);
  IF coalesce(image->'foundCosts','{}')<>'{}' AND NOT shown THEN RAISE EXCEPTION 'stockDifference.costRight'; END IF;
  -- A yes to what was never read is no yes. The reversal takes back what is known and needs none.
  IF image->>'differenceDigest' IS NULL AND EXISTS (SELECT FROM jsonb_each(image->'lines') l WHERE (l.value->>'quantity')::numeric<>0 AND l.value->>'reversal' IS NULL)
    THEN RAISE EXCEPTION 'stockDifference.unread'; END IF;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=image->>'entity';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',capability,g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=image->'lines'->source_key;
    IF line IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,
       row_image->>(cols->>'postingRole'),row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),
       (row_image->>(cols->>'quantityDelta'))::numeric,(row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,
       row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',
       line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,line->>'transactionLine',line->>'reversal')
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    -- 0259 lets a count say that a booked unit is gone. Where that costs money its booking is settled first.
    IF image->>'effect'<>'adjustment' THEN PERFORM north_star_internal.booking_stock_keep(
      row_image||jsonb_build_object(cols->>'sourceType','stockDifference'),to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))); END IF;
    IF (line->>'quantity')::numeric<>0 THEN
      INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
        source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
        location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,unvalued_quantity_delta)
      VALUES(t,e,a.company_id,(row_image->>'record_id')::uuid,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
        image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,image->>'effect','complete',(line->>'item')::uuid,(line->>'location')::uuid,
        line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
        (line->>'reversal')::uuid,encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex'),'{"n":"0","d":"1"}'::jsonb); END IF;
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.stock_book_difference(a,tx,shown); END $$;

-- What the document would book, for the page that asks for the yes: null in a company without stock in its
-- books. The same functions work on the same facts, written and rolled back here. Amounts only for a person
-- who may read what every item is worth; without that right, only which lines still need a cost.
CREATE FUNCTION platform.stock_difference_preview(released uuid,expected_fence bigint,operation text,c uuid,entity text,instant timestamptz,lines jsonb,stated jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); tx uuid:=gen_random_uuid();
  account platform.ledger_accounts; answer jsonb; needed jsonb; costs jsonb; day date; shown boolean:=north_star_internal.stock_difference_costs_read(c,released); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT north_star_internal.stock_difference_permitted(released,operation,entity,c) THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN RETURN NULL; END IF;
  IF NOT north_star_internal.stock_differences_open(t,e) THEN RAISE EXCEPTION 'stockDifference.notOpen'; END IF;
  SELECT x.* INTO STRICT account FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,c,north_star_internal.stock_difference_account(c));
  day:=north_star_internal.stock_difference_day(c,instant);
  SELECT coalesce(jsonb_agg(l->>'line' ORDER BY l->>'line'),'[]') INTO needed FROM jsonb_array_elements(lines) l
    CROSS JOIN LATERAL north_star_internal.stock_difference_average(c,(l->>'item')::uuid,tx) avg
    WHERE (l->>'quantity')::numeric>0 AND avg.units IS NULL;
  answer:=jsonb_build_object('account',jsonb_build_object('code',account.account_code,'name',account.label),'needed',needed,'mayState',shown,'day',day,
    'currencies',(SELECT coalesce(jsonb_object_agg(l->>'line',x.code),'{}') FROM jsonb_array_elements(lines) l CROSS JOIN LATERAL (
      SELECT min(y) AS code FROM north_star_internal.stock_item_currencies(c,(l->>'item')::uuid,tx) y HAVING count(*)=1) x WHERE needed ? (l->>'line')),
    'currency',(SELECT CASE WHEN count(DISTINCT l.currency_code)=1 THEN min(l.currency_code) END FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.account_id)=(t,e,c,(SELECT asset_account FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)))));
  IF EXISTS (SELECT FROM jsonb_array_elements_text(needed) x WHERE NOT coalesce(stated,'{}') ? x) THEN RETURN answer; END IF;
  <<work>> BEGIN
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
        source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
        location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,basis_digest,unvalued_quantity_delta)
      SELECT t,e,c,gen_random_uuid(),tx,operation,entity,tx,entity,(l->>'line')::uuid,1,'adjustment','complete',(l->>'item')::uuid,(l->>'location')::uuid,l->>'unit',
        (l->>'quantity')::numeric,instant,greatest(instant,date_trunc('milliseconds',clock_timestamp())),instant::date,repeat('0',64),'{"n":"0","d":"1"}'
        FROM jsonb_array_elements(lines) l WHERE (l->>'quantity')::numeric<>0;
    PERFORM north_star_internal.stock_difference_value(c,tx,coalesce(stated,'{}'));
    PERFORM north_star_internal.stock_require_append(t,e,c,tx);
    SELECT jsonb_build_object('digest',north_star_internal.stock_difference_digest(c,tx,account.account_id),
      'unseen',north_star_internal.stock_difference_unseen(c,tx,account.account_id),'lines',coalesce(jsonb_object_agg(m.source_line_id,
        jsonb_build_object('currency',k.currency,'scale',k.minor_scale,'minor',k.minor_delta::text)),'{}')) INTO costs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    RAISE EXCEPTION USING ERRCODE='P8304',MESSAGE='stockDifference.previewed',DETAIL=costs::text;
  EXCEPTION WHEN SQLSTATE 'P8304' THEN GET STACKED DIAGNOSTICS needed=PG_EXCEPTION_DETAIL; END;
  RETURN answer||CASE WHEN shown THEN needed ELSE jsonb_build_object('withheld',true,'digest',needed->'unseen') END-'unseen'; END $$;

-- What a posted document booked: the day, and for a person who may read costs also the entry, its amounts and
-- the costs somebody stated for what was found. Null when it is in no books, or not theirs to read.
CREATE FUNCTION platform.stock_difference_read(released uuid,expected_fence bigint,read_query text,c uuid,entity text,record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); a platform.inventory_legacy_grants; tx uuid; answer jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'queryId'=read_query AND north_star_internal.stock_route_permitted(released,
        jsonb_build_object('readBackQueryId',read_query,'permissionId',q->>'permissionId','stockBinding',jsonb_build_object('familyId',entity)),c)) THEN RETURN NULL; END IF;
  SELECT g.* INTO a FROM platform.inventory_legacy_grants g JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,grant_id)
    WHERE (g.tenant_id,g.environment_id,g.company_id)=(t,e,c) AND (g.reviewed->>'entity',g.reviewed->>'record')=(entity,record::text)
      AND g.reviewed->>'effect' IN ('count','correction','adjustment');
  IF NOT FOUND THEN RETURN NULL; END IF;
  tx:=(a.reviewed->>'transaction')::uuid;
  answer:=jsonb_build_object('bookedOn',north_star_internal.ledger_business_day(c,(a.reviewed->>'effectiveAt')::timestamptz),
    'countedOn',north_star_internal.ledger_business_day(c,(a.reviewed->>'countedAt')::timestamptz));
  IF NOT north_star_internal.stock_difference_costs_read(c,released) THEN RETURN answer||'{"withheld":true}'; END IF;
  RETURN answer||jsonb_build_object(
    'entry',(SELECT x.entry_number FROM platform.stock_accounting_outcomes o JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,tx)),
    'by',(SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.principal_id)=(t,a.human_id) LIMIT 1),
    'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('line',l.key,'item',l.value->>'item','quantity',trim_scale(m.quantity_delta)::text,'currency',k.currency,
        'scale',k.minor_scale,'minor',k.minor_delta::text,'stated',a.reviewed#>ARRAY['foundCosts',l.value->>'record']) ORDER BY m.source_line_id)
      FROM jsonb_each(a.reviewed->'lines') l JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.source_line_id::text)=
          (t,e,c,tx,l.value->>'record') JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)),'[]')); END $$;

-- Units whose own number a count, scrap or damage took out of the books, and that lie nowhere: not to be booked.
-- Found again, or the count reversed, they are free as before. A sold unit is not this function's to judge.
CREATE FUNCTION north_star_internal.stock_units_gone(t uuid,e uuid,r uuid,resource text,ids uuid[]) RETURNS uuid[]
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; moves record; found_units uuid[]; gone uuid[]:='{}'; BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies x WHERE (x.tenant_id,x.environment_id)=(t,e)) THEN RETURN gone; END IF;
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links')
      WHERE value->>'entity'=resource AND value->'numbers'<>'[]' LOOP
    FOR moves IN SELECT key AS tab,value AS cols FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts') WHERE value->>'trackingNumber' IS NOT NULL LOOP
      EXECUTE format('SELECT array_agg(x.record_id) FROM (SELECT u.record_id FROM north_star_module.%1$I u
          CROSS JOIN LATERAL (SELECT DISTINCT north_star_internal.stock_number_key(typed) FROM unnest(ARRAY[%3$s]) typed) k(number)
          JOIN north_star_module.%4$I m ON (m.tenant_id,m.environment_id,m.legal_entity_id,m.%5$I::text,m.%6$I)=
            (u.tenant_id,u.environment_id,u.legal_entity_id,u.%2$I::text,k.number) AND m.archived_at IS NULL
          LEFT JOIN platform.inventory_movement_facts f ON (f.tenant_id,f.environment_id,f.company_id,f.movement_id)=
            (m.tenant_id,m.environment_id,m.legal_entity_id,m.record_id) AND f.disposition=''complete''
              AND f.effect IN (''count'',''correction'',''adjustment'') AND f.quantity_delta<0
              AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts b WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=
                (f.tenant_id,f.environment_id,f.company_id,f.movement_id))
          WHERE (u.tenant_id,u.environment_id)=($1,$2) AND u.record_id=ANY($3) AND k.number<>''''
          GROUP BY u.record_id HAVING sum(m.%7$I)<=0 AND count(f.movement_id)>0) x',
        link->>'tab',link->>'item',(SELECT string_agg(format('u.%I::text',name),',') FROM jsonb_array_elements_text(link->'numbers') name),
        moves.tab,moves.cols->>'itemId',moves.cols->>'trackingNumber',moves.cols->>'quantityDelta') INTO found_units USING t,e,ids;
      gone:=gone||coalesce(found_units,'{}'); END LOOP; END LOOP;
  RETURN gone; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_resource_blocked(t uuid, e uuid, r uuid, entity text, id uuid, company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  SELECT id=ANY(north_star_internal.stock_units_gone(t,e,r,entity,ARRAY[id]))
    OR north_star_internal.booking_eval_block(t,e,id,company,north_star_internal.booking_block_operand(t,e,r,entity))
$function$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_blocked_members(t uuid, e uuid, r uuid, classes uuid[])
 RETURNS uuid[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  WITH members AS MATERIALIZED (SELECT d.entity_id,d.record_id,d.company_id,d.resource_key FROM platform.booking_class_members m
    JOIN platform.booking_resources d ON d.resource_key=m.unit_key WHERE m.class_key=ANY(classes)
    AND (d.tenant_id,d.environment_id)=(t,e)),
  operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand,
      north_star_internal.stock_units_gone(t,e,r,entity_id,ids) AS gone
    FROM (SELECT entity_id,array_agg(record_id) AS ids FROM members GROUP BY 1) types)
  SELECT ARRAY(SELECT m.resource_key FROM members m JOIN operands USING (entity_id)
    WHERE m.record_id=ANY(gone)
      OR operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,m.company_id,operand) IS DISTINCT FROM false)
$function$;

REVOKE ALL ON FUNCTION north_star_internal.stock_difference_account(uuid),north_star_internal.stock_difference_average(uuid,uuid,uuid),
  north_star_internal.stock_difference_value(uuid,uuid,jsonb),north_star_internal.stock_difference_digest(uuid,uuid,uuid),
  north_star_internal.stock_difference_day(uuid,timestamptz),north_star_internal.stock_difference_permitted(uuid,text,text,uuid),
  north_star_internal.stock_book_difference(platform.inventory_legacy_grants,uuid,boolean),
  north_star_internal.stock_differences_open(uuid,uuid),north_star_internal.stock_item_currencies(uuid,uuid,uuid),north_star_internal.stock_difference_unseen(uuid,uuid,uuid),
  platform.stock_finish_difference(uuid,uuid,uuid),platform.stock_difference_preview(uuid,bigint,text,uuid,text,timestamptz,jsonb,jsonb),
  north_star_internal.stock_difference_costs_read(uuid,uuid),platform.stock_difference_read(uuid,bigint,text,uuid,text,uuid),
  north_star_internal.stock_units_gone(uuid,uuid,uuid,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_finish_difference(uuid,uuid,uuid),
  platform.stock_difference_preview(uuid,bigint,text,uuid,text,timestamptz,jsonb,jsonb),
  platform.stock_difference_read(uuid,bigint,text,uuid,text,uuid) TO north_star_runtime;
