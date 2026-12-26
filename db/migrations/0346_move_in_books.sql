-- MOVE-IN-BOOKS-1: a transfer by hand in a company that keeps its stock in the books, and the
-- place of a booked record that may be put right.
--
-- 1. The built-in Post of a transfer names no stock route, so its two movements never got the
--    neutral entry a hand-over writes (0224), and the commit refused them. They get it now. A
--    company has one stock account and an item one average over all places, so no ledger line is
--    written and no value moves: what stands where is told by the movements.
-- 2. The place a booked record names may be changed after the first save, never without its stock.
-- No table, permission, role grant, table grant, ledger role or account.

-- Open here, or not: the installer's stored word, with the owner's ruling (0277). No word is no.
CREATE FUNCTION north_star_internal.stock_transfers_open(t uuid,e uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce('stockTransfers'=ANY(north_star_internal.staff_open_change_kinds(t,e)),false)
$$;

-- Whether such a transfer may stand on this day: an open part, a day of the books, and not a closed one.
CREATE FUNCTION north_star_internal.stock_transfer_day(c uuid,instant timestamptz) RETURNS date
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE books platform.ledger_companies; day date; BEGIN
  IF NOT north_star_internal.stock_transfers_open(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) THEN
    RAISE EXCEPTION 'stockTransfer.notOpen'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) FOR SHARE;
  day:=north_star_internal.ledger_business_day(c,instant);
  IF day<books.books_start THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
  IF day<=books.closed_through THEN RAISE EXCEPTION 'stockTransfer.closed: % %',day,books.closed_through; END IF;
  RETURN day; END $$;

