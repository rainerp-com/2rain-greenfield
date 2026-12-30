-- BANK-RULES-1 (docs/execution/packets/BANK-RULES-1.md): what was made from a row of a source.
--
-- A company says what is made of a row (a line of the bank, a record of a type of its own), or a person
-- says it at the row. The record, its entry and what ties the row to it are written by the operations a person
-- would press; this table only keeps THAT it was made, so that a row is booked once.
--   * The wall: a row has at most one live make that BOOKS it, and beside it at most one live make of each record
--     type that does not. The row is known by what it is and a lasting key, not by the list that shows it.
--   * Nobody is believed: a make is kept only for a record that this person made, in this company, in this very
--     transaction; one that books a line of the bank stands only while the line is matched with an entry of that
--     record (asked at commit); and it is undone only when the record was taken back: archived, its entry turned
--     back, or a bill or invoice that is voided. row_made_back alone says so, to the undo and at commit.
--   * A line of the bank that something was made of is bound as a matched one is, and its match is not undone alone.
-- No role, permission or table grant. Four functions are new to a login (at the end). Stated again, with the same
-- callers: bank_line_bound, bank_match_undo, bank_lines_matched_stay and bank_lines_plan of 0413,
-- bank_completion_review of 0412.
--
-- Lock order: the key of the rule and the key of the row (both by whoever presses), then as 0413 has it.

CREATE TABLE platform.row_makes (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  make_id uuid NOT NULL,
  -- What the row is, and its lasting key; and the source it was pressed in.
  thing text NOT NULL CHECK (char_length(thing) BETWEEN 1 AND 240),
  row_key text NOT NULL CHECK (row_key ~ '^[\x21-\x7e]{1,200}$'),
  source_id text NOT NULL CHECK (char_length(source_id) BETWEEN 1 AND 240),
  record_type_id text NOT NULL CHECK (char_length(record_type_id) BETWEEN 1 AND 240),
  record_id uuid NOT NULL,
  -- Whether the books have the row by it.
  books boolean NOT NULL,
  -- The rule as it was then, whatever it says later; none, where a person said it all.
  rule_id text CHECK (char_length(rule_id) BETWEEN 1 AND 240),
  rule jsonb NOT NULL CHECK (jsonb_typeof(rule) = 'object' AND octet_length(rule::text) <= 65536),
  -- The row as it was read, what was found beside it, and why it could be booked.
  proof jsonb NOT NULL CHECK (jsonb_typeof(proof) = 'object' AND octet_length(proof::text) <= 65536),
  by_itself boolean NOT NULL,
  release_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  request_id uuid NOT NULL,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  live boolean NOT NULL DEFAULT true,
  undone_principal_id uuid,
  undone_request_id uuid,
  undone_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, make_id),
  UNIQUE (tenant_id, environment_id, record_type_id, record_id),
  CONSTRAINT row_makes_undone CHECK (live = (undone_at IS NULL) AND (undone_at IS NULL) = (undone_principal_id IS NULL)
    AND (undone_at IS NULL) = (undone_request_id IS NULL)),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
-- The wall.
CREATE UNIQUE INDEX row_makes_books_once ON platform.row_makes (tenant_id, environment_id, company_id, thing, row_key)
  WHERE live AND books;
CREATE UNIQUE INDEX row_makes_type_once ON platform.row_makes (tenant_id, environment_id, company_id, thing, row_key, record_type_id)
  WHERE live AND NOT books;
CREATE INDEX row_makes_of_row ON platform.row_makes (tenant_id, environment_id, company_id, thing, row_key);
ALTER TABLE platform.row_makes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.row_makes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.row_makes FROM PUBLIC, north_star_runtime, north_star_module_runtime, north_star_workflow_worker;

CREATE FUNCTION north_star_internal.row_makes_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE moving text[] := ARRAY['live','undone_principal_id','undone_request_id','undone_at']; BEGIN
  IF TG_OP = 'UPDATE' AND TG_LEVEL = 'ROW' THEN
    IF OLD.live AND NOT NEW.live AND (to_jsonb(NEW) - moving) = (to_jsonb(OLD) - moving) THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'rowMake.kept'; END $$;
