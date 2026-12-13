-- REVERSE-1 (design note GL-CLOSE-FX.md M-REVERSE, on packet/GL-CLOSE-FX-DESIGN @ 43255970e and not on
-- main; design read amendments 1-3, 15, 24, 25):
-- a confirmed manual journal may name a later reverse-on date; on that date the
-- worker posts the exact mirror of the original, once.
--
-- Authority. The person's attested grant posts the original (0102 apply) and is
-- bound to the draft's revision, which freezes the reverse-on date. The original's
-- transaction writes one obligation row (never a second entry: R4 holds). The
-- worker definer posts only from that row, and the writer refuses kind
-- `reversal` unless a not-yet-posted obligation for the same original and day
-- exists. "Once" lives in the journal: `reverses_entry_id` is unique.
--
-- Originals are kind `manual` only (accrual and fxRevaluation do not exist yet);
-- manual entries carry no control-account line, and the writer checks the mirror
-- the way it checks a manual entry. Nothing is attempted, locked or held before
-- its date. A reversal due on or before closed_through is held, never posted, and
-- retried once the closed date moves back below it. Any other named ledger refusal
-- holds the obligation with its reason and is retried after a backoff, so it posts
-- once its cause is fixed. Any other fault is transient: the obligation stays due
-- and is retried after a backoff, never held. One obligation never blocks the
-- others; platform.ledger_read_reversal_obligations shows every due and held row.
--
-- Refusal names differ from design section 8: a second reversal is the
-- unique-index violation ledger_entries_reversal_key (amendment 15: "once" lives
-- in the journal), and a non-manual original (opening included) is
-- ledger.reversalOriginalRefused (originals are manual only).
--
-- Kernel functions replaced here: north_star_internal.ledger_write_entry (0146),
-- north_star_internal.ledger_manual_plan (0145) + platform.ledger_manual_review (0102),
-- platform.ledger_apply_document_post (0102). TRAIN-10 writer order ME-3a -> ACCT-DOC-CORE
-- -> REVERSE-1: the writer is 0146's body (ME-3a dimensions, ledger_entry_digest) with
-- REVERSE-1's kind `reversal` changes; the plan is 0145's body (ME-3a dimension kinds)
-- with REVERSE-1's reverse-on read, refusals and digest suffix. Pre-tenant (ADR-0066): the new
-- column and kind on the append-only journal are a re-baseline, not a transition.

ALTER TABLE platform.ledger_entries ADD COLUMN reverses_entry_id uuid;
ALTER TABLE platform.ledger_entries DROP CONSTRAINT ledger_entries_entry_kind_check;
ALTER TABLE platform.ledger_entries ADD CONSTRAINT ledger_entries_entry_kind_check
  CHECK (entry_kind IN ('posting','recognition','repost','reclass','opening','manual','reversal'));
ALTER TABLE platform.ledger_entries DROP CONSTRAINT ledger_entries_kind_shape;
ALTER TABLE platform.ledger_entries ADD CONSTRAINT ledger_entries_kind_shape CHECK (
    (entry_kind IN ('posting','recognition') AND source_type_id IS NOT NULL AND record_id IS NOT NULL
      AND source_header_revision IS NOT NULL AND source_line_set_version IS NOT NULL
      AND rule_id IS NOT NULL AND rule_version IS NOT NULL
      AND operation_receipt_id IS NULL AND entry_ordinal IS NULL)
    OR (entry_kind IN ('repost','reclass','opening','manual')
      AND operation_receipt_id IS NOT NULL AND entry_ordinal IS NOT NULL)
    OR (entry_kind = 'reversal' AND operation_receipt_id IS NULL AND entry_ordinal IS NULL));
ALTER TABLE platform.ledger_entries ADD CONSTRAINT ledger_entries_reversal_shape
  CHECK ((entry_kind = 'reversal') = (reverses_entry_id IS NOT NULL));
ALTER TABLE platform.ledger_entries ADD CONSTRAINT ledger_entries_reverses_fkey
  FOREIGN KEY (tenant_id, environment_id, reverses_entry_id, company_id, currency_code)
  REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code);
