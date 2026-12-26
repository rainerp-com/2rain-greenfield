-- ASSET-VOID-GUARD-1: what bought an asset is not undone once the asset was sold or scrapped.
--
-- A disposal takes the whole cost off the asset account. The guard of 0212 let the
-- purchase be undone after that, so the cost left a second time: bought for 1,200.00,
-- scrapped to 0.00, voided to -1,200.00. Only a withdrawal, which posts nothing, frees
-- the purchase. Three functions are stated again from their last texts and one is new (it
-- reads and refuses, closed to everybody); no table, grant, permission or account. CREATE
-- OR REPLACE keeps every privilege.

-- A journal that waits for its own reversal and was put in service before this migration:
-- its reversal would now be refused for as long as the asset stands. Stop aloud instead.
DO $$ DECLARE stuck bigint; BEGIN
  SELECT count(*) INTO stuck FROM platform.fixed_assets a JOIN platform.ledger_scheduled_reversals r
    ON (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id)
    WHERE a.withdrawn_at IS NULL AND r.state <> 'posted';
  IF stuck > 0 THEN RAISE EXCEPTION 'fixedAsset.reversalWaits: % asset(s) were put in service from a journal entry that still waits for its reversal. Withdraw those in service, and settle those sold or scrapped by hand, before this migration.', stuck; END IF; END $$;