CREATE TRIGGER row_makes_kept BEFORE UPDATE ON platform.row_makes FOR EACH ROW
  EXECUTE FUNCTION north_star_internal.row_makes_guard();
CREATE TRIGGER row_makes_stay BEFORE DELETE OR TRUNCATE ON platform.row_makes FOR EACH STATEMENT
  EXECUTE FUNCTION north_star_internal.row_makes_guard();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id, undone_principal_id ON platform.row_makes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id','undone_principal_id');

-- The company a record stands in, and whether it was archived; no row where it is not there. Any type of the live release.
CREATE FUNCTION north_star_internal.row_made_record(entity text, record uuid) RETURNS TABLE (company uuid, archived boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE stored jsonb; BEGIN
  SELECT v INTO stored FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v
    WHERE v->>'entityId' = entity LIMIT 1;
  IF stored IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE format('SELECT %s, archived_at IS NOT NULL FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
      CASE WHEN stored ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END, stored->>'physicalTableName')
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record; END $$;

-- What became of a record that was made, whoever did it: 'archived', 'turnedBack' (every entry of it has its opposite) or
-- 'voided' (a bill or an invoice, also one that wrote no entry): then it is taken back. 'issued': such a paper that stands
-- past its draft, which only its own void takes back. NULL: it stands as it was made.
CREATE FUNCTION north_star_internal.row_made_back(company uuid, entity text, record uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stored jsonb; item jsonb; state text; BEGIN
  IF (SELECT r.archived FROM north_star_internal.row_made_record(entity, record) r) THEN RETURN 'archived'; END IF;
  SELECT o#>'{openItem,item}' INTO item FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE (p.tenant_id, p.environment_id) = (t, e) AND o#>>'{openItem,item,entityId}' = entity AND o#>'{openItem,item,states}' IS NOT NULL LIMIT 1;
  IF item IS NOT NULL THEN
    SELECT v INTO stored FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v->>'entityId' = entity LIMIT 1;
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3)',
        north_star_internal.ledger_bound_column(stored, item->>'stateFieldId'), stored->>'physicalTableName')
      INTO state USING t, e, record;
    RETURN CASE state WHEN item#>>'{states,void}' THEN 'voided' WHEN item#>>'{states,draft}' THEN NULL ELSE 'issued' END; END IF;
  RETURN (SELECT 'turnedBack' FROM platform.ledger_entries x LEFT JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.reverses_entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) = (t, e, company, entity, record)
        AND x.reverses_entry_id IS NULL
      HAVING count(*) > 0 AND bool_and(v.entry_id IS NOT NULL)); END $$;

-- Asked at commit. Undone: what was made is taken back.
CREATE FUNCTION north_star_internal.row_make_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT NEW.live AND coalesce(north_star_internal.row_made_back(NEW.company_id, NEW.record_type_id, NEW.record_id), 'issued') = 'issued' THEN
    RAISE EXCEPTION 'rowMake.notTakenBack'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER row_make_whole AFTER UPDATE ON platform.row_makes DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.row_make_whole();

