-- BOOKS-MONTH-1: three parts of a normal month in the books. No role, permission, account kind or
-- wider grant; the functions of the application login ask the rights of the journal draft again.
--
-- 1. A journal that repeats. What a person set up is kept in versions that are never changed: a
--    change or a stop is one more version, which speaks from a month on. One row for each (journal,
--    month) says that its draft was made: the row and the draft are written in one transaction, so a
--    month is made once, whoever presses. Nothing here posts, and nothing makes a draft by itself.
CREATE TABLE platform.ledger_journal_repeats (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  repeat_id uuid NOT NULL,
  version integer NOT NULL CHECK (version BETWEEN 1 AND 1000),
  -- The first month it speaks for, and the last one; no last month and no journal is a stop.
  from_month date NOT NULL CHECK (extract(day FROM from_month) = 1 AND isfinite(from_month)),
  until_month date CHECK (extract(day FROM until_month) = 1 AND until_month >= from_month
    AND until_month < from_month + interval '120 months'),
  -- The 31st is the last day of a shorter month.
  day_of_month integer NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  journal jsonb CHECK (jsonb_typeof(journal) = 'object' AND pg_column_size(journal) <= 65536),
  -- The journal it was first copied from.
  source_record_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, repeat_id, version),
  CHECK ((until_month IS NULL) = (journal IS NULL)),
  CHECK (version > 1 OR journal IS NOT NULL),
  FOREIGN KEY (tenant_id, environment_id, company_id)
    REFERENCES platform.ledger_companies (tenant_id, environment_id, company_id)
);
CREATE INDEX ledger_journal_repeats_company ON platform.ledger_journal_repeats (tenant_id, environment_id, company_id, repeat_id);
CREATE TABLE platform.ledger_journal_repeat_drafts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  repeat_id uuid NOT NULL,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  version integer NOT NULL,
  record_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, repeat_id, month),
  UNIQUE (tenant_id, environment_id, record_id),
  FOREIGN KEY (tenant_id, environment_id, repeat_id, version) REFERENCES platform.ledger_journal_repeats
);
ALTER TABLE platform.ledger_journal_repeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_journal_repeats FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_journal_repeat_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_journal_repeat_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_ledger_journal_repeats ON platform.ledger_journal_repeats USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_ledger_journal_repeat_drafts ON platform.ledger_journal_repeat_drafts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No table grant to anyone: only the functions below touch them.
REVOKE ALL ON platform.ledger_journal_repeats, platform.ledger_journal_repeat_drafts FROM PUBLIC;
CREATE FUNCTION north_star_internal.ledger_repeat_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'ledger.repeatImmutable'; END $$;
CREATE TRIGGER ledger_journal_repeats_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ledger_journal_repeats
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_repeat_immutable();
CREATE TRIGGER ledger_journal_repeat_drafts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ledger_journal_repeat_drafts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_repeat_immutable();
-- A robot sets nothing up and makes no draft (0245): that is the owner's to decide.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ledger_journal_repeats
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ledger_journal_repeat_drafts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- The person, who may read the journal draft and its lines in this company, and create both when
-- `writing`: the rights of the live release, as its own form asks them.
CREATE FUNCTION north_star_internal.ledger_repeat_access(released uuid, company uuid, writing boolean) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  operations jsonb; queries jsonb; storage jsonb; binding jsonb; entity text; permission text; BEGIN
  IF person IS NULL OR company IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released))
    OR north_star_internal.ledger_company_live(company, false) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  operations := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
  queries := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT o->'documentPosting' INTO binding FROM jsonb_array_elements(operations) o
    WHERE o#>>'{documentPosting,engine}' = 'northstar.ledger:capability.general_ledger' AND o->>'lifecycle' = 'active'
    ORDER BY o->>'operationId' COLLATE "C" LIMIT 1;
  IF binding IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  FOREACH entity IN ARRAY ARRAY[binding#>>'{header,entity}', (SELECT r->>'sourceEntityId' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = binding#>>'{lines,relation}')] LOOP
    SELECT q->>'permissionId' INTO permission FROM jsonb_array_elements(queries) q
      WHERE q->>'sourceEntityId' = entity AND q->>'queryType' = 'get' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
      ORDER BY q->>'queryId' COLLATE "C" LIMIT 1;
    IF permission IS NULL OR NOT north_star_internal.ledger_may(company, permission, entity) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    IF writing THEN
      SELECT o->>'permissionId' INTO permission FROM jsonb_array_elements(operations) o
        WHERE o#>>'{effect,kind}' = 'createRecordEffect' AND o#>>'{effect,entity,targetId}' = entity AND o->>'lifecycle' = 'active'
        ORDER BY o->>'operationId' COLLATE "C" LIMIT 1;
      IF permission IS NULL OR NOT north_star_internal.ledger_may(company, permission, entity) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END IF; END LOOP;
  RETURN person; END $$;

CREATE FUNCTION north_star_internal.ledger_repeat_day(month date, day_of_month integer) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT least(month + day_of_month - 1, (month + interval '1 month')::date - 1) $$;

-- Sets one up (`expected` 0), or changes or stops it from a month on. Answers with the version. The
-- same words sent twice are one version.
CREATE FUNCTION platform.ledger_repeat_put(released uuid, company uuid, repeated uuid, expected integer, source uuid,
  first_month date, last_month date, on_day integer, words jsonb, second boolean) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid; root uuid; latest platform.ledger_journal_repeats; l jsonb; minor smallint; made date; debit numeric := 0; credit numeric := 0; BEGIN
  person := north_star_internal.ledger_repeat_access(released, company, true);
  IF repeated IS NULL OR source IS NULL OR first_month IS NULL OR expected IS NULL OR expected < 0 OR on_day IS NULL
    THEN RAISE EXCEPTION 'ledger.repeatInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.ledger-repeat:' || t || ':' || e || ':' || repeated, 0));
  SELECT * INTO latest FROM platform.ledger_journal_repeats r WHERE (r.tenant_id, r.environment_id, r.repeat_id) = (t, e, repeated)
    ORDER BY r.version DESC LIMIT 1;
  IF latest.version = expected + 1 AND (latest.company_id, latest.principal_id, latest.from_month, latest.day_of_month) =
      (company, person, first_month, on_day) AND latest.until_month IS NOT DISTINCT FROM last_month
      AND latest.journal IS NOT DISTINCT FROM words THEN RETURN latest.version; END IF;
  IF coalesce(latest.version, 0) <> expected OR latest.company_id <> company THEN RAISE EXCEPTION 'ledger.repeatChanged'; END IF;
  -- One journal is one journal, whether it is the first draft or one that a repeat made of it. A second
  -- set-up of it needs a yes to that (`second`); two people at one moment stand behind one key.
  IF latest.version IS NULL THEN
    root := coalesce((SELECT r.source_record_id FROM platform.ledger_journal_repeat_drafts d JOIN platform.ledger_journal_repeats r
        USING (tenant_id, environment_id, repeat_id, version) WHERE (d.tenant_id, d.environment_id, d.record_id) = (t, e, source)), source);
    PERFORM pg_advisory_xact_lock(hashtextextended('northstar.ledger-repeat-journal:' || t || ':' || e || ':' || root, 0));
    IF second IS NOT TRUE AND EXISTS (SELECT FROM platform.ledger_journal_repeats r
        WHERE (r.tenant_id, r.environment_id, r.company_id, r.source_record_id) = (t, e, company, root))
      THEN RAISE EXCEPTION 'ledger.repeatTwice'; END IF; END IF;
  IF latest.version IS NOT NULL AND first_month < (SELECT min(r.from_month) FROM platform.ledger_journal_repeats r
      WHERE (r.tenant_id, r.environment_id, r.repeat_id) = (t, e, repeated)) THEN RAISE EXCEPTION 'ledger.repeatBeforeFirst'; END IF;
  -- What was made stays: a change speaks only for months that have no draft yet.
  SELECT max(d.month) INTO made FROM platform.ledger_journal_repeat_drafts d
    WHERE (d.tenant_id, d.environment_id, d.repeat_id) = (t, e, repeated) AND d.month >= first_month;
  IF made IS NOT NULL THEN RAISE EXCEPTION 'ledger.repeatMonthMade: %', to_char(made, 'YYYY-MM'); END IF;
  IF words IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = words->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF words - 'currency' - 'memo' - 'lines' <> '{}' OR jsonb_typeof(words->'memo') IS DISTINCT FROM 'string'
      OR char_length(words->>'memo') > 1000 OR jsonb_typeof(words->'lines') IS DISTINCT FROM 'array'
      OR jsonb_array_length(words->'lines') NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'ledger.repeatInvalid'; END IF;
    FOR l IN SELECT x FROM jsonb_array_elements(words->'lines') x LOOP
      IF jsonb_typeof(l) IS DISTINCT FROM 'object' OR l - 'account' - 'side' - 'amount' <> '{}' OR coalesce(l->>'side', '') NOT IN ('D', 'C')
        OR coalesce(l->>'amount', '') !~ '^[0-9]{1,14}([.][0-9]{1,4})?$' THEN RAISE EXCEPTION 'ledger.repeatInvalid'; END IF;
      IF (l->>'amount')::numeric <= 0 OR scale(trim_scale((l->>'amount')::numeric)) > minor THEN RAISE EXCEPTION 'ledger.repeatAmount'; END IF;
      IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) =
          (t, e, company, l->>'account') AND a.active) THEN RAISE EXCEPTION 'ledger.repeatAccount: %', left(l->>'account', 32); END IF;
      IF l->>'side' = 'D' THEN debit := debit + (l->>'amount')::numeric; ELSE credit := credit + (l->>'amount')::numeric; END IF; END LOOP;
    IF debit <> credit THEN RAISE EXCEPTION 'ledger.repeatUnbalanced'; END IF; END IF;
  INSERT INTO platform.ledger_journal_repeats (tenant_id, environment_id, company_id, repeat_id, version, from_month, until_month,
      day_of_month, journal, source_record_id, principal_id)
    VALUES (t, e, company, repeated, expected + 1, first_month, last_month, on_day, words, coalesce(latest.source_record_id, root), person);
  RETURN expected + 1; END $$;