-- 1. fixed_asset_source_guard (0212): any asset of the entry that is not withdrawn holds
--    it, a disposed one included, under the lock the register takes. An asset is
--    registered before it is disposed of, so a void beside a disposal is always refused,
--    and a void beside a registration waits for it. The refusal carries whole sentences.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_source_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE original uuid; ruled uuid := north_star_internal.posting_rule_reversed_entry(NEW);
  stepped uuid := north_star_internal.intercompany_reversed_entry(NEW);
  assets record; names text; BEGIN
  IF NEW.reverses_entry_id IS NULL AND coalesce(NEW.reason_code, '') NOT IN ('openItem.void','openItem.carryInVoid',
      'postingRule.reverse', 'intercompany.reversal') THEN
    RETURN NEW; END IF;
  FOR original IN SELECT x.entry_id FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
        AND (x.entry_id = NEW.reverses_entry_id OR (NEW.reason_code IN ('openItem.void','openItem.carryInVoid')
          AND x.reason_code IN ('openItem.issue','openItem.carryIn')
          AND (x.source_type_id, x.record_id) = (NEW.source_type_id, NEW.record_id))
          OR x.entry_id = ruled
          OR x.entry_id = stepped)
      ORDER BY x.entry_id LOOP
    PERFORM north_star_internal.fixed_asset_source_lock(original);
    -- What the register still holds of this entry; disposed ones first, of those the numbers.
    SELECT count(*) FILTER (WHERE a.disposed_on IS NOT NULL) AS gone, count(*) AS held,
        (array_agg('#' || n.asset_number ORDER BY n.asset_number) FILTER (WHERE n.asset_number IS NOT NULL AND a.disposed_on IS NOT NULL))[1:5] AS gone_numbers,
        (array_agg('#' || n.asset_number ORDER BY n.asset_number) FILTER (WHERE n.asset_number IS NOT NULL))[1:5] AS held_numbers
      INTO assets FROM platform.fixed_assets a
      LEFT JOIN platform.fixed_asset_numbers n USING (tenant_id, environment_id, company_id, asset_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, original)
        AND a.withdrawn_at IS NULL;
    CONTINUE WHEN assets.held = 0;
    -- The number only for who may read the register of this company (0191 fixed_asset_read).
    names := CASE WHEN north_star_internal.ledger_may(NEW.company_id, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')
        OR north_star_internal.ledger_may(NEW.company_id, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
      THEN ' (' || array_to_string(CASE WHEN assets.gone > 0 THEN assets.gone_numbers ELSE assets.held_numbers END, ', ') || ')' END;
    IF assets.gone > 0 THEN
      RAISE EXCEPTION 'fixedAsset.sourceDisposed: The cost booked here was registered as a fixed asset%, which was since sold or scrapped, so that cost has left the books already. Undoing it here would take it out a second time. What you owe the supplier is lowered with a supplier credit, not on the Fixed asset account; your bookkeeper corrects the rest with a journal entry.',
        coalesce(names, ''); END IF;
    RAISE EXCEPTION 'fixedAsset.sourceCapitalized: The cost booked here is registered as a fixed asset in service%. Withdraw that asset first (reverse its posted depreciation before that), or leave this as it is: what you owe the supplier is lowered with a supplier credit, not on the Fixed asset account, and your bookkeeper corrects the rest with a journal entry.',
      coalesce(names, ''); END LOOP;
  RETURN NEW; END $$;

-- 2. fixed_asset_register (0206): a journal that waits for its own reversal is not put in
--    service. After a disposal that reversal would be refused for ever, and its month
--    could never be closed (ledger.closeReversalDue). The review of the Task says it too.
CREATE FUNCTION north_star_internal.fixed_asset_cost_stays(company uuid, entry uuid) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE due date; BEGIN
  SELECT r.reverse_on INTO due FROM platform.ledger_scheduled_reversals r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entry)
      AND r.state <> 'posted';
  IF FOUND THEN RAISE EXCEPTION 'fixedAsset.costReversalDue: This journal entry is to be reversed on %, so its cost does not stay in the books. Enter the purchase in a journal entry without a reversal date, then put that one in service.',
    to_char(due, 'YYYY-MM-DD'); END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.fixed_asset_cost_stays(uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION platform.fixed_asset_register(company uuid, asset uuid, terms jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; src record; prior platform.fixed_assets; residual bigint; life integer; in_service date; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  who := north_star_internal.fixed_asset_require(company, 'assets_configure');
  IF asset IS NULL OR jsonb_typeof(terms) IS DISTINCT FROM 'object' OR terms - ARRAY['entityId','recordId',
      'sourceEntryId','sourceLineNumber','residual','inService','lifeMonths','method','accumulatedAccountId',
      'expenseAccountId','disposalAccountId'] <> '{}'
     OR jsonb_typeof(terms->'residual') IS DISTINCT FROM 'string' OR terms->>'residual' !~ '^(0|[1-9][0-9]{0,17})$'
     OR jsonb_typeof(terms->'lifeMonths') IS DISTINCT FROM 'number'
     OR coalesce(terms->>'method', '') <> 'straightLine'
     OR jsonb_typeof(terms->'entityId') IS DISTINCT FROM 'string' OR jsonb_typeof(terms->'recordId') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  residual := (terms->>'residual')::bigint;
  life := (terms->>'lifeMonths')::integer;
  in_service := north_star_internal.ledger_civil_date(terms->>'inService');
  IF life IS NULL OR life < 1 OR life > 1200 OR in_service IS NULL THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  -- An exact repeat of a registration returns it; anything else is refused.
  SELECT * INTO prior FROM platform.fixed_assets
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset);
  IF FOUND THEN
    IF (prior.entity_id, prior.record_id, prior.source_entry_id, prior.source_line_number, prior.residual,
        prior.in_service, prior.life_months, prior.accumulated_account_id, prior.expense_account_id, prior.disposal_account_id)
       IS DISTINCT FROM (terms->>'entityId', (terms->>'recordId')::uuid, (terms->>'sourceEntryId')::uuid,
        (terms->>'sourceLineNumber')::integer, residual, in_service, life, (terms->>'accumulatedAccountId')::uuid,
        (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid) THEN
      RAISE EXCEPTION 'fixedAsset.alreadyRegistered'; END IF;
    RETURN jsonb_build_object('assetId', asset, 'cost', prior.cost::text, 'replayed', true); END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.entity_id, x.record_id)
      = (t, e, company, terms->>'entityId', (terms->>'recordId')::uuid)) THEN
    RAISE EXCEPTION 'fixedAsset.recordRegistered'; END IF;
  -- The cost line: posted, in this company, a debit on an active fixed-asset
  -- account, in an entry that still stands (never mirrored, never a mirror).
  PERFORM north_star_internal.fixed_asset_source_lock((terms->>'sourceEntryId')::uuid);
  SELECT l.account_id, l.amount, l.side, l.currency_code, x.accounting_date INTO src
    FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id)
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number)
      = (t, e, company, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer);
  IF NOT FOUND OR src.side <> 'D' OR NOT north_star_internal.fixed_asset_entry_stands(company, (terms->>'sourceEntryId')::uuid) THEN
    RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
  PERFORM north_star_internal.fixed_asset_cost_stays(company, (terms->>'sourceEntryId')::uuid);
  IF EXISTS (SELECT FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.source_entry_id, x.source_line_number)
      = (t, e, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer) AND x.withdrawn_at IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.costLineRegistered'; END IF;
  -- Depreciation never starts before the cost is in the books.
  IF in_service < src.accounting_date THEN RAISE EXCEPTION 'fixedAsset.inServiceBeforeCost'; END IF;
  PERFORM north_star_internal.fixed_asset_account(company, src.account_id, ARRAY['northstar.ledger:role.fixed_asset'], NULL);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'accumulatedAccountId')::uuid,
    ARRAY['northstar.ledger:role.accumulated_depreciation'], NULL);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'expenseAccountId')::uuid, NULL, ARRAY['expense']);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'disposalAccountId')::uuid, NULL, ARRAY['income','expense']);
  IF residual >= src.amount THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  INSERT INTO platform.fixed_assets (tenant_id, environment_id, company_id, asset_id, entity_id, record_id, currency_code,
      cost, residual, in_service, life_months, method, asset_account_id, accumulated_account_id, expense_account_id,
      disposal_account_id, source_entry_id, source_line_number, registered_by, registered_at)
    VALUES (t, e, company, asset, terms->>'entityId', (terms->>'recordId')::uuid, src.currency_code, src.amount, residual,
      in_service, life, 'straightLine', src.account_id, (terms->>'accumulatedAccountId')::uuid,
      (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid, (terms->>'sourceEntryId')::uuid,
      (terms->>'sourceLineNumber')::integer, who, clock_timestamp());
  RETURN jsonb_build_object('assetId', asset, 'cost', src.amount::text, 'replayed', false); END $$;

-- 3. fixed_asset_review (0206): one line more, for putting in service.
CREATE OR REPLACE FUNCTION platform.fixed_asset_review(company uuid, released uuid, pinned_fence bigint, kind text, args jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  revision bigint; s platform.fixed_asset_account_settings; a platform.fixed_assets; asset uuid; live platform.fixed_asset_depreciations;
  accumulated bigint; proceeds bigint; gain bigint; account uuid; line record; k integer; result jsonb; day date;
  live_count integer; later integer; proceeds_code text; proceeds_label text; BEGIN
  PERFORM north_star_internal.fixed_asset_principal();
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  revision := north_star_internal.ledger_company_live(company, false);
  IF revision IS NULL OR NOT (
      north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_dispose', 'northstar.ledger:capability.fixed_assets')) THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF jsonb_typeof(coalesce(args, '{}')) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  args := coalesce(args, '{}');
  s := north_star_internal.fixed_asset_settings(company);
  IF kind = 'register' THEN
    -- fixed_asset_read requires depreciate or configure; a dispose-only
    -- holder reads the register through the dispose review below.
    RETURN jsonb_build_object('revision', revision, 'register', CASE WHEN
      north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
      THEN north_star_internal.fixed_asset_register_rows(company) END,
      'accounts', CASE WHEN s.version IS NULL THEN NULL ELSE (SELECT jsonb_agg(jsonb_build_object('slot', slot, 'code', x.account_code,
        'label', x.label) ORDER BY n) FROM unnest(ARRAY['accumulated','expense','disposal'],
          ARRAY[s.accumulated_account_id, s.expense_account_id, s.disposal_account_id]) WITH ORDINALITY u(slot, id, n)
        JOIN platform.ledger_accounts x ON (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, u.id)) END);
  ELSIF kind = 'run' THEN
    RETURN north_star_internal.fixed_asset_run_plan(company, north_star_internal.fixed_asset_arg(args, 'month'))
      || jsonb_build_object('revision', revision);
  ELSIF kind = 'reverse' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_depreciate');
    asset := north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset);
    k := north_star_internal.fixed_asset_period_index(a.in_service,
      north_star_internal.fixed_asset_month(north_star_internal.fixed_asset_arg(args, 'month')));
    SELECT * INTO live FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, asset, k) AND d.reversed_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.notPosted'; END IF;
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'periodIndex', k,
      'periodEnd', to_char(live.period_end, 'YYYY-MM-DD'), 'currency', live.currency_code,
      'amount', north_star_internal.fixed_asset_decimal(live.amount, live.currency_code),
      'expenseCode', (SELECT x.account_code FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.expense_account_id)),
      'accumulatedCode', (SELECT x.account_code FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.accumulated_account_id)));
  ELSIF kind = 'dispose' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_dispose');
    asset := north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset);
    IF a.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
    IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
    proceeds := north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'proceeds'), '0'), a.currency_code);
    IF proceeds < 0 THEN RAISE EXCEPTION 'fixedAsset.amountInvalid: %', args->>'proceeds'; END IF;
    -- The engine's own order rules (0191 fixed_asset_dispose), read here so
    -- the review names them before anything is confirmed.
    day := north_star_internal.ledger_civil_date(north_star_internal.fixed_asset_arg(args, 'date'));
    IF day IS NULL OR day < a.in_service OR day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
      RAISE EXCEPTION 'fixedAsset.disposalDate: %', to_char(a.in_service, 'YYYY-MM-DD'); END IF;
    k := north_star_internal.fixed_asset_period_index(a.in_service, day);
    SELECT count(*) FILTER (WHERE d.period_index < k), count(*) FILTER (WHERE d.period_index >= k), coalesce(sum(d.amount), 0)
      INTO live_count, later, accumulated FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, asset) AND d.reversed_at IS NULL;
    IF later > 0 THEN RAISE EXCEPTION 'fixedAsset.laterPeriodPosted'; END IF;
    IF live_count <> least(k - 1, a.life_months) THEN RAISE EXCEPTION 'fixedAsset.periodSkipped'; END IF;
    IF (proceeds > 0) <> (north_star_internal.fixed_asset_arg(args, 'proceedsAccountCode') IS NOT NULL) THEN
      RAISE EXCEPTION 'fixedAsset.proceedsAccount'; END IF;
    IF proceeds > 0 THEN
      account := north_star_internal.fixed_asset_code(company, north_star_internal.fixed_asset_arg(args, 'proceedsAccountCode'));
      PERFORM north_star_internal.fixed_asset_account(company, account, ARRAY['northstar.ledger:role.cash',
        'northstar.ledger:role.undeposited_funds','northstar.ledger:role.currency_clearing'], NULL);
      SELECT x.account_code, x.label INTO proceeds_code, proceeds_label FROM platform.ledger_accounts x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account); END IF;
    gain := proceeds - (a.cost - accumulated);
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'currency', a.currency_code,
      'cost', north_star_internal.fixed_asset_decimal(a.cost, a.currency_code),
      'accumulated', north_star_internal.fixed_asset_decimal(accumulated, a.currency_code),
      'proceeds', north_star_internal.fixed_asset_decimal(proceeds, a.currency_code),
      'proceedsCode', proceeds_code, 'proceedsLabel', proceeds_label,
      'gain', north_star_internal.fixed_asset_decimal(gain, a.currency_code),
      'disposalCode', (SELECT x.account_code FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.disposal_account_id)));
  ELSIF kind = 'accounts' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    result := '[]';
    FOR line IN SELECT * FROM (VALUES ('accumulated', 'accumulatedAccountCode', 1), ('expense', 'expenseAccountCode', 2),
        ('disposal', 'disposalAccountCode', 3)) v(slot, arg, n) ORDER BY n LOOP
      account := north_star_internal.fixed_asset_code(company, north_star_internal.fixed_asset_arg(args, line.arg));
      result := result || jsonb_build_array((SELECT jsonb_build_object('slot', line.slot, 'code', x.account_code, 'label', x.label,
        'kind', x.kind_role_id) FROM platform.ledger_accounts x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account))); END LOOP;
    RETURN jsonb_build_object('revision', revision, 'accounts', result, 'version', s.version);
  ELSIF kind = 'put' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    IF s.version IS NULL THEN RAISE EXCEPTION 'fixedAsset.accountsNotSet'; END IF;
    -- A journal line is shown only to a person who may read the journal, and
    -- only a debit on a fixed-asset account (the only line the apply takes).
    IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'fixedAsset.journalReadDenied'; END IF;
    SELECT l.amount, l.side, l.currency_code, x.entry_id, to_char(x.accounting_date, 'YYYY-MM-DD') AS day, acct.account_code, acct.kind_role_id
      INTO line FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
      JOIN platform.ledger_accounts acct ON (acct.tenant_id, acct.environment_id, acct.company_id, acct.account_id)
        = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
        AND x.entry_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'entryNumber'), '')
        AND l.line_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'lineNumber'), '')
        AND l.side = 'D' AND acct.kind_role_id = 'northstar.ledger:role.fixed_asset';
    IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
    PERFORM north_star_internal.fixed_asset_in_service_open(company, north_star_internal.fixed_asset_arg(args, 'inService'));
    PERFORM north_star_internal.fixed_asset_cost_stays(company, line.entry_id);
    RETURN jsonb_build_object('revision', revision, 'date', line.day, 'currency', line.currency_code,
      'cost', north_star_internal.fixed_asset_decimal(line.amount, line.currency_code), 'side', line.side,
      'accountCode', line.account_code, 'accountKind', line.kind_role_id,
      'residual', north_star_internal.fixed_asset_decimal(north_star_internal.fixed_asset_minor(
        coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code), line.currency_code));
  ELSIF kind = 'withdraw' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    asset := north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset);
    PERFORM north_star_internal.fixed_asset_withdrawable(a);
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'currency', a.currency_code,
      'description', (SELECT n.description FROM platform.fixed_asset_numbers n WHERE (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, asset)),
      'cost', north_star_internal.fixed_asset_decimal(a.cost, a.currency_code), 'inService', to_char(a.in_service, 'YYYY-MM-DD'),
      'lifeMonths', a.life_months); END IF;
  RAISE EXCEPTION 'ledger.invalidOperation'; END $$;
