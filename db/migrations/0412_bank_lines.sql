-- BANK-LINES-1: the lines of a bank account as rows of their own, however they came.
--
-- Until now a statement line lived inside a reconciliation, and typing a statement was
-- what opened one. Here an account has statement lines, a statement comes in by itself,
-- and a reconciliation points at the lines of its days.
--   * bank_lines: one row for each line, by a key that lives as long as the line. Its day,
--     amount, words and number never change: a line that changed is a new one that
--     `replaces` the old, and one that went is withdrawn. Nothing is deleted.
--   * A real line is never dropped or replaced in silence: what cannot be told is asked.
--   * Amounts are signed minor units, plus is a debit of the account: money in is plus,
--     money out is minus. An account that owes is the same: a purchase is minus, paying it
--     is plus, 500.00 owed is -500.00. So no figure of a reconciliation changes.
--   * "Has statement lines" is said of an account by the company. It may be any asset or
--     liability account that a journal may post to. Cash accounts have it from the start.
--   * No entry is written here: a line is what a bank says, never a posting.
-- Bringing in, taking back and naming an account are the operation that starts a
-- reconciliation, with a word that says which: the same right, the same single-use
-- grant, the same function. No permission is granted to any role. Three new functions
-- are read by the logins that read the bank today (at the end).
--
-- Lock order: as 0199, with the account's own row (bank_account_lock) after the company
-- and before the reconciliation.

CREATE TABLE platform.bank_statement_accounts (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  -- False: it takes no more lines; what came stays.
  takes boolean NOT NULL DEFAULT true,
  -- How its files are read, as a person said it once.
  layout jsonb CHECK (layout IS NULL OR (jsonb_typeof(layout) = 'object' AND length(layout::text) <= 4000)),
  principal_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, account_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts
);

CREATE TABLE platform.bank_imports (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  import_id uuid NOT NULL,
  account_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  -- file: read by code. read: read from a paper by the reader, never certain.
  -- statement: typed or pasted where a reconciliation was started.
  way text NOT NULL CHECK (way IN ('file','read','statement')),
  file_name text CHECK (file_name IS NULL OR char_length(file_name) BETWEEN 1 AND 200),
  -- Told beside what was found, and it decides nothing: lines are compared.
  file_sha256 text CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  first_day date CHECK (isfinite(first_day)),
  last_day date CHECK (isfinite(last_day)),
  -- Its first and last day are shown whole, not perhaps in part.
  whole boolean NOT NULL,
  opening_balance bigint,
  closing_balance bigint,
  closing_day date CHECK (isfinite(closing_day)),
  lines_came integer NOT NULL CHECK (lines_came >= 0),
  lines_here integer NOT NULL CHECK (lines_here >= 0),
  reconciliation_id uuid,
  state text NOT NULL DEFAULT 'stands' CHECK (state IN ('stands','takenBack')),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  back_reason text CHECK (back_reason IS NULL OR (char_length(back_reason) BETWEEN 1 AND 500 AND btrim(back_reason) <> '')),
  back_principal_id uuid,
  back_invocation_id uuid,
  back_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, import_id),
  CHECK (last_day >= first_day AND (first_day IS NULL) = (last_day IS NULL)),
  CHECK ((closing_balance IS NULL) = (closing_day IS NULL)),
  -- What was read from a paper stands on both balances or not at all.
  CHECK (way <> 'read' OR (opening_balance IS NOT NULL AND closing_balance IS NOT NULL)),
  CHECK ((state = 'takenBack') = (back_reason IS NOT NULL) AND (state = 'takenBack') = (back_principal_id IS NOT NULL)
    AND (state = 'takenBack') = (back_invocation_id IS NOT NULL) AND (state = 'takenBack') = (back_at IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, reconciliation_id) REFERENCES platform.bank_reconciliations
);
CREATE INDEX bank_imports_of_account ON platform.bank_imports
  (tenant_id, environment_id, company_id, account_id, currency_code, first_day) WHERE state = 'stands';
CREATE UNIQUE INDEX bank_imports_of_reconciliation ON platform.bank_imports
  (tenant_id, environment_id, reconciliation_id) WHERE reconciliation_id IS NOT NULL;

CREATE TABLE platform.bank_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  line_id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  import_id uuid NOT NULL,
  -- Its place in what brought it.
  place integer NOT NULL CHECK (place >= 1),
  day date NOT NULL CHECK (isfinite(day)),
  amount bigint NOT NULL CHECK (amount <> 0),
  words text NOT NULL CHECK (char_length(words) <= 500),
  bank_number text CHECK (bank_number IS NULL OR char_length(bank_number) BETWEEN 1 AND 200),
  replaces uuid,
  live boolean NOT NULL DEFAULT true,
  -- changed: another stands for it. gone: a later file no longer shows it, and a person
  -- said so. Both by `gone_import_id`, and they stand up again when that is taken back.
  gone_reason text CHECK (gone_reason IN ('changed','gone','takenBack','discarded')),
  gone_import_id uuid,
  gone_principal_id uuid,
  gone_invocation_id uuid,
  gone_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, line_id),
  -- What a reconciliation keeps of a line can never differ from the line.
  UNIQUE (tenant_id, environment_id, line_id, day, amount, words),
  CHECK (live = (gone_reason IS NULL) AND live = (gone_principal_id IS NULL) AND live = (gone_invocation_id IS NULL)
    AND live = (gone_at IS NULL) AND ((gone_reason IN ('changed','gone')) IS TRUE) = (gone_import_id IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, import_id) REFERENCES platform.bank_imports,
  FOREIGN KEY (tenant_id, environment_id, gone_import_id) REFERENCES platform.bank_imports,
  FOREIGN KEY (tenant_id, environment_id, replaces) REFERENCES platform.bank_lines (tenant_id, environment_id, line_id)
);
CREATE INDEX bank_lines_by_day ON platform.bank_lines
  (tenant_id, environment_id, company_id, account_id, currency_code, day) WHERE live;
CREATE INDEX bank_lines_of_import ON platform.bank_lines (tenant_id, environment_id, import_id);
CREATE INDEX bank_lines_gone_by ON platform.bank_lines (tenant_id, environment_id, gone_import_id) WHERE gone_import_id IS NOT NULL;
CREATE INDEX bank_lines_by_number ON platform.bank_lines
  (tenant_id, environment_id, company_id, account_id, currency_code, bank_number) WHERE live AND bank_number IS NOT NULL;

-- The line of a reconciliation becomes a pointer at such a line. It keeps its copy of
-- the day, the amount and the words, tied by the key over all of them.
DROP TRIGGER bank_statement_lines_append_only ON platform.bank_statement_lines;
ALTER TABLE platform.bank_statement_lines ADD COLUMN line_id uuid, ADD COLUMN held boolean NOT NULL DEFAULT true;

-- The reconciliations of today: one coming-in each, its lines in their order.
INSERT INTO platform.bank_imports (tenant_id, environment_id, company_id, import_id, account_id, currency_code, way,
    first_day, last_day, whole, opening_balance, closing_balance, closing_day, lines_came, lines_here,
    reconciliation_id, principal_id, invocation_id, recorded_at)
  SELECT r.tenant_id, r.environment_id, r.company_id, gen_random_uuid(), r.bank_account_id, r.currency_code, 'statement',
      r.period_start, r.period_end, true, r.opening_balance, r.closing_balance, r.period_end,
      (SELECT count(*) FROM platform.bank_statement_lines s
        WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id)), 0,
      r.reconciliation_id, v.principal_id, v.invocation_id, v.recorded_at
    FROM platform.bank_reconciliations r JOIN platform.bank_reconciliation_events v
      ON (v.tenant_id, v.environment_id, v.reconciliation_id, v.event_number) = (r.tenant_id, r.environment_id, r.reconciliation_id, 1);
