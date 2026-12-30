-- BOOKS-IN-1, part 2 (docs/execution/packets/BOOKS-IN-1.md): moving over from other books. Here: the balances of the day
-- before the books start, as one entry of the kind opening, taken back by its exact opposite; and what the program needs
-- to know before it asks.
--
-- New: ledger_moving_in, ledger_opening_review and ledger_account_rests read; ledger_apply_opening writes, under the
-- single-use yes of the journal's own Post. No table, role, right or login.
-- Said anew, whole: ledger_write_entry (0326; one mirror more: balances that were brought in),
-- fixed_asset_entry_stands (0406; a line of such balances is no cost of a machine) and opening_bills_read (0309; whether
-- balances were held against those papers). One check is widened: such an
-- opposite carries the link to its first entry, so the guards that look for a reversal see it.

ALTER TABLE platform.ledger_entries DROP CONSTRAINT ledger_entries_reversal_shape;
ALTER TABLE platform.ledger_entries ADD CONSTRAINT ledger_entries_reversal_shape
  CHECK ((entry_kind = 'reversal' OR (entry_kind = 'opening' AND coalesce(reason_code, '') IN
    ('opening.balancesBack', 'opening.historyOut', 'opening.historyBackOut'))) = (reverses_entry_id IS NOT NULL));

-- A month of old books by itself would change every day after it. So whatever of the kind opening is not dated the day before
-- the books start has exactly one opposite on that day: line for line, of the same press. It is asked when all is written.
CREATE FUNCTION north_star_internal.ledger_history_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE day date; opposites bigint; BEGIN
  SELECT c.books_start - 1 INTO day FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id);
  IF (NEW.accounting_date IS DISTINCT FROM day) <> (coalesce(NEW.reason_code, '') IN ('opening.history', 'opening.historyBack')) THEN
    RAISE EXCEPTION 'ledger.historyUnpaired'; END IF;
  IF NEW.accounting_date IS NOT DISTINCT FROM day THEN RETURN NULL; END IF;
  SELECT count(*) INTO opposites FROM platform.ledger_entries o
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.reverses_entry_id, o.entry_kind, o.currency_code, o.accounting_date, o.operation_receipt_id) =
        (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id, 'opening', NEW.currency_code, day, NEW.operation_receipt_id)
      AND NOT EXISTS (SELECT FROM (SELECT l.* FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.entry_id)) a
        FULL JOIN (SELECT l.* FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (o.tenant_id, o.environment_id, o.entry_id)) b
          USING (line_number)
        WHERE (a.account_id, a.role_id, a.amount, a.side) IS DISTINCT FROM (b.account_id, b.role_id, b.amount, CASE b.side WHEN 'D' THEN 'C' ELSE 'D' END));
  IF opposites <> 1 THEN RAISE EXCEPTION 'ledger.historyUnpaired'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ledger_history_paired AFTER INSERT ON platform.ledger_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.entry_kind = 'opening') EXECUTE FUNCTION north_star_internal.ledger_history_paired();
REVOKE ALL ON FUNCTION north_star_internal.ledger_history_paired() FROM PUBLIC;

