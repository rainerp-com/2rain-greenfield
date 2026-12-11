-- INV-BOOKS-RECEIVE (INV-VALUATION P3 = X22 lane 1; the INV-VALUATION design note §2.3 on
-- packet/INV-VALUATION-DESIGN, design read amendments 2, 12-14; BILL-CLAIM amendment 3). In an enrolled company a confirmed goods receipt freezes its
-- actual cost on the receipt facts and books Dr inventory asset / Cr receipt clearing (GRNI) in the
-- stock transaction, through the one ledger_write_entry call per transaction. ledger_write_entry is
-- replaced once, only to compute its digest with ledger_entry_digest; ledger_claimed_origins
-- becomes real for stock origins.
-- Unknown cost and mixed currencies refuse (X22 A12, amendment 12). A closed ledger day or an
-- inactive designated account commits stock and holds the journal (X22 Q2); a held receipt is
-- released once by stock_release_hold. A full reversal mirrors the stored entry penny for penny.

-- Outcomes: the one decision per stock transaction, now with money.
ALTER TABLE platform.stock_accounting_outcomes DROP CONSTRAINT stock_accounting_outcomes_disposition_check,
  ADD COLUMN currency_code text REFERENCES platform.ledger_currencies(currency_code),
  ADD COLUMN known_minor bigint, ADD COLUMN entry_id uuid, ADD COLUMN hold_reason text,
  ADD COLUMN mirror_of uuid, ADD COLUMN movement_ids uuid[],
  ADD CHECK (disposition IN ('neutralTransfer','posted','held','zeroValue')),
  ADD CHECK ((disposition='neutralTransfer')=(currency_code IS NULL) AND (currency_code IS NULL)=(known_minor IS NULL)
    AND (currency_code IS NULL)=(movement_ids IS NULL)),
  ADD CHECK ((disposition='posted')=(entry_id IS NOT NULL) AND (disposition='held')=(hold_reason IS NOT NULL)),
  ADD CHECK (hold_reason IN ('ledgerClosed','missingMap')),
  ADD CHECK ((disposition='zeroValue')=(known_minor=0)),
  ADD FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code),
  ADD FOREIGN KEY (tenant_id,environment_id,company_id,mirror_of) REFERENCES platform.stock_accounting_outcomes;
CREATE UNIQUE INDEX stock_outcome_one_entry ON platform.stock_accounting_outcomes (tenant_id,environment_id,entry_id)
  WHERE entry_id IS NOT NULL;
-- One full mirror per original receipt.
CREATE UNIQUE INDEX stock_outcome_one_mirror ON platform.stock_accounting_outcomes (tenant_id,environment_id,company_id,mirror_of)
  WHERE mirror_of IS NOT NULL;