UPDATE platform.bank_statement_lines SET line_id = gen_random_uuid();
INSERT INTO platform.bank_lines (tenant_id, environment_id, company_id, line_id, account_id, currency_code, import_id,
    place, day, amount, words)
  SELECT s.tenant_id, s.environment_id, s.company_id, s.line_id, i.account_id, i.currency_code, i.import_id,
      s.line_number, s.statement_date, s.amount, s.description
    FROM platform.bank_statement_lines s JOIN platform.bank_imports i
      ON (i.tenant_id, i.environment_id, i.reconciliation_id) = (s.tenant_id, s.environment_id, s.reconciliation_id);
-- Of a discarded one the lines went with it.
UPDATE platform.bank_imports i SET state = 'takenBack', back_reason = v.reason, back_principal_id = v.principal_id,
    back_invocation_id = v.invocation_id, back_at = v.recorded_at
  FROM platform.bank_reconciliation_events v
  WHERE (v.tenant_id, v.environment_id, v.reconciliation_id, v.action) = (i.tenant_id, i.environment_id, i.reconciliation_id, 'discard');
UPDATE platform.bank_lines l SET live = false, gone_reason = 'discarded', gone_principal_id = i.back_principal_id,
    gone_invocation_id = i.back_invocation_id, gone_at = i.back_at
  FROM platform.bank_imports i
  WHERE (i.tenant_id, i.environment_id, i.import_id, i.state) = (l.tenant_id, l.environment_id, l.import_id, 'takenBack');
UPDATE platform.bank_statement_lines s SET held = false
  FROM platform.bank_reconciliations r
  WHERE (r.tenant_id, r.environment_id, r.reconciliation_id, r.state) = (s.tenant_id, s.environment_id, s.reconciliation_id, 'discarded');

ALTER TABLE platform.bank_statement_lines ALTER COLUMN line_id SET NOT NULL,
  ADD CONSTRAINT bank_statement_lines_line FOREIGN KEY (tenant_id, environment_id, line_id, statement_date, amount, description)
    REFERENCES platform.bank_lines (tenant_id, environment_id, line_id, day, amount, words);
-- A line is held by one reconciliation at most.
CREATE UNIQUE INDEX bank_statement_lines_held_once ON platform.bank_statement_lines
  (tenant_id, environment_id, line_id) WHERE held;

-- What a row may still become: a coming-in is taken back once; a line goes, and stands up
-- again only when the coming-in that replaced or withdrew it was taken back; a
-- reconciliation lets a line go once. Whether an account takes lines, how its files are
-- read may change.
CREATE FUNCTION north_star_internal.bank_line_rows_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE moving text[]; BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'bank.appendOnly'; END IF;
  moving := CASE TG_TABLE_NAME
    WHEN 'bank_statement_accounts' THEN ARRAY['takes','layout','principal_id','recorded_at']
    WHEN 'bank_imports' THEN ARRAY['state','back_reason','back_principal_id','back_invocation_id','back_at']
    WHEN 'bank_lines' THEN ARRAY['live','gone_reason','gone_import_id','gone_principal_id','gone_invocation_id','gone_at']
    ELSE ARRAY['held'] END;
  IF (to_jsonb(NEW) - moving) <> (to_jsonb(OLD) - moving)
     OR (TG_TABLE_NAME = 'bank_imports' AND NOT (to_jsonb(OLD)->>'state' = 'stands' AND to_jsonb(NEW)->>'state' = 'takenBack'))
     OR (TG_TABLE_NAME = 'bank_lines' AND NOT CASE WHEN (to_jsonb(OLD)->>'live')::boolean THEN NOT (to_jsonb(NEW)->>'live')::boolean
         ELSE (to_jsonb(NEW)->>'live')::boolean AND EXISTS (SELECT FROM platform.bank_imports i WHERE (i.tenant_id::text, i.environment_id::text,
           i.import_id::text, i.state) = (to_jsonb(OLD)->>'tenant_id', to_jsonb(OLD)->>'environment_id', to_jsonb(OLD)->>'gone_import_id', 'takenBack')) END)
     OR (TG_TABLE_NAME = 'bank_statement_lines' AND NOT ((to_jsonb(OLD)->>'held')::boolean AND NOT (to_jsonb(NEW)->>'held')::boolean)) THEN
    RAISE EXCEPTION 'bank.appendOnly'; END IF;
  RETURN NEW; END $$;
DO $guards$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['bank_statement_accounts','bank_imports','bank_lines','bank_statement_lines'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW
      EXECUTE FUNCTION north_star_internal.bank_line_rows_guard()', name || '_guard', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.bank_rows_frozen()', name || '_no_truncate', name); END LOOP;
  FOREACH name IN ARRAY ARRAY['bank_statement_accounts','bank_imports','bank_lines'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name); END LOOP; END $guards$;

-- Whether an account has statement lines: a cash account, or one the company said it of.
CREATE FUNCTION north_star_internal.bank_has_lines(company uuid, account uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1, $2)
      AND (a.kind_role_id = 'northstar.ledger:role.cash' OR EXISTS (SELECT FROM platform.bank_statement_accounts s
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id))))
$$;
-- The accounts a company may say it of: of what it has or owes, reached by a journal, and
-- not set aside for another of its own companies.
CREATE FUNCTION north_star_internal.bank_may_have_lines(company uuid, account uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1, $2) AND a.active
      AND k.role_class IN ('asset', 'liability') AND k.control_subledger_id IS NULL
      AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id)
          = (a.tenant_id, a.environment_id, a.company_id) AND a.account_id IN (d.due_from_account_id, d.due_to_account_id)))
$$;

-- From 0199: the active account of the company that has statement lines, FOR SHARE.
CREATE OR REPLACE FUNCTION north_star_internal.bank_account(company uuid, account uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, account)
      AND a.active AND north_star_internal.bank_has_lines(company, account) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.accountNotBank'; END IF; END $$;

