-- CHANGE-COUNT-2. A private reader of the current release. An unsupported
-- binding, missing storage or incomplete view of a table is not an empty
-- ledger. No permissions, release checks or business records change here.

-- A table must belong to the exact projected type with one immutable company
-- key. The one exception is the directory of companies itself.
CREATE FUNCTION north_star_internal.change_count_place(storage jsonb, wanted text, directory boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE place jsonb; BEGIN
  SELECT h INTO STRICT place FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId'=wanted;
  IF (place->>'lifecycle'='active' AND place->>'storageClass'='dedicatedTable'
      AND place#>>'{recordIdentity,column}'='record_id' AND place#>>'{archive,archivedAtColumn}'='archived_at'
      AND CASE WHEN directory THEN place ? 'legalEntityMaster'
           AND place#>'{primaryKey,columns}'='["tenant_id","environment_id","record_id"]'::jsonb
          ELSE place#>>'{legalEntity,column}'='legal_entity_id'
           AND place#>>'{legalEntity,immutableAfterCreate}'='true'
           AND place#>'{primaryKey,columns}'='["tenant_id","environment_id","legal_entity_id","record_id"]'::jsonb END
  ) IS NOT TRUE THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_class tbl JOIN pg_catalog.pg_namespace ns ON ns.oid=tbl.relnamespace
      WHERE ns.nspname='north_star_module' AND tbl.relname::text=place->>'physicalTableName' AND tbl.relkind='r'
        AND NOT pg_catalog.row_security_active(tbl.oid)) THEN RETURN NULL; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(place->'columns') c
              GROUP BY c->>'canonicalFieldId' HAVING count(*)<>1) OR EXISTS (
      SELECT FROM jsonb_array_elements(storage->'relations') r
       WHERE r->>'sourceEntityId'=wanted GROUP BY r->>'relationId' HAVING count(*)<>1)
  THEN RETURN NULL; END IF;
  RETURN place;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_count_place(jsonb,text,boolean) FROM PUBLIC;

