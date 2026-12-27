-- BILL-ACCOUNT-1: a line of a bill, an invoice, a credit or an expense may say which
-- account it goes to, by its number. Until now two active accounts of one kind, with
-- none chosen in the account map, stopped every paper that posts to that kind.
--
-- Why a migration: only the owner role reads the accounts, and the review and the post
-- run the same functions, so what a person confirms is what is written.
--
--  * The number is looked up in the paper's own company: not there, switched off, of
--    another kind than the line's, or set aside for another company is refused, with the
--    line and the number.
--  * A line that says nothing goes where it went before: the map's account, else the one
--    active account of the kind, else refused.
--  * Where no line of a paper says one, its facts, plan, digest and entry are the same
--    bytes as before.
--  * What was booked is kept by the account's ID, so a number changed later moves
--    neither a credit nor a month.
-- No role, permission, account, ledger role, tax rule or grant.

CREATE TABLE platform.open_item_line_accounts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  entry_id uuid NOT NULL, line_id uuid NOT NULL, account_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entry_id,line_id),
  FOREIGN KEY (tenant_id,environment_id,entry_id) REFERENCES platform.ledger_entries (tenant_id,environment_id,entry_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,account_id)
    REFERENCES platform.ledger_accounts (tenant_id,environment_id,company_id,account_id)
);
ALTER TABLE platform.open_item_line_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_line_accounts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_line_accounts FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.open_item_line_accounts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

-- The accounts a line may say: active, of these kinds, of this company, and not set
-- aside for another company. One text for the list a person picks from and for the check.
CREATE FUNCTION north_star_internal.open_item_accounts_offered(company uuid, kinds jsonb)
RETURNS SETOF platform.ledger_accounts LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.* FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)
      AND kinds ? a.kind_role_id AND a.active
      AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id)
          =(a.tenant_id,a.environment_id,a.company_id) AND a.account_id IN (d.due_from_account_id,d.due_to_account_id)) $$;