-- The one lock of an account's lines, held to the end of the transaction. Whoever brings
-- in, takes back, starts or discards takes it alone; whoever only rests on lines that stand
-- (a match) takes it shared, so no line goes from under them. It is a key and no row,
-- because an account that was made this morning has no row of its own yet.
CREATE FUNCTION north_star_internal.bank_account_lock(company uuid, account uuid, shared boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE key bigint := pg_catalog.hashtextextended('bank.lines:' || north_star_internal.trusted_tenant_id() || ':'
    || north_star_internal.trusted_environment_id() || ':' || company || ':' || account, 0); BEGIN
  IF shared THEN PERFORM pg_catalog.pg_advisory_xact_lock_shared(key); ELSE PERFORM pg_catalog.pg_advisory_xact_lock(key); END IF; END $$;

-- Whether something rests on this line, so that it can neither change nor go.
CREATE FUNCTION north_star_internal.bank_line_bound(line uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_statement_lines s
    WHERE (s.tenant_id, s.environment_id, s.line_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $1) AND s.held)
$$;

-- What a person said of the lines nobody can tell: one answer for all of a kind, and the
-- lines that take the other one.
CREATE FUNCTION north_star_internal.bank_said(says jsonb, about text, line text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN $1->>$2 IS NULL THEN NULL WHEN ($1->($2 || 'But')) ? $3 THEN CASE $1->>$2
      WHEN 'same' THEN 'other' WHEN 'changed' THEN 'other' WHEN 'gone' THEN 'stays' WHEN 'stays' THEN 'gone'
      ELSE CASE $2 WHEN 'again' THEN 'same' ELSE 'changed' END END
    ELSE $1->>$2 END
$$;

-- What each line of a list is, beside the lines that stand. `first` and `last` are the
-- days the list shows, `whole` that it shows these two whole as well.
--   here       the same line stands already
--   new        it does not
--   changed    it stands for one that is here
--   bound      it would, and a reconciliation holds that one as it was
--   askAgain   it looks like one that is here, and may be one more
--   askChanged one that is here with another day or amount: changed, or another line?
-- and for lines that are here, with no number of the list (`n`):
--   askMissing the list shows that day whole and does not show it: gone, or does it stay?
--   gone, stays  as was said
-- A line without a number of the bank is counted, never compared one by one: three alike in
-- the list and two here is one new. Counting is right for a day that is shown whole. Where a
-- coming-in ends on the day this list begins with (or the other way round), and none shows
-- that day whole, a line alike is asked. Two lists that begin, or end, on one day are
-- counted: the later one shows all that the earlier did.
-- `late`: it is new, and its day lies in a reconciliation that adds up without it. It comes
-- in, held by none. `starting` is the reconciliation that is being started on these lines.
CREATE FUNCTION north_star_internal.bank_lines_plan(company uuid, account uuid, currency text, lines jsonb,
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
        lower(btrim(regexp_replace(s.words, '\s+', ' ', 'g'))) AS alike, i.recorded_at, s.place, b.line_id IS NOT NULL AS held
      FROM platform.bank_lines s JOIN platform.bank_imports i
        ON (i.tenant_id, i.environment_id, i.import_id) = (s.tenant_id, s.environment_id, s.import_id)
      LEFT JOIN platform.bank_statement_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (s.tenant_id, s.environment_id, s.line_id) AND b.held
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

-- The arguments of a coming-in, checked: what a person reads and what then happens are
-- worked out from the same ones.
CREATE FUNCTION north_star_internal.bank_came(company uuid, args jsonb,
  OUT account uuid, OUT currency text, OUT lines jsonb, OUT first date, OUT last date, OUT opening bigint, OUT closing bigint,
  OUT closing_day date)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE total numeric; BEGIN
  account := north_star_internal.bank_uuid(args->'bankAccountId');
  currency := args->>'currency';
  lines := args->'lines';
  IF NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = args->>'currency')
     OR coalesce(args->>'way', '') NOT IN ('file', 'read')
     OR coalesce(args->>'fileSha256', '') !~ '^[0-9a-f]{64}$'
     OR coalesce(char_length(args->>'fileName'), 0) NOT BETWEEN 1 AND 200
     OR coalesce(jsonb_typeof(args->'says'), 'object') <> 'object'
     OR coalesce(args->'says', '{}') - ARRAY['again','againBut','changed','changedBut','missing','missingBut'] <> '{}'
     OR coalesce(args#>>'{says,again}', 'same') NOT IN ('same', 'other') OR coalesce(args#>>'{says,changed}', 'other') NOT IN ('changed', 'other')
     OR coalesce(args#>>'{says,missing}', 'gone') NOT IN ('gone', 'stays')
     OR EXISTS (SELECT FROM unnest(ARRAY['againBut','changedBut','missingBut']) k WHERE coalesce(jsonb_typeof(args->'says'->k), 'array') <> 'array')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) > 20000
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE jsonb_typeof(l) IS DISTINCT FROM 'object'
       OR l - 'date' - 'amount' - 'description' - 'number' <> '{}' OR jsonb_typeof(l->'date') IS DISTINCT FROM 'string'
       OR jsonb_typeof(l->'description') IS DISTINCT FROM 'string' OR char_length(l->>'description') > 500
       OR coalesce(jsonb_typeof(l->'number'), 'null') NOT IN ('string', 'null') OR char_length(l->>'number') > 200) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF jsonb_array_length(lines) = 0 THEN RAISE EXCEPTION 'bank.noLines'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE north_star_internal.bank_minor(l->'amount') = 0 OR north_star_internal.bank_civil_date(l->>'date') IS NULL) THEN
    RAISE EXCEPTION 'bank.statementLineInvalid'; END IF;
  -- A number that stands twice is the number of no line.
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'number' <> '' GROUP BY l->>'number' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT min((l->>'date')::date), max((l->>'date')::date), sum((l->>'amount')::numeric) INTO first, last, total
    FROM jsonb_array_elements(lines) l;
  IF coalesce(jsonb_typeof(args->'openingBalance'), 'null') <> 'null' THEN opening := north_star_internal.bank_minor(args->'openingBalance'); END IF;
  IF coalesce(jsonb_typeof(args->'closingBalance'), 'null') <> 'null' THEN closing := north_star_internal.bank_minor(args->'closingBalance'); END IF;
  IF args->>'way' = 'read' AND (opening IS NULL OR closing IS NULL) THEN RAISE EXCEPTION 'bank.balancesRequired'; END IF;
  -- Of all lines of the file, those that stand already too: it is the file that adds up.
  IF closing - opening <> total THEN RAISE EXCEPTION 'bank.statementDoesNotAddUp: %', closing - opening - total; END IF;
  IF closing IS NOT NULL THEN
    closing_day := coalesce(north_star_internal.bank_civil_date(args->>'closingDay'), last); END IF; END $$;

-- What was found, as one text: the yes carries it, and the act finds it again under the
-- account's lock. Another text is another finding.
CREATE FUNCTION north_star_internal.bank_plan_token(company uuid, args jsonb, plan jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array($1, $2 - 'act' - 'expectedPlan' - 'layout', $3)::text, 'UTF8')), 'hex')
$$;

CREATE FUNCTION north_star_internal.bank_takes_lines(company uuid, account uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT s.takes FROM platform.bank_statement_accounts s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.account_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $1, $2)), north_star_internal.bank_has_lines($1, $2))
$$;

-- Keeps what a list brings: the coming-in, its new lines, and the new form of those that
-- changed. The caller holds the account's lock; nothing that is asked is left open here.
CREATE FUNCTION north_star_internal.bank_keep(company uuid, account uuid, currency text, lines jsonb, first date, last date,
  whole boolean, says jsonb, came jsonb, opening bigint, closing bigint, closing_day date, invocation uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; made uuid := gen_random_uuid(); plan jsonb; why text; BEGIN
  SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.n), '[]') INTO plan
    FROM north_star_internal.bank_lines_plan(company, account, currency, lines, first, last, whole, says,
      (came->>'reconciliationId')::uuid) p;
  IF EXISTS (SELECT FROM jsonb_array_elements(plan) p WHERE p->>'verdict' LIKE 'ask%') THEN RAISE EXCEPTION 'bank.linesUnsure'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(plan) p WHERE p->>'verdict' = 'bound') THEN RAISE EXCEPTION 'bank.lineBound'; END IF;
  INSERT INTO platform.bank_imports (tenant_id, environment_id, company_id, import_id, account_id, currency_code, way, file_name,
      file_sha256, first_day, last_day, whole, opening_balance, closing_balance, closing_day, lines_came, lines_here,
      reconciliation_id, principal_id, invocation_id)
    SELECT t, e, company, made, account, currency, came->>'way', came->>'fileName', came->>'fileSha256', first, last, whole,
      opening, closing, closing_day, count(*) FILTER (WHERE p->>'verdict' IN ('new', 'changed')),
      count(*) FILTER (WHERE p->>'verdict' = 'here'),
      (came->>'reconciliationId')::uuid, who, invocation
      FROM jsonb_array_elements(plan) p;
  FOREACH why IN ARRAY ARRAY['changed', 'gone'] LOOP
    UPDATE platform.bank_lines l SET live = false, gone_reason = why, gone_import_id = made, gone_principal_id = who,
        gone_invocation_id = invocation, gone_at = clock_timestamp()
      WHERE (l.tenant_id, l.environment_id) = (t, e) AND l.line_id = ANY (ARRAY(SELECT (p->>'line_id')::uuid
        FROM jsonb_array_elements(plan) p WHERE p->>'verdict' = why)); END LOOP;
  INSERT INTO platform.bank_lines (tenant_id, environment_id, company_id, account_id, currency_code, import_id, place, day, amount,
      words, bank_number, replaces)
    SELECT t, e, company, account, currency, made, (p->>'n')::integer, (p->>'day')::date, (p->>'amount')::bigint, p->>'words',
      p->>'bank_number', CASE p->>'verdict' WHEN 'changed' THEN (p->>'line_id')::uuid END
      FROM jsonb_array_elements(plan) p WHERE p->>'verdict' IN ('new', 'changed');
  RETURN made; END $$;

