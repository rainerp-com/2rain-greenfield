-- POSTING-RULES-2 (batch-246 integration review H2; orchestrator ruling 2,
-- route 1): the exact reversal a posting rule writes is known to every guard
-- that judges whether a journal line still stands or is already used.
--
-- A rule's reverse (0207, `platform.posting_rule_step`) is kind `posting`,
-- reason `postingRule.reverse`, with `reverses_entry_id` NULL (0154's CHECK
-- allows that link only on kind `reversal`). It mirrors exactly one entry:
-- the rule's `postingRule.post` for the same company, source type, record and
-- rule at the previous ordinal (`source_line_set_version`; the kernel writes
-- the reverse only when its last entry for the record is a post, at that
-- entry's ordinal + 1, and 0207's unique index holds one entry per ordinal).
-- The two helpers below are that relation, once; every guard reads them.
--
-- Function changes, each the latest definition copied whole with only the
-- named clause added (every other clause kept):
-- 1. fixed_asset_entry_stands (0191): a rule's reverse never stands, nor a
--    rule's post that has been reversed, so neither can be registered.
-- 2. fixed_asset_source_guard (0206): a rule's reverse of a post that is the
--    cost of an asset not disposed of or withdrawn is refused
--    (fixedAsset.sourceCapitalized), under the same source lock.
-- 3. Trigger bank_receipt_void_guard (0199): also fires for a rule's reverse,
--    so a reverse whose record has a line in a live deposit is refused
--    (bank.receiptDeposited) under the same receipt lock. Function unchanged.
-- 4. bank_apply_deposit (0199): a rule's reverse, or a rule's post already
--    reversed, is not an undeposited receipt (bank.notUndepositedReceipt),
--    checked again after the receipt locks as the void is.
-- 5. bank_deposit_candidates (0199): the same lines are not offered.
-- 6. ledger_record_pl (0202, review L3): a rule's entry is a 'document'
--    source on the record's panel, not 'journal'; figures unchanged.
--
-- Not changed, read and found outside a rule's reach: bank statement matching
-- (0204) treats a rule's reverse of a cash line exactly as an open-item void
-- of one (both lines stay on the bank account; the mirror is the next open
-- line); bill clearing (0180) and stock account setup (0193) read only stock
-- clearing and stock accounts, which a rule may not post (its roles exclude
-- them and the writer refuses control accounts); recognition (0198) reads
-- open-item issues and voids only.
--
-- No table, column or permission changes; ledger_write_entry is not touched.
-- CREATE OR REPLACE keeps every function's privileges; no grant is restated.

-- Whether a posting rule's entry no longer stands: it is a rule's reverse, or
-- a rule's post whose reverse exists. False for every other entry.
CREATE FUNCTION north_star_internal.posting_rule_entry_undone(x platform.ledger_entries) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(x.entry_kind = 'posting' AND (x.reason_code = 'postingRule.reverse'
    OR (x.reason_code = 'postingRule.post' AND EXISTS (SELECT FROM platform.ledger_entries m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.source_type_id, m.record_id, m.rule_id,
             m.source_line_set_version, m.entry_kind, m.reason_code)
          = (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.rule_id,
             x.source_line_set_version + 1, 'posting', 'postingRule.reverse')))), false)
$$;

-- The rule's post that a rule's reverse mirrors; NULL for every other entry.
CREATE FUNCTION north_star_internal.posting_rule_reversed_entry(r platform.ledger_entries) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.entry_id FROM platform.ledger_entries x
    WHERE r.entry_kind = 'posting' AND r.reason_code = 'postingRule.reverse'
      AND (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.rule_id,
           x.source_line_set_version, x.entry_kind, x.reason_code)
        = (r.tenant_id, r.environment_id, r.company_id, r.source_type_id, r.record_id, r.rule_id,
           r.source_line_set_version - 1, 'posting', 'postingRule.post')
$$;

REVOKE ALL ON FUNCTION north_star_internal.posting_rule_entry_undone(platform.ledger_entries) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_reversed_entry(platform.ledger_entries) FROM PUBLIC;

