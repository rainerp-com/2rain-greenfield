-- OPEN-ITEM-TARGET-LEGS-1 (contract: OPEN-ITEM-TARGET-CONTRACT-1, `openItem.issueApply/v2`).
-- A target type's own issue becomes one person-confirmed operation that issues
-- the target and applies one named, already posted source to it for the
-- target's whole positive total, in the same transaction. The migration names
-- no record type; every table and column comes from the released storage plan.
--
-- Changes, each the minimum; every v1 and ordinary binding reads as before:
-- 1. open_item_post_binding (0153): a v2 operation's issue leg resolves to its
--    nested `openItem.issue/v2` binding and its apply leg to its apply binding,
--    so the existing issue/v2 body posts the target unchanged and the 0155
--    apply arm of open_item_verify_post checks both ends posted.
-- 2. open_item_post_preview (0094): a v2 operation previews its nested issue,
--    so the confirmed postingDigest exists. One CASE; nothing else changes.
-- 3. open_item_consume_leg (0153): moved, body unchanged, to
--    north_star_internal.open_item_consume_leg_v1; the platform name dispatches
--    on the binding version. A v2 leg is consumed only against its lead's
--    confirmed application: the source and its revision, the application id and
--    the issued target, one line.
-- 4. open_item_verify_legs (0153): moved, body unchanged, to
--    north_star_internal.open_item_verify_legs_v1; the old name runs it and then
--    the v2 check (open_item_verify_target), so a v2 grant commits only with
--    the other leg, the target's posted entry, the one confirmed application of
--    the whole total, a posted, unvoided source of the same company, currency
--    and counterparty, and both ends' closing figures as written here.
-- The deferred trigger (0083) and open_item_verify_post (0155) are unchanged.
-- No grant to a new role; the moved bodies lose their runtime grant.

