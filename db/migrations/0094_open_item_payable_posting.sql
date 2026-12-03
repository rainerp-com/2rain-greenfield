-- G12 slice 3. Payable control is supplier-owned on guarded issue and void.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(
  company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3: one writer call per transaction (see header).
  IF current_setting('north_star.ledger_entry_written', true) = 'yes' THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_typeof(date_basis) IS DISTINCT FROM 'object'
     OR jsonb_typeof(coalesce(provenance, '{}')) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(date_basis)) <> 1 THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF date_basis ? 'instant' AND (jsonb_typeof(date_basis->'instant') IS DISTINCT FROM 'string'
     OR date_basis->>'instant' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$') THEN
    RAISE EXCEPTION 'ledger.instantWithoutOffset'; END IF;
  -- Lock 3: the company closed-through row.
  SELECT * INTO period FROM platform.ledger_companies
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF date_basis ? 'instant' THEN
    entry_day := north_star_internal.ledger_business_day(company, (date_basis->>'instant')::timestamptz);
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
    ORDER BY a.account_id FOR SHARE;
  FOR line, n IN SELECT value, ordinality FROM jsonb_array_elements(lines) WITH ORDINALITY LOOP
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND NOT (kind = 'posting' AND coalesce(provenance->>'reasonCode', '') = 'openItem.void') THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF kind IN ('manual','opening') THEN
      IF acct.control_subledger_id IS NOT NULL THEN RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      line_role := acct.kind_role_id;
    ELSE
      line_role := line->>'roleId';
      SELECT r.role_class INTO line_class FROM platform.ledger_core_roles r WHERE r.role_id = line_role;
      IF kind = 'posting' AND line_class = acct.role_class AND acct.kind_role_id IS DISTINCT FROM line_role THEN
        RAISE EXCEPTION 'ledger.roleMisfit'; END IF;
      IF kind = 'posting' AND acct.control_subledger_id IS NOT NULL AND NOT (
          coalesce(provenance->>'reasonCode', '') IN ('openItem.issue','openItem.void')
          AND (line_role, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint)); END LOOP;
  -- Lock 6: balance rows, ascending, missing rows included.
  INSERT INTO platform.ledger_balances AS b (tenant_id, environment_id, company_id, account_id, currency_code,
      accounting_month, debit_total, credit_total, recorded_horizon)
    SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded
      FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      ORDER BY (a->>'accountId')::uuid
    ON CONFLICT (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month) DO UPDATE
      SET debit_total = b.debit_total + EXCLUDED.debit_total, credit_total = b.credit_total + EXCLUDED.credit_total,
          recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);
  -- Lock 7: the per-company entry-number counter, last.
  UPDATE platform.ledger_entry_counters SET last_number = last_number + 1
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) RETURNING last_number INTO entry_no;
  IF entry_no IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  -- IDs and amounts only: labels never enter the digest.
  digest := encode(sha256(convert_to(jsonb_build_object('company', company, 'kind', kind, 'currency', currency,
    'accountingDate', to_char(entry_day, 'YYYY-MM-DD'), 'lines', accepted,
    'provenance', coalesce(provenance, '{}'))::text, 'UTF8')), 'hex');
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest);
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      qualifier, side, currency_code, amount)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint FROM jsonb_array_elements(accepted) a;
  -- The projection equals the sum of lines and their greatest recorded_at,
  -- recomputed in this transaction for every row this entry touched.
  IF EXISTS (SELECT FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code, b.accounting_month) =
            (t, e, company, currency, entry_month)
        AND b.account_id IN (SELECT (a->>'accountId')::uuid FROM jsonb_array_elements(accepted) a)
        AND NOT EXISTS (SELECT FROM (
          SELECT coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debits,
                 coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits, max(x.recorded_at) AS horizon
            FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
                  (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code)
              AND x.accounting_date >= b.accounting_month
              AND x.accounting_date < b.accounting_month + interval '1 month') summed
          WHERE (summed.debits, summed.credits, summed.horizon) IS NOT DISTINCT FROM
                (b.debit_total, b.credit_total, b.recorded_horizon))) THEN
    RAISE EXCEPTION 'ledger.projectionMismatch'; END IF;
  RETURN entry; END $$;