-- Every journal that repeats in one company, with its versions and the months made.
CREATE FUNCTION platform.ledger_repeats(released uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_repeat_access(released, company, false);
  RETURN (SELECT jsonb_build_object(
      'today', to_char(north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()), 'YYYY-MM-DD'),
      'booksStart', to_char(c.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(c.closed_through, 'YYYY-MM-DD'),
      'total', (SELECT count(DISTINCT r.repeat_id) FROM platform.ledger_journal_repeats r
        WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)),
      'repeats', coalesce((SELECT jsonb_agg(jsonb_build_object('repeatId', x.repeat_id, 'source', x.source, 'versions', x.versions,
          'made', coalesce((SELECT jsonb_object_agg(to_char(d.month, 'YYYY-MM-DD'), d.record_id)
            FROM platform.ledger_journal_repeat_drafts d WHERE (d.tenant_id, d.environment_id, d.repeat_id) = (t, e, x.repeat_id)), '{}'))
          ORDER BY x.began DESC, x.repeat_id)
        FROM (SELECT r.repeat_id, min(r.written_at) AS began, min(r.source_record_id::text) AS source, jsonb_agg(jsonb_build_object('version', r.version,
              'from', to_char(r.from_month, 'YYYY-MM-DD'), 'until', to_char(r.until_month, 'YYYY-MM-DD'),
              'day', r.day_of_month, 'journal', r.journal) ORDER BY r.version) AS versions
            FROM platform.ledger_journal_repeats r WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)
            GROUP BY r.repeat_id ORDER BY min(r.written_at) DESC, r.repeat_id LIMIT 200) x), '[]'))
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)); END $$;