-- 1. A combined operation's legs resolve as their own capabilities' bindings.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_binding(released uuid, operation text, capability text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; BEGIN
  SELECT CASE WHEN op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v1'
        AND op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v2' THEN op->'openItem'
      WHEN capability = 'northstar.openitem:capability.open_item_issue' THEN op#>'{openItem,issue}'
      WHEN capability = 'northstar.openitem:capability.open_item_apply' THEN op#>'{openItem,apply}' END
    INTO STRICT binding FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'operationId' = operation AND op->>'lifecycle' = 'active'
      AND (op#>>'{effect,capability,targetId}' = capability
        OR (op#>>'{openItem,bindingVersion}' IN ('openItem.issueApply/v1','openItem.issueApply/v2')
          AND capability = 'northstar.openitem:capability.open_item_apply'))
      AND op->>'confirmation' = 'humanRequired';
  IF binding IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  RETURN binding; END $$;

-- 2. The preview of a v2 operation is its nested issue's (0094 otherwise).
CREATE OR REPLACE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := CASE WHEN op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN op#>'{openItem,issue}'
    ELSE op->'openItem' END; tax := binding->'tax';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'),item_id,company);
  -- First use provisions the period and map together; an existing period never repairs a missing map.
  IF NOT EXISTS (SELECT FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company)) THEN
    PERFORM north_star_internal.ledger_provision_company(company); END IF;
  IF tax IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF (binding#>>'{item,scale}')::int <> minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',component,'scope','line','lineId',l->>'lineId','reason',l->>'reason')),'[]')
      INTO exemptions FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
      regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component<>'';
    SELECT north_star_internal.tax_compute_document(company,tax->>'direction',tax->>'effect',facts->>'currency',(facts->>'taxPoint')::date,
      (facts->>'day')::date,(binding#>>'{item,scale}')::int,
      (SELECT jsonb_agg(jsonb_build_object('lineId',l->>'lineId','code',l->>'code','base',l->>'base')) FROM jsonb_array_elements(facts->'lines') l),
      exemptions) INTO assessment;
    IF binding#>>'{item,direction}'='payable' THEN
      facts := facts || jsonb_build_object('allocations',north_star_internal.tax_allocate_input(assessment)->'parts'); END IF; END IF;
  RETURN north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]')); END $$;

-- The sorted keys of a JSON object; NULL for anything else.
CREATE FUNCTION north_star_internal.open_item_target_keys(value jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(value) = 'object' THEN
    ARRAY(SELECT k FROM jsonb_object_keys(value) k ORDER BY k COLLATE "C") END $$;

-- The v2 shape both legs must have, as one predicate: the lead (issue) names
-- its target and the confirmed application {applicationId, source,
-- sourceRevision}; the leg (apply) is that source at that revision with one
-- line applying that application to that target for a positive amount.
CREATE FUNCTION north_star_internal.open_item_target_shape(lead_input jsonb, leg_input jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH x AS (SELECT lead_input#>'{arguments,application}' AS app, leg_input#>'{arguments,lines,0}' AS line,
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'::text AS id_shape)
  SELECT coalesce(
    north_star_internal.open_item_target_keys(app) = ARRAY['applicationId','source','sourceRevision']
    AND jsonb_typeof(app->'applicationId') = 'string' AND app->>'applicationId' ~ id_shape
    AND jsonb_typeof(app->'source') = 'string' AND app->>'source' ~ id_shape
    AND jsonb_typeof(app->'sourceRevision') = 'number' AND app->>'sourceRevision' ~ '^[1-9][0-9]{0,17}$'
    AND lead_input->>'recordId' ~ id_shape AND lower(app->>'source') <> lower(lead_input->>'recordId')
    AND jsonb_typeof(leg_input->'recordId') = 'string' AND leg_input->>'recordId' = app->>'source'
    AND leg_input->'expectedRevision' = app->'sourceRevision'
    AND north_star_internal.open_item_target_keys(leg_input->'arguments') = ARRAY['lines']
    AND jsonb_typeof(leg_input#>'{arguments,lines}') = 'array' AND jsonb_array_length(leg_input#>'{arguments,lines}') = 1
    AND north_star_internal.open_item_target_keys(line) = ARRAY['amount','applicationId','target']
    AND line->'applicationId' = app->'applicationId' AND line->'target' = lead_input->'recordId'
    AND CASE WHEN line->>'amount' ~ '^[0-9]{1,30}(\.[0-9]{1,18})?$' THEN (line->>'amount')::numeric > 0 ELSE false END
    AND jsonb_typeof(line->'amount') IN ('string','number'), false) FROM x $$;

-- 3. The apply leg's consumption. v1 (and any other binding) runs the 0153 body
-- unchanged; a v2 leg is consumed only as its lead's confirmed application.
ALTER FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) SET SCHEMA north_star_internal;
ALTER FUNCTION north_star_internal.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) RENAME TO open_item_consume_leg_v1;
REVOKE ALL ON FUNCTION north_star_internal.open_item_consume_leg_v1(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
CREATE FUNCTION platform.open_item_consume_leg(leg_key uuid, lead_key uuid, capability text, released uuid,
  expected_fence bigint, operation text, request_key uuid, input jsonb, channel text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; lead platform.open_item_approval_grants;
  tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o
      WHERE o->>'operationId' = operation AND o#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2') THEN
    PERFORM north_star_internal.open_item_consume_leg_v1(leg_key,lead_key,capability,released,expected_fence,operation,
      request_key,input,channel);
    RETURN; END IF;
  SELECT * INTO lead FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, lead_key);
  IF NOT FOUND OR lead.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR lead.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR capability IS DISTINCT FROM 'northstar.openitem:capability.open_item_apply'
     OR (lead.release_id, lead.fence, lead.operation_id, lead.request_key, lead.channel)
        IS DISTINCT FROM (released, expected_fence, operation, request_key, channel)
     OR NOT north_star_internal.open_item_target_shape(lead.input, input) THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, leg_key) FOR UPDATE;
  IF NOT FOUND
     OR g.capability_id IS DISTINCT FROM capability
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
     OR (g.principal_id, g.human_id, g.release_id, g.fence, g.operation_id, g.request_key, g.channel)
        IS DISTINCT FROM (lead.principal_id, lead.human_id, released, expected_fence, operation, request_key, channel)
     OR g.input IS DISTINCT FROM input THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF g.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'openItem.approvalSpent'; END IF;
  IF g.attested_at < clock_timestamp() - interval '15 minutes' THEN RAISE EXCEPTION 'openItem.approvalExpired'; END IF;
  UPDATE platform.open_item_approval_grants a
     SET consumed_at = clock_timestamp(), invocation_id = lead.invocation_id, consumed_xact = pg_current_xact_id()
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (g.tenant_id, g.environment_id, g.grant_id); END $$;
REVOKE ALL ON FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) TO north_star_runtime;

-- One record as stored, with whether this transaction wrote it; NULL when it is
-- absent, archived or in another company.
CREATE FUNCTION north_star_internal.open_item_target_row(header jsonb, tenant uuid, environment uuid, company uuid, record uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE cells jsonb; BEGIN
  EXECUTE format('SELECT to_jsonb(h) || jsonb_build_object(''currentWrite'', h.xmin = pg_current_xact_id()::xid)
    FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.record_id,h.%I)=($1,$2,$3,$4) AND h.archived_at IS NULL',
    header->>'physicalTableName', header#>>'{legalEntity,column}') INTO cells USING tenant, environment, record, company;
  RETURN cells; END $$;

-- An item's live application lines across its whole ledger (every application
-- type naming it at that end): their sum and their count.
CREATE FUNCTION north_star_internal.open_item_target_ledger(storage jsonb, ledger jsonb, tenant uuid, environment uuid,
  company uuid, record uuid, OUT amount numeric, OUT lines bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE l jsonb; entity jsonb; link text; part numeric; n bigint; BEGIN
  amount := 0; lines := 0;
  FOR l IN SELECT value FROM jsonb_array_elements(coalesce(ledger,'[]'::jsonb)) LOOP
    SELECT h INTO STRICT entity FROM jsonb_array_elements(storage->'entities') h
      WHERE h->>'entityId' = l->>'entityId' AND h ? 'legalEntity';
    SELECT r#>>'{relationColumn,physicalName}' INTO STRICT link FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = l->>'relationId' AND r->>'sourceEntityId' = l->>'entityId';
    EXECUTE format('SELECT coalesce(sum(a.%I::numeric),0), count(*) FROM north_star_module.%I a
      WHERE (a.tenant_id,a.environment_id,a.%I,a.%I)=($1,$2,$3,$4) AND a.archived_at IS NULL',
      north_star_internal.ledger_bound_column(entity, l->>'amountFieldId'), entity->>'physicalTableName',
      entity#>>'{legalEntity,column}', link) INTO part, n USING tenant, environment, company, record;
    amount := amount + part; lines := lines + n; END LOOP; END $$;

-- 4. At commit, for either leg of a target issue (v2): exactly one issue grant
-- and one apply grant of this invocation and operation, consumed together in
-- this transaction; the target's issue posted a real entry under the issue
-- grant; the source posted earlier and is not void; the one confirmed live
-- application applies the source to the target for the target's whole
-- positive total; both ends are the same company, currency and counterparty;
-- and the closing figures are the ones this transaction wrote.
CREATE FUNCTION north_star_internal.open_item_verify_target(g platform.open_item_approval_grants) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE op jsonb; item jsonb; apply jsonb; storage jsonb; app jsonb; line jsonb; n integer;
  issue platform.open_item_approval_grants; leg platform.open_item_approval_grants;
  issued platform.open_item_post_dispositions; credit platform.open_item_post_dispositions;
  target_id uuid; source_id uuid; target_header jsonb; source_header jsonb; application jsonb;
  target_row jsonb; source_row jsonb; total numeric; source_total numeric; applied numeric; balance numeric;
  target_ledger record; source_ledger record; live integer; BEGIN
  IF g.capability_id NOT IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_apply') THEN
    RETURN; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(g.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'operationId' = g.operation_id AND o#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2';
  IF op IS NULL THEN RETURN; END IF;
  -- The two legs, each exactly once, consumed together in this transaction.
  SELECT count(*) INTO n FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id) = (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id);
  SELECT * INTO issue FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.capability_id) =
          (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id, 'northstar.openitem:capability.open_item_issue');
  SELECT * INTO leg FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.capability_id) =
          (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id, 'northstar.openitem:capability.open_item_apply');
  IF n <> 2 OR issue.grant_id IS NULL OR leg.grant_id IS NULL
     OR issue.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR leg.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR (issue.principal_id, issue.human_id, issue.release_id, issue.fence, issue.request_key, issue.channel)
        IS DISTINCT FROM (leg.principal_id, leg.human_id, leg.release_id, leg.fence, leg.request_key, leg.channel)
     OR NOT north_star_internal.open_item_target_shape(issue.input, leg.input) THEN
    RAISE EXCEPTION 'openItemPost.targetLegMissing'; END IF;
  item := op#>'{openItem,issue,item}'; apply := op#>'{openItem,apply}';
  app := issue.input#>'{arguments,application}'; line := leg.input#>'{arguments,lines,0}';
  target_id := (issue.input->>'recordId')::uuid; source_id := (app->>'source')::uuid;
  IF op#>>'{openItem,issue,bindingVersion}' IS DISTINCT FROM 'openItem.issue/v2'
     OR apply->>'bindingVersion' IS DISTINCT FROM 'openItem.apply/v1'
     OR item->>'entityId' IS DISTINCT FROM apply#>>'{target,entityId}'
     OR apply#>>'{source,direction}' IS DISTINCT FROM apply#>>'{target,direction}' THEN
    RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  -- The target posted a real entry under this issue grant, and is not void.
  SELECT * INTO issued FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.grant_id, d.entity_id, d.record_id, d.reason_code) =
          (g.tenant_id, g.environment_id, issue.grant_id, item->>'entityId', target_id, 'openItem.issue');
  IF NOT FOUND OR issued.entry_id IS NULL OR issued.not_posted IS NOT NULL
     OR EXISTS (SELECT FROM platform.open_item_post_dispositions d
       WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) =
             (g.tenant_id, g.environment_id, item->>'entityId', target_id, 'openItem.void')) THEN
    RAISE EXCEPTION 'openItemPost.targetNotPosted'; END IF;
  -- The source posted (its issue or carry-in) before this transaction, and is not void.
  SELECT d.* INTO credit FROM platform.open_item_post_dispositions d
    JOIN platform.open_item_approval_grants a USING (tenant_id, environment_id, grant_id)
    WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (g.tenant_id, g.environment_id, apply#>>'{source,entityId}', source_id)
      AND d.reason_code IN ('openItem.issue','openItem.carryIn') AND d.entry_id IS NOT NULL AND d.not_posted IS NULL
      AND a.consumed_xact IS DISTINCT FROM pg_current_xact_id()
    ORDER BY d.reason_code LIMIT 1;
  IF NOT FOUND OR EXISTS (SELECT FROM platform.open_item_post_dispositions d
       WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) =
             (g.tenant_id, g.environment_id, apply#>>'{source,entityId}', source_id, 'openItem.void')) THEN
    RAISE EXCEPTION 'openItemPost.sourceUnavailable'; END IF;
  IF (credit.company_id, credit.currency_code) IS DISTINCT FROM (issued.company_id, issued.currency_code) THEN
    RAISE EXCEPTION 'openItemPost.targetEndsDiffer'; END IF;
  storage := north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT target_header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{target,entityId}' AND h ? 'legalEntity';
  SELECT h INTO STRICT source_header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{source,entityId}' AND h ? 'legalEntity';
  SELECT h INTO STRICT application FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{application,entityId}' AND h ? 'legalEntity';
  target_row := north_star_internal.open_item_target_row(target_header, g.tenant_id, g.environment_id, issued.company_id, target_id);
  source_row := north_star_internal.open_item_target_row(source_header, g.tenant_id, g.environment_id, issued.company_id, source_id);
  IF target_row IS NULL OR source_row IS NULL
     OR target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,currencyFieldId}')
        IS DISTINCT FROM issued.currency_code
     OR source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,currencyFieldId}')
        IS DISTINCT FROM issued.currency_code
     OR target_row->>(SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
          WHERE r->>'relationId' = apply#>>'{target,counterpartyRelationId}' AND r->>'sourceEntityId' = apply#>>'{target,entityId}')
        IS DISTINCT FROM source_row->>(SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
          WHERE r->>'relationId' = apply#>>'{source,counterpartyRelationId}' AND r->>'sourceEntityId' = apply#>>'{source,entityId}')
     OR target_row->>(SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
          WHERE r->>'relationId' = apply#>>'{target,counterpartyRelationId}' AND r->>'sourceEntityId' = apply#>>'{target,entityId}') IS NULL THEN
    RAISE EXCEPTION 'openItemPost.targetEndsDiffer'; END IF;
  -- The whole positive total, from the issued target, is the confirmed amount.
  total := (target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,totalFieldId}'))::numeric;
  IF total IS NULL OR total <= 0 OR (line->>'amount')::numeric IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'openItemPost.targetApplicationMissing'; END IF;
  -- The one confirmed application, written live by this transaction, is the
  -- only live line on the target across its whole ledger.
  EXECUTE format('SELECT count(*) FROM north_star_module.%I a WHERE (a.tenant_id,a.environment_id,a.record_id,a.%I)=($1,$2,$3,$4)'
    ' AND a.archived_at IS NULL AND a.xmin = pg_current_xact_id()::xid AND a.%I=$5 AND a.%I=$6 AND a.%I::numeric=$7',
    application->>'physicalTableName', application#>>'{legalEntity,column}',
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = apply#>>'{application,sourceRelationId}' AND r->>'sourceEntityId' = apply#>>'{application,entityId}'),
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = apply#>>'{application,targetRelationId}' AND r->>'sourceEntityId' = apply#>>'{application,entityId}'),
    north_star_internal.ledger_bound_column(application, apply#>>'{application,amountFieldId}'))
    INTO live USING g.tenant_id, g.environment_id, (app->>'applicationId')::uuid, issued.company_id, source_id, target_id, total;
  SELECT * INTO target_ledger FROM north_star_internal.open_item_target_ledger(storage, apply->'targetLedger',
    g.tenant_id, g.environment_id, issued.company_id, target_id);
  IF live IS DISTINCT FROM 1 OR target_ledger.lines IS DISTINCT FROM 1 OR target_ledger.amount IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'openItemPost.targetApplicationMissing'; END IF;
  -- Closing figures. The target: issued and settled by this transaction.
  IF (target_row->>'currentWrite')::boolean IS NOT TRUE
     OR (target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,appliedFieldId}'))::numeric IS DISTINCT FROM total
     OR (target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,balanceFieldId}'))::numeric IS DISTINCT FROM 0
     OR target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,stateFieldId}')
        IS DISTINCT FROM apply#>>'{target,states,settled}' THEN
    RAISE EXCEPTION 'openItemPost.targetBalanceMismatch'; END IF;
  -- The source: moved once from its confirmed revision; applied is its whole
  -- ledger, its balance what is left, never below zero.
  SELECT * INTO source_ledger FROM north_star_internal.open_item_target_ledger(storage, apply->'sourceLedger',
    g.tenant_id, g.environment_id, issued.company_id, source_id);
  source_total := (source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,totalFieldId}'))::numeric;
  applied := (source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,appliedFieldId}'))::numeric;
  balance := (source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,balanceFieldId}'))::numeric;
  IF (source_row->>'currentWrite')::boolean IS NOT TRUE
     OR (source_row->>'revision')::bigint IS DISTINCT FROM (app->>'sourceRevision')::bigint + 1
     OR source_total IS NULL OR source_total <= 0
     OR applied IS DISTINCT FROM source_ledger.amount OR balance IS DISTINCT FROM source_total - applied OR balance < 0
     OR source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,stateFieldId}')
        IS DISTINCT FROM (CASE WHEN balance = 0 THEN apply#>>'{source,states,settled}' ELSE apply#>>'{source,states,partiallySettled}' END) THEN
    RAISE EXCEPTION 'openItemPost.targetBalanceMismatch'; END IF; END $$;

-- The 0153 check keeps its body under its own name; the old name runs it, then
-- the v2 check. open_item_verify_post (0155) calls the old name.
ALTER FUNCTION north_star_internal.open_item_verify_legs(platform.open_item_approval_grants) RENAME TO open_item_verify_legs_v1;
CREATE FUNCTION north_star_internal.open_item_verify_legs(g platform.open_item_approval_grants) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.open_item_verify_legs_v1(g);
  PERFORM north_star_internal.open_item_verify_target(g); END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_legs_v1(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_legs(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_target(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_keys(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_shape(jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_row(jsonb,uuid,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_ledger(jsonb,jsonb,uuid,uuid,uuid,uuid) FROM PUBLIC;
