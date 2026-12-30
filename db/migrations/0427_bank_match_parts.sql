-- BANK-MATCH-1, slice 1: a match is a set of parts, each with an amount.
--
-- Until now one statement line was matched with one journal line of the same amount
-- (0199, "not grouped"). By the owner's order a line may be made of several entries, an
-- entry may come in several lines, and a small difference may be booked with the match.
--   * bank_match_sets: one match. bank_reconciliation_matches: its parts, each a line of
--     the bank, a line of the journal and signed minor units. A match needs no
--     reconciliation; a reconciliation counts the parts of the lines it holds.
--   * The wall: bank_line_totals and bank_entry_totals keep what is matched of each line
--     and of each journal line, and a CHECK holds it between nothing and the whole.
--     Whoever comes second waits on that row and is then refused. The two unique indexes
--     of 0199 go.
--   * A difference is one entry of its own (reason bank.difference) and one more part, so
--     every line still adds up to the cent. How much, and on which account, the design of
--     the company says; both are read here, never taken from the caller. Undoing the
--     match turns the entry back on the day of the press.
--   * An entry that was undone, for whatever reason, nets with its opposite. An entry that
--     is matched is not undone from elsewhere while its reconciliation is not finished.
-- No permission or table grant is given. Two functions are new to a login, and read: what
-- a person sees before the yes, and the list of matches (at the end). The match, its review
-- and the other readers are the ones of 0199, 0204, 0378 and 0426 with other bodies.
--
-- Lock order: company; the account's lines (bank_account_lock); the reconciliation; the
-- writer's; the receipt keys; the totals.

CREATE TABLE platform.bank_match_sets (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  match_set uuid NOT NULL,
  account_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  -- The line less the entries that were chosen for it, and the entry that booked that.
  difference bigint NOT NULL DEFAULT 0,
  difference_entry uuid,
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  undone_principal_id uuid,
  undone_invocation_id uuid,
  undone_at timestamptz,
  undo_entry uuid,
  PRIMARY KEY (tenant_id, environment_id, match_set),
  UNIQUE (tenant_id, environment_id, difference_entry),
  UNIQUE (tenant_id, environment_id, undo_entry),
  CONSTRAINT bank_match_sets_difference CHECK ((difference = 0) = (difference_entry IS NULL)),
  CONSTRAINT bank_match_sets_undone CHECK ((undone_at IS NULL) = (undone_principal_id IS NULL)
    AND (undone_at IS NULL) = (undone_invocation_id IS NULL)
    AND (undo_entry IS NOT NULL) = (undone_at IS NOT NULL AND difference_entry IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, difference_entry) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id),
  FOREIGN KEY (tenant_id, environment_id, undo_entry) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id)
);
CREATE INDEX bank_match_sets_of_account ON platform.bank_match_sets (tenant_id, environment_id, company_id, account_id);

-- The parts. Every match of today is a match of one part, the whole amount.
DROP TRIGGER bank_reconciliation_matches_guard ON platform.bank_reconciliation_matches;
DROP INDEX platform.bank_matches_entry_once;
DROP INDEX platform.bank_matches_statement_once;
ALTER TABLE platform.bank_reconciliation_matches ADD COLUMN match_set uuid, ADD COLUMN line_id uuid, ADD COLUMN amount bigint;
UPDATE platform.bank_reconciliation_matches m SET match_set = gen_random_uuid(), line_id = s.line_id,
    amount = CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END
  FROM platform.bank_statement_lines s, platform.ledger_lines j
  WHERE (s.tenant_id, s.environment_id, s.reconciliation_id, s.line_number) = (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line)
    AND (j.tenant_id, j.environment_id, j.entry_id, j.line_number) = (m.tenant_id, m.environment_id, m.entry_id, m.entry_line);
INSERT INTO platform.bank_match_sets (tenant_id, environment_id, company_id, match_set, account_id, currency_code, principal_id,
    invocation_id, recorded_at, undone_principal_id, undone_invocation_id, undone_at)
  SELECT m.tenant_id, m.environment_id, m.company_id, m.match_set, r.bank_account_id, r.currency_code, v.principal_id, m.invocation_id,
      v.recorded_at, u.principal_id, m.unmatch_invocation_id, u.recorded_at
    FROM platform.bank_reconciliation_matches m
    JOIN platform.bank_reconciliations r USING (tenant_id, environment_id, reconciliation_id)
    LEFT JOIN platform.bank_reconciliation_events v ON (v.tenant_id, v.environment_id, v.reconciliation_id, v.invocation_id)
      = (m.tenant_id, m.environment_id, m.reconciliation_id, m.invocation_id)
    LEFT JOIN platform.bank_reconciliation_events u ON (u.tenant_id, u.environment_id, u.reconciliation_id, u.invocation_id)
      = (m.tenant_id, m.environment_id, m.reconciliation_id, m.unmatch_invocation_id);
ALTER TABLE platform.bank_reconciliation_matches
  ALTER COLUMN match_set SET NOT NULL, ALTER COLUMN line_id SET NOT NULL, ALTER COLUMN amount SET NOT NULL,
  ADD CONSTRAINT bank_reconciliation_matches_amount CHECK (amount <> 0),
  -- Which reconciliation a line is on is said by bank_statement_lines alone.
  DROP COLUMN reconciliation_id, DROP COLUMN statement_line,
  ADD FOREIGN KEY (tenant_id, environment_id, match_set) REFERENCES platform.bank_match_sets,
  ADD FOREIGN KEY (tenant_id, environment_id, line_id) REFERENCES platform.bank_lines;
CREATE UNIQUE INDEX bank_matches_part_once ON platform.bank_reconciliation_matches
  (tenant_id, environment_id, match_set, line_id, entry_id, entry_line);
CREATE INDEX bank_matches_of_line ON platform.bank_reconciliation_matches (tenant_id, environment_id, line_id) WHERE live;
CREATE INDEX bank_matches_of_entry ON platform.bank_reconciliation_matches
  (tenant_id, environment_id, company_id, entry_id, entry_line) WHERE live;

-- The wall. The amount is copied from the stored line by the trigger below.
CREATE TABLE platform.bank_line_totals (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  line_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount <> 0),
  matched bigint NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, line_id),
  CONSTRAINT bank_line_totals_wall CHECK (matched BETWEEN least(amount, 0) AND greatest(amount, 0)),
  FOREIGN KEY (tenant_id, environment_id, line_id) REFERENCES platform.bank_lines
);
CREATE TABLE platform.bank_entry_totals (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  entry_line integer NOT NULL,
  amount bigint NOT NULL CHECK (amount <> 0),
  matched bigint NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, entry_id, entry_line),
  CONSTRAINT bank_entry_totals_wall CHECK (matched BETWEEN least(amount, 0) AND greatest(amount, 0)),
  FOREIGN KEY (tenant_id, environment_id, entry_id, entry_line) REFERENCES platform.ledger_lines
);

INSERT INTO platform.bank_line_totals (tenant_id, environment_id, company_id, line_id, amount, matched)
  SELECT m.tenant_id, m.environment_id, m.company_id, m.line_id, l.amount, sum(m.amount)
    FROM platform.bank_reconciliation_matches m JOIN platform.bank_lines l USING (tenant_id, environment_id, line_id)
    WHERE m.live GROUP BY 1, 2, 3, 4, 5;
INSERT INTO platform.bank_entry_totals (tenant_id, environment_id, company_id, entry_id, entry_line, amount, matched)
  SELECT m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END, sum(m.amount)
    FROM platform.bank_reconciliation_matches m JOIN platform.ledger_lines j
      ON (j.tenant_id, j.environment_id, j.entry_id, j.line_number) = (m.tenant_id, m.environment_id, m.entry_id, m.entry_line)
    WHERE m.live GROUP BY 1, 2, 3, 4, 5, 6;

