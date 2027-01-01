-- RULE-ACCOUNT-1 (docs/execution/packets/RULE-ACCOUNT-1.md). Provisional number.
-- One way of finding the account of a kind, for a paper and for a posting rule of a company:
--   the account that is named for the kind, the currency's own first;
--   else the only active account of the kind that takes this currency;
--   else none, with those there are to choose between. Never a guess between two.
-- Until now a rule read the named ones alone, and nothing in the application could name one, so no rule of a company
-- ever booked. ADR-0093 section 2 has a map of names so that an entry never lands where nobody chose; an only account
-- leaves nothing to choose.
-- A rule that stood in a design before this stays still until somebody who may change it says yes, and never books what
-- is dated before that day: its design has no `switchedOn` (posting-rule-schema.ts), and that it has none travels with it.
-- New: one table, posting_rule_switches, that no login reads or writes. Functions of the inside alone: ledger_account_for,
-- ledger_account_open, ledger_account_name_problem, ledger_company_currencies, posting_rule_awake, posting_rule_account,
-- posting_rule_switched (a trigger). One the application may call and which only reads: platform.ledger_account_name_read. No right, no login.
-- Changed in place: open_item_post_account_plan and ledger_apply_map_put, which asks ledger_account_name_problem.
-- Both posting_rule_step and posting_rule_worth_read are restated with the selected company and the same grantees.

-- `named`: whether somebody named it. `choices`: where none is named, the accounts that fit, by code; one of them is
-- the account, more are a question. A tax has no only account: its rate says which (`component`), so it is named or none.
CREATE FUNCTION north_star_internal.ledger_account_for(company uuid, kind text, component text, currency text)
RETURNS TABLE (account uuid, named boolean, choices uuid[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, kind)
      AND b.qualifier IS NOT DISTINCT FROM component
      AND (b.currency_code = currency OR b.currency_code IS NULL)
    ORDER BY b.currency_code NULLS LAST LIMIT 1;
  named := account IS NOT NULL;
  IF NOT named AND component IS NULL THEN
    SELECT array_agg(a.account_id ORDER BY a.account_code) INTO choices FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, kind) AND a.active
        -- CURRENCY-1: a bank account in another currency is no choice.
        AND north_star_internal.currency_fits(a, (SELECT c.home_currency FROM platform.ledger_companies c
          WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)), currency);
    IF cardinality(choices) = 1 THEN account := choices[1]; END IF; END IF;
  RETURN NEXT; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_account_for(uuid, text, text, text) FROM PUBLIC;

-- The refusals of a paper, the cash a person picked and the account in between stay where they stand.
DO $do$ DECLARE
  said text := pg_catalog.pg_get_functiondef('north_star_internal.open_item_post_account_plan(jsonb,uuid,uuid,jsonb,jsonb)'::regprocedure);
  was constant text := $a$        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
            AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
            AND (b.currency_code=currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1; END IF;
      IF account IS NULL AND leg.qualifier IS NULL THEN
        SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active
            -- CURRENCY-1: a bank account in another currency is no choice for this paper.
            AND north_star_internal.currency_fits(a, period.home_currency, currency);
$a$; BEGIN
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'RULE-ACCOUNT-1: open_item_post_account_plan is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, $b$        SELECT f.account, f.choices INTO account, candidates
          FROM north_star_internal.ledger_account_for(company, leg.role_id, leg.qualifier, currency) f; END IF;
      IF account IS NULL AND leg.qualifier IS NULL THEN
$b$); END $do$;

-- RULE-ACCOUNT-CURE: since when a rule that was still books, by the releases that were live. A release whose rule says it
-- was switched on `later` opens a row the moment it goes live; one whose rule does not, closes it (a step back). So a
-- rule is switched on by a release that a person approved, and by nothing else.
CREATE TABLE platform.posting_rule_switches (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  rule_id text NOT NULL CHECK (btrim(rule_id) <> ''),
  release_id uuid NOT NULL,
  on_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  off_at timestamptz CHECK (off_at >= on_at),
  PRIMARY KEY (tenant_id, environment_id, rule_id, on_at),
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);
CREATE UNIQUE INDEX posting_rule_switches_open ON platform.posting_rule_switches (tenant_id, environment_id, rule_id) WHERE off_at IS NULL;
ALTER TABLE platform.posting_rule_switches ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.posting_rule_switches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.posting_rule_switches FROM PUBLIC, north_star_runtime;
SELECT north_star_internal.program_guard_tables();
SELECT north_star_internal.erasing_answer('posting_rule_switches', NULL, false, 'since when a rule of the company books; no value of a record', '', '', '', 'rule_id');

