-- BOOKED-STOCK-1: a unit that is also stock, and is booked or out on a booking,
-- is not free to leave stock some other way.
--
-- A booking never writes stock: on hand, value and every figure of an item that
-- nobody books stay as they were. What is held is READ from the bookings, by the
-- one function below (booking_stock_held), for the refusals and for the page.
--
-- The refusal sits where every movement of every door already passes at commit
-- (stock_movement_complete, 0104): sale, slip, adjustment and transfer alike. A
-- reservation is refused at commit too, by the same figures.
-- No table, permission, table grant, role grant or EXECUTE grant.

-- What this check needs of the released storage plan, and nothing else. The plan is
-- large, so it is read once for each transaction and release and kept in a setting
-- that ends with the transaction (as north_star.ledger_entry_written does).
CREATE FUNCTION north_star_internal.booked_stock_plan(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE known text:=current_setting('north_star.booked_stock_plan',true); plan jsonb; answer jsonb; BEGIN
  IF starts_with(known,concat_ws(' ',t,e,r)||' ') THEN RETURN substr(known,length(concat_ws(' ',t,e,r))+2)::jsonb; END IF;
  plan:=north_star_internal.inventory_stock_plan(t,e,r);
  WITH ent AS MATERIALIZED (SELECT value AS v,value->>'entityId' AS id,value->>'physicalTableName' AS tab FROM jsonb_array_elements(plan->'entities')),
    col AS MATERIALIZED (SELECT ent.id,c->>'canonicalFieldId' AS field,c->>'physicalName' AS name FROM ent,jsonb_array_elements(ent.v->'columns') c
      WHERE ent.id LIKE '%:entity.reservation' OR ent.id LIKE '%:entity.reservation\_balance'),
    rel AS MATERIALIZED (SELECT value->>'relationId' AS id,value#>>'{relationColumn,physicalName}' AS name FROM jsonb_array_elements(plan->'relations'))
  SELECT jsonb_build_object(
    'links',(SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('entity',ent.id,'tab',ent.tab,'item',item.name,'place',place.name)),'[]')
      FROM jsonb_array_elements(plan#>'{documentStock,operations}') op JOIN ent ON ent.id=op#>>'{block,header,entity}'
      JOIN rel item ON item.id=op#>>'{block,roles,item}' JOIN rel place ON place.id=op#>>'{block,roles,location}'
      WHERE op#>>'{block,effect}'='transfer'),
    'facts',(SELECT coalesce(jsonb_object_agg(tab,v#>'{factStorage,fieldColumns}'),'{}') FROM ent WHERE v#>'{factStorage,fieldColumns}' ? 'quantityDelta'),
    'reservation',(SELECT jsonb_build_object('tab',held.tab,'kept',kept.tab,'of',link.name,
        'item',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_item\_id'),'place',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_location\_id'),
        'state',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_state'),
        'left',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_balance\_remaining\_quantity'),
        'quantity',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_quantity'),
        'for',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_held\_for\_record'),
        'released',split_part(held.id,':',1)||':option.reservation_state_released',
        'live',(SELECT jsonb_agg(split_part(held.id,':',1)||':option.reservation_state_'||live) FROM unnest(ARRAY['active','partially_consumed','consumed']) live))
      FROM ent held JOIN ent kept ON kept.id=held.id||'_balance'
      JOIN rel link ON link.id=split_part(held.id,':',1)||':relation.reservation_balance_reservation' WHERE held.id LIKE '%:entity.reservation')) INTO answer;
  PERFORM set_config('north_star.booked_stock_plan',concat_ws(' ',t,e,r,answer),true);
  RETURN answer; END $$;

-- The units of one company that a booking holds now, each once however many
-- bookings it has. Out: at the place its stored hand-over moved it to. Otherwise:
-- at its own location, while a booking of it is live and not over. A link of such a
-- unit may be empty (UNIT-LINK-LATER-1). Asked for one item and place, or for all.
CREATE FUNCTION north_star_internal.booking_stock_booked(t uuid,e uuid,r uuid,c uuid,at_item uuid,at_place uuid)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; decision timestamptz:=north_star_internal.booking_now(); BEGIN
  RETURN QUERY SELECT o.entity_id,o.record_id,o.item,o.place,true FROM (SELECT DISTINCT ON (d.resource_key) d.entity_id,d.record_id,
      (a.reviewed#>>'{lines,0,itemId}')::uuid AS item,(a.reviewed#>>'{lines,0,toLocationId}')::uuid AS place
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (f.tenant_id,f.environment_id,f.booking_id::text,'out')
    WHERE (f.tenant_id,f.environment_id,f.state,d.company_id)=(t,e,'inUse',c)) o
    WHERE at_item IS NULL OR (o.item,o.place)=(at_item,at_place);
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') LOOP
    RETURN QUERY EXECUTE format('SELECT $5,u.record_id,u.%1$I,u.%2$I,false FROM north_star_module.%3$I u
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$5,u.record_id)
        WHERE (u.tenant_id,u.environment_id,u.legal_entity_id)=($1,$2,$3) AND u.archived_at IS NULL
          AND ($6 IS NULL OR (u.%1$I,u.%2$I)=($6,$7))
          AND EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND (f.state=''inUse''
            OR (f.state=''confirmed'' AND upper(f.occupied_interval)>$4) OR (f.state=''hold'' AND f.deadline>$4)))
          AND NOT EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.inventory_document_grants a
            ON a.consumed_at IS NOT NULL AND a.reviewed ? ''custody''
              AND (a.tenant_id,a.environment_id,a.reviewed#>>''{custody,bookingId}'',a.reviewed#>>''{custody,phase}'')=
                (f.tenant_id,f.environment_id,f.booking_id::text,''out'')
            WHERE f.resource_key=d.resource_key AND f.state=''inUse'')',link->>'item',link->>'place',link->>'tab')
      USING t,e,c,decision,link->>'entity',at_item,at_place; END LOOP; END $$;

-- The one answer to "what stock do bookings hold", for the refusal and for the page.
-- A unit without an item or a place holds no stock anywhere.
CREATE FUNCTION north_star_internal.booking_stock_held(t uuid,e uuid,r uuid,c uuid,at_item uuid,at_place uuid)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT b.* FROM north_star_internal.booking_stock_booked(t,e,r,c,at_item,at_place) b
    WHERE b.item_id IS NOT NULL AND b.location_id IS NOT NULL
$$;

-- What is held, on hand and reserved of one item at one place, at commit. Held 0:
-- bookings have no say here, and the other two are not read. used: this very
-- transaction used up a reservation here (a shipment of what an order reserved).
-- turned: it let go what an owner-built record held here, and what it takes from
-- here and holds here anew is together no more than that. A slip of such a record
-- releases its hold and holds the rest again, so nothing new is promised.
CREATE FUNCTION north_star_internal.booking_stock_left(t uuid,e uuid,r uuid,c uuid,root regclass,cols jsonb,item uuid,place uuid,
  OUT held bigint,OUT on_hand numeric,OUT reserved numeric,OUT used boolean,OUT turned boolean)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.booked_stock_plan(t,e,r); link jsonb; k jsonb:=plan->'reservation'; own text:='false'; let_go numeric; anew numeric; taken numeric; BEGIN
  held:=0; reserved:=0; used:=false; turned:=false;
  -- Never "is anything booked yet" here: the first booking may be in flight.
  IF plan->'links'='[]' AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a JOIN platform.booking_commitments f
      ON (f.tenant_id,f.environment_id,f.booking_id::text)=(a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')
      WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.company_id)=(t,e,c) AND f.state='inUse')
    THEN RETURN; END IF;
  -- A booking being made right now of a unit kept here holds the unit's row. Never
  -- wait for it: this posting already holds the item, and the two could stop each
  -- other. A hand-over or return of this item here is already kept out by the
  -- stock locks; a unit kept elsewhere is no concern of this posting.
  FOR link IN SELECT value FROM jsonb_array_elements(plan->'links') LOOP BEGIN
      EXECUTE format('SELECT FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I,u.%I)=($1,$2,$3,$4,$5)
        AND u.archived_at IS NULL ORDER BY u.record_id FOR SHARE NOWAIT',link->>'tab',link->>'item',link->>'place') USING t,e,c,item,place;
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'stock.bookingChanging'; END; END LOOP;
  SELECT count(*) INTO held FROM north_star_internal.booking_stock_held(t,e,r,c,item,place) h;
  IF held=0 THEN RETURN; END IF;
  -- age(xmin)<=0: written by this transaction. Others are kept out by the stock locks.
  EXECUTE format('SELECT coalesce(sum(m.%1$I),0),coalesce(-sum(m.%1$I) FILTER (WHERE m.%1$I<0 AND age(m.xmin)<=0),0) FROM %2$s m
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%3$I,m.%4$I)=($1,$2,$3,$4,$5) AND m.archived_at IS NULL',
    cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId') INTO on_hand,taken USING t,e,c,item,place;
  IF k='null' THEN RETURN; END IF;
  -- The coverage row says when a hold was let go: a later move may still rewrite
  -- the reason of a hold released long ago.
  IF k->>'for' IS NOT NULL THEN own:=format('h.%I IS NOT NULL AND age(b.xmin)<=0',k->>'for'); END IF;
  EXECUTE format('SELECT coalesce(sum(b.%1$I) FILTER (WHERE h.%2$I=ANY($6)),0),coalesce(bool_or(age(b.xmin)<=0) FILTER (WHERE h.%2$I=ANY($6)),false),
      coalesce(sum(h.%3$I) FILTER (WHERE h.%2$I=$7 AND %4$s),0),coalesce(sum(b.%1$I) FILTER (WHERE h.%2$I=ANY($6) AND %4$s),0)
      FROM north_star_module.%5$I h
      JOIN north_star_module.%6$I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%7$I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,$3) AND (h.%8$I::text,h.%9$I::text)=($4::text,$5::text)
        AND h.archived_at IS NULL AND (h.%2$I=ANY($6) OR h.%2$I=$7 AND age(h.xmin)<=0)',k->>'left',k->>'state',k->>'quantity',own,
      k->>'tab',k->>'kept',k->>'of',k->>'item',k->>'place')
    INTO reserved,used,let_go,anew USING t,e,c,item,place,ARRAY(SELECT jsonb_array_elements_text(k->'live')),k->>'released';
  turned:=let_go>0 AND taken+anew<=let_go; END $$;

CREATE FUNCTION north_star_internal.booking_stock_refuse(refusal text,item uuid,place uuid,held bigint,on_hand numeric,reserved numeric) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION USING MESSAGE=refusal,DETAIL=jsonb_build_object('itemId',item,'locationId',place,'onHandAfter',trim_scale(on_hand)::text,
    'booked',held::text,'reserved',trim_scale(reserved)::text,'freeAfter',trim_scale(on_hand-held-reserved)::text)::text; END $$;

-- At commit, for one movement that took stock away: what is left must still cover
-- the units held there, and what orders reserve there beside them. A unit's own
-- hand-over and return are exempt (they are the booking), and so is a count, which
-- records what is really there. Stock an order reserved, or a record held, leaves
-- as before: it was not free, so it takes nothing free away. It never takes the
-- booked units themselves.
CREATE FUNCTION north_star_internal.booking_stock_keep(moved jsonb,root regclass) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=(moved->>'tenant_id')::uuid; e uuid:=(moved->>'environment_id')::uuid; c uuid:=(moved->>'legal_entity_id')::uuid;
  r uuid; cols jsonb; item uuid; place uuid; s record; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  SELECT value INTO cols FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts')
    WHERE to_regclass(format('north_star_module.%I',key))=root;
  IF NOT (moved->>(cols->>'quantityDelta'))::numeric<0 IS TRUE OR moved->>(cols->>'sourceType')='stockCount' THEN RETURN; END IF;
  IF pg_input_is_valid(moved->>(cols->>'sourceId'),'uuid') AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL
      AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,(moved->>(cols->>'sourceId'))::uuid)) THEN RETURN; END IF;
  item:=(moved->>(cols->>'itemId'))::uuid; place:=(moved->>(cols->>'locationId'))::uuid;
  s:=north_star_internal.booking_stock_left(t,e,r,c,root,cols,item,place);
  IF s.held=0 THEN RETURN; END IF;
  IF s.on_hand<s.held THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBooking',item,place,s.held,s.on_hand,s.reserved); END IF;
  IF NOT s.used AND NOT s.turned AND s.on_hand<s.held+s.reserved
    THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBookingAndOrders',item,place,s.held,s.on_hand,s.reserved); END IF; END $$;

-- A reservation made now, by a sales order or by an owner-built record, may not
-- promise what a booking holds. The command that made it names it in one of two
-- tables this schema owns: its change document, or the creation it recorded. Only a
-- reservation whose coverage this transaction wrote is judged, so one made earlier
-- stays, and can be released. What a put-back brings back is held again
-- for its own record: that takes nothing free. Nor does the rest of a hold that its
-- own slip took a part of (turned): no more is held than before.
CREATE FUNCTION north_star_internal.reservation_stock_keep() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; r uuid; plan jsonb; k jsonb; fact record; made record; s record; back boolean; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  plan:=north_star_internal.booked_stock_plan(t,e,r); k:=plan->'reservation';
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(plan->'facts') LIMIT 1;
  IF k='null' OR fact IS NULL THEN RETURN NULL; END IF;
  FOR made IN EXECUTE format('SELECT h.legal_entity_id AS c,h.%I::text::uuid AS item,h.%I::text::uuid AS place FROM north_star_module.%I h
      JOIN north_star_module.%I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id)=($1,$2) AND h.record_id::text=$3 AND h.archived_at IS NULL AND h.%I=$4 AND b.%I>0 AND age(b.xmin)<=0',
      k->>'item',k->>'place',k->>'tab',k->>'kept',k->>'of',k->>'state',k->>'left') USING t,e,NEW.record_id::text,k#>>'{live,0}' LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I)=($1,$2,$3,$4,$5)
      AND m.%I>0 AND age(m.xmin)<=0)',fact.tab,fact.cols->>'itemId',fact.cols->>'locationId',fact.cols->>'quantityDelta')
      INTO back USING t,e,made.c,made.item,made.place;
    IF back THEN CONTINUE; END IF;
    s:=north_star_internal.booking_stock_left(t,e,r,made.c,format('north_star_module.%I',fact.tab)::regclass,fact.cols,made.item,made.place);
    IF s.held>0 AND NOT s.turned AND s.on_hand-s.reserved<s.held
      THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBooking',made.item,made.place,s.held,s.on_hand,s.reserved); END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER reservation_stock_keep AFTER INSERT ON platform.trust_business_change_documents
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.record_type LIKE '%:entity.reservation')
  EXECUTE FUNCTION north_star_internal.reservation_stock_keep();