-- Once for each statement, so that parts that lower and raise one line count together.
CREATE FUNCTION north_star_internal.bank_totals_follow() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A part ties a line and a journal line of one company, one account and one currency.
    IF EXISTS (SELECT FROM came m
        LEFT JOIN platform.bank_match_sets s USING (tenant_id, environment_id, match_set)
        LEFT JOIN platform.bank_lines l USING (tenant_id, environment_id, line_id)
        LEFT JOIN platform.ledger_lines j ON (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
          = (m.tenant_id, m.environment_id, m.entry_id, m.entry_line)
        WHERE ((s.company_id, s.account_id, s.currency_code) = (m.company_id, l.account_id, l.currency_code)
          AND (l.company_id, l.account_id, l.currency_code) = (j.company_id, j.account_id, j.currency_code)
          AND l.live AND m.live) IS NOT TRUE) THEN
      RAISE EXCEPTION 'bank.partCrosses'; END IF;
    INSERT INTO platform.bank_line_totals AS x (tenant_id, environment_id, company_id, line_id, amount, matched)
      SELECT m.tenant_id, m.environment_id, m.company_id, m.line_id, l.amount, sum(m.amount)
        FROM came m JOIN platform.bank_lines l USING (tenant_id, environment_id, line_id)
        GROUP BY 1, 2, 3, 4, 5 ORDER BY m.line_id
      ON CONFLICT (tenant_id, environment_id, line_id) DO UPDATE SET matched = x.matched + EXCLUDED.matched;
    INSERT INTO platform.bank_entry_totals AS x (tenant_id, environment_id, company_id, entry_id, entry_line, amount, matched)
      SELECT m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END, sum(m.amount)
        FROM came m JOIN platform.ledger_lines j ON (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
          = (m.tenant_id, m.environment_id, m.entry_id, m.entry_line)
        GROUP BY 1, 2, 3, 4, 5, 6 ORDER BY m.entry_id, m.entry_line
      ON CONFLICT (tenant_id, environment_id, entry_id, entry_line) DO UPDATE SET matched = x.matched + EXCLUDED.matched;
  ELSE
    -- The guard lets a live part go and nothing else.
    UPDATE platform.bank_line_totals x SET matched = x.matched - g.amount
      FROM (SELECT o.tenant_id, o.environment_id, o.line_id, sum(o.amount) AS amount FROM gone o GROUP BY 1, 2, 3) g
      WHERE (x.tenant_id, x.environment_id, x.line_id) = (g.tenant_id, g.environment_id, g.line_id);
    UPDATE platform.bank_entry_totals x SET matched = x.matched - g.amount
      FROM (SELECT o.tenant_id, o.environment_id, o.entry_id, o.entry_line, sum(o.amount) AS amount FROM gone o GROUP BY 1, 2, 3, 4) g
      WHERE (x.tenant_id, x.environment_id, x.entry_id, x.entry_line) = (g.tenant_id, g.environment_id, g.entry_id, g.entry_line); END IF;
  RETURN NULL; END $$;
CREATE TRIGGER bank_reconciliation_matches_guard BEFORE UPDATE OR DELETE ON platform.bank_reconciliation_matches FOR EACH ROW
  EXECUTE FUNCTION north_star_internal.bank_rows_guard();
CREATE TRIGGER bank_matches_came AFTER INSERT ON platform.bank_reconciliation_matches
  REFERENCING NEW TABLE AS came FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bank_totals_follow();
CREATE TRIGGER bank_matches_gone AFTER UPDATE ON platform.bank_reconciliation_matches
  REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bank_totals_follow();

CREATE FUNCTION north_star_internal.bank_match_sets_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE moving text[] := ARRAY['undone_principal_id','undone_invocation_id','undone_at','undo_entry']; BEGIN
  IF TG_OP <> 'UPDATE' OR OLD.undone_at IS NOT NULL OR NEW.undone_at IS NULL
     OR (to_jsonb(NEW) - moving) <> (to_jsonb(OLD) - moving) THEN RAISE EXCEPTION 'bank.appendOnly'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER bank_match_sets_guard BEFORE UPDATE OR DELETE ON platform.bank_match_sets FOR EACH ROW
  EXECUTE FUNCTION north_star_internal.bank_match_sets_guard();
CREATE TRIGGER bank_match_sets_no_truncate BEFORE TRUNCATE ON platform.bank_match_sets FOR EACH STATEMENT
  EXECUTE FUNCTION north_star_internal.bank_rows_frozen();
-- What is kept can be changed by the parts alone.
CREATE FUNCTION north_star_internal.bank_totals_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') OR pg_trigger_depth() < 2 THEN RAISE EXCEPTION 'bank.appendOnly'; END IF;
  RETURN NULL; END $$;
DO $guards$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['bank_line_totals','bank_entry_totals'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.bank_totals_guard()', name || '_guard', name); END LOOP;
  FOREACH name IN ARRAY ARRAY['bank_match_sets','bank_line_totals','bank_entry_totals'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name); END LOOP; END $guards$;

-- THE CONSEQUENCE, held at commit: an entry for a difference, or one that turns it back,
-- belongs to exactly the match that says so; and a match stands whole or not at all.
CREATE FUNCTION north_star_internal.bank_match_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.bank_match_sets; BEGIN
  IF TG_TABLE_NAME = 'ledger_entries' THEN
    IF NOT EXISTS (SELECT FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
        AND CASE NEW.reason_code WHEN 'bank.difference' THEN x.difference_entry ELSE x.undo_entry END = NEW.entry_id) THEN
      RAISE EXCEPTION 'bank.differenceWithoutMatch'; END IF;
    RETURN NULL; END IF;
  SELECT * INTO s FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.match_set) = (NEW.tenant_id, NEW.environment_id, NEW.match_set);
  IF s.undone_at IS NOT NULL THEN
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set)
        = (s.tenant_id, s.environment_id, s.match_set) AND m.live) THEN RAISE EXCEPTION 'bank.matchNotWhole'; END IF;
    IF s.undo_entry IS NOT NULL AND EXISTS (
        (SELECT j.account_id, j.side, j.amount FROM platform.ledger_lines j WHERE (j.tenant_id, j.environment_id, j.entry_id) = (s.tenant_id, s.environment_id, s.undo_entry))
        EXCEPT ALL
        (SELECT j.account_id, CASE j.side WHEN 'D' THEN 'C' ELSE 'D' END, j.amount FROM platform.ledger_lines j
          WHERE (j.tenant_id, j.environment_id, j.entry_id) = (s.tenant_id, s.environment_id, s.difference_entry))) THEN
      RAISE EXCEPTION 'bank.matchNotWhole'; END IF;
    RETURN NULL; END IF;
  -- Every line of it is told to the cent, and the difference is the part of its own entry.
  IF NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set)
        = (s.tenant_id, s.environment_id, s.match_set) AND m.live)
     OR EXISTS (SELECT FROM platform.bank_reconciliation_matches m
        LEFT JOIN platform.bank_line_totals x ON (x.tenant_id, x.environment_id, x.line_id) = (m.tenant_id, m.environment_id, m.line_id)
        WHERE (m.tenant_id, m.environment_id, m.match_set) = (s.tenant_id, s.environment_id, s.match_set)
          AND (NOT m.live OR x.matched IS DISTINCT FROM x.amount))
     OR (SELECT coalesce(sum(m.amount), 0) FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set)
        = (s.tenant_id, s.environment_id, s.match_set) AND m.entry_id = s.difference_entry) <> s.difference THEN
    RAISE EXCEPTION 'bank.matchNotWhole'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER bank_match_sets_whole AFTER INSERT OR UPDATE ON platform.bank_match_sets
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.bank_match_whole();
CREATE CONSTRAINT TRIGGER bank_difference_has_match AFTER INSERT ON platform.ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code IN ('bank.difference', 'bank.differenceUndo'))
  EXECUTE FUNCTION north_star_internal.bank_match_whole();

-- Entries that were undone, each with its opposite and the day of that: a deposit, what was
-- posted from a line, a difference, a paper, a posting rule, a step between own companies, a journal turned back.
-- test/unit/entry-take-back-reasons.test.ts lists every reason that takes an entry back: a new
-- one is answered here, and in the guard below.
CREATE FUNCTION north_star_internal.bank_undone_pairs(company uuid) RETURNS TABLE (entry_id uuid, undo_id uuid, undone_on date)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  named AS (
    SELECT d.entry_id, d.void_entry_id AS undo_id FROM platform.bank_deposits d, at
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (at.t, at.e, $1, 'voided')
    UNION ALL SELECT p.entry_id, p.reversal_entry_id FROM platform.bank_line_posts p, at
      WHERE (p.tenant_id, p.environment_id, p.company_id) = (at.t, at.e, $1) AND NOT p.live
    UNION ALL SELECT s.difference_entry, s.undo_entry FROM platform.bank_match_sets s, at
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (at.t, at.e, $1) AND s.undo_entry IS NOT NULL
    UNION ALL SELECT x.entry_id, v.entry_id FROM at JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.company_id) = (at.t, at.e, $1)
        AND v.reason_code IN ('openItem.void', 'openItem.carryInVoid')
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id)
          = (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id) AND x.reason_code IN ('openItem.issue', 'openItem.carryIn')
    UNION ALL SELECT north_star_internal.posting_rule_reversed_entry(v), v.entry_id FROM at JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.company_id, v.reason_code) = (at.t, at.e, $1, 'postingRule.reverse')
    UNION ALL SELECT north_star_internal.intercompany_reversed_entry(v), v.entry_id FROM at JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.company_id, v.reason_code) = (at.t, at.e, $1, 'intercompany.reversal')
    UNION ALL SELECT v.reverses_entry_id, v.entry_id FROM at JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.company_id) = (at.t, at.e, $1) AND v.reverses_entry_id IS NOT NULL)
  SELECT n.entry_id, n.undo_id, v.accounting_date FROM at CROSS JOIN named n JOIN platform.ledger_entries v
      ON (v.tenant_id, v.environment_id, v.entry_id) = (at.t, at.e, n.undo_id)
    WHERE n.entry_id IS NOT NULL
$$;
-- Those that net to nothing by a day. A pair one of whose entries is on a statement
-- (live-matched) does not net: the other one is an ordinary open line (0204, 1d).
CREATE FUNCTION north_star_internal.bank_netted(company uuid, as_of date) RETURNS SETOF uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT n.id FROM north_star_internal.bank_undone_pairs($1) p CROSS JOIN LATERAL (VALUES (p.entry_id), (p.undo_id)) n(id)
    WHERE p.undone_on <= $2 AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
        AND m.entry_id IN (p.entry_id, p.undo_id) AND m.live)
$$;
CREATE OR REPLACE FUNCTION north_star_internal.bank_entry_netted_as_of(company uuid, entry uuid, as_of date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT $2 IN (SELECT north_star_internal.bank_netted($1, $3))
$$;

-- What is left of a journal line on an account with lines, with its sign.
CREATE FUNCTION north_star_internal.bank_entry_left(company uuid, entry uuid, line integer) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END - coalesce(x.matched, 0)
    FROM platform.ledger_lines j LEFT JOIN platform.bank_entry_totals x ON (x.tenant_id, x.environment_id, x.entry_id, x.entry_line)
      = (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
    WHERE (j.tenant_id, j.environment_id, j.company_id, j.entry_id, j.line_number)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3)
$$;
CREATE FUNCTION north_star_internal.bank_line_left(line uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.amount - coalesce(x.matched, 0) FROM platform.bank_lines l
    LEFT JOIN platform.bank_line_totals x USING (tenant_id, environment_id, line_id)
    WHERE (l.tenant_id, l.environment_id, l.line_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
$$;

-- From 0426: a line is bound too while it is matched.
CREATE OR REPLACE FUNCTION north_star_internal.bank_line_bound(line uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_statement_lines s
    WHERE (s.tenant_id, s.environment_id, s.line_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $1) AND s.held)
    OR EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.line_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND m.live)
$$;

-- From 0426, `held` alone: a line that is matched is held as one on a reconciliation is.
-- A later file neither replaces it nor finds it missing.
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
        b.line_id IS NOT NULL OR coalesce(k.matched, 0) <> 0 AS held
      FROM platform.bank_lines s JOIN platform.bank_imports i
        ON (i.tenant_id, i.environment_id, i.import_id) = (s.tenant_id, s.environment_id, s.import_id)
      LEFT JOIN platform.bank_statement_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (s.tenant_id, s.environment_id, s.line_id) AND b.held
      LEFT JOIN platform.bank_line_totals k ON (k.tenant_id, k.environment_id, k.line_id) = (s.tenant_id, s.environment_id, s.line_id)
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
-- And whatever way a line would go: not while a match tells it. Discarding undoes first.
CREATE FUNCTION north_star_internal.bank_lines_matched_stay() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.line_id) = (NEW.tenant_id, NEW.environment_id, NEW.line_id) AND m.live) THEN
    RAISE EXCEPTION 'bank.lineMatched'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER bank_lines_matched_stay BEFORE UPDATE ON platform.bank_lines FOR EACH ROW
  WHEN (OLD.live AND NOT NEW.live) EXECUTE FUNCTION north_star_internal.bank_lines_matched_stay();