-- 0326 whole; new: the opposite of balances that were brought in is a mirror, with its link.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(
  released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  member jsonb; stored_set uuid; set_ids jsonb := '{}'; original_sets jsonb; cost_catalog jsonb; dimension_catalog jsonb;
  storage jsonb; target_sql text; live boolean;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]';
  reverses uuid; planned boolean; old boolean := kind = 'opening' AND coalesce(provenance->>'reasonCode', '') LIKE 'opening.history%'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3. In a transaction with a plan every entry must be in it.
  -- Without one, one entry stands alone, as before.
  planned := north_star_internal.ledger_entry_planned(company, kind, lines, provenance, original_entry);
  -- BOOKS-IN-1: a month of old books is two entries of one press: beside the first only its own exact opposite stands.
  IF NOT planned OR (planned IS NULL AND current_setting('north_star.ledger_entry_written', true) = 'yes' AND NOT (old
      AND provenance->>'reasonCode' IN ('opening.historyOut', 'opening.historyBackOut') AND EXISTS (SELECT FROM platform.ledger_entries x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id, x.operation_receipt_id::text) = (t, e, company, original_entry, provenance->>'operationReceiptId')))) THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    -- OO-1: an opening mirror is only the pre-seal void of one record's carry-in.
    IF lines IS NOT NULL OR NOT (kind IN ('posting','reversal') OR (kind = 'opening'
        AND provenance->>'reasonCode' = 'openItem.carryInVoid' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,'opening','openItem.carryIn',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid)))
        -- BOOKS-IN-1: and the exact opposite of balances that were brought in, by the same journal.
        OR (kind = 'opening' AND provenance->>'reasonCode' = 'opening.balancesBack' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,currency,'opening','opening.balances',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid)))
        -- Of a month of old books: its opposite, its way back, and the opposite of that.
        OR (old AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code,x.entry_kind,x.source_type_id,x.record_id)
              = (t,e,original_entry,company,currency,'opening',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid)
            AND (x.reason_code, provenance->>'reasonCode') IN (('opening.history','opening.historyOut'),
              ('opening.history','opening.historyBack'),('opening.historyBack','opening.historyBackOut')))))
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    IF kind = 'opening' AND provenance->>'reasonCode' IN ('opening.balancesBack', 'opening.historyOut', 'opening.historyBackOut')
      THEN reverses := original_entry; END IF;
    -- REVERSE-1: a scheduled reversal mirrors one manual entry of this company.
    IF kind = 'reversal' THEN
      IF NOT EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,
          x.currency_code,x.entry_kind)=(t,e,company,original_entry,currency,'manual')) THEN
        RAISE EXCEPTION 'ledger.reversalOriginalRefused'; END IF;
      reverses := original_entry; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number)
      INTO lines,original_sets FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid','postingRule.reverse','opening.balancesBack',
        'opening.historyOut','opening.historyBack','opening.historyBackOut') OR kind = 'reversal'
      OR (provenance->>'reasonCode' IN ('openItem.carryIn','opening.balances','opening.history') AND kind IS DISTINCT FROM 'opening') THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  -- POSTING-RULES-1: a rule's post is never a mirror, its reverse only one, both kind posting.
  IF provenance->>'reasonCode' LIKE 'postingRule.%' AND (kind IS DISTINCT FROM 'posting'
      OR provenance->>'reasonCode' NOT IN ('postingRule.post','postingRule.reverse')
      OR (provenance->>'reasonCode' = 'postingRule.post') = (original_entry IS NOT NULL)) THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual','reversal')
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
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening','reversal')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void',
        'postingRule.post','postingRule.reverse'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- OO-1 (OPENING-OPEN-ITEMS rules 2b, 2c): every opening entry is dated the
  -- cut-over day C = books start - 1, and none posts once the cut-over is sealed.
  IF kind = 'opening' AND period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  -- BOOKS-IN-1: but a month of old books, which stands on its own last day, before that day.
  IF old AND provenance->>'reasonCode' IN ('opening.history', 'opening.historyBack') THEN
    IF entry_day >= date_trunc('month', period.books_start - 1)::date OR entry_day IS DISTINCT FROM (date_trunc('month', entry_day) + interval '1 month - 1 day')::date
      THEN RAISE EXCEPTION 'ledger.historyDateRefused'; END IF;
  ELSIF kind = 'opening' AND entry_day IS DISTINCT FROM period.books_start - 1 THEN
    RAISE EXCEPTION 'ledger.openingDateRefused: %', period.books_start - 1; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  -- REVERSE-1: only a scheduled obligation for this exact day authorizes a reversal.
  IF kind = 'reversal' AND NOT EXISTS (SELECT FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.reverse_on)=(t,e,company,original_entry,entry_day)
        AND r.state <> 'posted') THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
    ORDER BY a.account_id FOR SHARE;
  FOR line, n IN SELECT value, ordinality FROM jsonb_array_elements(lines) WITH ORDINALITY LOOP
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line - ARRAY['accountId','roleId','qualifier','side','amount','costObject','dimensions','expectedRoleId'] <> '{}'
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    IF line ? 'expectedRoleId' AND line->>'expectedRoleId' IS DISTINCT FROM acct.kind_role_id
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND original_entry IS NULL THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF kind IN ('manual','opening','reversal') THEN
      -- OO-1 (rule 2a): only a carry-in (or its pre-seal void) touches a control
      -- account, only receivable<->customer or payable<->supplier, and its
      -- other side is opening balance equity, nothing else.
      -- BOOKS-IN-1: old books by month have every account, as its own list had it; their opposite takes it out again.
      IF acct.control_subledger_id IS NOT NULL AND NOT old AND NOT (kind = 'opening'
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND coalesce(line->>'roleId', acct.kind_role_id) = acct.kind_role_id
          AND (acct.kind_role_id, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF kind = 'opening' AND acct.control_subledger_id IS NULL
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND acct.kind_role_id <> 'northstar.ledger:role.opening_balance' THEN
        RAISE EXCEPTION 'ledger.carryInCounterRefused'; END IF;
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
    IF line ? 'costObject' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
    IF line ? 'costObject' AND NOT north_star_internal.ledger_cost_member_valid(line->'costObject')
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    IF line ? 'dimensions' AND NOT north_star_internal.ledger_dimension_list_valid(line->'dimensions')
      THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
    IF line ? 'dimensions' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.dimensionRole'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint) ||
      CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject',line->'costObject') ELSE '{}'::jsonb END ||
      CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END); END LOOP;
  -- IDs and amounts only: labels never enter the digest. One derivation, shared with every claim issuer.
  digest := north_star_internal.ledger_entry_digest(company, kind, currency, entry_day, lines, provenance);
  IF NOT old AND EXISTS (SELECT FROM jsonb_array_elements(accepted) l JOIN platform.ledger_origin_accounts d
      ON (d.tenant_id,d.environment_id,d.company_id,d.account_id)=(t,e,company,(l->>'accountId')::uuid))
    AND NOT EXISTS (SELECT FROM north_star_internal.ledger_claimed_origins c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.release_id,c.claimed_xact,c.inputs_digest)=
        (t,e,company,released,pg_current_xact_id(),digest)
        AND c.original_entry_id IS NOT DISTINCT FROM original_entry) THEN
    RAISE EXCEPTION 'ledger.originClaimRequired'; END IF;
  IF original_entry IS NULL AND (jsonb_path_exists(accepted,'$[*].costObject') OR jsonb_path_exists(accepted,'$[*].dimensions')) THEN
    cost_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    -- ME-3a: every distinct member of every line, in (dimensionId, entityId, recordId) order.
    FOR member IN SELECT m FROM (SELECT DISTINCT x.m FROM jsonb_array_elements(accepted) leg,
        jsonb_array_elements(north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions')) x(m)) members
        WHERE NOT north_star_internal.ledger_mark_copied(company, kind, provenance, m)
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        IF north_star_internal.ledger_mark_derived(released, company, kind, provenance, member) THEN
          IF NOT north_star_internal.ledger_mark_known(released, company, member) THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF;
          CONTINUE; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || CASE WHEN member->>'dimensionId' = 'costObject' THEN ' FOR SHARE NOWAIT)' ELSE ' FOR KEY SHARE NOWAIT)' END INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions') AS m
        FROM jsonb_array_elements(accepted) leg WHERE leg ? 'costObject' OR leg ? 'dimensions') members ORDER BY m::text COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,member) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,member);
      set_ids := set_ids || jsonb_build_object(member::text,stored_set); END LOOP; END IF;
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
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest,
      reverses_entry_id)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest, reverses);
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      qualifier, side, currency_code, amount, dimension_set_id)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint, CASE WHEN original_entry IS NOT NULL THEN (original_sets->>((a->>'n')::integer-1))::uuid
        ELSE (set_ids->>(north_star_internal.ledger_dimension_join(a->'costObject',a->'dimensions')::text))::uuid END FROM jsonb_array_elements(accepted) a;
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

