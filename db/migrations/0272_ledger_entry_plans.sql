-- LEDGER-ENTRIES-1 (ADR-0093 section 6, R4, amended 2026-12-23): more than one journal
-- entry in one transaction, where the locks of ALL its entries were taken first.
--
-- Entry 1 keeps the company's counter to commit; entry 2 then waited for rows of somebody
-- who waits for that counter. Cure: one plan per transaction takes, before the first entry
-- and for all entries together, every lock that precedes the counter and that another
-- posting may hold, in this order: number series; item rows; stock period rows; the books
-- rows (platform.ledger_companies) of all companies. Rows ascending by ID and FOR NO KEY
-- UPDATE: with FOR SHARE two plans would each hold a share and wait for the other. Every
-- writer of an entry, Close, books start, the chart, the map, stock setup and freight take
-- the books row before a balance, a dimension set or the counter, which only
-- ledger_write_entry writes, and nobody holds an account or the map exclusively without
-- it: behind the books row none of them can be held by anybody else. The records and the
-- stock identity keys stand before the plan, taken by the caller (step-locks.ts, in the
-- order of 0056). The release pointer and the policy epoch are not in it: whoever changes
-- one waits for no books row.
--
-- 1. north_star_internal.ledger_entry_plans: what this transaction locked, written by
--    platform.ledger_plan_entries alone, in the call that locks. No role reads or writes it.
-- 2. platform.ledger_plan_entries: takes the locks. EXECUTE for the runtime login; it gives
--    no right: each entry still needs its own grant, review and checks. It counts entries,
--    not steps: a slip writes one only where the company keeps its stock in the books. With
--    fewer than two it locks nothing. It waits at most four seconds for a lock.
-- 3. north_star_internal.ledger_entry_planned: null without a plan; else whether the entry
--    is of a kind whose rows are known and has all of them in the plan, read from stored
--    rows and not from the caller.
-- 4. ledger_write_entry (0210's body, unchanged but for the tripwire and one variable).

CREATE TABLE north_star_internal.ledger_entry_plans (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  planned_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  began_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  items uuid[] NOT NULL,
  sequences text[] NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, planned_xact),
  FOREIGN KEY (tenant_id, environment_id, company_id)
    REFERENCES platform.ledger_companies (tenant_id, environment_id, company_id)
);
COMMENT ON TABLE north_star_internal.ledger_entry_plans IS
  'LEDGER-ENTRIES-1: the locks one transaction took for all its journal entries, per company.';
ALTER TABLE north_star_internal.ledger_entry_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.ledger_entry_plans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON north_star_internal.ledger_entry_plans FROM PUBLIC;