-- At most one reversal per original, in the journal itself (amendment 15).
CREATE UNIQUE INDEX ledger_entries_reversal_key ON platform.ledger_entries
  (tenant_id, environment_id, company_id, reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;

CREATE TABLE platform.ledger_scheduled_reversals (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  original_entry_id uuid NOT NULL,
  currency_code text NOT NULL,
  reverse_on date NOT NULL CHECK (isfinite(reverse_on)),
  state text NOT NULL CHECK (state IN ('due','held','posted')),
  held_reason text CHECK (length(held_reason) <= 200),
  reversal_entry_id uuid,
  -- Failed attempts so far and the earliest next one (backoff); NULL = now.
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  retry_after timestamptz,
  -- Fix round 3: the last fault that was not a named ledger refusal, and when
  -- it happened, so a read shows why a due reversal is overdue.
  last_error text CHECK (length(last_error) <= 200),
  last_error_at timestamptz,
  CHECK ((last_error IS NULL) = (last_error_at IS NULL)),
  PRIMARY KEY (tenant_id, environment_id, company_id, original_entry_id),
  FOREIGN KEY (tenant_id, environment_id, original_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, reversal_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  CHECK ((state = 'posted') = (reversal_entry_id IS NOT NULL)),
  CHECK ((state = 'held') = (held_reason IS NOT NULL))
);
CREATE INDEX ledger_scheduled_reversals_due ON platform.ledger_scheduled_reversals
  (tenant_id, environment_id, reverse_on, company_id, original_entry_id) WHERE state <> 'posted';
ALTER TABLE platform.ledger_scheduled_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_scheduled_reversals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.ledger_scheduled_reversals FROM PUBLIC, north_star_runtime;

-- No hard delete; identity and date never change; a posted obligation is final.
CREATE FUNCTION north_star_internal.ledger_scheduled_reversal_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'DELETE' OR OLD.state = 'posted'
     OR (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.original_entry_id, NEW.currency_code, NEW.reverse_on)
        IS DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.company_id, OLD.original_entry_id, OLD.currency_code, OLD.reverse_on)
    THEN RAISE EXCEPTION 'ledger.appendOnly'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ledger_scheduled_reversals_guard BEFORE UPDATE OR DELETE ON platform.ledger_scheduled_reversals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_scheduled_reversal_guard();
CREATE TRIGGER ledger_scheduled_reversals_no_truncate BEFORE TRUNCATE ON platform.ledger_scheduled_reversals
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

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
    IF lines IS NOT NULL OR kind NOT IN ('posting','reversal') THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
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
  ELSIF provenance->>'reasonCode'='openItem.void' OR kind = 'reversal' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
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
      IF acct.control_subledger_id IS NOT NULL THEN RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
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

REVOKE ALL ON FUNCTION north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) FROM PUBLIC;

DROP FUNCTION platform.ledger_manual_review(uuid,text,uuid,uuid);
DROP FUNCTION north_star_internal.ledger_manual_plan(uuid,text,uuid,uuid,bigint,boolean);

