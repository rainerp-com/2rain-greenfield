-- CHANGE-COUNT-4. The direct price rules of one Generate and the invoice
-- they prepare. Use the actual release, including the one that supplied
-- an earlier line. A plan ID may be reused. No price is calculated here.
CREATE FUNCTION north_star_internal.change_prepared_binding(
  t uuid,e uuid,released uuid,host text,generate text,paper text
) RETURNS jsonb LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE app jsonb; action jsonb; plans jsonb; item jsonb; valid boolean; BEGIN
  app:=platform.document_app(t,e,released);
  SELECT op INTO STRICT action FROM jsonb_array_elements(app->'operations') op
   WHERE op->>'operationId'=generate AND op->>'lifecycle'='active'
     AND op#>>'{effect,kind}'='registeredCapabilityEffect'
     AND op#>>'{effect,capability,targetId}'='northstar.billing:capability.generate';
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(app->'permissions') p
       WHERE p->>'permissionId'=action#>>'{permission,targetId}' AND p->>'lifecycle'='active'
         AND p->>'action'='create' AND p#>>'{resource,targetId}'=paper)
  THEN RETURN NULL; END IF;

  -- As in preparedBillsHosts, the choice covers the whole record type.
  -- A line billed with its parent needs both owners. Do not count just
  -- the direct charges on a type with such a binding.
  WITH rules AS (
    SELECT p->>'id' AS plan, p->>'version' AS version, p#>'{bindings,drafts}' AS d,
           q->>'queryId' AS quote, q#>>'{sourceEntity,targetId}' AS owner
      FROM jsonb_array_elements(app->'billingPlans') p
      LEFT JOIN jsonb_array_elements(app->'queries') q
        ON q->>'queryId'=p#>>'{bindings,quoteQueryId}' AND q->>'lifecycle'='active'
       AND q#>>'{readModel,capability,targetId}'='northstar.billing:capability.quote'
     WHERE p#>'{bindings,drafts}' IS NOT NULL AND
       (p#>>'{bindings,drafts,generateOperationId}'=generate OR q#>>'{sourceEntity,targetId}'=host)
  )
  SELECT count(*)=count(DISTINCT plan) AND bool_or(quote=action#>>'{readBack,targetId}')
     AND bool_and((owner=host AND d->>'generateOperationId'=generate
       AND d->>'documentEntityId'=paper AND d->>'prepared'='whenDue'
       AND NOT (d ? 'within') AND btrim(version)<>'' AND btrim(plan)<>'') IS TRUE),
     jsonb_object_agg(plan,version)
    INTO valid,plans FROM rules;
  IF valid IS NOT TRUE THEN RETURN NULL; END IF;

  SELECT DISTINCT b->'item' INTO STRICT item
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,released,'operationCatalogPayload')->'operations') op
   CROSS JOIN LATERAL (VALUES (op->'openItem'),(op#>'{openItem,issue}')) leg(b)
   WHERE op->>'lifecycle'='active' AND b->>'bindingVersion' IN ('openItem.issue/v1','openItem.issue/v2')
     AND b#>>'{item,entityId}'=paper;
  IF (item->>'direction'='receivable' AND item->>'side'='debit'
    AND item#>>'{lines,entityId}' NOT IN (host,paper) AND host<>paper
    AND btrim(item#>>'{lines,relationId}')<>'' AND btrim(item->>'stateFieldId')<>''
    AND btrim(item#>>'{states,draft}')<>'') IS NOT TRUE THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('plans',plans,'line',item#>>'{lines,entityId}','link',item#>>'{lines,relationId}',
    'state',item->>'stateFieldId','draft',item#>>'{states,draft}');
EXCEPTION WHEN no_data_found OR too_many_rows OR cardinality_violation OR data_exception
    OR insufficient_privilege THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_prepared_binding(uuid,uuid,uuid,text,text,text) FROM PUBLIC;

-- Private evidence of standing prepared drafts. A press can prepare
-- several papers and a paper can carry several charges. Neither charges,
-- prices, nor presses are the unit. Ordinary Generate is a separate act.
CREATE FUNCTION north_star_internal.change_prepared_work(
  t uuid,e uuid,co uuid,released uuid,generation bigint,
  what text,host text,generate text,paper text
) RETURNS bigint LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  storage jsonb; master jsonb; known boolean; route jsonb; source jsonb; invoice jsonb; detail jsonb;
  state_column text; link_column text; many bigint; BEGIN
  IF what<>'draft' OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,generation))
    OR pg_catalog.row_security_active('platform.billing_charge_sets'::regclass)
    OR pg_catalog.row_security_active('platform.billing_charge_lines'::regclass)
    OR pg_catalog.row_security_active('platform.open_item_supplied_lines'::regclass)
    OR pg_catalog.row_security_active('platform.trust_action_invocations'::regclass)
  THEN RETURN NULL; END IF;
  storage:=north_star_internal.booking_projection(t,e,released,'storageTargetPayload');
  SELECT h INTO STRICT master FROM jsonb_array_elements(storage->'entities') h WHERE h ? 'legalEntityMaster';
  master:=north_star_internal.change_count_place(storage,master->>'entityId',true);
  IF master IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I c'
      ' WHERE (c.tenant_id,c.environment_id,c.record_id) = ($1,$2,$3) AND c.archived_at IS NULL AND c.%I=$4)',
    master->>'physicalTableName',master#>>'{legalEntityMaster,fieldColumns,status}') INTO known
    USING t,e,co,master#>>'{legalEntityMaster,activeStatusValue}';
  IF NOT known THEN RETURN NULL; END IF;

  route:=north_star_internal.change_prepared_binding(t,e,released,host,generate,paper);
  IF route IS NULL THEN RETURN NULL; END IF;
  source:=north_star_internal.change_count_place(storage,host,false);
  invoice:=north_star_internal.change_count_place(storage,paper,false);
  detail:=north_star_internal.change_count_place(storage,route->>'line',false);
  IF source IS NULL OR invoice IS NULL OR detail IS NULL THEN RETURN NULL; END IF;
  SELECT c->>'physicalName' INTO STRICT state_column FROM jsonb_array_elements(invoice->'columns') c
   WHERE c->>'canonicalFieldId'=route->>'state';
  SELECT r#>>'{relationColumn,physicalName}' INTO STRICT link_column FROM jsonb_array_elements(storage->'relations') r
   WHERE r->>'sourceEntityId'=route->>'line' AND r->>'relationId'=route->>'link'
     AND r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=paper;
  IF state_column IS NULL OR link_column IS NULL THEN RETURN NULL; END IF;

  -- No inner join may turn a missing charge into proof that none stand.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)=(t,e,co)
        AND s.supplier='northstar.billing:capability.generate' AND s.sources#>>'{0,entityId}'=host
        AND s.issued_at IS NULL AND s.released_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.billing_charge_lines l
          WHERE (l.tenant_id,l.environment_id,l.line_id)=(t,e,s.line_id)))
  THEN RETURN NULL; END IF;
  EXECUTE format($work$
    WITH pending AS MATERIALIZED (
      SELECT cs.service_record, cs.document_id, cs.plan_id, cs.plan_version, l.line_id, i.release_id,
             cs.legal_entity_id=$3 AND s.legal_entity_id=$3 AND cs.service_entity=$4
             AND i.action_id=$5 AND i.outcome='SUCCEEDED' AND i.policy_decision='ALLOW'
             AND i.metadata#>>'{companyId,value}'=$3::text AND i.metadata#>>'{prepared,value}'='whenDue'
             AND s.supplier='northstar.billing:capability.generate' AND s.invocation_id=cs.invocation_id
             AND s.item_id=cs.document_id AND s.sources#>>'{0,entityId}'=$4
             AND s.sources#>>'{0,recordId}'=cs.service_record::text AS intact
        FROM platform.billing_charge_sets cs
        LEFT JOIN platform.billing_charge_lines l USING (tenant_id,environment_id,charge_set_id)
        LEFT JOIN platform.open_item_supplied_lines s ON (s.tenant_id,s.environment_id,s.line_id)=(cs.tenant_id,cs.environment_id,l.line_id)
        LEFT JOIN platform.trust_action_invocations i ON (i.tenant_id,i.environment_id,i.invocation_id)=(cs.tenant_id,cs.environment_id,cs.invocation_id)
       WHERE (cs.tenant_id,cs.environment_id)=($1,$2)
         AND (cs.legal_entity_id=$3 OR s.legal_entity_id=$3)
         AND (cs.service_entity=$4 OR i.action_id=$5 OR s.sources#>>'{0,entityId}'=$4)
         AND (cs.document_id IS NOT NULL OR l.line_id IS NOT NULL)
         AND (i.metadata ? 'prepared' OR i.invocation_id IS NULL OR s.invocation_id IS DISTINCT FROM cs.invocation_id)
         AND s.issued_at IS NULL AND s.released_at IS NULL
    ), earlier AS MATERIALIZED (
      SELECT release_id, CASE WHEN release_id=$7 THEN $8 ELSE
        north_star_internal.change_prepared_binding($1,$2,release_id,$4,$5,$6) END AS binding
      FROM (SELECT DISTINCT release_id FROM pending) used
    )
    SELECT CASE WHEN bool_or((p.intact AND (b.binding-'plans')=($8-'plans')
      AND b.binding#>>ARRAY['plans',p.plan_id]=p.plan_version AND o.record_id IS NOT NULL AND o.archived_at IS NULL
      AND h.archived_at IS NULL AND h.%I::text=$8->>'draft'
      AND d.archived_at IS NULL AND d.%I=p.document_id) IS NOT TRUE)
      THEN NULL ELSE count(DISTINCT p.document_id) END
      FROM pending p LEFT JOIN earlier b ON b.release_id=p.release_id
      LEFT JOIN north_star_module.%I o ON (o.tenant_id,o.environment_id,o.legal_entity_id,o.record_id)=($1,$2,$3,p.service_record)
      LEFT JOIN north_star_module.%I h ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,p.document_id)
      LEFT JOIN north_star_module.%I d ON (d.tenant_id,d.environment_id,d.legal_entity_id,d.record_id)=($1,$2,$3,p.line_id)
  $work$,state_column,link_column,source->>'physicalTableName',invoice->>'physicalTableName',detail->>'physicalTableName')
    INTO many USING t,e,co,host,generate,paper,released,route;
  RETURN many;
EXCEPTION WHEN no_data_found OR too_many_rows OR cardinality_violation OR data_exception
    OR undefined_column OR undefined_table OR insufficient_privilege THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_prepared_work(uuid,uuid,uuid,uuid,bigint,text,text,text,text) FROM PUBLIC;