-- What the design of the company says for this account: its own entry, else the one for all.
-- {account, before, after, difference: {most, account}}; NULL where it says nothing.
CREATE FUNCTION north_star_internal.bank_match_rule(released uuid, company uuid, account uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r FROM platform.ledger_accounts a CROSS JOIN LATERAL jsonb_array_elements(coalesce(
      north_star_internal.ledger_release_projection($1, 'northstar.compiler:projection-family.query-catalog')->'amountMatching', '[]')) r
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $2, $3)
      AND coalesce(r->>'account', a.account_code) = a.account_code
    ORDER BY r->>'account' NULLS LAST LIMIT 1
$$;

-- The most a match may miss, in minor units of the line's currency. An amount that currency
-- cannot have (2.50 where there are no cents) allows nothing there: -1 says so to a reader.
CREATE FUNCTION north_star_internal.bank_match_most(rule jsonb, currency text) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN north_star_internal.bank_minor(north_star_internal.bank_amount(coalesce(rule#>'{difference,most}', '"0"'), currency));
EXCEPTION WHEN raise_exception THEN RETURN -1; END $$;

-- The reconciliations that hold these lines, locked and moved on: what a completion was
-- shown is then another one. A finished one refuses.
CREATE FUNCTION north_star_internal.bank_reconciliations_move(company uuid, line_ids uuid[]) RETURNS SETOF platform.bank_reconciliations
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.bank_reconciliations; BEGIN
  FOR r IN SELECT x.* FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
        AND x.reconciliation_id IN (SELECT s.reconciliation_id FROM platform.bank_statement_lines s
          WHERE (s.tenant_id, s.environment_id) = (x.tenant_id, x.environment_id) AND s.line_id = ANY (line_ids) AND s.held)
      ORDER BY x.reconciliation_id FOR UPDATE LOOP
    IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
    UPDATE platform.bank_reconciliations x SET revision = x.revision + 1
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id);
    RETURN NEXT r; END LOOP; END $$;

-- The undone pairs that touch these entries, asked behind the keys that whoever undoes one of
-- them takes. The journal of the company is read once for all entries of a step.
CREATE FUNCTION north_star_internal.bank_undone_at(company uuid, entries uuid[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.bank_receipt_lock(company, x.source_type_id, coalesce(x.record_id, x.entry_id))
    FROM (SELECT DISTINCT y.source_type_id, y.record_id, CASE WHEN y.record_id IS NULL THEN y.entry_id END AS entry_id
      FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
        AND y.entry_id = ANY (entries) ORDER BY 1, 2, 3) x;
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]') FROM north_star_internal.bank_undone_pairs(company) p
    WHERE p.entry_id = ANY (entries) OR p.undo_id = ANY (entries)); END $$;

-- Makes one match. `parts` [{lineId, entryId, lineNumber, amount}], amounts in signed minor
-- units; the caller holds the account's lock and has moved the reconciliations on. What the
-- parts miss of ONE line is a difference: booked where `may_differ` and the design allow it.
-- `together`: the entries of all matches of this step, when there are several, and `undone`
-- what bank_undone_at told of them, once for all of them; NULL asks here.
CREATE FUNCTION north_star_internal.bank_match_make(released uuid, company uuid, account uuid, currency text, parts jsonb,
  may_differ boolean, invocation uuid, together uuid[], undone jsonb) RETURNS platform.bank_match_sets
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.bank_match_sets; m record; l platform.bank_lines; rule jsonb; most bigint; counter platform.ledger_accounts;
  gap bigint; line_of uuid; line_day date; entry uuid; pair uuid; minor smallint; after integer; BEGIN
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = currency;
  rule := north_star_internal.bank_match_rule(released, company, account);
  after := coalesce((rule->>'after')::integer, 5);
  -- Each line stands on this account, and the parts tell all that is left of it.
  FOR m IN SELECT p.line, sum(p.amount) AS amount FROM jsonb_to_recordset(parts) AS q("lineId" uuid, amount bigint)
      CROSS JOIN LATERAL (VALUES (q."lineId", q.amount)) p(line, amount) GROUP BY 1 ORDER BY 1 LOOP
    SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id, x.currency_code, x.line_id)
      = (t, e, company, account, currency, m.line) AND x.live;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.lineUnavailable'; END IF;
    IF north_star_internal.bank_line_left(l.line_id) <> l.amount THEN RAISE EXCEPTION 'bank.lineTaken'; END IF;
    IF l.amount <> m.amount THEN
      IF gap IS NOT NULL THEN RAISE EXCEPTION 'bank.differenceOneLine'; END IF;
      gap := l.amount - m.amount; line_of := l.line_id; line_day := l.day; END IF; END LOOP;
  FOR m IN SELECT q."entryId" AS entry, q."lineNumber" AS line, sum(q.amount) AS amount, max(b.day) AS day,
        max(r.period_end) AS period_end, bool_or(r.reconciliation_id IS NULL) AS free,
        min(b.day) FILTER (WHERE r.reconciliation_id IS NULL) AS first_free
      FROM jsonb_to_recordset(parts) AS q("lineId" uuid, "entryId" uuid, "lineNumber" integer, amount bigint)
      JOIN platform.bank_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (t, e, q."lineId")
      LEFT JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id) = (t, e, b.line_id) AND h.held
      LEFT JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (t, e, h.reconciliation_id)
      GROUP BY 1, 2 ORDER BY 1, 2 LOOP
    DECLARE j record; remains bigint; BEGIN
      SELECT x.accounting_date, x.entry_number, x.currency_code, x.source_type_id, x.record_id INTO j
        FROM platform.ledger_lines y JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
        WHERE (y.tenant_id, y.environment_id, y.company_id, y.account_id, y.entry_id, y.line_number) = (t, e, company, account, m.entry, m.line);
      IF NOT FOUND THEN RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
      IF j.currency_code <> currency THEN RAISE EXCEPTION 'bank.currencyMismatch'; END IF;
      IF j.accounting_date > m.period_end OR j.accounting_date > m.first_free + after THEN RAISE EXCEPTION 'bank.entryAfterPeriod'; END IF;
      remains := north_star_internal.bank_entry_left(company, m.entry, m.line);
      IF remains = 0 THEN RAISE EXCEPTION 'bank.entryAlreadyMatched'; END IF;
      IF m.amount NOT BETWEEN least(remains, 0) AND greatest(remains, 0) OR m.amount = 0 THEN
        RAISE EXCEPTION 'bank.entryLeft: % % %', j.entry_number, round(abs(remains) / 10::numeric ^ minor, minor),
          round(abs(m.amount) / 10::numeric ^ minor, minor); END IF; END; END LOOP;
  -- A deposit's own row, shared with its void (FOR UPDATE there).
  PERFORM FROM platform.bank_deposits d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
      AND (d.entry_id IN (SELECT (p->>'entryId')::uuid FROM jsonb_array_elements(parts) p)
        OR d.void_entry_id IN (SELECT (p->>'entryId')::uuid FROM jsonb_array_elements(parts) p))
    ORDER BY d.deposit_id FOR SHARE;
  IF gap IS NOT NULL THEN
    most := greatest(north_star_internal.bank_match_most(rule, currency), 0);
    IF abs(gap) > most THEN
      RAISE EXCEPTION 'bank.partsDoNotAddUp: % %', round(abs(gap) / 10::numeric ^ minor, minor), round(most / 10::numeric ^ minor, minor); END IF;
    -- By the tick of who prepares the month nothing is written into the books (0378).
    IF NOT may_differ THEN RAISE EXCEPTION 'bank.differenceNeedsRight'; END IF;
    SELECT a.* INTO counter FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, rule#>>'{difference,account}')
        AND a.active AND k.role_class IN ('income', 'expense') AND k.control_subledger_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.differenceAccount: %', coalesce(rule#>>'{difference,account}', '-'); END IF;
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', to_char(line_day, 'YYYY-MM-DD')), currency,
      jsonb_build_array(jsonb_build_object('accountId', account, 'side', CASE WHEN gap > 0 THEN 'D' ELSE 'C' END, 'amount', abs(gap)),
        jsonb_build_object('accountId', counter.account_id, 'side', CASE WHEN gap > 0 THEN 'C' ELSE 'D' END, 'amount', abs(gap))),
      jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.difference'), NULL);
    parts := parts || jsonb_build_array(jsonb_build_object('lineId', line_of, 'entryId', entry, 'lineNumber', 1, 'amount', gap)); END IF;
  -- Behind the writer's counter: whoever undoes one of these entries has done so, and it is
  -- seen, or waits and then sees this match. An undone entry is matched only together with
  -- its opposite: the bank shows the money and its return.
  IF undone IS NULL THEN undone := north_star_internal.bank_undone_at(company, ARRAY(SELECT (p->>'entryId')::uuid FROM jsonb_array_elements(parts) p)); END IF;
  FOR m IN SELECT p.entry_id, p.undo_id, EXISTS (SELECT FROM platform.bank_deposits d WHERE (d.tenant_id, d.environment_id) = (t, e)
          AND d.void_entry_id = p.undo_id) AS deposit, coalesce(p.undone_on <= r.until, true) AS nets
      FROM jsonb_to_recordset(undone) AS p(entry_id uuid, undo_id uuid, undone_on date)
      CROSS JOIN LATERAL (SELECT max(r.period_end) AS until FROM jsonb_array_elements(parts) q
        JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id) = (t, e, (q->>'lineId')::uuid) AND h.held
        JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (t, e, h.reconciliation_id)) r
      WHERE EXISTS (SELECT FROM jsonb_array_elements(parts) q WHERE (q->>'entryId')::uuid IN (p.entry_id, p.undo_id))
        AND NOT (ARRAY[p.entry_id, p.undo_id] <@ (coalesce(together, '{}') || ARRAY(SELECT (q->>'entryId')::uuid FROM jsonb_array_elements(parts) q)))
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches y WHERE (y.tenant_id, y.environment_id) = (t, e)
          AND y.entry_id IN (p.entry_id, p.undo_id) AND y.live) LOOP
    IF m.nets AND m.deposit THEN RAISE EXCEPTION 'bank.depositVoided'; END IF;
    IF m.nets THEN RAISE EXCEPTION 'bank.entryReversed'; END IF; END LOOP;
  INSERT INTO platform.bank_match_sets (tenant_id, environment_id, company_id, match_set, account_id, currency_code, difference, difference_entry,
      principal_id, invocation_id)
    VALUES (t, e, company, gen_random_uuid(), account, currency, coalesce(gap, 0), entry,
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation) RETURNING * INTO s;
  INSERT INTO platform.bank_reconciliation_matches (tenant_id, environment_id, company_id, match_set, line_id, entry_id, entry_line, amount, invocation_id)
    SELECT t, e, company, s.match_set, q."lineId", q."entryId", q."lineNumber", q.amount, invocation
      FROM jsonb_to_recordset(parts) AS q("lineId" uuid, "entryId" uuid, "lineNumber" integer, amount bigint);
  RETURN s; END $$;