-- A receipt fact in an enrolled company is valued; every other legacy effect stays quantity-only.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect='receipt' AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('shipment','adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- A held outcome is released once, on a confirmed open day. The original effective instant stays on the facts.
CREATE TABLE platform.stock_accounting_releases (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  currency_code text NOT NULL, entry_id uuid NOT NULL, accounting_instant timestamptz NOT NULL,
  released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,transaction_id),
  UNIQUE (tenant_id,environment_id,entry_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,transaction_id) REFERENCES platform.stock_accounting_outcomes,
  FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
-- What the supplier has yet to bill (BILL-CLAIM note 4.1, amendment 3): one clearing entitlement per
-- booked receipt movement, with the account, amount, quantity and source it was booked with; the clearing
-- line is original_line_number, its asset line the one before. A full mirror retires it in
-- stock_clearing_retirements at once, even while the mirror's journal is held. GRNI on the ledger equals
-- the booked entitlements less the booked retirements (X22 A7). BILL-CLAIM settles bill lines against these.
CREATE TABLE platform.stock_clearing_entitlements (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, movement_id uuid NOT NULL,
  transaction_id uuid NOT NULL, original_entry_id uuid NOT NULL,
  original_line_number integer NOT NULL CHECK (original_line_number>=2 AND original_line_number%2=0),
  clearing_account_id uuid NOT NULL, currency_code text NOT NULL, amount_minor bigint NOT NULL CHECK (amount_minor>0),
  quantity numeric(38,18) NOT NULL CHECK (quantity>0), item_id uuid NOT NULL, base_unit_id text NOT NULL,
  source_entity_id text NOT NULL, source_record_id uuid NOT NULL, source_line_id uuid NOT NULL,
  created_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id),
  UNIQUE (tenant_id,environment_id,original_entry_id,original_line_number),
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts,
  FOREIGN KEY (tenant_id,environment_id,company_id,clearing_account_id) REFERENCES platform.ledger_origin_accounts,
  FOREIGN KEY (tenant_id,environment_id,original_entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
-- One retirement per entitlement, written by the full mirror that reverses its movement. The mirror's
-- entry is reversal_entry_id, or NULL while the mirror is held (its release row then names the entry).
CREATE TABLE platform.stock_clearing_retirements (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, movement_id uuid NOT NULL,
  reversal_movement_id uuid NOT NULL, transaction_id uuid NOT NULL, currency_code text NOT NULL, reversal_entry_id uuid,
  created_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id),
  UNIQUE (tenant_id,environment_id,company_id,reversal_movement_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.stock_clearing_entitlements,
  FOREIGN KEY (tenant_id,environment_id,company_id,reversal_movement_id) REFERENCES platform.inventory_movement_facts,
  FOREIGN KEY (tenant_id,environment_id,company_id,transaction_id) REFERENCES platform.stock_accounting_obligations,
  FOREIGN KEY (tenant_id,environment_id,reversal_entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
-- The stock adapter's claim on a designated account, valid only in the writing transaction.
CREATE TABLE platform.stock_books_claims (
  claimed_xact xid8 PRIMARY KEY DEFAULT pg_current_xact_id(),
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  release_id uuid NOT NULL, original_entry_id uuid, inputs_digest text NOT NULL CHECK (inputs_digest ~ '^[0-9a-f]{64}$'),
  FOREIGN KEY (tenant_id,environment_id,company_id,transaction_id) REFERENCES platform.stock_accounting_obligations
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['stock_accounting_releases','stock_clearing_entitlements','stock_clearing_retirements','stock_books_claims'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;

-- One arm per issuer (BILL-CLAIM 4.3): each issuer owns its claim table and its arm. BILL-CLAIM appends
-- `UNION ALL SELECT <these seven columns> FROM platform.bill_clearing_claims` without touching the writer.
CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims;
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.stock_rational_of(x numeric) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('n',div(n,g)::text,'d',div(d,g)::text) FROM (SELECT n,d,gcd(n,d) AS g FROM
    (SELECT trunc(x*d) AS n,d FROM (SELECT ('1'||repeat('0',scale(x)))::numeric AS d) s) f) r
$$;

-- The one inputs digest (BILL-CLAIM amendment 3), extracted from the writer's inline digest (0103) with its
-- `accepted` normalisation: line n, the stored account's kind role for a manual or opening entry, the
-- caller's role otherwise, a cost object only when the line carries one, and ME-3a's dimensions only when
-- the line carries them (0145's accepted normalisation; TRAIN-7 re-cut). The writer and every claim
-- issuer call it, so a claim's digest and the entry's digest cannot drift apart.
CREATE FUNCTION north_star_internal.ledger_entry_digest(company uuid,kind text,currency text,entry_day date,lines jsonb,provenance jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object('company',company,'kind',kind,'currency',currency,
    'accountingDate',to_char(entry_day,'YYYY-MM-DD'),
    'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('n',x.n,'accountId',(x.l->>'accountId')::uuid,
        'roleId',CASE WHEN kind IN ('manual','opening') THEN a.kind_role_id ELSE x.l->>'roleId' END,
        'qualifier',x.l->'qualifier','side',x.l->>'side','amount',(x.l->>'amount')::bigint) ||
        CASE WHEN x.l ? 'costObject' THEN jsonb_build_object('costObject',x.l->'costObject') ELSE '{}'::jsonb END ||
        CASE WHEN x.l ? 'dimensions' THEN jsonb_build_object('dimensions',x.l->'dimensions') ELSE '{}'::jsonb END ORDER BY x.n)
      FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,n) LEFT JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),company,(x.l->>'accountId')::uuid)),'[]'),
    'provenance',coalesce(provenance,'{}'))::text,'UTF8')),'hex')
