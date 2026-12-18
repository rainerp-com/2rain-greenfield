-- INTERCOMPANY-1: intercompany transactions and the consolidated trial balance
-- (ADR-0093 sections 4, 6 and 9; plan "multi-entity operations" over the
-- legalEntityId dimension, ADR-0015). Engine slice: storage, three internal
-- definers granted to no one, and one company-checked read granted to the
-- runtime. The gateway operation, its Customize/drafter setup and the screen
-- are INTERCOMPANY-2 (packet record, follow-ups).
--
-- Rulings the owner must approve before merge (packet record):
--  R1 a due-from account is an existing other_current_asset account and a
--     due-to account an existing other_current_liability account of that
--     company; no new core role (door 2) is added here.
--  R2 one designated pair of accounts per company and counterparty; an account
--     serves one counterparty in one direction only, so elimination is never
--     ambiguous.
--  R3 a person posts or reverses only with intercompany_post in BOTH companies.
--  R4 consolidation eliminates every designated balance between two selected
--     companies and shows the remainder as its own "unmatched intercompany
--     difference" line per pair; it never nets it into another account.
--
-- Multi-entry write (ADR-0093 section 6, correction 2026-11-26). The writer's
-- R4 tripwire refuses a second ledger_write_entry call in one transaction,
-- because "counter last" holds per call: after entry 1 the transaction holds
-- that company's counter row. A deadlock then needs a second transaction that
-- holds a row entry 2 asks for while it waits on entry 1's counter, so it must
-- itself hold a row of company 2 before asking for a row of company 1. Every
-- other writer makes one call in one company and takes nothing of another; the
-- two definers below write two DIFFERENT companies, always the lower company
-- ID first, so two of them meet in the same order and the waits form no cycle.
-- Only these definers clear the marker between their two calls, after proving
-- the companies differ and are ordered. Nothing in the writer changes.

CREATE TABLE platform.ledger_intercompany_accounts (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  counterparty_company_id uuid NOT NULL,
  due_from_account_id uuid NOT NULL,
  due_to_account_id uuid NOT NULL,
  designated_by uuid NOT NULL,
  designated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, counterparty_company_id),
  UNIQUE (tenant_id, environment_id, company_id, due_from_account_id),
  UNIQUE (tenant_id, environment_id, company_id, due_to_account_id),
  CHECK (company_id <> counterparty_company_id),
  CHECK (due_from_account_id <> due_to_account_id),
  FOREIGN KEY (tenant_id, environment_id, counterparty_company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id, environment_id, company_id, due_from_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, due_to_account_id) REFERENCES platform.ledger_accounts
);

-- One confirmed intercompany step: both entries, the person and the request key
-- it replays under. The entries carry its ID as their operation receipt, so
-- each side finds the other (linked both ways).
CREATE TABLE platform.ledger_intercompany_transactions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  request_key uuid NOT NULL,
  request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
  principal_id uuid NOT NULL,
  from_company_id uuid NOT NULL,
  to_company_id uuid NOT NULL,
  currency_code text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  from_entry_id uuid NOT NULL,
  to_entry_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, transaction_id),
  UNIQUE (tenant_id, environment_id, request_key),
  CHECK (from_company_id <> to_company_id),
  FOREIGN KEY (tenant_id, environment_id, from_entry_id, from_company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, to_entry_id, to_company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code)
);

-- At most one reversal per transaction (the primary key), both sides or none.
CREATE TABLE platform.ledger_intercompany_reversals (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  from_company_id uuid NOT NULL,
  to_company_id uuid NOT NULL,
  currency_code text NOT NULL,
  from_entry_id uuid NOT NULL,
  to_entry_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, transaction_id),
  FOREIGN KEY (tenant_id, environment_id, transaction_id) REFERENCES platform.ledger_intercompany_transactions,
  FOREIGN KEY (tenant_id, environment_id, from_entry_id, from_company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, to_entry_id, to_company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code)
);