-- 1. 0191's body; one clause added: a rule's reverse, or a reversed rule post.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid, entry uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.ledger_entries; BEGIN
  SELECT * INTO x FROM platform.ledger_entries l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, entry);
  IF NOT FOUND OR x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL
     OR coalesce(x.reason_code, '') IN ('openItem.void','openItem.carryInVoid')
     OR coalesce(x.reason_code, '') LIKE 'stock.%'
     OR north_star_internal.posting_rule_entry_undone(x)
     OR coalesce(x.rule_id, '') IN ('northstar.ledger:rule.fixed_asset_depreciation',
       'northstar.ledger:rule.fixed_asset_depreciation_reversal','northstar.ledger:rule.fixed_asset_disposal') THEN
    RETURN false; END IF;
  IF EXISTS (SELECT FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.reverses_entry_id) = (t, e, company, entry)) THEN
    RETURN false; END IF;
  IF coalesce(x.reason_code, '') IN ('openItem.issue','openItem.carryIn') AND EXISTS (SELECT FROM platform.ledger_entries m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.source_type_id, m.record_id) = (t, e, company, x.source_type_id, x.record_id)
        AND m.reason_code IN ('openItem.void','openItem.carryInVoid')) THEN
    RETURN false; END IF;
  RETURN true; END $$;

-- 2. 0206's body; the rule's reverse is a mirror and its post the original.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_source_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE original uuid; ruled uuid := north_star_internal.posting_rule_reversed_entry(NEW); BEGIN
  IF NEW.reverses_entry_id IS NULL AND coalesce(NEW.reason_code, '') NOT IN ('openItem.void','openItem.carryInVoid',
      'postingRule.reverse') THEN
    RETURN NEW; END IF;
  FOR original IN SELECT x.entry_id FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
        AND (x.entry_id = NEW.reverses_entry_id OR (NEW.reason_code IN ('openItem.void','openItem.carryInVoid')
          AND x.reason_code IN ('openItem.issue','openItem.carryIn')
          AND (x.source_type_id, x.record_id) = (NEW.source_type_id, NEW.record_id))
          OR x.entry_id = ruled)
      ORDER BY x.entry_id LOOP
    PERFORM north_star_internal.fixed_asset_source_lock(original);
    IF EXISTS (SELECT FROM platform.fixed_assets a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, original)
          AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL) THEN
      RAISE EXCEPTION 'fixedAsset.sourceCapitalized'; END IF; END LOOP;
  RETURN NEW; END $$;

-- 3. 0199's trigger, also for a rule's reverse (function unchanged).
DROP TRIGGER bank_receipt_void_guard ON platform.ledger_entries;
CREATE TRIGGER bank_receipt_void_guard BEFORE INSERT ON platform.ledger_entries FOR EACH ROW
  WHEN (NEW.reason_code IN ('openItem.void','postingRule.reverse'))
  EXECUTE FUNCTION north_star_internal.bank_receipt_void_guard();

