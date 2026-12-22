-- MONEY-TO-BANK-1: money is paid from, or received straight into, the cash
-- account a person picks; and one read of what still waits to be banked.
--
-- 1. A company may keep several active cash accounts. Until now a document
-- that posts to cash was refused (ledger.ambiguousRole) and one account had to
-- be switched off. Now the issue's confirmed input may carry the picked
-- account (arguments.cashAccount). It is only a pick: the plan still requires
-- an active account of the cash kind in the document's own company, never one
-- set aside for another company (0226), and the confirmed posting digest
-- covers the account, so what posts is what the person reviewed. With no pick
-- the plan is byte for byte what it was, refusal included.
-- 2. The deposit page's read: payments not banked, their total beside the
-- balance of the undeposited-funds accounts, the cash accounts, and the
-- deposits that can be undone. One company, under the existing deposit
-- permission. No table; no permission or grant to a person changes.

-- The picked account of this record's issue. When its grant was consumed in
-- this transaction, only what that grant carries counts (a pick or none). The
-- setting serves the review alone, which holds no grant and posts nothing.
CREATE FUNCTION north_star_internal.open_item_chosen_cash(item_id uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; picked text; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id,a.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND a.consumed_xact=pg_current_xact_id_if_assigned()
      AND a.capability_id='northstar.openitem:capability.open_item_issue' AND a.input->>'recordId'=item_id::text;
  picked := CASE WHEN FOUND THEN g.input#>>'{arguments,cashAccount}'
    ELSE nullif(current_setting('north_star.reviewed_cash_account',true),'') END;
  IF picked IS NULL THEN RETURN NULL; END IF;
  IF NOT pg_input_is_valid(picked,'uuid') THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  RETURN picked::uuid; END $$;

-- One lookup per plan with a cash leg, whatever the number of past grants.
CREATE INDEX open_item_approval_grants_consumed_xact ON platform.open_item_approval_grants (consumed_xact)
  WHERE consumed_xact IS NOT NULL;

-- 0153's plan (renamed 0181, 0188, 0226), one change: a cash leg takes the
-- picked account; every later check of the account is the plan's own.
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
      SELECT l->>'role' AS role_id,NULL::text AS qualifier,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l LEFT JOIN
          (SELECT p->>'lineId' AS line_id, sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(allocations) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        GROUP BY 1
      UNION ALL SELECT CASE WHEN payable THEN 'northstar.ledger:role.tax_recoverable' ELSE 'northstar.ledger:role.tax_payable' END,
        c->>'componentId', (CASE WHEN payable THEN c->>'recoverable' ELSE c->>'tax' END)::numeric FROM jsonb_array_elements(components) c
      UNION ALL SELECT control_role,NULL,total
    ) amounts WHERE amounts.amount>0 ORDER BY role_id,qualifier LOOP
      account := CASE WHEN leg.role_id='northstar.ledger:role.cash' AND leg.qualifier IS NULL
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

-- The review (0096) of an issue with a picked account.
CREATE FUNCTION platform.open_item_issue_posting_review(released uuid, operation text, item_id uuid, company uuid, cash_account uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE reviewed jsonb; BEGIN
  PERFORM set_config('north_star.reviewed_cash_account',cash_account::text,true);
  reviewed := platform.open_item_issue_posting_review(released,operation,item_id,company);
  PERFORM set_config('north_star.reviewed_cash_account','',true);
  RETURN reviewed; END $$;

-- The cash accounts a person may pick for this issue: active, of this company,
-- not set aside for another company. NULL when the operation posts no cash or
-- this person may not issue it here.
CREATE FUNCTION platform.open_item_cash_choices(released uuid, operation text, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RETURN NULL; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := north_star_internal.open_item_post_binding(released,operation,'northstar.openitem:capability.open_item_issue');
  IF (binding#>'{item,posting,counterRole,allowedRoleIds}' ? 'northstar.ledger:role.cash') IS NOT TRUE
     OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.account_id,'code',a.account_code,'label',a.label)
      ORDER BY a.account_code),'[]') FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,'northstar.ledger:role.cash') AND a.active
      AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,company)
        AND a.account_id IN (d.due_from_account_id,d.due_to_account_id))); END $$;

