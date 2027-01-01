-- CHANGE-COUNT-5. A direct hold placed by a move of a record. The two
-- IDs on a supplied reservation say nothing about the type that held it.
-- The governed writer records both the reservation creation and the move
-- of the typed record in that command (0070, 0075). Use that evidence.
-- No customer operation, permission, change of state or stock adjustment.
CREATE FUNCTION north_star_internal.change_reserved_work(
  t uuid,e uuid,co uuid,released uuid,generation bigint,
  what text,host text,line text,take_op text
) RETURNS bigint LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  storage jsonb; operations jsonb; master jsonb; known boolean; binding jsonb; owner jsonb;
  ns text; holds text; balances text; kind text; names jsonb:='{}'; place jsonb;
  order_key text; at_place text; endpoint record; many bigint; BEGIN
  IF what<>'reserved' OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,generation))
    OR pg_catalog.row_security_active('platform.record_creation_occurrences'::regclass)
    OR pg_catalog.row_security_active('platform.trust_business_change_documents'::regclass)
  THEN RETURN NULL; END IF;
  storage:=north_star_internal.booking_projection(t,e,released,'storageTargetPayload');
  SELECT h INTO STRICT master FROM jsonb_array_elements(storage->'entities') h WHERE h ? 'legalEntityMaster';
  master:=north_star_internal.change_count_place(storage,master->>'entityId',true);
  IF master IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I c'
      ' WHERE (c.tenant_id,c.environment_id,c.record_id)=($1,$2,$3) AND c.archived_at IS NULL AND c.%I=$4)',
    master->>'physicalTableName',master#>>'{legalEntityMaster,fieldColumns,status}') INTO known
    USING t,e,co,master#>>'{legalEntityMaster,activeStatusValue}';
  IF NOT known THEN RETURN NULL; END IF;

  operations:=north_star_internal.booking_projection(t,e,released,'operationCatalogPayload')->'operations';
  SELECT op->'lineStock' INTO STRICT binding FROM jsonb_array_elements(operations) op
   WHERE op->>'lifecycle'='active' AND op->>'operationId'=take_op;
  owner:=binding->'host';
  IF (binding->>'bindingVersion'='lineStock/v1' AND owner->>'entity'=host AND owner->>'lineEntity'=line
    AND owner#>>'{location,on}' IN ('header','line') AND jsonb_array_length(owner#>'{hold,placeMoves}')>0
    AND (SELECT count(*) FROM jsonb_array_elements(operations) op WHERE op->>'lifecycle'='active'
           AND op#>>'{lineStock,host,entity}'=host)=1
    AND NOT (owner ?| ARRAY['sets','orderedOn'])) IS NOT TRUE THEN RETURN NULL; END IF;
  -- The supplied reservation and balance share the namespace. Its order
  -- link, if present, is used for sales shipments, never for this move.
  SELECT h->>'entityId' INTO STRICT holds FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' LIKE '%:entity.reservation';
  SELECT h->>'entityId' INTO STRICT balances FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' LIKE '%:entity.reservation\_balance';
  ns:=split_part(holds,':',1);
  IF balances<>ns||':entity.reservation_balance' OR
    (SELECT count(DISTINCT id) FROM unnest(ARRAY[host,line,holds,balances]) id)<>4
  THEN RETURN NULL; END IF;
  FOREACH kind IN ARRAY ARRAY[host,line,holds,balances] LOOP
    place:=north_star_internal.change_count_place(storage,kind,false);
    IF place IS NULL THEN RETURN NULL; END IF;
    names:=names||jsonb_build_object(kind,north_star_internal.open_item_credit_names(storage,kind)); END LOOP;
  FOR endpoint IN SELECT * FROM (VALUES
      (line,owner->>'lines',host,'parentScopedChild'),
      (line,owner->>'item',ns||':entity.item','reference'),
      (CASE WHEN owner#>>'{location,on}'='line' THEN line ELSE host END,owner#>>'{location,relation}',ns||':entity.location','reference'),
      (balances,ns||':relation.reservation_balance_reservation',holds,'reference')
    ) AS links(source_id,link,target_id,ownership) LOOP
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(storage->'relations') r
      WHERE (r->>'sourceEntityId',r->>'relationId',r->>'targetEntityId',r->>'ownership')=
        (endpoint.source_id,endpoint.link,endpoint.target_id,endpoint.ownership))
    THEN RETURN NULL; END IF; END LOOP;
  order_key:=names#>>ARRAY[holds,'at',ns||':relation.reservation_order_line'];
  IF order_key IS NOT NULL AND NOT EXISTS (SELECT FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'sourceEntityId'=holds AND r->>'relationId'=ns||':relation.reservation_order_line'
      AND r->>'targetEntityId'=ns||':entity.sales_order_line' AND r->>'ownership'='reference')
  THEN RETURN NULL; END IF;
  at_place:=CASE WHEN owner#>>'{location,on}'='line' THEN
    format('l.%I',names#>>ARRAY[line,'at',owner#>>'{location,relation}'])
    ELSE format('h.%I',names#>>ARRAY[host,'at',owner#>>'{location,relation}']) END;

  -- Ordinary line holds shrink in place, staying active. Only shipments
  -- use a reservation up in part. A released hold must have zero left.
  -- An unmatched positive balance or an unsupported live hold proves no
  -- count. A missing or duplicate witness never disappears in a join.
  EXECUTE format($work$
    WITH reservations AS (
      SELECT r.record_id AS id,r.archived_at,r.%1$I AS state,r.%2$I AS held,r.%3$I AS held_line,
             r.%4$I AS item,r.%5$I AS location,r.%6$I AS unit,r.%7$I AS qty,%8$s AS order_line
        FROM north_star_module.%9$I r
       WHERE (r.tenant_id,r.environment_id,r.legal_entity_id)=($1,$2,$3)
    ), amounts AS (
      SELECT b.%10$I AS id,b.%11$I AS remaining,b.%12$I AS unit
        FROM north_star_module.%13$I b
       WHERE (b.tenant_id,b.environment_id,b.legal_entity_id)=($1,$2,$3) AND b.archived_at IS NULL
    ), live AS MATERIALIZED (
      SELECT r.id,r.held,r.held_line,r.item,r.location,
             r.archived_at IS NULL AND r.state=$4 AND r.order_line IS NULL
             AND r.qty>0 AND r.qty=b.remaining AND r.unit=b.unit AS intact
        FROM reservations r FULL JOIN amounts b ON b.id=r.id
       WHERE (r.order_line IS NULL OR r.held IS NOT NULL OR r.held_line IS NOT NULL)
         AND (r.state IS DISTINCT FROM $5 OR b.remaining IS DISTINCT FROM 0)
    ), witnessed AS MATERIALIZED (
      SELECT a.*,d.record_type,c.action_id,d.release_id,m.occurrence_id
        FROM live a
        LEFT JOIN platform.record_creation_occurrences c
          ON (c.tenant_id,c.environment_id,c.company_id,c.kind,c.record_type,c.record_id)=($1,$2,$3,'created',$6,a.id)
        LEFT JOIN platform.trust_business_change_documents d
          ON (d.tenant_id,d.environment_id,d.writer_xid,d.request_id,d.action_id)=($1,$2,c.writer_xid,c.request_id,c.action_id)
         AND d.record_id=a.held AND d.invocation_outcome='SUCCEEDED'
        LEFT JOIN platform.record_creation_occurrences m
          ON (m.tenant_id,m.environment_id,m.company_id,m.writer_xid,m.request_id,m.action_id)=($1,$2,$3,c.writer_xid,c.request_id,c.action_id)
         AND m.kind='transitioned' AND m.record_type=d.record_type AND m.record_id::text=d.record_id
    ), routes AS MATERIALIZED (
      SELECT p.release_id,s.host FROM (SELECT DISTINCT release_id FROM witnessed WHERE release_id IS NOT NULL) p
       CROSS JOIN LATERAL north_star_internal.line_stock_hosts($1,$2,p.release_id) s(host)
    )
    SELECT CASE WHEN count(*)<>count(DISTINCT w.id) OR bool_or((
      w.intact AND w.occurrence_id IS NOT NULL AND (p.host#>'{hold,placeMoves}') ? w.action_id
      AND NOT (p.host ?| ARRAY['sets','orderedOn'])
      AND (w.record_type<>$7 OR (
        p.host->>'lineEntity'=$8 AND p.host->>'lines'=$9->>'lines'
        AND p.host->>'item'=$9->>'item' AND p.host->'location'=$9->'location'
        AND h.record_id IS NOT NULL AND h.archived_at IS NULL AND l.archived_at IS NULL
        AND l.%14$I=h.record_id AND l.%15$I::text=w.item AND %16$s::text=w.location
      ))) IS NOT TRUE) THEN NULL ELSE count(*) FILTER (WHERE w.record_type=$7) END
      FROM witnessed w LEFT JOIN routes p ON p.release_id=w.release_id AND p.host->>'entity'=w.record_type
      LEFT JOIN north_star_module.%17$I h ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,w.held::uuid)
      LEFT JOIN north_star_module.%18$I l ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.record_id)=($1,$2,$3,w.held_line::uuid)
  $work$,
    names#>>ARRAY[holds,'at',ns||':field.reservation_state'],
    names#>>ARRAY[holds,'at',ns||':field.reservation_held_for_record'],
    names#>>ARRAY[holds,'at',ns||':field.reservation_held_for_line'],
    names#>>ARRAY[holds,'at',ns||':field.reservation_item_id'],
    names#>>ARRAY[holds,'at',ns||':field.reservation_location_id'],
    names#>>ARRAY[holds,'at',ns||':field.reservation_unit_id'],
    names#>>ARRAY[holds,'at',ns||':field.reservation_quantity'],
    CASE WHEN order_key IS NULL THEN 'NULL::uuid' ELSE format('r.%I',order_key) END,
    names#>>ARRAY[holds,'table'],
    names#>>ARRAY[balances,'at',ns||':relation.reservation_balance_reservation'],
    names#>>ARRAY[balances,'at',ns||':field.reservation_balance_remaining_quantity'],
    names#>>ARRAY[balances,'at',ns||':field.reservation_balance_unit_id'],
    names#>>ARRAY[balances,'table'],names#>>ARRAY[line,'at',owner->>'lines'],
    names#>>ARRAY[line,'at',owner->>'item'],at_place,names#>>ARRAY[host,'table'],names#>>ARRAY[line,'table'])
    INTO many USING t,e,co,ns||':option.reservation_state_active',ns||':option.reservation_state_released',
      holds,host,line,owner;
  RETURN many;
EXCEPTION WHEN no_data_found OR too_many_rows OR cardinality_violation OR data_exception
    OR undefined_column OR undefined_table OR insufficient_privilege THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_reserved_work(uuid,uuid,uuid,uuid,bigint,text,text,text,text) FROM PUBLIC;