$$;

-- The writer, latest body (0145, ME-3a: dimension sets and the 5-argument ledger_dimension_target_sql call)
-- copied (TRAIN-7 re-cut); the only change is that its digest is ledger_entry_digest.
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
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3: one writer call per transaction (see header).
  IF current_setting('north_star.ledger_entry_written', true) = 'yes' THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    IF lines IS NOT NULL OR kind <> 'posting' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number)
      INTO lines,original_sets FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode'='openItem.void' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual')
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
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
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
    IF kind IN ('manual','opening') THEN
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
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest);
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

-- (CREATE OR REPLACE keeps 0103's REVOKE on the writer.)

-- Books one stock decision: claim, one writer call, entitlements. Fresh legs come from stored components;
-- a mirror passes only the original entry and the writer copies its stored lines (its retirements are
-- written by stock_books_receive when the mirror is decided).
CREATE FUNCTION north_star_internal.stock_books_write(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; legs jsonb; prov jsonb; entry uuid; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  IF original IS NULL THEN
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',k.minor_delta::bigint)),
        (jsonb_build_object('accountId',b.clearing_account,'roleId','northstar.ledger:role.accrued_liability','side','C','amount',k.minor_delta::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,r,original,north_star_internal.ledger_entry_digest(c,'posting',cur,
      north_star_internal.ledger_business_day(c,instant),legs,prov));
  entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN original IS NULL THEN legs END,prov,original);
  -- GRNI entitlements: a fresh receipt opens one per booked movement, at its clearing line (asset line + 1).
  IF original IS NULL THEN
    INSERT INTO platform.stock_clearing_entitlements(tenant_id,environment_id,company_id,movement_id,transaction_id,
      original_entry_id,original_line_number,clearing_account_id,currency_code,amount_minor,quantity,item_id,base_unit_id,
      source_entity_id,source_record_id,source_line_id)
      SELECT t,e,c,m.movement_id,tx,entry,2*row_number() OVER (ORDER BY m.source_line_id),b.clearing_account,cur,
        k.minor_delta::bigint,m.quantity_delta,m.item_id,m.base_unit_id,m.source_entity_id,m.source_record_id,m.source_line_id
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0
        ORDER BY m.source_line_id; END IF;
  RETURN entry; END $$;

-- Decide and write the books for a valued receipt transaction whose facts are already inserted.
CREATE FUNCTION north_star_internal.stock_books_receive(a platform.inventory_legacy_grants,tx uuid,costs jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; image jsonb:=a.reviewed;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=(a.reviewed->>'revision')::bigint+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; scale smallint; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[]; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- Valued facts append in the frozen seven-key order (X9 rule, INVENTORY_DOCUMENT_COST_ORDER).
  IF EXISTS (SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(x.tenant_id,x.environment_id,x.company_id,x.item_id)
      AND m.basis_digest IS NOT NULL AND m.transaction_id<>tx
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (m.effective_at,m.recorded_at)>(x.effective_at,x.recorded_at))
    THEN RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
      AND reversal_of_movement_id IS NOT NULL) THEN
    SELECT min(v->>'currency'),count(DISTINCT v->>'currency') INTO cur,total FROM jsonb_each(costs) x(k,v);
    SELECT minor_unit INTO scale FROM platform.ledger_currencies WHERE currency_code=cur;
    IF total<>1 OR scale IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- One rounding per document and cur, half up on magnitude; residual cents by largest remainder, then line.
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,scale,floor_minor+CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(q),north_star_internal.stock_rational_of(u),north_star_internal.stock_rational_of(q*u)
      FROM (SELECT *,row_number() OVER (ORDER BY exact-floor_minor DESC,source_line_id) AS rank,
          round(sum(exact) OVER ())-sum(floor_minor) OVER () AS residual
        FROM (SELECT m.movement_id,m.source_line_id,m.quantity_delta AS q,(costs->m.movement_id::text->>'unitCost')::numeric AS u,
            m.quantity_delta*(costs->m.movement_id::text->>'unitCost')::numeric*('1'||repeat('0',scale))::numeric AS exact,
            trunc(m.quantity_delta*(costs->m.movement_id::text->>'unitCost')::numeric*('1'||repeat('0',scale))::numeric) AS floor_minor
          FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) lines) ranked;
  ELSE
    -- A full mirror of exactly one booked receipt: every original movement, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original)) THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF source.disposition IS NULL OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    IF EXISTS (SELECT FROM (SELECT o.movement_id,o.quantity_delta,o.disposition,o.effect FROM platform.inventory_movement_facts o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT m.reversal_of_movement_id,m.quantity_delta,m.item_id FROM platform.inventory_movement_facts m
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.reversal_of_movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta
          OR o.disposition<>'complete' OR o.effect<>'receipt')
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,
      jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),k.unit_cost,
      jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    -- X22 A8 (BILL-CLAIM amendment 3): the original entitlements FOR UPDATE, ascending, after the source
    -- entry and before closed-through, so a bill claiming them and this retirement serialize.
    PERFORM FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c)
      AND r.movement_id IN (SELECT m.reversal_of_movement_id FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      ORDER BY r.movement_id FOR UPDATE; END IF;
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (b.asset_account,b.clearing_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN original IS NULL THEN 'stock.receipt' ELSE 'stock.receiptMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,source.transaction_id,ids);
  -- A mirror retires every original entitlement now, booked or held, so no bill can claim reversed goods.
  IF source.transaction_id IS NOT NULL THEN
    INSERT INTO platform.stock_clearing_retirements(tenant_id,environment_id,company_id,movement_id,reversal_movement_id,
      transaction_id,currency_code,reversal_entry_id)
      SELECT t,e,c,r.movement_id,m.movement_id,tx,cur,entry FROM platform.inventory_movement_facts m
        JOIN platform.stock_clearing_entitlements r ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,m.reversal_of_movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) ORDER BY r.movement_id;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0
          AND NOT EXISTS (SELECT FROM platform.stock_clearing_retirements x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.reversal_movement_id)=(t,e,c,m.movement_id)))
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_check_fresh(c uuid,effect text,grant_key uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(b.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op ? 'stockBinding'
      AND north_star_internal.stock_route_permitted(b.release_id,op,c))) THEN
    IF effect IS DISTINCT FROM 'transfer' AND effect IS DISTINCT FROM 'receipt' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE ent->>'physicalTableName'=p.movement_table AND ent ? 'factStorage'
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND p.written_xact=pg_current_xact_id()
        AND ((m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND o.disposition='neutralTransfer')
          OR (m.effect='receipt' AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION platform.stock_finish_legacy(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; route jsonb; storage jsonb; ent jsonb; cols jsonb; row_image jsonb;
  header_table text; source_live boolean; image jsonb; line jsonb; source_key text; effect text; n integer:=0; enrolled boolean;
  valued boolean; costs jsonb:='{}'; movement uuid; line_table text; stored jsonb; cost_columns jsonb; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT op INTO route FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
      AND op->>'lifecycle'='active' AND op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      AND op#>>'{stockBinding,effect}'=image->>'effect' AND op#>>'{stockBinding,familyId}'=image->>'entity'
      AND op#>>'{effect,capability,targetId}'=current_setting('north_star.creation_action',true);
  IF route IS NULL OR NOT north_star_internal.stock_route_permitted(a.release_id,route,a.company_id) OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  effect:=route#>>'{stockBinding,effect}';
  PERFORM north_star_internal.stock_check_fresh(a.company_id,effect,g);
  SELECT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,a.company_id)) INTO enrolled;
  valued:=enrolled AND effect='receipt';
  -- Before any fact: an unknown cost or an unknown currency would produce a cost hold (X22 A12).
  IF valued AND EXISTS (SELECT FROM jsonb_each(image->'lines') x(k,v) WHERE v->>'reversal' IS NULL AND (v->>'costStatus' IS DISTINCT FROM 'known'
      OR v->>'unitCost' IS NULL OR (v->>'unitCost')::numeric<0
      OR NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=v->>'currency')))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=route#>>'{stockBinding,familyId}';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  IF valued THEN
    SELECT v->>'physicalTableName' INTO line_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=image->>'lineEntity';
    cost_columns:=image->'costColumns';
    IF line_table IS NULL OR jsonb_typeof(cost_columns) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'stockAccounting.costChanged'; END IF; END IF;
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',route#>>'{effect,capability,targetId}',g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=image->'lines'->source_key;
    IF line IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,
       row_image->>(cols->>'postingRole'),row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),
       (row_image->>(cols->>'quantityDelta'))::numeric,(row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,
       row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',
       line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,line->>'transactionLine',line->>'reversal')
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    movement:=(row_image->>'record_id')::uuid;
    IF valued AND line->>'reversal' IS NULL THEN
      -- The attested cost is the stored line's cost now: a confirmation re-used after a failed post re-reads it.
      EXECUTE format('SELECT to_jsonb(l) FROM north_star_module.%I l WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
        AND archived_at IS NULL',line_table) INTO stored USING t,e,(line->>'record')::uuid;
      IF stored IS NULL OR (stored->>(cost_columns->>'status')=cost_columns->>'known') IS NOT TRUE
        OR (stored->>(cost_columns->>'unitCost'))::numeric IS DISTINCT FROM (line->>'unitCost')::numeric
        OR stored->>(cost_columns->>'currency') IS DISTINCT FROM line->>'currency'
        THEN RAISE EXCEPTION 'stockAccounting.costChanged'; END IF;
      costs:=costs||jsonb_build_object(movement,jsonb_build_object('unitCost',line->>'unitCost','currency',line->>'currency')); END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,
      basis_digest,unvalued_quantity_delta)
    VALUES(t,e,a.company_id,movement,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,
      CASE WHEN effect<>'transfer' THEN effect WHEN (line->>'quantity')::numeric<0 THEN 'transferOut' ELSE 'transferIn' END,
      CASE WHEN valued THEN 'complete' ELSE 'quantityOnly' END,(line->>'item')::uuid,(line->>'location')::uuid,line->>'unit',(line->>'quantity')::numeric,
      (image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,
      CASE WHEN valued THEN encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex') END,
      CASE WHEN valued THEN '{"n":"0","d":"1"}'::jsonb END);
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF enrolled THEN
    IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,a.company_id)
      AND north_star_internal.ledger_business_day(a.company_id,(image->>'effectiveAt')::timestamptz)>=c.books_start)
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    IF valued THEN PERFORM north_star_internal.stock_books_receive(a,tx,costs); RETURN; END IF;
    IF effect<>'transfer' OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,a.company_id,tx)
      GROUP BY m.source_line_id,m.item_id,m.base_unit_id HAVING count(*)<>2 OR sum(m.quantity_delta)<>0
        OR count(DISTINCT m.location_id)<>2 OR count(m.reversal_of_movement_id)<>0)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.stock_accounting_obligations VALUES(t,e,a.company_id,tx);
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,a.company_id,tx,'neutralTransfer'); END IF; END $$;