CREATE FUNCTION north_star_internal.posting_rule_switched() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE later text[]; BEGIN
  SELECT coalesce(array_agg(r->>'ruleId'), '{}') INTO later
    FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(convert_from(blob.canonical_bytes, 'UTF8')::jsonb#>'{postingRules,rules}', '[]')) r
    WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = (NEW.tenant_id, NEW.environment_id, NEW.release_id)
      AND projection.projection_family_id = 'northstar.compiler:projection-family.query-catalog' AND r->>'switchedOn' = 'later';
  UPDATE platform.posting_rule_switches s SET off_at = greatest(clock_timestamp(), s.on_at)
    WHERE (s.tenant_id, s.environment_id) = (NEW.tenant_id, NEW.environment_id) AND s.off_at IS NULL AND s.rule_id <> ALL (later);
  INSERT INTO platform.posting_rule_switches (tenant_id, environment_id, rule_id, release_id)
    SELECT NEW.tenant_id, NEW.environment_id, x, NEW.release_id FROM unnest(later) x
      WHERE NOT EXISTS (SELECT FROM platform.posting_rule_switches s
        WHERE (s.tenant_id, s.environment_id, s.rule_id) = (NEW.tenant_id, NEW.environment_id, x) AND s.off_at IS NULL);
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_switched() FROM PUBLIC;
CREATE TRIGGER posting_rule_switched AFTER INSERT OR UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (NEW.release_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.posting_rule_switched();

-- Whether a rule may book a record of this day. One of before says nothing and is still; one that was switched on later
-- books from the day, in the company, on which the release that says so went live.
CREATE FUNCTION north_star_internal.posting_rule_awake(rule jsonb, company uuid, day date) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE since date; BEGIN
  IF rule->>'switchedOn' = 'made' THEN RETURN; END IF;
  IF rule->>'switchedOn' = 'later' THEN
    SELECT north_star_internal.ledger_business_day(company, s.on_at) INTO since FROM platform.posting_rule_switches s
      WHERE (s.tenant_id, s.environment_id, s.rule_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), rule->>'ruleId')
        AND s.off_at IS NULL; END IF;
  IF since IS NULL THEN RAISE EXCEPTION 'postingRule.still'; END IF;
  IF day < since THEN RAISE EXCEPTION 'postingRule.beforeSwitchedOn: %|%', to_char(since, 'YYYY-MM-DD'), to_char(day, 'YYYY-MM-DD'); END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_awake(jsonb, uuid, date) FROM PUBLIC;

-- The account of a rule's leg, or why there is none: for the step, and for what is read before it. Two are named to the
-- person with their codes, so that somebody can say which. As for a paper (0226), an account that is set aside for
-- another company is used where it is named and never by itself.
CREATE FUNCTION north_star_internal.posting_rule_account(company uuid, kind text, currency text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); pick record; off text; BEGIN
  SELECT f.* INTO pick FROM north_star_internal.ledger_account_for(company, kind, NULL, currency) f;
  IF cardinality(pick.choices) > 1 THEN
    RAISE EXCEPTION 'postingRule.roleAmbiguous: %|%|%', kind, cardinality(pick.choices),
      (SELECT string_agg(a.account_code || ' ' || a.label, ', ' ORDER BY a.account_code) FROM platform.ledger_accounts a
        WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.account_id = ANY (pick.choices[1:5])); END IF;
  IF pick.account IS NULL THEN RAISE EXCEPTION 'postingRule.roleUnmapped: %|%', kind, currency; END IF;
  IF NOT pick.named AND EXISTS (SELECT FROM platform.ledger_intercompany_accounts d
      WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
        AND pick.account IN (d.due_from_account_id, d.due_to_account_id)) THEN
    RAISE EXCEPTION 'postingRule.roleSetAside: %', kind; END IF;
  -- Only one that was named can be switched off.
  SELECT a.account_code || ' ' || a.label INTO off FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, pick.account) AND NOT a.active;
  IF FOUND THEN RAISE EXCEPTION 'postingRule.namedOff: %|%', kind, off; END IF;
  IF EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) = (t, e, company, pick.account)) THEN
    RAISE EXCEPTION 'ledger.originClaimRequired'; END IF;
  RETURN pick.account; END $$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_account(uuid, text, text) FROM PUBLIC;