-- Resolve the legs and construct the confirmation from the same function for
-- both preview and post. Positive qualified legs always require their component.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; posting jsonb := item->'posting'; currency text := facts->>'currency';
  day date := (facts->>'day')::date; period platform.ledger_companies; map_version bigint; minor smallint;
  subtotal numeric; tax numeric; total numeric; control text; disposition text; leg record; account uuid; candidates uuid[];
  payable boolean := item->>'direction' = 'payable';
  control_role text := CASE WHEN payable THEN 'northstar.ledger:role.payable' ELSE 'northstar.ledger:role.receivable' END;
  allocations jsonb := coalesce(facts->'allocations','[]'); legs jsonb := '[]'; plan jsonb; BEGIN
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

-- The released operation's issue permission scopes this read of the draft.
CREATE OR REPLACE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := op->'openItem'; tax := binding->'tax';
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

CREATE OR REPLACE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; tax jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; assessment platform.document_tax_assessments; components jsonb := '[]'; subtotal numeric; tax_sum numeric := 0;
  plan jsonb; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' THEN
    PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    RETURN; END IF;
  IF g.capability_id <> 'northstar.openitem:capability.open_item_issue' THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; tax := binding->'tax';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  IF (facts->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (facts->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1
      OR facts->>'state' IS DISTINCT FROM (CASE WHEN (facts->>'total')::numeric=0 THEN item#>>'{states,settled}' ELSE item#>>'{states,open}' END)
      THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE
      (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id)=(t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  PERFORM FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  PERFORM FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,open_item_post.item_id)
      AND s.released_at IS NULL AND (s.earned_through IS NULL OR s.earned_through > (facts->>'day')::date)) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  IF tax IS NOT NULL THEN
    SELECT a.* INTO assessment FROM platform.document_tax_assessments a WHERE
      (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id,a.invocation_id,a.company_id)=(t,e,item->>'entityId',item_id,g.invocation_id,company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id));
    IF NOT FOUND OR (assessment.currency_code,assessment.scale,assessment.direction,assessment.effect,assessment.subtotal,assessment.tax_point)
        IS DISTINCT FROM (facts->>'currency',(item->>'scale')::int,CASE item->>'direction' WHEN 'payable' THEN 'input' ELSE 'output' END,tax->>'effect',subtotal,
          coalesce(facts->>'taxPoint',facts->>'day')::date)
        OR assessment.tax_point_source IS DISTINCT FROM (CASE WHEN facts->>'taxPoint' IS NULL THEN 'documentDate' ELSE 'declared' END)
        THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l FULL JOIN
        (SELECT d.line_id,d.base,c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id,environment_id,code_id)
          WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) assessed
        ON assessed.line_id=(l->>'lineId')::uuid
        WHERE assessed.line_id IS NULL OR l IS NULL OR assessed.base IS DISTINCT FROM (l->>'base')::numeric
          OR assessed.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF EXISTS (SELECT FROM
        (SELECT (l->>'lineId')::uuid AS line_id, component AS component_id, l->>'reason' AS reason
          FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
            regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component <> '') stored
        FULL JOIN (SELECT c.line_id,c.component_id,c.exemption_scope,c.exemption_reason FROM platform.document_tax_line_components c
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope IS NOT NULL) assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF assessment.direction='input' THEN
      -- Enumerate the frozen code version's components so even a missing zero-cost row refuses.
      SELECT facts || jsonb_build_object('allocations',coalesce(jsonb_agg(jsonb_build_object('lineId',d.line_id,
          'componentId',k.component_id,'nonRecoverable',p.non_recoverable::text)), '[]'))
        INTO facts FROM platform.document_tax_lines d JOIN platform.tax_catalog_version_components k
          ON (k.tenant_id,k.environment_id,k.code_id,k.version)=(d.tenant_id,d.environment_id,d.code_id,d.code_version)
        LEFT JOIN platform.document_tax_line_components p
          ON (p.tenant_id,p.environment_id,p.assessment_id,p.line_id,p.component_id)=(d.tenant_id,d.environment_id,d.assessment_id,d.line_id,k.component_id)
        WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,components);
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF plan->>'disposition'='posted' THEN
    entry := north_star_internal.ledger_write_entry(company,'posting',jsonb_build_object('civil',facts->>'day'),facts->>'currency',plan->'legs',
      jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
        'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
        'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)); END IF;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,entry,facts->>'currency',nullif(plan->>'disposition','posted')); END $$;
