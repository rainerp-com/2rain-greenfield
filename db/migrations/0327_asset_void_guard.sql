-- ASSET-VOID-GUARD-1: what bought an asset is not undone once the asset was sold or scrapped.
--
-- A disposal takes the whole cost off the asset account. The guard of 0212 let the
-- purchase be undone after that, so the cost left a second time: bought for 1,200.00,
-- scrapped to 0.00, voided to -1,200.00. Only a withdrawal, which posts nothing, frees
-- the purchase. Two functions are stated again from their last texts; no table, grant,
-- permission or account. CREATE OR REPLACE keeps every privilege.
--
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
      RAISE EXCEPTION 'fixedAsset.sourceDisposed: The cost booked here was registered as a fixed asset%, which was since sold or scrapped, so that cost has left the books already. Undoing it here would take it out a second time. Ask your bookkeeper to correct it with a journal entry instead.',
        coalesce(names, ''); END IF;
    RAISE EXCEPTION 'fixedAsset.sourceCapitalized: The cost booked here is registered as a fixed asset in service%. Withdraw that asset first (reverse its posted depreciation before that), or leave this as it is and ask your bookkeeper to correct it with a journal entry.',
      coalesce(names, ''); END LOOP;
  RETURN NEW; END $$;

-- 2. fixed_asset_register (0206): a journal that waits for its own reversal is not put in
--    service. After a disposal that reversal would be refused for ever, and its month
--    could never be closed (ledger.closeReversalDue).
CREATE OR REPLACE FUNCTION platform.fixed_asset_register(company uuid, asset uuid, terms jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; src record; prior platform.fixed_assets; residual bigint; life integer; in_service date; due date; BEGIN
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
  -- ASSET-VOID-GUARD-1: a journal that names the day of its own reversal is no cost that stays.
  SELECT r.reverse_on INTO due FROM platform.ledger_scheduled_reversals r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (t, e, company, (terms->>'sourceEntryId')::uuid)
      AND r.state <> 'posted';
  IF FOUND THEN RAISE EXCEPTION 'fixedAsset.costReversalDue: This journal entry is to be reversed on %, so its cost does not stay in the books. Enter the purchase in a journal entry without a reversal date, then put that one in service.',
    to_char(due, 'YYYY-MM-DD'); END IF;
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
