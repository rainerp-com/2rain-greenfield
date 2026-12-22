-- INTERCOMPANY-2: the intercompany engine (0184) made reachable safely
-- (packet record INTERCOMPANY-2; review of INTERCOMPANY-1 at 01f594db9).
--
-- 1. Three confirmation-class applies, called by the gateway through the
--    ledger executor exactly as Close and books start are: each consumes the
--    person's single-use grant (ledger_consume_grant), whose invocation the
--    grant row's commit trigger (0074) requires to be a successful trust
--    invocation with its change document: the audit row. The step's ID IS that
--    invocation, so both entries carry the gateway receipt as their operation
--    receipt; designation and reversal rows store it in `invocation_id`.
-- 2. The engine itself checks liveness: both companies are live legal-entity
--    records (not archived, active), locked FOR SHARE in ascending ID order;
--    the applies lock the pinned release pointer and the policy epoch. The
--    consolidated read checks, per selected company, the same access as the
--    report reads (platform.ledger_report_access: journal read, pinned active
--    release, current policy epoch, live company).
-- 3. 'Matched' is per DIRECTION (owner ruling, INTERCOMPANY-2 brief): what A
--    says B owes it (A due-from-B) is compared with what B says it owes A
--    (B due-to-A), and the reverse direction separately, so two mismatches in
--    opposite directions never net to zero.
-- 4. A post shows a preview first (platform.ledger_intercompany_review) and is
--    confirmed with its digest; anything that changes the planned lines after
--    the preview refuses (ledger.previewChanged).
-- 5. A reversal day earlier than the original entries' day refuses (review L4).
-- 6. The tables are revoked from north_star_runtime too (review L8).
-- Pre-tenant (ADR-0066): the 0184 tables gain a NOT NULL column; no rows exist.

ALTER TABLE platform.ledger_intercompany_accounts ADD COLUMN invocation_id uuid NOT NULL;
ALTER TABLE platform.ledger_intercompany_reversals ADD COLUMN invocation_id uuid NOT NULL;
ALTER TABLE platform.ledger_intercompany_accounts ADD UNIQUE (tenant_id, environment_id, invocation_id);
ALTER TABLE platform.ledger_intercompany_reversals ADD UNIQUE (tenant_id, environment_id, invocation_id);

DROP FUNCTION north_star_internal.ledger_intercompany_designate(uuid,uuid,uuid,uuid);
DROP FUNCTION north_star_internal.ledger_intercompany_post(uuid,uuid,jsonb);
DROP FUNCTION north_star_internal.ledger_intercompany_reverse(uuid,uuid,text);
DROP FUNCTION platform.ledger_read_consolidated_trial_balance(uuid[],text,date);

-- Both companies are live legal-entity records, locked FOR SHARE lower ID
-- first (every intercompany caller takes them in the same order); otherwise
-- the one refusal 'ledger.unavailable' (archived, inactive and absent alike).
CREATE FUNCTION north_star_internal.ledger_intercompany_live(x uuid, y uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF x IS NULL OR y IS NULL OR x = y
     OR north_star_internal.ledger_company_live(least(x, y), true) IS NULL
     OR north_star_internal.ledger_company_live(greatest(x, y), true) IS NULL
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;

-- A live company by its code in the released legal-entity master, or NULL.
CREATE FUNCTION north_star_internal.ledger_intercompany_company(code text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE master jsonb; found uuid; BEGIN
  IF code IS NULL OR code = '' THEN RETURN NULL; END IF; BEGIN
    SELECT v INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v
      WHERE v ? 'legalEntityMaster';
  EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'ledger.companyRegistryUnavailable'; END;
  EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND archived_at IS NULL AND %I = $3 AND %I = $4',
      master->>'physicalTableName', master#>>'{legalEntityMaster,fieldColumns,code}',
      master#>>'{legalEntityMaster,fieldColumns,status}')
    INTO found USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), code,
      master#>>'{legalEntityMaster,activeStatusValue}';
  RETURN found; END $$;

-- An account of `company` by its code, or NULL.
CREATE FUNCTION north_star_internal.ledger_intercompany_account(company uuid, code text) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.account_id FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, code)
$$;