-- 0406 whole; new: no line of balances that were brought in.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid, entry uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.ledger_entries; BEGIN
  SELECT * INTO x FROM platform.ledger_entries l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, entry);
  IF NOT FOUND OR x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL
     OR coalesce(x.reason_code, '') IN ('openItem.void','openItem.carryInVoid')
     -- BOOKS-IN-1: balances that were brought in. The register cannot take what is worn already, and would write it off again.
     OR coalesce(x.reason_code, '') LIKE 'opening.%'
     OR (coalesce(x.reason_code, '') LIKE 'stock.%'
       -- The one stock entry that is a cost of equipment: a piece that became it, and that very entry.
       AND NOT (x.reason_code='stock.ownUse' AND EXISTS (SELECT FROM platform.own_equipment_moves w JOIN platform.stock_accounting_outcomes o
         USING (tenant_id,environment_id,company_id,transaction_id) WHERE (w.tenant_id,w.environment_id,w.company_id,w.kind,o.entry_id)=(t,e,company,'become',entry))))
     OR north_star_internal.posting_rule_entry_undone(x)
     OR north_star_internal.intercompany_entry_undone(x)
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

-- Whether this person may move old books in here: the journal's own Post, the ledger's `journal_post`, and, because it is
-- told what accounts hold, `journal_read`.
CREATE FUNCTION north_star_internal.ledger_may_move_in(released uuid, operation text, company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.active_release_pointers ptr WHERE (ptr.tenant_id, ptr.environment_id, ptr.release_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), released))
    AND north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    AND north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_read', 'northstar.ledger:capability.journal')
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId' = operation
        AND north_star_internal.ledger_may(company, op->>'permissionId', (north_star_internal.ledger_document_binding(released, operation)).header->>'entityId')) $$;

-- Who writes an account beside a journal. `papers`: what customers owe and what is owed to suppliers, which open papers
-- bring in. `stock`: the account the company keeps its goods on. `elsewhere`: one that only payments, credits or a stock
-- document write, and that nothing can bring in; its balance goes to another account that a person names. NULL: anybody.
CREATE FUNCTION north_star_internal.ledger_opening_holder(c uuid, account uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN a.kind_role_id IN ('northstar.ledger:role.receivable','northstar.ledger:role.payable') THEN 'papers'
      WHEN r.control_subledger_id IS NOT NULL THEN 'elsewhere'
      WHEN EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id, s.environment_id, s.company_id, s.asset_account) =
        (a.tenant_id, a.environment_id, a.company_id, a.account_id)) THEN 'stock'
      WHEN EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) =
        (a.tenant_id, a.environment_id, a.company_id, a.account_id)) THEN 'elsewhere' END
    FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, account) $$;

-- What an account holds at the end of a day in one currency, debit above nothing.
CREATE FUNCTION north_star_internal.ledger_holds(c uuid, account uuid, currency text, through date) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END), 0)::bigint
    FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, account, currency)
      AND x.accounting_date <= through $$;

-- The balances that stand in a currency: their entry; none where their opposite stands too.
CREATE FUNCTION north_star_internal.ledger_opening_stands(c uuid, currency text) RETURNS platform.ledger_entries
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.currency_code, x.entry_kind, x.reason_code) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, currency, 'opening', 'opening.balances')
      AND NOT EXISTS (SELECT FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.reverses_entry_id) =
        (x.tenant_id, x.environment_id, x.company_id, x.entry_id)) LIMIT 1 $$;

-- The months of old books that stand in a currency: each its first entry, without those that were taken back.
CREATE FUNCTION north_star_internal.ledger_history_stands(c uuid, currency text) RETURNS SETOF platform.ledger_entries
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.* FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.currency_code, x.entry_kind, x.reason_code) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, currency, 'opening', 'opening.history')
      AND NOT EXISTS (SELECT FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_kind, m.reason_code, m.source_type_id, m.record_id) =
        (x.tenant_id, x.environment_id, x.company_id, 'opening', 'opening.historyBack', x.source_type_id, x.record_id))
    ORDER BY x.accounting_date $$;

-- Where every account stands at the end of a day, by number, without those at nothing; and the same as one mark.
CREATE FUNCTION north_star_internal.ledger_stood(c uuid, currency text, through date) RETURNS TABLE(code text, amount text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT h.account_code, trim_scale(h.minor::numeric / power(10::numeric, h.minor_unit))::text FROM (
    SELECT a.account_code, y.minor_unit, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::bigint AS minor
      FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies y ON y.currency_code = l.currency_code
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.currency_code) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), c, currency) AND x.accounting_date <= through
      GROUP BY a.account_code, y.minor_unit) h WHERE h.minor <> 0 $$;
CREATE FUNCTION north_star_internal.ledger_stood_mark(c uuid, currency text, through date) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(coalesce(string_agg(s.code || ' ' || s.amount, E'\n' ORDER BY s.code COLLATE "C"), ''), 'UTF8')), 'hex')
    FROM north_star_internal.ledger_stood(c, currency, through) s $$;

CREATE FUNCTION north_star_internal.ledger_amount_text(minor bigint, places smallint) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT round(minor::numeric / power(10::numeric, places), places)::text $$;

-- What "opening balances" holds, where it is anything: nothing once the balances are in and no paper changed since.
CREATE FUNCTION north_star_internal.ledger_opening_left(c uuid) RETURNS TABLE(currency_code text, amount text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT h.currency_code, north_star_internal.ledger_amount_text(h.minor, h.minor_unit) FROM (SELECT l.currency_code, y.minor_unit,
        sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::bigint AS minor
      FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_currencies y ON y.currency_code = l.currency_code
      WHERE (l.tenant_id, l.environment_id, l.company_id, a.kind_role_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), c, 'northstar.ledger:role.opening_balance')
      GROUP BY l.currency_code, y.minor_unit) h WHERE h.minor <> 0 $$;