-- Withdraws what a coming-in brought. Lines it had replaced or withdrawn stand up again.
CREATE FUNCTION north_star_internal.bank_withdraw(coming uuid, why text, reason text, invocation uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; gone integer; BEGIN
  UPDATE platform.bank_imports i SET state = 'takenBack', back_reason = reason, back_principal_id = who, back_invocation_id = invocation,
      back_at = clock_timestamp()
    WHERE (i.tenant_id, i.environment_id, i.import_id) = (t, e, coming);
  UPDATE platform.bank_lines l SET live = false, gone_reason = why, gone_principal_id = who, gone_invocation_id = invocation,
      gone_at = clock_timestamp()
    WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, coming) AND l.live;
  GET DIAGNOSTICS gone = ROW_COUNT;
  UPDATE platform.bank_lines l SET live = true, gone_reason = NULL, gone_import_id = NULL, gone_principal_id = NULL,
      gone_invocation_id = NULL, gone_at = NULL
    WHERE (l.tenant_id, l.environment_id, l.gone_import_id) = (t, e, coming);
  RETURN gone; END $$;

-- What a coming-in is called where it stands in no list: its file, or its days.
CREATE FUNCTION north_star_internal.bank_import_name(i platform.bank_imports) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce($1.file_name, 'Typed ' || to_char($1.first_day, 'YYYY-MM-DD') || ' to ' || to_char($1.last_day, 'YYYY-MM-DD'))
$$;

-- The last one that came after this and brought what this had changed or withdrawn: the
-- same day and amount, or the same number of the bank. It came in as new because the old
-- line did not stand, so were this taken back now, the line would stand twice. Also where
-- that one's line was changed or withdrawn since: something stands for it, or a person said
-- that it is gone.
CREATE FUNCTION north_star_internal.bank_came_again(coming uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH this AS MATERIALIZED (SELECT i.* FROM platform.bank_imports i WHERE (i.tenant_id, i.environment_id, i.import_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)),
    gone AS MATERIALIZED (SELECT l.day, l.amount, l.bank_number FROM platform.bank_lines l JOIN this i
      ON (l.tenant_id, l.environment_id, l.gone_import_id) = (i.tenant_id, i.environment_id, i.import_id))
  SELECT north_star_internal.bank_import_name(x) FROM platform.bank_imports x JOIN this i
      ON (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code) = (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code)
    WHERE x.state = 'stands' AND x.import_id <> i.import_id AND x.recorded_at >= i.recorded_at
      AND EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (x.tenant_id, x.environment_id, x.import_id)
        AND ((l.day, l.amount) IN (SELECT g.day, g.amount FROM gone g)
          OR l.bank_number IN (SELECT g.bank_number FROM gone g WHERE g.bank_number IS NOT NULL)))
    ORDER BY x.recorded_at DESC, x.import_id LIMIT 1
$$;

-- Those that came after this, showed days of its lines and found lines here already: they
-- brought none of what goes with this, so they have to come in again.
CREATE FUNCTION north_star_internal.bank_counted_since(coming uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(north_star_internal.bank_import_name(x) ORDER BY x.recorded_at, x.import_id), '[]')
    FROM platform.bank_imports x JOIN platform.bank_imports i
      ON (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code) = (i.tenant_id, i.environment_id, i.company_id, i.account_id, i.currency_code)
    WHERE (i.tenant_id, i.environment_id, i.import_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND x.state = 'stands' AND x.recorded_at > i.recorded_at AND x.lines_here > 0
      AND EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (i.tenant_id, i.environment_id, i.import_id)
        AND l.live AND l.day BETWEEN x.first_day AND x.last_day)
$$;

CREATE FUNCTION north_star_internal.bank_bring_in(company uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c record; plan jsonb; made uuid; BEGIN
  IF args - ARRAY['act','bankAccountId','currency','way','fileName','fileSha256','lines','openingBalance','closingBalance','closingDay',
      'says','layout','expectedPlan'] <> '{}'
     OR coalesce(jsonb_typeof(args->'layout'), 'object') NOT IN ('object', 'null') OR length((args->'layout')::text) > 4000 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO c FROM north_star_internal.bank_came(company, args);
  PERFORM north_star_internal.bank_account(company, c.account);
  PERFORM north_star_internal.bank_account_lock(company, c.account, false);
  IF NOT north_star_internal.bank_takes_lines(company, c.account) THEN RAISE EXCEPTION 'bank.accountTakesNoLines'; END IF;
  SELECT jsonb_agg(jsonb_build_array(p.n, p.verdict, p.line_id, p.late) ORDER BY p.n NULLS LAST, p.line_id) INTO plan
    FROM north_star_internal.bank_lines_plan(company, c.account, c.currency, c.lines, c.first, c.last, false, args->'says', NULL) p;
  -- What stands moved since the person read it, or they never read it.
  IF args->>'expectedPlan' IS DISTINCT FROM north_star_internal.bank_plan_token(company, args, plan) THEN
    RAISE EXCEPTION 'bank.linesChanged'; END IF;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(plan) p WHERE p->>1 NOT IN ('here', 'stays')) THEN RAISE EXCEPTION 'bank.nothingNew'; END IF;
  made := north_star_internal.bank_keep(company, c.account, c.currency, c.lines, c.first, c.last, false, args->'says', args, c.opening, c.closing, c.closing_day, invocation);
  IF jsonb_typeof(args->'layout') = 'object' THEN
    INSERT INTO platform.bank_statement_accounts AS s (tenant_id, environment_id, company_id, account_id, layout, principal_id)
      VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, c.account, args->'layout',
        nullif(current_setting('north_star.principal_id', true), '')::uuid)
      ON CONFLICT (tenant_id, environment_id, company_id, account_id) DO UPDATE SET layout = EXCLUDED.layout; END IF;
  RETURN (SELECT jsonb_build_object('fact', 'statementCameIn', 'old', NULL, 'new', jsonb_build_object('importId', made,
      'lines', i.lines_came, 'here', i.lines_here))
    FROM platform.bank_imports i WHERE (i.tenant_id, i.environment_id, i.import_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), made)); END $$;

CREATE FUNCTION north_star_internal.bank_take_back(company uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  i platform.bank_imports; reason text := nullif(btrim(coalesce(args->>'reason', '')), ''); bound integer; gone integer; later text; BEGIN
  IF args - ARRAY['act','importId','reason'] <> '{}' OR char_length(reason) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  SELECT * INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.import_id)
    = (t, e, company, north_star_internal.bank_uuid(args->'importId'));
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.importUnavailable'; END IF;
  PERFORM north_star_internal.bank_account_lock(company, i.account_id, false);
  SELECT * INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.import_id) = (t, e, i.import_id);
  IF i.state <> 'stands' THEN RAISE EXCEPTION 'bank.importTakenBack'; END IF;
  IF i.reconciliation_id IS NOT NULL THEN RAISE EXCEPTION 'bank.importOfReconciliation'; END IF;
  -- By the tick a person takes back only what they brought themselves.
  IF north_star_internal.role_press_only('prepareMonth', company, 'northstar.ledger:permission.bank_reconcile',
      'northstar.ledger:capability.bank') AND i.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid THEN
    RAISE EXCEPTION 'bank.notYourImport'; END IF;
  SELECT count(*) INTO bound FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id)
    AND l.live AND north_star_internal.bank_line_bound(l.line_id);
  IF bound > 0 THEN RAISE EXCEPTION 'bank.linesBound: %', bound; END IF;
  -- A later one stands on a line of this: that one goes first, or its line would be nobody's.
  IF EXISTS (SELECT FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id)
      AND l.gone_import_id IS NOT NULL) THEN
    RAISE EXCEPTION 'bank.importReplacedSince: %', (SELECT coalesce(x.file_name, to_char(x.first_day, 'YYYY-MM-DD'))
      FROM platform.bank_lines l JOIN platform.bank_imports x ON (x.tenant_id, x.environment_id, x.import_id) = (l.tenant_id, l.environment_id, l.gone_import_id)
      WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) ORDER BY x.recorded_at DESC LIMIT 1); END IF;
  -- What it had changed or withdrawn stands up again, but never beside the same line.
  later := north_star_internal.bank_came_again(i.import_id);
  IF later IS NOT NULL THEN RAISE EXCEPTION 'bank.importCameAgain: %', later; END IF;
  gone := north_star_internal.bank_withdraw(i.import_id, 'takenBack', reason, invocation);
  RETURN jsonb_build_object('fact', 'statementTakenBack', 'old', jsonb_build_object('importId', i.import_id, 'state', 'stands'),
    'new', jsonb_build_object('importId', i.import_id, 'state', 'takenBack', 'lines', gone)); END $$;