-- '123.45' in `currency` as minor units; NULL unless a positive amount with no
-- more decimals than the currency has.
CREATE FUNCTION north_star_internal.ledger_intercompany_minor(amount text, currency text) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE digits smallint; whole text; frac text; minor bigint; BEGIN
  SELECT k.minor_unit INTO digits FROM platform.ledger_currencies k WHERE k.currency_code = currency;
  IF digits IS NULL OR amount IS NULL OR amount !~ '^[0-9]{1,15}(\.[0-9]{1,4})?$' THEN RETURN NULL; END IF;
  whole := split_part(amount, '.', 1); frac := split_part(amount, '.', 2);
  IF length(frac) > digits THEN RETURN NULL; END IF;
  minor := whole::bigint * (10::numeric ^ digits)::bigint + coalesce(nullif(rpad(frac, digits, '0'), '')::bigint, 0);
  RETURN CASE WHEN minor > 0 THEN minor END; END $$;

-- Designate, in `company`, the accounts that carry what `counterparty` owes it
-- (due from) and what it owes `counterparty` (due to). Unchanged from 0184
-- except: both companies must be live (engine check) and the row keeps the
-- gateway invocation that authorized it.
CREATE FUNCTION north_star_internal.ledger_intercompany_designate(company uuid, counterparty uuid,
  due_from uuid, due_to uuid, receipt uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.ledger_intercompany_principal(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF company IS NULL OR counterparty IS NULL OR company = counterparty OR receipt IS NULL THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
     OR NOT north_star_internal.ledger_may_read(counterparty)
     OR NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, counterparty))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  PERFORM north_star_internal.ledger_intercompany_live(company, counterparty);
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
      due_from_account_id, due_to_account_id, designated_by, invocation_id)
    VALUES (t, e, company, counterparty, due_from, due_to, who, receipt); END $$;

-- The planned lines of one step, per company: {companyId: lines}, or a named
-- refusal. Shared by the preview and the post, so what was previewed is what
-- posts. Permission, liveness and designation are the caller's checks.
CREATE FUNCTION north_star_internal.ledger_intercompany_plan(from_company uuid, to_company uuid, amount bigint,
  offset_from uuid, offset_to uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  from_pair platform.ledger_intercompany_accounts; to_pair platform.ledger_intercompany_accounts; BEGIN
  SELECT * INTO from_pair FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.counterparty_company_id) = (t, e, from_company, to_company);
  SELECT * INTO to_pair FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.counterparty_company_id) = (t, e, to_company, from_company);
  IF from_pair.company_id IS NULL OR to_pair.company_id IS NULL THEN RAISE EXCEPTION 'ledger.intercompanyNotDesignated'; END IF;
  -- The step never offsets against a designated account (a manual journal
  -- still can; the consolidated read then shows the difference).
  IF offset_from IS NULL OR offset_to IS NULL OR EXISTS (SELECT FROM platform.ledger_intercompany_accounts d
      WHERE (d.tenant_id, d.environment_id) = (t, e)
      AND ((d.company_id = from_company AND offset_from IN (d.due_from_account_id, d.due_to_account_id))
        OR (d.company_id = to_company AND offset_to IN (d.due_from_account_id, d.due_to_account_id))))
    THEN RAISE EXCEPTION 'ledger.intercompanyOffsetRefused'; END IF;
  RETURN jsonb_build_object(
    from_company::text, jsonb_build_array(
      jsonb_build_object('accountId', from_pair.due_from_account_id, 'side', 'D', 'amount', amount),
      jsonb_build_object('accountId', offset_from, 'side', 'C', 'amount', amount)),
    to_company::text, jsonb_build_array(
      jsonb_build_object('accountId', offset_to, 'side', 'D', 'amount', amount),
      jsonb_build_object('accountId', to_pair.due_to_account_id, 'side', 'C', 'amount', amount))); END $$;