-- The first day of the year a day lies in, by the company's calendar, as every report has it.
CREATE FUNCTION north_star_internal.ledger_year_of(c uuid, day date) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_fiscal_start(day, k.fiscal_month) FROM north_star_internal.calendar_for_civil_day(
    north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, day) k $$;

-- What moving in rests on, before anybody asks: NULL without the right.
-- With a currency, also where every account stood that day in it, which the last month of old books is held against.
CREATE FUNCTION platform.ledger_moving_in(released uuid, operation text, company uuid, held_in text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; today date; BEGIN
  IF NOT coalesce(north_star_internal.ledger_may_move_in(released, operation, company), false) THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books.books_start IS NULL THEN RETURN jsonb_build_object('booksStart', NULL); END IF;
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  RETURN jsonb_build_object('booksStart', to_char(books.books_start, 'YYYY-MM-DD'), 'day', to_char(books.books_start - 1, 'YYYY-MM-DD'),
    'yearFrom', to_char(north_star_internal.ledger_year_of(company, books.books_start - 1), 'YYYY-MM-DD'),
    'months', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', x.currency_code, 'month', to_char(x.accounting_date, 'YYYY-MM'),
        'entryNumber', x.entry_number) ORDER BY x.currency_code, x.accounting_date), '[]') FROM platform.ledger_currencies y
      CROSS JOIN LATERAL north_star_internal.ledger_history_stands(company, y.currency_code) x),
    'stood', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', h.code, 'amount', h.amount) ORDER BY h.code), '[]')
      FROM north_star_internal.ledger_stood(company, held_in, books.books_start - 1) h),
    'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD'), 'over', books.books_start - 1 <= today,
    'open', books.cutover_sealed_at IS NULL AND books.books_start - 1 <= today
      AND (books.closed_through IS NULL OR books.closed_through < books.books_start - 1),
    'stockChosen', EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)),
    'standing', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', x.currency_code, 'entryNumber', x.entry_number, 'recordId', x.record_id)
        ORDER BY x.currency_code), '[]') FROM platform.ledger_currencies y
      CROSS JOIN LATERAL north_star_internal.ledger_opening_stands(company, y.currency_code) x WHERE x.entry_id IS NOT NULL),
    'left', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', h.currency_code, 'amount', h.amount) ORDER BY h.currency_code), '[]')
      FROM north_star_internal.ledger_opening_left(company) h),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'kind', split_part(a.kind_role_id, ':role.', 2),
        'active', a.active, 'holder', north_star_internal.ledger_opening_holder(company, a.account_id)) ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company))); END $$;

