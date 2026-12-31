-- COUNT-SPEED-1: a long document in the books holds its stock for seconds. The check of each movement
-- unpacked the whole design of the release for four column names, up to three times a movement, and the
-- three functions that finish a posting copied the whole document once for each of its lines.
-- No grant, no new check, none taken away: the texts are the live ones (0413) with these lines changed.

-- The columns that a release keeps its movements in, by table.
CREATE FUNCTION north_star_internal.stock_moved_columns(released uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_object_agg(ent->>'physicalTableName',jsonb_build_object('quantity',north_star_internal.stock_quantity_column(ent),
      'item',ent#>>'{factStorage,fieldColumns,itemId}','unit',ent#>>'{factStorage,fieldColumns,unitId}',
      'location',ent#>>'{factStorage,fieldColumns,locationId}'))
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') ent WHERE ent ? 'factStorage'
$$;

-- Written once a posting, by the database, beside the row that says the posting is under way. No login can
-- write either table, so nobody can tell the check another column; a setting of the session anybody could.
ALTER TABLE platform.inventory_legacy_posts ADD COLUMN moved jsonb;
ALTER TABLE platform.stock_accounting_obligations ADD COLUMN moved jsonb;
CREATE FUNCTION north_star_internal.stock_moved_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE released uuid; confirmed boolean:=true; BEGIN
  IF TG_TABLE_NAME='inventory_legacy_posts' THEN
    SELECT a.release_id INTO released FROM platform.inventory_legacy_grants a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.grant_id);
  ELSE
    confirmed:=NEW.document_grant IS NOT NULL;
    SELECT a.release_id INTO released FROM platform.inventory_document_grants a WHERE a.grant_id=NEW.document_grant
      AND (a.tenant_id,a.environment_id,a.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id); END IF;
  -- Always from the release of the yes behind the row, whatever the row said. A posting of the older
  -- kind has its own row beside its obligation, which then names no yes and says nothing here.
  NEW.moved:=CASE WHEN released IS NOT NULL THEN north_star_internal.stock_moved_columns(released) END;
  IF confirmed AND (NEW.moved IS NULL OR EXISTS (
      SELECT FROM jsonb_each(NEW.moved) tab CROSS JOIN LATERAL jsonb_each(tab.value) name WHERE name.value='null'::jsonb))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER moved_columns BEFORE INSERT ON platform.inventory_legacy_posts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_moved_kept();
CREATE TRIGGER moved_columns BEFORE INSERT ON platform.stock_accounting_obligations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_moved_kept();
CREATE INDEX inventory_legacy_posts_written ON platform.inventory_legacy_posts (written_xact);
REVOKE ALL ON FUNCTION north_star_internal.stock_moved_columns(uuid),north_star_internal.stock_moved_kept() FROM PUBLIC;

-- 0413 whole, with the columns read from there.
CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id;
  fact jsonb:=to_jsonb(NEW); root regclass:=coalesce(pg_partition_root(TG_RELID),TG_RELID); BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING(tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
      CROSS JOIN LATERAL jsonb_each(b.moved) ent
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND b.document_grant=a.grant_id AND b.document_xact=pg_current_xact_id()
        AND a.consumed_at IS NOT NULL AND a.operation_id=m.operation_id
        AND to_regclass(format('north_star_module.%I',ent.key))=root
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id) = (
          (fact->>(ent.value->>'quantity'))::numeric,
          (fact->>(ent.value->>'item'))::uuid,
          fact->>(ent.value->>'unit'),
          (fact->>(ent.value->>'location'))::uuid)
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
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_each(p.moved) ent
      WHERE ent.key=p.movement_table
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (fact->>(ent.value->>'quantity'))::numeric,
          (fact->>(ent.value->>'item'))::uuid,
          fact->>(ent.value->>'unit'),
          (fact->>(ent.value->>'location'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=root
        AND p.written_xact=pg_current_xact_id()
        AND ((m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND o.disposition='neutralTransfer')
          OR (m.effect IN ('receipt','shipment','count','correction','adjustment') AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    -- A line that moves nothing has no fact. Its posting is under way in this very transaction, under the live
    -- release, so its columns say it; a movement that no posting brought is asked by the release below, as ever.
    AND NOT EXISTS (SELECT FROM platform.inventory_legacy_posts p CROSS JOIN LATERAL jsonb_each(p.moved) ent
      WHERE p.written_xact=pg_current_xact_id() AND (p.tenant_id,p.environment_id,p.company_id)=(t,e,c)
        AND ent.key=p.movement_table AND to_regclass(format('north_star_module.%I',ent.key))=root
        AND (fact->>(ent.value->>'quantity'))::numeric=0)
    AND NOT EXISTS (SELECT FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE (p.tenant_id,p.environment_id)=(t,e) AND ent ? 'factStorage'
        AND to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))=root
        AND (fact->>north_star_internal.stock_quantity_column(ent))::numeric=0)
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.booking_stock_keep(fact,root);
  RETURN NULL; END $function$;

-- 0413 whole, with the lines taken out of the document once.
CREATE OR REPLACE FUNCTION platform.stock_finish_difference(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; storage jsonb; ent jsonb; cols jsonb; row_image jsonb; image jsonb; lines jsonb; taken text[]:='{}'; line jsonb; source_key text;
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
  PERFORM north_star_internal.stock_check_fresh(a.company_id,CASE WHEN image->'opening'='true'::jsonb THEN 'opening' ELSE image->>'effect' END,g);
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
  cols:=(ent#>'{factStorage,fieldColumns}')||jsonb_build_object('quantityDelta',north_star_internal.stock_quantity_column(ent));
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',capability,g,inv);
  -- Taken out of the document once: it is as long as its lines are many.
  lines:=image->'lines'; image:=image-'lines';
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=lines->source_key;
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
    taken:=array_append(taken,source_key);
    n:=n+1; END LOOP;
  -- Each line has one movement: none twice, none without.
  IF n=0 OR n<>(SELECT count(DISTINCT k) FROM unnest(taken) k) OR n<>(SELECT count(*) FROM jsonb_object_keys(lines)) THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.stock_book_difference(a,tx,shown); END $$;

-- The same.
CREATE OR REPLACE FUNCTION platform.stock_finish_legacy(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; route jsonb; storage jsonb; ent jsonb; cols jsonb; row_image jsonb;
  header_table text; source_live boolean; image jsonb; lines jsonb; taken text[]:='{}'; line jsonb; source_key text; effect text; n integer:=0; enrolled boolean;
  valued boolean; costs jsonb:='{}'; priced uuid[]:='{}'; prices jsonb[]:='{}'; movement uuid; line_table text; stored jsonb; cost_columns jsonb; BEGIN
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
  cols:=(ent#>'{factStorage,fieldColumns}')||jsonb_build_object('quantityDelta',north_star_internal.stock_quantity_column(ent));
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',route#>>'{effect,capability,targetId}',g,inv);
  -- Taken out of the document once: it is as long as its lines are many.
  lines:=image->'lines'; image:=image-'lines';
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=lines->source_key;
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
      priced:=array_append(priced,movement); prices:=array_append(prices,jsonb_build_object('unitCost',line->>'unitCost','currency',line->>'currency')); END IF;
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
    taken:=array_append(taken,source_key);
    n:=n+1; END LOOP;
  -- Each line has one movement: none twice, none without.
  IF n=0 OR n<>(SELECT count(DISTINCT k) FROM unnest(taken) k) OR n<>(SELECT count(*) FROM jsonb_object_keys(lines)) THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT coalesce(jsonb_object_agg(k,v),'{}') INTO costs FROM unnest(priced,prices) x(k,v);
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

-- 0384 whole, the same.
CREATE OR REPLACE FUNCTION platform.stock_finish_company_move(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; x platform.stock_company_moves; ent jsonb; cols jsonb; header_table text; image jsonb; lines jsonb; wanted jsonb; taken text[]:='{}'; c uuid; sign integer; live boolean;
  capability text:=current_setting('north_star.creation_action',true); row_image jsonb; line jsonb; want jsonb; n integer:=0; digits smallint; whole numeric; cur text;
  instant timestamptz; day date; pair platform.ledger_intercompany_accounts; asset uuid; total bigint; pairs bigint; ids uuid[]; legs jsonb; prov jsonb; entry uuid;
  source platform.stock_accounting_outcomes; before uuid; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=(t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed; c:=a.company_id; instant:=(image->>'effectiveAt')::timestamptz;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e) OR image->>'effect' IS DISTINCT FROM 'adjustment'
    OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR image->>'companyMove' IS NULL
    OR north_star_internal.stock_company_move_right(a.release_id,a.fence,image->>'policyVersion',a.operation_id,image->>'entity',c) IS NOT TRUE
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id AND op#>>'{effect,capability,targetId}'=capability)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  PERFORM north_star_internal.stock_check_company_move(c,(image->>'companyMove')::uuid,tx,g);
  SELECT * INTO STRICT x FROM platform.stock_company_moves v WHERE (v.tenant_id,v.environment_id,v.move_id)=(t,e,(image->>'companyMove')::uuid);
  IF NOT x.in_books THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  sign:=CASE WHEN c=x.from_company_id THEN -1 ELSE 1 END; cur:=x.currency_code;
  IF instant IS DISTINCT FROM x.effective_at THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  IF c=greatest(x.from_company_id,x.to_company_id) THEN PERFORM north_star_internal.stock_company_move_second(x.move_id,c); END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target')->'entities') v
    WHERE v ? 'factStorage';
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v->>'entityId'=image->>'entity';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO live USING t,e,c,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,c,tx,ent->>'physicalTableName',capability,g,inv);
  -- Taken out of the document once: it is as long as its lines are many.
  lines:=image->'lines'; image:=image-'lines';
  SELECT jsonb_object_agg(l->>'line',l) INTO wanted FROM jsonb_array_elements(x.lines) l;
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND %I=$4',
      ent->>'physicalTableName',image->>'transactionColumn') USING t,e,c,tx LOOP
    line:=lines->(row_image->>(cols->>'sourceLine'));
    want:=wanted->(row_image->>(cols->>'sourceLine'));
    IF line IS NULL OR want IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,row_image->>(cols->>'postingRole'),
       row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),(row_image->>(cols->>'quantityDelta'))::numeric,
       (row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',line->>'unit',(line->>'quantity')::numeric,
       instant,line->>'transactionLine',line->>'reversal')
      OR (line->>'item',line->>'unit',line->>'location',(line->>'quantity')::numeric,line->>'record',line->>'reversal') IS DISTINCT FROM
        (want->>'item',want->>'unit',want->>CASE WHEN sign<0 THEN 'from' ELSE 'to' END,sign*(want->>'quantity')::numeric,
         want->>CASE WHEN sign<0 THEN 'fromLine' ELSE 'toLine' END,want->>CASE WHEN sign<0 THEN 'fromMovement' ELSE 'toMovement' END)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,unvalued_quantity_delta)
    VALUES(t,e,c,(row_image->>'record_id')::uuid,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,'adjustment','complete',(line->>'item')::uuid,(line->>'location')::uuid,
      line->>'unit',(line->>'quantity')::numeric,instant,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex'),'{"n":"0","d":"1"}'::jsonb);
    taken:=array_append(taken,row_image->>(cols->>'sourceLine')); n:=n+1; END LOOP;
  -- Each line has one movement: none twice, none without.
  IF n<>jsonb_array_length(x.lines) OR n<>(SELECT count(DISTINCT k) FROM unnest(taken) k) OR n<>(SELECT count(*) FROM jsonb_object_keys(lines)) THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT minor_unit INTO STRICT digits FROM platform.ledger_currencies WHERE currency_code=cur; whole:=('1'||repeat('0',digits))::numeric;
  IF x.undoes IS NOT NULL THEN
    -- The exact opposite of what the first half was worth here.
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),
        k.unit_cost,jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) i
        CROSS JOIN LATERAL north_star_internal.stock_cost_pool(c,i.item_id) p WHERE p.units<0 OR p.minor<0 OR (p.units=0 AND p.minor<>0))
      THEN RAISE EXCEPTION 'companyMove.leftSince: %',x.lines#>>'{0,line}'; END IF;
    SELECT o.* INTO STRICT source FROM platform.stock_company_moves w JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
        (t,e,c,CASE WHEN sign<0 THEN w.to_transaction_id ELSE w.from_transaction_id END) WHERE (w.tenant_id,w.environment_id,w.move_id)=(t,e,x.undoes);
    before:=source.entry_id;
  ELSIF sign<0 THEN
    IF north_star_internal.stock_ship_relief(t,e,c,tx) IS DISTINCT FROM cur THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  ELSE
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,cur,digits,v.minor,north_star_internal.stock_rational_of(m.quantity_delta),
        jsonb_build_object('n',div(v.minor*1000000000000000000,v.g)::text,'d',div(v.u*whole,v.g)::text),north_star_internal.stock_rational_of(v.minor/whole)
      FROM platform.inventory_movement_facts m JOIN jsonb_array_elements(x.lines) l ON (l->>'toLine')::uuid=m.source_line_id
        CROSS JOIN LATERAL (SELECT (l->>'minor')::numeric AS minor,trunc(m.quantity_delta*1000000000000000000) AS u,
          gcd((l->>'minor')::numeric*1000000000000000000,trunc(m.quantity_delta*1000000000000000000)*whole) AS g) v
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx); END IF;
  -- To the cent, line by line, on this side as in the row; the other side is held to the same row.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN jsonb_array_elements(x.lines) l ON (l->>CASE WHEN sign<0 THEN 'fromLine' ELSE 'toLine' END)::uuid=m.source_line_id
      LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (k.currency,k.minor_delta) IS DISTINCT FROM (cur,sign*(l->>'minor')::numeric))
    THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT sum(k.minor_delta),count(*) FILTER (WHERE k.minor_delta<>0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,pairs,ids
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF total IS DISTINCT FROM sign*x.amount_minor THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF pairs=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  SELECT * INTO STRICT pair FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id,d.counterparty_company_id)=
    (t,e,c,CASE WHEN sign<0 THEN x.to_company_id ELSE x.from_company_id END);
  SELECT b.asset_account INTO STRICT asset FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c);
  day:=north_star_internal.ledger_business_day(c,instant);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',(a.reviewed->>'revision')::bigint+1,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN x.undoes IS NULL THEN 'stock.companyMove' ELSE 'stock.companyMoveMirror' END);
  IF before IS NULL THEN
    -- Two lines for each movement, the debit first: owed by the other company against stock, or stock against owed to it.
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',asset,'roleId','northstar.ledger:role.inventory_asset','side',CASE WHEN sign<0 THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',CASE WHEN sign<0 THEN pair.due_from_account_id ELSE pair.due_to_account_id END,
          'roleId',CASE WHEN sign<0 THEN 'northstar.ledger:role.other_current_asset' ELSE 'northstar.ledger:role.other_current_liability' END,
          'side',CASE WHEN sign<0 THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount)
        ORDER BY l.line_number) INTO legs FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,before,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,a.release_id,before,north_star_internal.ledger_entry_digest(c,'posting',cur,day,legs,prov));
  entry:=north_star_internal.ledger_write_entry(a.release_id,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN before IS NULL THEN legs END,prov,before);
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,entry_id,mirror_of,movement_ids)
    VALUES(t,e,c,tx,'posted',cur,total,entry,source.transaction_id,ids); END $$;