CREATE FUNCTION north_star_internal.ledger_manual_plan(released uuid,operation text,company uuid,draft_id uuid,
  expected_revision bigint,reviewing boolean,OUT revision bigint,OUT state text,OUT currency text,OUT civil text,OUT lines jsonb,
  OUT rows jsonb,OUT posting_digest text,OUT reverse_on text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  b record; doc record; minor smallint; line jsonb; account uuid; side text; account_role text;
  bound jsonb := '[]'; dim jsonb; cost_link jsonb; source_read jsonb; target_expr text := 'NULL::uuid'; role_class text; member jsonb;
  catalog jsonb; dimension_catalog jsonb; storage jsonb; target_sql text; label text; labels jsonb; amount_text text;
  refusal text; target text; i integer;
  identity_col text; revision_col text; archived_col text; state_col text; parent_col text;
  reverse_expr text := 'NULL::text'; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released,operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header,b.binding#>>'{state,field}');
  parent_col := b.relation#>>'{relationColumn,physicalName}';
  lines := '[]'; rows := '[]';
  -- ME-3a: X21's one cost-object binding is the costObject kind of the same
  -- list; a v3 binding carries one to four kinds sorted by dimension ID.
  IF b.binding ? 'costObject' THEN
    bound := jsonb_build_array(jsonb_build_object('dimensionId','costObject') || (b.binding->'costObject'));
  ELSIF b.binding ? 'dimensions' THEN bound := b.binding->'dimensions'; END IF;
  -- REVERSE-1: an optional reverse-on date, read only when the binding declares it.
  IF b.binding#>>'{roles,reverseOn}' IS NOT NULL THEN
    reverse_expr := format('to_char(h.%I, ''YYYY-MM-DD'')',
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,reverseOn}')); END IF;
  IF reviewing THEN
    IF jsonb_array_length(bound) = 0 OR NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id,ptr.environment_id,ptr.release_id)=(tenant,environment,released))
      OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.journal_post','northstar.ledger:capability.journal')
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=operation
        AND north_star_internal.ledger_may(company,op->>'permissionId',b.header->>'entityId'))
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); END IF;
  IF jsonb_array_length(bound) > 0 THEN
    target_expr := 'jsonb_build_array(';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      SELECT r INTO STRICT cost_link FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=dim->>'relationId';
      SELECT v INTO source_read FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')#>CASE WHEN b.binding ? 'costObject' THEN '{ledgerCostObjects,sources}'::text[]
          ELSE '{ledgerDimensions,sources}'::text[] END) v WHERE v->>'operationId'=operation
          AND (b.binding ? 'costObject' OR v->>'dimensionId'=dim->>'dimensionId');
      IF NOT north_star_internal.ledger_may(company,source_read#>>'{read,permissionId}',source_read#>>'{read,resourceId}')
        THEN RAISE EXCEPTION '%', refusal; END IF;
      IF reviewing AND (NOT north_star_internal.ledger_may(company,source_read#>>'{headerRead,permissionId}',source_read#>>'{headerRead,resourceId}')
          OR NOT north_star_internal.ledger_may(company,source_read#>>'{lineRead,permissionId}',source_read#>>'{lineRead,resourceId}'))
        THEN RAISE EXCEPTION '%', refusal; END IF;
      bound := jsonb_set(bound, ARRAY[(i-1)::text], dim || jsonb_build_object('link', cost_link));
      target_expr := target_expr || CASE WHEN i > 1 THEN ',' ELSE '' END || format('%s.%I',
        CASE dim->>'scope' WHEN 'header' THEN 'h' ELSE 'l' END, cost_link#>>'{relationColumn,physicalName}'); END LOOP;
    target_expr := target_expr || ')'; END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, %17$s AS reverse_on, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I, ''targets'', %16$s) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
    ' WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.legal_entity_id = $4 AND l.%11$I = $3 AND l.%12$I IS NULL) AS lines'
    ' FROM north_star_module.%13$I h WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.legal_entity_id = $4'
    ' AND h.%14$I = $3 AND h.%15$I IS NULL',
    revision_col, state_col,
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,kind}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,currency}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,date}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,side}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'),
    b.line->>'physicalTableName', parent_col, b.line#>>'{archive,archivedAtColumn}',
    b.header->>'physicalTableName', identity_col, archived_col, target_expr, reverse_expr)
    INTO doc USING tenant, environment, draft_id, company;
  IF doc.state IS DISTINCT FROM b.binding#>>'{state,from}' THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF expected_revision IS NOT NULL AND doc.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF doc.kind = b.binding#>>'{options,opening}' THEN RAISE EXCEPTION 'ledger.openingNotYet'; END IF;
  IF doc.kind IS DISTINCT FROM b.binding#>>'{options,manual}' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF doc.reverse_on IS NOT NULL AND north_star_internal.ledger_civil_date(doc.reverse_on) <= north_star_internal.ledger_civil_date(doc.civil) THEN RAISE EXCEPTION 'ledger.reverseOnNotAfter'; END IF;
  -- Never silently: a reverse-on date posts only through a review card that names it
  -- (a cost-object or dimension binding has one; its digest covers the date).
  IF doc.reverse_on IS NOT NULL AND cost_link IS NULL THEN RAISE EXCEPTION 'ledger.reverseOnNeedsReview'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF jsonb_array_length(doc.lines) < 2 OR jsonb_array_length(doc.lines) > 200 THEN
    RAISE EXCEPTION 'ledger.lineCount'; END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(doc.lines) LOOP
    SELECT a.account_id,r.role_class,r.role_id INTO account,role_class,account_role FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, line->>'account');
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    side := CASE line->>'side' WHEN b.binding#>>'{options,debit}' THEN 'D'
      WHEN b.binding#>>'{options,credit}' THEN 'C' END;
    IF side IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    member := '{}'; labels := '[]';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      cost_link := dim->'link'; target := line->'targets'->>(i-1);
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      IF target IS NULL AND NOT (cost_link#>>'{relationColumn,nullable}')::boolean
        THEN RAISE EXCEPTION '%', refusal; END IF;
      label := CASE WHEN role_class IN ('income','expense') THEN 'Unassigned' ELSE '' END;
      IF target IS NOT NULL AND (dim->>'scope'='line' OR role_class IN ('income','expense')) THEN
        IF dim->>'dimensionId' = 'costObject' THEN
          member := member || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',cost_link->>'targetEntityId',
            'recordId',target));
        ELSE
          member := member || jsonb_build_object('dimensions',coalesce(member->'dimensions','[]') || jsonb_build_array(jsonb_build_object(
            'dimensionId',dim->>'dimensionId','entityId',cost_link->>'targetEntityId','recordId',target))); END IF;
        IF reviewing THEN
          IF role_class NOT IN ('income','expense') THEN
            RAISE EXCEPTION '%', CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectRole' ELSE 'ledger.dimensionRole' END; END IF;
          target_sql := CASE WHEN dim->>'dimensionId' = 'costObject'
            THEN north_star_internal.ledger_cost_target_sql(catalog,storage,company,cost_link->>'targetEntityId')
            ELSE north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,dim->>'dimensionId',
              cost_link->>'targetEntityId') END;
          IF target_sql IS NULL THEN RAISE EXCEPTION '%', refusal; END IF;
          EXECUTE target_sql INTO label USING tenant,environment,company,target::uuid;
          IF label IS NULL THEN RAISE EXCEPTION '%', refusal; END IF; END IF; END IF;
      labels := labels || to_jsonb(label); END LOOP;
    IF reviewing THEN
      amount_text := round((line->>'amount')::numeric,minor)::text;
      rows := rows || jsonb_build_array(jsonb_build_array(line->>'account',
        CASE side WHEN 'D' THEN amount_text ELSE '' END,CASE side WHEN 'C' THEN amount_text ELSE '' END) || labels); END IF;
    IF jsonb_array_length(bound) > 0 THEN member := member || jsonb_build_object('expectedRoleId',account_role); END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor)) || member); END LOOP;
  revision := doc.revision; state := doc.state; currency := doc.currency; civil := doc.civil; reverse_on := doc.reverse_on;
  -- Byte-identical for a draft without a reverse-on date.
  IF jsonb_array_length(bound) > 0 THEN
    posting_digest := encode(sha256(convert_to((jsonb_build_array(company,draft_id,revision,civil,currency,lines) ||
      CASE WHEN reverse_on IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(reverse_on) END)::text,'UTF8')),'hex'); END IF;
  RETURN; END $$;