-- A record ID may be reused in a different company. Retire the unscoped calls.
-- Each guard, post and reversal takes the company locked by its write, even
-- when one transaction touched both records. Same kernel as 0210, with the
-- company on the three lookups and the account choice above.
DROP FUNCTION platform.posting_rule_step(uuid,text,text,uuid);
CREATE FUNCTION platform.posting_rule_step(released uuid, entity text, transition text, record uuid, written_company uuid)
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
  IF written_company IS NULL THEN RAISE EXCEPTION 'postingRule.recordChanged'; END IF;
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
    EXECUTE format('SELECT l.%I FROM north_star_module.%I l WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.record_id=$3 AND l.legal_entity_id=$4',
      rel#>>'{relationColumn,physicalName}', child->>'physicalTableName') INTO record USING t, e, record, written_company;
    IF record IS NULL THEN RETURN jsonb_build_object('status', 'open'); END IF;
    entity := rule->>'sourceTypeId'; END IF;
  SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  IF header IS NULL THEN RAISE EXCEPTION 'postingRule.bindingUnavailable'; END IF;
  IF step = 'edit' THEN
    -- The guard reads the stored document under a share lock (a line writer's
    -- lock; the document's own writer already holds the row).
    EXECUTE format('SELECT legal_entity_id AS company, revision, h.%I::text AS state, h.%I AS day, h.%I::text AS currency,'
      ' archived_at IS NOT NULL AS archived FROM north_star_module.%I h'
      ' WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND h.legal_entity_id=$4 FOR SHARE',
      north_star_internal.ledger_bound_column(header, rule->>'stateFieldId'),
      north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'),
      north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
      header->>'physicalTableName') INTO doc USING t, e, record, written_company;
    IF doc.company IS NULL THEN RETURN jsonb_build_object('status', 'open'); END IF;
  ELSE
  -- The record took this step in this transaction (it wrote the row, so it holds its lock).
  EXECUTE format('SELECT legal_entity_id AS company, revision, h.%I::text AS state, h.%I AS day, h.%I::text AS currency'
    ' FROM north_star_module.%I h WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND h.legal_entity_id=$4 AND archived_at IS NULL'
    ' AND xmin = pg_current_xact_id()::xid FOR NO KEY UPDATE',
    north_star_internal.ledger_bound_column(header, rule->>'stateFieldId'),
    north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'),
    north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
    header->>'physicalTableName') INTO doc USING t, e, record, written_company;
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
      -- As a paper finds it (0523): named, else the only active one of its kind; never a guess between two. A rule
      -- of before books nothing until somebody switches it on, and then nothing of an earlier day.
      IF NOT accounts ? (leg->>'roleId') THEN
        PERFORM north_star_internal.posting_rule_awake(rule, doc.company, doc.day);
        account := north_star_internal.posting_rule_account(doc.company, leg->>'roleId', doc.currency);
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
REVOKE ALL ON FUNCTION platform.posting_rule_step(uuid,text,text,uuid,uuid) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.posting_rule_step(uuid,text,text,uuid,uuid) TO north_star_runtime;

-- What a step of a rule books, read before its yes: the day, each account with its side and amount, and in another
-- currency the rate and the worth at home (0451). Or the refusal the step would meet, in the same order. Once the step has
-- booked, in its own transaction, the same is told from the lines of the entry, so that the yes is held against what was
-- booked and not against a second working out. NULL: no rule posts on this step, or it has nothing to book.
DROP FUNCTION platform.posting_rule_worth_read(uuid, text, uuid, jsonb);
CREATE FUNCTION platform.posting_rule_worth_read(released uuid, operation text, record uuid, selected_company uuid, answers jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; rule jsonb; storage jsonb; header jsonb; child jsonb; parent text; doc record; leg jsonb; part record; held platform.ledger_entries;
  period platform.ledger_companies; minor smallint; units numeric; net numeric := 0; plan jsonb := '[]'; lines jsonb; home boolean; told jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId' = operation AND o->>'lifecycle' = 'active';
  SELECT r INTO rule FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}', '[]')) r
    WHERE r->>'sourceTypeId' = op#>>'{effect,entity,targetId}' AND r#>>'{post,transitionId}' = op#>>'{effect,transition,targetId}' AND NOT coalesce((r->>'retired')::boolean, false);
  IF rule IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = rule->>'sourceTypeId' AND h ? 'legalEntity';
  EXECUTE format('SELECT h.legal_entity_id AS company, h.%I AS day, h.%I::text AS currency FROM north_star_module.%I h'
      ' WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.record_id = $3 AND h.legal_entity_id = $4 AND h.archived_at IS NULL',
    north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'), north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
    header->>'physicalTableName') INTO doc USING t, e, record, selected_company;
  IF doc.company IS NULL OR NOT north_star_internal.ledger_may(doc.company, op->>'permissionId', rule->>'sourceTypeId') THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF answers ? (rule->>'dateFieldId') THEN doc.day := (answers->>(rule->>'dateFieldId'))::date; END IF;
  IF answers ? (rule->>'currencyFieldId') THEN doc.currency := answers->>(rule->>'currencyFieldId'); END IF;
  SELECT * INTO period FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, doc.company);
  home := coalesce(period.home_currency = doc.currency, true);
  held := north_star_internal.posting_rule_last_entry(doc.company, rule->>'sourceTypeId', record, rule->>'ruleId'); BEGIN
    IF held.reason_code = 'postingRule.post' THEN
      doc.day := held.accounting_date; doc.currency := held.currency_code;
      SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
      SELECT jsonb_agg(jsonb_build_object('account', l.account_id, 'side', l.side, 'units', l.amount) ORDER BY l.line_number) INTO plan
        FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, held.entry_id);
    ELSE
      IF doc.day IS NULL THEN RAISE EXCEPTION 'postingRule.dateMissing'; END IF;
      SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
      IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
      -- Each leg as the step adds it (0210), the one that takes what the others leave last.
      FOR leg IN SELECT value FROM jsonb_array_elements(rule->'legs') WITH ORDINALITY x(value, n) ORDER BY (value#>>'{amount,kind}') = 'balance', n LOOP
        IF leg#>>'{amount,kind}' = 'balance' THEN
          units := CASE leg->>'side' WHEN 'D' THEN -net ELSE net END;
          IF units < 0 THEN RAISE EXCEPTION 'postingRule.negativeAmount: %', leg->>'legId'; END IF;
        ELSE
          IF leg->>'scope' = 'line' OR leg#>>'{amount,kind}' = 'lineSum' THEN
            SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId' = rule#>>'{lines,entityId}' AND c ? 'legalEntity';
            SELECT r#>>'{relationColumn,physicalName}' INTO STRICT parent FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = rule#>>'{lines,relationId}';
            EXECUTE format('SELECT coalesce(sum(l.%1$I::numeric), 0) AS total, coalesce(bool_or(l.%1$I IS NULL), false) AS gone, coalesce(min(l.%1$I::numeric), 0) AS least,'
                ' coalesce(bool_or(l.%1$I::numeric <> trunc(l.%1$I::numeric, $5)), false) AS finer FROM north_star_module.%2$I l'
                ' WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.%3$I = $3 AND l.legal_entity_id = $4 AND l.archived_at IS NULL',
              north_star_internal.ledger_bound_column(child, leg#>>'{amount,fieldId}'), child->>'physicalTableName', parent) INTO part USING t, e, record, doc.company, minor::integer;
          ELSE
            IF answers ? (leg#>>'{amount,fieldId}') THEN units := (answers->>(leg#>>'{amount,fieldId}'))::numeric;
            ELSE
              EXECUTE format('SELECT h.%I::numeric FROM north_star_module.%I h WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.record_id = $3 AND h.legal_entity_id = $4',
                north_star_internal.ledger_bound_column(header, leg#>>'{amount,fieldId}'), header->>'physicalTableName') INTO units USING t, e, record, doc.company; END IF;
            SELECT units AS total, units IS NULL AS gone, units AS least, units <> trunc(units, minor) AS finer INTO part; END IF;
          IF part.gone THEN RAISE EXCEPTION 'postingRule.amountMissing: %', leg->>'legId'; END IF;
          IF part.least < 0 THEN RAISE EXCEPTION 'postingRule.negativeAmount: %', leg->>'legId'; END IF;
          IF part.finer THEN RAISE EXCEPTION 'postingRule.fractionalMinorUnit: %', leg->>'legId'; END IF;
          units := part.total * 10::numeric ^ minor; END IF;
        net := net + CASE leg->>'side' WHEN 'D' THEN units ELSE -units END;
        CONTINUE WHEN units = 0;
        PERFORM north_star_internal.posting_rule_awake(rule, doc.company, doc.day);
        plan := plan || jsonb_build_array(jsonb_build_object('side', leg->>'side', 'units', units,
          'account', north_star_internal.posting_rule_account(doc.company, leg->>'roleId', doc.currency))); END LOOP;
      IF plan = '[]' THEN RETURN NULL; END IF;
      -- What the writer would refuse next: the days of the books.
      IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
      IF doc.day > north_star_internal.ledger_business_day(doc.company, clock_timestamp()) THEN RAISE EXCEPTION 'postingRule.forwardDate'; END IF;
      IF doc.day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
      IF doc.day < period.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF; END IF;
    SELECT jsonb_agg(jsonb_build_object('side', x.side, 'account', a.account_code || ' ' || a.label,
        'amount', north_star_internal.ledger_amount_text(x.units::bigint, minor)) ORDER BY x.n) INTO lines
      FROM (SELECT p->>'side' AS side, (p->>'account')::uuid AS account, sum((p->>'units')::numeric) AS units, min(n) AS n
          FROM jsonb_array_elements(plan) WITH ORDINALITY y(p, n) GROUP BY 1, 2) x
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, doc.company, x.account);
    told := jsonb_build_object('paper', doc.currency, 'bookedOn', to_char(doc.day, 'YYYY-MM-DD'), 'lines', lines, 'home', home);
    IF home THEN RETURN told; END IF;
    RETURN told || coalesce(north_star_internal.currency_worth(doc.company, doc.currency, doc.day,
      (SELECT sum((p->>'units')::numeric) FROM jsonb_array_elements(plan) p WHERE p->>'side' = 'D')), '{"home": true}');
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', SQLERRM, 'home', home, 'type', rule->>'sourceTypeId'); END; END $$;
REVOKE ALL ON FUNCTION platform.posting_rule_worth_read(uuid,text,uuid,uuid,jsonb) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.posting_rule_worth_read(uuid,text,uuid,uuid,jsonb) TO north_star_runtime;

-- Naming an account -----------------------------------------------------------------------------------------------------

-- What an account of a kind that papers settle still holds, for each currency: what stands on it, and how many of its
-- papers are not settled. Two papers can stand against each other, so a balance of nothing does not say that none is open.
CREATE FUNCTION north_star_internal.ledger_account_open(company uuid, account uuid) RETURNS TABLE (currency text, amount numeric, papers bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; storage jsonb; kind record; held jsonb := '{}'; BEGIN
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT k.entity, k.item, h.h AS header FROM north_star_internal.open_item_issue_kinds(released) k
      JOIN jsonb_array_elements(storage->'entities') h(h) ON h.h->>'entityId' = k.entity AND h.h ? 'legalEntity' ORDER BY k.entity LOOP
    EXECUTE format('SELECT $5::jsonb || coalesce(jsonb_object_agg(x.c, x.n + coalesce(($5->>x.c)::bigint, 0)), ''{}'') FROM (SELECT h.%1$I::text AS c, count(*) AS n'
        ' FROM north_star_module.%2$I h WHERE (h.tenant_id, h.environment_id, h.legal_entity_id) = ($1, $2, $3) AND h.archived_at IS NULL AND h.%3$I::numeric <> 0'
        ' AND h.%4$I::text NOT IN ($7, $8) AND EXISTS (SELECT FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)'
        ' WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) = ($1, $2, $3, $6, h.record_id) AND l.account_id = $4) GROUP BY 1) x',
      north_star_internal.ledger_bound_column(kind.header, kind.item->>'currencyFieldId'), kind.header->>'physicalTableName',
      north_star_internal.ledger_bound_column(kind.header, kind.item->>'balanceFieldId'), north_star_internal.ledger_bound_column(kind.header, kind.item->>'stateFieldId'))
      INTO held USING t, e, company, account, held, kind.entity, coalesce(kind.item#>>'{states,draft}', ''), coalesce(kind.item#>>'{states,void}', ''); END LOOP;
  RETURN QUERY SELECT coalesce(b.c, o.key), coalesce(b.amount, 0), coalesce(o.value::bigint, 0)
    FROM (SELECT x.currency_code AS c, sum(x.debit_total::numeric - x.credit_total) AS amount FROM platform.ledger_balances x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account) GROUP BY 1 HAVING sum(x.debit_total::numeric - x.credit_total) <> 0) b
      FULL JOIN jsonb_each_text(held) o ON o.key = b.c; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_account_open(uuid, uuid) FROM PUBLIC;

-- Why this account may not be named for its kind, or NULL: for who reads it before the yes, and for the act itself.
--   nameCurrency: it does not take a currency the name would be for. A name for all of them stands for each that has none
--     of its own, so a currency would be refused, also one whose account is found today.
--   nameSplits: papers settle the kind, and another account of it still has open papers or a balance in a currency this one
--     would take over: a payment would go here and the debt stay there, and no journal may move it (0071). The one that
--     holds the balance can always be named.
CREATE FUNCTION north_star_internal.ledger_account_name_problem(company uuid, picked uuid, money text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.ledger_accounts; home text; c text; said text[]; other record; BEGIN
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, picked);
  SELECT l.home_currency INTO home FROM platform.ledger_companies l WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company);
  SELECT coalesce(array_agg(b.currency_code), '{}') INTO said FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, a.kind_role_id) AND b.qualifier IS NULL AND b.currency_code IS NOT NULL;
  FOR c IN SELECT x FROM north_star_internal.ledger_company_currencies(company) x WHERE CASE WHEN money IS NULL THEN x <> ALL (said) ELSE x = money END
      UNION SELECT money WHERE money IS NOT NULL ORDER BY 1 LOOP
    IF NOT north_star_internal.currency_fits(a, home, c) THEN
      RETURN format('ledger.nameCurrency: %s|%s|%s|%s', a.account_code || ' ' || a.label, coalesce(a.takes_currency, home), c, CASE WHEN money IS NULL THEN 'all' ELSE 'one' END); END IF; END LOOP;
  IF EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = a.kind_role_id AND r.control_subledger_id IS NOT NULL) THEN
    SELECT x.account_code || ' ' || x.label AS name, o.currency, o.amount, o.papers, k.minor_unit INTO other
      FROM platform.ledger_accounts x CROSS JOIN LATERAL north_star_internal.ledger_account_open(company, x.account_id) o
        JOIN platform.ledger_currencies k ON k.currency_code = o.currency
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.kind_role_id) = (t, e, company, a.kind_role_id) AND x.account_id <> picked
        AND CASE WHEN money IS NULL THEN o.currency <> ALL (said) ELSE o.currency = money END
        AND NOT EXISTS (SELECT FROM north_star_internal.ledger_account_open(company, picked) p WHERE p.currency = o.currency)
      ORDER BY x.account_code, o.currency LIMIT 1;
    IF FOUND THEN RETURN format('ledger.nameSplits: %s|%s|%s|%s|%s', other.name, other.currency,
      north_star_internal.ledger_amount_text(abs(other.amount)::bigint, other.minor_unit), other.papers, a.account_code || ' ' || a.label); END IF; END IF;
  RETURN NULL; END $$;

-- The currencies of a company: that of its books first, and each it uses beside it. None where its books have none.
CREATE FUNCTION north_star_internal.ledger_company_currencies(company uuid) RETURNS SETOF text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.c FROM platform.ledger_companies l CROSS JOIN LATERAL (SELECT l.home_currency AS c, 0::bigint AS n
      UNION ALL SELECT u.c, u.n FROM (SELECT s.currencies FROM platform.currency_setups s
          WHERE (s.tenant_id, s.environment_id, s.company_id) = (l.tenant_id, l.environment_id, l.company_id) ORDER BY s.revision DESC LIMIT 1) s,
        unnest(s.currencies) WITH ORDINALITY u(c, n)) x
    WHERE (l.tenant_id, l.environment_id, l.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND l.home_currency IS NOT NULL AND x.c IS NOT NULL ORDER BY x.n $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_account_name_problem(uuid, uuid, text), north_star_internal.ledger_company_currencies(uuid) FROM PUBLIC;

-- The act asks it behind the lock that every issue of a paper takes too, so nothing comes in between.
DO $do$ DECLARE
  said text := pg_catalog.pg_get_functiondef('platform.ledger_apply_map_put(uuid,uuid,bigint,text,uuid,text,text,jsonb)'::regprocedure);
  was constant text := $a$    RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
$a$; BEGIN
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'RULE-ACCOUNT-1: ledger_apply_map_put is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, was || $b$  IF component IS NULL AND north_star_internal.ledger_account_name_problem(company, account.account_id, currency) IS NOT NULL THEN
    RAISE EXCEPTION '%', north_star_internal.ledger_account_name_problem(company, account.account_id, currency); END IF;
$b$); END $do$;

-- What a person reads before they say which account is used: the account of this number, what stands for its kind now,
-- how many of its kind are in use, what each currency of the company finds today, whether this account takes it, and why it
-- may not be named; and the version of the names, which the act (0093, ledger_apply_map_put) compares.
-- It answers whoever may set up the books of this company, the right that act asks for, and nobody else (NULL).
CREATE FUNCTION platform.ledger_account_name_read(company uuid, code text, money text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.ledger_accounts; home text; BEGIN
  IF north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
    IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_code) = (t, e, company, code);
  SELECT l.home_currency INTO home FROM platform.ledger_companies l WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company);
  RETURN jsonb_build_object(
    'version', (SELECT m.version::text FROM platform.ledger_account_maps m WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company)),
    'account', CASE WHEN a.account_id IS NOT NULL THEN jsonb_build_object('id', a.account_id, 'code', a.account_code, 'label', a.label,
      'roleId', a.kind_role_id, 'active', a.active, 'takes', a.takes_currency,
      -- Written by the stock of the company alone: whatever else books there is refused.
      'kept', EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) = (t, e, company, a.account_id))) END,
    'problem', CASE WHEN a.account_id IS NOT NULL THEN north_star_internal.ledger_account_name_problem(company, a.account_id, money) END,
    'inUse', (SELECT count(*) FROM platform.ledger_accounts x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.kind_role_id) = (t, e, company, a.kind_role_id) AND x.active),
    'named', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', b.currency_code, 'code', x.account_code, 'label', x.label)
        ORDER BY b.currency_code NULLS FIRST), '[]')
      FROM platform.ledger_account_bindings b JOIN platform.ledger_accounts x USING (tenant_id, environment_id, company_id, account_id)
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, a.kind_role_id) AND b.qualifier IS NULL),
    'today', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', c.c, 'code', x.account_code, 'label', x.label, 'named', f.named,
          'choices', coalesce(cardinality(f.choices), 0), 'off', x.account_id IS NOT NULL AND NOT x.active,
          'misfit', x.account_id IS NOT NULL AND NOT north_star_internal.currency_fits(x, home, c.c),
          'aside', NOT f.named AND EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
            AND f.account IN (d.due_from_account_id, d.due_to_account_id))) ORDER BY c.n), '[]')
      FROM north_star_internal.ledger_company_currencies(company) WITH ORDINALITY c(c, n)
        CROSS JOIN LATERAL north_star_internal.ledger_account_for(company, a.kind_role_id, NULL, c.c) f
        LEFT JOIN platform.ledger_accounts x ON (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, f.account)
      WHERE a.account_id IS NOT NULL)); END $$;
REVOKE ALL ON FUNCTION platform.ledger_account_name_read(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_account_name_read(uuid, text, text) TO north_star_runtime;