CREATE FUNCTION north_star_internal.ledger_intercompany_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'ledger.intercompanyImmutable'; END $$;
CREATE TRIGGER ledger_intercompany_accounts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.ledger_intercompany_accounts FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_intercompany_immutable();
CREATE TRIGGER ledger_intercompany_transactions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.ledger_intercompany_transactions FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_intercompany_immutable();
CREATE TRIGGER ledger_intercompany_reversals_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.ledger_intercompany_reversals FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_intercompany_immutable();

-- The trusted principal holds intercompany_post in the company (live membership,
-- unscoped or scoped to it; the ledger's one predicate, 0157).
CREATE FUNCTION north_star_internal.ledger_may_intercompany(company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_may(company,
    'northstar.ledger:permission.intercompany_post', 'northstar.ledger:capability.journal')
$$;

-- The principal, or a refusal: no principal is never a person.
CREATE FUNCTION north_star_internal.ledger_intercompany_principal() RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; BEGIN
  IF p IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  RETURN p; END $$;

-- Designate, in `company`, the accounts that carry what `counterparty` owes it
-- (due from) and what it owes `counterparty` (due to). The person configures
-- this company's books and may read the counterparty's journal; "not yours"
-- and "not there" are one refusal. Locks the company row FOR UPDATE and nothing
-- else (ADR-0093 section 6: an account edit locks exactly one row).
CREATE FUNCTION north_star_internal.ledger_intercompany_designate(company uuid, counterparty uuid,
  due_from uuid, due_to uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.ledger_intercompany_principal(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF company IS NULL OR counterparty IS NULL OR company = counterparty THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
     OR NOT north_star_internal.ledger_may_read(counterparty)
     OR NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, counterparty))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (t, e, company, due_from) AND a.active AND a.kind_role_id = 'northstar.ledger:role.other_current_asset')
     OR NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (t, e, company, due_to) AND a.active AND a.kind_role_id = 'northstar.ledger:role.other_current_liability')
    THEN RAISE EXCEPTION 'ledger.intercompanyAccountKind'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
      AND (d.counterparty_company_id = counterparty
        OR d.due_from_account_id IN (due_from, due_to) OR d.due_to_account_id IN (due_from, due_to)))
    THEN RAISE EXCEPTION 'ledger.intercompanyDesignated'; END IF;
  INSERT INTO platform.ledger_intercompany_accounts (tenant_id, environment_id, company_id, counterparty_company_id,
      due_from_account_id, due_to_account_id, designated_by)
    VALUES (t, e, company, counterparty, due_from, due_to, who); END $$;

