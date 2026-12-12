-- OO-1 CARRYIN-KERNEL (design: docs/design-notes/OPENING-OPEN-ITEMS.md on branch
-- packet/OPENING-OPEN-ITEMS-DESIGN and its design read, amendments 1-10, 19; review
-- docs/execution/reviews/OO-1-review.md, ruling 5). An item still open in the old system at cut-over is
-- carried into the books once, as one `opening` entry dated the cut-over day
-- C = books start - 1: control account against opening balance equity, for the
-- amount still owed, no tax leg. The migration names no record type (PRESS011);
-- the type is the compiled `openItem.carryIn/v1` binding (OO-2a).
--
-- Function changes, each the minimum:
-- 1. platform.open_item_carry_in: new; the only caller that writes reason `openItem.carryIn`.
-- 2. ledger_write_entry (0150; TRAIN-10 re-cut it from REVERSE-1's body, which carries ME-3a
--    and INV-BOOKS-RECEIVE, keeping each change): an opening entry is dated exactly C and refuses once
--    the company's cut-over is sealed; an opening line may touch a control account
--    only for a carry-in or its pre-seal void, receivable<->customer or
--    payable<->supplier, against opening balance equity.
-- 3. open_item_post (0102, void path): a carried item's void mirrors its carry-in
--    entry; before the seal as an opening entry dated C (`openItem.carryInVoid`),
--    after it as the ordinary posting mirror dated the commit day.
-- 4. open_item_verify_post (0149): a carry-in grant needs its disposition; an end is
--    posted when its issue or its carry-in posted; ends that differ refuse by the
--    new name `openItemPost.carryInRequired` (was `unpostedEnd`; the one rename).
-- The seal itself (setting cutover_sealed_at) is OO-3's; nothing here sets it.

-- The seal lives on the row every writer already locks FOR SHARE (amendment 2).
ALTER TABLE platform.ledger_companies
  ADD COLUMN cutover_sealed_at timestamptz CHECK (isfinite(cutover_sealed_at)),
  ADD COLUMN cutover_seal_grant_id uuid,
  ADD CONSTRAINT ledger_companies_cutover_seal CHECK ((cutover_sealed_at IS NULL) = (cutover_seal_grant_id IS NULL));

-- One row per carried item: the old system's facts the item came in with.
-- A receivable's legacy number is unique per company and type; a payable's per
-- counterparty too (two suppliers may both have sent bill 1001; amendment 6).
CREATE TABLE platform.open_item_carry_ins (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  entity_id text NOT NULL,
  record_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('create','adopt')),
  number_scope uuid NOT NULL,
  legacy_number text NOT NULL CHECK (legacy_number = btrim(legacy_number) AND legacy_number <> '' AND length(legacy_number) <= 120),
  legacy_folded text GENERATED ALWAYS AS (lower(legacy_number)) STORED,
  document_date date NOT NULL CHECK (isfinite(document_date)),
  due_date date CHECK (isfinite(due_date)),
  currency_code text NOT NULL,
  outstanding bigint NOT NULL CHECK (outstanding > 0),
  legacy_gross bigint CHECK (legacy_gross >= outstanding),
  source_key text CHECK (source_key = btrim(source_key) AND source_key <> '' AND length(source_key) <= 200),
  grant_id uuid NOT NULL UNIQUE,
  entry_id uuid NOT NULL,
  -- Set once, by the pre-seal void (the void's grant is the change fact): the
  -- legacy number and source key are released so a correction can be re-entered.
  -- After the seal a void sets nothing, so they stay taken (orchestrator ruling 5).
  released_at timestamptz CHECK (isfinite(released_at)),
  release_grant_id uuid,
  CHECK ((released_at IS NULL) = (release_grant_id IS NULL)),
  PRIMARY KEY (tenant_id, environment_id, entity_id, record_id),
  FOREIGN KEY (tenant_id, environment_id, grant_id) REFERENCES platform.open_item_approval_grants,
  FOREIGN KEY (tenant_id, environment_id, release_grant_id) REFERENCES platform.open_item_approval_grants,
  FOREIGN KEY (tenant_id, environment_id, entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code)
);
CREATE UNIQUE INDEX open_item_carry_ins_legacy_number ON platform.open_item_carry_ins
  (tenant_id, environment_id, company_id, entity_id, number_scope, legacy_folded) WHERE released_at IS NULL;