-- Undoes one match whole. A difference is turned back on the day of the press, a fee or
-- interest that was posted from the line as always (bank_reverse_post). Returns the entry
-- that was written, if one was.
CREATE FUNCTION north_star_internal.bank_match_undo(released uuid, s platform.bank_match_sets, invocation uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  legs jsonb; written uuid; posted uuid; BEGIN
  IF s.undone_at IS NOT NULL THEN RAISE EXCEPTION 'bank.matchUndone'; END IF;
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

-- From 0204: what is out for this reconciliation is what neither its own lines nor those of a
-- finished one before it tell of an entry. An entry dated after its last day that they do tell
-- of (the bank showed the money first) is out the other way round, with what they told: the
-- books of these days do not have it yet, and in its own month nothing of it is left.
CREATE OR REPLACE FUNCTION north_star_internal.bank_open_lines(r platform.bank_reconciliations)
RETURNS TABLE (entry_id uuid, line_number integer, amount bigint, entry_number bigint, accounting_date date, listed boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT j.entry_id, j.line_number, CASE WHEN x.accounting_date > r.period_end THEN 0 WHEN j.side = 'D' THEN j.amount ELSE -j.amount END - told.amount,
      x.entry_number, x.accounting_date,
      CASE WHEN x.accounting_date > r.period_end THEN true WHEN prior.reconciliation_id IS NULL THEN x.accounting_date >= r.period_start
        ELSE x.accounting_date > prior.period_end OR EXISTS (SELECT FROM platform.bank_outstanding_items c
          WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
            = (prior.tenant_id, prior.environment_id, prior.reconciliation_id, prior.revision, j.entry_id, j.line_number)) END
    FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code)
          = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
          AND p.state = 'completed' AND p.period_end < r.period_start
        ORDER BY p.period_end DESC LIMIT 1) prior ON true
    CROSS JOIN LATERAL (SELECT coalesce(sum(m.amount), 0)::bigint AS amount FROM platform.bank_reconciliation_matches m
        JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id) = (m.tenant_id, m.environment_id, m.line_id) AND h.held
        JOIN platform.bank_reconciliations k ON (k.tenant_id, k.environment_id, k.reconciliation_id) = (h.tenant_id, h.environment_id, h.reconciliation_id)
        WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line)
            = (j.tenant_id, j.environment_id, j.company_id, j.entry_id, j.line_number) AND m.live
          AND (k.reconciliation_id = r.reconciliation_id OR (k.state = 'completed' AND k.period_end < r.period_start))) told
    WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
        = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
      AND told.amount <> CASE WHEN x.accounting_date > r.period_end THEN 0 WHEN j.side = 'D' THEN j.amount ELSE -j.amount END
      AND j.entry_id NOT IN (SELECT north_star_internal.bank_netted(r.company_id, r.period_end))
$$;

-- From 0199: cleared adds the parts of the lines it holds, and a line counts as done when nothing is left of it.
CREATE OR REPLACE FUNCTION north_star_internal.bank_figures(r platform.bank_reconciliations, items jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH cleared AS (SELECT coalesce(sum(m.amount), 0) AS amount
      FROM platform.bank_statement_lines h JOIN platform.bank_reconciliation_matches m
        ON (m.tenant_id, m.environment_id, m.line_id) = (h.tenant_id, h.environment_id, h.line_id) AND m.live
      WHERE (h.tenant_id, h.environment_id, h.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id) AND h.held),
    book AS (SELECT coalesce(sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END), 0) AS amount
      FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
          = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
        AND x.accounting_date <= r.period_end),
    outstanding AS (SELECT coalesce(sum((i->>'amount')::bigint), 0) AS amount, count(*) AS n
      FROM jsonb_array_elements(items) i)
  SELECT jsonb_build_object('opening', r.opening_balance, 'closing', r.closing_balance,
    'cleared', cleared.amount, 'book', book.amount,
    'outstanding', outstanding.amount, 'outstandingItems', outstanding.n,
    'difference', r.opening_balance + cleared.amount + outstanding.amount - book.amount,
    'statementTotal', (SELECT coalesce(sum(s.amount), 0) FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id)),
    'unmatchedLines', (SELECT count(*) FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id)
        AND north_star_internal.bank_line_left(s.line_id) <> 0))
  FROM cleared, book, outstanding
$$;

-- From 0378. Two more acts of the same step, by the same right: `match` makes one match of
-- lines and parts, whether a reconciliation holds the lines or not; `undo` takes one back
-- whole. Without an act it is as it was: pairs of one line and one entry of the same amount.

-- Whether the person who presses made the match of this line, and nothing of it is in the
-- books: what the tick of who prepares the month may take back (0378).
CREATE FUNCTION north_star_internal.bank_match_posted(s platform.bank_match_sets) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.difference_entry IS NOT NULL OR EXISTS (SELECT FROM platform.bank_reconciliation_matches m JOIN platform.bank_line_posts p
      ON (p.tenant_id, p.environment_id, p.entry_id) = (m.tenant_id, m.environment_id, m.entry_id) AND p.live
    WHERE (m.tenant_id, m.environment_id, m.match_set) = (s.tenant_id, s.environment_id, s.match_set) AND m.live)
$$;
CREATE FUNCTION north_star_internal.bank_match_own(line uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(bool_and(s.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
      AND NOT north_star_internal.bank_match_posted(s)), true)
    FROM platform.bank_reconciliation_matches m JOIN platform.bank_match_sets s USING (tenant_id, environment_id, match_set)
    WHERE (m.tenant_id, m.environment_id, m.line_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1) AND m.live
$$;
-- A match may tell lines of more than one reconciliation: the others move on too.
CREATE FUNCTION north_star_internal.bank_others_move(r platform.bank_reconciliations, one uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) FROM north_star_internal.bank_reconciliations_move(r.company_id, ARRAY(SELECT m.line_id
      FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set) = (r.tenant_id, r.environment_id, one)
        AND NOT EXISTS (SELECT FROM platform.bank_statement_lines h WHERE (h.tenant_id, h.environment_id, h.reconciliation_id, h.line_id)
          = (m.tenant_id, m.environment_id, r.reconciliation_id, m.line_id) AND h.held)))
$$;

-- One match as a person puts it together: [{lineId, entryId or entryNumber, lineNumber, amount}].
CREATE FUNCTION north_star_internal.bank_match_parts(released uuid, company uuid, args jsonb, ticked boolean, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  parts jsonb := args->'parts'; l platform.bank_lines; made platform.bank_match_sets; held integer; BEGIN
  IF args - ARRAY['act','parts'] <> '{}' OR jsonb_typeof(parts) IS DISTINCT FROM 'array' OR jsonb_array_length(parts) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_known_entries(company, parts, 'bank.entryUnknown');
  parts := north_star_internal.bank_resolve(company, jsonb_build_object('match', parts), 'lines')->'match';
  IF EXISTS (SELECT FROM jsonb_array_elements(parts) p WHERE jsonb_typeof(p) IS DISTINCT FROM 'object'
      OR p - ARRAY['lineId','entryId','lineNumber','amount'] <> '{}' OR jsonb_typeof(p->'lineNumber') IS DISTINCT FROM 'number'
      OR p->>'lineNumber' !~ '^[1-9][0-9]{0,8}$' OR coalesce(jsonb_typeof(p->'amount'), 'null') NOT IN ('string', 'number')) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_uuid(p->'lineId'), north_star_internal.bank_uuid(p->'entryId') FROM jsonb_array_elements(parts) p;
  SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.line_id) = (t, e, company, (parts#>>'{0,lineId}')::uuid);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.lineUnavailable'; END IF;
  PERFORM north_star_internal.bank_account(company, l.account_id);
  PERFORM north_star_internal.bank_account_lock(company, l.account_id, false);
  SELECT jsonb_agg(p || jsonb_build_object('amount', north_star_internal.bank_minor(north_star_internal.bank_amount(p->'amount', l.currency_code))))
    INTO parts FROM jsonb_array_elements(parts) p;
  IF EXISTS (SELECT FROM jsonb_array_elements(parts) p WHERE (p->>'amount')::bigint = 0)
     OR (SELECT count(DISTINCT (p->'lineId', p->'entryId', p->'lineNumber')) FROM jsonb_array_elements(parts) p) <> jsonb_array_length(parts) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT count(*) INTO held FROM north_star_internal.bank_reconciliations_move(company, ARRAY(SELECT (p->>'lineId')::uuid FROM jsonb_array_elements(parts) p));
  made := north_star_internal.bank_match_make(released, company, l.account_id, l.currency_code, parts, NOT ticked, invocation, NULL, NULL);
  PERFORM north_star_internal.bank_match_event(made, 'match', invocation);
  RETURN jsonb_build_object('fact', 'match', 'old', NULL, 'new', jsonb_build_object('matchSet', made.match_set, 'parts', jsonb_array_length(parts),
    'difference', made.difference, 'entryId', made.difference_entry)); END $$;

CREATE FUNCTION north_star_internal.bank_match_take_back(released uuid, company uuid, args jsonb, ticked boolean, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.bank_match_sets; written uuid; held integer; BEGIN
  IF args - ARRAY['act','matchSet'] <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO s FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.match_set)
    = (t, e, company, north_star_internal.bank_uuid(args->'matchSet'));
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.matchUnavailable'; END IF;
  PERFORM north_star_internal.bank_account_lock(company, s.account_id, false);
  SELECT * INTO s FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.match_set) = (t, e, s.match_set);
  IF s.undone_at IS NOT NULL THEN RAISE EXCEPTION 'bank.matchUndone'; END IF;
  IF ticked AND (north_star_internal.bank_match_posted(s) OR s.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid) THEN
    RAISE EXCEPTION 'bank.notYourMatch'; END IF;
  SELECT count(*) INTO held FROM north_star_internal.bank_reconciliations_move(company, ARRAY(SELECT m.line_id FROM platform.bank_reconciliation_matches m
    WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set)));
  written := north_star_internal.bank_match_undo(released, s, invocation);
  PERFORM north_star_internal.bank_match_event(s, 'undo', invocation);
  RETURN jsonb_build_object('fact', 'match', 'old', jsonb_build_object('matchSet', s.match_set, 'undone', false),
    'new', jsonb_build_object('matchSet', s.match_set, 'undone', true, 'entryId', written)); END $$;