-- Keeps one make. `made`: {makeId, thing, rowKey, sourceId, recordTypeId, recordId, books, ruleId, rule, proof, byItself}.
CREATE FUNCTION platform.row_make_keep(released uuid, company uuid, made jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; r record; BEGIN
  IF person IS NULL OR north_star_internal.is_not_a_person(t, e, person)
     OR north_star_internal.ledger_company_live(company, false) IS NULL
     OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RAISE EXCEPTION 'rowMake.refused' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM north_star_internal.row_made_record(made->>'recordTypeId', (made->>'recordId')::uuid);
  -- It is there, of this company and no shared one, and this person made it just now.
  IF NOT FOUND OR r.archived OR r.company IS DISTINCT FROM row_make_keep.company
     OR NOT EXISTS (SELECT FROM platform.record_writer_attempts m
       JOIN platform.trust_business_change_documents d ON (d.tenant_id, d.environment_id) = (m.tenant_id, m.environment_id)
       WHERE m.transaction_id = pg_current_xact_id() AND m.mode IN ('commit', 'rehearsal')
         AND (m.tenant_id, m.environment_id, m.principal_id) = (t, e, person) AND d.execution_principal_id = person
         AND (d.record_type, d.record_id, d.revision) = (made->>'recordTypeId', made->>'recordId', 1)
         AND d.recorded_at >= transaction_timestamp()) THEN
    RAISE EXCEPTION 'rowMake.refused' USING ERRCODE = '42501'; END IF;
  INSERT INTO platform.row_makes (tenant_id, environment_id, company_id, make_id, thing, row_key, source_id, record_type_id, record_id,
      books, rule_id, rule, proof, by_itself, release_id, principal_id, request_id)
    VALUES (t, e, company, (made->>'makeId')::uuid, made->>'thing', made->>'rowKey', made->>'sourceId', made->>'recordTypeId',
      (made->>'recordId')::uuid, (made->>'books')::boolean, made->>'ruleId', made->'rule', made->'proof', (made->>'byItself')::boolean,
      released, person, current_setting('north_star.request_id', true)::uuid);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'rowMake.taken'; END $$;

-- Whether this person may read a record type here.
CREATE FUNCTION north_star_internal.row_make_reader(released uuid, company uuid, entity text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
      'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE q->>'sourceEntityId' = $3 AND q->>'lifecycle' = 'active' AND q->>'queryType' = 'list'
      AND north_star_internal.ledger_may($2, q->>'permissionId', $3))
$$;
-- One make, for its undo. With `marks` it is marked undone, first of all; the record is taken back by its own act after
-- it, which is asked at commit.
CREATE FUNCTION platform.row_make_undo(released uuid, company uuid, make uuid, marks boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; m platform.row_makes; BEGIN
  SELECT * INTO m FROM platform.row_makes x WHERE (x.tenant_id, x.environment_id, x.company_id, x.make_id) = (t, e, company, make) FOR UPDATE;
  IF NOT FOUND OR person IS NULL OR north_star_internal.is_not_a_person(t, e, person)
     OR NOT north_star_internal.row_make_reader(released, company, m.record_type_id) THEN
    RAISE EXCEPTION 'rowMake.refused' USING ERRCODE = '42501'; END IF;
  IF marks THEN
  IF NOT m.live THEN RAISE EXCEPTION 'rowMake.undone'; END IF;
  UPDATE platform.row_makes x SET live = false, undone_principal_id = person, undone_at = clock_timestamp(),
      undone_request_id = current_setting('north_star.request_id', true)::uuid
    WHERE (x.tenant_id, x.environment_id, x.make_id) = (t, e, make); END IF;
  RETURN jsonb_build_object('thing', m.thing, 'rowKey', m.row_key, 'recordTypeId', m.record_type_id, 'recordId', m.record_id, 'books', m.books,
    'ruleId', m.rule_id, 'rule', m.rule, 'live', m.live, 'undoneRequest', m.undone_request_id,
    'back', north_star_internal.row_made_back(company, m.record_type_id, m.record_id)); END $$;

-- The list of makes. A row stands for the record that was made; whose type this person may not read is left out.
CREATE FUNCTION north_star_internal.row_makes_source(company uuid, released uuid)
RETURNS TABLE (row_id text, thing text, row_key text, record_type_id text, record_id uuid, rule_id text, rule_label text, books text,
  by_itself text, made_on date, made_by text, stands text, undone_on date, undone_by text, said jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH here AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  mine AS MATERIALIZED (SELECT m.* FROM platform.row_makes m, here WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company)),
  -- Set apart, so that the right is asked once for each type and not once for each make.
  types AS MATERIALIZED (SELECT DISTINCT record_type_id FROM mine),
  seen AS MATERIALIZED (SELECT k.record_type_id FROM types k WHERE north_star_internal.row_make_reader(released, company, k.record_type_id))
  SELECT m.make_id::text, m.thing, m.row_key, m.record_type_id, m.record_id, m.rule_id, m.rule->>'label', CASE WHEN m.books THEN 'yes' ELSE 'no' END,
      CASE WHEN m.by_itself THEN 'yes' ELSE 'no' END, north_star_internal.ledger_business_day(company, m.made_at), a.display_name,
      CASE WHEN m.live THEN 'stands' ELSE 'undone' END,
      CASE WHEN m.undone_at IS NOT NULL THEN north_star_internal.ledger_business_day(company, m.undone_at) END, b.display_name,
      -- What the person said each part goes to, where the rule left that to them: it stands in the record too.
      CASE WHEN jsonb_typeof(m.proof->'parts') = 'array' THEN m.proof->'parts' END
    FROM mine m LEFT JOIN platform.staff_accounts a ON (a.tenant_id, a.environment_id, a.principal_id) = (m.tenant_id, m.environment_id, m.principal_id)
    LEFT JOIN platform.staff_accounts b ON (b.tenant_id, b.environment_id, b.principal_id) = (m.tenant_id, m.environment_id, m.undone_principal_id)
    WHERE m.record_type_id IN (SELECT s.record_type_id FROM seen s)
$$;

-- THE BANK'S HALF. A line that something was made of is bound (from 0413).
CREATE FUNCTION north_star_internal.bank_line_made(line uuid, booked boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.row_makes m WHERE (m.tenant_id, m.environment_id, m.thing, m.row_key)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), 'northstar.bank:thing.line', $1::text)
    AND m.live AND (m.books OR NOT $2))