CREATE FUNCTION platform.ledger_manual_review(released uuid,operation text,company uuid,draft_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('revision',p.revision,'currency',p.currency,'date',p.civil,'rows',p.rows,'postingDigest',p.posting_digest)
    || CASE WHEN p.reverse_on IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reverseOn',p.reverse_on) END
    FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,NULL,true) p
$$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_manual_plan(uuid,text,uuid,uuid,bigint,boolean),
  platform.ledger_manual_review(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_manual_review(uuid,text,uuid,uuid) TO north_star_runtime;

CREATE OR REPLACE FUNCTION platform.ledger_apply_document_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; invocation uuid; locked text; b record; company uuid; doc record; entry uuid; entry_no bigint; changed integer;
  violated text; state_col text; revision_col text; archived_col text; identity_col text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR (input ? 'arguments' AND jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  draft_id := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger',
    released, expected_fence, operation, request_key, input, channel);
  -- Lock 1 and 2: the pointer and the policy epoch.
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(tenant, environment);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header, b.binding#>>'{state,field}');
  -- Lock 3: the posted record's header. A line writer holds it FOR SHARE.
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND %I = $3 AND %I IS NULL FOR NO KEY UPDATE',
      b.header->>'physicalTableName', identity_col, archived_col)
    INTO company USING tenant, environment, draft_id;
  IF company IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- Lock 4: authority for the header's stored company, then its master row.
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT * INTO doc FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,(input->>'expectedRevision')::bigint,false);
  IF doc.posting_digest IS NOT NULL THEN
    IF input->'arguments' IS DISTINCT FROM jsonb_build_object('postingDigest',doc.posting_digest)
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  ELSIF input ? 'arguments' AND input->'arguments' <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<journal>> BEGIN
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', doc.civil),
      doc.currency, doc.lines, jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1,
        'sourceTypeId', b.header->>'entityId', 'recordId', draft_id, 'sourceHeaderRevision', doc.revision), NULL);
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
    IF violated = 'ledger_entries_document_key' THEN RAISE EXCEPTION 'ledger.documentPosted'; END IF;
    RAISE; END;
  -- REVERSE-1: the obligation is a row in the original's transaction, never a second entry.
  -- No closed-books check here: the plan refused reverse_on <= date, the writer refused
  -- date <= closed_through, and it holds the company row FOR SHARE (lock 3) until commit.
  IF doc.reverse_on IS NOT NULL THEN
    INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
        currency_code, reverse_on, state)
      VALUES (tenant, environment, company, entry, doc.currency, north_star_internal.ledger_civil_date(doc.reverse_on), 'due'); END IF;
  -- The state flip: exactly one row, pinned by record, company, revision,
  -- state and liveness.
  EXECUTE format('UPDATE north_star_module.%I SET %I = $5, %I = %I + 1 WHERE tenant_id = $1 AND environment_id = $2'
      ' AND legal_entity_id = $4 AND %I = $3 AND %I = $6 AND %I = $7 AND %I IS NULL',
      b.header->>'physicalTableName', state_col, revision_col, revision_col, identity_col, revision_col, state_col,
      archived_col)
    USING tenant, environment, draft_id, company, b.binding#>>'{state,to}', doc.revision, doc.state;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'ledger.documentChanged'; END IF;
  PERFORM north_star_internal.record_transitions(b.header->>'physicalTableName', identity_col,
    state_col, b.header->>'entityId', company, draft_id, doc.state, b.binding#>>'{state,to}');
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', doc.revision + 1, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'state', 'old', doc.state, 'new', b.binding#>>'{state,to}'),
      jsonb_build_object('fact', 'entryNumber', 'old', NULL, 'new', entry_no::text)) ||
      CASE WHEN doc.reverse_on IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('fact', 'reverseOn', 'old', NULL, 'new', doc.reverse_on)) END); END $$;