-- What the deposit page shows. The payments are 0211's candidates, the same
-- function the ledger's own list uses; per currency their total stands beside
-- the balance of the undeposited-funds accounts, so a difference is seen. The
-- last 50 standing deposits are listed; `asked` adds an older one by its number.
CREATE FUNCTION platform.bank_deposit_review(company uuid, released uuid, pinned_fence bigint, asked text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  waiting jsonb := platform.bank_deposit_candidates(company,released,pinned_fence); BEGIN
  IF waiting IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'complete', jsonb_array_length(waiting) < 500,
    'waiting', (SELECT coalesce(jsonb_agg(jsonb_build_object('entryNumber',w->'entryNumber','lineNumber',w->'lineNumber',
        'date',w->'date','currency',w->'currency','amount',w->>'amount','minorUnit',c.minor_unit,
        'reference',north_star_internal.bank_entry_reference(company,(w->>'entryId')::uuid),
        'number',(SELECT min(i.number) FROM platform.open_item_issued_numbers i
          WHERE (i.tenant_id,i.environment_id,i.legal_entity_id,i.record_id)=(t,e,company,(w->>'recordId')::uuid))) ORDER BY n),'[]')
      FROM jsonb_array_elements(waiting) WITH ORDINALITY x(w,n)
      JOIN platform.ledger_currencies c ON c.currency_code=w->>'currency'),
    'balances', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency',c.currency_code,'minorUnit',c.minor_unit,
        'count',coalesce(q.payments,0),'waiting',coalesce(q.total,0)::text,'balance',coalesce(b.total,0)::text) ORDER BY c.currency_code),'[]')
      FROM platform.ledger_currencies c
      LEFT JOIN (SELECT w->>'currency' AS currency, count(*) AS payments, sum((w->>'amount')::bigint) AS total
        FROM jsonb_array_elements(waiting) w GROUP BY 1) q ON q.currency=c.currency_code
      LEFT JOIN (SELECT l.currency_code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS total
        FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
          =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
        WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND a.kind_role_id='northstar.ledger:role.undeposited_funds'
        GROUP BY 1) b ON b.currency_code=c.currency_code
      WHERE coalesce(q.total,0)<>0 OR coalesce(b.total,0)<>0),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code',a.account_code,'label',a.label) ORDER BY a.account_code),'[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)
        =(t,e,company,'northstar.ledger:role.cash') AND a.active),
    'moreDeposits', (SELECT count(*) > 50 FROM platform.bank_deposits d
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.state)=(t,e,company,'posted')),
    'deposits', (SELECT coalesce(jsonb_agg(jsonb_build_object('entryNumber',d.entry_number,'date',to_char(d.accounting_date,'YYYY-MM-DD'),
          'currency',d.currency_code,'minorUnit',c.minor_unit,'total',d.total::text,'account',a.account_code||' '||a.label,
          'payments',(SELECT count(*) FROM platform.bank_deposit_items i
            WHERE (i.tenant_id,i.environment_id,i.company_id,i.deposit_id)=(t,e,company,d.deposit_id) AND i.live))
          ORDER BY d.entry_number DESC),'[]')
      FROM (SELECT x.entry_number, x.accounting_date, b.deposit_id, b.bank_account_id, b.currency_code, b.total,
            row_number() OVER (ORDER BY x.entry_number DESC) AS place
          FROM platform.bank_deposits b JOIN platform.ledger_entries x
            ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=(t,e,company,b.entry_id)
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.state)=(t,e,company,'posted')) d
        JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,d.bank_account_id)
        JOIN platform.ledger_currencies c ON c.currency_code=d.currency_code
      WHERE d.place <= 50 OR d.entry_number::text = asked)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_chosen_cash(uuid) FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION platform.open_item_issue_posting_review(uuid,text,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_cash_choices(uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.bank_deposit_review(uuid,uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_issue_posting_review(uuid,text,uuid,uuid,uuid),
  platform.open_item_cash_choices(uuid,text,uuid), platform.bank_deposit_review(uuid,uuid,bigint,text) TO north_star_runtime;