CREATE FUNCTION north_star_internal.bank_name_account(company uuid, args jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  account uuid := north_star_internal.bank_uuid(args->'bankAccountId'); was boolean; BEGIN
  IF args - ARRAY['act','bankAccountId','takes'] <> '{}' OR coalesce(args->>'takes', '') NOT IN ('yes', 'no') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- Not by the tick: which accounts have statements is a setting of the books.
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  PERFORM north_star_internal.bank_account_lock(company, account, false);
  was := north_star_internal.bank_takes_lines(company, account);
  IF args->>'takes' = 'yes' AND NOT north_star_internal.bank_may_have_lines(company, account)
     OR args->>'takes' = 'no' AND NOT north_star_internal.bank_has_lines(company, account) THEN
    RAISE EXCEPTION 'bank.accountHasNoLines'; END IF;
  INSERT INTO platform.bank_statement_accounts AS s (tenant_id, environment_id, company_id, account_id, takes, principal_id)
    VALUES (t, e, company, account, args->>'takes' = 'yes', nullif(current_setting('north_star.principal_id', true), '')::uuid)
    ON CONFLICT (tenant_id, environment_id, company_id, account_id) DO UPDATE SET takes = EXCLUDED.takes,
      principal_id = EXCLUDED.principal_id, recorded_at = clock_timestamp();
  RETURN jsonb_build_object('fact', 'accountTakesLines', 'old', CASE WHEN was THEN 'yes' ELSE 'no' END, 'new', args->>'takes'); END $$;

-- Lines of an account whose days are finished and that no reconciliation holds: they came
-- in later. Before the first day of all reconciliations nothing was ever compared.
CREATE FUNCTION north_star_internal.bank_late_lines(company uuid, account uuid, currency text)
RETURNS TABLE (line_id uuid, day date, amount bigint, words text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.line_id, l.day, l.amount, l.words FROM platform.bank_lines l
    JOIN (SELECT min(r.period_start) AS first, max(r.period_end) AS last FROM platform.bank_reconciliations r
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code, r.state)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3, 'completed')) f
      ON l.day BETWEEN f.first AND f.last
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3) AND l.live
      AND NOT EXISTS (SELECT FROM platform.bank_statement_lines s
        WHERE (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held)
$$;

-- From 0199: a reconciliation takes the lines of its days, and what is typed comes in first.
CREATE OR REPLACE FUNCTION platform.bank_apply_statement(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; reconciliation uuid; bank uuid; currency text; first date; last date;
  opening bigint; closing bigint; lines jsonb; prior platform.bank_reconciliations; digest text;
  came uuid; held integer; before_lines boolean; did jsonb; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_statement',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','bankAccountId','currency','periodStart','periodEnd',
      'openingBalance','closingBalance','lines','late','act','way','fileName','fileSha256','closingDay','says','layout',
      'expectedPlan','importId','reason','takes']);
  -- BANK-LINES-1: a statement that comes in by itself, one that is taken back, and an
  -- account that is said to have statement lines.
  IF args ? 'act' THEN
    args := north_star_internal.bank_resolve(head.company, input->'arguments', 'lines');
    IF args->>'act' = 'bringIn' THEN did := north_star_internal.bank_bring_in(head.company, args, head.invocation);
    ELSIF args->>'act' = 'takeBack' THEN did := north_star_internal.bank_take_back(head.company, args, head.invocation);
    ELSIF args->>'act' = 'nameAccount' THEN did := north_star_internal.bank_name_account(head.company, args);
    ELSE RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
      'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(did))); END IF;
  IF args - ARRAY['reconciliationId','bankAccountId','currency','periodStart','periodEnd','openingBalance','closingBalance','lines','late'] <> '{}'
    OR coalesce(jsonb_typeof(args->'late'), 'array') <> 'array' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- Without lines it stands on what came in for its days.
  args := jsonb_build_object('lines', '[]'::jsonb) || args;
  input := jsonb_set(input, '{arguments}', args);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'statement');
  reconciliation := north_star_internal.bank_uuid(args->'reconciliationId');
  bank := north_star_internal.bank_uuid(args->'bankAccountId');
  lines := args->'lines';
  IF jsonb_typeof(args->'currency') IS DISTINCT FROM 'string'
     OR NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = args->>'currency')
     OR jsonb_typeof(args->'periodStart') IS DISTINCT FROM 'string' OR jsonb_typeof(args->'periodEnd') IS DISTINCT FROM 'string'
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) > 2000
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE jsonb_typeof(l) IS DISTINCT FROM 'object'
       OR l - 'date' - 'amount' - 'description' <> '{}' OR jsonb_typeof(l->'date') IS DISTINCT FROM 'string'
       OR jsonb_typeof(l->'description') IS DISTINCT FROM 'string' OR char_length(l->>'description') > 500) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  currency := args->>'currency';
  first := north_star_internal.bank_civil_date(args->>'periodStart');
  last := north_star_internal.bank_civil_date(args->>'periodEnd');
  opening := north_star_internal.bank_minor(args->'openingBalance');
  closing := north_star_internal.bank_minor(args->'closingBalance');
  IF first IS NULL OR last IS NULL OR last < first THEN RAISE EXCEPTION 'bank.periodInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE north_star_internal.bank_minor(l->'amount') = 0
        OR north_star_internal.bank_civil_date(l->>'date') IS NULL
        OR north_star_internal.bank_civil_date(l->>'date') NOT BETWEEN first AND last) THEN
    RAISE EXCEPTION 'bank.statementLineInvalid'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, reconciliation)) THEN
    RAISE EXCEPTION 'bank.reconciliationExists'; END IF;
  PERFORM north_star_internal.bank_account(head.company, bank);
  PERFORM north_star_internal.bank_account_lock(head.company, bank, false);
  IF NOT north_star_internal.bank_takes_lines(head.company, bank) THEN RAISE EXCEPTION 'bank.accountTakesNoLines'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
        = (t, e, head.company, bank, currency) AND x.state = 'open') THEN
    RAISE EXCEPTION 'bank.reconciliationOpen'; END IF;
  SELECT * INTO prior FROM platform.bank_reconciliations r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
      = (t, e, head.company, bank, currency) AND r.state = 'completed'
    ORDER BY r.period_end DESC LIMIT 1;
  IF FOUND AND first <= prior.period_end THEN RAISE EXCEPTION 'bank.periodOverlaps: %', prior.period_end; END IF;
  IF FOUND AND opening <> prior.closing_balance THEN RAISE EXCEPTION 'bank.openingMismatch: %', prior.closing_balance; END IF;
  -- Lines of days that are finished, which came after: a person says which of them this
  -- statement shows, or that it shows none.
  IF NOT args ? 'late' AND EXISTS (SELECT FROM north_star_internal.bank_late_lines(head.company, bank, currency)) THEN
    RAISE EXCEPTION 'bank.lateLines: %', (SELECT count(*) FROM north_star_internal.bank_late_lines(head.company, bank, currency)); END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements_text(coalesce(args->'late', '[]')) x
      WHERE x NOT IN (SELECT l.line_id::text FROM north_star_internal.bank_late_lines(head.company, bank, currency) l)) THEN
    RAISE EXCEPTION 'bank.lateLineRefused'; END IF;
  digest := encode(sha256(convert_to(lines::text, 'UTF8')), 'hex');
  INSERT INTO platform.bank_reconciliations (tenant_id, environment_id, company_id, reconciliation_id, bank_account_id,
      currency_code, period_start, period_end, opening_balance, closing_balance, statement_digest, state)
    VALUES (t, e, head.company, reconciliation, bank, currency, first, last, opening, closing, digest, 'open');
  -- What was typed or pasted comes in first, counted beside what stands: a statement
  -- shows its days whole, and its balances say whether that was right.
  before_lines := jsonb_array_length(coalesce(args->'late', '[]')) > 0 OR EXISTS (SELECT FROM platform.bank_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) = (t, e, head.company, bank, currency)
      AND l.live AND l.day BETWEEN first AND last);
  came := north_star_internal.bank_keep(head.company, bank, currency, lines, first, last, true,
    '{"again": "same", "changed": "other", "missing": "stays"}', jsonb_build_object('way', 'statement', 'reconciliationId', reconciliation), opening, closing, last, head.invocation);
  INSERT INTO platform.bank_statement_lines (tenant_id, environment_id, company_id, reconciliation_id, line_number,
      statement_date, amount, description, line_id)
    SELECT t, e, head.company, reconciliation, row_number() OVER (ORDER BY CASE WHEN before_lines THEN l.day END, i.recorded_at, l.place),
      l.day, l.amount, l.words, l.line_id
      FROM platform.bank_lines l JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id)
        = (l.tenant_id, l.environment_id, l.import_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) = (t, e, head.company, bank, currency)
        AND l.live AND (l.day BETWEEN first AND last OR coalesce(args->'late', '[]') ? l.line_id::text);
  GET DIAGNOSTICS held = ROW_COUNT;
  IF closing - opening <> (SELECT coalesce(sum(s.amount), 0) FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, reconciliation)) THEN
    RAISE EXCEPTION 'bank.statementDoesNotAddUp: %', closing - opening - (SELECT coalesce(sum(s.amount), 0)
      FROM platform.bank_statement_lines s WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, reconciliation)); END IF;
  PERFORM north_star_internal.bank_event(head.company, reconciliation, 'statement', NULL,
    jsonb_build_object('lines', held, 'digest', digest, 'importId', came), head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', NULL, 'new', jsonb_build_object('reconciliationId', reconciliation, 'state', 'open',
        'lines', held, 'revision', 1))))); END $$;

