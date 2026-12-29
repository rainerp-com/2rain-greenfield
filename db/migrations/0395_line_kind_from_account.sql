-- SMALL-CURES-1: a line that says its account and not its kind.
--
-- A kind of account never changes, so the account a line names says the kind too. Such a
-- line was refused with openItemPost.lineRoleInvalid; it now posts as the kind of its
-- account, where the paper may post to that kind, and is refused in words where it may
-- not. A line that says its kind, or neither, is planned and refused exactly as before,
-- and nothing already posted is read differently.
--
-- Why a migration: only the owner role reads the accounts, and the review and the post
-- run the same functions. No table, role, permission, grant, account or tax rule.

-- 0375's lines, with that kind.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_line_accounts(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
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
    -- SMALL-CURES-1: a line that says its account and no kind is of the kind that
    -- account is of, where this paper may post to it; until now it was refused.
    IF coalesce(line->>'role', '') = '' AND said ? (line->>'lineId') THEN
      code := said->>(line->>'lineId');
      SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_code)=(t,e,company,code);
      IF NOT FOUND THEN RAISE EXCEPTION 'openItemPost.lineAccountUnknown: % - %', line->>'lineId', code; END IF;
      IF NOT a.active THEN RAISE EXCEPTION 'openItemPost.lineAccountRetired: % - %', line->>'lineId', code; END IF;
      IF NOT coalesce(binding#>'{item,posting,counterRole,allowedRoleIds}' ? a.kind_role_id, false) THEN
        RAISE EXCEPTION 'openItemPost.lineAccountRole: % % %', line->>'lineId', a.kind_role_id, code; END IF;
      line := line || jsonb_build_object('role', a.kind_role_id); END IF;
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

-- 0375's credit: such a line of the invoice is credited on the kind it was booked as.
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
    -- SMALL-CURES-1: a line that said only its account was booked as that account's kind.
    SELECT jsonb_object_agg(l.key, l.value || CASE WHEN kept ? l.key THEN jsonb_build_object('account', kept->l.key, 'role',
          coalesce(nullif(l.value->>'role', ''), (SELECT x.kind_role_id FROM platform.ledger_accounts x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,company,(kept->>l.key)::uuid)))) ELSE '{}'::jsonb END) INTO lines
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
