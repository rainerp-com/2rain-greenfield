-- POSTING-RULES-1 (ADR-0093 section 2, `addPostingRule`): an owner-built
-- document type's approved posting rule posts on its named step. The rule is
-- the compiled `postingRules` member of the release's query catalog
-- (re-derived and compared at admission; a release carrying it needs query
-- reader 22, so a runtime that cannot run it refuses the release).
--
-- Function changes, each the minimum:
-- 1. ledger_write_entry (0155's body, unchanged but for two lines): kind
--    `posting` takes a civil date for reasons `postingRule.post` and
--    `postingRule.reverse` too; a rule's post is never a mirror, its reverse
--    is only one (the writer derives the exact mirror of the original lines,
--    dimension sets by line number, as for every mirror).
-- 2. platform.posting_rule_step: new; the only caller that writes those two
--    reasons. The generic press calls it after its write to a record of a
--    type a rule posts (or to one of its lines), and after a deferred
--    progress source write, in that write's transaction, once the module
--    role scope has closed: on the rule's post or reverse step it posts; on
--    any other write it is the posted record's held-entry guard (orchestrator
--    ruling 2, review L1): while the rule holds an un-mirrored entry for the
--    record, a write that changes what the rule posts, an archive, or a step
--    out of the posted state by any step but the reverse step is refused.
--    Every field write first meets the posted-record lock in the press's
--    shared mutation preparation (`requirePostingRuleUnlocked`, before the
--    write, on the row as it will be written; third round), which holds a
--    record from its active rule's post step to its reverse step even when
--    nothing posted; this guard is the kernel's check beneath it (and the
--    only one for what an ended rule posted). Only the active release posts
--    or guards (review L3).
-- 3. A unique index: one entry per (document, rule, entry ordinal). The
--    ordinal advances with every entry the rule writes for the document, so
--    a changed posting is never taken for a replay of an earlier one, and a
--    raced duplicate collides (review D2).
-- 4. posting_rule_last_entry and posting_rule_holds (BATCH-249C): "held" is
--    defined once (the rule's last entry for the record is a post); the kernel
--    reads it, and the module role gets a boolean answer only (EXECUTE on
--    posting_rule_holds, nothing else), so the freeze holds a record under an
--    ended rule only while the rule really holds it.
--
-- Owner rulings (taken by the orchestrator, 2026-12-18): (1) no
-- system-controlled role (the writer still refuses control accounts for
-- these reasons); (2, corrected by the orchestrator) a reversal is dated as
-- the original; refused while that period is closed (the writer's
-- closed-books line); never moved; a reopen lets the same step post;
-- (3) a negative amount refuses, never flips; (4) posting is per named step.
--
-- Lock order: the step's UPDATE already holds the document header FOR NO KEY
-- UPDATE (a line writer takes it FOR SHARE, so the line set is fixed until
-- commit); then the journal order inside the writer (company row, accounts
-- ascending, balances, counter last). Every statement below runs after the
-- header lock under READ COMMITTED, so each sees every line committed before.
--
-- Isolation (G1): the definer bypasses the module tables' forced row
-- security, so every dynamic statement names tenant_id, environment_id and
-- the document's stored company itself.

CREATE UNIQUE INDEX ledger_entries_posting_rule_key ON platform.ledger_entries
  (tenant_id, environment_id, company_id, source_type_id, record_id, rule_id, source_line_set_version)
  WHERE entry_kind = 'posting' AND reason_code IN ('postingRule.post','postingRule.reverse');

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
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid','postingRule.reverse') OR kind = 'reversal'
      OR (provenance->>'reasonCode' = 'openItem.carryIn' AND kind IS DISTINCT FROM 'opening') THEN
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

-- The text a request key digests for a stored entry: one row per line in line
-- order, role|account|side|minor units|members (the planner's postingLinesText).
CREATE FUNCTION north_star_internal.posting_rule_entry_text(entry uuid, flip boolean) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(string_agg(concat_ws('|', l.role_id, l.account_id::text,
      CASE WHEN flip THEN CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END ELSE l.side END, l.amount::text,
      coalesce((SELECT string_agg(concat_ws(':', m->>'dimensionId', m->>'entityId', m->>'recordId'), ',' ORDER BY i)
        FROM jsonb_array_elements(s.members) WITH ORDINALITY x(m, i)), '')), E'\n' ORDER BY l.line_number), '')
  FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
    ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
  WHERE (l.tenant_id, l.environment_id, l.entry_id) =
    (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entry)
$$;

-- BATCH-249C: what a rule holds for a record, defined once. The rule's last
-- entry for the record, by ordinal; the record is held while that entry is a
-- post (an un-mirrored entry). The kernel below reads it, and so does
-- posting_rule_holds, the module role's only window onto it.
CREATE FUNCTION north_star_internal.posting_rule_last_entry(company uuid, entity text, record uuid, rule text)
RETURNS platform.ledger_entries LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.* FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND x.company_id = company
      AND (x.source_type_id, x.record_id, x.rule_id) = (entity, record, rule)
      AND x.entry_kind = 'posting' AND x.reason_code IN ('postingRule.post','postingRule.reverse')
    ORDER BY x.source_line_set_version DESC LIMIT 1
$$;

-- BATCH-249C (POSTING-RULES-3 M-3 ruling): does the rule hold the record?
-- Only a boolean, for the shared mutation preparation's freeze under an ended
-- rule (the module role cannot read the journal). Scope: the trusted tenant
-- and environment and the named company key the read, so a record of another
-- tenant, environment or company answers false, never an error.
CREATE FUNCTION north_star_internal.posting_rule_holds(company uuid, entity text, record uuid, rule text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((north_star_internal.posting_rule_last_entry(company, entity, record, rule)).reason_code
    = 'postingRule.post', false)
$$;

CREATE FUNCTION north_star_internal.posting_rule_key(parts text[], lines_text text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(array_to_string(parts || encode(sha256(convert_to(lines_text, 'UTF8')), 'hex'), E'\n'), 'UTF8')), 'hex')
$$;

-- The sole runtime entry point for posting rules. Everything it posts comes
-- from the active release the step was decided under and from the stored
-- document: the caller names only the release, the type, the step (NULL for
-- a write that is not a step) and the record, and on a post or reverse step
-- the record must have taken exactly that step in this transaction.
-- Returns NULL when no rule of the release posts the type or its lines.
CREATE FUNCTION platform.posting_rule_step(released uuid, entity text, transition text, record uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  rule jsonb; step text; storage jsonb; header jsonb; child jsonb; rel jsonb; doc record;
  held platform.ledger_entries; ordinal bigint; period platform.ledger_companies; today date; day date;
  minor smallint; leg jsonb; row_data jsonb; rows_data jsonb; amount numeric; units bigint; net bigint := 0;
  total bigint; planned jsonb := '[]'; texts text[] := '{}'; accounts jsonb := '{}'; account uuid;
  member jsonb; member_sql text; where_text text; lines_text text; request_key text; entry uuid;
  shapes text[] := '{}'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- Review L3: a request decided under an ended or replaced release never posts.
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT r INTO rule FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}', '[]')) r
    WHERE r->>'sourceTypeId' = entity OR r#>>'{lines,entityId}' = entity
    ORDER BY r->>'sourceTypeId' = entity DESC LIMIT 1;
  IF rule IS NULL THEN RETURN NULL; END IF;
  step := CASE WHEN rule->>'sourceTypeId' IS DISTINCT FROM entity THEN 'edit'
    WHEN rule#>>'{post,transitionId}' = transition THEN 'post'
    WHEN rule#>>'{reverse,transitionId}' = transition THEN 'reverse' ELSE 'edit' END;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  IF rule->>'sourceTypeId' IS DISTINCT FROM entity THEN
    -- A line of a ruled document: the guard runs for its parent.
    SELECT r INTO rel FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = rule#>>'{lines,relationId}' AND r->>'ownership' = 'parentScopedChild'
        AND r->>'targetEntityId' = rule->>'sourceTypeId' AND r->>'sourceEntityId' = entity;
    SELECT c INTO child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId' = entity AND c ? 'legalEntity';
    IF rel IS NULL OR child IS NULL THEN RAISE EXCEPTION 'postingRule.bindingUnavailable'; END IF;
    EXECUTE format('SELECT l.%I FROM north_star_module.%I l WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.record_id=$3',
      rel#>>'{relationColumn,physicalName}', child->>'physicalTableName') INTO record USING t, e, record;
    IF record IS NULL THEN RETURN jsonb_build_object('status', 'open'); END IF;
    entity := rule->>'sourceTypeId'; END IF;
  SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  IF header IS NULL THEN RAISE EXCEPTION 'postingRule.bindingUnavailable'; END IF;
  IF step = 'edit' THEN
    -- The guard reads the stored document under a share lock (a line writer's
    -- lock; the document's own writer already holds the row).
    EXECUTE format('SELECT legal_entity_id AS company, revision, h.%I::text AS state, h.%I AS day, h.%I::text AS currency,'
      ' archived_at IS NOT NULL AS archived FROM north_star_module.%I h'
      ' WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
      north_star_internal.ledger_bound_column(header, rule->>'stateFieldId'),
      north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'),
      north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
      header->>'physicalTableName') INTO doc USING t, e, record;
    IF doc.company IS NULL THEN RETURN jsonb_build_object('status', 'open'); END IF;
  ELSE
  -- The record took this step in this transaction (it wrote the row, so it holds its lock).
  EXECUTE format('SELECT legal_entity_id AS company, revision, h.%I::text AS state, h.%I AS day, h.%I::text AS currency'
    ' FROM north_star_module.%I h WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL'
    ' AND xmin = pg_current_xact_id()::xid FOR NO KEY UPDATE',
    north_star_internal.ledger_bound_column(header, rule->>'stateFieldId'),
    north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'),
    north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
    header->>'physicalTableName') INTO doc USING t, e, record;
  IF doc.company IS NULL OR doc.state IS DISTINCT FROM rule#>>ARRAY[step,'toStateId'] THEN
    RAISE EXCEPTION 'postingRule.recordChanged'; END IF; END IF;
  -- What the rule holds for the document: its last entry, by ordinal.
  held := north_star_internal.posting_rule_last_entry(doc.company, entity, record, rule->>'ruleId');
  ordinal := coalesce(held.source_line_set_version, 0) + 1;
  IF step = 'edit' THEN
    -- Orchestrator ruling 2: nothing to guard unless the rule holds an
    -- un-mirrored entry for the record; then only its reverse step takes it
    -- out of the posted state, and no archive does.
    IF held.entry_id IS NULL OR held.reason_code <> 'postingRule.post' THEN
      RETURN jsonb_build_object('status', 'open'); END IF;
    IF doc.archived OR (transition IS NOT NULL AND doc.state IS DISTINCT FROM rule#>>'{post,toStateId}') THEN
      RAISE EXCEPTION 'postingRule.leftPosted'; END IF; END IF;
  PERFORM north_star_internal.ledger_provision_company(doc.company);
  SELECT * INTO STRICT period FROM platform.ledger_companies p
    WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, doc.company) FOR SHARE;
  today := north_star_internal.ledger_business_day(doc.company, clock_timestamp());
  IF step = 'reverse' THEN
    IF held.entry_id IS NULL OR held.reason_code <> 'postingRule.post' THEN
      RETURN jsonb_build_object('status', 'nothing'); END IF;
    -- Owner ruling 2 (corrected): dated as the original; the writer refuses it
    -- while that period is closed; never moved.
    day := held.accounting_date;
    lines_text := north_star_internal.posting_rule_entry_text(held.entry_id, true);
    request_key := north_star_internal.posting_rule_key(ARRAY[doc.company::text, entity, record::text, rule->>'ruleId',
      rule->>'version', step, ordinal::text, to_char(day, 'YYYY-MM-DD'), held.currency_code], lines_text);
    entry := north_star_internal.ledger_write_entry(released, doc.company, 'posting',
      jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), held.currency_code, NULL,
      jsonb_build_object('sourceTypeId', entity, 'recordId', record, 'sourceHeaderRevision', doc.revision,
        'sourceLineSetVersion', ordinal, 'ruleId', rule->>'ruleId', 'ruleVersion', (rule->>'version')::integer,
        'reasonCode', 'postingRule.reverse', 'requestKey', request_key, 'stepId', transition,
        'originalEntryId', held.entry_id), held.entry_id);
    RETURN jsonb_build_object('status', 'posted', 'entryId', entry, 'requestKey', request_key, 'ordinal', ordinal,
      'date', to_char(day, 'YYYY-MM-DD')); END IF;
  -- An ended rule's post step no longer posts (its reverse step still mirrors).
  IF step = 'post' AND (rule->>'retired')::boolean THEN RETURN jsonb_build_object('status', 'ended'); END IF;
  -- The guard plans as the post step does; anything it cannot plan is a change.
  <<plan>> BEGIN
  IF doc.day IS NULL THEN RAISE EXCEPTION 'postingRule.dateMissing'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF rule->'lines' <> 'null'::jsonb THEN
    SELECT r INTO rel FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = rule#>>'{lines,relationId}' AND r->>'ownership' = 'parentScopedChild'
        AND r->>'targetEntityId' = entity AND r->>'sourceEntityId' = rule#>>'{lines,entityId}';
    SELECT c INTO child FROM jsonb_array_elements(storage->'entities') c
      WHERE c->>'entityId' = rule#>>'{lines,entityId}' AND c ? 'legalEntity';
    IF rel IS NULL OR child IS NULL THEN RAISE EXCEPTION 'postingRule.bindingUnavailable'; END IF; END IF;
  -- The legs in rule order, the balance leg last; a per-line leg in line record order
  -- (the planner's journal order).
  FOR leg IN SELECT value FROM jsonb_array_elements(rule->'legs') WITH ORDINALITY x(value, n)
      ORDER BY (value#>>'{amount,kind}') = 'balance', n LOOP
    member_sql := 'NULL';
    IF leg->'dimension' <> 'null'::jsonb THEN
      SELECT format('%s.%I::text', CASE WHEN leg->>'scope' = 'line' THEN 'l' ELSE 'h' END, r#>>'{relationColumn,physicalName}')
        INTO member_sql FROM jsonb_array_elements(storage->'relations') r
        WHERE r->>'relationId' = leg#>>'{dimension,relationId}';
      IF member_sql IS NULL THEN RAISE EXCEPTION 'postingRule.bindingUnavailable'; END IF; END IF;
    IF leg#>>'{amount,kind}' = 'balance' THEN
      units := CASE leg->>'side' WHEN 'D' THEN -net ELSE net END;
      IF units < 0 THEN RAISE EXCEPTION 'postingRule.negativeAmount: %', leg->>'legId'; END IF;
      EXECUTE format('SELECT jsonb_build_array(jsonb_build_object(''id'', NULL, ''amount'', %s, ''member'', %s))'
        ' FROM north_star_module.%I h WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4',
        units::text, member_sql, header->>'physicalTableName') INTO rows_data USING t, e, record, doc.company;
    ELSIF leg->>'scope' = 'line' OR leg#>>'{amount,kind}' = 'lineSum' THEN
      EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''id'', l.record_id::text, ''amount'', l.%I::numeric,'
        ' ''member'', %s) ORDER BY l.record_id::text COLLATE "C"), ''[]'') FROM north_star_module.%I l'
        ' WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.%I=$3 AND l.legal_entity_id=$4 AND l.archived_at IS NULL',
        north_star_internal.ledger_bound_column(child, leg#>>'{amount,fieldId}'),
        CASE WHEN leg->>'scope' = 'line' THEN member_sql ELSE 'NULL' END,
        child->>'physicalTableName', rel#>>'{relationColumn,physicalName}') INTO rows_data USING t, e, record, doc.company;
      IF leg#>>'{amount,kind}' = 'lineSum' THEN
        total := 0;
        FOR row_data IN SELECT value FROM jsonb_array_elements(rows_data) LOOP
          amount := (row_data->>'amount')::numeric;
          IF amount IS NULL THEN RAISE EXCEPTION 'postingRule.amountMissing: %', leg->>'legId'; END IF;
          IF amount < 0 THEN RAISE EXCEPTION 'postingRule.negativeAmount: %', leg->>'legId'; END IF;
          IF amount <> trunc(amount, minor) THEN RAISE EXCEPTION 'postingRule.fractionalMinorUnit: %', leg->>'legId'; END IF;
          total := total + (amount * (10::numeric ^ minor))::bigint; END LOOP;
        EXECUTE format('SELECT jsonb_build_array(jsonb_build_object(''id'', NULL, ''amount'', %s, ''member'', %s))'
          ' FROM north_star_module.%I h WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4',
          total::text, member_sql, header->>'physicalTableName') INTO rows_data USING t, e, record, doc.company; END IF;
    ELSE
      EXECUTE format('SELECT jsonb_build_array(jsonb_build_object(''id'', NULL, ''amount'', h.%I::numeric, ''member'', %s))'
        ' FROM north_star_module.%I h WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4',
        north_star_internal.ledger_bound_column(header, leg#>>'{amount,fieldId}'), member_sql,
        header->>'physicalTableName') INTO rows_data USING t, e, record, doc.company; END IF;
    FOR row_data IN SELECT value FROM jsonb_array_elements(rows_data) LOOP
      amount := (row_data->>'amount')::numeric;
      IF leg#>>'{amount,kind}' IN ('balance','lineSum') THEN units := amount::bigint;
      ELSE
        -- Owner ruling 3: a negative amount refuses with its leg, never flips side.
        IF amount IS NULL THEN RAISE EXCEPTION 'postingRule.amountMissing: %', leg->>'legId'; END IF;
        IF amount < 0 THEN RAISE EXCEPTION 'postingRule.negativeAmount: %', leg->>'legId'; END IF;
        IF amount <> trunc(amount, minor) THEN RAISE EXCEPTION 'postingRule.fractionalMinorUnit: %', leg->>'legId'; END IF;
        units := (amount * (10::numeric ^ minor))::bigint; END IF;
      net := net + CASE leg->>'side' WHEN 'D' THEN units ELSE -units END;
      CONTINUE WHEN units = 0;
      member := CASE WHEN row_data->>'member' IS NULL THEN NULL ELSE jsonb_build_object('dimensionId',
        leg#>>'{dimension,dimensionId}', 'entityId', leg#>>'{dimension,entityId}', 'recordId', row_data->>'member') END;
      shapes := shapes || concat_ws('|', leg->>'roleId', leg->>'side', units::text,
        coalesce(concat_ws(':', member->>'dimensionId', member->>'entityId', member->>'recordId'), ''));
      CONTINUE WHEN step = 'edit';
      -- Only the company's explicit designation, the currency's first; never a default account.
      IF NOT accounts ? (leg->>'roleId') THEN
        account := NULL;
        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, doc.company, leg->>'roleId')
            AND b.qualifier IS NULL AND (b.currency_code = doc.currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1;
        IF account IS NULL THEN RAISE EXCEPTION 'postingRule.roleUnmapped: %', leg->>'roleId'; END IF;
        accounts := accounts || jsonb_build_object(leg->>'roleId', account); END IF;
      account := (accounts->>(leg->>'roleId'))::uuid;
      planned := planned || jsonb_build_array(jsonb_build_object('accountId', account, 'roleId', leg->>'roleId',
          'side', leg->>'side', 'amount', units, 'expectedRoleId', leg->>'roleId')
        || CASE WHEN member IS NULL THEN '{}'::jsonb WHEN member->>'dimensionId' = 'costObject'
             THEN jsonb_build_object('costObject', member) ELSE jsonb_build_object('dimensions', jsonb_build_array(member)) END);
      texts := texts || concat_ws('|', leg->>'roleId', account::text, leg->>'side', units::text,
        coalesce(concat_ws(':', member->>'dimensionId', member->>'entityId', member->>'recordId'), '')); END LOOP; END LOOP;
  IF net <> 0 THEN RAISE EXCEPTION 'postingRule.unbalanced'; END IF;
  EXCEPTION WHEN OTHERS THEN
    IF step = 'edit' THEN RAISE EXCEPTION 'postingRule.recordPosted'; END IF;
    RAISE; END plan;
  IF step = 'edit' THEN
    -- Orchestrator ruling 2 (review L1, D2/D4 on the first press): a write
    -- that changes what the rule posts (date, currency, any amount, line or
    -- member it reads) is refused until the reverse step runs.
    IF held.currency_code IS DISTINCT FROM doc.currency OR held.accounting_date IS DISTINCT FROM doc.day
        OR array_to_string(shapes, E'\n') IS DISTINCT FROM (SELECT coalesce(string_agg(concat_ws('|', l.role_id, l.side,
          l.amount::text, coalesce((SELECT string_agg(concat_ws(':', m->>'dimensionId', m->>'entityId', m->>'recordId'), ','
            ORDER BY i) FROM jsonb_array_elements(s.members) WITH ORDINALITY x(m, i)), '')), E'\n' ORDER BY l.line_number), '')
          FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id, s.environment_id,
            s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
          WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, held.entry_id)) THEN
      RAISE EXCEPTION 'postingRule.recordPosted'; END IF;
    RETURN jsonb_build_object('status', 'unchanged', 'entryId', held.entry_id); END IF;
  lines_text := array_to_string(texts, E'\n');
  IF held.entry_id IS NOT NULL AND held.reason_code = 'postingRule.post' THEN
    -- Posted and not yet mirrored: the same content again is a replay; any
    -- other must be reversed first, never left behind (review D4).
    IF held.currency_code IS DISTINCT FROM doc.currency THEN RAISE EXCEPTION 'postingRule.currencyChanged'; END IF;
    IF held.accounting_date IS DISTINCT FROM doc.day THEN RAISE EXCEPTION 'postingRule.dateChanged'; END IF;
    IF north_star_internal.posting_rule_entry_text(held.entry_id, false) IS DISTINCT FROM lines_text THEN
      RAISE EXCEPTION 'postingRule.alreadyPosted'; END IF;
    RETURN jsonb_build_object('status', 'unchanged', 'entryId', held.entry_id); END IF;
  IF jsonb_array_length(planned) = 0 THEN RETURN jsonb_build_object('status', 'nothing'); END IF;
  IF doc.day > today THEN RAISE EXCEPTION 'postingRule.forwardDate'; END IF;
  day := doc.day;
  request_key := north_star_internal.posting_rule_key(ARRAY[doc.company::text, entity, record::text, rule->>'ruleId',
    rule->>'version', step, ordinal::text, to_char(day, 'YYYY-MM-DD'), doc.currency], lines_text);
  entry := north_star_internal.ledger_write_entry(released, doc.company, 'posting',
    jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), doc.currency, planned,
    jsonb_build_object('sourceTypeId', entity, 'recordId', record, 'sourceHeaderRevision', doc.revision,
      'sourceLineSetVersion', ordinal, 'ruleId', rule->>'ruleId', 'ruleVersion', (rule->>'version')::integer,
      'reasonCode', 'postingRule.post', 'requestKey', request_key, 'stepId', transition), NULL);
  RETURN jsonb_build_object('status', 'posted', 'entryId', entry, 'requestKey', request_key, 'ordinal', ordinal,
    'date', to_char(day, 'YYYY-MM-DD')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_entry_text(uuid,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_key(text[],text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.posting_rule_step(uuid,text,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_last_entry(uuid,text,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_holds(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.posting_rule_holds(uuid,text,uuid,text) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.posting_rule_step(uuid,text,text,uuid) TO north_star_runtime;