CREATE CONSTRAINT TRIGGER reservation_stock_keep AFTER INSERT ON platform.record_creation_occurrences
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.record_type LIKE '%:entity.reservation')
  EXECUTE FUNCTION north_star_internal.reservation_stock_keep();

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

-- For a type whose units are stock, the availability read (both of its own
-- permissions already checked, for the company of each unit asked about) also gives
-- the totals of what bookings hold of that type in the same company: by item and
-- place, with up to ten units each, and the booked units no total can count. One
-- read answers for every unit. The answer for any other type is unchanged, byte for
-- byte.
CREATE FUNCTION north_star_internal.booking_stock_shown(t uuid,e uuid,r uuid,entity text,base jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE unit_table text; companies uuid[]; BEGIN
  SELECT link->>'tab' INTO unit_table FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') link WHERE link->>'entity'=entity LIMIT 1;
  IF unit_table IS NULL THEN RETURN base; END IF;
  -- From the unit itself: one nobody ever booked is not known to the booking engine.
  EXECUTE format('SELECT array_agg(DISTINCT u.legal_entity_id) FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id)=($1,$2)
    AND u.record_id::text IN (SELECT item->>''recordId'' FROM jsonb_array_elements($3) item)',unit_table) INTO companies USING t,e,base->'resources';
  RETURN base||(WITH company AS (SELECT unnest(companies) AS company_id),
        held AS (SELECT h.item_id,h.location_id,count(*) AS n,(jsonb_agg(jsonb_build_object('recordId',h.record_id,'out',h.is_out) ORDER BY h.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_held(t,e,r,company.company_id,NULL,NULL) h WHERE h.entity_id=entity GROUP BY 1,2),
        loose AS (SELECT b.item_id,count(*) AS n,(jsonb_agg(b.record_id ORDER BY b.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_booked(t,e,r,company.company_id,NULL,NULL) b
          WHERE b.entity_id=entity AND (b.item_id IS NULL OR b.location_id IS NULL) GROUP BY 1)
      SELECT jsonb_build_object('stock',jsonb_build_object(
        'places',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'locationId',location_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]')) ORDER BY item_id,location_id),'[]') FROM held),
        'uncounted',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]')) ORDER BY item_id),'[]') FROM loose)))); END $$;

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

REVOKE ALL ON FUNCTION north_star_internal.booked_stock_plan(uuid,uuid,uuid),
  north_star_internal.booking_stock_booked(uuid,uuid,uuid,uuid,uuid,uuid),
  north_star_internal.booking_stock_held(uuid,uuid,uuid,uuid,uuid,uuid),
  north_star_internal.booking_stock_left(uuid,uuid,uuid,uuid,regclass,jsonb,uuid,uuid),
  north_star_internal.booking_stock_refuse(text,uuid,uuid,bigint,numeric,numeric),
  north_star_internal.booking_stock_keep(jsonb,regclass),
  north_star_internal.reservation_stock_keep(),
  north_star_internal.booking_stock_shown(uuid,uuid,uuid,text,jsonb) FROM PUBLIC;