-- The history of each reconciliation that holds a line of the match tells it as before.
CREATE FUNCTION north_star_internal.bank_match_event(s platform.bank_match_sets, what text, invocation uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.bank_event(s.company_id, h.reconciliation_id, 'match', NULL, jsonb_build_object(what, s.match_set), $3)
    FROM (SELECT DISTINCT h.reconciliation_id FROM platform.bank_reconciliation_matches m JOIN platform.bank_statement_lines h
        ON (h.tenant_id, h.environment_id, h.line_id) = (m.tenant_id, m.environment_id, m.line_id) AND h.held
      WHERE (m.tenant_id, m.environment_id, m.match_set) = (s.tenant_id, s.environment_id, s.match_set) ORDER BY 1) h
$$;

CREATE OR REPLACE FUNCTION platform.bank_apply_match(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; m jsonb; s platform.bank_statement_lines;
  l record; matched integer := 0; unmatched integer := 0; n integer;
  reversal uuid; ticked boolean; made platform.bank_match_sets; parts jsonb; together uuid[]; undone jsonb; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_match',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','match','unmatch','bankAccountId','currency','act','parts','matchSet','proof']);
  ticked := north_star_internal.role_press_only('prepareMonth', head.company,
    'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank');
  IF args ? 'act' THEN
    IF args->>'act' = 'match' THEN parts := north_star_internal.bank_match_parts(released, head.company, args, ticked, head.invocation);
    ELSIF args->>'act' = 'undo' THEN parts := north_star_internal.bank_match_take_back(released, head.company, args, ticked, head.invocation);
    ELSE RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
      'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(parts))); END IF;
  IF args ?| ARRAY['parts','matchSet'] THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_known_entries(head.company, input->'arguments'->'match', 'bank.entryUnknown');
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'match');
  IF jsonb_typeof(coalesce(args->'match', '[]')) <> 'array' OR jsonb_typeof(coalesce(args->'unmatch', '[]')) <> 'array'
     OR jsonb_array_length(coalesce(args->'match', '[]')) + jsonb_array_length(coalesce(args->'unmatch', '[]'))
        NOT BETWEEN 1 AND 500
     OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(args->'match', '[]')) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object'
       OR x - 'statementLine' - 'entryId' - 'lineNumber' <> '{}'
       OR coalesce(x->>'statementLine', '') !~ '^[1-9][0-9]{0,8}$' OR jsonb_typeof(x->'statementLine') <> 'number'
       OR coalesce(x->>'lineNumber', '') !~ '^[1-9][0-9]{0,8}$' OR jsonb_typeof(x->'lineNumber') <> 'number'
       OR coalesce(x->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x
       WHERE jsonb_typeof(x) <> 'number' OR x::text !~ '^[1-9][0-9]{0,8}$') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_account_lock(head.company, x.bank_account_id, false) FROM platform.bank_reconciliations x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text) = (t, e, head.company, args->>'reconciliationId');
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  -- ROLE-SHARED-1: by the tick a person takes back only what they matched
  -- themselves, and never a line whose fee or interest is in the books.
  -- Every line is asked before the first one changes.
  SELECT min(x::text::integer) INTO n FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x
    JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.reconciliation_id, h.line_number) = (t, e, r.reconciliation_id, x::text::integer)
    WHERE ticked AND NOT north_star_internal.bank_match_own(h.line_id);
  IF n IS NOT NULL THEN RAISE EXCEPTION 'bank.notYourMatch: %', n; END IF;
  FOR n IN SELECT x::text::integer FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x LOOP
    SELECT q.* INTO made FROM platform.bank_statement_lines h
      JOIN platform.bank_reconciliation_matches y ON (y.tenant_id, y.environment_id, y.line_id) = (h.tenant_id, h.environment_id, h.line_id) AND y.live
      JOIN platform.bank_match_sets q ON (q.tenant_id, q.environment_id, q.match_set) = (y.tenant_id, y.environment_id, y.match_set)
      WHERE (h.tenant_id, h.environment_id, h.reconciliation_id, h.line_number) = (t, e, r.reconciliation_id, n) LIMIT 1;
    IF NOT FOUND THEN
      -- It went with another line of this very press: they were one match.
      IF EXISTS (SELECT FROM platform.bank_statement_lines h JOIN platform.bank_reconciliation_matches y
          ON (y.tenant_id, y.environment_id, y.line_id) = (h.tenant_id, h.environment_id, h.line_id) AND y.unmatch_invocation_id = head.invocation
          WHERE (h.tenant_id, h.environment_id, h.reconciliation_id, h.line_number) = (t, e, r.reconciliation_id, n)) THEN
        unmatched := unmatched + 1; CONTINUE; END IF;
      RAISE EXCEPTION 'bank.notMatched: %', n; END IF;
    -- The whole match goes, and what was posted with it is reversed, never left behind (M1).
    IF reversal IS NOT NULL AND north_star_internal.bank_match_posted(made) THEN RAISE EXCEPTION 'bank.onePostedLinePerStep'; END IF;
    PERFORM north_star_internal.bank_others_move(r, made.match_set);
    reversal := coalesce(north_star_internal.bank_match_undo(released, made, head.invocation), reversal);
    unmatched := unmatched + 1; END LOOP;
  -- All at once, so that the two halves of an undone pair see each other.
  together := ARRAY(SELECT (y->>'entryId')::uuid FROM jsonb_array_elements(coalesce(args->'match', '[]')) y);
  undone := north_star_internal.bank_undone_at(r.company_id, together);
  FOR m IN SELECT x FROM jsonb_array_elements(coalesce(args->'match', '[]')) x LOOP
    SELECT * INTO s FROM platform.bank_statement_lines x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.line_number)
        = (t, e, r.reconciliation_id, (m->>'statementLine')::integer);
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementLineUnavailable: %', m->>'statementLine'; END IF;
    IF north_star_internal.bank_line_left(s.line_id) = 0 THEN RAISE EXCEPTION 'bank.statementLineMatched: %', s.line_number; END IF;
    IF NOT EXISTS (SELECT FROM platform.ledger_lines j WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.entry_id, j.line_number)
        = (t, e, r.company_id, r.bank_account_id, (m->>'entryId')::uuid, (m->>'lineNumber')::integer)) THEN RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
    IF EXISTS (SELECT FROM platform.ledger_lines j WHERE (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
        = (t, e, (m->>'entryId')::uuid, (m->>'lineNumber')::integer) AND j.currency_code <> r.currency_code) THEN RAISE EXCEPTION 'bank.currencyMismatch'; END IF;
    SELECT north_star_internal.bank_entry_left(r.company_id, (m->>'entryId')::uuid, (m->>'lineNumber')::integer) AS remains INTO l;
    IF l.remains = 0 THEN RAISE EXCEPTION 'bank.entryAlreadyMatched'; END IF;
    IF l.remains <> s.amount THEN RAISE EXCEPTION 'bank.amountMismatch: statement %, journal %', s.amount, l.remains; END IF;
    PERFORM north_star_internal.bank_match_make(released, r.company_id, r.bank_account_id, r.currency_code, jsonb_build_array(jsonb_build_object(
      'lineId', s.line_id, 'entryId', m->'entryId', 'lineNumber', m->'lineNumber', 'amount', s.amount)), false, head.invocation,
      together, undone);
    matched := matched + 1; END LOOP;
  UPDATE platform.bank_reconciliations x SET revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'match', NULL,
    jsonb_build_object('match', coalesce(args->'match', '[]'), 'unmatch', coalesce(args->'unmatch', '[]'))
      || CASE WHEN reversal IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reversalEntryId', reversal) END, head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('revision', r.revision), 'new', jsonb_build_object(
        'revision', r.revision + 1, 'matched', matched, 'unmatched', unmatched)
        || CASE WHEN reversal IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reversalEntryId', reversal) END)))); END $$;