$$;
-- What bank_line_bound said in 0413: on a statement, or matched. A record that books nothing leaves a line untold, so
-- the review of a month still counts it (from 0412, with this word in the place of the other).
CREATE FUNCTION north_star_internal.bank_line_told(line uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_statement_lines s
    WHERE (s.tenant_id, s.environment_id, s.line_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $1) AND s.held)
    OR EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.line_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND m.live)
$$;
CREATE OR REPLACE FUNCTION north_star_internal.bank_line_bound(line uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.bank_line_told($1) OR north_star_internal.bank_line_made($1, false)
$$;
CREATE OR REPLACE FUNCTION platform.bank_completion_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE args jsonb; r platform.bank_reconciliations; items jsonb; figures jsonb; BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile') THEN
    RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object'
     OR arguments - 'bankAccountId' - 'currency' - 'outstanding' <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<resolved>> BEGIN
    PERFORM north_star_internal.bank_known_entries(company, arguments->'outstanding', 'bank.outstandingRefused');
    args := north_star_internal.bank_resolve(company, arguments, 'complete');
    -- Read, not locked: the apply locks and re-checks everything shown here.
    SELECT * INTO r FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text, x.state)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
           args->>'reconciliationId', 'open');
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.reconciliationUnavailable'; END IF;
    items := north_star_internal.bank_outstanding(r, coalesce(args->'outstanding', '[]'));
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1))
      || CASE WHEN position(':' IN SQLERRM) > 0
           THEN jsonb_build_object('detail', btrim(substr(SQLERRM, position(':' IN SQLERRM) + 1))) ELSE '{}' END; END resolved;
  figures := north_star_internal.bank_figures(r, items);
  RETURN jsonb_build_object('reconciliationId', r.reconciliation_id, 'revision', r.revision, 'currency', r.currency_code,
    'reviewToken', north_star_internal.bank_review_token(r, items),
    'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = r.currency_code),
    'periodStart', to_char(r.period_start, 'YYYY-MM-DD'), 'periodEnd', to_char(r.period_end, 'YYYY-MM-DD'),
    'items', items, 'outstandingItems', figures->'outstandingItems', 'outstanding', figures->'outstanding',
    'difference', figures->'difference', 'unmatchedLines', figures->'unmatchedLines',
    'notHeld', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code)
        = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code) AND l.live AND l.day BETWEEN r.period_start AND r.period_end
      AND NOT north_star_internal.bank_line_told(l.line_id))); END $$;
-- From 0413: a line that something was made of does not go either, whatever withdraws it.
CREATE OR REPLACE FUNCTION north_star_internal.bank_lines_matched_stay() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.line_id) = (NEW.tenant_id, NEW.environment_id, NEW.line_id) AND m.live) THEN
    RAISE EXCEPTION 'bank.lineMatched'; END IF;
  IF north_star_internal.bank_line_made(NEW.line_id, false) THEN RAISE EXCEPTION 'bank.lineBooked'; END IF;
  RETURN NEW; END $$;

