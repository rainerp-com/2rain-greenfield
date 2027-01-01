-- CHANGE-COUNT-3. Count original lines which still have something out.
-- This is only a count of confirmed Takes. Unconfirmed work and live holds
-- need their own answers. Bare reservation IDs do not prove a line type.
-- No customer operation or login can call this proof.
CREATE FUNCTION north_star_internal.change_stock_work(
  t uuid, e uuid, co uuid, released uuid, generation bigint,
  what text, host text, line text, take_op text
) RETURNS bigint LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  storage jsonb; operations jsonb; master jsonb; known boolean;
  take_action jsonb; binding jsonb; issue jsonb; put_back jsonb;
  slip text; entry text; receipt text; returned_line text;
  types text[]; kind text; place jsonb; names jsonb:='{}'; endpoint record;
  doc jsonb; draft text; discarded text; stages text[]; going text[]; coming text[];
  details text; many bigint; BEGIN
  IF what<>'taken' OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,generation))
    OR pg_catalog.row_security_active('platform.inventory_movement_facts'::regclass)
  THEN RETURN NULL; END IF;
  storage:=north_star_internal.booking_projection(t,e,released,'storageTargetPayload');
  operations:=north_star_internal.booking_projection(t,e,released,'operationCatalogPayload')->'operations';
  SELECT h INTO STRICT master FROM jsonb_array_elements(storage->'entities') h WHERE h ? 'legalEntityMaster';
  master:=north_star_internal.change_count_place(storage,master->>'entityId',true);
  IF master IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I c'
      ' WHERE (c.tenant_id,c.environment_id,c.record_id) = ($1,$2,$3) AND c.archived_at IS NULL AND c.%I=$4)',
    master->>'physicalTableName',master#>>'{legalEntityMaster,fieldColumns,status}') INTO known
    USING t,e,co,master#>>'{legalEntityMaster,activeStatusValue}';
  IF NOT known THEN RETURN NULL; END IF;

  -- The active Take owns both operations and the exact host and line pair.
  -- A set may have another item owner. Do not treat it as an ordinary line.
  SELECT op INTO STRICT take_action FROM jsonb_array_elements(operations) op
    WHERE op->>'lifecycle'='active' AND op->>'operationId'=take_op;
  binding:=take_action->'lineStock';
  IF (binding->>'bindingVersion'='lineStock/v1' AND binding#>>'{host,entity}'=host
    AND binding#>>'{host,lineEntity}'=line AND NOT (binding->'host' ? 'sets'))
  IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT op->'documentPosting' INTO STRICT issue FROM jsonb_array_elements(operations) op
    WHERE op->>'lifecycle'='active' AND op->>'operationId'=binding#>>'{slip,issueOperation}';
  SELECT op->'documentPosting' INTO STRICT put_back FROM jsonb_array_elements(operations) op
    WHERE op->>'lifecycle'='active' AND op->>'operationId'=binding#>>'{return,returnOperation}';
  IF (issue->>'effect'='issue' AND put_back->>'effect'='return'
    AND issue#>>'{roles,costObject}'=binding#>>'{slip,host}'
    AND issue->>'bindingVersion' IN ('documentStock/v1','documentStock/v2','documentStock/v3')
    AND put_back->>'bindingVersion' IN ('documentStock/v2','documentStock/v3','documentStock/v7')
    AND put_back->>'issueOperation'=binding#>>'{slip,issueOperation}'
    AND (put_back->>'bindingVersion'='documentStock/v7')=(put_back ? 'lines'))
  IS NOT TRUE THEN RETURN NULL; END IF;
  slip:=issue#>>'{header,entity}'; receipt:=put_back#>>'{header,entity}';
  SELECT r->>'sourceEntityId' INTO STRICT entry FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=issue#>>'{lines,relation}' AND r->>'targetEntityId'=slip;
  types:=ARRAY[host,line,slip,entry,receipt];
  IF put_back ? 'lines' THEN
    returned_line:=put_back#>>'{lines,entity}';
    types:=array_append(types,returned_line); END IF;
  IF (SELECT count(DISTINCT id) FROM unnest(types) id)<>cardinality(types)
  THEN RETURN NULL; END IF;
  FOREACH kind IN ARRAY types LOOP
    place:=north_star_internal.change_count_place(storage,kind,false);
    IF place IS NULL THEN RETURN NULL; END IF;
    names:=names || jsonb_build_object(kind,north_star_internal.open_item_credit_names(storage,kind)); END LOOP;

  -- All joins follow typed links. In particular the reference on a return
  -- line must name this issue's line type, not just a matching UUID.
  FOR endpoint IN SELECT * FROM (VALUES
      (line,binding#>>'{host,lines}',host),
      (slip,binding#>>'{slip,host}',host),
      (entry,binding#>>'{slip,hostLine}',line),
      (receipt,binding#>>'{return,host}',host),
      (receipt,put_back#>>'{roles,originalIssue}',slip),
      (returned_line,put_back#>>'{lines,relation}',receipt),
      (returned_line,put_back#>>'{lines,originalLine}',entry)
    ) AS need(src,link,dest) WHERE src IS NOT NULL LOOP
    IF NOT EXISTS (SELECT FROM jsonb_array_elements(storage->'relations') r
       WHERE (r->>'sourceEntityId',r->>'relationId',r->>'targetEntityId')
         =(endpoint.src,endpoint.link,endpoint.dest)) THEN RETURN NULL; END IF; END LOOP;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(storage->'relations') a
     JOIN jsonb_array_elements(storage->'relations') b ON a->>'targetEntityId'=b->>'targetEntityId'
     WHERE a->>'sourceEntityId'=line AND a->>'relationId'=binding#>>'{host,item}'
       AND b->>'sourceEntityId'=entry AND b->>'relationId'=issue#>>'{roles,item}')
  THEN RETURN NULL; END IF;

  -- As in lineStockMachines, a draft moves to the posting's starting
  -- state, and Take may discard it there. An unknown state is not zero.
  FOREACH doc IN ARRAY ARRAY[issue,put_back] LOOP
    SELECT DISTINCT m->>'fromStateId' INTO STRICT draft FROM jsonb_array_elements(operations) op
      CROSS JOIN LATERAL jsonb_array_elements(op#>'{effect,moves}') m
      WHERE op->>'lifecycle'='active' AND (doc=put_back OR op->>'operationId'=take_op)
        AND m->>'entityId'=doc#>>'{header,entity}' AND m->>'stateFieldId'=doc#>>'{state,field}'
        AND m->>'toStateId'=doc#>>'{state,from}';
    SELECT m->>'toStateId' INTO STRICT discarded FROM jsonb_array_elements(take_action#>'{effect,moves}') m
      WHERE m->>'entityId'=doc#>>'{header,entity}' AND m->>'stateFieldId'=doc#>>'{state,field}'
        AND m->>'fromStateId'=doc#>>'{state,from}';
    stages:=ARRAY[doc#>>'{state,to}',doc#>>'{state,from}',draft,discarded];
    IF (SELECT count(DISTINCT id) FROM unnest(stages) id)<>4 THEN RETURN NULL; END IF;
    IF doc=issue THEN going:=stages; ELSE coming:=stages; END IF; END LOOP;

  -- A return with no lines brings back all that is still out on its own
  -- slip. A return with lines brings back only the quantities it names.
  -- Keep the two cases separate so that part followed by whole is counted
  -- once, and a return on a second slip cannot close the first.
  details:='SELECT NULL::uuid AS id, NULL::uuid AS receipt, NULL::uuid AS original,
                   NULL::numeric AS qty, false AS archived WHERE false';
  IF returned_line IS NOT NULL THEN
    details:=format('SELECT d.record_id AS id,d.%I AS receipt,d.%I AS original,
                        d.%I::numeric AS qty,d.archived_at IS NOT NULL AS archived
                      FROM north_star_module.%I d
                     WHERE (d.tenant_id,d.environment_id,d.legal_entity_id)=($1,$2,$3)',
      names#>>ARRAY[returned_line,'at',put_back#>>'{lines,relation}'],
      names#>>ARRAY[returned_line,'at',put_back#>>'{lines,originalLine}'],
      names#>>ARRAY[returned_line,'at',put_back#>>'{lines,quantity}'],
      names#>>ARRAY[returned_line,'table']); END IF;

  -- Each source is restricted to the same company before any row is
  -- matched by ID. Require an intact chain even for a fully returned slip.
  EXECUTE format($work$
    WITH slips AS (
      SELECT s.record_id AS id,s.%1$I AS host,s.%2$I AS step,s.archived_at IS NOT NULL AS archived
        FROM north_star_module.%3$I s
       WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)=($1,$2,$3)
    ), entries AS (
      SELECT l.record_id AS id,l.%4$I AS slip,l.%5$I AS demand,l.%6$I AS item,
             l.%7$I::numeric AS qty,l.archived_at IS NOT NULL AS archived
        FROM north_star_module.%8$I l
       WHERE (l.tenant_id,l.environment_id,l.legal_entity_id)=($1,$2,$3)
    ), backs AS (
      SELECT b.record_id AS id,b.%9$I AS host,b.%10$I AS slip,b.%11$I AS step,b.archived_at IS NOT NULL AS archived
        FROM north_star_module.%12$I b
       WHERE (b.tenant_id,b.environment_id,b.legal_entity_id)=($1,$2,$3)
    ), details AS (%13$s),
    taken AS (
      SELECT s.id AS slip,s.host,l.id,l.demand,l.item,l.qty,
        (NOT s.archived AND NOT l.archived AND h.record_id IS NOT NULL AND a.record_id IS NOT NULL
          AND l.qty>0 AND l.qty<'Infinity'::numeric) AS intact
        FROM slips s LEFT JOIN entries l ON l.slip=s.id
        LEFT JOIN north_star_module.%14$I h
          ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,s.host)
         AND h.archived_at IS NULL
        LEFT JOIN north_star_module.%15$I a
          ON (a.tenant_id,a.environment_id,a.legal_entity_id,a.record_id)=($1,$2,$3,l.demand)
         AND a.archived_at IS NULL AND a.%16$I=s.host AND a.%17$I=l.item
       WHERE s.step=($4::text[])[1]
    ), restored AS (
      SELECT b.id,b.slip,b.host,d.id AS detail,d.original,d.qty,
        (NOT b.archived AND s.id IS NOT NULL AND
          (d.id IS NULL OR (NOT d.archived AND l.id IS NOT NULL
            AND d.qty>0 AND d.qty<'Infinity'::numeric))) AS intact
        FROM backs b LEFT JOIN details d ON d.receipt=b.id
        LEFT JOIN slips s ON s.id=b.slip AND s.host=b.host AND s.step=($4::text[])[1]
        LEFT JOIN entries l ON l.id=d.original AND l.slip=b.slip
       WHERE b.step=($5::text[])[1]
    ), parts AS (
      SELECT original,sum(qty) AS qty FROM restored WHERE detail IS NOT NULL GROUP BY original
    ), whole AS (
      SELECT slip,count(*) AS times FROM restored WHERE detail IS NULL GROUP BY slip
    ), issued AS (
      SELECT i.movement_id,i.source_record_id AS slip,i.source_line_id AS original,i.item_id,
             i.operation_id,i.effect,i.source_line_entity_id,i.cost_object_entity_id,
             i.cost_object_record_id AS host,-i.quantity_delta AS qty
        FROM platform.inventory_movement_facts i
       WHERE (i.tenant_id,i.environment_id,i.company_id,i.source_entity_id)=($1,$2,$3,$6)
    ), reversed AS (
      SELECT m.source_record_id AS receipt,m.source_line_id AS original,
             m.quantity_delta AS qty,i.slip,
             (m.effect='return' AND m.source_entity_id=$8 AND m.operation_id=$11
               AND m.source_line_entity_id=$7 AND m.source_line_id=i.original
               AND m.cost_object_entity_id=$9 AND m.cost_object_record_id=i.host
               AND m.item_id=i.item_id AND m.quantity_delta>0) AS intact
        FROM platform.inventory_movement_facts m
        LEFT JOIN issued i ON i.movement_id=m.reversal_of_movement_id
       WHERE (m.tenant_id,m.environment_id,m.company_id)=($1,$2,$3)
         AND (m.source_entity_id=$8 OR i.movement_id IS NOT NULL)
    ), back_totals AS (
      SELECT original,sum(qty) AS qty FROM reversed GROUP BY original
    )
    SELECT CASE WHEN
      EXISTS (SELECT FROM slips WHERE (step=ANY($4::text[])) IS NOT TRUE)
      OR EXISTS (SELECT FROM backs WHERE (step=ANY($5::text[])) IS NOT TRUE)
      OR EXISTS (SELECT FROM entries l WHERE NOT l.archived AND NOT EXISTS (SELECT FROM slips s WHERE s.id=l.slip))
      OR EXISTS (SELECT FROM details d WHERE NOT d.archived AND NOT EXISTS (SELECT FROM backs b WHERE b.id=d.receipt))
      OR EXISTS (SELECT FROM restored WHERE intact IS NOT TRUE)
      OR EXISTS (SELECT FROM whole WHERE times>1)
      -- The posting records the issued line type on both sides. Reconcile
      -- in both directions. A missing document does not erase a movement.
      OR EXISTS (SELECT FROM taken a FULL JOIN issued i ON (i.slip,i.original)=(a.slip,a.id)
        WHERE a.id IS NULL OR i.movement_id IS NULL OR i.effect<>'issue' OR i.operation_id<>$10
           OR i.source_line_entity_id<>$7 OR i.item_id<>a.item OR i.qty<>a.qty
           OR (i.cost_object_entity_id,i.host) IS DISTINCT FROM ($9,a.host))
      OR EXISTS (SELECT FROM issued GROUP BY original HAVING count(*)<>1)
      OR EXISTS (SELECT FROM reversed m WHERE m.intact IS NOT TRUE OR NOT EXISTS (
          SELECT FROM restored r WHERE (r.id,r.slip)=(m.receipt,m.slip)
           AND (r.detail IS NULL OR (r.original,r.qty)=(m.original,m.qty))))
      OR EXISTS (SELECT FROM restored r WHERE NOT EXISTS (
          SELECT FROM reversed m WHERE (m.receipt,m.slip)=(r.id,r.slip)
           AND (r.detail IS NULL OR (r.original,r.qty)=(m.original,m.qty))))
      OR bool_or(t.intact IS NOT TRUE OR coalesce(p.qty,0)>t.qty
        OR coalesce(q.qty,0)<>CASE WHEN w.slip IS NOT NULL THEN t.qty ELSE coalesce(p.qty,0) END)
      THEN NULL ELSE count(DISTINCT t.demand) FILTER (WHERE w.slip IS NULL AND coalesce(p.qty,0)<t.qty) END
      FROM taken t LEFT JOIN parts p ON p.original=t.id LEFT JOIN whole w ON w.slip=t.slip
      LEFT JOIN back_totals q ON q.original=t.id
  $work$,
    names#>>ARRAY[slip,'at',binding#>>'{slip,host}'],
    names#>>ARRAY[slip,'at',issue#>>'{state,field}'],
    names#>>ARRAY[slip,'table'],
    names#>>ARRAY[entry,'at',issue#>>'{lines,relation}'],
    names#>>ARRAY[entry,'at',binding#>>'{slip,hostLine}'],
    names#>>ARRAY[entry,'at',issue#>>'{roles,item}'],
    names#>>ARRAY[entry,'at',issue#>>'{roles,quantity}'],
    names#>>ARRAY[entry,'table'],
    names#>>ARRAY[receipt,'at',binding#>>'{return,host}'],
    names#>>ARRAY[receipt,'at',put_back#>>'{roles,originalIssue}'],
    names#>>ARRAY[receipt,'at',put_back#>>'{state,field}'],
    names#>>ARRAY[receipt,'table'],details,
    names#>>ARRAY[host,'table'],names#>>ARRAY[line,'table'],
    names#>>ARRAY[line,'at',binding#>>'{host,lines}'],
    names#>>ARRAY[line,'at',binding#>>'{host,item}'])
    INTO many USING t,e,co,going,coming,slip,entry,receipt,host,
      binding#>>'{slip,issueOperation}',binding#>>'{return,returnOperation}';
  RETURN many;
EXCEPTION WHEN no_data_found OR too_many_rows OR cardinality_violation OR data_exception
    OR undefined_column OR undefined_table OR insufficient_privilege THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_stock_work(uuid,uuid,uuid,uuid,bigint,text,text,text,text) FROM PUBLIC;