-- From 0199: what is posted from a line is a match of one part.
CREATE OR REPLACE FUNCTION platform.bank_apply_line_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; s platform.bank_statement_lines;
  counter uuid; counter_role text; entry uuid; reason text; bank_line integer; made uuid := gen_random_uuid(); BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_line_post',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','statementLine','accountId','bankAccountId',
      'currency']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'post');
  IF jsonb_typeof(args->'statementLine') IS DISTINCT FROM 'number' OR (args->>'statementLine') !~ '^[1-9][0-9]{0,8}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  counter := north_star_internal.bank_uuid(args->'accountId');
  PERFORM north_star_internal.bank_account_lock(head.company, x.bank_account_id, false) FROM platform.bank_reconciliations x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text) = (t, e, head.company, args->>'reconciliationId');
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  SELECT * INTO s FROM platform.bank_statement_lines x
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.line_number)
      = (t, e, r.reconciliation_id, (args->>'statementLine')::integer);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementLineUnavailable: %', args->>'statementLine'; END IF;
  IF north_star_internal.bank_line_left(s.line_id) <> s.amount THEN RAISE EXCEPTION 'bank.statementLineMatched: %', s.line_number; END IF;
  PERFORM north_star_internal.bank_account(head.company, r.bank_account_id);
  SELECT a.kind_role_id INTO counter_role FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, head.company, counter) AND a.active;
  IF s.amount < 0 THEN
    IF counter_role IS NULL OR counter_role NOT IN ('northstar.ledger:role.bank_fees', 'northstar.ledger:role.other_expense')
      THEN RAISE EXCEPTION 'bank.feeAccountRefused'; END IF;
    reason := 'bank.fee';
  ELSE
    IF counter_role IS DISTINCT FROM 'northstar.ledger:role.other_income' THEN RAISE EXCEPTION 'bank.interestAccountRefused'; END IF;
    reason := 'bank.interest'; END IF;
  entry := north_star_internal.ledger_write_entry(released, head.company, 'manual',
    jsonb_build_object('civil', to_char(s.statement_date, 'YYYY-MM-DD')), r.currency_code,
    CASE WHEN s.amount < 0 THEN jsonb_build_array(
        jsonb_build_object('accountId', counter, 'side', 'D', 'amount', -s.amount),
        jsonb_build_object('accountId', r.bank_account_id, 'side', 'C', 'amount', -s.amount))
      ELSE jsonb_build_array(
        jsonb_build_object('accountId', r.bank_account_id, 'side', 'D', 'amount', s.amount),
        jsonb_build_object('accountId', counter, 'side', 'C', 'amount', s.amount)) END,
    jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', 1, 'reasonCode', reason), NULL);
  bank_line := CASE WHEN s.amount < 0 THEN 2 ELSE 1 END;
  INSERT INTO platform.bank_match_sets (tenant_id, environment_id, company_id, match_set, account_id, currency_code, principal_id, invocation_id)
    VALUES (t, e, r.company_id, made, r.bank_account_id, r.currency_code, nullif(current_setting('north_star.principal_id', true), '')::uuid, head.invocation);
  INSERT INTO platform.bank_reconciliation_matches (tenant_id, environment_id, company_id, match_set, line_id, entry_id, entry_line, amount, invocation_id)
    VALUES (t, e, r.company_id, made, s.line_id, entry, bank_line, s.amount, head.invocation);
  INSERT INTO platform.bank_line_posts (tenant_id, environment_id, company_id, reconciliation_id, statement_line,
      entry_id, invocation_id)
    VALUES (t, e, r.company_id, r.reconciliation_id, s.line_number, entry, head.invocation);
  UPDATE platform.bank_reconciliations x SET revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'post', NULL,
    jsonb_build_object('statementLine', s.line_number, 'entryId', entry, 'accountId', counter, 'reasonCode', reason),
    head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('revision', r.revision), 'new', jsonb_build_object(
        'revision', r.revision + 1, 'entryId', entry, 'statementLine', s.line_number, 'reasonCode', reason))))); END $$;

-- From 0426: a match goes with a line that is withdrawn; one of a line that stays, stays.
CREATE FUNCTION north_star_internal.bank_matches_with(r platform.bank_reconciliations) RETURNS SETOF platform.bank_match_sets
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.* FROM platform.bank_match_sets s WHERE (s.tenant_id, s.environment_id) = (r.tenant_id, r.environment_id) AND s.undone_at IS NULL
    AND s.match_set IN (SELECT m.match_set FROM platform.bank_imports i
      JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.import_id) = (i.tenant_id, i.environment_id, i.import_id) AND l.live
      JOIN platform.bank_reconciliation_matches m ON (m.tenant_id, m.environment_id, m.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND m.live
      WHERE (i.tenant_id, i.environment_id, i.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id))
$$;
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
  IF EXISTS (SELECT FROM north_star_internal.bank_matches_with(r) s WHERE s.difference_entry IS NOT NULL) THEN
    RAISE EXCEPTION 'bank.postedLinesBound: %', (SELECT string_agg(DISTINCT h.line_number::text, ', ') FROM north_star_internal.bank_matches_with(r) s
      JOIN platform.bank_reconciliation_matches m ON (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set) AND m.live
      JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.reconciliation_id, h.line_id) = (t, e, r.reconciliation_id, m.line_id)
      WHERE s.difference_entry IS NOT NULL); END IF;
  SELECT count(*) INTO released_matches FROM (SELECT north_star_internal.bank_match_undo(released, s, head.invocation)
    FROM north_star_internal.bank_matches_with(r) s) q;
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

-- From 0204: a match says through its lines which reconciliation it is on; on none is as on an open one.
CREATE FUNCTION north_star_internal.bank_entry_open_match(company uuid, entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
    LEFT JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id) = (m.tenant_id, m.environment_id, m.line_id) AND h.held
    LEFT JOIN platform.bank_reconciliations x ON (x.tenant_id, x.environment_id, x.reconciliation_id) = (h.tenant_id, h.environment_id, h.reconciliation_id)
    WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $1, $2) AND m.live AND x.state IS DISTINCT FROM 'completed')
$$;
CREATE OR REPLACE FUNCTION platform.bank_apply_deposit_void(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; d platform.bank_deposits; reason text; legs jsonb; entry uuid;
  day date; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_deposit_void',
    'northstar.ledger:permission.bank_deposit', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['depositId','date','reason']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'void');
  IF jsonb_typeof(args->'date') IS DISTINCT FROM 'string'
     OR coalesce(jsonb_typeof(args->'reason'), 'null') NOT IN ('null', 'string')
     OR char_length(coalesce(args->>'reason', '')) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  reason := nullif(btrim(coalesce(args->>'reason', '')), '');
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM FROM platform.bank_reconciliations x JOIN platform.bank_deposits y
      ON (y.tenant_id, y.environment_id, y.company_id, y.bank_account_id, y.currency_code)
        = (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
    WHERE (y.tenant_id, y.environment_id, y.company_id, y.deposit_id)
        = (t, e, head.company, north_star_internal.bank_uuid(args->'depositId')) AND x.state <> 'discarded'
    FOR SHARE OF x;
  SELECT * INTO d FROM platform.bank_deposits x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.deposit_id)
      = (t, e, head.company, north_star_internal.bank_uuid(args->'depositId')) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.depositUnavailable'; END IF;
  IF d.state <> 'posted' THEN RAISE EXCEPTION 'bank.depositVoided'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (t, e, head.company, d.entry_id) AND m.live)
     AND (north_star_internal.bank_entry_open_match(head.company, d.entry_id)
       OR day <= (SELECT max(x.period_end) FROM platform.bank_reconciliations x
         WHERE (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
           = (t, e, head.company, d.bank_account_id, d.currency_code) AND x.state = 'completed')) THEN
    RAISE EXCEPTION 'bank.depositReconciled'; END IF;
  IF day < (SELECT x.accounting_date FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, d.entry_id)) THEN
    RAISE EXCEPTION 'bank.voidBeforeDeposit'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, d.entry_id) AND NOT a.active) THEN
    RAISE EXCEPTION 'bank.accountRetired'; END IF;
  SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id, 'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
      'amount', l.amount) ORDER BY l.line_number) INTO legs
    FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, d.entry_id);
  entry := north_star_internal.ledger_write_entry(released, head.company, 'manual',
    jsonb_build_object('civil', args->>'date'), d.currency_code, legs,
    jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.depositVoid'), NULL);
  UPDATE platform.bank_deposits x SET state = 'voided', void_entry_id = entry, void_reason = reason,
      void_invocation_id = head.invocation, voided_at = clock_timestamp(),
      void_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
    WHERE (x.tenant_id, x.environment_id, x.deposit_id) = (t, e, d.deposit_id);
  UPDATE platform.bank_deposit_items i SET live = false
    WHERE (i.tenant_id, i.environment_id, i.deposit_id) = (t, e, d.deposit_id) AND i.live;
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact', 'deposit',
      'old', jsonb_build_object('depositId', d.deposit_id, 'state', 'posted'),
      'new', jsonb_build_object('depositId', d.deposit_id, 'state', 'voided', 'entryId', entry))))); END $$;

-- From 0199: beside a banked receipt, an entry that is matched with the bank is not undone
-- while its line is on no finished reconciliation; after one, only on a later day (0204, B ii).
CREATE OR REPLACE FUNCTION north_star_internal.bank_receipt_void_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.ledger_entries; BEGIN
  FOR x IN SELECT o.* FROM platform.ledger_entries o WHERE (o.tenant_id, o.environment_id, o.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
      AND CASE WHEN NEW.reverses_entry_id IS NOT NULL THEN o.entry_id = NEW.reverses_entry_id
        WHEN NEW.reason_code = 'intercompany.reversal' THEN o.entry_id = north_star_internal.intercompany_reversed_entry(NEW)
        ELSE (o.source_type_id, o.record_id) = (NEW.source_type_id, NEW.record_id) END ORDER BY o.entry_id LOOP
    PERFORM north_star_internal.bank_receipt_lock(x.company_id, x.source_type_id, coalesce(x.record_id, x.entry_id));
    IF EXISTS (SELECT FROM platform.bank_deposit_items i WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id)
        = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND i.live) THEN RAISE EXCEPTION 'bank.receiptDeposited'; END IF;
    IF north_star_internal.bank_entry_open_match(x.company_id, x.entry_id) THEN RAISE EXCEPTION 'bank.entryMatched'; END IF;
    -- The opposite of a posting rule's entry has the day of the first, so there only reopening helps.
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m JOIN platform.bank_match_sets s USING (tenant_id, environment_id, match_set)
         JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code, r.state)
           = (s.tenant_id, s.environment_id, s.company_id, s.account_id, s.currency_code, 'completed')
         WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND m.live
           AND NEW.accounting_date <= r.period_end) THEN
      IF NEW.reason_code = 'postingRule.reverse' THEN
        RAISE EXCEPTION 'bank.entryFinishedReopen'; END IF;
      RAISE EXCEPTION 'bank.entryFinished'; END IF; END LOOP;
  RETURN NEW; END $$;