-- From 0199.
CREATE OR REPLACE FUNCTION platform.bank_apply_discard(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; reason text; released_matches integer; again jsonb; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_discard',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','reason','bankAccountId','currency']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'discard');
  IF coalesce(jsonb_typeof(args->'reason'), 'null') NOT IN ('null', 'string')
     OR char_length(coalesce(args->>'reason', '')) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  reason := nullif(btrim(coalesce(args->>'reason', '')), '');
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  PERFORM north_star_internal.bank_account_lock(head.company, x.bank_account_id, false) FROM platform.bank_reconciliations x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text) = (t, e, head.company, args->>'reconciliationId');
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationNotOpen'; END IF;
  IF EXISTS (SELECT FROM platform.bank_line_posts p
      WHERE (p.tenant_id, p.environment_id, p.reconciliation_id) = (t, e, r.reconciliation_id) AND p.live) THEN
    RAISE EXCEPTION 'bank.postedLinesBound: %', (SELECT string_agg(p.statement_line::text, ', ' ORDER BY p.statement_line)
      FROM platform.bank_line_posts p
      WHERE (p.tenant_id, p.environment_id, p.reconciliation_id) = (t, e, r.reconciliation_id) AND p.live); END IF;
  UPDATE platform.bank_reconciliation_matches x SET live = false, unmatch_invocation_id = head.invocation
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id) AND x.live;
  GET DIAGNOSTICS released_matches = ROW_COUNT;
  UPDATE platform.bank_reconciliations x SET state = 'discarded', completed_at = NULL, revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  -- BANK-LINES-1: the order is fixed. What was matched is free (above; never while a fee is
  -- posted from a line); then it lets its lines go; then those that came with it are
  -- withdrawn, and those that came by themselves stay. Later ones that found the withdrawn
  -- lines here are named: they have to come in again.
  SELECT north_star_internal.bank_counted_since(i.import_id) INTO again FROM platform.bank_imports i
    WHERE (i.tenant_id, i.environment_id, i.reconciliation_id) = (t, e, r.reconciliation_id);
  UPDATE platform.bank_statement_lines s SET held = false
    WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, r.reconciliation_id) AND s.held;
  PERFORM north_star_internal.bank_withdraw(i.import_id, 'discarded', reason, head.invocation) FROM platform.bank_imports i
    WHERE (i.tenant_id, i.environment_id, i.reconciliation_id) = (t, e, r.reconciliation_id);
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'discard', reason,
    jsonb_build_object('releasedMatches', released_matches, 'bringInAgain', coalesce(again, '[]')), head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('state', 'open', 'revision', r.revision),
      'new', jsonb_build_object('state', 'discarded', 'revision', r.revision + 1, 'releasedMatches', released_matches)
        || CASE WHEN again <> '[]' THEN jsonb_build_object('bringInAgain', again) ELSE '{}' END)))); END $$;

-- Who may read the lines of a company's accounts: whoever may match them (0402).
CREATE FUNCTION north_star_internal.bank_lines_may(company uuid, released uuid, pinned_fence bigint) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.bank_may_read($1, $2, $3, 'northstar.ledger:permission.bank_reconcile')
    OR (north_star_internal.role_press_held('prepareMonth', $1) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id(), $2, $3)))
$$;