-- 4. 0199's body; a rule's reverse or reversed post is not eligible, checked
-- again after the receipt locks.
CREATE OR REPLACE FUNCTION platform.bank_apply_deposit(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; deposit uuid; bank uuid; receipts jsonb; picked jsonb;
  currency text; total bigint; entry uuid; legs jsonb; day date; source record; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_deposit',
    'northstar.ledger:permission.bank_deposit', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['depositId','date','bankAccountId','receipts','expectedTotal']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'deposit');
  deposit := north_star_internal.bank_uuid(args->'depositId');
  bank := north_star_internal.bank_uuid(args->'bankAccountId');
  receipts := args->'receipts';
  IF jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(receipts) IS DISTINCT FROM 'array'
     OR jsonb_array_length(receipts) NOT BETWEEN 1 AND 200
     OR EXISTS (SELECT FROM jsonb_array_elements(receipts) r WHERE jsonb_typeof(r) IS DISTINCT FROM 'object'
       OR r - 'entryId' - 'lineNumber' <> '{}' OR jsonb_typeof(r->'lineNumber') IS DISTINCT FROM 'number'
       OR (r->>'lineNumber') !~ '^[1-9][0-9]{0,8}$'
       OR coalesce(r->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (SELECT count(DISTINCT (r->>'entryId', r->>'lineNumber')) FROM jsonb_array_elements(receipts) r)
        <> jsonb_array_length(receipts) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_minor(args->'expectedTotal');
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF EXISTS (SELECT FROM platform.bank_deposits x WHERE (x.tenant_id, x.environment_id, x.deposit_id) = (t, e, deposit)) THEN
    RAISE EXCEPTION 'bank.depositExists'; END IF;
  PERFORM north_star_internal.bank_account(head.company, bank);
  -- Each named line, read in this company only: another company's line is not there.
  SELECT jsonb_agg(jsonb_build_object('entryId', l.entry_id, 'lineNumber', l.line_number, 'accountId', l.account_id,
           'amount', l.amount, 'currency', l.currency_code, 'date', x.accounting_date,
           'sourceTypeId', x.source_type_id, 'recordId', x.record_id, 'eligible', x.entry_kind = 'posting' AND l.side = 'D'
             AND a.kind_role_id = 'northstar.ledger:role.undeposited_funds'
             AND NOT EXISTS (SELECT FROM platform.ledger_entries v
               WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
                 = (t, e, head.company, x.source_type_id, x.record_id, 'openItem.void'))
             AND NOT north_star_internal.posting_rule_entry_undone(x))
           ORDER BY l.entry_id, l.line_number)
    INTO picked
    FROM jsonb_array_elements(receipts) r
    JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
      = (t, e, (r->>'entryId')::uuid, (r->>'lineNumber')::integer)
    JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
    WHERE l.company_id = head.company;
  IF picked IS NULL OR jsonb_array_length(picked) <> jsonb_array_length(receipts) THEN
    RAISE EXCEPTION 'bank.receiptUnavailable'; END IF;
  IF jsonb_path_exists(picked, '$[*] ? (@.eligible == false)') THEN RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  IF (SELECT count(DISTINCT p->>'currency') FROM jsonb_array_elements(picked) p) <> 1 THEN
    RAISE EXCEPTION 'bank.mixedCurrencies'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.bank_deposit_items i
      ON (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number)
        = (t, e, head.company, (p->>'entryId')::uuid, (p->>'lineNumber')::integer) AND i.live) THEN
    RAISE EXCEPTION 'bank.receiptAlreadyDeposited'; END IF;
  currency := picked->0->>'currency';
  -- A deposit cannot hold money before it was received (ruling 2).
  IF day < (SELECT max((p->>'date')::date) FROM jsonb_array_elements(picked) p) THEN
    RAISE EXCEPTION 'bank.depositBeforeReceipt: %', (SELECT max(p->>'date') FROM jsonb_array_elements(picked) p); END IF;
  SELECT sum((p->>'amount')::bigint) INTO total FROM jsonb_array_elements(picked) p;
  IF total IS DISTINCT FROM north_star_internal.bank_minor(args->'expectedTotal') THEN
    RAISE EXCEPTION 'bank.depositTotalChanged: %', total; END IF;
  SELECT jsonb_build_array(jsonb_build_object('accountId', bank, 'side', 'D', 'amount', total))
      || jsonb_agg(jsonb_build_object('accountId', s.account, 'side', 'C', 'amount', s.amount) ORDER BY s.account)
    INTO legs FROM (SELECT (p->>'accountId')::uuid AS account, sum((p->>'amount')::bigint) AS amount
      FROM jsonb_array_elements(picked) p GROUP BY 1) s;
  entry := north_star_internal.ledger_write_entry(released, head.company, 'manual',
    jsonb_build_object('civil', args->>'date'), currency, legs,
    jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.deposit'), NULL);
  -- The receipts' locks, shared with the receipt-void guard, then the void
  -- check again: a void that committed while this entry was written is seen.
  FOR source IN SELECT DISTINCT p->>'sourceTypeId' AS type_id, (p->>'recordId')::uuid AS record_id
      FROM jsonb_array_elements(picked) p ORDER BY 1, 2 LOOP
    PERFORM north_star_internal.bank_receipt_lock(head.company, source.type_id, source.record_id); END LOOP;
  IF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.ledger_entries v
      ON (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
        = (t, e, head.company, p->>'sourceTypeId', (p->>'recordId')::uuid, 'openItem.void'))
     OR EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (t, e, head.company, (p->>'entryId')::uuid)
      WHERE north_star_internal.posting_rule_entry_undone(x)) THEN
    RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  INSERT INTO platform.bank_deposits (tenant_id, environment_id, company_id, deposit_id, bank_account_id, currency_code,
      total, entry_id, state, invocation_id, principal_id)
    VALUES (t, e, head.company, deposit, bank, currency, total, entry, 'posted', head.invocation,
      nullif(current_setting('north_star.principal_id', true), '')::uuid);
  INSERT INTO platform.bank_deposit_items (tenant_id, environment_id, company_id, deposit_id, entry_id, line_number, amount)
    SELECT t, e, head.company, deposit, (p->>'entryId')::uuid, (p->>'lineNumber')::integer, (p->>'amount')::bigint
      FROM jsonb_array_elements(picked) p;
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact', 'deposit',
      'old', NULL, 'new', jsonb_build_object('depositId', deposit, 'entryId', entry, 'total', total,
        'currency', currency, 'receipts', jsonb_array_length(picked)))))); END $$;