CREATE UNIQUE INDEX open_item_carry_ins_source_key ON platform.open_item_carry_ins
  (tenant_id, environment_id, company_id, source_key) WHERE source_key IS NOT NULL AND released_at IS NULL;
ALTER TABLE platform.open_item_carry_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_carry_ins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_carry_ins FROM PUBLIC, north_star_runtime;
-- Immutable but for the one release marker, set once.
CREATE FUNCTION north_star_internal.open_item_carry_in_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.released_at IS NULL AND NEW.released_at IS NOT NULL
     AND (to_jsonb(NEW) - 'released_at' - 'release_grant_id' - 'legacy_folded')
       = (to_jsonb(OLD) - 'released_at' - 'release_grant_id' - 'legacy_folded') THEN
    RETURN NEW; END IF;
  RAISE EXCEPTION 'openItemCarryIn.immutable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_carry_in_immutable() FROM PUBLIC;
CREATE TRIGGER open_item_carry_ins_immutable BEFORE UPDATE OR DELETE ON platform.open_item_carry_ins
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_carry_in_immutable();
CREATE TRIGGER open_item_carry_ins_no_truncate BEFORE TRUNCATE ON platform.open_item_carry_ins
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_number_immutable();

-- A carry-in disposition always has its entry.
ALTER TABLE platform.open_item_post_dispositions DROP CONSTRAINT open_item_post_dispositions_reason_code_check,
  ADD CONSTRAINT open_item_post_dispositions_reason_code_check
    CHECK (reason_code IN ('openItem.issue','openItem.void','openItem.carryIn')),
  ADD CONSTRAINT open_item_post_dispositions_carry_in_posted CHECK (reason_code <> 'openItem.carryIn' OR entry_id IS NOT NULL);