-- One intercompany step (0184 semantics). `receipt` is the gateway invocation:
-- it becomes the step ID and each entry's operation receipt. The engine checks
-- permission in BOTH companies and that both are live.
CREATE FUNCTION north_star_internal.ledger_intercompany_post(released uuid, request uuid, input jsonb, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.ledger_intercompany_principal();
  from_company uuid; to_company uuid; amount bigint; currency text; offset_from uuid; offset_to uuid;
  digest text; prior platform.ledger_intercompany_transactions; written jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF released IS NULL OR request IS NULL OR receipt IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object'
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
  PERFORM north_star_internal.ledger_intercompany_live(from_company, to_company);
  digest := encode(sha256(convert_to(jsonb_build_object('principal', who, 'input', input)::text, 'UTF8')), 'hex');
  SELECT * INTO prior FROM platform.ledger_intercompany_transactions x WHERE (x.tenant_id, x.environment_id, x.request_key) = (t, e, request);
  IF FOUND THEN
    IF prior.request_digest <> digest THEN RAISE EXCEPTION 'ledger.requestKeyReused'; END IF;
    RETURN jsonb_build_object('transactionId', prior.transaction_id, 'fromEntryId', prior.from_entry_id,
      'toEntryId', prior.to_entry_id, 'replayed', true); END IF;
  written := north_star_internal.ledger_intercompany_write_pair(released, receipt, 1, 'intercompany.post', input->>'date', currency,
    north_star_internal.ledger_intercompany_plan(from_company, to_company, amount, offset_from, offset_to));
  INSERT INTO platform.ledger_intercompany_transactions (tenant_id, environment_id, transaction_id, request_key, request_digest,
      principal_id, from_company_id, to_company_id, currency_code, amount, from_entry_id, to_entry_id)
    VALUES (t, e, receipt, request, digest, who, from_company, to_company, currency, amount,
      (written->>(from_company::text))::uuid, (written->>(to_company::text))::uuid);
  RETURN jsonb_build_object('transactionId', receipt, 'fromEntryId', written->>(from_company::text),
    'toEntryId', written->>(to_company::text), 'replayed', false); END $$;

-- Reverse one step on `day`: the exact mirror of each stored entry, both
-- companies in this one transaction or neither. Once per step: the reversal
-- primary key and the journal's operation key (receipt, ordinal 2) refuse a
-- second writer, whose transaction then rolls back whole; a later repeat
-- returns the first. (The FOR SHARE below does not serialize two reversals.)
-- A day before the original entries' day refuses (ledger.reversalBeforeOriginal).
CREATE FUNCTION north_star_internal.ledger_intercompany_reverse(released uuid, transaction uuid, day text, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.ledger_intercompany_principal();
  x platform.ledger_intercompany_transactions; prior platform.ledger_intercompany_reversals; written jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF released IS NULL OR transaction IS NULL OR receipt IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO x FROM platform.ledger_intercompany_transactions s
    WHERE (s.tenant_id, s.environment_id, s.transaction_id) = (t, e, transaction) FOR SHARE;
  IF NOT FOUND OR NOT north_star_internal.ledger_may_intercompany(x.from_company_id)
     OR NOT north_star_internal.ledger_may_intercompany(x.to_company_id) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  PERFORM north_star_internal.ledger_intercompany_live(x.from_company_id, x.to_company_id);
  SELECT * INTO prior FROM platform.ledger_intercompany_reversals r WHERE (r.tenant_id, r.environment_id, r.transaction_id) = (t, e, transaction);
  IF FOUND THEN RETURN jsonb_build_object('transactionId', transaction, 'fromEntryId', prior.from_entry_id,
      'toEntryId', prior.to_entry_id, 'replayed', true); END IF;
  IF north_star_internal.ledger_civil_date(day) < (SELECT max(n.accounting_date) FROM platform.ledger_entries n
      WHERE (n.tenant_id, n.environment_id) = (t, e) AND n.entry_id IN (x.from_entry_id, x.to_entry_id))
    THEN RAISE EXCEPTION 'ledger.reversalBeforeOriginal'; END IF;
  written := north_star_internal.ledger_intercompany_write_pair(released, transaction, 2, 'intercompany.reversal', day,
    x.currency_code, (SELECT jsonb_object_agg(s.company_id::text, (SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id,
        'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END, 'amount', l.amount) ORDER BY l.line_number)
        FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, s.entry_id)))
      FROM (VALUES (x.from_company_id, x.from_entry_id), (x.to_company_id, x.to_entry_id)) s(company_id, entry_id)));
  INSERT INTO platform.ledger_intercompany_reversals (tenant_id, environment_id, transaction_id, principal_id,
      from_company_id, to_company_id, currency_code, from_entry_id, to_entry_id, invocation_id)
    VALUES (t, e, transaction, who, x.from_company_id, x.to_company_id, x.currency_code,
      (written->>(x.from_company_id::text))::uuid, (written->>(x.to_company_id::text))::uuid, receipt);
  RETURN jsonb_build_object('transactionId', transaction, 'fromEntryId', written->>(x.from_company_id::text),
    'toEntryId', written->>(x.to_company_id::text), 'replayed', false); END $$;

-- The common shape of an apply's input: {recordId (the company record),
-- expectedRevision, arguments} with exactly `keys` as text arguments.
CREATE FUNCTION north_star_internal.ledger_intercompany_input(input jsonb, keys text[]) RETURNS uuid
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object'
     OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(input->'arguments') k)
        IS DISTINCT FROM (SELECT array_agg(k ORDER BY k) FROM unnest(keys) k)
     OR EXISTS (SELECT FROM jsonb_each(input->'arguments') a WHERE jsonb_typeof(a.value) <> 'string')
    THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  RETURN (input->>'recordId')::uuid; END $$;