-- Writes `lines` in each of two companies as manual entries of one operation
-- receipt, lower company ID first, in this one transaction (see header).
-- `sides` is a jsonb object {companyId: lines}. Returns {companyId: entryId}.
CREATE FUNCTION north_star_internal.ledger_intercompany_write_pair(released uuid, receipt uuid, ordinal integer,
  reason text, day text, currency text, sides jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE first uuid; second uuid; written jsonb := '{}'; company uuid; BEGIN
  SELECT (array_agg(k::uuid ORDER BY k::uuid))[1], (array_agg(k::uuid ORDER BY k::uuid DESC))[1] INTO first, second
    FROM jsonb_object_keys(sides) k;
  IF (SELECT count(*) FROM jsonb_object_keys(sides)) <> 2 OR first IS NULL OR first >= second THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  FOREACH company IN ARRAY ARRAY[first, second] LOOP
    IF company = second THEN
      -- The one multi-entry exception (header): a different company, in order.
      PERFORM set_config('north_star.ledger_entry_written', '', true); END IF;
    written := written || jsonb_build_object(company::text, north_star_internal.ledger_write_entry(released, company,
      'manual', jsonb_build_object('civil', day), currency, sides->(company::text),
      jsonb_build_object('operationReceiptId', receipt, 'entryOrdinal', ordinal, 'reasonCode', reason), NULL)); END LOOP;
  RETURN written; END $$;

-- One intercompany step. input = {fromCompany, toCompany, currency, amount
-- (minor units), date (civil), fromAccount, toAccount}. The from company
-- debits its due-from-to-company account and credits fromAccount; the to
-- company debits toAccount and credits its due-to-from-company account. Each
-- entry balances in its own company. A retry with the same request key and the
-- same input by the same person returns the stored step; anything else refuses.
CREATE FUNCTION north_star_internal.ledger_intercompany_post(released uuid, request uuid, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.ledger_intercompany_principal();
  from_company uuid; to_company uuid; amount bigint; currency text; offset_from uuid; offset_to uuid;
  digest text; prior platform.ledger_intercompany_transactions;
  from_pair platform.ledger_intercompany_accounts; to_pair platform.ledger_intercompany_accounts;
  txn uuid := gen_random_uuid(); written jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF released IS NULL OR request IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object'
     OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(input) k)
        IS DISTINCT FROM ARRAY['amount','currency','date','fromAccount','fromCompany','toAccount','toCompany']
     OR jsonb_typeof(input->'amount') IS DISTINCT FROM 'number' OR (input->>'amount') !~ '^[1-9][0-9]{0,17}$'
    THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF; BEGIN
    from_company := (input->>'fromCompany')::uuid; to_company := (input->>'toCompany')::uuid;
    offset_from := (input->>'fromAccount')::uuid; offset_to := (input->>'toAccount')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'ledger.invalidOperation'; END;
  amount := (input->>'amount')::bigint; currency := input->>'currency';
  IF from_company IS NULL OR to_company IS NULL OR from_company = to_company THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- R3: permitted in BOTH companies, one refusal for either.
  IF NOT north_star_internal.ledger_may_intercompany(from_company) OR NOT north_star_internal.ledger_may_intercompany(to_company)
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  digest := encode(sha256(convert_to(jsonb_build_object('principal', who, 'input', input)::text, 'UTF8')), 'hex');
  SELECT * INTO prior FROM platform.ledger_intercompany_transactions x WHERE (x.tenant_id, x.environment_id, x.request_key) = (t, e, request);
  IF FOUND THEN
    IF prior.request_digest <> digest THEN RAISE EXCEPTION 'ledger.requestKeyReused'; END IF;
    RETURN jsonb_build_object('transactionId', prior.transaction_id, 'fromEntryId', prior.from_entry_id,
      'toEntryId', prior.to_entry_id, 'replayed', true); END IF;
  SELECT * INTO from_pair FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.counterparty_company_id) = (t, e, from_company, to_company);
  SELECT * INTO to_pair FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.counterparty_company_id) = (t, e, to_company, from_company);
  IF from_pair.company_id IS NULL OR to_pair.company_id IS NULL THEN RAISE EXCEPTION 'ledger.intercompanyNotDesignated'; END IF;
  -- A designated account moves only through this step and its reversal.
  IF EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id) = (t, e)
      AND ((d.company_id = from_company AND offset_from IN (d.due_from_account_id, d.due_to_account_id))
        OR (d.company_id = to_company AND offset_to IN (d.due_from_account_id, d.due_to_account_id))))
    THEN RAISE EXCEPTION 'ledger.intercompanyOffsetRefused'; END IF;
  written := north_star_internal.ledger_intercompany_write_pair(released, txn, 1, 'intercompany.post', input->>'date', currency,
    jsonb_build_object(
      from_company::text, jsonb_build_array(
        jsonb_build_object('accountId', from_pair.due_from_account_id, 'side', 'D', 'amount', amount),
        jsonb_build_object('accountId', offset_from, 'side', 'C', 'amount', amount)),
      to_company::text, jsonb_build_array(
        jsonb_build_object('accountId', offset_to, 'side', 'D', 'amount', amount),
        jsonb_build_object('accountId', to_pair.due_to_account_id, 'side', 'C', 'amount', amount))));
  INSERT INTO platform.ledger_intercompany_transactions (tenant_id, environment_id, transaction_id, request_key, request_digest,
      principal_id, from_company_id, to_company_id, currency_code, amount, from_entry_id, to_entry_id)
    VALUES (t, e, txn, request, digest, who, from_company, to_company, currency, amount,
      (written->>(from_company::text))::uuid, (written->>(to_company::text))::uuid);
  RETURN jsonb_build_object('transactionId', txn, 'fromEntryId', written->>(from_company::text),
    'toEntryId', written->>(to_company::text), 'replayed', false); END $$;