-- From 0413: a line that was booked is let go only by the undo of the booking.
CREATE OR REPLACE FUNCTION north_star_internal.bank_match_undo(released uuid, s platform.bank_match_sets, invocation uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  legs jsonb; written uuid; posted uuid; BEGIN
  IF s.undone_at IS NOT NULL THEN RAISE EXCEPTION 'bank.matchUndone'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set)
      AND m.live AND north_star_internal.bank_line_made(m.line_id, true)) THEN RAISE EXCEPTION 'bank.lineBooked'; END IF;
  SELECT p.entry_id INTO posted FROM platform.bank_line_posts p JOIN platform.bank_reconciliation_matches m
      ON (m.tenant_id, m.environment_id, m.entry_id) = (p.tenant_id, p.environment_id, p.entry_id) AND m.live
    WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set) AND p.live;
  IF s.difference_entry IS NOT NULL THEN
    SELECT jsonb_agg(jsonb_build_object('accountId', j.account_id, 'side', CASE j.side WHEN 'D' THEN 'C' ELSE 'D' END, 'amount', j.amount)
        ORDER BY j.line_number) INTO legs
      FROM platform.ledger_lines j WHERE (j.tenant_id, j.environment_id, j.entry_id) = (t, e, s.difference_entry);
    written := north_star_internal.ledger_write_entry(released, s.company_id, 'manual', jsonb_build_object('civil',
        to_char(greatest(north_star_internal.ledger_business_day(s.company_id, clock_timestamp()), (SELECT x.accounting_date FROM platform.ledger_entries x
          WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, s.difference_entry))), 'YYYY-MM-DD')), s.currency_code, legs,
      jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.differenceUndo'), NULL); END IF;
  UPDATE platform.bank_reconciliation_matches m SET live = false, unmatch_invocation_id = invocation
    WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set);
  UPDATE platform.bank_match_sets x SET undone_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid,
      undone_invocation_id = invocation, undone_at = clock_timestamp(), undo_entry = written
    WHERE (x.tenant_id, x.environment_id, x.match_set) = (t, e, s.match_set);
  IF posted IS NOT NULL THEN written := north_star_internal.bank_reverse_post(released, s.company_id, posted, invocation); END IF;
  RETURN written; END $$;

-- From 0413, `held` alone: a line that something was made of is held as a matched one is, so a later file is told
-- before the yes that it stays, and neither replaces it nor finds it missing.
CREATE OR REPLACE FUNCTION north_star_internal.bank_lines_plan(company uuid, account uuid, currency text, lines jsonb,
  first date, last date, whole boolean, says jsonb, starting uuid)