-- The pinned release, the policy epoch and the company record's revision, as
-- every ledger apply holds them (lock 1 pointer FOR SHARE, lock 2 epoch).
CREATE FUNCTION north_star_internal.ledger_intercompany_admit(company uuid, released uuid, expected_fence bigint,
  policy_version text, expected_revision bigint) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE locked text; BEGIN
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF north_star_internal.ledger_company_live(company, false) IS DISTINCT FROM expected_revision THEN
    -- Absent, archived and inactive companies are one refusal with a moved revision.
    IF north_star_internal.ledger_company_live(company, false) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  RETURN 'northstar.current-policy/' || locked; END $$;

-- The resolved step of a post input's arguments (codes and a decimal amount,
-- as a person types them in the Task form), or a named refusal.
CREATE FUNCTION north_star_internal.ledger_intercompany_step(company uuid, args jsonb,
  OUT to_company uuid, OUT currency text, OUT amount bigint, OUT civil text, OUT offset_from uuid, OUT offset_to uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  to_company := north_star_internal.ledger_intercompany_company(args->>'counterpartyCode');
  currency := args->>'currency';
  amount := north_star_internal.ledger_intercompany_minor(args->>'amount', currency);
  civil := args->>'date';
  IF to_company IS NULL OR to_company = company THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF amount IS NULL OR north_star_internal.ledger_civil_date(civil) IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  offset_from := north_star_internal.ledger_intercompany_account(company, args->>'fromAccountCode');
  offset_to := north_star_internal.ledger_intercompany_account(to_company, args->>'toAccountCode');
  IF offset_from IS NULL OR offset_to IS NULL THEN RAISE EXCEPTION 'ledger.intercompanyAccountUnknown'; END IF; END $$;

-- The digest a preview shows and a confirmation must carry: the resolved
-- companies, currency, date and every planned line.
CREATE FUNCTION north_star_internal.ledger_intercompany_digest(company uuid, to_company uuid, currency text,
  civil text, sides jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object('from', company, 'to', to_company, 'currency', currency,
    'date', civil, 'lines', sides)::text, 'UTF8')), 'hex')