-- Setup authority only, like enrolment: release one held receipt on a confirmed open accounting instant,
-- from its stored facts. The released operation with its own grant is owed (INV-VALUATION P6A).
CREATE FUNCTION north_star_internal.stock_release_hold(c uuid,tx uuid,at timestamptz) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  o platform.stock_accounting_outcomes; original uuid; r uuid; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- X22 A8/A13: the obligation, then the writer's closed-through row inside ledger_write_entry.
  PERFORM FROM platform.stock_accounting_obligations WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) FOR UPDATE;
  SELECT * INTO o FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx);
  IF o.disposition IS DISTINCT FROM 'held' OR EXISTS (SELECT FROM platform.stock_accounting_releases
      WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)) THEN RAISE EXCEPTION 'stockAccounting.notHeld'; END IF;
  -- No journal dated before the goods arrived: the release day is the receipt's business day or later.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      AND north_star_internal.ledger_business_day(c,at)<north_star_internal.ledger_business_day(c,m.effective_at))
    THEN RAISE EXCEPTION 'stockAccounting.releaseBeforeReceipt'; END IF;
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF o.mirror_of IS NOT NULL THEN
    SELECT coalesce(s.entry_id,x.entry_id) INTO original FROM platform.stock_accounting_outcomes s
      LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.transaction_id)=(t,e,c,o.mirror_of);
    IF original IS NULL THEN RAISE EXCEPTION 'stockAccounting.notHeld'; END IF;
    -- X22 A8: the retired entitlements FOR UPDATE, ascending, before the writer's closed-through row.
    PERFORM FROM platform.stock_clearing_entitlements q JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx) ORDER BY q.movement_id FOR UPDATE OF q; END IF;
  entry:=north_star_internal.stock_books_write(r,c,tx,o.currency_code,at,original,'stock.release',1);
  INSERT INTO platform.stock_accounting_releases(tenant_id,environment_id,company_id,transaction_id,currency_code,entry_id,accounting_instant)
    VALUES(t,e,c,tx,o.currency_code,entry,at);
  RETURN entry; END $$;