-- 5. 0199's body; the same lines are not offered.
CREATE OR REPLACE FUNCTION platform.bank_deposit_candidates(company uuid, released uuid, pinned_fence bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_deposit') THEN
    RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(c ORDER BY c->>'date', (c->>'entryNumber')::bigint, (c->>'lineNumber')::integer), '[]')
    FROM (SELECT jsonb_build_object('entryId', l.entry_id, 'lineNumber', l.line_number, 'entryNumber', x.entry_number,
        'date', to_char(x.accounting_date, 'YYYY-MM-DD'), 'accountId', l.account_id, 'currency', l.currency_code,
        'amount', l.amount, 'sourceTypeId', x.source_type_id, 'recordId', x.record_id) AS c
      FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.side = 'D' AND x.entry_kind = 'posting'
        AND a.kind_role_id = 'northstar.ledger:role.undeposited_funds'
        AND NOT EXISTS (SELECT FROM platform.ledger_entries v
          WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
            = (t, e, company, x.source_type_id, x.record_id, 'openItem.void'))
        AND NOT north_star_internal.posting_rule_entry_undone(x)
        AND NOT EXISTS (SELECT FROM platform.bank_deposit_items i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number)
            = (t, e, company, l.entry_id, l.line_number) AND i.live)
      ORDER BY x.accounting_date, x.entry_number, l.line_number LIMIT 500) candidates); END $$;