DROP TRIGGER bank_receipt_void_guard ON platform.ledger_entries;
CREATE TRIGGER bank_receipt_void_guard BEFORE INSERT ON platform.ledger_entries FOR EACH ROW
  WHEN (NEW.reason_code IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse', 'intercompany.reversal') OR NEW.reverses_entry_id IS NOT NULL)
  EXECUTE FUNCTION north_star_internal.bank_receipt_void_guard();

-- From 0378: candidates by what is left; any undone pair is offered together, not a deposit's alone;
-- the match of a line is told with all its parts.
CREATE OR REPLACE FUNCTION platform.bank_match_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; r platform.bank_reconciliations; BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence,
      'northstar.ledger:permission.bank_reconcile')
     -- ROLE-SHARED-1: who may match by the tick reads what can be matched.
     AND NOT (north_star_internal.role_press_held('prepareMonth', company) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))) THEN RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object'
     OR arguments - 'bankAccountId' - 'currency' - 'match' - 'unmatch' <> '{}'
     OR coalesce(jsonb_typeof(arguments->'match'), 'array') <> 'array' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<resolved>> BEGIN
    PERFORM north_star_internal.bank_known_entries(company, arguments->'match', 'bank.entryUnknown');
    args := north_star_internal.bank_resolve(company, arguments - 'unmatch', 'match');
    SELECT * INTO r FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text, x.state)
        = (t, e, company, args->>'reconciliationId', 'open');
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.reconciliationUnavailable'; END IF;
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1))
      || CASE WHEN position(':' IN SQLERRM) > 0
           THEN jsonb_build_object('detail', btrim(substr(SQLERRM, position(':' IN SQLERRM) + 1))) ELSE '{}' END; END resolved;
  RETURN jsonb_build_object('reconciliationId', r.reconciliation_id, 'revision', r.revision, 'currency', r.currency_code,
    'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = r.currency_code),
    'periodEnd', to_char(r.period_end, 'YYYY-MM-DD'),
    'lines', (WITH netted AS MATERIALIZED (SELECT half.id AS entry_id, v.entry_number AS pair_number
          FROM north_star_internal.bank_undone_pairs(r.company_id) x CROSS JOIN LATERAL (VALUES (x.entry_id, x.undo_id), (x.undo_id, x.entry_id)) half(id, other)
          JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id) = (t, e, half.other)
          WHERE half.id IN (SELECT north_star_internal.bank_netted(r.company_id, r.period_end))),
        candidate AS (SELECT u.line_number AS statement_line,
          jsonb_build_object('entryNumber', o.entry_number, 'lineNumber', o.line_number,
            'date', to_char(o.accounting_date, 'YYYY-MM-DD'), 'amount', o.amount,
            'reference', north_star_internal.bank_entry_reference(r.company_id, o.entry_id),
            'returnedWith', d.pair_number) AS c,
          abs(o.accounting_date - u.statement_date) AS distance, o.entry_number AS number, o.line_number AS line
        FROM platform.bank_statement_lines u
        JOIN (SELECT b.entry_id, b.line_number, north_star_internal.bank_entry_left(r.company_id, b.entry_id, b.line_number) AS amount, b.entry_number, b.accounting_date
            FROM north_star_internal.bank_open_lines(r) b WHERE b.accounting_date <= r.period_end
          -- A voided deposit and its void that net as of the statement end
          -- are no open lines, but are matched together (ruling B i).
          UNION ALL SELECT j.entry_id, j.line_number, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END,
              x.entry_number, x.accounting_date
            FROM north_star_internal.bank_undone_pairs(r.company_id) dd CROSS JOIN LATERAL (VALUES (dd.entry_id), (dd.undo_id)) half(id)
            JOIN platform.ledger_lines j ON (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code, j.entry_id)
                = (t, e, r.company_id, r.bank_account_id, r.currency_code, half.id)
            JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
            WHERE x.accounting_date <= r.period_end
              AND j.entry_id IN (SELECT north_star_internal.bank_netted(r.company_id, r.period_end))) o
          ON o.amount = u.amount
        -- A voided deposit's entry that nets as of the statement end, and the
        -- entry number of the other one (its pair): offered only when the
        -- statement also carries an unmatched line of the opposite amount (the
        -- bank shows the deposit and its return), to be matched together.
        LEFT JOIN netted d ON d.entry_id = o.entry_id
        WHERE (u.tenant_id, u.environment_id, u.reconciliation_id) = (t, e, r.reconciliation_id)
          AND north_star_internal.bank_line_left(u.line_id) <> 0
          AND (d.pair_number IS NULL OR EXISTS (SELECT FROM platform.bank_statement_lines w
            WHERE (w.tenant_id, w.environment_id, w.reconciliation_id) = (t, e, r.reconciliation_id) AND w.amount = -u.amount
              AND north_star_internal.bank_line_left(w.line_id) <> 0)))
      SELECT coalesce(jsonb_agg(jsonb_build_object('line', s.line_number,
        'date', to_char(s.statement_date, 'YYYY-MM-DD'), 'amount', s.amount, 'description', s.description,
        'lineId', s.line_id,
        'match', (SELECT (array_agg(jsonb_build_object('entryNumber', x.entry_number, 'lineNumber', m.entry_line)
              || CASE WHEN m.amount = s.amount THEN '{}'::jsonb ELSE jsonb_build_object('amount', m.amount) END ORDER BY abs(m.amount) DESC, x.entry_number))[1]
            || jsonb_build_object('matchSet', (array_agg(m.match_set))[1])
            || CASE WHEN count(*) = 1 THEN '{}'::jsonb ELSE jsonb_build_object('parts', jsonb_agg(jsonb_build_object('entryNumber', x.entry_number,
              'lineNumber', m.entry_line, 'amount', m.amount) ORDER BY abs(m.amount) DESC, x.entry_number)) END
          FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
            ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
          WHERE (m.tenant_id, m.environment_id, m.line_id) = (t, e, s.line_id) AND m.live HAVING count(*) > 0),
        'candidates', (SELECT coalesce(jsonb_agg(p.c ORDER BY p.distance, p.number, p.line), '[]')
          FROM (SELECT * FROM candidate q WHERE q.statement_line = s.line_number
            ORDER BY q.distance, q.number, q.line LIMIT 5) p),
        -- Review fix (L7): how many candidates there are, not only the 5 shown.
        'candidateCount', (SELECT count(*) FROM candidate q WHERE q.statement_line = s.line_number))
        ORDER BY s.line_number), '[]')
      FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, r.reconciliation_id)),
    'typed', (SELECT coalesce(jsonb_agg(jsonb_build_object('statementLine', x->'statementLine',
        'entry', (SELECT jsonb_build_object('entryNumber', v.entry_number, 'lineNumber', j.line_number,
            'date', to_char(v.accounting_date, 'YYYY-MM-DD'), 'amount',
            -- What is left of it, and what this very line tells of it: that comes free when it is matched again.
            north_star_internal.bank_entry_left(r.company_id, j.entry_id, j.line_number) + (SELECT coalesce(sum(m.amount), 0)::bigint
              FROM platform.bank_reconciliation_matches m JOIN platform.bank_statement_lines h ON (h.tenant_id, h.environment_id, h.line_id)
                = (m.tenant_id, m.environment_id, m.line_id) AND (h.reconciliation_id, h.line_number::text) = (r.reconciliation_id, x->>'statementLine')
              WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line) = (t, e, r.company_id, j.entry_id, j.line_number) AND m.live),
            'reference', north_star_internal.bank_entry_reference(r.company_id, j.entry_id),
            -- A voided deposit's entry that nets: the entry number of its pair,
            -- which the same step must match (ruling B i).
            'returnedWith', (SELECT w.entry_number FROM north_star_internal.bank_undone_pairs(r.company_id) d
                JOIN platform.ledger_entries w ON (w.tenant_id, w.environment_id, w.entry_id)
                  = (t, e, CASE WHEN d.entry_id = j.entry_id THEN d.undo_id ELSE d.entry_id END)
                WHERE j.entry_id IN (d.entry_id, d.undo_id)
                  AND north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end) LIMIT 1))
          FROM platform.ledger_lines j JOIN platform.ledger_entries v USING (tenant_id, environment_id, entry_id)
          WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.entry_id::text, j.line_number::text)
            = (t, e, r.company_id, r.bank_account_id, x->>'entryId', x->>'lineNumber'))) ORDER BY n), '[]')
      FROM jsonb_array_elements(coalesce(args->'match', '[]')) WITH ORDINALITY AS y(x, n))); END $$;

-- From 0199: the match of a line is its largest part; proposals are of what is left, and stand.
CREATE OR REPLACE FUNCTION platform.bank_reconciliation_review(company uuid, released uuid, pinned_fence bigint,
  reconciliation uuid, window_days integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  r platform.bank_reconciliations; BEGIN
  IF window_days IS NULL OR window_days NOT BETWEEN 0 AND 31 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile') THEN
    RETURN NULL; END IF;
  SELECT * INTO r FROM platform.bank_reconciliations x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id) = (t, e, company, reconciliation);
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('reconciliationId', r.reconciliation_id, 'state', r.state, 'revision', r.revision,
    'bankAccountId', r.bank_account_id, 'currency', r.currency_code,
    'periodStart', to_char(r.period_start, 'YYYY-MM-DD'), 'periodEnd', to_char(r.period_end, 'YYYY-MM-DD'),
    'figures', north_star_internal.bank_figures(r, CASE WHEN r.state = 'completed' THEN (SELECT coalesce(jsonb_agg(
        jsonb_build_object('amount', c.amount)), '[]') FROM platform.bank_outstanding_items c
        WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion) = (t, e, r.reconciliation_id, r.revision))
      ELSE north_star_internal.bank_outstanding(r, '[]') END),
    'outstandingItems', CASE WHEN r.state = 'open' THEN north_star_internal.bank_outstanding(r, '[]') END,
    'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object('line', s.line_number,
        'date', to_char(s.statement_date, 'YYYY-MM-DD'), 'amount', s.amount, 'description', s.description,
        'match', (SELECT jsonb_build_object('entryId', m.entry_id, 'lineNumber', m.entry_line)
          FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.line_id) = (t, e, s.line_id) AND m.live
          ORDER BY abs(m.amount) DESC, m.entry_id LIMIT 1),
        'proposals', CASE WHEN r.state = 'open' THEN (SELECT coalesce(jsonb_agg(p.c ORDER BY p.distance, p.number, p.line), '[]')
          FROM (SELECT jsonb_build_object('entryId', j.entry_id, 'lineNumber', j.line_number, 'entryNumber', x.entry_number,
                  'date', to_char(x.accounting_date, 'YYYY-MM-DD')) AS c,
                abs(x.accounting_date - s.statement_date) AS distance, x.entry_number AS number, j.line_number AS line
            FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
                = (t, e, r.company_id, r.bank_account_id, r.currency_code)
              AND north_star_internal.bank_entry_left(r.company_id, j.entry_id, j.line_number) = s.amount
              AND abs(x.accounting_date - s.statement_date) <= window_days AND x.accounting_date <= r.period_end
              AND j.entry_id NOT IN (SELECT north_star_internal.bank_netted(r.company_id, r.period_end))
            ORDER BY distance, number, line LIMIT 5) p) END)
        ORDER BY s.line_number), '[]')
      FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, r.reconciliation_id))); END $$;