-- The one account of an invoice with months that a credit note names. The next run
-- lowers those months on their account, so the credit note has to take the money there
-- too. The invoice's lines without months count as well: the run gives them a share of
-- the credit, and nothing says which line a person meant. NULL where no line of the
-- invoice said an account: then all is as before.
CREATE FUNCTION north_star_internal.open_item_months_account(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS platform.ledger_accounts LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  link text := binding#>>'{item,posting,counterRole,recognition,creditsRelationId}'; stood uuid[]; a platform.ledger_accounts; BEGIN
  IF link IS NULL THEN RETURN NULL; END IF;
  -- One line that says an account gives every line of its paper one, so a month
  -- without one beside a month with one is another account, never silence.
  WITH months AS MATERIALIZED (SELECT s.account_id,s.issue_entry_id FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND (s.entity_id,s.record_id)=
      (SELECT p.entity,p.record_named FROM north_star_internal.open_item_linked_paper(storage,binding#>>'{item,entityId}',link,company,item_id) p))
  SELECT array_agg(DISTINCT x.account_id) INTO stood FROM (SELECT m.account_id FROM months m
    UNION ALL SELECT k.account_id FROM platform.open_item_line_accounts k
      WHERE (k.tenant_id,k.environment_id,k.company_id)=(t,e,company) AND k.entry_id IN (SELECT m.issue_entry_id FROM months m)) x;
  IF stood IS NULL OR stood = ARRAY[NULL::uuid] THEN RETURN NULL; END IF;
  -- The refusal names the way out that is there: such a credit note by itself, where the
  -- link may stay empty and its lines say their account; else only a new invoice.
  IF cardinality(stood) > 1 THEN RAISE EXCEPTION 'recognition.creditAccounts: %', CASE
      WHEN binding#>'{item,posting,counterRole,lineAccountFieldId}' IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(storage->'relations') r
        WHERE r->>'relationId'=link AND r#>>'{relationColumn,nullable}'='true') THEN 'apart' ELSE 'again' END; END IF;
  SELECT * INTO STRICT a FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,company,stood[1]);
  IF NOT a.active THEN RAISE EXCEPTION 'openItemPost.creditAccountRetired: % %', a.account_code, a.label; END IF;
  RETURN a; END $$;

-- Each line with the account it says. Once one line says one, a silent line gets the
-- account it would go to anyway, so both stand in one amount where that is the same;
-- where there is no such account the plan refuses it as before. A credit note on an
-- invoice with months takes theirs, and may say no other.
CREATE FUNCTION north_star_internal.open_item_line_accounts(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; field text := binding#>>'{item,posting,counterRole,lineAccountFieldId}'; names jsonb; said jsonb;
  line jsonb; code text; a platform.ledger_accounts; account uuid; candidates uuid[]; lines jsonb := '[]'; months platform.ledger_accounts; BEGIN
  IF NOT item ? 'lines' THEN RETURN facts; END IF;
  months := north_star_internal.open_item_months_account(binding, storage, item_id, company);
  IF field IS NULL AND months.account_id IS NULL THEN RETURN facts; END IF;
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  IF field IS NULL THEN said := '{}';
  ELSE EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, btrim(%1$I)), ''{}'') FROM north_star_module.%2$I
      WHERE (tenant_id,environment_id,%3$I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL AND btrim(%1$I) <> ''''',
    names#>>ARRAY['at', field], names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}']) INTO said USING t, e, item_id, company; END IF;
  IF said = '{}' AND months.account_id IS NULL THEN RETURN facts; END IF;
  FOR line IN SELECT l FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n) ORDER BY n LOOP
    -- A kind the line may not use is refused by the plan, in its own words.
    IF NOT coalesce(binding#>'{item,posting,counterRole,allowedRoleIds}' ? (line->>'role'), false) THEN
      lines := lines || jsonb_build_array(line); CONTINUE; END IF;
    code := said->>(line->>'lineId'); account := NULL;
    IF code IS NOT NULL THEN
      SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_code)=(t,e,company,code);
      IF NOT FOUND THEN RAISE EXCEPTION 'openItemPost.lineAccountUnknown: % % %', line->>'lineId', line->>'role', code; END IF;
      IF NOT a.active THEN RAISE EXCEPTION 'openItemPost.lineAccountRetired: % % %', line->>'lineId', line->>'role', code; END IF;
      IF a.kind_role_id IS DISTINCT FROM line->>'role' THEN
        RAISE EXCEPTION 'openItemPost.lineAccountKind: % % %', line->>'lineId', line->>'role', code; END IF;
      IF NOT EXISTS (SELECT FROM north_star_internal.open_item_accounts_offered(company, jsonb_build_array(line->'role')) o WHERE o.account_id = a.account_id) THEN
        RAISE EXCEPTION 'openItemPost.lineAccountReserved: % % %', line->>'lineId', line->>'role', code; END IF;
      account := a.account_id;
    ELSIF months.account_id IS NOT NULL THEN account := months.account_id;
    ELSE
      SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
        WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,line->>'role') AND b.qualifier IS NULL
          AND (b.currency_code=facts->>'currency' OR b.currency_code IS NULL) ORDER BY b.currency_code NULLS LAST LIMIT 1;
      IF account IS NULL THEN
        SELECT array_agg(x.account_id) INTO candidates FROM platform.ledger_accounts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.kind_role_id)=(t,e,company,line->>'role') AND x.active;
        IF cardinality(candidates) = 1 THEN account := candidates[1]; END IF; END IF; END IF;
    IF months.account_id IS NOT NULL AND (account IS DISTINCT FROM months.account_id OR months.kind_role_id IS DISTINCT FROM line->>'role') THEN
      RAISE EXCEPTION 'recognition.creditAccount: % %', months.account_code, months.label; END IF;
    lines := lines || jsonb_build_array(line || CASE WHEN account IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('account', account) END); END LOOP;
  RETURN facts || jsonb_build_object('lines', lines); END $$;

-- 0338's facts: what a line says of its account is looked up first, so a credit and a mark find it there.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_saved_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_marked_facts(binding,storage,item_id,company,
    north_star_internal.open_item_credited_roles(binding,storage,item_id,company,
      north_star_internal.open_item_line_accounts(binding,storage,item_id,company,
        north_star_internal.open_item_post_line_facts(binding,storage,item_id,company))));
  link_id text := binding#>>'{item,posting,counterRole,costObjectLink}'; rel jsonb; link jsonb; child jsonb; linked jsonb; BEGIN
  IF link_id IS NULL OR NOT (binding->'item' ? 'lines') THEN RETURN facts; END IF;
  SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=binding#>>'{item,lines,relationId}'
    AND r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=binding#>>'{item,entityId}';
  SELECT r INTO STRICT link FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=link_id
    AND r->>'sourceEntityId'=rel->>'sourceEntityId' AND r->>'ownership'='reference';
  SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text,%I),''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL AND %I IS NOT NULL',
    link#>>'{relationColumn,physicalName}',child->>'physicalTableName',rel#>>'{relationColumn,physicalName}',
    link#>>'{relationColumn,physicalName}') INTO linked USING t,e,item_id,company;
  RETURN facts || jsonb_build_object('lines',(SELECT coalesce(jsonb_agg(CASE WHEN linked ? (l->>'lineId') THEN
      l || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',link->>'targetEntityId',
        'recordId',linked->>(l->>'lineId'))) ELSE l END ORDER BY n),'[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l,n))); END $$;

-- 0181's facts: a line that clears goods which came in goes where those goods wait, and nowhere a person picks.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claim_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE facts jsonb:=north_star_internal.open_item_post_saved_facts(binding,storage,item_id,company); claims jsonb; BEGIN
  claims:=north_star_internal.bill_issue_exact_claims(binding,storage,item_id,company,facts);
  IF claims IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l ? 'account') THEN
    RAISE EXCEPTION 'openItemPost.lineAccountGoods'; END IF;
  RETURN CASE WHEN claims IS NULL THEN facts ELSE facts || jsonb_build_object('billClaims',claims) END; END $$;

-- 0238's plan: one leg for each kind of account and each account its lines say.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_account_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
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
      SELECT l->>'role' AS role_id,NULL::text AS qualifier,(l->>'account')::uuid AS said,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l LEFT JOIN
          (SELECT p->>'lineId' AS line_id, sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(allocations) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        GROUP BY 1,3
      UNION ALL SELECT CASE WHEN payable THEN 'northstar.ledger:role.tax_recoverable' ELSE 'northstar.ledger:role.tax_payable' END,
        c->>'componentId',NULL, (CASE WHEN payable THEN c->>'recoverable' ELSE c->>'tax' END)::numeric FROM jsonb_array_elements(components) c
      UNION ALL SELECT control_role,NULL,NULL,total
    ) amounts WHERE amounts.amount>0 ORDER BY role_id,qualifier,(SELECT x.account_code FROM platform.ledger_accounts x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,company,amounts.said)) LOOP
      account := CASE WHEN leg.said IS NOT NULL THEN leg.said WHEN leg.role_id='northstar.ledger:role.cash' AND leg.qualifier IS NULL
        THEN north_star_internal.open_item_chosen_cash(item_id) END;
      IF account IS NULL THEN
        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
            AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
            AND (b.currency_code=currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1; END IF;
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

-- 0326's plan: the marks part the leg of their own account.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_marked_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; minor smallint; legs jsonb := '[]'; leg jsonb; part record; parts bigint; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l ?| ARRAY['costObject','dimensions','paperDimensions']) THEN
    RETURN north_star_internal.open_item_post_role_plan(binding,company,item_id,facts,components); END IF;
  -- The role plan prices, dates and checks the document exactly as before,
  -- on the same lines without their marks.
  plan := north_star_internal.open_item_post_role_plan(binding,company,item_id,
    facts || jsonb_build_object('lines',(SELECT jsonb_agg(l - 'costObject' - 'dimensions' - 'paperDimensions' ORDER BY n)
      FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l,n))),components);
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l LEFT JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE l ? 'costObject' AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') THEN
    RAISE EXCEPTION 'openItemPost.costObjectRole'; END IF;
  -- What the paper gives passes a balance line by; what the line names itself does not.
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l LEFT JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE l ? 'dimensions' AND (r.role_class IN ('income','expense') AND r.control_subledger_id IS NULL) IS NOT TRUE) THEN
    RAISE EXCEPTION 'openItemPost.dimensionRole'; END IF;
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code=plan->>'currency';
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    IF leg->'qualifier' <> 'null'::jsonb OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
        WHERE l->>'role'=leg->>'roleId' AND coalesce(l->>'account',leg->>'accountId')=leg->>'accountId' AND north_star_internal.open_item_line_mark(l) <> '{}') THEN
      legs := legs || jsonb_build_array(leg); CONTINUE; END IF;
    parts := 0;
    FOR part IN SELECT mark,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL north_star_internal.open_item_line_mark(l) mark LEFT JOIN
          (SELECT p->>'lineId' AS line_id,sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(coalesce(facts->'allocations','[]')) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        WHERE l->>'role'=leg->>'roleId' AND coalesce(l->>'account',leg->>'accountId')=leg->>'accountId' GROUP BY 1 HAVING sum((l->>'base')::numeric + coalesce(cost.amount,0)) > 0
        ORDER BY mark ? 'costObject',mark#>>'{costObject,entityId}' COLLATE "C",mark#>>'{costObject,recordId}' COLLATE "C",mark::text COLLATE "C" LOOP
      parts := parts + north_star_internal.ledger_minor_units(part.amount,minor);
      legs := legs || jsonb_build_array(jsonb_set(leg,'{amount}',to_jsonb(north_star_internal.ledger_minor_units(part.amount,minor)::text))
        || part.mark); END LOOP;
    IF parts IS DISTINCT FROM (leg->>'amount')::bigint THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs',legs);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0348's credit line by line: each line goes back to the account its invoice line was booked on, as kept at the issue.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_credited_roles(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; credits jsonb := item->'credits'; invoice jsonb := credits->'invoice'; names jsonb; billed uuid; entry uuid;
  payable boolean := item->>'direction' = 'payable'; issued jsonb; rule jsonb; chosen text; col text; lines jsonb; taken jsonb; ours jsonb; books jsonb; minor smallint;
  assessed uuid; kept jsonb; BEGIN
  IF credits IS NULL THEN RETURN facts; END IF;
  names := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    names#>>ARRAY['at', credits->>'invoiceRelationId'], names->>'table') INTO billed USING t, e, item_id, company;
  entry := north_star_internal.open_item_issue_entry(company, invoice->>'entityId', billed);
  -- Without an invoice in the books the credit is refused in words by its plan.
  IF entry IS NULL THEN RETURN facts; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id, a.environment_id, a.company_id, a.entry_id, a.split) = (t, e, company, entry, 'bill')) THEN
    RAISE EXCEPTION 'openItemPost.creditOtherPrice'; END IF;
  issued := north_star_internal.open_item_issued_under(company, invoice->>'entityId', billed);
  rule := issued->'counterRole';
  IF rule IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  chosen := rule->>'lineRoleFieldId';
  names := north_star_internal.open_item_credit_names(storage, invoice#>>'{lines,entityId}');
  IF chosen IS NOT NULL THEN
    -- A design put back since may no longer name the field; its column stays.
    col := coalesce(names#>>ARRAY['at', chosen], north_star_internal.open_item_credit_names(
      north_star_internal.ledger_release_projection((issued->>'releaseId')::uuid, 'northstar.compiler:projection-family.storage-target'),
      invoice#>>'{lines,entityId}')#>>ARRAY['at', chosen]);
    IF col IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF; END IF;
  EXECUTE format('SELECT coalesce(jsonb_object_agg(l.record_id::text, jsonb_build_object(''amount'', l.%I::text,
        ''role'', CASE WHEN $5::text IS NULL THEN $6 ELSE to_jsonb(l)->>$5 END)), ''{}'') FROM north_star_module.%I l
      WHERE (l.tenant_id,l.environment_id,l.%I,l.legal_entity_id)=($1,$2,$3,$4) AND l.archived_at IS NULL',
    names#>>ARRAY['at', invoice#>>'{lines,amountFieldId}'], names->>'table', names#>>ARRAY['at', invoice#>>'{lines,relationId}'])
    INTO lines USING t, e, billed, company, col, rule->>'defaultRoleId';
  SELECT jsonb_object_agg(k.line_id, k.account_id) INTO kept FROM platform.open_item_line_accounts k
    WHERE (k.tenant_id, k.environment_id, k.company_id, k.entry_id) = (t, e, company, entry);
  IF kept IS NOT NULL THEN
    SELECT jsonb_object_agg(l.key, l.value || CASE WHEN kept ? l.key THEN jsonb_build_object('account', kept->l.key) ELSE '{}'::jsonb END) INTO lines
      FROM jsonb_each(lines) l; END IF;
  assessed := north_star_internal.tax_live_assessment(company, invoice->>'entityId', billed);
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_entries x JOIN platform.ledger_currencies c USING (currency_code)
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, entry);
  -- Tax nobody claims back is part of what a supplier's line cost.
  SELECT jsonb_object_agg(role, amount) INTO ours FROM (
    SELECT coalesce(l.value->>'role', '') || coalesce(' ' || (l.value->>'account'), '') AS role, north_star_internal.ledger_minor_units(sum((l.value->>'amount')::numeric
        + CASE WHEN payable THEN coalesce((SELECT sum(p.non_recoverable) FROM platform.document_tax_line_components p
            WHERE (p.tenant_id, p.environment_id, p.assessment_id, p.line_id) = (t, e, assessed, l.key::uuid)), 0) ELSE 0 END), minor) AS amount
      FROM jsonb_each(lines) l GROUP BY 1) s WHERE amount <> 0;
  SELECT jsonb_object_agg(role_id, amount) INTO books FROM (
    SELECT l.role_id || CASE WHEN kept IS NULL THEN '' ELSE ' ' || l.account_id END AS role_id, sum(CASE l.side WHEN CASE WHEN payable THEN 'D' ELSE 'C' END THEN l.amount ELSE -l.amount END)::bigint AS amount FROM platform.ledger_lines l
      WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, entry)
        AND l.role_id NOT IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.tax_payable',
          'northstar.ledger:role.payable', 'northstar.ledger:role.tax_recoverable') GROUP BY 1) s;
  IF ours IS DISTINCT FROM books THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, %I::text), ''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    names#>>ARRAY['at', credits->>'lineRelationId'], names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}'])
    INTO taken USING t, e, item_id, company;
  -- The asset register keeps what a machine cost by itself, whether it is registered
  -- already or later: its account is never lowered beside it.
  IF EXISTS (SELECT FROM jsonb_each_text(taken) l WHERE lines#>>ARRAY[l.value, 'role'] = 'northstar.ledger:role.fixed_asset') THEN
    -- Only the sentence asks the register: a sold or scrapped asset is never withdrawn,
    -- and its number is told to who may see the register.
    RAISE EXCEPTION 'openItemPost.creditAssetLine: %', (SELECT CASE WHEN bool_or(a.disposed_on IS NOT NULL) THEN 'disposed'
        WHEN NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
          OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')) THEN 'ask'
        ELSE coalesce(string_agg('#' || n.asset_number, ', ' ORDER BY n.asset_number), '') END
      FROM platform.fixed_assets a LEFT JOIN platform.fixed_asset_numbers n USING (tenant_id, environment_id, company_id, asset_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (t, e, company, entry) AND a.withdrawn_at IS NULL); END IF;
  -- A line of another invoice keeps the credit's own role; the plan refuses it.
  RETURN facts || jsonb_build_object('lines', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('role',
        coalesce(lines#>>ARRAY[taken->>(l->>'lineId'), 'role'], l->>'role'))
        || CASE WHEN lines#>ARRAY[taken->>(l->>'lineId'), 'account'] IS NULL THEN '{}'::jsonb
          ELSE jsonb_build_object('account', lines#>ARRAY[taken->>(l->>'lineId'), 'account']) END ORDER BY n), '[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END $$;

-- 0338's plan of such a credit: where its lines name an account, that one has to be in use and is the one lowered.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_base_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice jsonb := facts->'creditedInvoice'; plan jsonb; over record; entry uuid; legs jsonb := '[]'; leg jsonb; booked uuid[]; retired text; own numeric; others numeric; BEGIN
  IF NOT (binding->'item') ? 'credits' THEN
    RETURN north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts, components); END IF;
  IF invoice IS NULL OR (invoice->>'found')::boolean IS DISTINCT FROM true OR (invoice->>'live')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceUnavailable'; END IF;
  IF (invoice->>'sameParty')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditPartyDiffers'; END IF;
  IF (invoice->>'sameCurrency')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditCurrencyDiffers'; END IF;
  IF invoice->>'day' IS NULL OR facts->>'day' IS NULL OR (facts->>'day')::date < (invoice->>'day')::date THEN
    RAISE EXCEPTION 'openItemPost.creditBeforeInvoice'; END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id,a.environment_id,a.assessment_id)
      =(t,e,north_star_internal.tax_live_assessment(company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid)) AND a.tax_total > 0) THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceTaxed'; END IF;
  IF jsonb_array_length(invoice->'lines') = 0 OR EXISTS (SELECT FROM jsonb_array_elements(invoice->'lines') l
      WHERE l->>'document' IS DISTINCT FROM invoice->>'recordId' OR l->>'billed' IS NULL) THEN
    RAISE EXCEPTION 'openItemPost.creditLineOfAnotherInvoice'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(invoice->'lines') l WHERE l->>'taken' IS NULL OR (l->>'taken')::numeric <= 0) THEN
    RAISE EXCEPTION 'openItemPost.creditAmountMissing'; END IF;
  SELECT s.taken, greatest(s.billed - s.prior, 0) AS remaining INTO over FROM (
    SELECT sum((l->>'taken')::numeric) AS taken, max((l->>'billed')::numeric) AS billed,
        max(coalesce((invoice->'prior'->>(l->>'line'))::numeric, 0)) AS prior
      FROM jsonb_array_elements(invoice->'lines') l GROUP BY l->>'line') s
    WHERE s.taken + s.prior > s.billed ORDER BY s.billed - s.prior LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverLine: % % %', facts->>'currency', over.remaining, over.taken; END IF;
  SELECT sum((l->>'taken')::numeric) + (SELECT coalesce(sum((c->>'tax')::numeric), 0) FROM jsonb_array_elements(components) c)
    INTO own FROM jsonb_array_elements(invoice->'lines') l;
  SELECT coalesce(sum((c->>'amount')::numeric), 0) INTO others FROM jsonb_array_elements(invoice->'otherCredits') c;
  IF own + others > (invoice->>'billed')::numeric IS NOT FALSE THEN
    RAISE EXCEPTION 'openItemPost.creditOverInvoice: % % %', facts->>'currency',
      greatest((invoice->>'billed')::numeric - others, 0), own; END IF;
  SELECT x.entry_id INTO entry FROM platform.ledger_entries x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code)=
      (t,e,company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid,'openItem.issue')
      AND x.entry_kind = 'posting';
  SELECT a.account_code || ' ' || a.label INTO retired FROM platform.ledger_lines l
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) AND NOT a.active
      AND (l.role_id IN ('northstar.ledger:role.receivable','northstar.ledger:role.tax_payable',
          'northstar.ledger:role.payable','northstar.ledger:role.tax_recoverable')
        OR l.role_id IN (SELECT c->>'role' FROM jsonb_array_elements(facts->'lines') c WHERE coalesce(c->>'account', l.account_id::text) = l.account_id::text)) ORDER BY a.account_code LIMIT 1;
  IF retired IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.creditAccountRetired: %', retired; END IF;
  -- The credit's own rule names one account, whatever the invoice's lines chose. What
  -- it may lower is exactly what its lines are proven to have been booked on.
  plan := north_star_internal.open_item_post_scheduled_plan(CASE WHEN entry IS NULL THEN binding
      ELSE jsonb_set(binding, '{item,posting,counterRole,allowedRoleIds}',
        (SELECT jsonb_agg(DISTINCT c->'role') FROM jsonb_array_elements(facts->'lines') c)) END,
    company, item_id, facts - 'creditedInvoice', components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF entry IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
  -- One leg for each kind of account the credited lines were booked on, and a tax
  -- by its own qualifier: each goes back to the one account the entry has for it.
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    SELECT array_agg(DISTINCT l.account_id) INTO booked FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id,l.role_id)=(t,e,entry,leg->>'roleId')
        AND l.qualifier IS NOT DISTINCT FROM leg->>'qualifier' AND l.side <> leg->>'side'
        AND (l.account_id = (leg->>'accountId')::uuid OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') c
          WHERE c->>'role' = leg->>'roleId' AND c ? 'account'));
    IF coalesce(cardinality(booked), 0) <> 1 THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
    legs := legs || jsonb_build_array(leg || jsonb_build_object('accountId', booked[1])); END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs', legs, 'creditedInvoice', invoice->'recordId',
    'otherCredits', invoice->'otherCredits');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- Months: each share goes to the account its line said, kept with the schedule.
ALTER TABLE platform.ledger_recognition_schedule ADD COLUMN account_id uuid,
  ADD CONSTRAINT ledger_recognition_schedule_account FOREIGN KEY (tenant_id,environment_id,company_id,account_id)
    REFERENCES platform.ledger_accounts (tenant_id,environment_id,company_id,account_id);

-- The account a due share goes to: the one its line said, still in use, else the kind's, as before.
CREATE FUNCTION north_star_internal.ledger_recognition_account(company uuid, role text, currency text, said uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.ledger_accounts; BEGIN
  IF said IS NULL THEN RETURN north_star_internal.ledger_recognition_account(company, role, currency); END IF;
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id,x.kind_role_id)
    = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,said,role);
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  IF NOT a.active THEN RAISE EXCEPTION 'recognition.accountRetired: % %', a.account_code, a.label; END IF;
  RETURN said; END $$;

-- 0326's schedules, with the account of the line.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_lines(binding jsonb, facts jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE schedule jsonb := north_star_internal.ledger_recognition_dated_lines(binding, facts); BEGIN
  IF schedule IS NULL OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
      WHERE l ?| ARRAY['costObject','dimensions','paperDimensions','account']) THEN RETURN schedule; END IF;
  RETURN (SELECT coalesce(jsonb_agg(s || north_star_internal.open_item_line_mark(l)
      || CASE WHEN l ? 'account' THEN jsonb_build_object('accountId', l->'account') ELSE '{}'::jsonb END ORDER BY n), '[]')
    FROM jsonb_array_elements(schedule) WITH ORDINALITY x(s, n)
    JOIN jsonb_array_elements(facts->'lines') l ON l->>'lineId' = s->>'lineId'); END $$;

-- 0326's plan of a paper with months: the holding line waits on the holding account, whatever its line said.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_scheduled_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE holding text := binding#>>'{item,posting,counterRole,recognition,holdingRoleId}';
  deferred text := coalesce(holding, 'northstar.ledger:role.deferred_revenue'); saved jsonb := facts - 'recognition' - 'credits' - 'party';
  schedule jsonb; plan jsonb; leg jsonb; BEGIN
  schedule := north_star_internal.ledger_recognition_lines(binding, facts);
  IF schedule IS NULL THEN
    IF facts ? 'credits' THEN PERFORM north_star_internal.ledger_recognition_credit_record(company, facts); END IF;
    RETURN north_star_internal.open_item_post_claim_plan(binding, company, item_id, saved, components); END IF;
  IF binding#>>'{item,direction}' IS DISTINCT FROM (CASE WHEN holding IS NULL THEN 'receivable' ELSE 'payable' END) OR binding#>>'{item,side}' IS DISTINCT FROM 'debit' THEN
    RAISE EXCEPTION 'recognition.unsupported'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved->'lines') l WHERE l->>'role' = deferred) THEN
    RAISE EXCEPTION 'recognition.lineRoleDeferred'; END IF;
  plan := north_star_internal.open_item_post_claim_plan(
    jsonb_set(binding, '{item,posting,counterRole,allowedRoleIds}',
      (binding#>'{item,posting,counterRole,allowedRoleIds}') || to_jsonb(deferred)),
    company, item_id,
    saved || jsonb_build_object('lines', (SELECT jsonb_agg(CASE WHEN d->>'start' IS NULL THEN l
        ELSE (l - 'costObject' - 'dimensions' - 'paperDimensions' - 'account') || jsonb_build_object('role', deferred) END ORDER BY l->>'lineId')
      FROM jsonb_array_elements(saved->'lines') l
      LEFT JOIN jsonb_array_elements(facts->'recognition') d ON d->>'lineId' = l->>'lineId')),
    components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF holding IS NOT NULL THEN
    -- Tax nobody claims back is part of the cost, and the months know the net only.
    IF EXISTS (SELECT FROM jsonb_array_elements(coalesce(facts->'allocations', '[]')) x
        JOIN jsonb_array_elements(schedule) s ON s->>'lineId' = x->>'lineId' WHERE (x->>'nonRecoverable')::numeric <> 0) THEN
      RAISE EXCEPTION 'recognition.costLineTaxed'; END IF;
    -- Each month needs one account to go to. Asked now, or the company's one run and
    -- Close would stop for this bill at the end of the month.
    PERFORM north_star_internal.ledger_recognition_account(company, x.role, facts->>'currency', x.said)
      FROM (SELECT DISTINCT s->>'roleId' AS role, (s->>'accountId')::uuid AS said FROM jsonb_array_elements(schedule) s) x; END IF;
  SELECT l INTO leg FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId' = deferred;
  -- The deferred credit is exactly the scheduled lines, to the minor unit.
  IF coalesce((leg->>'amount')::bigint, 0) IS DISTINCT FROM
       (SELECT coalesce(sum((s->>'amount')::bigint), 0) FROM jsonb_array_elements(schedule) s)
     OR EXISTS (SELECT FROM jsonb_array_elements(schedule) s
       WHERE (s->>'amount')::bigint IS DISTINCT FROM
         (SELECT sum((p->>'amount')::bigint) FROM jsonb_array_elements(s->'periods') p)) THEN
    RAISE EXCEPTION 'recognition.totalMismatch'; END IF;
  plan := (plan - 'postingDigest') || jsonb_build_object('recognition',
    jsonb_build_object('deferredAccountId', leg->'accountId', 'lines', schedule));
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- 0198's months that are due (0294 renamed it), and 0294's rest of one bill.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_due_by_day(company uuid, currency text, day date)
RETURNS TABLE (kind text, schedule_id uuid, record_id uuid, line_id uuid, period_index integer, accounting_date date,
  amount_minor bigint, deferred_account_id uuid, revenue_account_id uuid, sequence integer, credit_record_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  pending jsonb := '{}'; rows jsonb := '[]'; r record; c record; ln record; u record; share bigint; reduction bigint;
  remaining bigint; running numeric; before bigint; cut bigint; account uuid; BEGIN
  -- restore
  FOR r IN SELECT s.schedule_id AS sid, s.record_id AS rid, s.line_id AS lid, s.period_index AS pidx, s.accounting_date AS adate,
      s.deferred_account_id AS dacc, x.credit_record_id AS cid, x.standing, x.account, x.prior
    FROM platform.ledger_recognition_schedule s
    JOIN LATERAL (SELECT q.credit_record_id, sum(q.amount_minor)::bigint AS standing, count(*)::integer AS prior,
        (array_agg(q.revenue_account_id ORDER BY q.sequence DESC))[1] AS account
      FROM platform.ledger_recognition_reductions q WHERE (q.tenant_id, q.environment_id, q.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)
      GROUP BY q.credit_record_id HAVING sum(q.amount_minor) > 0) x ON true
    JOIN platform.ledger_recognition_credits k ON (k.tenant_id, k.environment_id, k.company_id, k.credit_record_id)
      = (s.tenant_id, s.environment_id, s.company_id, x.credit_record_id)
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
      AND (north_star_internal.ledger_recognition_void_day(t, e, s.entity_id, s.record_id) <= day
        OR (north_star_internal.ledger_recognition_void_day(t, e, k.credit_entity_id, k.credit_record_id) <= day
          AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
            WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)), 0) = 0))
    ORDER BY s.schedule_id, x.credit_record_id LOOP
    rows := rows || jsonb_build_array(jsonb_build_object('kind', 'restore', 'scheduleId', r.sid, 'recordId', r.rid, 'lineId', r.lid,
      'period', r.pidx, 'date', r.adate, 'amount', r.standing::text, 'deferredAccountId', r.dacc, 'revenueAccountId', r.account,
      'sequence', r.prior + 1, 'creditId', r.cid));
    pending := jsonb_set(pending, ARRAY[r.sid::text], to_jsonb(coalesce((pending->>r.sid::text)::bigint, 0) - r.standing)); END LOOP;
  -- reduce
  FOR c IN SELECT k.* FROM platform.ledger_recognition_credits k
    WHERE (k.tenant_id, k.environment_id, k.company_id, k.currency_code) = (t, e, company, currency) AND k.credit_date <= day
      AND coalesce(north_star_internal.ledger_recognition_void_day(t, e, k.credit_entity_id, k.credit_record_id) > day, true)
      AND coalesce(north_star_internal.ledger_recognition_void_day(t, e, k.invoice_entity_id, k.invoice_record_id) > day, true)
      AND NOT EXISTS (SELECT FROM platform.ledger_recognition_reductions q
        WHERE (q.tenant_id, q.environment_id, q.company_id, q.credit_record_id) = (k.tenant_id, k.environment_id, k.company_id, k.credit_record_id)
        GROUP BY q.schedule_id HAVING sum(q.amount_minor) > 0)
    ORDER BY k.credit_date, k.credit_record_id LOOP
    before := 0; running := 0;
    FOR ln IN SELECT s.line_id AS lid, min(s.line_total_minor) AS total, min(s.invoice_net_minor) AS net, min(s.role_id) AS role,
        min(s.account_id::text)::uuid AS said
      FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id) = (t, e, company, c.invoice_entity_id, c.invoice_record_id)
      GROUP BY s.line_id ORDER BY s.line_id LOOP
      running := running + ln.total;
      share := div(c.net_minor::numeric * running, ln.net)::bigint - before;
      before := before + share;
      SELECT coalesce(sum(greatest(s.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, s.schedule_id)
          - coalesce((pending->>s.schedule_id::text)::bigint, 0), 0)), 0) INTO remaining
        FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id, s.line_id) = (t, e, company, c.invoice_entity_id, c.invoice_record_id, ln.lid)
          AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
            WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)), 0) = 0;
      reduction := least(share, remaining);
      IF reduction <= 0 THEN CONTINUE; END IF;
      account := north_star_internal.ledger_recognition_account(company, ln.role, currency, ln.said);
      cut := 0;
      DECLARE spread numeric := 0; eff bigint; piece bigint; BEGIN
        FOR u IN SELECT s.schedule_id AS sid, s.record_id AS rid, s.period_index AS pidx, s.accounting_date AS adate,
            s.deferred_account_id AS dacc,
            greatest(s.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, s.schedule_id)
              - coalesce((pending->>s.schedule_id::text)::bigint, 0), 0) AS left_minor,
            (SELECT count(*)::integer FROM platform.ledger_recognition_reductions q WHERE (q.tenant_id, q.environment_id, q.schedule_id, q.credit_record_id)
              = (s.tenant_id, s.environment_id, s.schedule_id, c.credit_record_id)) AS prior
          FROM platform.ledger_recognition_schedule s
          WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id, s.line_id) = (t, e, company, c.invoice_entity_id, c.invoice_record_id, ln.lid)
            AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
              WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)), 0) = 0
          ORDER BY s.period_index LOOP
          spread := spread + u.left_minor;
          piece := div(reduction::numeric * spread, remaining)::bigint - cut;
          cut := cut + piece;
          IF piece > 0 THEN
            rows := rows || jsonb_build_array(jsonb_build_object('kind', 'reduce', 'scheduleId', u.sid, 'recordId', u.rid, 'lineId', ln.lid,
              'period', u.pidx, 'date', u.adate, 'amount', piece::text, 'deferredAccountId', u.dacc, 'revenueAccountId', account,
              'sequence', u.prior + 1, 'creditId', c.credit_record_id));
            pending := jsonb_set(pending, ARRAY[u.sid::text], to_jsonb(coalesce((pending->>u.sid::text)::bigint, 0) + piece)); END IF; END LOOP; END; END LOOP; END LOOP;
  -- undo, then recognize
  FOR r IN SELECT s.*, coalesce(p.state, 0) AS state, coalesce(p.postings, 0) AS postings, p.last_account, p.last_amount,
      north_star_internal.ledger_recognition_void_day(t, e, s.entity_id, s.record_id) AS void_day
    FROM platform.ledger_recognition_schedule s
    LEFT JOIN LATERAL (SELECT sum(x.effect)::integer AS state, count(*)::integer AS postings,
        (array_agg(x.revenue_account_id ORDER BY x.sequence DESC))[1] AS last_account,
        (array_agg(x.amount_minor ORDER BY x.sequence DESC))[1] AS last_amount
      FROM platform.ledger_recognition_postings x
      WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)) p ON true
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
    ORDER BY s.schedule_id LOOP
    IF r.state = 1 AND r.void_day <= day THEN
      rows := rows || jsonb_build_array(jsonb_build_object('kind', 'undo', 'scheduleId', r.schedule_id, 'recordId', r.record_id,
        'lineId', r.line_id, 'period', r.period_index, 'date', r.accounting_date, 'amount', r.last_amount::text,
        'deferredAccountId', r.deferred_account_id, 'revenueAccountId', r.last_account, 'sequence', r.postings + 1));
    ELSIF r.state = 0 AND coalesce(r.void_day > day, true) AND r.accounting_date <= day
        AND r.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, r.schedule_id)
          - coalesce((pending->>r.schedule_id::text)::bigint, 0) > 0 THEN
      rows := rows || jsonb_build_array(jsonb_build_object('kind', 'recognize', 'scheduleId', r.schedule_id, 'recordId', r.record_id,
        'lineId', r.line_id, 'period', r.period_index, 'date', r.accounting_date,
        'amount', (r.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, r.schedule_id)
          - coalesce((pending->>r.schedule_id::text)::bigint, 0))::text,
        'deferredAccountId', r.deferred_account_id,
        'revenueAccountId', north_star_internal.ledger_recognition_account(company, r.role_id, currency, r.account_id), 'sequence', r.postings + 1)); END IF; END LOOP;
  RETURN QUERY SELECT x->>'kind', (x->>'scheduleId')::uuid, (x->>'recordId')::uuid, (x->>'lineId')::uuid, (x->>'period')::integer,
    north_star_internal.ledger_civil_date(x->>'date'), (x->>'amount')::bigint, (x->>'deferredAccountId')::uuid,
    (x->>'revenueAccountId')::uuid, (x->>'sequence')::integer, (x->>'creditId')::uuid
    FROM jsonb_array_elements(rows) WITH ORDINALITY y(x, n) ORDER BY n; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_rest(company uuid, currency text, bill uuid)
RETURNS TABLE (kind text, schedule_id uuid, record_id uuid, line_id uuid, period_index integer, accounting_date date,
  amount_minor bigint, deferred_account_id uuid, revenue_account_id uuid, sequence integer, credit_record_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT 'recognize', s.schedule_id, s.record_id, s.line_id, s.period_index, s.accounting_date, s.amount_minor,
    s.deferred_account_id, north_star_internal.ledger_recognition_account(company, s.role_id, currency, s.account_id), p.postings + 1, NULL::uuid
  FROM platform.ledger_recognition_schedule s
  CROSS JOIN LATERAL (SELECT count(*)::integer AS postings, coalesce(sum(x.effect), 0) AS state FROM platform.ledger_recognition_postings x
    WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)) p
  WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code, s.record_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, currency, bill)
    AND north_star_internal.ledger_recognition_is_cost(s.role_id) AND p.state = 0 AND s.amount_minor > 0
    AND north_star_internal.ledger_recognition_void_day(s.tenant_id, s.environment_id, s.entity_id, s.record_id) IS NULL
  ORDER BY s.schedule_id $$;

-- 0326's post: keeps the account of each line beside the entry, and in the months.
-- The lines are locked only where they have months, as before: the header's lock holds
-- the others still, and whoever saves a line takes the line before the header.
CREATE OR REPLACE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; rel jsonb; child jsonb;
  company uuid; facts jsonb; schedule jsonb; d platform.open_item_post_dispositions; account uuid;
  holding text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id); END IF;
  IF binding->>'bindingVersion' = 'openItem.void/v1' THEN
    PERFORM FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, binding#>>'{item,entityId}', item_id)
      ORDER BY s.schedule_id FOR UPDATE; END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR NOT coalesce(binding#>'{item,posting,counterRole}' ?| ARRAY['recognition','lineAccountFieldId'], false)
     OR NOT (binding->'item') ? 'lines'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id); RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE', header->>'physicalTableName') INTO company USING t, e, item_id;
  IF company IS NOT NULL THEN
    -- The lines cannot move between this read and the moved body's.
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}'
      AND r->>'ownership'='parentScopedChild';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
    IF binding#>'{item,posting,counterRole,recognition}' IS NOT NULL THEN
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL ORDER BY record_id FOR SHARE', child->>'physicalTableName', rel#>>'{relationColumn,physicalName}')
      USING t, e, item_id, company; END IF;
    facts := north_star_internal.open_item_post_facts(binding, storage, item_id, company);
    schedule := north_star_internal.ledger_recognition_lines(binding, facts); END IF;
  IF facts ? 'credits' THEN
    PERFORM FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id)
        = (t, e, facts#>>'{credits,entityId}', (facts#>>'{credits,recordId}')::uuid)
      ORDER BY s.schedule_id FOR UPDATE; END IF;
  PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id);
  SELECT * INTO d FROM platform.open_item_post_dispositions x
    WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id,x.reason_code,x.grant_id)=(t,e,item->>'entityId',item_id,'openItem.issue',grant_key);
  -- The entry was planned from its own read: a number given to another account in
  -- between would keep a line, and its months, on an account the entry never named.
  IF jsonb_path_exists(facts, '$.lines[*].account') AND facts->'lines' IS DISTINCT FROM
      north_star_internal.open_item_line_accounts(binding, storage, item_id, company, facts || jsonb_build_object('lines',
        (SELECT jsonb_agg(l - 'account' ORDER BY n) FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))))->'lines' THEN
    RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF d.entry_id IS NOT NULL THEN
    INSERT INTO platform.open_item_line_accounts (tenant_id, environment_id, company_id, entry_id, line_id, account_id)
      SELECT t, e, d.company_id, d.entry_id, (l->>'lineId')::uuid, (l->>'account')::uuid
        FROM jsonb_array_elements(facts->'lines') l WHERE l ? 'account'; END IF;
  IF facts ? 'credits' THEN
    PERFORM north_star_internal.ledger_recognition_record_credit(item, item_id, facts, d); RETURN; END IF;
  IF schedule IS NULL OR jsonb_array_length(schedule) = 0 OR d.entry_id IS NULL THEN RETURN; END IF;
  holding := item#>>'{posting,counterRole,recognition,holdingRoleId}';
  SELECT l.account_id INTO STRICT account FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,d.company_id,d.entry_id)
      AND l.role_id = coalesce(holding, 'northstar.ledger:role.deferred_revenue')
      AND l.side = CASE WHEN holding IS NULL THEN 'C' ELSE 'D' END;
  PERFORM north_star_internal.ledger_recognition_hold_records(released, d.company_id, schedule);
  INSERT INTO platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, entity_id, record_id, line_id,
      role_id, currency_code, issue_entry_id, deferred_account_id, period_index, period_count, period_month,
      accounting_date, amount_minor, line_total_minor, invoice_net_minor, counterparty_id, marks, account_id)
    SELECT t, e, d.company_id, item->>'entityId', item_id, (s->>'lineId')::uuid, s->>'roleId', d.currency_code, d.entry_id,
      account, (p->>'index')::integer, jsonb_array_length(s->'periods'), north_star_internal.ledger_civil_date(p->>'month'),
      north_star_internal.ledger_civil_date(p->>'date'), (p->>'amount')::bigint, (s->>'amount')::bigint,
      north_star_internal.ledger_recognition_net(facts), (facts->>'party')::uuid,
      north_star_internal.ledger_dimension_join(s->'costObject', s->'dimensions'), (s->>'accountId')::uuid
    FROM jsonb_array_elements(schedule) s CROSS JOIN LATERAL jsonb_array_elements(s->'periods') p
    ORDER BY s->>'lineId', (p->>'index')::integer; END $$;

-- 0238's list of cash accounts, to the same person under the same right: where the lines of
-- this paper say their account, the accounts of the kinds they may use, each with its kind.
CREATE OR REPLACE FUNCTION platform.open_item_cash_choices(released uuid, operation text, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RETURN NULL; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := north_star_internal.open_item_post_binding(released,operation,'northstar.openitem:capability.open_item_issue');
  IF binding#>>'{item,posting,counterRole,lineAccountFieldId}' IS NOT NULL
     AND north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.account_id,'code',a.account_code,'label',a.label,'roleId',a.kind_role_id,
        'usual',EXISTS (SELECT FROM platform.ledger_account_bindings b WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id,b.account_id)
            =(t,e,company,a.kind_role_id,a.account_id) AND b.qualifier IS NULL)
          OR 1=(SELECT count(*) FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.kind_role_id)
            =(t,e,company,a.kind_role_id) AND x.active))
        ORDER BY a.account_code),'[]')
      FROM north_star_internal.open_item_accounts_offered(company,binding#>'{item,posting,counterRole,allowedRoleIds}') a); END IF;
  IF (binding#>'{item,posting,counterRole,allowedRoleIds}' ? 'northstar.ledger:role.cash') IS NOT TRUE
     OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.account_id,'code',a.account_code,'label',a.label)
      ORDER BY a.account_code),'[]') FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,'northstar.ledger:role.cash') AND a.active
      AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,company)
        AND a.account_id IN (d.due_from_account_id,d.due_to_account_id))); END $$;

-- 0352's list of parts that wait in the real sign-in, with one row more.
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
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person'))) part(name,stands)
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
        || @.kind == "ready" || @.kind == "takeBack" || @.kind == "condition"
        || @.kind == "moveLines" || @.kind == "rules")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.orWith')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BILL-ACCOUNT-1: nor lines that say which account they go to.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").lineAccounts')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_accounts_offered(uuid,jsonb),
  north_star_internal.open_item_months_account(jsonb,jsonb,uuid,uuid),
  north_star_internal.open_item_line_accounts(jsonb,jsonb,uuid,uuid,jsonb),
  north_star_internal.ledger_recognition_account(uuid,text,text,uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