-- One reading of a journal of the kind Opening that is ready: what it posts, what it is only compared with, and all that
-- does not agree. The review tells it, and the press works it out anew under its locks and compares the digest.
CREATE FUNCTION north_star_internal.ledger_opening_plan(released uuid, operation text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); b record; doc record;
  books platform.ledger_companies; day date; dated date; old boolean; minor smallint; told jsonb; given jsonb; equity uuid; missing text; net bigint; legs jsonb; compared jsonb;
  doubts jsonb; stands platform.ledger_entries; sums record; refusal text; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  EXECUTE format('SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency, to_char(h.%5$I, ''YYYY-MM-DD'') AS civil'
      ' FROM north_star_module.%6$I h WHERE (h.tenant_id, h.environment_id, h.legal_entity_id, h.%7$I) = ($1, $2, $3, $4) AND h.%8$I IS NULL',
      b.header#>>'{optimisticRevision,column}', north_star_internal.ledger_bound_column(b.header, b.binding#>>'{state,field}'),
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,kind}'),
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,currency}'),
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,date}'), b.header->>'physicalTableName',
      b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO doc USING t, e, company, draft_id;
  IF doc.revision IS NULL OR doc.state IS DISTINCT FROM b.binding#>>'{state,from}' OR doc.kind IS DISTINCT FROM b.binding#>>'{options,opening}'
    THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  day := books.books_start - 1;
  -- A journal of this kind that is dated before that month is a month of old books.
  dated := north_star_internal.ledger_civil_date(doc.civil); old := coalesce(dated < date_trunc('month', day), false);
  told := jsonb_build_object('revision', doc.revision, 'currency', doc.currency, 'date', doc.civil, 'places', minor, 'day', to_char(day, 'YYYY-MM-DD'),
    'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD'));
  IF day IS NULL OR minor IS NULL THEN
    RETURN told || jsonb_build_object('refusal', CASE WHEN day IS NULL THEN 'notStarted' ELSE 'currency' END); END IF;
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''line'', l.place, ''code'', l.code, ''side'', l.side, ''amount'', l.amount) ORDER BY l.place), ''[]'')'
      ' FROM (SELECT row_number() OVER (ORDER BY x.%1$I) AS place, x.%2$I AS code, CASE x.%3$I WHEN $5 THEN ''D'' WHEN $6 THEN ''C'' END AS side, x.%4$I AS amount'
      ' FROM north_star_module.%5$I x WHERE (x.tenant_id, x.environment_id, x.legal_entity_id, x.%6$I) = ($1, $2, $3, $4) AND x.%7$I IS NULL) l',
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'), north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,side}'), north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'),
      b.line->>'physicalTableName', b.relation#>>'{relationColumn,physicalName}', b.line#>>'{archive,archivedAtColumn}')
    INTO given USING t, e, company, draft_id, b.binding#>>'{options,debit}', b.binding#>>'{options,credit}';
  SELECT count(*) AS lines, coalesce(sum(g.amount) FILTER (WHERE g.side = 'D'), 0) AS debit, coalesce(sum(g.amount) FILTER (WHERE g.side = 'C'), 0) AS credit INTO sums
    FROM jsonb_to_recordset(given) g(line integer, code text, side text, amount numeric);
  SELECT coalesce(jsonb_agg(jsonb_build_object('line', d.line, 'account', d.code, 'amount', d.amount::text, 'doubt', d.doubt) ORDER BY d.line), '[]') INTO doubts
    FROM (SELECT g.*, CASE WHEN a.account_id IS NULL THEN 'unknown' WHEN NOT a.active THEN 'inactive'
          WHEN north_star_internal.ledger_opening_holder(company, a.account_id) = 'elsewhere' THEN 'elsewhere'
          WHEN g.side IS NULL OR g.amount <= 0 THEN 'notPositive' WHEN g.amount <> round(g.amount, minor) THEN 'decimals' END AS doubt
        FROM jsonb_to_recordset(given) g(line integer, code text, side text, amount numeric)
        LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, g.code)) d
    WHERE d.doubt IS NOT NULL;
  stands := north_star_internal.ledger_opening_stands(company, doc.currency);
  refusal := CASE WHEN books.cutover_sealed_at IS NOT NULL OR books.closed_through >= CASE WHEN old THEN dated ELSE day END THEN 'closed'
    WHEN day > north_star_internal.ledger_business_day(company, statement_timestamp()) THEN 'notOver'
    WHEN old THEN CASE WHEN stands.entry_id IS NULL THEN 'noBalances' WHEN dated < north_star_internal.ledger_year_of(company, day) THEN 'otherYear'
      WHEN dated <> (date_trunc('month', dated) + interval '1 month - 1 day')::date THEN 'date'
      WHEN EXISTS (SELECT FROM north_star_internal.ledger_history_stands(company, doc.currency) h WHERE h.accounting_date = dated) THEN 'monthStands'
      WHEN sums.lines > 1500 THEN 'lineCount' WHEN doubts <> '[]' THEN 'lines' WHEN sums.debit <> sums.credit THEN 'unbalanced' END
    WHEN stands.entry_id IS NOT NULL THEN 'stands' WHEN doc.civil IS DISTINCT FROM to_char(day, 'YYYY-MM-DD') THEN 'date'
    WHEN sums.lines > 1500 THEN 'lineCount' WHEN doubts <> '[]' THEN 'lines' WHEN sums.debit <> sums.credit THEN 'unbalanced' END;
  told := told || jsonb_build_object('count', sums.lines, 'debit', sums.debit::text, 'credit', sums.credit::text, 'lines', doubts,
    'standing', stands.entry_number, 'refusal', refusal);
  IF refusal IN ('lineCount', 'lines') THEN RETURN told; END IF;
  IF old THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', a.account_id, 'side', g.side, 'amount', north_star_internal.ledger_minor_units(g.amount, minor),
        'expectedRoleId', a.kind_role_id) ORDER BY g.line), '[]') INTO legs
      FROM jsonb_to_recordset(given) g(line integer, code text, side text, amount numeric)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, g.code);
    RETURN told || jsonb_build_object('old', true) || CASE WHEN refusal IS NULL THEN jsonb_build_object('legs', legs, 'digest', encode(sha256(convert_to(
      jsonb_build_array('opening.history', company, draft_id, doc.revision, dated, day, doc.currency, legs)::text, 'UTF8')), 'hex')) ELSE '{}' END; END IF;
  -- An account of papers or stock is not booked again: it has to hold exactly this already. One that holds something here
  -- and that the list does not name is told too.
  SELECT coalesce(jsonb_agg(jsonb_build_object('account', c.account_code, 'label', c.label, 'holder', c.holder, 'given', c.listed IS NOT NULL,
        'listed', north_star_internal.ledger_amount_text(coalesce(c.listed, 0), minor), 'here', north_star_internal.ledger_amount_text(c.here, minor),
        'differs', north_star_internal.ledger_amount_text(coalesce(c.listed, 0) - c.here, minor)) ORDER BY c.account_code), '[]'),
      coalesce(sum(c.listed), 0)::bigint INTO compared, net
    FROM (SELECT a.account_code, a.label, h.holder, s.listed, north_star_internal.ledger_holds(company, a.account_id, doc.currency, day) AS here
        FROM platform.ledger_accounts a CROSS JOIN LATERAL (SELECT north_star_internal.ledger_opening_holder(company, a.account_id) AS holder) h
        LEFT JOIN LATERAL (SELECT sum(CASE g.side WHEN 'D' THEN 1 ELSE -1 END * north_star_internal.ledger_minor_units(g.amount, minor))::bigint AS listed
          FROM jsonb_to_recordset(given) g(line integer, code text, side text, amount numeric) WHERE g.code = a.account_code) s ON true
        WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND h.holder IN ('papers', 'stock')) c
    WHERE c.listed IS NOT NULL OR c.here <> 0;
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', a.account_id, 'side', g.side, 'amount', north_star_internal.ledger_minor_units(g.amount, minor),
      'expectedRoleId', a.kind_role_id) ORDER BY g.line), '[]') INTO legs
    FROM jsonb_to_recordset(given) g(line integer, code text, side text, amount numeric)
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, g.code)
    WHERE north_star_internal.ledger_opening_holder(company, a.account_id) IS NULL;
  -- What papers and stock hold stands against opening balances already; so theirs goes back there.
  IF net <> 0 THEN
    <<against>> BEGIN equity := north_star_internal.stock_opening_account(company);
      EXCEPTION WHEN raise_exception THEN missing := SQLERRM; END against;
    legs := legs || jsonb_build_object('accountId', equity, 'side', CASE WHEN net > 0 THEN 'D' ELSE 'C' END, 'amount', abs(net),
      'expectedRoleId', 'northstar.ledger:role.opening_balance'); END IF;
  refusal := coalesce(refusal, CASE WHEN jsonb_path_exists(compared, '$[*] ? (@.listed != @.here)') THEN 'differs'
    WHEN missing = 'stockOpening.manyAccounts' THEN 'manyEquity' WHEN missing IS NOT NULL THEN 'noEquity' WHEN jsonb_array_length(legs) < 2 THEN 'nothing' END);
  RETURN told || jsonb_build_object('refusal', refusal, 'compared', compared,
      'rest', CASE WHEN net <> 0 THEN jsonb_build_object('amount', north_star_internal.ledger_amount_text(net, minor), 'account',
        (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, equity))) END)
    || CASE WHEN refusal IS NULL THEN jsonb_build_object('legs', legs, 'digest', encode(sha256(convert_to(jsonb_build_array('opening.balances', company, draft_id,
      doc.revision, day, doc.currency, legs, compared)::text, 'UTF8')), 'hex')) ELSE '{}' END; END $$;