-- Reverse one step on `day`: the exact mirror of each stored entry, both
-- companies in this one transaction or neither (a closed day or an inactive
-- account in either refuses the whole). Once per step; a repeat returns it.
CREATE FUNCTION north_star_internal.ledger_intercompany_reverse(released uuid, transaction uuid, day text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.ledger_intercompany_principal();
  x platform.ledger_intercompany_transactions; prior platform.ledger_intercompany_reversals; written jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF released IS NULL OR transaction IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- The step row FOR SHARE serializes two reversals of it with the insert below.
  SELECT * INTO x FROM platform.ledger_intercompany_transactions s
    WHERE (s.tenant_id, s.environment_id, s.transaction_id) = (t, e, transaction) FOR SHARE;
  IF NOT FOUND OR NOT north_star_internal.ledger_may_intercompany(x.from_company_id)
     OR NOT north_star_internal.ledger_may_intercompany(x.to_company_id) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT * INTO prior FROM platform.ledger_intercompany_reversals r WHERE (r.tenant_id, r.environment_id, r.transaction_id) = (t, e, transaction);
  IF FOUND THEN RETURN jsonb_build_object('transactionId', transaction, 'fromEntryId', prior.from_entry_id,
      'toEntryId', prior.to_entry_id, 'replayed', true); END IF;
  written := north_star_internal.ledger_intercompany_write_pair(released, transaction, 2, 'intercompany.reversal', day,
    x.currency_code, (SELECT jsonb_object_agg(s.company_id::text, (SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id,
        'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END, 'amount', l.amount) ORDER BY l.line_number)
        FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, s.entry_id)))
      FROM (VALUES (x.from_company_id, x.from_entry_id), (x.to_company_id, x.to_entry_id)) s(company_id, entry_id)));
  INSERT INTO platform.ledger_intercompany_reversals (tenant_id, environment_id, transaction_id, principal_id,
      from_company_id, to_company_id, currency_code, from_entry_id, to_entry_id)
    VALUES (t, e, transaction, who, x.from_company_id, x.to_company_id, x.currency_code,
      (written->>(x.from_company_id::text))::uuid, (written->>(x.to_company_id::text))::uuid);
  RETURN jsonb_build_object('transactionId', transaction, 'fromEntryId', written->>(x.from_company_id::text),
    'toEntryId', written->>(x.to_company_id::text), 'replayed', false); END $$;