RETURNS TABLE (n integer, day date, amount bigint, words text, bank_number text, verdict text, line_id uuid, late boolean)
-- Nothing tells the planner how long a list is, so it takes each for a short one and goes
-- through them pair by pair, 7 s for 5,000 lines. Hashed, as the reports of 0404.
LANGUAGE plpgsql STABLE ROWS 5000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY
  WITH came AS MATERIALIZED (SELECT x.n::integer AS n, (l->>'date')::date AS day, (l->>'amount')::bigint AS amount,
        l->>'description' AS words, nullif(l->>'number', '') AS num,
        lower(btrim(regexp_replace(l->>'description', '\s+', ' ', 'g'))) AS alike
      FROM jsonb_array_elements($4) WITH ORDINALITY AS x(l, n)),
    stands AS MATERIALIZED (SELECT s.line_id, s.day, s.amount, s.words, s.bank_number AS num,
        lower(btrim(regexp_replace(s.words, '\s+', ' ', 'g'))) AS alike, i.recorded_at, s.place,
        b.line_id IS NOT NULL OR coalesce(k.matched, 0) <> 0 OR y.row_key IS NOT NULL AS held
      FROM platform.bank_lines s JOIN platform.bank_imports i
        ON (i.tenant_id, i.environment_id, i.import_id) = (s.tenant_id, s.environment_id, s.import_id)
      LEFT JOIN platform.bank_statement_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (s.tenant_id, s.environment_id, s.line_id) AND b.held
      LEFT JOIN platform.bank_line_totals k ON (k.tenant_id, k.environment_id, k.line_id) = (s.tenant_id, s.environment_id, s.line_id)
      LEFT JOIN (SELECT DISTINCT m.row_key FROM platform.row_makes m WHERE (m.tenant_id, m.environment_id, m.company_id, m.thing)
          = (t, e, $1, 'northstar.bank:thing.line') AND m.live) y ON y.row_key = s.line_id::text
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.account_id, s.currency_code) = (t, e, $1, $2, $3) AND s.live
        AND (s.day BETWEEN $5 AND $6 OR s.bank_number IN (SELECT c.num FROM came c WHERE c.num IS NOT NULL))),
    -- The bank's number proves the same line only with the same day and amount.
    by_number AS MATERIALIZED (SELECT DISTINCT ON (c.n) c.n, s.line_id FROM came c JOIN stands s ON (s.num, s.day, s.amount) = (c.num, c.day, c.amount)
      ORDER BY c.n, s.recorded_at, s.place, s.line_id),
    came_1 AS MATERIALIZED (SELECT * FROM came c WHERE NOT EXISTS (SELECT FROM by_number x WHERE x.n = c.n)),
    stands_1 AS MATERIALIZED (SELECT * FROM stands s WHERE NOT EXISTS (SELECT FROM by_number x WHERE x.line_id = s.line_id)),
    -- Neither has a number: counted by day, amount and words.
    counted AS MATERIALIZED (SELECT c.n, s.line_id
      FROM (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount, x.alike ORDER BY x.n) AS nth FROM came_1 x WHERE x.num IS NULL) c
      JOIN (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount, x.alike ORDER BY x.recorded_at, x.place, x.line_id) AS nth
          FROM stands_1 x WHERE x.num IS NULL) s ON (s.day, s.amount, s.alike, s.nth) = (c.day, c.amount, c.alike, c.nth)),
    came_2 AS MATERIALIZED (SELECT * FROM came_1 c WHERE NOT EXISTS (SELECT FROM counted x WHERE x.n = c.n)),
    stands_2 AS MATERIALIZED (SELECT * FROM stands_1 s WHERE NOT EXISTS (SELECT FROM counted x WHERE x.line_id = s.line_id)),
    -- The day and amount of a line that this list does not show by its own number: other
    -- words, another number, or a number on one side only. Counted too.
    near AS MATERIALIZED (SELECT c.n, s.line_id
      FROM (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount ORDER BY x.n) AS nth FROM came_2 x) c
      JOIN (SELECT x.*, row_number() OVER (PARTITION BY x.day, x.amount ORDER BY x.recorded_at, x.place, x.line_id) AS nth FROM stands_2 x) s
        ON (s.day, s.amount, s.nth) = (c.day, c.amount, c.nth)),
    came_3 AS MATERIALIZED (SELECT * FROM came_2 c WHERE NOT EXISTS (SELECT FROM near x WHERE x.n = c.n)),
    stands_3 AS MATERIALIZED (SELECT s.*, ($7 OR (s.day > $5 AND s.day < $6)) AND s.day BETWEEN $5 AND $6 AS shown
      FROM stands_2 s WHERE NOT EXISTS (SELECT FROM near x WHERE x.line_id = s.line_id)),
    -- The same number with another day or amount. A number that several lines here have, as
    -- the reference of a contract, says nothing.
    renumbered AS MATERIALIZED (SELECT c.n, s.line_id, s.held FROM came_3 c JOIN stands_3 s ON s.num = c.num
      WHERE (SELECT count(*) FROM stands x WHERE x.num = c.num) = 1),
    -- The same words and amount, on a day this list shows whole and without it: it moved.
    moved AS MATERIALIZED (SELECT c.n, s.line_id, s.held
      FROM (SELECT x.*, row_number() OVER (PARTITION BY x.amount, x.alike ORDER BY x.day, x.n) AS nth
          FROM came_3 x WHERE NOT EXISTS (SELECT FROM renumbered y WHERE y.n = x.n)) c
      JOIN (SELECT x.*, row_number() OVER (PARTITION BY x.amount, x.alike ORDER BY x.day, x.recorded_at, x.place, x.line_id) AS nth
          FROM stands_3 x WHERE x.shown AND NOT x.held AND NOT EXISTS (SELECT FROM renumbered y WHERE y.line_id = x.line_id)) s
        ON (s.amount, s.alike, s.nth) = (c.amount, c.alike, c.nth) AND abs(c.day - s.day) <= 7),
    other AS MATERIALIZED (SELECT * FROM renumbered UNION ALL SELECT * FROM moved),
    missing AS MATERIALIZED (SELECT s.* FROM stands_3 s WHERE s.shown AND NOT s.held AND NOT EXISTS (SELECT FROM other x WHERE x.line_id = s.line_id)),
    edges AS MATERIALIZED (SELECT d.day FROM (VALUES ($5), ($6)) d(day)
      WHERE NOT $7
        AND EXISTS (SELECT FROM platform.bank_imports i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code, i.state) = (t, e, $1, $2, $3, 'stands')
            AND (d.day = $5 AND i.last_day = d.day OR d.day = $6 AND i.first_day = d.day))
        AND NOT EXISTS (SELECT FROM platform.bank_imports i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code, i.state) = (t, e, $1, $2, $3, 'stands')
            AND (d.day > i.first_day AND d.day < i.last_day OR i.whole AND d.day BETWEEN i.first_day AND i.last_day)))
  SELECT q.n, q.day, q.amount, q.words, q.num, q.verdict, CASE WHEN q.verdict <> 'new' THEN q.found END,
      q.verdict IN ('new', 'changed') AND EXISTS (SELECT FROM platform.bank_reconciliations r
        WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code) = (t, e, $1, $2, $3)
          AND r.state <> 'discarded' AND r.reconciliation_id IS DISTINCT FROM $9 AND q.day BETWEEN r.period_start AND r.period_end)
    FROM (
      SELECT c.n, c.day, c.amount, c.words, c.num, coalesce(x.line_id, k.line_id, w.line_id, o.line_id) AS found, CASE
          WHEN x.line_id IS NOT NULL THEN 'here'
          WHEN k.line_id IS NOT NULL AND NOT EXISTS (SELECT FROM edges g WHERE g.day = c.day) THEN 'here'
          WHEN coalesce(k.line_id, w.line_id) IS NOT NULL THEN CASE north_star_internal.bank_said($8, 'again', c.n::text)
            WHEN 'same' THEN 'here' WHEN 'other' THEN 'new' ELSE 'askAgain' END
          WHEN o.line_id IS NOT NULL THEN CASE north_star_internal.bank_said($8, 'changed', c.n::text)
            WHEN 'changed' THEN CASE WHEN o.held THEN 'bound' ELSE 'changed' END WHEN 'other' THEN 'new' ELSE 'askChanged' END
          ELSE 'new' END AS verdict
        FROM came c LEFT JOIN by_number x ON x.n = c.n LEFT JOIN counted k ON k.n = c.n LEFT JOIN near w ON w.n = c.n
        LEFT JOIN other o ON o.n = c.n
      UNION ALL
      SELECT NULL, s.day, s.amount, s.words, s.num, s.line_id, coalesce(north_star_internal.bank_said($8, 'missing', s.line_id::text), 'askMissing')
        FROM missing s) q
    ORDER BY q.n NULLS LAST, q.day, q.found; END $$;