-- Takes one month for the draft `made_as`, which the same transaction creates through the draft's own
-- form. `made` is the draft of whoever was first. Else the journal and its day, from what is stored.
CREATE FUNCTION platform.ledger_repeat_take(released uuid, company uuid, repeated uuid, for_month date, read_version integer, made_as uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid; earlier uuid; speaks platform.ledger_journal_repeats; booked date; books platform.ledger_companies; BEGIN
  person := north_star_internal.ledger_repeat_access(released, company, true);
  IF repeated IS NULL OR for_month IS NULL OR made_as IS NULL OR read_version IS NULL THEN RAISE EXCEPTION 'ledger.repeatInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.ledger-repeat:' || t || ':' || e || ':' || repeated, 0));
  SELECT d.record_id INTO earlier FROM platform.ledger_journal_repeat_drafts d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.repeat_id, d.month) = (t, e, company, repeated, for_month);
  IF FOUND THEN RETURN jsonb_build_object('made', earlier); END IF;
  SELECT * INTO speaks FROM platform.ledger_journal_repeats r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.repeat_id) = (t, e, company, repeated) AND r.from_month <= for_month
    ORDER BY r.version DESC LIMIT 1;
  IF NOT FOUND OR speaks.version <> read_version OR speaks.journal IS NULL OR for_month > speaks.until_month
    THEN RAISE EXCEPTION 'ledger.repeatChanged'; END IF;
  booked := north_star_internal.ledger_repeat_day(for_month, speaks.day_of_month);
  IF booked > north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()) THEN RAISE EXCEPTION 'ledger.repeatNotDue'; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR SHARE;
  IF books.closed_through >= booked THEN RAISE EXCEPTION 'ledger.closedBooks: %', books.closed_through; END IF;
  IF books.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF booked < books.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  INSERT INTO platform.ledger_journal_repeat_drafts (tenant_id, environment_id, company_id, repeat_id, month, version, record_id, principal_id)
    VALUES (t, e, company, repeated, for_month, speaks.version, made_as, person);
  RETURN jsonb_build_object('day', to_char(booked, 'YYYY-MM-DD'), 'journal', speaks.journal); END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_repeat_immutable(), north_star_internal.ledger_repeat_access(uuid, uuid, boolean),
  north_star_internal.ledger_repeat_day(date, integer), platform.ledger_repeats(uuid, uuid),
  platform.ledger_repeat_put(uuid, uuid, uuid, integer, uuid, date, date, integer, jsonb, boolean),
  platform.ledger_repeat_take(uuid, uuid, uuid, date, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_repeats(uuid, uuid),
  platform.ledger_repeat_put(uuid, uuid, uuid, integer, uuid, date, date, integer, jsonb, boolean),
  platform.ledger_repeat_take(uuid, uuid, uuid, date, integer, uuid) TO north_star_runtime;

-- 2. A payment run: several supplier payments in one transaction (LEDGER-ENTRIES-1). 0273's text whole,
--    plus one kind of entry: a supplier payment, money owed to a supplier against a cash account and
--    nothing else. Its locks are those of a customer's invoice: its number series, then the company's books
--    row. It takes no row the plan does not hold: no clearing row, no origin key, no supplied line. The
--    payments are applied to bills in the same transaction; an application writes no entry.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN cardinality(s.mirrors) > 0
    THEN s.company_id = company AND north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
    ELSE coalesce(kind = 'posting' AND original IS NULL AND s.company_id = company
      AND CASE provenance->>'reasonCode'
        -- A slip at cost: each item its stock movements name.
        WHEN 'stock.shipment' THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid))
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)
              AND (m.effect <> 'issue' OR m.item_id <> ALL (s.items)))
        -- A customer's invoice, or a payment to a supplier: the series its number came from.
        WHEN 'openItem.issue' THEN EXISTS (SELECT FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid) AND n.sequence_id = ANY (s.sequences))
          AND ((EXISTS (SELECT FROM jsonb_array_elements(lines) l
              WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'D')
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable'))
          -- BOOKS-MONTH-1: payable against cash alone. A supplier's bill or credit has another line.
          OR (jsonb_array_length(lines) = 2
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable' AND l->>'side' = 'D')
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.cash' AND l->>'side' = 'C')))
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;

-- 3. A cash flow statement, read from the entries of the company's own money accounts: kind cash and kind
--    undeposited funds, so money received counts on the day it is received and banking it later is a move
--    between own accounts. For one entry, `net` is what it changes on those accounts together: a transfer is
--    nothing. A net goes to the kind of the other lines when they all stand on one side (each its own amount)
--    or all are of one kind; else nobody can say what the money was for, and it stands as `mixed`, by entry
--    number. A mirror (a void, a reversal) is taken off on the side where its original stood.
--    Opening and closing are summed from the accounts alone, apart from the kinds, so the check is one.
--    The gate is that of the other statements (ledger_report_access). It posts nothing.
CREATE FUNCTION platform.ledger_cash_flow_page(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; answer jsonb; BEGIN
  IF platform.ledger_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start, c.closed_through INTO books, closed FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books IS NULL THEN RETURN NULL; END IF;
  through_day := coalesce(through_day, north_star_internal.ledger_business_day(company, statement_timestamp()));
  since_day := coalesce(since_day, date_trunc('month', through_day)::date);
  IF NOT isfinite(through_day) OR NOT isfinite(since_day) OR since_day > through_day THEN RETURN NULL; END IF;
  WITH money AS (
    SELECT a.account_id, a.account_code, a.label FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
        AND a.kind_role_id IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds')
  ), own AS (
    SELECT l.entry_id, l.account_id, l.currency_code, x.accounting_date AS day,
        CASE l.side WHEN 'D' THEN l.amount::numeric ELSE -l.amount::numeric END AS net
      FROM platform.ledger_lines l JOIN money m USING (account_id)
      JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND x.accounting_date <= through_day
  ), accounts AS (
    SELECT o.currency_code, m.account_code AS code, m.label, coalesce(sum(o.net) FILTER (WHERE o.day < since_day), 0) AS opening,
        coalesce(sum(o.net) FILTER (WHERE o.day >= since_day AND o.net > 0), 0) AS debits,
        coalesce(-sum(o.net) FILTER (WHERE o.day >= since_day AND o.net < 0), 0) AS credits, sum(o.net) AS closing
      FROM own o JOIN money m USING (account_id) GROUP BY 1, 2, 3
  ), moved AS (
    SELECT o.entry_id, o.currency_code, x.entry_number, x.accounting_date AS day, sum(o.net) AS net,
        x.reverses_entry_id IS NOT NULL OR coalesce(x.reason_code, '') IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse') AS mirror
      FROM own o JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, o.entry_id)
      WHERE o.day >= since_day GROUP BY 1, 2, 3, 4, 6 HAVING sum(o.net) <> 0
  ), others AS (
    -- What stands against the money: positive where it brought money in.
    SELECT v.entry_id, v.currency_code, v.entry_number, v.day, v.net, v.mirror,
        CASE l.side WHEN 'C' THEN l.amount::numeric ELSE -l.amount::numeric END AS brought,
        CASE split_part(a.kind_role_id, ':role.', 2)
          WHEN 'receivable' THEN 'customers' WHEN 'customer_deposits' THEN 'customers' WHEN 'customer_credit' THEN 'customers'
          WHEN 'deferred_revenue' THEN 'customers' WHEN 'revenue' THEN 'customers' WHEN 'discounts_given' THEN 'customers'
          WHEN 'payable' THEN 'suppliers' WHEN 'supplier_prepayments' THEN 'suppliers' WHEN 'supplier_credit' THEN 'suppliers'
          WHEN 'accrued_liability' THEN 'suppliers'
          WHEN 'expense' THEN 'costs' WHEN 'cost_of_sales' THEN 'costs' WHEN 'other_expense' THEN 'costs' WHEN 'bank_fees' THEN 'costs'
          WHEN 'prepaid_expense' THEN 'costs'
          WHEN 'tax_payable' THEN 'tax' WHEN 'tax_recoverable' THEN 'tax'
          WHEN 'fixed_asset' THEN 'assets' WHEN 'loan' THEN 'loans' WHEN 'owner_equity' THEN 'owner'
          WHEN 'other_income' THEN 'otherIncome' WHEN 'other_current_liability' THEN 'held' WHEN 'opening_balance' THEN 'opening'
          -- No kind of its own: under the name of the account.
          ELSE 'account ' || a.account_code || ' ' || a.label END AS kind
      FROM moved v JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (t, e, v.entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, l.account_id)
      WHERE l.account_id NOT IN (SELECT m.account_id FROM money m)
  ), sorted AS (
    SELECT o.*, (bool_and(o.brought > 0) OVER w OR bool_and(o.brought < 0) OVER w) AS one_side,
        min(o.kind) OVER w = max(o.kind) OVER w AS one_kind FROM others o WINDOW w AS (PARTITION BY o.entry_id)
  ), parts AS (
    SELECT s.currency_code, CASE WHEN s.one_side OR s.one_kind THEN s.kind ELSE 'mixed' END AS kind, s.entry_id, s.entry_number, s.day, s.mirror,
        sum(s.brought) AS amount FROM sorted s GROUP BY 1, 2, 3, 4, 5, 6
  ), kinds AS (
    SELECT p.currency_code, p.kind,
        coalesce(sum(p.amount) FILTER (WHERE (p.amount > 0) <> p.mirror), 0) AS came,
        coalesce(-sum(p.amount) FILTER (WHERE (p.amount > 0) = p.mirror), 0) AS went
      FROM parts p WHERE p.amount <> 0 GROUP BY 1, 2
  )
  SELECT CASE WHEN (SELECT count(*) FROM accounts) + (SELECT count(*) FROM kinds) > 500 THEN '{"kind":"narrow"}'::jsonb
    ELSE jsonb_build_object('kind', 'cashFlow', 'from', to_char(since_day, 'YYYY-MM-DD'), 'through', to_char(through_day, 'YYYY-MM-DD'),
      'booksStart', to_char(books, 'YYYY-MM-DD'), 'closedThrough', to_char(closed, 'YYYY-MM-DD'),
      'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('currency', a.currency_code, 'minorUnit', u.minor_unit, 'code', a.code,
          'label', a.label, 'opening', a.opening::text, 'debits', a.debits::text, 'credits', a.credits::text, 'closing', a.closing::text)
          ORDER BY a.currency_code COLLATE "C", a.code COLLATE "C") FROM accounts a JOIN platform.ledger_currencies u USING (currency_code)
          WHERE a.opening <> 0 OR a.debits <> 0 OR a.credits <> 0), '[]'),
      'kinds', coalesce((SELECT jsonb_agg(jsonb_build_object('currency', k.currency_code, 'minorUnit', u.minor_unit, 'kind', k.kind,
          'came', k.came::text, 'went', k.went::text) ORDER BY k.currency_code COLLATE "C", k.kind COLLATE "C")
          FROM kinds k JOIN platform.ledger_currencies u USING (currency_code)), '[]'),
      'mixed', coalesce((SELECT jsonb_agg(m.words ORDER BY m.n) FROM (SELECT jsonb_build_object('entry', p.entry_number::text,
          'day', to_char(p.day, 'YYYY-MM-DD'), 'currency', p.currency_code, 'minorUnit', u.minor_unit, 'amount', p.amount::text) AS words,
          row_number() OVER (ORDER BY p.entry_number) AS n FROM parts p JOIN platform.ledger_currencies u USING (currency_code)
          WHERE p.kind = 'mixed' AND p.amount <> 0 ORDER BY p.entry_number LIMIT 50) m), '[]'),
      'mixedTotal', (SELECT count(*) FROM parts p WHERE p.kind = 'mixed' AND p.amount <> 0)) END INTO answer;
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION platform.ledger_cash_flow_page(uuid, uuid, bigint, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_cash_flow_page(uuid, uuid, bigint, text, date, date) TO north_star_runtime;