-- The opposite of balances that were brought in, and what holds them where they are.
CREATE FUNCTION north_star_internal.ledger_opening_back_plan(entity text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); x platform.ledger_entries;
  books platform.ledger_companies; minor smallint; back bigint; matched jsonb; months jsonb; BEGIN
  SELECT * INTO x FROM platform.ledger_entries o WHERE (o.tenant_id, o.environment_id, o.company_id, o.entry_kind, o.source_type_id, o.record_id) =
    (t, e, company, 'opening', entity, draft_id) AND o.reason_code IN ('opening.balances', 'opening.history');
  IF x.entry_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = x.currency_code;
  SELECT m.entry_number INTO back FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_kind, m.source_type_id, m.record_id, m.reason_code) =
    (t, e, company, 'opening', entity, draft_id, x.reason_code || 'Back');
  -- A line that a bank statement was matched to stays until the match is undone.
  SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('account', a.account_code, 'through', to_char(r.period_end, 'YYYY-MM-DD'), 'finished', r.state = 'completed')), '[]')
    INTO matched FROM platform.bank_reconciliation_matches m JOIN platform.bank_reconciliations r USING (tenant_id, environment_id, company_id, reconciliation_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id)
    WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.live AND m.entry_id IN (SELECT o.entry_id FROM platform.ledger_entries o
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.entry_kind, o.source_type_id, o.record_id) = (t, e, company, 'opening', entity, draft_id));
  -- Balances stay under the months that were held against them.
  SELECT coalesce(jsonb_agg(to_char(h.accounting_date, 'YYYY-MM')), '[]') INTO months FROM north_star_internal.ledger_history_stands(company, x.currency_code) h
    WHERE x.reason_code = 'opening.balances';
  RETURN jsonb_build_object('entryId', x.entry_id, 'old', x.reason_code = 'opening.history', 'months', months, 'entryNumber', x.entry_number, 'currency', x.currency_code, 'day', to_char(x.accounting_date, 'YYYY-MM-DD'),
      'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD'), 'backEntryNumber', back, 'matched', matched,
      'refusal', CASE WHEN back IS NOT NULL THEN 'already' WHEN books.cutover_sealed_at IS NOT NULL OR books.closed_through >= x.accounting_date THEN 'closed'
        WHEN matched <> '[]' THEN 'matched' WHEN months <> '[]' THEN 'months' END)
    || (SELECT jsonb_build_object('amount', north_star_internal.ledger_amount_text(sum(l.amount) FILTER (WHERE l.side = 'D')::bigint, minor), 'count', count(*),
        'digest', encode(sha256(convert_to(jsonb_build_array(x.reason_code || 'Back', company, draft_id, x.entry_id, x.accounting_date, x.currency_code,
          jsonb_agg(jsonb_build_array(l.line_number, l.account_id, l.side, l.amount) ORDER BY l.line_number))::text, 'UTF8')), 'hex'))
      FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, x.entry_id)); END $$;

-- What a person reads before either yes. NULL: no such journal here, or it is not ready.
CREATE FUNCTION platform.ledger_opening_review(released uuid, operation text, company uuid, draft_id uuid, back boolean) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE b record; stored bigint; told jsonb; BEGIN
  IF NOT coalesce(north_star_internal.ledger_may_move_in(released, operation, company), false) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF NOT back THEN RETURN north_star_internal.ledger_opening_plan(released, operation, company, draft_id) - 'legs'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id, environment_id, legal_entity_id, %I) = ($1, $2, $3, $4) AND %I IS NULL',
      b.header#>>'{optimisticRevision,column}', b.header->>'physicalTableName', b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO stored USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, draft_id;
  IF stored IS NULL THEN RETURN NULL; END IF;
  told := north_star_internal.ledger_opening_back_plan(b.header->>'entityId', company, draft_id);
  RETURN (told - 'entryId') || jsonb_build_object('revision', stored); END $$;

