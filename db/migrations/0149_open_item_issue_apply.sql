-- ACCT-DOC-CORE (design: docs/design-notes/ACCT-DOC-POSTING.md and its design read,
-- amendments 6-9). One generic change to the open-item posting kernel; it names no
-- record type. Everything is opt-in by declaration: an operation without the new
-- binding and a posting rule without the stock flag read exactly what they read before.
--
-- 1. Issue-with-application (`openItem.issueApply/v1`): one person-confirmed
--    operation issues a credit-side item and applies its whole total to one target
--    in one transaction. One grant per leg: the issue leg is the confirmation grant,
--    the apply leg is consumed under the same invocation. One journal entry (the
--    issue's); the application writes none. Neither end commits alone (deferred).
-- 2. Stock-bill guard: a stock line, in a company enrolled in stock accounting,
--    refuses every expense counter by name, in the posting plan, so preview and
--    post refuse alike and every declared type (Customize-built too) gets it.
--    One shared function decides what a stock line is (BILL-CLAIM amendment 1):
--    the declared flag, the receipt link, or the item (fails closed).
-- The zero-total void is admitted in the core's TypeScript; the void path here
-- already disposes a zero-total issue's void as `zeroTotal` (0102).
-- No batch writer: the writer still refuses a second call per transaction.

-- A combined operation's legs resolve as their own capabilities' bindings.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_binding(released uuid, operation text, capability text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; BEGIN
  SELECT CASE WHEN op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v1' THEN op->'openItem'
      WHEN capability = 'northstar.openitem:capability.open_item_issue' THEN op#>'{openItem,issue}'
      WHEN capability = 'northstar.openitem:capability.open_item_apply' THEN op#>'{openItem,apply}' END
    INTO STRICT binding FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'operationId' = operation AND op->>'lifecycle' = 'active'
      AND (op#>>'{effect,capability,targetId}' = capability
        OR (op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v1'
          AND capability = 'northstar.openitem:capability.open_item_apply'))
      AND op->>'confirmation' = 'humanRequired';
  IF binding IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  RETURN binding; END $$;

-- The apply leg of an issue-with-application: consumed in the transaction that
-- consumed its issue leg (the lead), for the same operation, request, release,
-- channel and person, under the lead's invocation, so one receipt covers both.
CREATE FUNCTION platform.open_item_consume_leg(leg_key uuid, lead_key uuid, capability text, released uuid,
  expected_fence bigint, operation text, request_key uuid, input jsonb, channel text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; lead platform.open_item_approval_grants;
  tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id(); BEGIN
  SELECT * INTO lead FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, lead_key);
  IF NOT FOUND OR lead.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR lead.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR capability IS DISTINCT FROM 'northstar.openitem:capability.open_item_apply'
     OR (lead.release_id, lead.fence, lead.operation_id, lead.request_key, lead.channel)
        IS DISTINCT FROM (released, expected_fence, operation, request_key, channel)
     OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.operation-catalog')->'operations') o
        WHERE o->>'operationId' = operation AND o#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v1') THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, leg_key) FOR UPDATE;
  IF NOT FOUND
     OR g.capability_id IS DISTINCT FROM capability
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
     OR (g.human_id, g.release_id, g.fence, g.operation_id, g.request_key, g.channel)
        IS DISTINCT FROM (lead.human_id, released, expected_fence, operation, request_key, channel)
     OR g.input IS DISTINCT FROM input THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF g.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'openItem.approvalSpent'; END IF;
  IF g.attested_at < clock_timestamp() - interval '15 minutes' THEN RAISE EXCEPTION 'openItem.approvalExpired'; END IF;
  UPDATE platform.open_item_approval_grants a
     SET consumed_at = clock_timestamp(), invocation_id = lead.invocation_id, consumed_xact = pg_current_xact_id()
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (g.tenant_id, g.environment_id, g.grant_id); END $$;

-- At commit, for either leg of an issue-with-application: both legs were consumed
-- together, the issue has its disposition, and the one application the apply leg
-- names is stored live, from this source to its target, for the issued total, and
-- is the target and application the person confirmed on the issue leg.
CREATE FUNCTION north_star_internal.open_item_verify_legs(g platform.open_item_approval_grants) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE op jsonb; apply jsonb; storage jsonb; application jsonb; source jsonb; issue platform.open_item_approval_grants;
  leg platform.open_item_approval_grants; line jsonb; total numeric; live boolean; BEGIN
  IF g.capability_id NOT IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_apply') THEN
    RETURN; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(g.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'operationId' = g.operation_id AND o#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v1';
  IF op IS NULL THEN RETURN; END IF;
  SELECT * INTO issue FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.capability_id) =
          (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id, 'northstar.openitem:capability.open_item_issue');
  SELECT * INTO leg FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.capability_id) =
          (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id, 'northstar.openitem:capability.open_item_apply');
  IF issue.grant_id IS NULL OR leg.grant_id IS NULL OR issue.consumed_xact IS DISTINCT FROM leg.consumed_xact
     OR issue.input->>'recordId' IS DISTINCT FROM leg.input->>'recordId'
     OR NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE d.grant_id = issue.grant_id) THEN
    RAISE EXCEPTION 'openItemPost.legMissing'; END IF;
  apply := op#>'{openItem,apply}';
  line := leg.input#>'{arguments,lines,0}';
  storage := north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT application FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = apply#>>'{application,entityId}';
  SELECT h INTO STRICT source FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = apply#>>'{source,entityId}';
  EXECUTE format('SELECT h.%I::numeric FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.record_id)=($1,$2,$3)',
    north_star_internal.ledger_bound_column(source, apply#>>'{source,totalFieldId}'), source->>'physicalTableName')
    INTO total USING g.tenant_id, g.environment_id, (issue.input->>'recordId')::uuid;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I a WHERE (a.tenant_id,a.environment_id,a.record_id)=($1,$2,$3)'
    ' AND a.archived_at IS NULL AND a.%I=$4 AND a.%I=$5 AND a.%I=$6)', application->>'physicalTableName',
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = apply#>>'{application,sourceRelationId}'),
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = apply#>>'{application,targetRelationId}'),
    north_star_internal.ledger_bound_column(application, apply#>>'{application,amountFieldId}'))
    INTO live USING g.tenant_id, g.environment_id, (line->>'applicationId')::uuid, (issue.input->>'recordId')::uuid,
      (line->>'target')::uuid, total;
  IF live IS NOT TRUE OR jsonb_array_length(leg.input#>'{arguments,lines}') <> 1
     OR issue.input#>'{arguments,application}' IS DISTINCT FROM jsonb_build_object('applicationId',line->'applicationId','target',line->'target') THEN
    RAISE EXCEPTION 'openItemPost.applicationMissing'; END IF; END $$;

-- A grant commits only with its disposition; either leg of an issue-with-application
-- only with the other (open_item_verify_legs).
CREATE OR REPLACE FUNCTION north_star_internal.open_item_verify_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; source_posted boolean; BEGIN
  IF NEW.capability_id IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_void') THEN
    IF NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE d.grant_id=NEW.grant_id) THEN
      RAISE EXCEPTION 'openItemPost.missingDisposition'; END IF;
  ELSIF NEW.capability_id='northstar.openitem:capability.open_item_apply' THEN
    binding := north_star_internal.open_item_post_binding(NEW.release_id,NEW.operation_id,NEW.capability_id);
    SELECT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE
      (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code) =
      (NEW.tenant_id,NEW.environment_id,binding#>>'{source,entityId}',(NEW.input->>'recordId')::uuid,'openItem.issue')
      AND d.entry_id IS NOT NULL) INTO source_posted;
    IF EXISTS (SELECT FROM jsonb_array_elements(NEW.input#>'{arguments,lines}') line WHERE source_posted <>
      EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE
        (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code) =
        (NEW.tenant_id,NEW.environment_id,binding#>>'{target,entityId}',(line->>'target')::uuid,'openItem.issue')
        AND d.entry_id IS NOT NULL)) THEN RAISE EXCEPTION 'openItemPost.unpostedEnd'; END IF; END IF;
  PERFORM north_star_internal.open_item_verify_legs(NEW);
  RETURN NULL; END $$;

-- The declared stock flag of each line, only for a rule that declares one; the
-- item and receipt links, only for a rule that declares stock lines (keys absent,
-- not null, otherwise, so undeclared facts and plans are unchanged).
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; tax jsonb := binding->'tax'; posting jsonb := item->'posting';
  header jsonb; child jsonb; rel jsonb; fields jsonb; cells jsonb; children jsonb; facts jsonb;
  stock_lines jsonb := posting#>'{counterRole,stockLines}'; item_link text; receipt_link text; BEGIN
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') INTO fields FROM jsonb_array_elements(header->'columns') c;
  EXECUTE format('SELECT to_jsonb(h) || jsonb_build_object(''currentWrite'', xmin = pg_current_xact_id_if_assigned()::xid)
    FROM north_star_module.%I h WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    header->>'physicalTableName') INTO cells USING t,e,item_id,company;
  IF cells IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := jsonb_build_object('revision',cells->'revision','currentWrite',cells->'currentWrite',
    'state',cells->(fields->>(item->>'stateFieldId')), 'currency',cells->(fields->>(item->>'currencyFieldId')),
    'day',cells->(fields->>(posting->>'documentDateFieldId')), 'taxPoint',cells->(fields->>(tax->>'taxPointFieldId')),
    'subtotal',cells->(fields->>(item->>'subtotalFieldId')), 'total',cells->(fields->>(item->>'totalFieldId')),
    'taxTotal',cells->(fields->>(tax->>'taxTotalFieldId')));
  IF item ? 'lines' THEN
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}'
      AND r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=item->>'entityId' AND r->>'sourceEntityId'=item#>>'{lines,entityId}';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
    SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') INTO fields FROM jsonb_array_elements(child->'columns') c;
    IF stock_lines IS NOT NULL THEN
      SELECT r#>>'{relationColumn,physicalName}' INTO STRICT item_link FROM jsonb_array_elements(storage->'relations') r
        WHERE r->>'relationId'=stock_lines->>'itemFieldId' AND r->>'sourceEntityId'=rel->>'sourceEntityId';
      SELECT r#>>'{relationColumn,physicalName}' INTO STRICT receipt_link FROM jsonb_array_elements(storage->'relations') r
        WHERE r->>'relationId'=stock_lines->>'receiptLink' AND r->>'sourceEntityId'=rel->>'sourceEntityId'; END IF;
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''lineId'',record_id,''base'',to_jsonb(l)->>$5,
      ''role'',CASE WHEN $6::text IS NULL THEN $7 ELSE to_jsonb(l)->>$6 END,''code'',to_jsonb(l)->>$8,
      ''reason'',btrim(to_jsonb(l)->>$9),''exemptComponents'',to_jsonb(l)->>$10)
      || CASE WHEN $11::text IS NULL THEN ''{}''::jsonb ELSE jsonb_build_object(''stock'',to_jsonb(l)->$11) END
      || CASE WHEN $12::text IS NULL THEN ''{}''::jsonb ELSE jsonb_build_object(''item'',to_jsonb(l)->>$12,''receipt'',to_jsonb(l)->>$13) END
      ORDER BY record_id),''[]'')
      FROM north_star_module.%I l WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
      child->>'physicalTableName',rel#>>'{relationColumn,physicalName}') INTO children USING t,e,item_id,company,
      fields->>(item#>>'{lines,amountFieldId}'), fields->>(posting#>>'{counterRole,lineRoleFieldId}'), posting#>>'{counterRole,defaultRoleId}',
      fields->>(tax->>'lineTaxCodeFieldId'),fields->>(tax->>'lineExemptionReasonFieldId'),fields->>(tax->>'lineExemptComponentsFieldId'),
      fields->>(posting#>>'{counterRole,stockLineFieldId}'),item_link,receipt_link;
  ELSE
    children := jsonb_build_array(jsonb_build_object('base',cells->(fields->>(item->>'amountFieldId')),
      'role',posting#>>'{counterRole,defaultRoleId}')); END IF;
  RETURN facts || jsonb_build_object('lines',children); END $$;

-- What a stock line is, in one place (BILL-CLAIM amendment 1): the refusal below
-- and the bill's claim admission (BC-1b) both call it. In a company enrolled in
-- stock accounting a line is stock if its flag is true, its receipt link is set,
-- or it names an item that has a movement in that company or is not declared
-- non-stock (no declaration yet: every named item). A line naming no item is
-- stock only by its flag or receipt link (amendment 20). Not enrolled: never.
CREATE FUNCTION north_star_internal.open_item_stock_line(company uuid, line jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company))
    AND (line->'stock' = 'true'::jsonb
      OR line->>'receipt' IS NOT NULL
      OR (line->>'item' IS NOT NULL AND (line->'nonStock' IS DISTINCT FROM 'true'::jsonb
        OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,(line->>'item')::uuid))))) $$;

-- One economic plan for preview and post (0103), plus the stock-bill guard.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; posting jsonb := item->'posting'; currency text := facts->>'currency';
  day date := north_star_internal.ledger_civil_date(facts->>'day'); period platform.ledger_companies; map_version bigint; minor smallint;
  subtotal numeric; tax numeric; total numeric; control text; disposition text; leg record; account uuid; candidates uuid[];
  payable boolean := item->>'direction' = 'payable';
  control_role text := CASE WHEN payable THEN 'northstar.ledger:role.payable' ELSE 'northstar.ledger:role.receivable' END;
  allocations jsonb := coalesce(facts->'allocations','[]'); legs jsonb := '[]'; plan jsonb; account_role text; BEGIN
  SELECT * INTO period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company);
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  IF map_version IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF (item->>'scale')::int > minor OR (binding ? 'tax' AND (item->>'scale')::int <> minor) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
  IF day > north_star_internal.ledger_business_day(company,statement_timestamp()) THEN RAISE EXCEPTION 'openItemPost.forwardDate'; END IF;
  IF day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %',period.closed_through; END IF;
  IF day < period.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  control := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
  IF payable THEN control := CASE control WHEN 'D' THEN 'C' WHEN 'C' THEN 'D' END; END IF;
  IF control IS NULL OR (item->>'direction' IN ('payable','receivable')) IS NOT TRUE OR posting IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  -- This applies even before books start and for a zero-total document.
  IF payable AND EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
      WHERE l->>'role' IN ('northstar.ledger:role.inventory_asset','northstar.ledger:role.cost_of_sales')) THEN
    RAISE EXCEPTION 'openItemPost.directStockCounter'; END IF;
  -- ACCT-DOC-CORE: a stock line, in a company enrolled in stock accounting,
  -- takes no expense counter until stock claims have an issuer.
  -- Opt-in: a posting rule declaring neither the flag nor stock lines reads nothing here.
  IF posting#>'{counterRole}' ?| ARRAY['stockLineFieldId','stockLines'] THEN
    SELECT min(r.role_id) INTO account_role FROM jsonb_array_elements(facts->'lines') l
      JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE r.role_class = 'expense' AND north_star_internal.open_item_stock_line(company,l);
    IF account_role IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.stockLineExpense: %',account_role; END IF; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE NOT EXISTS (SELECT FROM platform.ledger_core_roles r
      WHERE r.role_id=l->>'role' AND r.control_subledger_id IS NULL AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
        AND posting#>'{counterRole,allowedRoleIds}' ? r.role_id)) THEN RAISE EXCEPTION 'openItemPost.lineRoleInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l->>'base' IS NULL OR (l->>'base')::numeric < 0) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  SELECT coalesce(sum((c->>'tax')::numeric),0) INTO tax FROM jsonb_array_elements(components) c;
  IF subtotal IS NULL THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  IF payable THEN
    -- An absent allocation on historical input evidence is unknown, including a fully recoverable line.
    IF EXISTS (SELECT FROM jsonb_array_elements(allocations) p WHERE p->>'nonRecoverable' IS NULL) THEN
      RAISE EXCEPTION 'openItemPost.allocationMissing'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(components) c FULL JOIN
        (SELECT p->>'componentId' AS component_id, sum((p->>'nonRecoverable')::numeric) AS cost
         FROM jsonb_array_elements(allocations) p GROUP BY 1) allocated ON allocated.component_id=c->>'componentId'
        WHERE allocated.cost IS DISTINCT FROM (c->>'tax')::numeric - (c->>'recoverable')::numeric) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  total := subtotal + tax;
  disposition := CASE WHEN period.books_start IS NULL THEN 'booksNotStarted' WHEN total=0 THEN 'zeroTotal' ELSE 'posted' END;
  IF disposition='posted' THEN
    FOR leg IN SELECT * FROM (
      SELECT l->>'role' AS role_id,NULL::text AS qualifier,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l LEFT JOIN
          (SELECT p->>'lineId' AS line_id, sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(allocations) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        GROUP BY 1
      UNION ALL SELECT CASE WHEN payable THEN 'northstar.ledger:role.tax_recoverable' ELSE 'northstar.ledger:role.tax_payable' END,
        c->>'componentId', (CASE WHEN payable THEN c->>'recoverable' ELSE c->>'tax' END)::numeric FROM jsonb_array_elements(components) c
      UNION ALL SELECT control_role,NULL,total
    ) amounts WHERE amounts.amount>0 ORDER BY role_id,qualifier LOOP
      SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
        WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
          AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
          AND (b.currency_code=currency OR b.currency_code IS NULL)
        ORDER BY b.currency_code NULLS LAST LIMIT 1;
      IF account IS NULL AND leg.qualifier IS NULL THEN
        SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active;
        IF cardinality(candidates)>1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF;
        account := candidates[1]; END IF;
      IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % %',leg.role_id,coalesce(leg.qualifier,''); END IF;
      IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.kind_role_id)=
          (t,e,company,account,leg.role_id) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
      legs := legs || jsonb_build_array(jsonb_build_object('accountId',account,'roleId',leg.role_id,'qualifier',leg.qualifier,
        'amount',north_star_internal.ledger_minor_units(leg.amount,minor)::text,'side',CASE WHEN leg.role_id=control_role THEN control
          WHEN control='D' THEN 'C' ELSE 'D' END)); END LOOP; END IF;
  plan := jsonb_build_object('tenant',t,'environment',e,'company',company,'entity',item->>'entityId','recordId',item_id,
    'currency',currency,'date',day,'mapVersion',map_version,'disposition',disposition,'legs',legs,'total',total::text);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_legs(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_stock_line(uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) TO north_star_runtime;