$$;

-- The preview of a post (read-only): both planned entries as rows
-- [company code-free ID, account code, debit, credit] and the digest the
-- confirmation carries. Same access as the post: intercompany_post in both
-- companies, both live, the pinned release and the current epoch.
CREATE FUNCTION platform.ledger_intercompany_review(released uuid, pinned_fence bigint, epoch text, company uuid, args jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s record; sides jsonb; BEGIN
  IF jsonb_typeof(args) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF platform.ledger_report_access(company, released, pinned_fence, epoch) IS NOT TRUE
     OR NOT north_star_internal.ledger_may_intercompany(company) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT * INTO s FROM north_star_internal.ledger_intercompany_step(company, args - 'previewDigest');
  IF NOT north_star_internal.ledger_may_intercompany(s.to_company)
     OR north_star_internal.ledger_company_live(s.to_company, false) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  sides := north_star_internal.ledger_intercompany_plan(company, s.to_company, s.amount, s.offset_from, s.offset_to);
  RETURN jsonb_build_object('previewDigest', north_star_internal.ledger_intercompany_digest(company, s.to_company, s.currency, s.civil, sides),
    'currency', s.currency, 'date', s.civil, 'rows', (SELECT jsonb_agg(jsonb_build_array(c.key, a.account_code,
        CASE l->>'side' WHEN 'D' THEN l->>'amount' ELSE '' END, CASE l->>'side' WHEN 'C' THEN l->>'amount' ELSE '' END)
        ORDER BY c.key <> company::text, o)
      FROM jsonb_each(sides) c CROSS JOIN LATERAL jsonb_array_elements(c.value) WITH ORDINALITY AS x(l, o)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (t, e, c.key::uuid, (l->>'accountId')::uuid))); END $$;

-- Apply: designate (on the company record). arguments {counterpartyCode,
-- dueFromCode, dueToCode}.
CREATE FUNCTION platform.ledger_apply_intercompany_designate(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid := north_star_internal.ledger_intercompany_input(input, ARRAY['counterpartyCode','dueFromCode','dueToCode']);
  args jsonb := input->'arguments'; invocation uuid; locked text; counterparty uuid; due_from uuid; due_to uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_intercompany_designate',
    released, expected_fence, operation, request_key, input, channel);
  locked := north_star_internal.ledger_intercompany_admit(company, released, expected_fence, policy_version,
    (input->>'expectedRevision')::bigint);
  counterparty := north_star_internal.ledger_intercompany_company(args->>'counterpartyCode');
  IF counterparty IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  due_from := north_star_internal.ledger_intercompany_account(company, args->>'dueFromCode');
  due_to := north_star_internal.ledger_intercompany_account(company, args->>'dueToCode');
  IF due_from IS NULL OR due_to IS NULL THEN RAISE EXCEPTION 'ledger.intercompanyAccountUnknown'; END IF;
  PERFORM north_star_internal.ledger_intercompany_designate(company, counterparty, due_from, due_to, invocation);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'intercompanyCounterparty', 'old', NULL, 'new', counterparty::text),
      jsonb_build_object('fact', 'intercompanyDueFrom', 'old', NULL, 'new', args->>'dueFromCode'),
      jsonb_build_object('fact', 'intercompanyDueTo', 'old', NULL, 'new', args->>'dueToCode'))); END $$;