-- The worker's one entry point (D9: the reversal posts on its date without a
-- fresh confirm; the person confirmed it with the original). One call settles at
-- most one obligation in this tenant and environment, so each reversal is its own
-- transaction (R4). It takes no business input: nothing a caller passes can name
-- an original, a date or a line. Returns NULL when nothing is due.
--
-- Selection. The business day is looked up once per company that has an
-- obligation within two days of the UTC date (no zone and boundary reaches
-- further), never per row; a company whose lookup fails is skipped and reported,
-- nothing of it is held. Only an obligation already due is locked, FOR UPDATE
-- SKIP LOCKED: due rows first, then holds whose cause may be gone.
--
-- Outcome of the one attempt, in its own subtransaction. A named ledger refusal
-- holds the obligation with the reason: `ledger.closedBooks` is retried once the
-- closed date moves back below the reverse-on date; any other is retried after a
-- backoff and posts once a person has fixed its cause. Anything else is a
-- transient fault: the obligation stays due and is retried after a backoff.
-- A hold is reported once (`held`); a retry that meets the same refusal is
-- `stillHeld`. Backoff: 2^attempts minutes, at most six hours. A transient
-- fault is stored on the row (`last_error`, `last_error_at`) for the read.
--
-- Clock. Every instant the worker reads comes from ledger_reversal_clock(),
-- which only the database owner can replace (tests inject a clock with it, as
-- they inject faults); no caller of the worker can name a time.
CREATE FUNCTION north_star_internal.ledger_reversal_clock() RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT statement_timestamp() $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_reversal_clock() FROM PUBLIC;
CREATE FUNCTION platform.ledger_post_next_reversal() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  co uuid; days jsonb := '{}'; day_fault jsonb; due platform.ledger_scheduled_reversals; released uuid; entry uuid;
  refusal text; fault text; now_ timestamptz := north_star_internal.ledger_reversal_clock(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  SELECT p.release_id INTO released FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id) = (t, e);
  IF released IS NULL THEN RETURN NULL; END IF;
  FOR co IN SELECT DISTINCT r.company_id FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id, r.environment_id) = (t, e) AND r.state <> 'posted'
      ORDER BY r.company_id LOOP
    <<business_day>> BEGIN
      days := days || jsonb_build_object(co::text, north_star_internal.ledger_business_day(co, now_));
    EXCEPTION WHEN OTHERS THEN
      day_fault := coalesce(day_fault, jsonb_build_object('companyId', co, 'state', 'deferred',
        'reason', left('ledger.reversalDeferred: ' || SQLSTATE || ' ' || SQLERRM, 200))); END; END LOOP;
  SELECT r.* INTO due FROM platform.ledger_scheduled_reversals r
      JOIN platform.ledger_companies c USING (tenant_id, environment_id, company_id)
    WHERE (r.tenant_id, r.environment_id) = (t, e)
      AND r.reverse_on <= north_star_internal.ledger_civil_date(days->>(r.company_id::text))
      AND (r.retry_after IS NULL OR r.retry_after <= now_)
      AND (r.state = 'due' OR (r.state = 'held' AND (r.held_reason NOT LIKE 'ledger.closedBooks%'
        OR c.closed_through IS NULL OR r.reverse_on > c.closed_through)))
    ORDER BY r.state = 'held', r.reverse_on, r.company_id, r.original_entry_id
    LIMIT 1 FOR UPDATE OF r SKIP LOCKED;
  IF NOT FOUND THEN RETURN day_fault; END IF;
  <<mirror>> BEGIN
    entry := north_star_internal.ledger_write_entry(released, due.company_id, 'reversal',
      jsonb_build_object('civil', to_char(due.reverse_on, 'YYYY-MM-DD')), due.currency_code, NULL,
      jsonb_build_object('reversesEntryId', due.original_entry_id), due.original_entry_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'ledger.%' THEN refusal := left(SQLERRM, 200);
    ELSE fault := left('ledger.reversalDeferred: ' || SQLSTATE || ' ' || SQLERRM, 200); END IF; END;
  IF entry IS NOT NULL THEN
    UPDATE platform.ledger_scheduled_reversals SET state = 'posted', held_reason = NULL, retry_after = NULL,
        last_error = NULL, last_error_at = NULL, reversal_entry_id = entry
      WHERE (tenant_id, environment_id, company_id, original_entry_id) = (t, e, due.company_id, due.original_entry_id);
    RETURN jsonb_build_object('companyId', due.company_id, 'originalEntryId', due.original_entry_id,
      'state', 'posted', 'entryId', entry); END IF;
  UPDATE platform.ledger_scheduled_reversals SET attempts = attempts + 1,
      state = CASE WHEN refusal IS NULL THEN state ELSE 'held' END,
      held_reason = coalesce(refusal, held_reason),
      last_error = CASE WHEN fault IS NULL THEN last_error ELSE fault END,
      last_error_at = CASE WHEN fault IS NULL THEN last_error_at ELSE now_ END,
      retry_after = CASE WHEN refusal LIKE 'ledger.closedBooks%' THEN NULL
        ELSE now_ + least(interval '1 minute' * power(2, least(attempts, 9)), interval '6 hours') END
    WHERE (tenant_id, environment_id, company_id, original_entry_id) = (t, e, due.company_id, due.original_entry_id);
  RETURN jsonb_build_object('companyId', due.company_id, 'originalEntryId', due.original_entry_id,
    'state', CASE WHEN refusal IS NULL THEN 'deferred'
      WHEN due.state = 'held' AND due.held_reason = refusal THEN 'stillHeld' ELSE 'held' END,
    'reason', coalesce(refusal, fault)); END $$;
REVOKE ALL ON FUNCTION platform.ledger_post_next_reversal() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_scheduled_reversal_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_post_next_reversal() TO north_star_workflow_worker;

-- The person's read of reversals not yet posted: due ones and held ones with the
-- stored reason (a held reversal is never silent), and a due one's last transient
-- fault with its time (an overdue reversal says why). Same authority as the ledger reads.
CREATE FUNCTION platform.ledger_read_reversal_obligations(company uuid)
RETURNS TABLE (original_entry_id uuid, original_entry_number bigint, reverse_on date, state text, held_reason text,
  last_error text, last_error_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF;
  RETURN QUERY SELECT r.original_entry_id, x.entry_number, r.reverse_on, r.state, r.held_reason,
      r.last_error, r.last_error_at
    FROM platform.ledger_scheduled_reversals r JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id)
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company) AND r.state <> 'posted'
    ORDER BY r.reverse_on, x.entry_number; END $$;
REVOKE ALL ON FUNCTION platform.ledger_read_reversal_obligations(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_read_reversal_obligations(uuid) TO north_star_runtime;
