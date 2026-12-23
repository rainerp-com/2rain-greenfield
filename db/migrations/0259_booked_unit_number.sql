-- BOOKED-NUMBER-1: a booked unit keeps its OWN lot or serial number, not only one
-- of its kind (0242). With D-1 and D-2 in the yard and D-2 booked, D-1 may leave
-- and D-2 may not: by a sale, a slip, a transfer, a return to the supplier, or a
-- reservation. A unit without a number, or of an item nobody follows by number,
-- keeps back a count, exactly as before.
--
-- The posting kernel reads no booking: the rule sits here, at commit, beside the
-- count. No table, permission, table grant, role grant or EXECUTE grant.

-- The SQL twin of canonicalStockTrackingNumber (canonical-model/stock-tracking.ts):
-- movements store the canonical form, a unit's record what a person typed. The
-- lists are spelled out, because \s and the character classes of the two differ.
-- test/postgres/booked-number-key.test.ts compares both.
CREATE FUNCTION north_star_internal.stock_number_key(entered text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog,pg_temp AS $$
  SELECT normalize(upper(btrim(regexp_replace(regexp_replace(normalize(entered,NFKC),
    '[\u0001-\u001f\u007f-\u009f\u00ad\u034f\u0600-\u0605\u061c\u06dd\u070f\u0890-\u0891\u08e2\u115f-\u1160\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u2064'
    '\u2066-\u206f\u3164\ue000-\uf8ff\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3'
    '\U0001d173-\U0001d17a\U000e0001\U000e0020-\U000e007f\U000e0100-\U000e01ef\U000f0000-\U000ffffd\U00100000-\U0010fffd]','','g'),
    '[\u0020\u1680\u2028\u2029]+',' ','g'),' ') COLLATE "und-x-icu"),NFKC)
$$;

-- 0242 whole, with the columns that hold a number: of a bookable unit (more than
-- one when two of its actions name different fields; none in an older setup), of a
-- movement and of a reservation.
CREATE OR REPLACE FUNCTION north_star_internal.booked_stock_plan(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE known text:=current_setting('north_star.booked_stock_plan',true); plan jsonb; answer jsonb; BEGIN
  IF starts_with(known,concat_ws(' ',t,e,r)||' ') THEN RETURN substr(known,length(concat_ws(' ',t,e,r))+2)::jsonb; END IF;
  plan:=north_star_internal.inventory_stock_plan(t,e,r);
  WITH ent AS MATERIALIZED (SELECT value AS v,value->>'entityId' AS id,value->>'physicalTableName' AS tab FROM jsonb_array_elements(plan->'entities')),
    col AS MATERIALIZED (SELECT ent.id,c->>'canonicalFieldId' AS field,c->>'physicalName' AS name FROM ent,jsonb_array_elements(ent.v->'columns') c
      WHERE ent.id LIKE '%:entity.reservation' OR ent.id LIKE '%:entity.reservation\_balance'),
    rel AS MATERIALIZED (SELECT value->>'relationId' AS id,value#>>'{relationColumn,physicalName}' AS name FROM jsonb_array_elements(plan->'relations'))
  SELECT jsonb_build_object(
    'links',(SELECT coalesce(jsonb_agg(jsonb_build_object('entity',link.id,'tab',link.tab,'item',link.item,'place',link.place,'numbers',link.numbers)),'[]') FROM (
      SELECT ent.id,ent.tab,item.name AS item,place.name AS place,coalesce(jsonb_agg(DISTINCT number.name) FILTER (WHERE number.name IS NOT NULL),'[]') AS numbers
      FROM jsonb_array_elements(plan#>'{documentStock,operations}') op JOIN ent ON ent.id=op#>>'{block,header,entity}'
      JOIN rel item ON item.id=op#>>'{block,roles,item}' JOIN rel place ON place.id=op#>>'{block,roles,location}'
      LEFT JOIN LATERAL (SELECT c->>'physicalName' AS name FROM jsonb_array_elements(ent.v->'columns') c
        WHERE c->>'canonicalFieldId'=op#>>'{block,roles,trackingNumber}') number ON true
      WHERE op#>>'{block,effect}'='transfer' GROUP BY 1,2,3,4) link),
    'facts',(SELECT coalesce(jsonb_object_agg(tab,v#>'{factStorage,fieldColumns}'||jsonb_strip_nulls(jsonb_build_object('trackingNumber',
        (SELECT c->>'physicalName' FROM jsonb_array_elements(v->'columns') c WHERE c->>'canonicalFieldId' LIKE '%:field.inventory\_movement\_tracking\_number')))),'{}')
      FROM ent WHERE v#>'{factStorage,fieldColumns}' ? 'quantityDelta'),
    'reservation',(SELECT jsonb_build_object('tab',held.tab,'kept',kept.tab,'of',link.name,
        'item',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_item\_id'),'place',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_location\_id'),
        'state',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_state'),
        'left',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_balance\_remaining\_quantity'),
        'quantity',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_quantity'),
        'number',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_tracking\_number'),
        'for',(SELECT name FROM col WHERE field LIKE '%:field.reservation\_held\_for\_record'),
        'released',split_part(held.id,':',1)||':option.reservation_state_released',
        'live',(SELECT jsonb_agg(split_part(held.id,':',1)||':option.reservation_state_'||live) FROM unnest(ARRAY['active','partially_consumed','consumed']) live))
      FROM ent held JOIN ent kept ON kept.id=held.id||'_balance'
      JOIN rel link ON link.id=split_part(held.id,':',1)||':relation.reservation_balance_reservation' WHERE held.id LIKE '%:entity.reservation')) INTO answer;
  PERFORM set_config('north_star.booked_stock_plan',concat_ws(' ',t,e,r,answer),true);
  RETURN answer; END $$;

-- The numbers of the units a booking holds (booking_stock_held), each unit once for
-- a number; all of them, or only the units that carry `wanted`, which is looked up
-- first. Out: the number its stored hand-over moved, whatever the unit is called
-- now. Otherwise the unit's own number now, which is what a hand-over would take.
-- After an exchange (0254) a booking has a way out for each unit it had: only the
-- one of this very unit that no way back has closed gives a number.
CREATE FUNCTION north_star_internal.booking_stock_numbers(t uuid,e uuid,r uuid,c uuid,at_item uuid,at_place uuid,wanted text)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean,number text)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; BEGIN
  RETURN QUERY SELECT o.* FROM (SELECT h.entity_id,h.record_id,h.item_id,h.location_id,true,
      north_star_internal.stock_number_key(a.reviewed#>>'{lines,0,trackingNumber}') AS number
    FROM north_star_internal.booking_stock_held(t,e,r,c,at_item,at_place) h
    JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,h.entity_id,h.record_id)
    JOIN platform.booking_commitments f ON f.resource_key=d.resource_key AND f.state='inUse'
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (f.tenant_id,f.environment_id,f.booking_id::text,'out')
      AND (a.source_entity_id,a.source_record_id)=(h.entity_id,h.record_id)
      AND NOT EXISTS (SELECT FROM platform.inventory_document_grants b WHERE b.consumed_at IS NOT NULL AND b.reviewed ? 'custody'
        AND (b.tenant_id,b.environment_id,b.reviewed#>>'{custody,bookingId}',b.reviewed#>>'{custody,phase}',coalesce(b.reviewed#>>'{custody,leg}',''))=
          (a.tenant_id,a.environment_id,f.booking_id::text,'back',coalesce(a.reviewed#>>'{custody,leg}','')))
    WHERE h.is_out) o WHERE o.number<>'' AND (wanted IS NULL OR o.number=wanted);
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') WHERE value->'numbers'<>'[]' LOOP
    RETURN QUERY EXECUTE format('WITH named AS MATERIALIZED (SELECT DISTINCT u.record_id,k.number FROM north_star_module.%1$I u
          CROSS JOIN LATERAL (SELECT north_star_internal.stock_number_key(typed) FROM unnest(ARRAY[%4$s]) typed) k(number)
          WHERE (u.tenant_id,u.environment_id,u.legal_entity_id)=($1,$2,$3) AND ($6 IS NULL OR (u.%2$I,u.%3$I)=($6,$7))
            AND k.number<>'''' AND ($8 IS NULL OR k.number=$8))
        SELECT h.entity_id,h.record_id,h.item_id,h.location_id,false,n.number FROM named n
        JOIN north_star_internal.booking_stock_held($1,$2,$4,$3,$6,$7) h ON h.record_id=n.record_id WHERE NOT h.is_out AND h.entity_id=$5',
      link->>'tab',link->>'item',link->>'place',(SELECT string_agg(format('u.%I::text',name),',') FROM jsonb_array_elements_text(link->'numbers') name))
      USING t,e,c,r,link->>'entity',at_item,at_place,wanted; END LOOP; END $$;

-- What is left of number n at one place must cover the booked units that carry it,
-- and with `orders` also what live reservations keep of it: that matters for a lot,
-- of which a part may still go. One unit of a serial is all there is.
CREATE FUNCTION north_star_internal.booking_number_keep(t uuid,e uuid,r uuid,c uuid,root regclass,cols jsonb,item uuid,place uuid,n text,orders boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE k jsonb:=north_star_internal.booked_stock_plan(t,e,r)->'reservation'; booked bigint; left_n numeric; kept numeric:=0; BEGIN
  SELECT count(*) INTO booked FROM north_star_internal.booking_stock_numbers(t,e,r,c,item,place,n);
  IF booked=0 THEN RETURN; END IF;
  EXECUTE format('SELECT coalesce(sum(m.%I),0) FROM %s m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I,m.%I)=($1,$2,$3,$4,$5,$6)
    AND m.archived_at IS NULL',cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId',cols->>'trackingNumber') INTO left_n USING t,e,c,item,place,n;
  IF orders AND k->>'number' IS NOT NULL THEN
    EXECUTE format('SELECT coalesce(sum(b.%I),0) FROM north_star_module.%I h
      JOIN north_star_module.%I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,$3) AND (h.%I::text,h.%I::text)=($4::text,$5::text) AND h.archived_at IS NULL
        AND h.%I=ANY($6) AND north_star_internal.stock_number_key(h.%I)=$7',k->>'left',k->>'tab',k->>'kept',k->>'of',k->>'item',k->>'place',k->>'state',k->>'number')
      INTO kept USING t,e,c,item,place,ARRAY(SELECT jsonb_array_elements_text(k->'live')),n; END IF;
  IF left_n<booked+kept THEN
    RAISE EXCEPTION USING MESSAGE='stock.numberHeldByBooking',DETAIL=jsonb_build_object('companyId',c,'itemId',item,'locationId',place,'trackingNumber',n,
      'onHandAfter',trim_scale(left_n)::text,'booked',booked::text,'reserved',trim_scale(kept)::text,'freeAfter',trim_scale(left_n-booked-kept)::text)::text; END IF; END $$;

-- 0242 whole, plus the number: judged first, because its words name the unit.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_keep(moved jsonb,root regclass) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=(moved->>'tenant_id')::uuid; e uuid:=(moved->>'environment_id')::uuid; c uuid:=(moved->>'legal_entity_id')::uuid;
  r uuid; cols jsonb; item uuid; place uuid; s record; n text; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  SELECT value INTO cols FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts')
    WHERE to_regclass(format('north_star_module.%I',key))=root;
  IF NOT (moved->>(cols->>'quantityDelta'))::numeric<0 IS TRUE OR moved->>(cols->>'sourceType')='stockCount' THEN RETURN; END IF;
  IF pg_input_is_valid(moved->>(cols->>'sourceId'),'uuid') AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL
      AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,(moved->>(cols->>'sourceId'))::uuid)) THEN RETURN; END IF;
  item:=(moved->>(cols->>'itemId'))::uuid; place:=(moved->>(cols->>'locationId'))::uuid;
  s:=north_star_internal.booking_stock_left(t,e,r,c,root,cols,item,place);
  IF s.held=0 THEN RETURN; END IF;
  n:=moved->>(cols->>'trackingNumber');
  IF n IS NOT NULL THEN PERFORM north_star_internal.booking_number_keep(t,e,r,c,root,cols,item,place,n,NOT s.used AND NOT s.turned); END IF;
  IF s.on_hand<s.held THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBooking',item,place,s.held,s.on_hand,s.reserved); END IF;
  IF NOT s.used AND NOT s.turned AND s.on_hand<s.held+s.reserved
    THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBookingAndOrders',item,place,s.held,s.on_hand,s.reserved); END IF; END $$;

-- 0242 whole, plus the reservation's own number, judged the same way.
CREATE OR REPLACE FUNCTION north_star_internal.reservation_stock_keep() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; r uuid; plan jsonb; k jsonb; fact record; made record; s record; back boolean; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  plan:=north_star_internal.booked_stock_plan(t,e,r); k:=plan->'reservation';
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(plan->'facts') LIMIT 1;
  IF k='null' OR fact IS NULL THEN RETURN NULL; END IF;
  FOR made IN EXECUTE format('SELECT h.legal_entity_id AS c,h.%I::text::uuid AS item,h.%I::text::uuid AS place,%s AS number FROM north_star_module.%I h
      JOIN north_star_module.%I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id)=($1,$2) AND h.record_id::text=$3 AND h.archived_at IS NULL AND h.%I=$4 AND b.%I>0 AND age(b.xmin)<=0',
      k->>'item',k->>'place',CASE WHEN k->>'number' IS NULL THEN 'NULL::text' ELSE format('h.%I::text',k->>'number') END,k->>'tab',k->>'kept',k->>'of',k->>'state',k->>'left') USING t,e,NEW.record_id::text,k#>>'{live,0}' LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I)=($1,$2,$3,$4,$5)
      AND m.%I>0 AND age(m.xmin)<=0)',fact.tab,fact.cols->>'itemId',fact.cols->>'locationId',fact.cols->>'quantityDelta')
      INTO back USING t,e,made.c,made.item,made.place;
    IF back THEN CONTINUE; END IF;
    s:=north_star_internal.booking_stock_left(t,e,r,made.c,format('north_star_module.%I',fact.tab)::regclass,fact.cols,made.item,made.place);
    IF s.held>0 AND NOT s.turned AND north_star_internal.stock_number_key(made.number)<>'' THEN PERFORM north_star_internal.booking_number_keep(
      t,e,r,made.c,format('north_star_module.%I',fact.tab)::regclass,fact.cols,made.item,made.place,north_star_internal.stock_number_key(made.number),true); END IF;
    IF s.held>0 AND NOT s.turned AND s.on_hand-s.reserved<s.held
      THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBooking',made.item,made.place,s.held,s.on_hand,s.reserved); END IF; END LOOP;
  RETURN NULL; END $$;

-- The booking a unit is held for, for the words a person reads: since when, in the
-- calendar the booking was made in, and for which record. The record is given only
-- to a person who may read its type in that company, by the permission the booking
-- itself was made under; its name is then read through their own queries.
CREATE FUNCTION north_star_internal.booking_number_for(t uuid,e uuid,reader uuid,entity text,record uuid,OUT since text,OUT work jsonb)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT to_char(lower(f.agreed_interval) AT TIME ZONE (f.calendar->>'zone'),'YYYY-MM-DD HH24:MI'),
    CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
        JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,reader) AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (m.legal_entity_id IS NULL OR m.legal_entity_id=o.company_id) AND (g.permission_id,g.resource_id)=(f.binding->>'ownerReadPermission',o.entity_id))
      THEN jsonb_build_object('entityId',o.entity_id,'recordId',o.record_id) END
  FROM platform.booking_resources d JOIN platform.booking_commitments f ON f.resource_key=d.resource_key
    JOIN platform.booking_owner_cursors o ON (o.tenant_id,o.environment_id,o.owner_key)=(f.tenant_id,f.environment_id,f.owner_key)
  WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,entity,record)
    AND (f.state='inUse' OR f.state='confirmed' AND upper(f.occupied_interval)>north_star_internal.booking_now()
      OR f.state='hold' AND f.deadline>north_star_internal.booking_now())
  ORDER BY f.state='inUse' DESC,lower(f.agreed_interval),f.booking_id LIMIT 1
$$;

-- 0254 whole: a place whose booked units carry a number also lists them. The answer
-- for a type without one is unchanged, byte for byte.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_shown(t uuid,e uuid,r uuid,entity text,base jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE unit_table text; companies uuid[]; exchanged jsonb; reader uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  -- Asked about one unit, its own page: where it was on bookings that were exchanged.
  IF jsonb_array_length(base->'resources')=1 THEN
    exchanged:=north_star_internal.booking_unit_exchanges(t,e,entity,(base#>>'{resources,0,recordId}')::uuid);
    IF exchanged IS NOT NULL THEN base:=base||jsonb_build_object('exchanged',exchanged,
      'zone',(SELECT c.time_zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t)); END IF; END IF;
  SELECT link->>'tab' INTO unit_table FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') link WHERE link->>'entity'=entity LIMIT 1;
  IF unit_table IS NULL THEN RETURN base; END IF;
  -- From the unit itself: one nobody ever booked is not known to the booking engine.
  EXECUTE format('SELECT array_agg(DISTINCT u.legal_entity_id) FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id)=($1,$2)
    AND u.record_id::text IN (SELECT item->>''recordId'' FROM jsonb_array_elements($3) item)',unit_table) INTO companies USING t,e,base->'resources';
  RETURN base||(WITH company AS (SELECT unnest(companies) AS company_id),
        held AS (SELECT h.item_id,h.location_id,count(*) AS n,(jsonb_agg(jsonb_build_object('recordId',h.record_id,'out',h.is_out) ORDER BY h.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_held(t,e,r,company.company_id,NULL,NULL) h WHERE h.entity_id=entity GROUP BY 1,2),
        numbered AS (SELECT u.item_id,u.location_id,jsonb_agg(jsonb_strip_nulls(jsonb_build_object('number',u.number,'recordId',u.record_id,'out',u.is_out,
            'from',f.since,'work',f.work)) ORDER BY u.number,u.record_id) AS numbers
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_numbers(t,e,r,company.company_id,NULL,NULL,NULL) u
          CROSS JOIN LATERAL north_star_internal.booking_number_for(t,e,reader,u.entity_id,u.record_id) f WHERE u.entity_id=entity GROUP BY 1,2),
        loose AS (SELECT b.item_id,count(*) AS n,(jsonb_agg(b.record_id ORDER BY b.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_booked(t,e,r,company.company_id,NULL,NULL) b
          WHERE b.entity_id=entity AND (b.item_id IS NULL OR b.location_id IS NULL) GROUP BY 1)
      SELECT jsonb_build_object('stock',jsonb_build_object(
        'places',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'locationId',location_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]'))||CASE WHEN numbers IS NULL THEN '{}' ELSE jsonb_build_object('numbers',numbers) END
          ORDER BY item_id,location_id),'[]') FROM held LEFT JOIN numbered USING (item_id,location_id)),
        'uncounted',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]')) ORDER BY item_id),'[]') FROM loose)))); END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_number_key(text),
  north_star_internal.booking_stock_numbers(uuid,uuid,uuid,uuid,uuid,uuid,text),
  north_star_internal.booking_number_keep(uuid,uuid,uuid,uuid,regclass,jsonb,uuid,uuid,text,boolean),
  north_star_internal.booking_number_for(uuid,uuid,uuid,text,uuid) FROM PUBLIC;