-- Apply: post (on the from company's record). arguments {counterpartyCode,
-- currency, amount, date, fromAccountCode, toAccountCode, previewDigest}. The
-- digest is the one the preview showed; a plan that differs refuses.
CREATE FUNCTION platform.ledger_apply_intercompany_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid := north_star_internal.ledger_intercompany_input(input,
    ARRAY['amount','counterpartyCode','currency','date','fromAccountCode','previewDigest','toAccountCode']);
  args jsonb := input->'arguments'; invocation uuid; locked text; s record; result jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_intercompany_post',
    released, expected_fence, operation, request_key, input, channel);
  locked := north_star_internal.ledger_intercompany_admit(company, released, expected_fence, policy_version,
    (input->>'expectedRevision')::bigint);
  SELECT * INTO s FROM north_star_internal.ledger_intercompany_step(company, args - 'previewDigest');
  IF NOT north_star_internal.ledger_may_intercompany(company) OR NOT north_star_internal.ledger_may_intercompany(s.to_company)
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF north_star_internal.ledger_intercompany_digest(company, s.to_company, s.currency, s.civil,
      north_star_internal.ledger_intercompany_plan(company, s.to_company, s.amount, s.offset_from, s.offset_to))
     IS DISTINCT FROM args->>'previewDigest' THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  result := north_star_internal.ledger_intercompany_post(released, request_key, jsonb_build_object('fromCompany', company,
    'toCompany', s.to_company, 'currency', s.currency, 'amount', s.amount, 'date', s.civil,
    'fromAccount', s.offset_from, 'toAccount', s.offset_to), invocation);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'intercompanyStep', 'old', NULL, 'new', result->>'transactionId'),
      jsonb_build_object('fact', 'intercompanyCounterparty', 'old', NULL, 'new', s.to_company::text),
      jsonb_build_object('fact', 'intercompanyAmount', 'old', NULL, 'new', s.amount::text || ' ' || s.currency))); END $$;

-- Apply: reverse (on the record of either company of the step). arguments
-- {transactionId, date}.
CREATE FUNCTION platform.ledger_apply_intercompany_reverse(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid := north_star_internal.ledger_intercompany_input(input, ARRAY['date','transactionId']);
  args jsonb := input->'arguments'; invocation uuid; locked text; step uuid; result jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF coalesce(args->>'transactionId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  step := (args->>'transactionId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_intercompany_reverse',
    released, expected_fence, operation, request_key, input, channel);
  locked := north_star_internal.ledger_intercompany_admit(company, released, expected_fence, policy_version,
    (input->>'expectedRevision')::bigint);
  IF NOT EXISTS (SELECT FROM platform.ledger_intercompany_transactions x
      WHERE (x.tenant_id, x.environment_id, x.transaction_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), step)
      AND company IN (x.from_company_id, x.to_company_id)) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  result := north_star_internal.ledger_intercompany_reverse(released, step, args->>'date', invocation);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'intercompanyReversed', 'old', NULL, 'new', step::text),
      jsonb_build_object('fact', 'reversedOn', 'old', NULL, 'new', args->>'date'))); END $$;