-- What the person reads before the yes. Without lines: the accounts, which of them have
-- statement lines, and how the files of each are read. NULL for who may not.
CREATE FUNCTION platform.bank_lines_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; c record; plan jsonb; i platform.bank_imports; BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF arguments ? 'importId' THEN
    SELECT * INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.import_id::text)
      = (t, e, company, arguments->>'importId');
    IF NOT FOUND THEN RETURN jsonb_build_object('refused', 'bank.importUnavailable'); END IF;
    RETURN jsonb_build_object('state', i.state, 'fileName', i.file_name, 'way', i.way, 'currency', i.currency_code,
      'firstDay', to_char(i.first_day, 'YYYY-MM-DD'), 'lastDay', to_char(i.last_day, 'YYYY-MM-DD'), 'ofReconciliation', i.reconciliation_id IS NOT NULL,
      'account', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, i.account_id)),
      'minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = i.currency_code),
      'lines', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) AND l.live),
      'total', (SELECT coalesce(sum(l.amount), 0)::text FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) AND l.live),
      'bound', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id)
        AND l.live AND north_star_internal.bank_line_bound(l.line_id)),
      -- What stands up again, and which later ones showed the same days: they brought none of
      -- these lines, so they have to come in again.
      'back', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.gone_import_id) = (t, e, i.import_id)),
      'again', north_star_internal.bank_counted_since(i.import_id),
      -- A later one that brought such a line again: that one goes first.
      'cameAgain', north_star_internal.bank_came_again(i.import_id)); END IF;
  -- Before a reconciliation is discarded: how many typed lines go with it, and what came later
  -- and counted them as here.
  IF arguments ? 'discard' THEN
    <<open>> BEGIN args := north_star_internal.bank_resolve(company, arguments->'discard', 'discard');
    EXCEPTION WHEN raise_exception THEN RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1)); END open;
    RETURN (SELECT jsonb_build_object('lines', (SELECT count(*) FROM platform.bank_lines l
          WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, x.import_id) AND l.live),
        'again', north_star_internal.bank_counted_since(x.import_id))
      FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text)
        = (t, e, company, args->>'reconciliationId')); END IF;
  IF arguments ? 'start' THEN
    args := north_star_internal.bank_resolve(company, arguments->'start', 'lines');
    RETURN (SELECT jsonb_build_object('minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = args->>'currency'),
        'finishedThrough', to_char(p.period_end, 'YYYY-MM-DD'), 'closing', p.closing_balance::text,
        'lines', (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id::text, l.currency_code)
            = (t, e, company, args->>'bankAccountId', args->>'currency') AND l.live AND l.day BETWEEN d.first AND d.last),
        'total', (SELECT coalesce(sum(l.amount), 0)::text FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id::text, l.currency_code)
            = (t, e, company, args->>'bankAccountId', args->>'currency') AND l.live AND l.day BETWEEN d.first AND d.last),
        'late', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l.line_id, 'day', to_char(l.day, 'YYYY-MM-DD'), 'amount', l.amount::text,
            'words', l.words) ORDER BY l.day, l.line_id), '[]') FROM north_star_internal.bank_late_lines(company, north_star_internal.bank_uuid(args->'bankAccountId'), args->>'currency') l))
      FROM (SELECT north_star_internal.bank_civil_date(args->>'periodStart') AS first, north_star_internal.bank_civil_date(args->>'periodEnd') AS last) d
      LEFT JOIN LATERAL (SELECT r.period_end, r.closing_balance FROM platform.bank_reconciliations r
        WHERE (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id::text, r.currency_code, r.state)
          = (t, e, company, args->>'bankAccountId', args->>'currency', 'completed') ORDER BY r.period_end DESC LIMIT 1) p ON true); END IF;
  IF NOT arguments ? 'lines' THEN
    RETURN jsonb_build_object('currencies', (SELECT jsonb_object_agg(u.currency_code, u.minor_unit) FROM platform.ledger_currencies u),
      'mayName', north_star_internal.ledger_may(company, 'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank'),
      'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', a.account_id, 'code', a.account_code, 'label', a.label,
          'owes', k.normal_balance = 'C', 'has', north_star_internal.bank_has_lines(company, a.account_id),
          'takes', north_star_internal.bank_takes_lines(company, a.account_id), 'layout', s.layout,
          'holds', (SELECT coalesce(jsonb_agg(DISTINCT b.currency_code), '[]') FROM platform.ledger_balances b
            WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (t, e, company, a.account_id)),
          'lastDay', (SELECT to_char(max(m.last_day), 'YYYY-MM-DD') FROM platform.bank_imports m
            WHERE (m.tenant_id, m.environment_id, m.company_id, m.account_id, m.state) = (t, e, company, a.account_id, 'stands')))
          ORDER BY a.account_code), '[]')
        FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
        LEFT JOIN platform.bank_statement_accounts s ON (s.tenant_id, s.environment_id, s.company_id, s.account_id)
          = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
          AND (north_star_internal.bank_has_lines(company, a.account_id) OR north_star_internal.bank_may_have_lines(company, a.account_id)))); END IF;
  <<found>> BEGIN
    args := north_star_internal.bank_resolve(company, arguments, 'lines');
    SELECT * INTO c FROM north_star_internal.bank_came(company, args);
    PERFORM north_star_internal.bank_account(company, c.account);
    IF NOT north_star_internal.bank_takes_lines(company, c.account) THEN RAISE EXCEPTION 'bank.accountTakesNoLines'; END IF;
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1))
      || CASE WHEN position(':' IN SQLERRM) > 0
           THEN jsonb_build_object('detail', btrim(substr(SQLERRM, position(':' IN SQLERRM) + 1))) ELSE '{}' END; END found;
  SELECT jsonb_agg(to_jsonb(p) ORDER BY p.n NULLS LAST, p.line_id) INTO plan
    FROM north_star_internal.bank_lines_plan(company, c.account, c.currency, c.lines, c.first, c.last, false, args->'says', NULL) p;
  SELECT x.* INTO i FROM platform.bank_imports x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code, x.file_sha256, x.state)
    = (t, e, company, c.account, c.currency, args->>'fileSha256', 'stands') ORDER BY x.recorded_at DESC LIMIT 1;
  RETURN jsonb_build_object('minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = c.currency),
    'firstDay', to_char(c.first, 'YYYY-MM-DD'), 'lastDay', to_char(c.last, 'YYYY-MM-DD'),
    'expectedPlan', north_star_internal.bank_plan_token(company, args, (SELECT jsonb_agg(jsonb_build_array(p->'n', p->'verdict', p->'line_id', p->'late')
      ORDER BY x) FROM jsonb_array_elements(plan) WITH ORDINALITY AS y(p, x))),
    -- The very same file came in before: only told.
    'cameBefore', CASE WHEN i.import_id IS NOT NULL THEN jsonb_build_object('name', i.file_name,
      'day', to_char(north_star_internal.ledger_business_day(company, i.recorded_at), 'YYYY-MM-DD')) END,
    'late', (SELECT count(*) FROM jsonb_array_elements(plan) p WHERE (p->>'late')::boolean),
    -- Of each kind how many, what they come to, and the first of them: fifty, or two hundred
    -- of what is asked, for each has its own tick. Beside a line that stands, that one.
    'found', (SELECT jsonb_object_agg(g.verdict, jsonb_build_object('count', g.many, 'total', g.total, 'lines', g.some)) FROM (
      SELECT q.verdict, count(*) AS many, sum(q.amount)::text AS total, jsonb_agg(jsonb_build_object('line', q.n, 'lineId', q.line_id, 'day', to_char(q.day, 'YYYY-MM-DD'),
            'amount', q.amount::text, 'words', q.words) || CASE WHEN l.line_id IS NULL OR q.verdict = 'here' OR q.n IS NULL THEN '{}' ELSE jsonb_build_object('stands',
            jsonb_build_object('day', to_char(l.day, 'YYYY-MM-DD'), 'amount', l.amount::text, 'words', l.words)) END ORDER BY q.n, q.day, q.line_id)
          FILTER (WHERE q.nth <= CASE WHEN q.verdict LIKE 'ask%' THEN 200 ELSE 50 END) AS some
        FROM (SELECT p.*, row_number() OVER (PARTITION BY p.verdict ORDER BY p.n, p.day, p.line_id) AS nth FROM jsonb_to_recordset(plan)
            AS p(n integer, day date, amount bigint, words text, verdict text, line_id uuid)) q
        LEFT JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (t, e, q.line_id)
        GROUP BY q.verdict) g)); END $$;

-- From 0204: before it is finished, it says how many lines of its days came in later and
-- stand on none.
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
      AND NOT north_star_internal.bank_line_bound(l.line_id))); END $$;

