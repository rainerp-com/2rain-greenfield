-- LOOK-ONLY-1: a right to read the bank lists alone, and one to open the page of one's own company.
--
-- Until here only who may match the lines of a bank account was told which are not matched. One
-- engine right, northstar.ledger:permission.bank_read on northstar.ledger:capability.bank, brought by
-- a tick on a role (`readBank`), off until a company sets it, and closed in the real sign-in until a
-- yes of its own (`roleBankRead`). And a mark, `opens_own_company`, brought by `seeCompany` and closed by
-- `roleCompanyPage`: it opens the read of that one record, by the evaluator alone, as the mark of who
-- prepares the month does (0378); no function here asks it. No function that writes asks either of the two.
-- Slice 2: a third, `closes_month`, brought by `closeMonth` and closed by `roleMonthClose`: closing the
-- books of the company where the role is held, asked by the one function that lets a close through, and
-- never opening them again. No table, login or function is new.
-- Each function below is its last text with that one line more; owners and ACLs stay as they are.

-- The last text (`stock_holds`) of the grants of the ticks (`roleChoiceGrants` is the twin).
CREATE OR REPLACE FUNCTION north_star_internal.staff_choice_grants(definition jsonb, role jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  WITH ticks AS (
    SELECT coalesce(role->'choices','[]'::jsonb) AS t
     WHERE jsonb_typeof(role->'applicationPermissions')='array' AND jsonb_typeof(role->'choices')='array'
  ), active AS (
    SELECT n->>'entityId' AS id FROM jsonb_array_elements(coalesce(definition->'entities','[]')) n
     WHERE n->>'lifecycle' IS DISTINCT FROM 'retired'
  ), read AS (
    SELECT DISTINCT p #>> '{resource,targetId}' AS id FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
      JOIN active ON active.id=p #>> '{resource,targetId}'
     WHERE p->>'action'='read' AND p->>'lifecycle' IS DISTINCT FROM 'retired'
       AND role->'applicationPermissions' ? (p->>'permissionId')
  ), opened AS (
    SELECT id,north_star_internal.staff_record_mark(id) AS mark FROM active CROSS JOIN ticks
     WHERE t ? north_star_internal.staff_record_tick(id)
  ), pairs(permission,resource) AS (
    SELECT mark,id FROM opened
    UNION SELECT 'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost' FROM ticks WHERE t ? 'takeStock'
    UNION SELECT 'northstar.ledger:permission.own_result_read','northstar.ledger:capability.own_result' FROM ticks WHERE t ? 'ownResult'
    -- LOOK-ONLY-1: the bank lists, and no act of the bank.
    UNION SELECT 'northstar.ledger:permission.bank_read','northstar.ledger:capability.bank' FROM ticks WHERE t ? 'readBank'
    -- and the page of the company where the role is held.
    UNION SELECT 'northstar.roles:permission.opens_own_company','northstar.roles:scope.opens_own_company' FROM ticks WHERE t ? 'seeCompany'
    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.
    UNION SELECT 'northstar.roles:permission.adds_parties','northstar.roles:scope.adds_parties' FROM ticks WHERE t ? 'addParties' AND t ? 'customers'
    UNION SELECT 'northstar.roles:permission.prepares_month','northstar.roles:scope.prepares_month' FROM ticks WHERE t ? 'prepareMonth'
    UNION SELECT 'northstar.roles:permission.closes_month','northstar.roles:scope.closes_month' FROM ticks WHERE t ? 'closeMonth'
    UNION SELECT 'northstar.roles:permission.holds_stock','northstar.roles:scope.holds_stock' FROM ticks WHERE t ? 'holdStock'
    UNION SELECT 'northstar.roles:permission.releases_stock','northstar.roles:scope.releases_stock' FROM ticks WHERE t ? 'releaseStock'
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT replace(read.id,':entity.',':permission.document_paper_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'makePapers'
    UNION SELECT replace(read.id,':entity.',':permission.document_send_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'sendPapers'
    UNION SELECT g.permission,g.resource FROM ticks CROSS JOIN LATERAL north_star_internal.staff_report_grants(definition,
        ARRAY(SELECT id FROM read UNION SELECT id FROM opened),
        ARRAY(SELECT split_part(id,':entity.',1)||':field.'||field FROM opened CROSS JOIN unnest(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']) field
          WHERE field LIKE split_part(id,':entity.',2)||'\_%'),false) g WHERE t ? 'reportFigures'
      -- Of a type opened by a tick alone, only the fields the tick shows.
      AND (g.resource NOT LIKE '%:field.%' OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
          JOIN read ON read.id=f #>> '{entity,targetId}' WHERE f->>'fieldId'=g.resource)
        OR split_part(g.resource,':field.',2)=ANY(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C"),'[]'::jsonb) FROM pairs
$function$;

-- The last text (`row_papers`) of the parts that wait for a yes of their own where people sign in.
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
      -- BILL-CONTROL-1: by its own name, also where approval by amount is open.
      ('approvalLines',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").lines')),
      -- APPROVAL-STEPS-1: by its own name, also where the older forms are open.
      ('approvalSteps',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").inOrder')),
      -- BILL-CONTROL-1: money paid to a supplier before the bill, or paid back.
      ('supplierMoney',jsonb_path_exists(change,'$.**.supplierMoney')),
      -- BILL-FIRST-1: a supplier's bill compared with its arrival, without an order.
      ('billArrivalAlone',jsonb_path_exists(change,'$.**.arrivalAccountRelationId')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person')),
      -- ROLE-SHARED-1: each of the two waits for a yes of its own beside it.
      ('rolePartiesAdd',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "addParties")')),
      ('roleMonthPrepare',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "prepareMonth")')),
      -- LOOK-ONLY-1: and so does reading the bank lists.
      ('roleBankRead',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "readBank")')),
      ('roleCompanyPage',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "seeCompany")')),
      ('roleMonthClose',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "closeMonth")')),
      -- ROLE-SEND-1: and so does sending them, also where papers are open.
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")')),
      -- LOT-TRACE-1: who may hold stock, and who may let it go.
      ('stockHold',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "holdStock")')),
      ('stockRelease',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "releaseStock")'))) part(name,stands)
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
    -- OUTSIDE-1-A5: nor several lists of lines, chosen lines, copied choices and addresses, nor a tax code.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.moreLines) || exists(@.only) || exists(@.answers) || @.kind == "answers"
        || exists(@.addresses) || exists(@.eachCustomer) || exists(@.taxCode))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    -- OUTSIDE-1-A5: older parts of the same kind of line, closed alone and until now open inside a set. No
    -- ready form writes one of them.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**.late')
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.taxCode')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**
      ? (exists(@.retireCustomerLinks) || exists(@.via) || @.kind == "linkedTable" || @.kind == "worked"
        || @.kind == "code" || @.documentKind == "label")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRecordType").**.pricedLines')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").**.beforeApproval')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "requireApproval").**
      ? (exists(@.argumentFields) || exists(@.changes) || exists(@.whileIn))')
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
    -- BANK-MATCH-1: nor what is booked with nobody asked, or waits until the bank showed its money.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareMatching").**.byItself')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "bankMatched")')
    -- PAY-FILE-1: nor an amount in words, who changed a field, or a file in a layout or kept.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**.words')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "unchangedFor")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "saveListView").** ? (exists(@.fileLayout) || exists(@.fileOnce))')
    -- YEAR-SLIPS-1: nor a layout for the rows of a report, with their figures or fields of the company.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**
      ? (@.documentKind == "reportRow" || @.kind == "row" || @.kind == "company")')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;

-- The last text (`currency_month_end`) of the lines of a bank account that stand on one side only.
CREATE OR REPLACE FUNCTION north_star_internal.bank_source_not_matched(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, stands text, day date, words text, amount numeric, currency text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  today date; BEGIN
  -- As the review of a match asks it (0378): the engine's right, or the tick of who prepares the month there;
  -- or, LOOK-ONLY-1, the right to read these lists alone, which no act of the bank asks.
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile')
     AND NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_read')
     AND NOT (north_star_internal.role_press_held('prepareMonth', company) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text; RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
      AND c.books_start IS NOT NULL) THEN RETURN; END IF;
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  RETURN QUERY
    SELECT coalesce(s.reconciliation_id || '/' || s.line_number, l.line_id::text), a.account_code || ' ' || a.label, 'statement', l.day, l.words,
        round((l.amount - coalesce(k.matched, 0)) / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.bank_lines l
      LEFT JOIN platform.bank_line_totals k ON (k.tenant_id, k.environment_id, k.line_id) = (l.tenant_id, l.environment_id, l.line_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      -- On a reconciliation, or on none yet.
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live
        AND k.matched IS DISTINCT FROM l.amount
    UNION ALL
    SELECT x.entry_number || '/' || l.line_number, a.account_code || ' ' || a.label, 'books', x.accounting_date, 'Journal entry ' || x.entry_number,
        round((CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END - coalesce(k.matched, 0)) / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.ledger_accounts a
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (l.tenant_id, l.environment_id, l.entry_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN platform.bank_entry_totals k ON (k.tenant_id, k.environment_id, k.entry_id, k.entry_line) = (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
      LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code, p.state)
          = (t, e, company, a.account_id, l.currency_code, 'completed') ORDER BY p.period_end DESC LIMIT 1) prior ON true
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
        AND (a.kind_role_id = 'northstar.ledger:role.cash' OR EXISTS (SELECT FROM platform.bank_statement_accounts h
          WHERE (h.tenant_id, h.environment_id, h.company_id, h.account_id) = (t, e, company, a.account_id)))
        AND x.accounting_date <= today
        -- CURRENCY-1: what the rate did to money held is no movement a bank shows.
        AND l.amount > 0
        AND (prior.reconciliation_id IS NULL OR x.accounting_date > prior.period_end
          OR EXISTS (SELECT FROM platform.bank_outstanding_items c
            WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
              = (t, e, prior.reconciliation_id, prior.revision, l.entry_id, l.line_number)))
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id))
        AND k.matched IS DISTINCT FROM CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END
        AND l.entry_id NOT IN (SELECT north_star_internal.bank_netted(company, today)); END $$;

-- 0378's and 0401's question whether a tick is held in this company: one tick more.
CREATE OR REPLACE FUNCTION north_star_internal.role_press_held(tick text,company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  p uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; mark text; BEGIN
  mark:=CASE tick WHEN 'addParties' THEN 'adds_parties' WHEN 'prepareMonth' THEN 'prepares_month' WHEN 'closeMonth' THEN 'closes_month' END;
  IF mark IS NULL OR company IS NULL OR p IS NULL OR platform.is_ai_employee(t,e,p)
     OR EXISTS (SELECT FROM platform.standing_robots b WHERE (b.tenant_id,b.environment_id,b.principal_id)=(t,e,p)) THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.legal_entity_id=company
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND (g.permission_id,g.resource_id)=('northstar.roles:permission.'||mark,'northstar.roles:scope.'||mark))
    AND north_star_internal.ledger_company_live(company,false) IS NOT NULL; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.role_press_held(tick text,company uuid,operation text,design jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.role_press_held(tick,company) AND EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
         nullif(current_setting('north_star.principal_id',true),'')::uuid) AND m.legal_entity_id=company
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND g.permission_id='northstar.roles:permission.'||CASE tick WHEN 'addParties' THEN 'adds_parties' WHEN 'prepareMonth' THEN 'prepares_month' WHEN 'closeMonth' THEN 'closes_month' END
       AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(coalesce(design,platform.document_app(m.tenant_id,m.environment_id))->'operationRoleNarrowings','[]')) x
          WHERE x->>'roleKey'=r.role_key AND NOT x ? 'own' AND operation IN (x->>'operationId',split_part(x->>'operationId',':operation.',2)))) $$;

-- 0152's door of the acts that move the day the books are closed through.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_boundary_access(company uuid, released uuid, expected_fence bigint,
  permission text, OUT policy_epoch text, OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  policy_epoch := platform.lock_current_policy_epoch(tenant, environment);
  IF NOT north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.books')
     -- LOOK-ONLY-1: the tick closes, and does nothing else that asks here.
     AND NOT (permission = 'northstar.ledger:permission.books_close'
       AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
           'northstar.compiler:projection-family.operation-catalog')->'operations') o
         -- Whatever a design calls it: what counts is that it closes.
         WHERE o->>'lifecycle' = 'active' AND o#>>'{effect,capability,targetId}' = 'northstar.ledger:capability.ledger_books_close'
           AND north_star_internal.role_press_held('closeMonth', company, split_part(o->>'operationId', ':operation.', 2), NULL)))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  revision := north_star_internal.ledger_company_live(company, true);
  IF revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;