-- The consolidated trial balance through the end of `through_month` over the
-- selected companies, in one currency. Refuses as a whole unless every selected
-- company passes the report reads' access (journal read, pinned active release,
-- current policy epoch, live company), or when a selected company holds a
-- balance in another currency. Balances are cumulative from books start for
-- every account kind, income and expense included (no fiscal-year reset): this
-- is a trial balance, not a period income statement.
-- Rows: 'account' (a company account's net balance), 'elimination' (the exact
-- opposite of a designated balance between two selected companies) and
-- 'difference' per DIRECTION: company_id is the company owed (its due-from),
-- counterparty_company_id the company owing (its due-to); the amount is what
-- eliminating that direction's two accounts leaves. Opposite directions never
-- net. Every row is debit or credit, never both; the totals agree.
CREATE FUNCTION platform.ledger_read_consolidated_trial_balance(companies uuid[], currency text, through_month date,
  released uuid, pinned_fence bigint, epoch text)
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
    IF platform.ledger_report_access(c, released, pinned_fence, epoch) IS NOT TRUE THEN
      RAISE EXCEPTION 'ledger.readUnavailable'; END IF; END LOOP;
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
  -- Each designated account with its direction (owed, owing).
  designated AS (
    SELECT d.company_id, d.counterparty_company_id, a.account_id, a.owed, a.owing
      FROM platform.ledger_intercompany_accounts d
      CROSS JOIN LATERAL (VALUES (d.due_from_account_id, d.company_id, d.counterparty_company_id),
        (d.due_to_account_id, d.counterparty_company_id, d.company_id)) a(account_id, owed, owing)
      WHERE (d.tenant_id, d.environment_id) = (t, e)
        AND d.company_id = ANY (companies) AND d.counterparty_company_id = ANY (companies)),
  eliminated AS (
    SELECT g.company_id, g.counterparty_company_id, g.account_id, g.owed, g.owing, -coalesce(n.amount, 0) AS amount
      FROM designated g LEFT JOIN net n USING (company_id, account_id)),
  rows AS (
    SELECT 'account'::text AS kind, n.company_id, NULL::uuid AS counterparty, n.account_id, n.amount FROM net n
    UNION ALL
    SELECT 'elimination', x.company_id, x.counterparty_company_id, x.account_id, x.amount FROM eliminated x
    UNION ALL
    -- Per direction: what eliminating the owed company's due-from and the
    -- owing company's due-to leaves.
    SELECT 'difference', x.owed, x.owing, NULL::uuid, -sum(x.amount)::bigint
      FROM eliminated x GROUP BY x.owed, x.owing)
  SELECT r.kind, r.company_id, r.counterparty, r.account_id, a.account_code, a.label, a.kind_role_id,
      greatest(r.amount, 0)::bigint, greatest(-r.amount, 0)::bigint
    FROM rows r LEFT JOIN platform.ledger_accounts a
      ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, r.company_id, r.account_id)
    WHERE r.amount <> 0
    ORDER BY CASE r.kind WHEN 'account' THEN 1 WHEN 'elimination' THEN 2 ELSE 3 END, r.company_id, a.account_code,
      r.counterparty; END $$;

DO $access$ DECLARE tab text; routine text; BEGIN
  FOREACH tab IN ARRAY ARRAY['ledger_intercompany_accounts','ledger_intercompany_transactions','ledger_intercompany_reversals'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM north_star_runtime', tab); END LOOP;
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.ledger_intercompany_live(uuid,uuid)',
      'north_star_internal.ledger_intercompany_company(text)',
      'north_star_internal.ledger_intercompany_account(uuid,text)',
      'north_star_internal.ledger_intercompany_minor(text,text)',
      'north_star_internal.ledger_intercompany_designate(uuid,uuid,uuid,uuid,uuid)',
      'north_star_internal.ledger_intercompany_plan(uuid,uuid,bigint,uuid,uuid)',
      'north_star_internal.ledger_intercompany_post(uuid,uuid,jsonb,uuid)',
      'north_star_internal.ledger_intercompany_reverse(uuid,uuid,text,uuid)',
      'north_star_internal.ledger_intercompany_input(jsonb,text[])',
      'north_star_internal.ledger_intercompany_admit(uuid,uuid,bigint,text,bigint)',
      'north_star_internal.ledger_intercompany_step(uuid,jsonb)',
      'north_star_internal.ledger_intercompany_digest(uuid,uuid,text,text,jsonb)',
      'platform.ledger_intercompany_review(uuid,bigint,text,uuid,jsonb)',
      'platform.ledger_apply_intercompany_designate(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.ledger_apply_intercompany_post(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.ledger_apply_intercompany_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.ledger_read_consolidated_trial_balance(uuid[],text,date,uuid,bigint,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.ledger_intercompany_review(uuid,bigint,text,uuid,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_intercompany_designate(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_intercompany_post(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_intercompany_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_read_consolidated_trial_balance(uuid[],text,date,uuid,bigint,text) TO north_star_runtime;