-- `plan`: one object a company: {"companyId": uuid, "slips": n, "items": [uuid],
-- "invoices": n, "sequences": [text]}. Items: of the slips, and those a new record names.
CREATE FUNCTION platform.ledger_plan_entries(released uuid, plan jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; item_table text; period_table text; series text; held uuid[]; wanted uuid[]; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL OR released IS NULL OR jsonb_typeof(plan) IS DISTINCT FROM 'array'
     OR jsonb_array_length(plan) = 0
     OR EXISTS (SELECT FROM jsonb_array_elements(plan) p WHERE jsonb_typeof(p) <> 'object'
          OR p - ARRAY['companyId','slips','items','invoices','sequences'] <> '{}' OR p->>'companyId' IS NULL
          OR jsonb_typeof(p->'items') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'sequences') IS DISTINCT FROM 'array'
          OR jsonb_typeof(p->'slips') IS DISTINCT FROM 'number' OR jsonb_typeof(p->'invoices') IS DISTINCT FROM 'number')
     OR (SELECT count(*) <> count(DISTINCT (p->>'companyId')::uuid) FROM jsonb_array_elements(plan) p) THEN
    RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
  -- Enrolled in between: the slip then writes an entry nobody planned, which is refused.
  IF (SELECT sum((p->>'invoices')::integer + CASE WHEN EXISTS (SELECT FROM platform.stock_accounting_companies b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, (p->>'companyId')::uuid)) THEN (p->>'slips')::integer ELSE 0 END)
      FROM jsonb_array_elements(plan) p) < 2 THEN RETURN; END IF;
  -- Asked again for what is held already (the list opens itself, then its action): nothing to do.
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(plan) p WHERE NOT EXISTS (
      SELECT FROM north_star_internal.ledger_entry_plans s
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.planned_xact) = (t, e, (p->>'companyId')::uuid, pg_current_xact_id())
          AND s.began_at = transaction_timestamp()
          AND s.items @> ARRAY(SELECT i::uuid FROM jsonb_array_elements_text(p->'items') i)
          AND s.sequences @> ARRAY(SELECT q FROM jsonb_array_elements_text(p->'sequences') q))) THEN RETURN; END IF;
  -- A plan after an entry, or a second and wider one, would take locks out of order.
  -- The counter's own row says that an entry was written, also when the setting was cleared.
  IF coalesce(current_setting('north_star.ledger_entry_written', true), '') <> '' OR EXISTS (
      SELECT FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) = (t, e, pg_current_xact_id()))
      OR EXISTS (SELECT FROM platform.ledger_entry_counters n WHERE (n.tenant_id, n.environment_id) = (t, e)
        AND n.last_number > 0 AND n.xmin = pg_current_xact_id()::xid) THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  -- The key Issue by hand takes for a series (issue-locks.ts), sorted as there.
  FOR series IN SELECT DISTINCT 'northstar.openitem:number:' || t || ':' || e || ':' || (p->>'companyId')::uuid || ':' || q
      FROM jsonb_array_elements(plan) p, jsonb_array_elements_text(p->'sequences') q ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(series, 0)); END LOOP;
  wanted := ARRAY(SELECT DISTINCT i::uuid FROM jsonb_array_elements(plan) p, jsonb_array_elements_text(p->'items') i);
  IF cardinality(wanted) > 0 THEN
    storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
    SELECT i->>'physicalTableName' INTO item_table FROM jsonb_array_elements(storage->'entities') f
      JOIN jsonb_array_elements(storage->'entities') i ON i->>'entityId' = split_part(f->>'entityId', ':', 1) || ':entity.item'
      WHERE f ? 'factStorage';
    SELECT p->>'physicalTableName' INTO period_table FROM jsonb_array_elements(storage->'entities') p WHERE p ? 'periodLock';
    IF item_table IS NULL OR period_table IS NULL THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
    EXECUTE format('SELECT array_agg(i.record_id) FROM (SELECT record_id FROM north_star_module.%I'
      ' WHERE (tenant_id, environment_id) = ($1, $2) AND record_id = ANY($3) ORDER BY record_id FOR NO KEY UPDATE) i', item_table)
      INTO held USING t, e, wanted;
    -- Of EVERY planned company: a stock movement takes one key of the whole environment
    -- (0020), which a slip in another planned company would hold behind its period row.
    EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id) = ($1, $2)'
      ' AND legal_entity_id = ANY($3) AND archived_at IS NULL ORDER BY legal_entity_id FOR NO KEY UPDATE) p', period_table)
      USING t, e, ARRAY(SELECT (p->>'companyId')::uuid FROM jsonb_array_elements(plan) p); END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id) = (t, e)
    AND c.company_id IN (SELECT (p->>'companyId')::uuid FROM jsonb_array_elements(plan) p)
    ORDER BY c.company_id FOR NO KEY UPDATE;
  -- A company without books has no row to hold, and no entry is written for it.
  INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences)
    SELECT t, e, c.company_id, ARRAY(SELECT i::uuid FROM jsonb_array_elements_text(p->'items') i WHERE i::uuid = ANY(held)),
        ARRAY(SELECT q FROM jsonb_array_elements_text(p->'sequences') q)
      FROM jsonb_array_elements(plan) p JOIN platform.ledger_companies c
        ON (c.tenant_id, c.environment_id, c.company_id) = (t, e, (p->>'companyId')::uuid); END $$;

-- One entry against the plan of its own transaction. Only two kinds: another kind locks
-- more rows (a credit its invoice, a supplier bill its clearing rows), so a kind is added
-- here only together with its rows in ledger_plan_entries. A credit note and a receipt carry
-- the reason of Issue too: the debit of the receivable tells an invoice from them.
CREATE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN EXISTS (SELECT FROM north_star_internal.ledger_entry_plans p WHERE (p.tenant_id, p.environment_id, p.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND p.began_at = transaction_timestamp())
  THEN kind = 'posting' AND original IS NULL AND EXISTS (SELECT FROM north_star_internal.ledger_entry_plans s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.planned_xact) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, pg_current_xact_id())
      AND s.began_at = transaction_timestamp()
      AND CASE provenance->>'reasonCode'
        -- A slip at cost: each item its stock movements name.
        WHEN 'stock.shipment' THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid))
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)
              AND (m.effect <> 'issue' OR m.item_id <> ALL (s.items)))
        -- A customer's invoice: the series its number came from.
        WHEN 'openItem.issue' THEN EXISTS (SELECT FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid) AND n.sequence_id = ANY (s.sequences))
          AND EXISTS (SELECT FROM jsonb_array_elements(lines) l
            WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'D')
          AND NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable')
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END) END $$;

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
  reverses uuid; planned boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3. In a transaction with a plan every entry must be in it.
  -- Without one, one entry stands alone, as before.
  planned := north_star_internal.ledger_entry_planned(company, kind, lines, provenance, original_entry);
  IF NOT planned OR (planned IS NULL AND current_setting('north_star.ledger_entry_written', true) = 'yes') THEN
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

REVOKE ALL ON FUNCTION platform.ledger_plan_entries(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_entry_planned(uuid, text, jsonb, jsonb, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_plan_entries(uuid, jsonb) TO north_star_runtime;