-- Asked at commit: a make that books a line stands exactly while the line is matched with an entry of its record.
CREATE FUNCTION north_star_internal.bank_make_tied() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE stands boolean; BEGIN
  SELECT m.live INTO stands FROM platform.row_makes m WHERE (m.tenant_id, m.environment_id, m.make_id) = (NEW.tenant_id, NEW.environment_id, NEW.make_id);
  IF stands IS DISTINCT FROM EXISTS (SELECT FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
        ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.line_id::text) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.row_key) AND m.live
        AND (x.source_type_id, x.record_id) = (NEW.record_type_id, NEW.record_id)) THEN RAISE EXCEPTION 'rowMake.notTied'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER bank_make_tied AFTER INSERT OR UPDATE ON platform.row_makes DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.books AND NEW.thing = 'northstar.bank:thing.line') EXECUTE FUNCTION north_star_internal.bank_make_tied();

-- Takes what a booking of one line holds, in the order of 0413: the company, the account, the reconciliation; and tells the
-- entry of a record on the line's own account, or the match that ties the line to it. NULL for who may not match here; by
-- the tick of who prepares the month nothing is booked, so the tick is not asked.
CREATE FUNCTION platform.bank_row_hold(company uuid, released uuid, pinned_fence bigint, line text, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  l platform.bank_lines; state text; stood bigint; master text; BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile') THEN RETURN NULL; END IF;
  -- As the record that is made next takes it (0414, bank_match_hold): taken shared now and so later, two presses at two
  -- lines would each hold a share and wait for the other.
  SELECT v->>'physicalTableName' INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v
    WHERE v ? 'legalEntityMaster';
  EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) FOR NO KEY UPDATE) c', master)
    USING t, e, company;
  stood := north_star_internal.ledger_company_live(company, false);
  SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.line_id::text) = (t, e, company, line);
  IF NOT FOUND THEN RETURN jsonb_build_object('refused', 'bank.lineUnavailable'); END IF;
  PERFORM north_star_internal.bank_account_lock(company, l.account_id, false);
  SELECT r.state INTO state FROM platform.bank_reconciliations r JOIN platform.bank_statement_lines h
      ON (h.tenant_id, h.environment_id, h.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id)
    WHERE (h.tenant_id, h.environment_id, h.line_id) = (t, e, l.line_id) AND h.held FOR UPDATE OF r;
  -- Behind the lock: it may have been taken back or matched while this waited.
  SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.line_id) = (t, e, l.line_id);
  IF NOT l.live THEN RETURN jsonb_build_object('refused', 'bank.lineUnavailable'); END IF;
  RETURN jsonb_build_object('company', stood, 'left', north_star_internal.bank_line_left(l.line_id)::text, 'amount', l.amount::text, 'finished', coalesce(state = 'completed', false),
    'entries', (SELECT coalesce(jsonb_agg(jsonb_build_object('entryId', j.entry_id, 'lineNumber', j.line_number,
        'left', north_star_internal.bank_entry_left(company, j.entry_id, j.line_number)::text) ORDER BY x.entry_number, j.line_number), '[]')
      FROM platform.ledger_lines j JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
      WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code) = (t, e, company, l.account_id, l.currency_code)
        AND (x.source_type_id, x.record_id) = (entity, record)),
    'matchSet', (SELECT m.match_set FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
          ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.line_id) = (t, e, company, l.line_id) AND m.live
        AND (x.source_type_id, x.record_id) = (entity, record) LIMIT 1)); END $$;

