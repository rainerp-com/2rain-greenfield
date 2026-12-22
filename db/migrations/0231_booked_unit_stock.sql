-- BOOKED-STOCK-1: a unit that is also stock, and is booked or out on a booking,
-- is not free to leave stock some other way.
--
-- A booking never writes stock: on hand, value and every figure of an item that
-- nobody books stay as they were. What is held is READ from the bookings, by the
-- one function below, for the refusal and for the page that shows it.
--
-- The refusal sits where every movement of every door already passes at commit
-- (stock_movement_complete, 0104): sale, slip, adjustment and transfer alike.
-- No table, permission, table grant, role grant or EXECUTE grant.

-- The units of one company whose stock a booking holds now, each once however
-- many bookings it has. Out: at the place its stored hand-over moved it to.
-- Otherwise: at its own location, while a booking of it is live and not over.
CREATE FUNCTION north_star_internal.booking_stock_held(t uuid,e uuid,r uuid,c uuid)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; link record; decision timestamptz:=north_star_internal.booking_now(); BEGIN
  RETURN QUERY SELECT DISTINCT ON (d.resource_key) d.entity_id,d.record_id,(a.reviewed#>>'{lines,0,itemId}')::uuid,
      (a.reviewed#>>'{lines,0,toLocationId}')::uuid,true
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (f.tenant_id,f.environment_id,f.booking_id::text,'out')
    WHERE (f.tenant_id,f.environment_id,f.state,d.company_id)=(t,e,'inUse',c);
  plan:=north_star_internal.inventory_stock_plan(t,e,r);
  FOR link IN SELECT DISTINCT ent->>'entityId' AS entity,ent->>'physicalTableName' AS tab,
      item#>>'{relationColumn,physicalName}' AS item,place#>>'{relationColumn,physicalName}' AS place
    FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    JOIN jsonb_array_elements(plan->'entities') ent ON ent->>'entityId'=v#>>'{block,header,entity}'
    JOIN jsonb_array_elements(plan->'relations') item ON item->>'relationId'=v#>>'{block,roles,item}'
    JOIN jsonb_array_elements(plan->'relations') place ON place->>'relationId'=v#>>'{block,roles,location}'
    WHERE v#>>'{block,effect}'='transfer' LOOP
    RETURN QUERY EXECUTE format('SELECT $5,u.record_id,u.%I,u.%I,false FROM north_star_module.%I u
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$5,u.record_id)
        WHERE (u.tenant_id,u.environment_id,u.legal_entity_id)=($1,$2,$3) AND u.archived_at IS NULL
          AND EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND (f.state=''inUse''
            OR (f.state=''confirmed'' AND upper(f.occupied_interval)>$4) OR (f.state=''hold'' AND f.deadline>$4)))
          AND NOT EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.inventory_document_grants a
            ON a.consumed_at IS NOT NULL AND a.reviewed ? ''custody''
              AND (a.tenant_id,a.environment_id,a.reviewed#>>''{custody,bookingId}'',a.reviewed#>>''{custody,phase}'')=
                (f.tenant_id,f.environment_id,f.booking_id::text,''out'')
            WHERE f.resource_key=d.resource_key AND f.state=''inUse'')',link.item,link.place,link.tab)
      USING t,e,c,decision,link.entity; END LOOP; END $$;

-- At commit, for one movement that took stock away: what is left must still cover
-- the units held there. A unit's own hand-over and return are exempt (they are the
-- booking), and so is a count, which records what is really there.
CREATE FUNCTION north_star_internal.booking_stock_keep(moved jsonb,root regclass) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=(moved->>'tenant_id')::uuid; e uuid:=(moved->>'environment_id')::uuid; c uuid:=(moved->>'legal_entity_id')::uuid;
  r uuid; plan jsonb; cols jsonb; item uuid; place uuid; link record; held bigint; left_over numeric; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  plan:=north_star_internal.inventory_stock_plan(t,e,r);
  -- Never "is anything booked yet" here: the first booking may be in flight.
  IF NOT coalesce(jsonb_path_exists(plan,'$.documentStock.operations[*].block ? (@.effect == "transfer")'),false)
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a JOIN platform.booking_commitments f
      ON (f.tenant_id,f.environment_id,f.booking_id::text)=(a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')
      WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.company_id)=(t,e,c) AND f.state='inUse')
    THEN RETURN; END IF;
  SELECT ent#>'{factStorage,fieldColumns}' INTO cols FROM jsonb_array_elements(plan->'entities') ent
    WHERE ent ? 'factStorage' AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=root;
  IF NOT (moved->>(cols->>'quantityDelta'))::numeric<0 IS TRUE OR moved->>(cols->>'sourceType')='stockCount'
    OR EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.company_id,a.transaction_id::text)=(t,e,c,moved->>(cols->>'sourceId'))) THEN RETURN; END IF;
  item:=(moved->>(cols->>'itemId'))::uuid; place:=(moved->>(cols->>'locationId'))::uuid;
  -- A booking being made right now of a unit kept here holds the unit's row. Never
  -- wait for it: this posting already holds the item, and the two could stop each
  -- other. A hand-over or return of this item here is already kept out by the
  -- stock locks; a unit kept elsewhere is no concern of this posting.
  FOR link IN SELECT DISTINCT ent->>'physicalTableName' AS tab,rel#>>'{relationColumn,physicalName}' AS item,at#>>'{relationColumn,physicalName}' AS place
    FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    JOIN jsonb_array_elements(plan->'entities') ent ON ent->>'entityId'=v#>>'{block,header,entity}'
    JOIN jsonb_array_elements(plan->'relations') rel ON rel->>'relationId'=v#>>'{block,roles,item}'
    JOIN jsonb_array_elements(plan->'relations') at ON at->>'relationId'=v#>>'{block,roles,location}'
    WHERE v#>>'{block,effect}'='transfer' LOOP BEGIN
      EXECUTE format('SELECT FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I,u.%I)=($1,$2,$3,$4,$5)
        AND u.archived_at IS NULL ORDER BY u.record_id FOR SHARE NOWAIT',link.tab,link.item,link.place) USING t,e,c,item,place;
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'stock.bookingChanging'; END; END LOOP;
  SELECT count(*) INTO held FROM north_star_internal.booking_stock_held(t,e,r,c) h WHERE (h.item_id,h.location_id)=(item,place);
  IF held=0 THEN RETURN; END IF;
  EXECUTE format('SELECT coalesce(sum(m.%I),0) FROM %s m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I)=($1,$2,$3,$4,$5)
    AND m.archived_at IS NULL',cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId') INTO left_over USING t,e,c,item,place;
  IF left_over<held THEN RAISE EXCEPTION 'stock.heldByBooking' USING DETAIL=jsonb_build_object('itemId',item,'locationId',place,
    'onHandAfter',trim_scale(left_over)::text,'booked',held::text,'freeAfter',trim_scale(left_over-held)::text)::text; END IF; END $$;

-- 0224 whole, plus one line: the check above.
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
  PERFORM north_star_internal.booking_stock_keep(to_jsonb(NEW),coalesce(pg_partition_root(TG_RELID),TG_RELID));
  RETURN NULL; END $$;

-- For a unit whose type moves stock, the availability read (both of its own
-- permissions already checked, per unit and company) also says whether a booking
-- holds that unit's stock now, and where. The answer for any other type is
-- unchanged, byte for byte.
CREATE FUNCTION north_star_internal.booking_stock_shown(t uuid,e uuid,r uuid,entity text,base jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
      WHERE v#>>'{block,effect}'='transfer' AND v#>>'{block,header,entity}'=entity) THEN base
    ELSE jsonb_set(base,'{resources}',(WITH units AS MATERIALIZED (
        SELECT item,at FROM jsonb_array_elements(base->'resources') WITH ORDINALITY j(item,at)),
      held AS MATERIALIZED (SELECT h.* FROM (SELECT DISTINCT d.company_id FROM units u JOIN platform.booking_resources d
          ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id::text)=(t,e,entity,u.item->>'recordId') WHERE d.company_id IS NOT NULL) c
        CROSS JOIN LATERAL north_star_internal.booking_stock_held(t,e,r,c.company_id) h WHERE h.entity_id=entity)
      SELECT coalesce(jsonb_agg(u.item||jsonb_build_object('stock',CASE WHEN h.record_id IS NULL THEN jsonb_build_object('held',false)
          ELSE jsonb_build_object('held',true,'out',h.is_out,'itemId',h.item_id,'locationId',h.location_id) END) ORDER BY u.at),'[]')
        FROM units u LEFT JOIN held h ON h.record_id::text=u.item->>'recordId')) END $$;

-- 0091 whole, with that one addition where nobody asks for a particular work.
CREATE OR REPLACE FUNCTION platform.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric,hold_operation text,work uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  base jsonb; rules jsonb; b jsonb; condition_binding jsonb; storage jsonb; entity text; item jsonb; offers jsonb:='[]';
  rid uuid; company uuid; work_company uuid; cls uuid; as_of timestamptz; offer_window tstzrange;
  blocked uuid[]; allowed uuid[]; total record; cuts timestamptz[]; i integer; part record; segments jsonb; least_free integer; BEGIN
  base:=north_star_internal.booking_availability(r,fence_number,qid,ids,from_time,until_time,wanted);
  SELECT q->>'sourceEntityId' INTO STRICT entity FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries') q
    WHERE q->>'queryId'=qid;
  rules:=north_star_internal.booking_eligibility_rules(t,e,r);
  IF hold_operation IS NULL AND work IS NULL THEN
    IF EXISTS (SELECT FROM jsonb_array_elements(rules) rule WHERE rule->>'resourceEntity'=entity)
      THEN RAISE EXCEPTION 'booking.eligibilityWorkRequired'; END IF;
    RETURN north_star_internal.booking_stock_shown(t,e,r,entity,base); END IF;
  SELECT op->'booking' INTO STRICT b FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'operationId'=hold_operation AND op->>'lifecycle'='active' AND op#>>'{booking,operation}'='hold'
      AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND op#>>'{booking,bindingVersion}'='booking.commitment/v1' AND op#>>'{booking,resourceEntity}'=entity;
  storage:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  work_company:=north_star_internal.booking_endpoint(t,e,storage,b->>'ownerEntity',work,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,work_company,b->>'ownerReadPermission',b->>'ownerEntity');
  condition_binding:=north_star_internal.booking_eligibility_rule(rules,b);
  as_of:=(base->>'asOf')::timestamptz; offer_window:=tstzrange(from_time,until_time,'[)');
  FOR item IN SELECT value FROM jsonb_array_elements(base->'resources') LOOP
    rid:=(item->>'recordId')::uuid;
    IF item->>'kind' IS NOT NULL AND item->>'kind'<>b->>'kind' THEN CONTINUE; END IF;
    company:=north_star_internal.booking_endpoint(t,e,storage,entity,rid,false);
    IF company IS NOT NULL AND company IS DISTINCT FROM work_company THEN CONTINUE; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,b->>'resourceReadPermission',entity);
    IF item->>'kind' IS NULL THEN
      -- No diary exists and the released hold disambiguates the resource kind.
      item:=item||jsonb_build_object('kind',b->>'kind');
      IF b->>'kind'='unit' AND NOT coalesce((item->>'blocked')::boolean,false) THEN
        item:=jsonb_set(item||jsonb_build_object('available','1','fits',coalesce(wanted,1)<=1),'{segments,0,remaining}','"1"'); END IF; END IF;
    IF b->>'kind'<>'class' THEN
      IF NOT north_star_internal.booking_eligible(t,e,r,storage,condition_binding,work,work_company,entity,rid,company) THEN CONTINUE; END IF;
    ELSIF item->>'kind'='class' AND item ? 'freeUnits' THEN
      SELECT resource_key INTO STRICT cls FROM platform.booking_resources WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,entity,rid);
      blocked:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[cls]);
      allowed:=north_star_internal.booking_eligible_members(t,e,r,storage,b,work,work_company,cls);
      SELECT * INTO total FROM north_star_internal.booking_work_capacity(cls,as_of,offer_window,blocked,allowed,work_company);
      SELECT ARRAY(SELECT DISTINCT at FROM (
        SELECT from_time AS at UNION ALL SELECT until_time UNION ALL
        SELECT unnest(ARRAY[lower(o.win),upper(o.win)]) FROM north_star_internal.booking_unit_occupancy(
          ARRAY(SELECT unit_key FROM platform.booking_class_members WHERE class_key=cls),as_of) o WHERE o.win && offer_window
        UNION ALL SELECT unnest(ARRAY[lower(x.win),upper(x.win)]) FROM north_star_internal.booking_class_demand(cls,as_of) x
          WHERE x.places>0 AND x.win && offer_window) changes WHERE at BETWEEN from_time AND until_time ORDER BY at LIMIT 258) INTO cuts;
      IF cardinality(cuts)>257 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
      segments:='[]'; least_free:=NULL;
      FOR i IN 1..cardinality(cuts)-1 LOOP
        SELECT * INTO part FROM north_star_internal.booking_work_capacity(cls,as_of,tstzrange(cuts[i],cuts[i+1],'[)'),blocked,allowed,work_company);
        IF (item->>'blocked')::boolean THEN part.available:=0; END IF;
        least_free:=least(least_free,part.available);
        IF segments#>>'{-1,free}'=part.available::text THEN
          segments:=jsonb_set(segments,'{-1,end}',to_jsonb(cuts[i+1]));
        ELSE segments:=segments||jsonb_build_array(jsonb_build_object('start',cuts[i],'end',cuts[i+1],'free',part.available::text)); END IF;
        total.limited:=total.limited OR part.limited; END LOOP;
      total.limited:=total.limited OR (item->>'limit')::boolean;
      IF (item->>'blocked')::boolean OR (item->>'conflict')::boolean OR total.limited THEN total.available:=0; END IF;
      item:=item||jsonb_build_object('available',total.available::text,'fits',total.available>=coalesce(wanted,1),
        'limit',total.limited,'rotating',least_free>total.available,'freeUnits',segments); END IF;
    offers:=offers||jsonb_build_array(item); END LOOP;
  RETURN jsonb_set(base,'{resources}',offers);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

REVOKE ALL ON FUNCTION north_star_internal.booking_stock_held(uuid,uuid,uuid,uuid),
  north_star_internal.booking_stock_keep(jsonb,regclass),
  north_star_internal.booking_stock_shown(uuid,uuid,uuid,text,jsonb) FROM PUBLIC;