-- From 0426: matched is what has nothing left; what is not matched tells what is left.
CREATE OR REPLACE FUNCTION north_star_internal.bank_source_lines(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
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
        coalesce(r.state, 'none'), CASE WHEN north_star_internal.bank_line_left(l.line_id) = 0 THEN 'yes' ELSE 'no' END
      FROM platform.bank_lines l
      JOIN platform.bank_imports i ON (i.tenant_id, i.environment_id, i.import_id) = (l.tenant_id, l.environment_id, l.import_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      LEFT JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (s.tenant_id, s.environment_id, s.reconciliation_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live; END $$;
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
        round((l.amount - coalesce(k.matched, 0)) / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.bank_lines l
      LEFT JOIN platform.bank_line_totals k ON (k.tenant_id, k.environment_id, k.line_id) = (l.tenant_id, l.environment_id, l.line_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      -- On a reconciliation, or on none yet.
      LEFT JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (l.tenant_id, l.environment_id, l.line_id) AND s.held
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.live
        AND k.matched IS DISTINCT FROM l.amount
    UNION ALL
    SELECT x.entry_number || '/' || l.line_number, a.account_code || ' ' || a.label, 'books', x.accounting_date, 'Journal entry ' || x.entry_number,
        round((CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END - coalesce(k.matched, 0)) / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.ledger_accounts a
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (l.tenant_id, l.environment_id, l.entry_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN platform.bank_entry_totals k ON (k.tenant_id, k.environment_id, k.entry_id, k.entry_line) = (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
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
        AND k.matched IS DISTINCT FROM CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END
        AND l.entry_id NOT IN (SELECT north_star_internal.bank_netted(company, today)); END $$;

-- What a person reads before the yes. {lineId}: the line, what is left of it, what the
-- company allows, and what is open on its account, the likeliest first (at most 300 of
-- them, and how many there are). {matchSet}: a match, to undo it. NULL for who may not.
CREATE FUNCTION platform.bank_match_lookup(company uuid, released uuid, pinned_fence bigint, arguments jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  l platform.bank_lines; s platform.bank_match_sets; k platform.bank_reconciliations; rule jsonb; after integer; told jsonb; BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF arguments ? 'matchSet' THEN
    SELECT * INTO s FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.match_set::text) = (t, e, company, arguments->>'matchSet');
    IF NOT FOUND THEN RETURN jsonb_build_object('refused', 'bank.matchUnavailable'); END IF;
    RETURN jsonb_build_object('undone', s.undone_at IS NOT NULL, 'currency', s.currency_code, 'difference', s.difference::text,
      'minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = s.currency_code),
      'posted', north_star_internal.bank_match_posted(s),
      'finished', EXISTS (SELECT FROM platform.bank_reconciliation_matches m JOIN platform.bank_statement_lines h
          ON (h.tenant_id, h.environment_id, h.line_id) = (m.tenant_id, m.environment_id, m.line_id) AND h.held
        JOIN platform.bank_reconciliations r ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (h.tenant_id, h.environment_id, h.reconciliation_id)
        WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set) AND r.state = 'completed'),
      'parts', (SELECT jsonb_agg(jsonb_build_object('day', to_char(b.day, 'YYYY-MM-DD'), 'words', b.words, 'entry', x.entry_number,
          'amount', m.amount::text, 'isDifference', m.entry_id = s.difference_entry IS TRUE) ORDER BY b.day, m.line_id, x.entry_number)
        FROM platform.bank_reconciliation_matches m JOIN platform.bank_lines b ON (b.tenant_id, b.environment_id, b.line_id) = (m.tenant_id, m.environment_id, m.line_id)
        JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
        WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set))); END IF;
  SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.line_id::text) = (t, e, company, arguments->>'lineId') AND x.live;
  IF NOT FOUND THEN RETURN jsonb_build_object('refused', 'bank.lineUnavailable'); END IF;
  SELECT r.* INTO k FROM platform.bank_statement_lines h JOIN platform.bank_reconciliations r
      ON (r.tenant_id, r.environment_id, r.reconciliation_id) = (h.tenant_id, h.environment_id, h.reconciliation_id)
    WHERE (h.tenant_id, h.environment_id, h.line_id) = (t, e, l.line_id) AND h.held;
  rule := north_star_internal.bank_match_rule(released, company, l.account_id);
  after := coalesce((rule->>'after')::integer, 5);
  WITH open AS (SELECT j.entry_id, j.line_number, x.entry_number, x.accounting_date AS day,
        CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END - coalesce(m.matched, 0) AS remains
      FROM platform.ledger_lines j JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
      LEFT JOIN platform.bank_entry_totals m ON (m.tenant_id, m.environment_id, m.entry_id, m.entry_line) = (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
      WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code) = (t, e, company, l.account_id, l.currency_code)
        AND x.accounting_date <= coalesce(k.period_end, l.day + after)
        AND CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END - coalesce(m.matched, 0) <> 0
        AND j.entry_id NOT IN (SELECT north_star_internal.bank_netted(company, coalesce(k.period_end, 'infinity'::date)))),
    ranked AS (SELECT o.*, row_number() OVER (ORDER BY o.remains = l.amount DESC, sign(o.remains) = sign(l.amount) DESC, abs(o.day - l.day), o.entry_number, o.line_number) AS nth
      FROM open o)
  SELECT jsonb_build_object('open', (SELECT count(*) FROM ranked), 'entries', (SELECT coalesce(jsonb_agg(jsonb_build_object('entryId', r.entry_id,
        'lineNumber', r.line_number, 'number', r.entry_number, 'day', to_char(r.day, 'YYYY-MM-DD'), 'left', r.remains::text,
        'of', north_star_internal.bank_entry_reference(company, r.entry_id)) ORDER BY r.nth), '[]') FROM ranked r WHERE r.nth <= 300)) INTO told;
  RETURN told || jsonb_build_object('day', to_char(l.day, 'YYYY-MM-DD'), 'words', l.words, 'amount', l.amount::text, 'left', north_star_internal.bank_line_left(l.line_id)::text,
    'currency', l.currency_code, 'minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = l.currency_code),
    'account', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, l.account_id)),
    'finished', k.state IS NOT DISTINCT FROM 'completed',
    'most', north_star_internal.bank_match_most(rule, l.currency_code)::text,
    -- By the tick of who prepares the month none is booked: the act asks the same.
    'mayDiffer', NOT north_star_internal.role_press_only('prepareMonth', company, 'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank'),
    'differenceAccount', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code)
      = (t, e, company, rule#>>'{difference,account}'))); END $$;

-- The matches of a company, for the block that lists any source: one row for each.
CREATE FUNCTION north_star_internal.bank_source_matches(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, day date, words text, amount numeric, entries text, difference numeric, currency text, stands text, matched_on date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text, NULL::numeric, NULL::text, NULL::text, NULL::date; RETURN; END IF;
  RETURN QUERY
    SELECT s.match_set::text, a.account_code || ' ' || a.label, w.day, w.words, round(w.amount / 10::numeric ^ u.minor_unit, u.minor_unit), n.entries,
        round(s.difference / 10::numeric ^ u.minor_unit, u.minor_unit), s.currency_code, CASE WHEN s.undone_at IS NULL THEN 'stands' ELSE 'undone' END,
        north_star_internal.ledger_business_day(company, s.recorded_at)
      FROM platform.bank_match_sets s
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (s.tenant_id, s.environment_id, s.company_id, s.account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = s.currency_code
      -- What the lines of it come to; the first of them names the row.
      CROSS JOIN LATERAL (SELECT min(b.day) AS day, (array_agg(b.words ORDER BY b.day, b.place))[1] AS words, sum(b.amount) AS amount FROM platform.bank_lines b
        WHERE (b.tenant_id, b.environment_id) = (s.tenant_id, s.environment_id) AND b.line_id IN (SELECT m.line_id FROM platform.bank_reconciliation_matches m
          WHERE (m.tenant_id, m.environment_id, m.match_set) = (s.tenant_id, s.environment_id, s.match_set))) w
      CROSS JOIN LATERAL (SELECT string_agg(x.entry_number::text, ', ' ORDER BY x.entry_number) AS entries FROM platform.ledger_entries x
        WHERE (x.tenant_id, x.environment_id) = (s.tenant_id, s.environment_id) AND x.entry_id IN (SELECT m.entry_id FROM platform.bank_reconciliation_matches m
          WHERE (m.tenant_id, m.environment_id, m.match_set) = (s.tenant_id, s.environment_id, s.match_set))) n
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company); END $$;

REVOKE ALL ON FUNCTION north_star_internal.bank_totals_follow(),
  north_star_internal.bank_lines_matched_stay(),
  north_star_internal.bank_match_most(jsonb,text),
  north_star_internal.bank_match_sets_guard(),
  north_star_internal.bank_totals_guard(),
  north_star_internal.bank_match_whole(),
  north_star_internal.bank_undone_pairs(uuid),
  north_star_internal.bank_netted(uuid,date),
  north_star_internal.bank_entry_left(uuid,uuid,integer),
  north_star_internal.bank_line_left(uuid),
  north_star_internal.bank_match_rule(uuid,uuid,uuid),
  north_star_internal.bank_reconciliations_move(uuid,uuid[]),
  north_star_internal.bank_undone_at(uuid,uuid[]),
  north_star_internal.bank_match_make(uuid,uuid,uuid,text,jsonb,boolean,uuid,uuid[],jsonb),
  north_star_internal.bank_match_undo(uuid,platform.bank_match_sets,uuid),
  north_star_internal.bank_match_posted(platform.bank_match_sets),
  north_star_internal.bank_match_own(uuid),
  north_star_internal.bank_others_move(platform.bank_reconciliations,uuid),
  north_star_internal.bank_match_parts(uuid,uuid,jsonb,boolean,uuid),
  north_star_internal.bank_match_take_back(uuid,uuid,jsonb,boolean,uuid),
  north_star_internal.bank_match_event(platform.bank_match_sets,text,uuid),
  north_star_internal.bank_matches_with(platform.bank_reconciliations),
  north_star_internal.bank_entry_open_match(uuid,uuid),
  north_star_internal.bank_source_matches(uuid,uuid,bigint,boolean),
  platform.bank_match_lookup(uuid,uuid,bigint,jsonb) FROM PUBLIC;
-- The two on the owner's list, for the logins that read the bank today.
GRANT EXECUTE ON FUNCTION platform.bank_match_lookup(uuid,uuid,bigint,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.bank_source_matches(uuid,uuid,bigint,boolean) TO north_star_module_runtime;