-- What a rule names, before anybody agrees to it and before it is booked: what the accounts of these numbers are called here,
-- and whether an entry may be booked on them by hand. NULL for who posts no entry in this company.
CREATE FUNCTION platform.row_rule_accounts(company uuid, released uuid, codes text[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
     OR north_star_internal.ledger_company_live(company, false) IS NULL
     OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(a.account_code, jsonb_build_object('label', a.label, 'stands',
        CASE WHEN NOT a.active THEN 'closed' WHEN r.control_subledger_id IS NOT NULL THEN 'kept' ELSE 'open' END)), '{}')
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.account_code = ANY (codes)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.row_makes_guard(), north_star_internal.row_made_record(text,uuid),
  north_star_internal.row_made_back(uuid,text,uuid),
  north_star_internal.row_make_whole(), north_star_internal.row_make_reader(uuid,uuid,text), north_star_internal.row_makes_source(uuid,uuid),
  north_star_internal.bank_line_made(uuid,boolean), north_star_internal.bank_line_told(uuid), north_star_internal.bank_make_tied(),
  platform.row_make_keep(uuid,uuid,jsonb), platform.row_make_undo(uuid,uuid,uuid,boolean), platform.row_rule_accounts(uuid,uuid,text[]),
  platform.bank_row_hold(uuid,uuid,bigint,text,text,uuid) FROM PUBLIC;
-- The four on the owner's list.
GRANT EXECUTE ON FUNCTION platform.row_make_keep(uuid,uuid,jsonb), platform.row_make_undo(uuid,uuid,uuid,boolean), platform.row_rule_accounts(uuid,uuid,text[]),
  platform.bank_row_hold(uuid,uuid,bigint,text,text,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.row_makes_source(uuid,uuid) TO north_star_module_runtime;