-- The independent check (X22 "Proving stock and books agree", I4 as X22:108). Facts and components
-- only on one side; every inventory-asset and designated clearing account on the other.
CREATE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT k.currency AS code,m.movement_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM wrong w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $$;

-- D9 / amendment 14: an enrolled company keeps negativeStock reject. Both sides take the cutover lock
-- before they read the other, so enrolment and a policy change cannot pass each other.
CREATE FUNCTION north_star_internal.stock_negative_policy() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME='stock_accounting_companies' THEN
    IF EXISTS (SELECT FROM platform.inventory_posting_configurations p WHERE (p.tenant_id,p.environment_id,p.legal_entity_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id) AND p.negative_stock<>'reject')
      THEN RAISE EXCEPTION 'stockAccounting.negativePolicy'; END IF;
  ELSIF NEW.negative_stock<>'reject' THEN
    PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id));
    IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id)) THEN RAISE EXCEPTION 'stockAccounting.negativePolicy'; END IF; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER stock_negative_policy BEFORE INSERT ON platform.stock_accounting_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_negative_policy();
CREATE TRIGGER stock_negative_policy BEFORE INSERT OR UPDATE ON platform.inventory_posting_configurations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_negative_policy();

REVOKE ALL ON FUNCTION north_star_internal.stock_rational_of(numeric),
  north_star_internal.ledger_entry_digest(uuid,text,text,date,jsonb,jsonb),
  north_star_internal.stock_books_write(uuid,uuid,uuid,text,timestamptz,uuid,text,bigint),
  north_star_internal.stock_books_receive(platform.inventory_legacy_grants,uuid,jsonb),
  north_star_internal.stock_release_hold(uuid,uuid,timestamptz),north_star_internal.stock_books_reconcile(uuid),
  north_star_internal.stock_negative_policy() FROM PUBLIC;