-- The confirmed press, both ways. Locks as the journal's own Post takes them (0317): the grant, the pointer, the policy,
-- the journal, the company; then the company's books, held alone, so that two lists of one currency, or a paper that comes
-- in beside one, wait for each other and the second is told. All is worked out anew there and compared with what was read.
CREATE FUNCTION platform.ledger_apply_opening(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; back boolean := coalesce(input->'arguments' ? 'openingBackDigest', false); draft_id uuid; invocation uuid; locked text; b record;
  company uuid; stored bigint; plan jsonb; entry uuid; entry_no bigint; changed integer; state_col text; revision_col text; reason text; wrote jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number' OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - (CASE WHEN back THEN ARRAY['openingBackDigest'] ELSE ARRAY['openingDigest', 'stood'] END) <> '{}'
     OR (args ? 'stood' AND coalesce(args->>'stood', '') !~ '^[0-9a-f]{64}$')
     OR coalesce(args->>(CASE WHEN back THEN 'openingBackDigest' ELSE 'openingDigest' END), '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  draft_id := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger',
    released, expected_fence, operation, request_key, input, channel);
  PERFORM FROM platform.active_release_pointers x
    WHERE (x.tenant_id, x.environment_id, x.release_id, x.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(tenant, environment);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  revision_col := b.header#>>'{optimisticRevision,column}';
  EXECUTE format('SELECT legal_entity_id, %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL FOR NO KEY UPDATE',
      revision_col, b.header->>'physicalTableName', b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO company, stored USING tenant, environment, draft_id;
  IF company IS NULL OR NOT coalesce(north_star_internal.ledger_may_move_in(released, operation, company), false)
     OR north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR NO KEY UPDATE;
  plan := CASE WHEN back THEN north_star_internal.ledger_opening_back_plan(b.header->>'entityId', company, draft_id)
    ELSE north_star_internal.ledger_opening_plan(released, operation, company, draft_id) END;
  IF plan IS NULL THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF plan->>'refusal' IS NOT NULL THEN RAISE EXCEPTION 'ledger.openingRefused: %', plan->>'refusal'; END IF;
  IF plan->>'digest' IS DISTINCT FROM coalesce(args->>'openingBackDigest', args->>'openingDigest') THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  -- For a month of old books the press may say where each account stood at its end, by the list; that is held against the
  -- books below, once the month is in them. While a list is only tried, the months before are not there and nothing is said.
  IF args ? 'stood' AND plan->'old' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  reason := CASE WHEN plan->'old' = 'true' THEN 'opening.history' ELSE 'opening.balances' END || CASE WHEN back THEN 'Back' ELSE '' END;
  wrote := jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', CASE WHEN NOT back THEN 1 WHEN plan->'old' = 'true' THEN 3 ELSE 2 END,
    'sourceTypeId', b.header->>'entityId', 'recordId', draft_id, 'sourceHeaderRevision', stored, 'reasonCode', reason);
  entry := north_star_internal.ledger_write_entry(released, company, 'opening', jsonb_build_object('civil', plan->>(CASE WHEN back THEN 'day' ELSE 'date' END)),
    plan->>'currency', CASE WHEN NOT back THEN plan->'legs' END, wrote, (plan->>'entryId')::uuid);
  IF plan->'old' = 'true' THEN
    -- What the month moved is gone again on the day before the books start: no later day has it.
    PERFORM north_star_internal.ledger_write_entry(released, company, 'opening', jsonb_build_object('civil', to_char((SELECT c.books_start - 1
        FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company)), 'YYYY-MM-DD')),
      plan->>'currency', NULL, wrote || jsonb_build_object('entryOrdinal', (wrote->>'entryOrdinal')::integer + 1, 'reasonCode', reason || 'Out'), entry);
    IF args ? 'stood' AND north_star_internal.ledger_stood_mark(company, plan->>'currency', (plan->>'date')::date) <> args->>'stood' THEN
      RAISE EXCEPTION 'ledger.openingRefused: stood'; END IF; END IF;
  IF NOT back THEN
    state_col := north_star_internal.ledger_bound_column(b.header, b.binding#>>'{state,field}');
    EXECUTE format('UPDATE north_star_module.%I SET %I = $5, %I = %I + 1 WHERE tenant_id = $1 AND environment_id = $2'
        ' AND legal_entity_id = $4 AND %I = $3 AND %I = $6 AND %I = $7 AND %I IS NULL', b.header->>'physicalTableName', state_col, revision_col, revision_col,
        b.header#>>'{recordIdentity,column}', revision_col, state_col, b.header#>>'{archive,archivedAtColumn}')
      USING tenant, environment, draft_id, company, b.binding#>>'{state,to}', stored, b.binding#>>'{state,from}';
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> 1 THEN RAISE EXCEPTION 'ledger.documentChanged'; END IF;
    PERFORM north_star_internal.record_transitions(b.header->>'physicalTableName', b.header#>>'{recordIdentity,column}', state_col, b.header->>'entityId',
      company, draft_id, b.binding#>>'{state,from}', b.binding#>>'{state,to}'); END IF;
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', CASE WHEN back THEN stored ELSE stored + 1 END, 'changes', CASE WHEN back
      THEN jsonb_build_array(jsonb_build_object('fact', 'reversalEntryNumber', 'old', NULL, 'new', entry_no::text))
      ELSE jsonb_build_array(jsonb_build_object('fact', 'state', 'old', b.binding#>>'{state,from}', 'new', b.binding#>>'{state,to}'),
        jsonb_build_object('fact', 'entryNumber', 'old', NULL, 'new', entry_no::text)) END); END $$;

-- 0309 whole; new: the balances that were held against the papers of that day, and what is left on "opening balances", which
-- is told only to who may read the books.
CREATE OR REPLACE FUNCTION platform.opening_bills_read(released uuid,expected_fence bigint,read_query text,c uuid,entity text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); books platform.ledger_companies; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'queryId'=read_query AND north_star_internal.stock_route_permitted(released,
        jsonb_build_object('readBackQueryId',read_query,'permissionId',q->>'permissionId','stockBinding',jsonb_build_object('familyId',entity)),c)) THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  RETURN jsonb_build_object('start',books.books_start,'day',books.books_start-1,
    'open',coalesce(books.cutover_sealed_at IS NULL AND books.books_start-1<=north_star_internal.ledger_business_day(c,clock_timestamp())
      AND (books.closed_through IS NULL OR books.closed_through<books.books_start-1),false),
    'bills',coalesce((SELECT jsonb_agg(jsonb_build_object('recordId',i.record_id,'number',i.legacy_number,
        'date',i.document_date,'currency',i.currency_code,
        'amount',trim_scale(i.outstanding::numeric/('1'||repeat('0',y.minor_unit))::numeric)::text) ORDER BY i.document_date,i.legacy_folded,i.record_id)
      FROM platform.open_item_carry_ins i JOIN platform.ledger_currencies y ON y.currency_code=i.currency_code
      WHERE (i.tenant_id,i.environment_id,i.company_id,i.entity_id)=(t,e,c,entity) AND i.released_at IS NULL),'[]'),
    'balances',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',x.currency_code,'entryNumber',x.entry_number,'left',
        CASE WHEN north_star_internal.ledger_may(c,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')
          THEN (SELECT o.amount FROM north_star_internal.ledger_opening_left(c) o WHERE o.currency_code=x.currency_code) END) ORDER BY x.currency_code),'[]')
      FROM platform.ledger_currencies y CROSS JOIN LATERAL north_star_internal.ledger_opening_stands(c,y.currency_code) x WHERE x.entry_id IS NOT NULL)); END $$;