-- The consolidated trial balance through the end of `through_month` over the
-- selected companies, in one currency. Refuses as a whole when the reader may
-- not read any selected company's journal, or when a selected company holds a
-- balance in another currency (multi-currency consolidation is a follow-up).
-- Rows: 'account' (a company account's net balance), 'elimination' (the exact
-- opposite of a designated balance between two selected companies) and
-- 'difference' (per company pair, what the eliminations leave: zero when both
-- sides match, otherwise its own line, never hidden in another account).
-- Every row is debit or credit, never both; the debit and credit totals agree.
CREATE FUNCTION platform.ledger_read_consolidated_trial_balance(companies uuid[], currency text, through_month date)
RETURNS TABLE (row_kind text, company_id uuid, counterparty_company_id uuid, account_id uuid, account_code text,
  account_label text, role_id text, debit bigint, credit bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); c uuid; BEGIN
  IF companies IS NULL OR cardinality(companies) NOT BETWEEN 1 AND 50 OR array_position(companies, NULL) IS NOT NULL
     OR (SELECT count(DISTINCT x) FROM unnest(companies) x) <> cardinality(companies)
     OR through_month IS NULL OR NOT isfinite(through_month) OR extract(day FROM through_month) <> 1
     OR NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code = currency)
    THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  FOREACH c IN ARRAY companies LOOP
    IF NOT north_star_internal.ledger_may_read(c) THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF; END LOOP;
  IF EXISTS (SELECT FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id) = (t, e)
      AND b.company_id = ANY (companies) AND b.accounting_month <= through_month AND b.currency_code <> currency
      GROUP BY b.company_id, b.account_id, b.currency_code HAVING sum(b.debit_total - b.credit_total) <> 0)
    THEN RAISE EXCEPTION 'ledger.consolidationMixedCurrency'; END IF;
  RETURN QUERY
  WITH net AS (
    SELECT b.company_id, b.account_id, sum(b.debit_total - b.credit_total)::bigint AS amount
      FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.currency_code) = (t, e, currency)
        AND b.company_id = ANY (companies) AND b.accounting_month <= through_month
      GROUP BY b.company_id, b.account_id),
  designated AS (
    SELECT d.company_id, d.counterparty_company_id, a.account_id
      FROM platform.ledger_intercompany_accounts d
      CROSS JOIN LATERAL (VALUES (d.due_from_account_id), (d.due_to_account_id)) a(account_id)
      WHERE (d.tenant_id, d.environment_id) = (t, e)
        AND d.company_id = ANY (companies) AND d.counterparty_company_id = ANY (companies)),
  eliminated AS (
    SELECT g.company_id, g.counterparty_company_id, g.account_id, -coalesce(n.amount, 0) AS amount
      FROM designated g LEFT JOIN net n USING (company_id, account_id)),
  rows AS (
    SELECT 'account'::text AS kind, n.company_id, NULL::uuid AS counterparty, n.account_id, n.amount FROM net n
    UNION ALL
    SELECT 'elimination', x.company_id, x.counterparty_company_id, x.account_id, x.amount FROM eliminated x
    UNION ALL
    -- Per unordered pair: what eliminating both companies' balances leaves.
    SELECT 'difference', least(x.company_id, x.counterparty_company_id), greatest(x.company_id, x.counterparty_company_id),
        NULL::uuid, -sum(x.amount)::bigint
      FROM eliminated x GROUP BY least(x.company_id, x.counterparty_company_id), greatest(x.company_id, x.counterparty_company_id))
  SELECT r.kind, r.company_id, r.counterparty, r.account_id, a.account_code, a.label, a.kind_role_id,
      greatest(r.amount, 0)::bigint, greatest(-r.amount, 0)::bigint
    FROM rows r LEFT JOIN platform.ledger_accounts a
      ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, r.company_id, r.account_id)
    WHERE r.amount <> 0
    ORDER BY CASE r.kind WHEN 'account' THEN 1 WHEN 'elimination' THEN 2 ELSE 3 END, r.company_id, a.account_code,
      r.counterparty; END $$;

DO $access$ DECLARE tab text; routine text; BEGIN
  FOREACH tab IN ARRAY ARRAY['ledger_intercompany_accounts','ledger_intercompany_transactions','ledger_intercompany_reversals'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', tab);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab); END LOOP;
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.ledger_intercompany_immutable()',
      'north_star_internal.ledger_may_intercompany(uuid)',
      'north_star_internal.ledger_intercompany_principal()',
      'north_star_internal.ledger_intercompany_designate(uuid,uuid,uuid,uuid)',
      'north_star_internal.ledger_intercompany_write_pair(uuid,uuid,integer,text,text,text,jsonb)',
      'north_star_internal.ledger_intercompany_post(uuid,uuid,jsonb)',
      'north_star_internal.ledger_intercompany_reverse(uuid,uuid,text)',
      'platform.ledger_read_consolidated_trial_balance(uuid[],text,date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.ledger_read_consolidated_trial_balance(uuid[],text,date) TO north_star_runtime;