-- One carry-in entry and one pre-seal carry-in void per record (ordinal 1 and 2 under
-- the document key of 0079 too).
CREATE UNIQUE INDEX ledger_entries_carry_in_key ON platform.ledger_entries
  (tenant_id, environment_id, company_id, source_type_id, record_id, reason_code)
  WHERE entry_kind = 'opening' AND reason_code IN ('openItem.carryIn','openItem.carryInVoid');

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
  reverses uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3: one writer call per transaction (see header).
  IF current_setting('north_star.ledger_entry_written', true) = 'yes' THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    -- OO-1: an opening mirror is only the pre-seal void of one record's carry-in.
    IF lines IS NOT NULL OR NOT (kind IN ('posting','reversal') OR (kind = 'opening'
        AND provenance->>'reasonCode' = 'openItem.carryInVoid' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,'opening','openItem.carryIn',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid))))
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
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
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid') OR kind = 'reversal'
      OR (provenance->>'reasonCode' = 'openItem.carryIn' AND kind IS DISTINCT FROM 'opening') THEN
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
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- OO-1 (OPENING-OPEN-ITEMS rules 2b, 2c): every opening entry is dated the
  -- cut-over day C = books start - 1, and none posts once the cut-over is sealed.
  IF kind = 'opening' AND period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  IF kind = 'opening' AND entry_day IS DISTINCT FROM period.books_start - 1 THEN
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
      IF acct.control_subledger_id IS NOT NULL AND NOT (kind = 'opening'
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
  IF EXISTS (SELECT FROM jsonb_array_elements(accepted) l JOIN platform.ledger_origin_accounts d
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
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ' FOR SHARE NOWAIT)' INTO live USING t,e,company,(member->>'recordId')::uuid;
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


CREATE OR REPLACE FUNCTION north_star_internal.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; posting jsonb; storage jsonb;
  header jsonb; child jsonb; rel jsonb; company uuid; doc record; line_query text; role_column text;
  reason text; disposition text; original platform.ledger_entries; prior platform.open_item_post_dispositions;
  period platform.ledger_companies; day date; today date; minor smallint; side text; counter text;
  line jsonb; amount numeric; subtotal numeric := 0; amounts jsonb := '{}'; legs jsonb := '[]'; role record;
  entry uuid; rule text; version integer; currency text;
  carried platform.open_item_carry_ins; entry_kind text := 'posting'; entry_reason text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants
    WHERE (tenant_id, environment_id, grant_id) = (t, e, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.release_id IS DISTINCT FROM released OR g.operation_id IS DISTINCT FROM operation
     OR g.input->>'recordId' IS DISTINCT FROM item_id::text
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id);
  reason := CASE WHEN g.capability_id = 'northstar.openitem:capability.open_item_issue'
        AND binding->>'bindingVersion' = 'openItem.issue/v1' THEN 'openItem.issue'
    WHEN g.capability_id = 'northstar.openitem:capability.open_item_void'
        AND binding->>'bindingVersion' = 'openItem.void/v1' THEN 'openItem.void' END;
  IF reason IS NULL THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; posting := item->'posting';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
    ' AND record_id=$3 AND archived_at IS NULL FOR NO KEY UPDATE', header->>'physicalTableName')
    INTO company USING t, e, item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  -- One statement after the lock sees precisely the live lines that issue froze.
  line_query := '''[]''::jsonb';
  IF reason = 'openItem.issue' AND posting IS NOT NULL AND item ? 'lines' THEN
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = item#>>'{lines,relationId}' AND r->>'ownership' = 'parentScopedChild'
        AND r->>'targetEntityId' = item->>'entityId' AND r->>'sourceEntityId' = item#>>'{lines,entityId}';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c
      WHERE c->>'entityId' = rel->>'sourceEntityId' AND c ? 'legalEntity';
    role_column := CASE WHEN posting->'counterRole' ? 'lineRoleFieldId' THEN
      format('l.%I', north_star_internal.ledger_bound_column(child, posting#>>'{counterRole,lineRoleFieldId}'))
      ELSE '$5' END;
    line_query := format('(SELECT coalesce(jsonb_agg(jsonb_build_object(''amount'', l.%I, ''role'', %s)), ''[]'')'
      ' FROM north_star_module.%I l WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.%I=$3'
      ' AND l.legal_entity_id=$4 AND l.archived_at IS NULL)',
      north_star_internal.ledger_bound_column(child, item#>>'{lines,amountFieldId}'), role_column,
      child->>'physicalTableName', rel#>>'{relationColumn,physicalName}'); END IF;
  -- Keep the record descriptor stable across item types on a pooled connection.
  EXECUTE format('SELECT revision, h.%I::text AS state, h.%I::text AS currency, h.%I::numeric AS total, h.%I::numeric AS subtotal,'
    ' %s AS civil, %s::numeric AS entered, %s AS lines FROM north_star_module.%I h'
    ' WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4 AND archived_at IS NULL'
    ' AND xmin = pg_current_xact_id()::xid',
    north_star_internal.ledger_bound_column(header, item->>'stateFieldId'),
    north_star_internal.ledger_bound_column(header, item->>'currencyFieldId'),
    north_star_internal.ledger_bound_column(header, item->>'totalFieldId'),
    north_star_internal.ledger_bound_column(header, item->>'subtotalFieldId'),
    CASE WHEN posting IS NOT NULL THEN format('h.%I',north_star_internal.ledger_bound_column(header,posting->>'documentDateFieldId'))
      ELSE 'north_star_internal.ledger_civil_date(NULL)' END,
    CASE WHEN item ? 'amountFieldId' THEN format('h.%I',north_star_internal.ledger_bound_column(header,item->>'amountFieldId')) ELSE 'NULL' END,
    line_query, header->>'physicalTableName') INTO doc USING t,e,item_id,company,posting#>>'{counterRole,defaultRoleId}';
  IF doc.revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint + 1 OR doc.state IS DISTINCT FROM (
     CASE WHEN reason = 'openItem.void' THEN item#>>'{states,void}' WHEN doc.total = 0 THEN item#>>'{states,settled}'
          ELSE item#>>'{states,open}' END) THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF reason = 'openItem.issue' AND NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n
      WHERE (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id) =
            (t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  currency := doc.currency;
  IF reason = 'openItem.void' THEN
    SELECT * INTO prior FROM platform.open_item_post_dispositions d WHERE
      (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code) = (t,e,item->>'entityId',item_id,'openItem.issue');
    IF prior.entry_id IS NOT NULL THEN
      SELECT * INTO STRICT original FROM platform.ledger_entries x WHERE
        (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code) = (t,e,prior.entry_id,company,currency);
    ELSE
      -- OO-1: an item whose issue never posted but was carried in mirrors its carry-in entry.
      SELECT * INTO carried FROM platform.open_item_carry_ins c
        WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id) = (t,e,item->>'entityId',item_id);
      IF FOUND THEN
        SELECT * INTO STRICT original FROM platform.ledger_entries x WHERE
          (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code) = (t,e,carried.entry_id,company,currency); END IF; END IF; END IF;
  IF posting IS NULL AND original.entry_id IS NULL AND coalesce(prior.not_posted,'undeclared') = 'undeclared' THEN
    disposition := 'undeclared';
  ELSE
    -- Provisioning is idempotent and serializes the absent-company case with books start.
    PERFORM north_star_internal.ledger_provision_company(company);
    SELECT * INTO STRICT period FROM platform.ledger_companies p WHERE
      (p.tenant_id,p.environment_id,p.company_id) = (t,e,company) FOR SHARE;
    today := north_star_internal.ledger_business_day(company, clock_timestamp());
    IF reason = 'openItem.issue' THEN
      day := doc.civil;
      IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
      IF day > today THEN RAISE EXCEPTION 'openItemPost.forwardDate'; END IF;
      SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = currency;
      IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
      IF (item->>'scale')::int > minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
      side := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
      IF side IS NULL OR item->>'direction' IS DISTINCT FROM 'receivable' THEN
        RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
      IF item ? 'lines' AND jsonb_array_length(doc.lines) = 0 THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
      FOR line IN SELECT value FROM jsonb_array_elements(CASE WHEN item ? 'lines' THEN doc.lines
          ELSE jsonb_build_array(jsonb_build_object('amount', doc.entered, 'role',posting#>>'{counterRole,defaultRoleId}')) END) LOOP
        counter := line->>'role'; amount := (line->>'amount')::numeric;
        IF counter IS NULL OR NOT ((posting#>'{counterRole,allowedRoleIds}') ? counter)
           OR NOT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id=counter AND r.control_subledger_id IS NULL
             AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')) THEN
          RAISE EXCEPTION 'openItemPost.lineRoleInvalid'; END IF;
        IF amount IS NULL OR amount < 0 THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
        subtotal := subtotal + amount;
        IF amount > 0 THEN
          amounts := jsonb_set(amounts, ARRAY[counter], to_jsonb(coalesce((amounts->>counter)::numeric,0) + amount)); END IF; END LOOP;
      IF subtotal IS DISTINCT FROM doc.subtotal OR doc.subtotal IS DISTINCT FROM doc.total THEN
        RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
      rule := posting->>'id'; version := (posting->>'version')::int;
    ELSIF carried.entry_id IS NOT NULL AND period.cutover_sealed_at IS NULL THEN
      -- OO-1 (design read amendment 4): before the seal a carried item's void is
      -- an opening mirror dated C, so the trial balance at C stays true.
      day := period.books_start - 1; entry_kind := 'opening';
    ELSE
      day := greatest(today,original.accounting_date); END IF;
    IF day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
    IF day < period.books_start AND entry_kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
    IF period.books_start IS NULL THEN disposition := 'booksNotStarted';
    ELSIF reason = 'openItem.issue' AND doc.total = 0 THEN disposition := 'zeroTotal';
    ELSIF reason = 'openItem.void' AND original.entry_id IS NULL THEN
      IF prior.not_posted IS DISTINCT FROM 'zeroTotal' THEN RAISE EXCEPTION 'openItemPost.voidBeforeBooks'; END IF;
      disposition := 'zeroTotal';
    ELSIF reason = 'openItem.void' THEN
      rule := original.rule_id; version := original.rule_version;
      legs := NULL; -- The writer derives the complete mirror from the scoped original.
    ELSE
      amounts := amounts || jsonb_build_object('northstar.ledger:role.receivable', doc.total);
      -- Resolve every role in one chart snapshot; the writer locks and rechecks
      -- all selected accounts in ID order before accepting their use.
      FOR role IN SELECT r.key, r.value, array_agg(a.account_id ORDER BY a.account_id)
          FILTER (WHERE a.account_id IS NOT NULL) AS accounts
        FROM jsonb_each_text(amounts) r LEFT JOIN platform.ledger_accounts a ON
          (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,r.key) AND a.active
        GROUP BY r.key,r.value ORDER BY r.key LOOP
        IF role.accounts IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: %',role.key; END IF;
        IF cardinality(role.accounts) <> 1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',role.key; END IF;
        legs := legs || jsonb_build_array(jsonb_build_object('accountId',role.accounts[1],'roleId',role.key,
          'side',CASE WHEN role.key = 'northstar.ledger:role.receivable' THEN side WHEN side='D' THEN 'C' ELSE 'D' END,
          'amount',north_star_internal.ledger_minor_units(role.value::numeric, minor))); END LOOP; END IF;
    IF disposition IS NULL THEN
      entry_reason := CASE WHEN entry_kind = 'opening' THEN 'openItem.carryInVoid' ELSE reason END;
      entry := north_star_internal.ledger_write_entry(released,company,entry_kind,jsonb_build_object('civil',to_char(day,'YYYY-MM-DD')),
        currency,legs,jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',doc.revision,
          'sourceLineSetVersion',0,'ruleId',rule,'ruleVersion',version,'reasonCode',entry_reason,
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key)
          || CASE WHEN entry_kind = 'opening' THEN jsonb_build_object('operationReceiptId',g.invocation_id,'entryOrdinal',2)
             ELSE '{}'::jsonb END,original.entry_id);
      IF entry_kind = 'opening' THEN
        UPDATE platform.open_item_carry_ins c SET released_at = clock_timestamp(), release_grant_id = grant_key
          WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id) = (t,e,item->>'entityId',item_id); END IF; END IF; END IF;
  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,reason,grant_key,entry,currency,disposition); END $$;

-- A grant commits only with its disposition; either leg of an issue-with-application
-- only with the other (open_item_verify_legs).
CREATE OR REPLACE FUNCTION north_star_internal.open_item_verify_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; source_posted boolean; BEGIN
  IF NEW.capability_id IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_void',
      'northstar.openitem:capability.open_item_carry_in') THEN
    IF NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE d.grant_id=NEW.grant_id) THEN
      RAISE EXCEPTION 'openItemPost.missingDisposition'; END IF;
  ELSIF NEW.capability_id='northstar.openitem:capability.open_item_apply' THEN
    binding := north_star_internal.open_item_post_binding(NEW.release_id,NEW.operation_id,NEW.capability_id);
    SELECT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE
      (d.tenant_id,d.environment_id,d.entity_id,d.record_id) =
      (NEW.tenant_id,NEW.environment_id,binding#>>'{source,entityId}',(NEW.input->>'recordId')::uuid)
      AND d.reason_code IN ('openItem.issue','openItem.carryIn') AND d.entry_id IS NOT NULL) INTO source_posted;
    IF EXISTS (SELECT FROM jsonb_array_elements(NEW.input#>'{arguments,lines}') line WHERE source_posted <>
      EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE
        (d.tenant_id,d.environment_id,d.entity_id,d.record_id) =
        (NEW.tenant_id,NEW.environment_id,binding#>>'{target,entityId}',(line->>'target')::uuid)
        AND d.reason_code IN ('openItem.issue','openItem.carryIn') AND d.entry_id IS NOT NULL)) THEN
      RAISE EXCEPTION 'openItemPost.carryInRequired'; END IF; END IF;
  PERFORM north_star_internal.open_item_verify_legs(NEW);
  RETURN NULL; END $$;


-- Carry one item into the books at cut-over. The executor (OO-2b) consumes the
-- grant and writes the record in this transaction: create makes it open with the
-- legacy number and outstanding as total, subtotal and balance; adopt touches an
-- issued item whose issue was disposed booksNotStarted. Everything posted is read
-- from the stored row and the release, never from input; input only names the mode,
-- the amount the person confirmed (it must equal the stored balance) and the source key.
-- Lock order: grant; item header FOR NO KEY UPDATE; company row FOR SHARE (here,
-- and again in the writer); then the writer's journal order.
CREATE FUNCTION platform.open_item_carry_in(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; posting jsonb; storage jsonb; header jsonb;
  rel jsonb; party_entity jsonb; child jsonb; company uuid; cells jsonb; col jsonb := '{}';
  mode text; period platform.ledger_companies; cutover date; day date; due date; currency text; minor smallint;
  outstanding numeric; gross numeric; party uuid; live boolean; legacy text; series text; next_value bigint;
  prior platform.open_item_post_dispositions; lines_left bigint; payable boolean; control_role text; control text;
  leg record; account uuid; candidates uuid[]; legs jsonb := '[]'; minor_amount bigint; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_carry_in'
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  item := binding->'item'; posting := item->'posting';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.carryIn/v1' OR posting IS NULL THEN
    RAISE EXCEPTION 'openItemCarryIn.undeclared'; END IF;
  mode := g.input#>>'{arguments,mode}';
  IF mode IS NULL OR mode NOT IN ('create','adopt') THEN RAISE EXCEPTION 'openItemCarryIn.modeInvalid'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  -- The company is the stored row's, under its lock (I7), never input.
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') INTO col FROM jsonb_array_elements(header->'columns') c;
  EXECUTE format('SELECT to_jsonb(h) || jsonb_build_object(''currentWrite'', xmin = pg_current_xact_id_if_assigned()::xid)
    FROM north_star_module.%I h WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    header->>'physicalTableName') INTO cells USING t,e,item_id,company;
  IF (cells->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (cells->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint + 1
      OR (cells->>(col->>(item->>'stateFieldId')) IS DISTINCT FROM item#>>'{states,open}'
        AND (mode <> 'adopt' OR cells->>(col->>(item->>'stateFieldId')) IS DISTINCT FROM item#>>'{states,partiallySettled}')) THEN
    RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  SELECT * INTO prior FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code)=(t,e,item->>'entityId',item_id,'openItem.issue');
  IF mode = 'create' AND prior.grant_id IS NOT NULL THEN RAISE EXCEPTION 'openItemCarryIn.modeInvalid'; END IF;
  IF mode = 'adopt' AND prior.grant_id IS NULL THEN RAISE EXCEPTION 'openItemCarryIn.modeInvalid'; END IF;
  IF mode = 'adopt' AND prior.not_posted IS DISTINCT FROM 'booksNotStarted' THEN RAISE EXCEPTION 'openItemCarryIn.alreadyPosted'; END IF;
  currency := cells->>(col->>(item->>'currencyFieldId'));
  outstanding := (cells->>(col->>(item->>'balanceFieldId')))::numeric;
  -- Every figure a create stores is the outstanding amount (D2); applied is zero.
  IF mode = 'create' AND ((cells->>(col->>(item->>'totalFieldId')))::numeric,(cells->>(col->>(item->>'subtotalFieldId')))::numeric,
      (cells->>(col->>(item->>'appliedFieldId')))::numeric) IS DISTINCT FROM (outstanding,outstanding,0::numeric) THEN
    RAISE EXCEPTION 'openItemCarryIn.figuresInvalid'; END IF;
  IF outstanding IS NULL OR outstanding <= 0 THEN RAISE EXCEPTION 'openItemCarryIn.amountNotPositive'; END IF;
  -- The person confirmed this amount; adopt's must equal the current balance exactly.
  IF (g.input#>>'{arguments,outstanding}')::numeric IS DISTINCT FROM outstanding THEN
    RAISE EXCEPTION '%', CASE mode WHEN 'adopt' THEN 'openItemCarryIn.adoptMismatch' ELSE 'openItemCarryIn.amountMismatch' END; END IF;
  IF binding ? 'legacyGrossFieldId' THEN gross := (cells->>(col->>(binding->>'legacyGrossFieldId')))::numeric; END IF;
  IF gross IS NOT NULL AND outstanding > gross THEN RAISE EXCEPTION 'openItemCarryIn.exceedsGross'; END IF;
  -- A carried item has no lines and no tax evidence.
  IF mode = 'create' AND item ? 'lines' THEN
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=item#>>'{lines,entityId}';
    EXECUTE format('SELECT count(*) FROM north_star_module.%I l WHERE (l.tenant_id,l.environment_id,l.%I)=($1,$2,$3)',
      child->>'physicalTableName',rel#>>'{relationColumn,physicalName}') INTO lines_left USING t,e,item_id;
    IF lines_left > 0 THEN RAISE EXCEPTION 'openItemCarryIn.linesRefused'; END IF; END IF;
  -- Counterparty: present, live, and in the item's company when the type is company-scoped.
  party := (cells->>(SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=item->>'counterpartyRelationId'))::uuid;
  SELECT h INTO party_entity FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=(SELECT r->>'targetEntityId'
    FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item->>'counterpartyRelationId');
  IF party IS NULL OR party_entity IS NULL THEN RAISE EXCEPTION 'openItemCarryIn.counterpartyUnavailable'; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I p WHERE (p.tenant_id,p.environment_id,p.record_id)=($1,$2,$3)
    AND p.archived_at IS NULL %s)',party_entity->>'physicalTableName',
    CASE WHEN party_entity ? 'legalEntity' THEN 'AND p.legal_entity_id=$4' ELSE '' END) INTO live USING t,e,party,company;
  IF NOT live THEN RAISE EXCEPTION 'openItemCarryIn.counterpartyUnavailable'; END IF;
  -- The legacy number is the stored number, verbatim. A create never takes a
  -- number of the type's own series: below the next value it is already issued,
  -- at or above it the series would draw it later (amendment 5; the allocator
  -- is untouched and never refuses).
  -- Compared trimmed (a spreadsheet's trailing space is not another invoice) and case-folded.
  legacy := btrim(cells->>(col->>(item->>'numberFieldId')));
  IF legacy IS NULL OR legacy = '' THEN RAISE EXCEPTION 'openItemCarryIn.numberMissing'; END IF;
  IF length(legacy) > 120 THEN RAISE EXCEPTION 'openItemCarryIn.numberTooLong'; END IF;
  IF length(btrim(g.input#>>'{arguments,sourceKey}')) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'openItemCarryIn.sourceKeyInvalid'; END IF;
  IF mode = 'create' THEN
    series := substring(upper(legacy) FROM '^' || (item#>>'{number,prefix}') || '-([0-9]{1,18})$');
    IF series IS NOT NULL AND series = lpad(ltrim(series,'0'), greatest((item#>>'{number,minimumDigits}')::int,
        length(ltrim(series,'0'))), '0') AND ltrim(series,'0') <> ''
        AND series::bigint >= (item#>>'{number,start}')::bigint THEN
      -- Below the series' start nothing was or will be issued: admitted.
      SELECT c.last_value + 1 INTO next_value FROM platform.open_item_number_counters c
        WHERE (c.tenant_id,c.environment_id,c.legal_entity_id,c.sequence_id)=(t,e,company,item#>>'{number,sequenceId}');
      next_value := coalesce(next_value,(item#>>'{number,start}')::bigint);
      IF series::bigint < next_value THEN RAISE EXCEPTION 'openItemCarryIn.legacyNumberTaken'; END IF;
      RAISE EXCEPTION 'openItemCarryIn.numberInSeriesRange: %', next_value; END IF; END IF;
  -- Dates: the original document date, before books start (I4a).
  day := north_star_internal.ledger_civil_date(cells->>(col->>(binding->>'documentDateFieldId')));
  IF binding ? 'dueDateFieldId' THEN due := north_star_internal.ledger_civil_date(cells->>(col->>(binding->>'dueDateFieldId'))); END IF;
  IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  SELECT * INTO STRICT period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  IF period.books_start IS NULL THEN
    RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  cutover := period.books_start - 1;
  IF cutover > north_star_internal.ledger_business_day(company,clock_timestamp()) THEN
    RAISE EXCEPTION 'openItemCarryIn.cutoverNotReached: %', cutover; END IF;
  IF day >= period.books_start THEN RAISE EXCEPTION 'openItemCarryIn.dateNotBeforeStart'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF (item->>'scale')::int > minor OR outstanding <> trunc(outstanding,minor) THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  minor_amount := north_star_internal.ledger_minor_units(outstanding,minor);
  -- Control from direction, side from side (the plan's rule, 0149); counter is always opening balance equity.
  payable := item->>'direction' = 'payable';
  control_role := CASE WHEN payable THEN 'northstar.ledger:role.payable' ELSE 'northstar.ledger:role.receivable' END;
  control := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
  IF payable THEN control := CASE control WHEN 'D' THEN 'C' WHEN 'C' THEN 'D' END; END IF;
  IF control IS NULL OR (item->>'direction' IN ('payable','receivable')) IS NOT TRUE THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  FOR leg IN SELECT * FROM (VALUES (control_role, control),
      ('northstar.ledger:role.opening_balance', CASE control WHEN 'D' THEN 'C' ELSE 'D' END)) v(role_id, side) ORDER BY 1 LOOP
    account := NULL;
    SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
      WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id) AND b.qualifier IS NULL
        AND (b.currency_code=currency OR b.currency_code IS NULL)
      ORDER BY b.currency_code NULLS LAST LIMIT 1;
    IF account IS NULL THEN
      SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
        WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active;
      IF cardinality(candidates)>1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF;
      account := candidates[1]; END IF;
    IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % ',leg.role_id; END IF;
    IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.kind_role_id)=
        (t,e,company,account,leg.role_id) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    legs := legs || jsonb_build_array(jsonb_build_object('accountId',account,'roleId',leg.role_id,'side',leg.side,
      'amount',minor_amount)); END LOOP;
  -- One item, one entry: a second carry-in of a record refuses by name before the writer.
  IF EXISTS (SELECT FROM platform.open_item_carry_ins c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=(t,e,item->>'entityId',item_id)) THEN
    RAISE EXCEPTION 'openItemCarryIn.alreadyCarried'; END IF;
  -- One item, one writer call, one entry (STOP item 3).
  entry := north_star_internal.ledger_write_entry(released,company,'opening',jsonb_build_object('civil',to_char(cutover,'YYYY-MM-DD')),
    currency,legs,jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',cells->'revision',
      'sourceLineSetVersion',0,'ruleId',posting->>'id','ruleVersion',posting->>'version','reasonCode','openItem.carryIn',
      'operationReceiptId',g.invocation_id,'entryOrdinal',1,'grantId',grant_key),NULL); BEGIN
    INSERT INTO platform.open_item_carry_ins(tenant_id,environment_id,company_id,entity_id,record_id,mode,number_scope,legacy_number,
        document_date,due_date,currency_code,outstanding,legacy_gross,source_key,grant_id,entry_id)
      VALUES (t,e,company,item->>'entityId',item_id,mode,CASE WHEN payable THEN party ELSE '00000000-0000-0000-0000-000000000000'::uuid END,
        legacy,day,due,currency,minor_amount,CASE WHEN gross IS NULL THEN NULL ELSE north_star_internal.ledger_minor_units(gross,minor) END,
        btrim(g.input#>>'{arguments,sourceKey}'),grant_key,entry);
  EXCEPTION WHEN unique_violation THEN
    IF EXISTS (SELECT FROM platform.open_item_carry_ins c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=(t,e,item->>'entityId',item_id)) THEN
      RAISE EXCEPTION 'openItemCarryIn.alreadyCarried'; END IF;
    IF g.input#>>'{arguments,sourceKey}' IS NOT NULL AND EXISTS (SELECT FROM platform.open_item_carry_ins c
        WHERE (c.tenant_id,c.environment_id,c.company_id,c.source_key)=(t,e,company,btrim(g.input#>>'{arguments,sourceKey}'))
          AND c.released_at IS NULL) THEN
      RAISE EXCEPTION 'openItemCarryIn.sourceKeyTaken'; END IF;
    RAISE EXCEPTION 'openItemCarryIn.legacyNumberTaken'; END;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.carryIn',grant_key,entry,currency,NULL);
  RETURN entry; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_carry_in(uuid,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_carry_in(uuid,uuid,text,uuid) TO north_star_runtime;