-- Of these codes: which accounts are there, how they stand, and whether anything rests on one. Any row of the platform that
-- names an account counts, by the database's own list of what leads to one, so a later table is asked by itself.
CREATE FUNCTION platform.ledger_account_rests(company uuid, codes text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); one record; link record; rests boolean; answer jsonb := '[]'; BEGIN
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books') THEN RETURN NULL; END IF;
  FOR one IN SELECT a.* FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_code = ANY (codes) ORDER BY a.account_code LOOP
    rests := false;
    FOR link IN SELECT k.conrelid::regclass AS rel, string_agg(format('%I = %s', own.attname, CASE its.attname WHEN 'tenant_id' THEN '$1' WHEN 'environment_id' THEN '$2'
          WHEN 'company_id' THEN '$3' ELSE '$4' END), ' AND ') AS condition
        FROM pg_constraint k CROSS JOIN LATERAL unnest(k.conkey, k.confkey) p(own, its)
        JOIN pg_attribute own ON (own.attrelid, own.attnum) = (k.conrelid, p.own) JOIN pg_attribute its ON (its.attrelid, its.attnum) = (k.confrelid, p.its)
        WHERE k.contype = 'f' AND k.confrelid = 'platform.ledger_accounts'::regclass GROUP BY k.oid, k.conrelid LOOP
      EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE %s)', link.rel, link.condition) INTO rests USING t, e, company, one.account_id;
      EXIT WHEN rests; END LOOP;
    answer := answer || jsonb_build_object('code', one.account_code, 'label', one.label, 'kind', split_part(one.kind_role_id, ':role.', 2), 'active', one.active,
      'rests', rests); END LOOP;
  RETURN answer; END $$;

-- ---- Who reads old books by month -------------------------------------------------------------------------------------
-- Every report that adds up accounts has them as they were, by their lines alone. What tells entries apart gets these words.
CREATE FUNCTION north_star_internal.ledger_entry_called(kind text, reason text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN reason IN ('opening.historyOut', 'opening.historyBackOut') THEN 'oldBooksOut' WHEN reason LIKE 'opening.history%' THEN 'oldBooks' ELSE kind END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_entry_called(text, text) FROM PUBLIC;
-- Each function is its last text with one phrase said otherwise, as in 0396; any other text stops here.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      -- Where each line of a record came from is kept with it at once, and a list of balances has 1,500 lines in one.
      ('platform', 'record_file_import', 'NOT BETWEEN 1 AND 1200', 'NOT BETWEEN 1 AND 1501'),
      -- The ledger, the lines behind a figure and the ledger as a file: the words above in place of "opening".
      ('platform', 'ledger_report_page', 'x.entry_kind,x.source_type_id', 'north_star_internal.ledger_entry_called(x.entry_kind,x.reason_code) AS entry_kind,x.source_type_id'),
      ('platform', 'ledger_result_entries', 'x.accounting_date AS day,x.entry_kind,', 'x.accounting_date AS day,north_star_internal.ledger_entry_called(x.entry_kind,x.reason_code) AS entry_kind,'),
      ('platform', 'ledger_file_lines', 'x.accounting_date,x.entry_kind,', 'x.accounting_date,north_star_internal.ledger_entry_called(x.entry_kind,x.reason_code) AS entry_kind,'),
      -- What was paid when: a whole month, or all balances, is one entry with money and everything else in it. What the
      -- money was for is not in it, so it is one line that is not sorted, and never income that came in.
      ('north_star_internal', 'ledger_cash_parts', 'WHEN n.money AND n.what = ''unmatched'' THEN ''owed''',
        'WHEN n.money AND n.reason LIKE ''opening.%'' THEN ''mixed''
      WHEN n.money AND n.what = ''unmatched'' THEN ''owed'''),
      -- A bank statement of these books has nothing of old books: neither a month nor its opposite waits to be matched.
      ('north_star_internal', 'bank_open_lines', 'AND x.accounting_date <= r.period_end
', 'AND x.accounting_date <= r.period_end AND coalesce(x.reason_code, '''') NOT LIKE ''opening.history%''
'),
      -- What customers owed in those months is there as a sum, without papers, so no papers are held against it.
      ('north_star_internal', 'ledger_cash_steps', 'd(at, day) ON x.accounting_date <= d.day', 'd(at, day) ON x.accounting_date <= d.day
        AND coalesce(x.reason_code, '''') NOT LIKE ''opening.history%''')) AS t(place, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace = one.place::regnamespace AND p.proname = one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'BOOKS-IN-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_may_move_in(uuid,text,uuid), north_star_internal.ledger_opening_holder(uuid,uuid),
  north_star_internal.ledger_holds(uuid,uuid,text,date), north_star_internal.ledger_opening_stands(uuid,text),
  north_star_internal.ledger_history_stands(uuid,text), north_star_internal.ledger_stood(uuid,text,date), north_star_internal.ledger_stood_mark(uuid,text,date), north_star_internal.ledger_amount_text(bigint,smallint),
  north_star_internal.ledger_opening_left(uuid), north_star_internal.ledger_year_of(uuid,date),
  north_star_internal.ledger_opening_plan(uuid,text,uuid,uuid), north_star_internal.ledger_opening_back_plan(text,uuid,uuid),
  platform.ledger_moving_in(uuid,text,uuid,text), platform.ledger_opening_review(uuid,text,uuid,uuid,boolean),
  platform.ledger_apply_opening(uuid,uuid,bigint,text,uuid,text,text,jsonb), platform.ledger_account_rests(uuid,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_moving_in(uuid,text,uuid,text), platform.ledger_opening_review(uuid,text,uuid,uuid,boolean),
  platform.ledger_apply_opening(uuid,uuid,bigint,text,uuid,text,text,jsonb), platform.ledger_account_rests(uuid,text[]) TO north_star_runtime;