-- 6. 0202's body (review L3); a rule's entry is a 'document' source.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; target_sql text; visible boolean; complete boolean; tied boolean; cutover timestamptz;
  member jsonb := jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record_id::text));
  posting_cap constant integer := 200; answer jsonb; not_included bigint; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN RETURN NULL; END IF;
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(catalog->'types') d WHERE d->>'entityId'=entity AND d#>>'{read,queryId}'=query_id)
    THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,entity);
  IF target_sql IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO visible USING t,e,company,record_id;
  IF NOT visible THEN RETURN NULL; END IF;
  SELECT NOT EXISTS (SELECT FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      LEFT JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') INTO complete;
  IF NOT complete THEN RETURN jsonb_build_object('status','withheld'); END IF;
  WITH touched AS (
    SELECT DISTINCT l.account_id,l.currency_code FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
  ), summed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN touched USING (account_id,currency_code)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total AS debits,b.credit_total AS credits
      FROM platform.ledger_balances b JOIN touched USING (account_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING (account_id,currency_code,month)
    WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debits,balances.credits)) INTO tied;
  IF NOT tied THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  -- One pass over this record's lines (amount keeps ledger_lines' bigint).
  WITH rl AS MATERIALIZED (
    SELECT l.entry_id,l.line_number,x.entry_number,x.accounting_date,x.entry_kind,x.reason_code,x.record_id AS source_record,
      CASE WHEN x.reason_code LIKE 'openItem.%' OR x.reason_code LIKE 'postingRule.%' THEN 'document'
        WHEN x.reason_code LIKE 'stock.%' THEN 'stock' ELSE 'journal' END AS source,
      l.currency_code,c.minor_unit,
      a.account_code,a.label AS account_label,a.kind_role_id AS role_id,r.role_class,l.side,l.amount,
      CASE WHEN (r.role_class='income') = (l.side='C') THEN l.amount ELSE -l.amount END AS signed
      FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=l.currency_code
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IN ('income','expense')
  )
  SELECT jsonb_build_object('status','available','cutover',cutover,
    -- COST-OBJECT-SOURCES-1: stock taken for this record (movement facts
    -- naming it, issue or return) whose cost is not among these lines: stock
    -- accounting off, the take not recording its record, or a held journal.
    -- A zero-value take is included (it has no cost to post).
    'partsNotIncluded',(SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,company,entity,record_id)
        AND m.effect IN ('issue','return')
        AND NOT EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=m.transaction_id)
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))),
    'months',(SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency_code,
        'income',round(income / power(10::numeric,minor_unit),minor_unit)::text,
        'expense',round(expense / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY month,currency_code),'[]')
      FROM (SELECT accounting_date-(extract(day FROM accounting_date)::int-1) AS month,currency_code,minor_unit,
          sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS income,
          sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS expense FROM rl GROUP BY 1,2,3) m),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'class',role_class,'group',role_id,
        'accountCode',account_code,'accountLabel',account_label,
        'amount',round(minor / power(10::numeric,minor_unit),minor_unit)::text)
        ORDER BY currency_code,role_class DESC,role_id,account_code),'[]')
      FROM (SELECT currency_code,minor_unit,role_class,role_id,account_code,account_label,sum(signed) AS minor
        FROM rl GROUP BY 1,2,3,4,5,6) g),
    -- Parts are the cost lines of stock postings; other cost is every other
    -- cost line. Each line is in exactly one, so parts + other = cost.
    'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,
        'revenue',round(revenue / power(10::numeric,minor_unit),minor_unit)::text,
        'parts',round(parts / power(10::numeric,minor_unit),minor_unit)::text,
        'otherCost',round((cost - parts) / power(10::numeric,minor_unit),minor_unit)::text,
        'cost',round(cost / power(10::numeric,minor_unit),minor_unit)::text,
        'margin',round((revenue - cost) / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY currency_code),'[]')
      FROM (SELECT currency_code,minor_unit,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
        sum(CASE WHEN role_class='expense' AND source='stock' THEN signed ELSE 0 END) AS parts,
        sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM rl GROUP BY 1,2) g),
    'postings',(SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',entry_id,'entryNumber',entry_number::text,'line',line_number,
        'day',accounting_date,'kind',entry_kind,'source',source,'accountCode',account_code,'currency',currency_code,
        'side',CASE side WHEN 'D' THEN 'debit' ELSE 'credit' END,
        'amount',round(amount / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY entry_number,line_number),'[]')
      FROM (SELECT * FROM rl ORDER BY entry_number,line_number LIMIT posting_cap) p),
    'postingsTruncated',(SELECT count(*) FROM rl) > posting_cap,
    -- What the figures are made of: 'document' for invoice and bill postings
    -- (open-item issue and void) and an owner's posting rule (post and
    -- reverse), 'stock' for stock taken (issue, return, held release),
    -- 'journal' for everything else.
    'sources',(SELECT coalesce(jsonb_agg(DISTINCT source),'[]') FROM rl))
    INTO answer;
  RETURN answer; END $$;