-- The lines that stand, for the block that lists any source (as 0402).
CREATE FUNCTION north_star_internal.bank_source_lines(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, day date, words text, amount numeric, currency text, bank_number text, statement text, stands text, matched text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text; RETURN; END IF;
  RETURN QUERY
    SELECT l.line_id::text, a.account_code || ' ' || a.label, l.day, l.words, round(l.amount / 10::numeric ^ u.minor_unit, u.minor_unit),
        l.currency_code, l.bank_number, coalesce(i.file_name, 'Typed ' || to_char(i.first_day, 'YYYY-MM-DD') || ' to ' || to_char(i.last_day, 'YYYY-MM-DD')),
        coalesce(r.state, 'none'), CASE WHEN m.match_id IS NULL THEN 'no' ELSE 'yes' END
      FROM platform.bank_lines l
      JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id) = (l.tenant_id, l.environment_id, l.import_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      LEFT JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (s.tenant_id, s.environment_id, s.reconciliation_id)
      LEFT JOIN platform.bank_reconciliation_matches m ON (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line)
        = (s.tenant_id, s.environment_id, s.reconciliation_id, s.line_number) AND m.live
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live; END $$;

-- What came in, and what each says the account held on its last day beside the books.
CREATE FUNCTION north_star_internal.bank_source_statements(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, statement text, first_day date, last_day date, lines numeric, opening numeric, closing numeric,
  books numeric, difference numeric, currency text, came_on date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::text, NULL::date, NULL::date, NULL::numeric, NULL::numeric, NULL::numeric,
    NULL::numeric, NULL::numeric, NULL::text, NULL::date; RETURN; END IF;
  RETURN QUERY
    SELECT i.import_id::text, a.account_code || ' ' || a.label, coalesce(i.file_name, 'Typed for a reconciliation'), i.first_day, i.last_day,
        (SELECT count(*) FROM platform.bank_lines l WHERE (l.tenant_id, l.environment_id, l.import_id) = (t, e, i.import_id) AND l.live)::numeric,
        round(i.opening_balance / 10::numeric ^ u.minor_unit, u.minor_unit), round(i.closing_balance / 10::numeric ^ u.minor_unit, u.minor_unit),
        round(b.held / 10::numeric ^ u.minor_unit, u.minor_unit), round((i.closing_balance - b.held) / 10::numeric ^ u.minor_unit, u.minor_unit),
        i.currency_code, north_star_internal.ledger_business_day(company, i.recorded_at)
      FROM platform.bank_imports i
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (i.tenant_id, i.environment_id, i.company_id, i.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = i.currency_code
      LEFT JOIN LATERAL (SELECT coalesce(sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END), 0) AS held
          FROM platform.ledger_lines j JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
          WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code) = (t, e, company, i.account_id, i.currency_code)
            AND x.accounting_date <= i.closing_day) b ON i.closing_day IS NOT NULL
      WHERE (i.tenant_id, i.environment_id, i.company_id, i.state) = (t, e, company, 'stands'); END $$;

-- From 0402: a line that is on no reconciliation yet is not matched either, and the books of
-- every account with statement lines are looked at.
CREATE OR REPLACE FUNCTION north_star_internal.bank_source_not_matched(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, stands text, day date, words text, amount numeric, currency text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  today date; BEGIN
  -- As the review of a match asks it (0378): the engine's right, or the tick of who prepares the month there.
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile')
     AND NOT (north_star_internal.role_press_held('prepareMonth', company) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text; RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
      AND c.books_start IS NOT NULL) THEN RETURN; END IF;
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  RETURN QUERY
    SELECT coalesce(s.reconciliation_id || '/' || s.line_number, l.line_id::text), a.account_code || ' ' || a.label, 'statement', l.day, l.words,
        round(l.amount / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.bank_lines l
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      -- On a reconciliation, or on none yet.
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line)
          = (t, e, s.reconciliation_id, s.line_number) AND m.live)
    UNION ALL
    SELECT x.entry_number || '/' || l.line_number, a.account_code || ' ' || a.label, 'books', x.accounting_date, 'Journal entry ' || x.entry_number,
        round(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.ledger_accounts a
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (l.tenant_id, l.environment_id, l.entry_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code, p.state)
          = (t, e, company, a.account_id, l.currency_code, 'completed') ORDER BY p.period_end DESC LIMIT 1) prior ON true
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
        AND (a.kind_role_id = 'northstar.ledger:role.cash' OR EXISTS (SELECT FROM platform.bank_statement_accounts h
          WHERE (h.tenant_id, h.environment_id, h.company_id, h.account_id) = (t, e, company, a.account_id)))
        AND x.accounting_date <= today
        AND (prior.reconciliation_id IS NULL OR x.accounting_date > prior.period_end
          OR EXISTS (SELECT FROM platform.bank_outstanding_items c
            WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
              = (t, e, prior.reconciliation_id, prior.revision, l.entry_id, l.line_number)))
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id))
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line)
          = (t, e, company, l.entry_id, l.line_number) AND m.live)
        -- Asked only of the few that can net each other: a voided deposit, a line that was taken back.
        AND NOT (l.entry_id IN (SELECT n.entry_id FROM platform.bank_deposits d CROSS JOIN LATERAL (VALUES (d.entry_id), (d.void_entry_id)) n(entry_id)
              WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (t, e, company, 'voided') AND n.entry_id IS NOT NULL
            UNION ALL SELECT n.entry_id FROM platform.bank_line_posts p CROSS JOIN LATERAL (VALUES (p.entry_id), (p.reversal_entry_id)) n(entry_id)
              WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, company) AND NOT p.live AND n.entry_id IS NOT NULL)
          AND north_star_internal.bank_entry_netted_as_of(company, l.entry_id, today)); END $$;

-- From 0402: money goes between any two accounts that have statement lines, so paying what
-- is owed on one of them is no cost.
CREATE OR REPLACE FUNCTION platform.ledger_own_money(released uuid, operation text, company uuid, currency text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b record; books platform.ledger_companies; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id, ptr.environment_id, ptr.release_id) = (t, e, released))
    OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId' = operation
        AND north_star_internal.ledger_may(company, op->>'permissionId', b.header->>'entityId'))
    THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books.books_start IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('booksStart', to_char(books.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD'),
    'today', to_char(north_star_internal.ledger_business_day(company, statement_timestamp()), 'YYYY-MM-DD'),
    'places', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = currency),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'owes', k.normal_balance = 'C', 'holds',
          (SELECT coalesce(jsonb_agg(DISTINCT x.currency_code), '[]') FROM platform.ledger_balances x
            WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.account_id)))
        ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND north_star_internal.bank_has_lines(company, a.account_id) AND a.active
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id)))); END $$;

REVOKE ALL ON FUNCTION north_star_internal.bank_line_rows_guard(), north_star_internal.bank_has_lines(uuid,uuid),
  north_star_internal.bank_may_have_lines(uuid,uuid), north_star_internal.bank_takes_lines(uuid,uuid),
  north_star_internal.bank_account_lock(uuid,uuid,boolean), north_star_internal.bank_said(jsonb,text,text),
  north_star_internal.bank_late_lines(uuid,uuid,text), north_star_internal.bank_line_bound(uuid),
  north_star_internal.bank_lines_plan(uuid,uuid,text,jsonb,date,date,boolean,jsonb,uuid), north_star_internal.bank_came(uuid,jsonb),
  north_star_internal.bank_plan_token(uuid,jsonb,jsonb),
  north_star_internal.bank_keep(uuid,uuid,text,jsonb,date,date,boolean,jsonb,jsonb,bigint,bigint,date,uuid),
  north_star_internal.bank_withdraw(uuid,text,text,uuid), north_star_internal.bank_import_name(platform.bank_imports),
  north_star_internal.bank_came_again(uuid), north_star_internal.bank_counted_since(uuid), north_star_internal.bank_bring_in(uuid,jsonb,uuid),
  north_star_internal.bank_take_back(uuid,jsonb,uuid), north_star_internal.bank_name_account(uuid,jsonb),
  north_star_internal.bank_lines_may(uuid,uuid,bigint), platform.bank_lines_review(uuid,uuid,bigint,jsonb),
  north_star_internal.bank_source_lines(uuid,uuid,bigint,boolean), north_star_internal.bank_source_statements(uuid,uuid,bigint,boolean) FROM PUBLIC;
-- The three on the owner's list, for the logins that read the bank today.
GRANT EXECUTE ON FUNCTION platform.bank_lines_review(uuid,uuid,bigint,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.bank_source_lines(uuid,uuid,bigint,boolean),
  north_star_internal.bank_source_statements(uuid,uuid,bigint,boolean) TO north_star_module_runtime;