-- The same for the page that asks for the yes; null in a company that keeps no stock in its books.
CREATE FUNCTION platform.stock_transfer_preview(released uuid,expected_fence bigint,operation text,c uuid,entity text,instant timestamptz) RETURNS date
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT north_star_internal.stock_difference_permitted(released,operation,entity,c) THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN RETURN NULL; END IF;
  RETURN north_star_internal.stock_transfer_day(c,instant); END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_transfers_open(uuid,uuid),north_star_internal.stock_transfer_day(uuid,timestamptz),
  platform.stock_transfer_preview(uuid,bigint,text,uuid,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_transfer_preview(uuid,bigint,text,uuid,text,timestamptz) TO north_star_runtime;

-- 0164 whole, plus the transfer of a Post that names no route.
CREATE OR REPLACE FUNCTION platform.stock_finish_legacy(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; route jsonb; storage jsonb; ent jsonb; cols jsonb; row_image jsonb;
  header_table text; source_live boolean; image jsonb; line jsonb; source_key text; effect text; n integer:=0; enrolled boolean;
  valued boolean; costs jsonb:='{}'; movement uuid; line_table text; stored jsonb; cost_columns jsonb; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT op INTO route FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
      AND op->>'lifecycle'='active' AND op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      AND op#>>'{stockBinding,effect}'=image->>'effect' AND op#>>'{stockBinding,familyId}'=image->>'entity'
      AND op#>>'{effect,capability,targetId}'=current_setting('north_star.creation_action',true);
  -- MOVE-IN-BOOKS-1: the built-in Post names no route. A transfer needs none: it moves quantity and no value.
  IF route IS NULL AND image->>'effect'='transfer' AND north_star_internal.stock_difference_permitted(a.release_id,a.operation_id,image->>'entity',a.company_id) THEN
    SELECT jsonb_set(op,'{stockBinding}',jsonb_build_object('effect','transfer','familyId',image->>'entity')) INTO route
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.operation-catalog')->'operations') op
      WHERE op->>'operationId'=a.operation_id AND NOT op ? 'stockBinding'
        AND op#>>'{effect,capability,targetId}'=current_setting('north_star.creation_action',true);
    IF route IS NOT NULL THEN PERFORM north_star_internal.stock_transfer_day(a.company_id,(image->>'effectiveAt')::timestamptz); END IF; END IF;
  IF route IS NULL OR NOT north_star_internal.stock_route_permitted(a.release_id,route,a.company_id) OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  effect:=route#>>'{stockBinding,effect}';
  PERFORM north_star_internal.stock_check_fresh(a.company_id,effect,g);
  SELECT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,a.company_id)) INTO enrolled;
  valued:=enrolled AND effect IN ('receipt','shipment');
  -- Before any fact: an unknown cost or an unknown currency would produce a cost hold (X22 A12).
  IF valued AND effect='receipt' AND EXISTS (SELECT FROM jsonb_each(image->'lines') x(k,v) WHERE v->>'reversal' IS NULL AND (v->>'costStatus' IS DISTINCT FROM 'known'
      OR v->>'unitCost' IS NULL OR (v->>'unitCost')::numeric<0
      OR NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=v->>'currency')))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=route#>>'{stockBinding,familyId}';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  IF valued AND effect='receipt' THEN
    SELECT v->>'physicalTableName' INTO line_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=image->>'lineEntity';
    cost_columns:=image->'costColumns';
    IF line_table IS NULL OR jsonb_typeof(cost_columns) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'stockAccounting.costChanged'; END IF; END IF;
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',route#>>'{effect,capability,targetId}',g,inv);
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
    movement:=(row_image->>'record_id')::uuid;
    IF valued AND effect='receipt' AND line->>'reversal' IS NULL THEN
      -- The attested cost is the stored line's cost now: a confirmation re-used after a failed post re-reads it.
      EXECUTE format('SELECT to_jsonb(l) FROM north_star_module.%I l WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
        AND archived_at IS NULL',line_table) INTO stored USING t,e,(line->>'record')::uuid;
      IF stored IS NULL OR (stored->>(cost_columns->>'status')=cost_columns->>'known') IS NOT TRUE
        OR (stored->>(cost_columns->>'unitCost'))::numeric IS DISTINCT FROM (line->>'unitCost')::numeric
        OR stored->>(cost_columns->>'currency') IS DISTINCT FROM line->>'currency'
        THEN RAISE EXCEPTION 'stockAccounting.costChanged'; END IF;
      costs:=costs||jsonb_build_object(movement,jsonb_build_object('unitCost',line->>'unitCost','currency',line->>'currency')); END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,
      basis_digest,unvalued_quantity_delta)
    VALUES(t,e,a.company_id,movement,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,
      CASE WHEN effect<>'transfer' THEN effect WHEN (line->>'quantity')::numeric<0 THEN 'transferOut' ELSE 'transferIn' END,
      CASE WHEN valued THEN 'complete' ELSE 'quantityOnly' END,(line->>'item')::uuid,(line->>'location')::uuid,line->>'unit',(line->>'quantity')::numeric,
      (image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,
      CASE WHEN valued THEN encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex') END,
      CASE WHEN valued THEN '{"n":"0","d":"1"}'::jsonb END);
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF enrolled THEN
    IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,a.company_id)
      AND north_star_internal.ledger_business_day(a.company_id,(image->>'effectiveAt')::timestamptz)>=c.books_start)
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    IF valued THEN PERFORM north_star_internal.stock_books_receive(a,tx,costs); RETURN; END IF;
    IF effect<>'transfer' OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,a.company_id,tx)
      GROUP BY m.source_line_id,m.item_id,m.base_unit_id HAVING count(*)<>2 OR sum(m.quantity_delta)<>0
        OR count(DISTINCT m.location_id)<>2 OR count(m.reversal_of_movement_id)<>0)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.stock_accounting_obligations VALUES(t,e,a.company_id,tx);
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,a.company_id,tx,'neutralTransfer'); END IF; END $$;