-- An issued paper counts once when it still has a balance. An application
-- counts once until it is undone, even if it settled both papers in full.
-- The caller must name both endpoint types for an application, neither for
-- a paper. The two counts must never be added.
CREATE FUNCTION north_star_internal.change_open_work(
  t uuid, e uuid, co uuid, released uuid, generation bigint,
  what text, entity text, giving text, receiving text
) RETURNS bigint LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  operations jsonb; storage jsonb; master jsonb; known boolean; place jsonb; item jsonb;
  paper text; field text; names jsonb; states jsonb; many bigint;
  ends jsonb; application jsonb; moves jsonb; source jsonb; target jsonb;
  party jsonb; giving_party jsonb; from_names jsonb; to_names jsonb;
  giving_column text; receiving_column text; BEGIN
  IF (btrim(entity)<>'' AND co IS NOT NULL AND (
       (what='issued' AND giving IS NULL AND receiving IS NULL) OR
       (what='applied' AND btrim(giving)<>'' AND btrim(receiving)<>''
        AND giving<>receiving AND giving<>entity AND receiving<>entity)
  )) IS NOT TRUE THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,generation))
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

  IF what='applied' THEN
    -- The direct apply operation supplies one unambiguous binding. Do not
    -- guess endpoints for a retired operation or an unsupported version.
    SELECT op->'openItem' INTO STRICT ends FROM jsonb_array_elements(operations) op
      WHERE op->>'lifecycle'='active' AND op#>>'{openItem,bindingVersion}'='openItem.apply/v1'
        AND op#>>'{openItem,application,entityId}'=entity;
    application:=ends->'application';
    source:=ends->'source'; target:=ends->'target';
    IF (source->>'entityId'=giving AND target->>'entityId'=receiving
      AND source->>'side'='credit' AND target->>'side'='debit'
      AND source->>'direction'=target->>'direction' AND source->>'scale'=target->>'scale')
    IS NOT TRUE THEN RETURN NULL; END IF;
    place:=north_star_internal.change_count_place(storage,entity,false);
    IF place IS NULL THEN RETURN NULL; END IF;
    moves:=north_star_internal.open_item_credit_names(storage,entity);
    SELECT r#>>'{relationColumn,physicalName}' INTO STRICT giving_column
      FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId'=application->>'sourceRelationId'
        AND r->>'sourceEntityId'=entity AND r->>'targetEntityId'=giving;
    SELECT r#>>'{relationColumn,physicalName}' INTO STRICT receiving_column
      FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId'=application->>'targetRelationId'
        AND r->>'sourceEntityId'=entity AND r->>'targetEntityId'=receiving;
    IF giving_column=receiving_column OR moves#>>ARRAY['at',application->>'amountFieldId'] IS NULL
    THEN RETURN NULL; END IF; END IF;

  FOREACH paper IN ARRAY (CASE WHEN what='issued' THEN ARRAY[entity] ELSE ARRAY[giving,receiving] END) LOOP
    -- As in 0506, a second issue may be nested. It must give exactly the
    -- same item binding. A paper is always identified by its own type.
    SELECT DISTINCT b->'item' INTO STRICT item FROM jsonb_array_elements(operations) op
       CROSS JOIN LATERAL (VALUES (op->'openItem'),(op#>'{openItem,issue}')) leg(b)
     WHERE op->>'lifecycle'='active' AND b->>'bindingVersion' IN ('openItem.issue/v1','openItem.issue/v2')
       AND b#>>'{item,entityId}'=paper;
    place:=north_star_internal.change_count_place(storage,paper,false);
    IF place IS NULL THEN RETURN NULL; END IF;
    names:=north_star_internal.open_item_credit_names(storage,paper);
    states:=item->'states';
    IF (states ?& ARRAY['draft','open','partiallySettled','settled','void']
        AND (SELECT count(DISTINCT value) FROM jsonb_each_text(states))=5) IS NOT TRUE
    THEN RETURN NULL; END IF;
    FOREACH field IN ARRAY ARRAY['stateFieldId','currencyFieldId','totalFieldId','appliedFieldId','balanceFieldId'] LOOP
      IF names#>>ARRAY['at',item->>field] IS NULL THEN RETURN NULL; END IF; END LOOP;

    IF what='issued' THEN
      -- A draft or void is never owed. A zero-valued issue is settled.
      -- A state that contradicts its stored amounts proves no count, and
      -- neither does a paper put away while something is owed on it.
      EXECUTE format($q$
        SELECT CASE WHEN bool_or((CASE
          WHEN p.away AND p.state IN ($4->>'open',$4->>'partiallySettled') THEN false
          WHEN p.state=$4->>'draft' THEN true
          WHEN p.state=$4->>'void' THEN p.balance=0 AND p.applied=0
          WHEN p.state=$4->>'open' THEN p.balance>0 AND p.applied=0 AND p.balance=p.total
          WHEN p.state=$4->>'partiallySettled' THEN p.balance>0 AND p.applied>0 AND p.balance+p.applied=p.total
          WHEN p.state=$4->>'settled' THEN p.balance=0 AND p.applied=p.total AND p.total>=0
          ELSE false END) IS NOT TRUE) THEN NULL
          ELSE count(*) FILTER (WHERE p.state IN ($4->>'open',$4->>'partiallySettled')) END
        FROM (SELECT h.%I::text AS state,h.%I::numeric AS total,h.%I::numeric AS applied,h.%I::numeric AS balance,
                     h.archived_at IS NOT NULL AS away
          FROM north_star_module.%I h
         WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,$3)) p$q$,
         names#>>ARRAY['at',item->>'stateFieldId'],names#>>ARRAY['at',item->>'totalFieldId'],
         names#>>ARRAY['at',item->>'appliedFieldId'],names#>>ARRAY['at',item->>'balanceFieldId'],names->>'table')
        INTO many USING t,e,co,states;
      RETURN many; END IF;

    SELECT r INTO STRICT party FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'sourceEntityId'=paper AND r->>'relationId'=item->>'counterpartyRelationId';
    IF paper=giving THEN
      IF source IS DISTINCT FROM item THEN RETURN NULL; END IF;
      giving_party:=party; from_names:=names;
    ELSE
      IF target IS DISTINCT FROM item OR
         giving_party->>'targetEntityId' IS DISTINCT FROM party->>'targetEntityId' THEN RETURN NULL; END IF;
      to_names:=names; END IF; END LOOP;

  -- Join through the two released link columns, never through a record ID
  -- alone. A missing or invalid endpoint makes the count unavailable. An
  -- inner join could quietly convert that case to zero.
  EXECUTE format($q$
    SELECT CASE WHEN bool_or((
        s.record_id IS NOT NULL AND d.record_id IS NOT NULL
        AND s.%1$I=d.%2$I AND s.%3$I=d.%4$I
        AND s.%5$I IN ($4->>'partiallySettled',$4->>'settled')
        AND d.%6$I IN ($5->>'partiallySettled',$5->>'settled')
        AND a.%7$I>0 AND s.%8$I>=a.%7$I AND d.%9$I>=a.%7$I
      ) IS NOT TRUE) THEN NULL ELSE count(*) END
      FROM north_star_module.%10$I a
      LEFT JOIN north_star_module.%11$I s
        ON (s.tenant_id,s.environment_id,s.legal_entity_id,s.record_id)
          =(a.tenant_id,a.environment_id,a.legal_entity_id,a.%12$I) AND s.archived_at IS NULL
      LEFT JOIN north_star_module.%13$I d
        ON (d.tenant_id,d.environment_id,d.legal_entity_id,d.record_id)
          =(a.tenant_id,a.environment_id,a.legal_entity_id,a.%14$I) AND d.archived_at IS NULL
     WHERE (a.tenant_id,a.environment_id,a.legal_entity_id)=($1,$2,$3)
       AND a.archived_at IS NULL$q$,
    from_names#>>ARRAY['at',source->>'counterpartyRelationId'],to_names#>>ARRAY['at',target->>'counterpartyRelationId'],
    from_names#>>ARRAY['at',source->>'currencyFieldId'],to_names#>>ARRAY['at',target->>'currencyFieldId'],
    from_names#>>ARRAY['at',source->>'stateFieldId'],to_names#>>ARRAY['at',target->>'stateFieldId'],
    moves#>>ARRAY['at',application->>'amountFieldId'],
    from_names#>>ARRAY['at',source->>'appliedFieldId'],to_names#>>ARRAY['at',target->>'appliedFieldId'],
    moves->>'table',from_names->>'table',giving_column,to_names->>'table',receiving_column)
  INTO many USING t,e,co,source->'states',target->'states';
  RETURN many;
EXCEPTION WHEN no_data_found OR too_many_rows OR cardinality_violation OR data_exception
  OR undefined_column OR undefined_table OR insufficient_privilege THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_open_work(uuid,uuid,uuid,uuid,bigint,text,text,text,text) FROM PUBLIC;