-- What stands where of one item, and of one lot or serial number where it is followed by one:
-- the pieces the movements put there, and the units that stand there: one that is out at the
-- place it was taken to, where its piece is, any other at the place it names. One that left
-- before its role moved stock left its piece behind (booking_stock_booked). goes_out: a place that units
-- of this item name as the one they are at when they are out. moves: how often it moved there.
CREATE FUNCTION north_star_internal.unit_place_counts(t uuid,e uuid,r uuid,c uuid,of_item uuid,own text)
RETURNS TABLE(place uuid,pieces numeric,units bigint,goes_out boolean,moves bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE fact record; link jsonb; away uuid[]; parts text[]; BEGIN
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts') LIMIT 1;
  SELECT coalesce(array_agg(b.record_id),'{}') INTO away FROM north_star_internal.booking_stock_booked(t,e,r,c,NULL,NULL) b WHERE b.is_out;
  parts:=ARRAY[format('SELECT m.%I::uuid AS place,m.%I::numeric AS piece,0 AS unit,false AS outs,1 AS moved FROM north_star_module.%I m
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I)=($1,$2,$3,$4) AND m.archived_at IS NULL %s',
    fact.cols->>'locationId',fact.cols->>'quantityDelta',fact.tab,fact.cols->>'itemId',
    CASE WHEN own IS NOT NULL THEN format('AND m.%I=$5',fact.cols->>'trackingNumber') END)];
  FOR link IN SELECT DISTINCT ON (x->>'tab',x->>'item',x->>'place') x FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') x LOOP
    parts:=parts||format('SELECT u.%I,0,1,false,0 FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I)=($1,$2,$3,$4)
      AND u.archived_at IS NULL AND u.record_id<>ALL($6) %s',link->>'place',link->>'tab',link->>'item',
      CASE WHEN own IS NULL THEN '' WHEN link->'numbers'='[]' THEN 'AND false'
        ELSE format('AND north_star_internal.stock_number_key(u.%I::text)=$5',link#>>'{numbers,0}') END); END LOOP;
  parts:=parts||format('SELECT h.location_id,0,1,false,0 FROM north_star_internal.%s h WHERE h.is_out AND h.item_id=$4',
    CASE WHEN own IS NULL THEN 'booking_stock_held($1,$2,$7,$3,NULL,NULL)' ELSE 'booking_stock_numbers($1,$2,$7,$3,NULL,NULL,$5)' END);
  FOR link IN SELECT DISTINCT jsonb_build_object('tab',ent->>'physicalTableName','item',i#>>'{relationColumn,physicalName}','out',o#>>'{relationColumn,physicalName}')
      FROM (SELECT north_star_internal.inventory_stock_plan(t,e,r) AS doc) plan, jsonb_array_elements(plan.doc#>'{documentStock,operations}') op,
        jsonb_array_elements(plan.doc->'entities') ent,jsonb_array_elements(plan.doc->'relations') i,jsonb_array_elements(plan.doc->'relations') o
      WHERE op#>>'{block,effect}'='transfer' AND ent->>'entityId'=op#>>'{block,header,entity}'
        AND i->>'relationId'=op#>>'{block,roles,item}' AND o->>'relationId'=op#>>'{block,roles,outLocation}' LOOP
    parts:=parts||format('SELECT DISTINCT u.%I,0::numeric,0,true,0 FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I)=($1,$2,$3,$4)
      AND u.archived_at IS NULL',link->>'out',link->>'tab',link->>'item'); END LOOP;
  RETURN QUERY EXECUTE 'SELECT x.place,sum(x.piece),sum(x.unit),bool_or(x.outs),sum(x.moved) FROM ('||array_to_string(parts,' UNION ALL ')||') x(place,piece,unit,outs,moved)
    WHERE x.place IS NOT NULL GROUP BY 1' USING t,e,c,of_item,own,away,r; END $$;

-- One unit as its links say it now, by the link that names its place: its item, that place, its
-- out place, whether the item is followed by lot or serial number, and the unit's own number.
CREATE FUNCTION north_star_internal.unit_place_now(t uuid,e uuid,r uuid,c uuid,place_link text,of_unit uuid,
  OUT entity text,OUT item uuid,OUT place uuid,OUT out_place uuid,OUT followed boolean,OUT own text)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.inventory_stock_plan(t,e,r); op jsonb; tab text; number_column text; tracked text; BEGIN
  SELECT x INTO op FROM jsonb_array_elements(plan#>'{documentStock,operations}') x
    WHERE x#>>'{block,effect}'='transfer' AND x#>>'{block,roles,location}'=place_link LIMIT 1;
  IF op IS NULL THEN RETURN; END IF;
  entity:=op#>>'{block,header,entity}';
  SELECT v->>'physicalTableName',(SELECT k->>'physicalName' FROM jsonb_array_elements(v->'columns') k WHERE k->>'canonicalFieldId'=op#>>'{block,roles,trackingNumber}')
    INTO tab,number_column FROM jsonb_array_elements(plan->'entities') v WHERE v->>'entityId'=entity;
  EXECUTE format('SELECT u.%I,u.%I,u.%I,%s FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.record_id)=($1,$2,$3,$4)',
      (SELECT v#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(plan->'relations') v WHERE v->>'relationId'=op#>>'{block,roles,item}'),
      (SELECT v#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(plan->'relations') v WHERE v->>'relationId'=place_link),
      (SELECT v#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(plan->'relations') v WHERE v->>'relationId'=op#>>'{block,roles,outLocation}'),
      CASE WHEN number_column IS NULL THEN 'NULL::text' ELSE format('north_star_internal.stock_number_key(u.%I::text)',number_column) END,tab)
    INTO item,place,out_place,own USING t,e,c,of_unit;
  SELECT format('SELECT i.%I::text FROM north_star_module.%I i WHERE (i.tenant_id,i.environment_id,i.record_id)=($1,$2,$3)',k->>'physicalName',v->>'physicalTableName')
    INTO tracked FROM jsonb_array_elements(plan->'entities') v,jsonb_array_elements(v->'columns') k
    WHERE v->>'entityId'=(SELECT x->>'targetEntityId' FROM jsonb_array_elements(plan->'relations') x WHERE x->>'relationId'=op#>>'{block,roles,item}')
      AND k->>'canonicalFieldId' LIKE '%:field.item\_tracking' LIMIT 1;
  IF tracked IS NOT NULL THEN EXECUTE tracked INTO tracked USING t,e,item; END IF;
  -- How the item is followed says it, never the field: that one is the unit's name when no other was chosen.
  followed:=coalesce(tracked LIKE '%:option.item\_tracking\_batch' OR tracked LIKE '%:option.item\_tracking\_unit',false);
  own:=CASE WHEN followed THEN coalesce(own,'') END; END $$;

-- What rests on the place a unit names now, or null. The one writer of a link asks it
-- (setRelationEffect), in the transaction of the write, with the stock keys of the item at both
-- places and then the unit's own row locked. It writes nothing.
CREATE FUNCTION north_star_internal.unit_place_rests(place_link text,c uuid,of_unit uuid,goes uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; u record; here record; there record; live record; BEGIN
  SELECT p.release_id INTO STRICT r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  u:=north_star_internal.unit_place_now(t,e,r,c,place_link,of_unit);
  IF u.entity IS NULL THEN RETURN NULL; END IF;
  IF goes=u.out_place THEN RETURN 'ownOut'; END IF;
  -- An empty place has nothing resting on it; the new one is asked all the same.
  IF u.place IS NOT NULL THEN
    SELECT bool_or(f.state='inUse') AS away,bool_or(f.state='confirmed' AND upper(f.occupied_interval)>north_star_internal.booking_now()
        OR f.state='hold' AND f.deadline>north_star_internal.booking_now()) AS booked INTO live
      FROM platform.booking_resources d JOIN platform.booking_commitments f ON f.resource_key=d.resource_key
      WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,u.entity,of_unit);
    IF live.away THEN RETURN 'out'; END IF;
    IF live.booked THEN RETURN 'booked'; END IF; END IF;
  IF u.item IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,NULL) s WHERE s.moves>0) THEN RETURN NULL; END IF;
  IF u.own='' THEN RETURN 'number'; END IF;
  SELECT s.pieces,s.units INTO here FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,u.own) s WHERE s.place=u.place;
  SELECT s.pieces,s.units INTO there FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,u.own) s WHERE s.place=goes;
  -- This unit is one of those that name the old place: with fewer pieces than units, one has left.
  IF u.place IS NOT NULL AND here.pieces>=here.units THEN RETURN 'stockHere'; END IF;
  IF goes IS NOT NULL AND coalesce(there.pieces,0)<coalesce(there.units,0)+1 THEN RETURN 'stockNotThere'; END IF;
  RETURN NULL; END $$;

-- Asked before a unit is handed over: whether its stock was moved and its place not yet put
-- right. Only where the owner lets the place change, and only for pieces that no serial number
-- tells apart: fewer of them stand at the place than units, and at another place, where nothing
-- is out, more than units. A piece that is only lost stops nothing.
CREATE FUNCTION north_star_internal.unit_place_moved(place_link text,c uuid,of_unit uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); r uuid; u record; BEGIN
  SELECT p.release_id INTO STRICT r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op#>>'{effect,kind}'='setRelationEffect' AND op->>'lifecycle'='active' AND op#>>'{effect,relationId}'=place_link) THEN RETURN false; END IF;
  u:=north_star_internal.unit_place_now(t,e,r,c,place_link,of_unit);
  IF u.entity IS NULL OR u.item IS NULL OR u.place IS NULL OR u.own='' THEN RETURN false; END IF;
  RETURN (SELECT coalesce(bool_or(s.place=u.place AND s.pieces<s.units),false) AND coalesce(bool_or(s.place<>u.place AND NOT s.goes_out AND s.pieces>s.units),false)
    FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,u.own) s); END $$;
REVOKE ALL ON FUNCTION north_star_internal.unit_place_counts(uuid,uuid,uuid,uuid,uuid,text),north_star_internal.unit_place_now(uuid,uuid,uuid,uuid,text,uuid),
  north_star_internal.unit_place_rests(text,uuid,uuid,uuid),north_star_internal.unit_place_moved(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.unit_place_rests(text,uuid,uuid,uuid),north_star_internal.unit_place_moved(text,uuid,uuid) TO north_star_module_runtime;

-- Closed for a signed-in owner until its own review: the last texts whole (0345), each with one more part.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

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
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
