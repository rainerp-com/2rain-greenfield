-- ACCT-BANK-1 slice 1 (docs/execution/audits/ACCOUNTING-STATUS.md section 5, design read
-- amendments 15a-e, 16, 17): bank statement import and matching. Nothing here writes the
-- journal. A bank account binds one active cash account of the company and one currency.
-- A statement file is reserved by its digest, its original bytes are attached only by the
-- scanner login, and the statement and its lines are stored once, immutable. The file's
-- currency (OFX CURDEF, or the one declared for a CSV) must be the bank account's own. A person
-- confirms a match of one statement line to one or more journal lines on the bound account
-- whose amounts sum exactly to the line, and may end it with a reason. A statement with no
-- live match may be withdrawn (kept, marked with who, when and why) so its corrected file
-- can be imported again. Every table is
-- tenant, environment and company keyed, forces row level security and has no grant: the
-- definers below are the only path, and each one scopes by the trusted tenant and the
-- caller's company grant. Amounts are whole minor units, parsed by code, never by AI.

CREATE TABLE platform.ledger_bank_accounts (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  account_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  label text NOT NULL CHECK (btrim(label) <> '' AND length(label) <= 200),
  PRIMARY KEY (tenant_id, environment_id, company_id, bank_account_id),
  UNIQUE (tenant_id, environment_id, company_id, bank_account_id, currency_code),
  UNIQUE (tenant_id, environment_id, company_id, account_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts
);

-- A reservation names the digest before any scanner work; the bytes table below is
-- written by the scanner login only, and its check ties the digest to the bytes.
CREATE TABLE platform.ledger_bank_files (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  file_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  file_sha256 text NOT NULL CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_format text NOT NULL CHECK (file_format IN ('csv','ofx')),
  reserved_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, file_id),
  UNIQUE (tenant_id, environment_id, company_id, file_id, file_sha256),
  FOREIGN KEY (tenant_id, environment_id, company_id, bank_account_id) REFERENCES platform.ledger_bank_accounts
);
CREATE TABLE platform.ledger_bank_file_bytes (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  file_id uuid NOT NULL,
  file_sha256 text NOT NULL,
  original_bytes bytea NOT NULL,
  scanner_policy text NOT NULL CHECK (length(scanner_policy) > 0),
  PRIMARY KEY (tenant_id, environment_id, company_id, file_id),
  UNIQUE (tenant_id, environment_id, company_id, file_id, file_sha256),
  CHECK (octet_length(original_bytes) BETWEEN 1 AND 1048576 AND file_sha256 = encode(sha256(original_bytes), 'hex')),
  FOREIGN KEY (tenant_id, environment_id, company_id, file_id, file_sha256) REFERENCES platform.ledger_bank_files
    (tenant_id, environment_id, company_id, file_id, file_sha256)
);

-- One statement per scanned file, and one live (not withdrawn) per digest in a company:
-- the same file imported twice is refused, never stored twice (bank.duplicateFile). A
-- withdrawn statement keeps its row and lines; only the withdrawn columns are ever set, once.
CREATE TABLE platform.ledger_bank_statements (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  currency_code text NOT NULL,
  file_id uuid NOT NULL,
  file_sha256 text NOT NULL,
  parser text NOT NULL CHECK (btrim(parser) <> '' AND length(parser) <= 100),
  mapping jsonb NOT NULL CHECK (jsonb_typeof(mapping) = 'object'),
  period_from date NOT NULL CHECK (isfinite(period_from)),
  period_to date NOT NULL CHECK (isfinite(period_to)),
  line_count integer NOT NULL CHECK (line_count >= 1),
  closing_balance bigint,
  closing_on date CHECK (isfinite(closing_on)),
  imported_by uuid NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  withdrawn_by uuid,
  withdrawn_at timestamptz,
  withdraw_reason text CHECK (btrim(withdraw_reason) <> '' AND length(withdraw_reason) <= 500),
  PRIMARY KEY (tenant_id, environment_id, company_id, statement_id),
  UNIQUE (tenant_id, environment_id, company_id, statement_id, bank_account_id, currency_code),
  UNIQUE (tenant_id, environment_id, company_id, file_id),
  CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL) AND (withdrawn_at IS NULL) = (withdraw_reason IS NULL)),
  CHECK (period_from <= period_to),
  CHECK ((closing_balance IS NULL) = (closing_on IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, file_id, file_sha256) REFERENCES platform.ledger_bank_file_bytes
    (tenant_id, environment_id, company_id, file_id, file_sha256),
  FOREIGN KEY (tenant_id, environment_id, company_id, bank_account_id, currency_code) REFERENCES platform.ledger_bank_accounts
    (tenant_id, environment_id, company_id, bank_account_id, currency_code)
);

-- A line is identified by its statement (its file digest) and its position in the
-- file (amendment 15b). Same-day, same-amount lines are all kept; a line that repeats
-- one of an earlier statement of the same bank account is flagged, never dropped.
CREATE TABLE platform.ledger_bank_statement_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  line_number integer NOT NULL CHECK (line_number >= 1),
  bank_account_id uuid NOT NULL,
  currency_code text NOT NULL,
  posted_on date NOT NULL CHECK (isfinite(posted_on)),
  amount bigint NOT NULL CHECK (amount <> 0),
  description text NOT NULL CHECK (length(description) <= 500),
  reference text CHECK (length(reference) <= 200),
  repeats_statement_id uuid,
  repeats_line_number integer,
  PRIMARY KEY (tenant_id, environment_id, company_id, statement_id, line_number),
  CHECK ((repeats_statement_id IS NULL) = (repeats_line_number IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, statement_id, bank_account_id, currency_code)
    REFERENCES platform.ledger_bank_statements (tenant_id, environment_id, company_id, statement_id, bank_account_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, company_id, repeats_statement_id, repeats_line_number)
    REFERENCES platform.ledger_bank_statement_lines (tenant_id, environment_id, company_id, statement_id, line_number)
);
CREATE UNIQUE INDEX ledger_bank_statements_one_file ON platform.ledger_bank_statements
  (tenant_id, environment_id, company_id, file_sha256) WHERE withdrawn_at IS NULL;
CREATE INDEX ledger_bank_lines_account_day ON platform.ledger_bank_statement_lines
  (tenant_id, environment_id, company_id, bank_account_id, posted_on, amount);

-- A confirmed match: one statement line, one or more journal lines. Only the end
-- columns may ever be set, once. At most one live match per statement line, and a
-- journal line is in at most one live match (the two partial unique indexes).
CREATE TABLE platform.ledger_bank_matches (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  match_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  line_number integer NOT NULL,
  confirmed_by uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  ended_by uuid,
  ended_at timestamptz,
  end_reason text CHECK (btrim(end_reason) <> '' AND length(end_reason) <= 500),
  PRIMARY KEY (tenant_id, environment_id, company_id, match_id),
  CHECK ((ended_at IS NULL) = (ended_by IS NULL) AND (ended_at IS NULL) = (end_reason IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, statement_id, line_number)
    REFERENCES platform.ledger_bank_statement_lines (tenant_id, environment_id, company_id, statement_id, line_number)
);
CREATE UNIQUE INDEX ledger_bank_matches_live_line ON platform.ledger_bank_matches
  (tenant_id, environment_id, company_id, statement_id, line_number) WHERE ended_at IS NULL;
CREATE TABLE platform.ledger_bank_match_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  match_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  gl_line_number integer NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  ended_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, company_id, match_id, entry_id, gl_line_number),
  FOREIGN KEY (tenant_id, environment_id, company_id, match_id) REFERENCES platform.ledger_bank_matches,
  FOREIGN KEY (tenant_id, environment_id, entry_id, gl_line_number) REFERENCES platform.ledger_lines
    (tenant_id, environment_id, entry_id, line_number)
);
CREATE UNIQUE INDEX ledger_bank_match_lines_live ON platform.ledger_bank_match_lines
  (tenant_id, environment_id, entry_id, gl_line_number) WHERE ended_at IS NULL;

-- Accounts, files, bytes and lines are append-only for every role. A statement changes
-- once: the withdrawn columns, from empty to set. Matches change once: the end columns.
CREATE FUNCTION north_star_internal.ledger_bank_match_end_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' OR OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL
    OR (to_jsonb(NEW) - ARRAY['ended_at','ended_by','end_reason']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['ended_at','ended_by','end_reason']) THEN
    RAISE EXCEPTION 'bank.matchImmutable'; END IF;
  RETURN NEW; END $$;
CREATE FUNCTION north_star_internal.ledger_bank_withdraw_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' OR OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL
    OR (to_jsonb(NEW) - ARRAY['withdrawn_at','withdrawn_by','withdraw_reason']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['withdrawn_at','withdrawn_by','withdraw_reason']) THEN
    RAISE EXCEPTION 'bank.statementImmutable'; END IF;
  RETURN NEW; END $$;
DO $tables$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['ledger_bank_accounts','ledger_bank_files','ledger_bank_file_bytes',
      'ledger_bank_statements','ledger_bank_statement_lines','ledger_bank_matches','ledger_bank_match_lines'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', tab); END LOOP;
  FOREACH tab IN ARRAY ARRAY['ledger_bank_accounts','ledger_bank_files','ledger_bank_file_bytes',
      'ledger_bank_statement_lines'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I '
      'FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only()', tab || '_append_only', tab); END LOOP;
  CREATE TRIGGER ledger_bank_statements_append_only BEFORE DELETE OR TRUNCATE ON platform.ledger_bank_statements
    FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();
  CREATE TRIGGER ledger_bank_statements_withdraw_only BEFORE UPDATE ON platform.ledger_bank_statements
    FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_bank_withdraw_only();
  FOREACH tab IN ARRAY ARRAY['ledger_bank_matches','ledger_bank_match_lines'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I '
      'FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_bank_match_end_only()', tab || '_end_only', tab);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I '
      'FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only()', tab || '_no_truncate', tab); END LOOP; END $tables$;

-- Authority: the trusted principal holds the permission through a membership that is
-- unscoped or scoped to this company ("not yours" and "not there" are one refusal).
-- A writer also needs the company live, its master row held FOR SHARE until commit.
CREATE FUNCTION north_star_internal.ledger_bank_access(company uuid, permission text, writing boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.bank_statements')
    THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  IF writing AND north_star_internal.ledger_company_live(company, true) IS NULL
    THEN RAISE EXCEPTION 'bank.unavailable'; END IF; END $$;

-- Bind a bank account to an active cash account of the company in one currency. The
-- books_configure grant that sets books start and puts accounts governs it. Repeating
-- the same binding is a no-op; a different binding under the same id is refused.
CREATE FUNCTION platform.ledger_bank_account_put(company uuid, bank_account uuid, code text, currency text, label text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  account uuid; existing platform.ledger_bank_accounts; BEGIN
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
    OR north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  SELECT a.account_id INTO account FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, code)
      AND a.active AND a.kind_role_id = 'northstar.ledger:role.cash' FOR SHARE;
  IF account IS NULL THEN RAISE EXCEPTION 'bank.notCashAccount'; END IF;
  INSERT INTO platform.ledger_bank_accounts VALUES (t, e, company, bank_account, account, currency, label)
    ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN bank_account; END IF;
  SELECT * INTO existing FROM platform.ledger_bank_accounts b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.bank_account_id) = (t, e, company, bank_account);
  IF existing.account_id = account AND existing.currency_code = currency AND existing.label = label THEN RETURN bank_account; END IF;
  RAISE EXCEPTION 'bank.accountBound'; END $$;

-- Reserve a statement file by its digest before scanning. The file's currency (an OFX
-- file's CURDEF; for a CSV, the one the person declares) must be the bank account's own.
-- A digest of a live statement of this company is refused here, and again by the unique
-- index; a withdrawn statement's digest may be imported again.
CREATE FUNCTION platform.ledger_bank_reserve(company uuid, bank_account uuid, file uuid, digest text, format text,
  file_currency text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  earlier uuid; account_currency text; BEGIN
  PERFORM north_star_internal.ledger_bank_access(company, 'northstar.ledger:permission.bank_import', true);
  SELECT b.currency_code INTO account_currency FROM platform.ledger_bank_accounts b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.bank_account_id) = (t, e, company, bank_account);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  IF file_currency IS DISTINCT FROM account_currency THEN RAISE EXCEPTION 'bank.currencyMismatch'; END IF;
  SELECT s.statement_id INTO earlier FROM platform.ledger_bank_statements s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.file_sha256) = (t, e, company, digest) AND s.withdrawn_at IS NULL;
  IF earlier IS NOT NULL THEN RAISE EXCEPTION 'bank.duplicateFile' USING DETAIL = earlier::text; END IF;
  INSERT INTO platform.ledger_bank_files (tenant_id, environment_id, company_id, file_id, bank_account_id, principal_id,
      file_sha256, file_format)
    VALUES (t, e, company, file, bank_account, nullif(current_setting('north_star.principal_id', true), '')::uuid,
      digest, format); END $$;

-- Only the scanner login attests the original bytes of a reserved file.
CREATE FUNCTION platform.ledger_bank_store_scanned(t uuid, e uuid, company uuid, file uuid, digest text, bytes bytea, policy text)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.ledger_bank_file_bytes VALUES (t, e, company, file, digest, bytes, policy)
$$;

-- Store the statement and its lines, parsed by code from the scanned bytes. The lines
-- arrive in file order with their positions; an amount is a signed integer string of
-- minor units (a deposit is positive). The reserving principal imports its own file.
CREATE FUNCTION platform.ledger_bank_import(company uuid, file uuid, statement uuid, parser text, mapping jsonb,
  lines jsonb, closing jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  f platform.ledger_bank_files; currency text; n integer; first_day date; last_day date; repeats integer; overlapping jsonb;
  closing_amount bigint; closing_day date; earlier uuid; BEGIN
  PERFORM north_star_internal.ledger_bank_access(company, 'northstar.ledger:permission.bank_import', true);
  SELECT x.* INTO f FROM platform.ledger_bank_files x JOIN platform.ledger_bank_file_bytes USING
      (tenant_id, environment_id, company_id, file_id, file_sha256)
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.file_id, x.principal_id) =
      (t, e, company, file, nullif(current_setting('north_star.principal_id', true), '')::uuid);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.fileNotScanned'; END IF;
  SELECT b.currency_code INTO STRICT currency FROM platform.ledger_bank_accounts b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.bank_account_id) = (t, e, company, f.bank_account_id);
  IF jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 5000
    OR EXISTS (SELECT FROM jsonb_array_elements(lines) WITH ORDINALITY l(v, i) WHERE
      jsonb_typeof(v) IS DISTINCT FROM 'object'
      OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v) k) <> ARRAY['amount','description','lineNumber','postedOn','reference']
      OR jsonb_typeof(v->'lineNumber') IS DISTINCT FROM 'number' OR (v->>'lineNumber') !~ '^[1-9][0-9]{0,8}$'
      OR jsonb_typeof(v->'amount') IS DISTINCT FROM 'string' OR (v->>'amount') !~ '^-?[1-9][0-9]{0,17}$'
      OR jsonb_typeof(v->'postedOn') IS DISTINCT FROM 'string' OR (v->>'postedOn') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR jsonb_typeof(v->'description') IS DISTINCT FROM 'string' OR length(v->>'description') > 500
      OR jsonb_typeof(v->'reference') NOT IN ('string','null') OR length(v->>'reference') > 200)
    THEN RAISE EXCEPTION 'bank.invalidLines'; END IF;
  IF EXISTS (SELECT FROM (SELECT (v->>'lineNumber')::integer AS ln,
        lag((v->>'lineNumber')::integer) OVER (ORDER BY i) AS prior, v->>'postedOn' AS day
      FROM jsonb_array_elements(lines) WITH ORDINALITY l(v, i)) q
      WHERE q.ln <= coalesce(q.prior, 0) OR to_char(to_date(q.day, 'YYYY-MM-DD'), 'YYYY-MM-DD') <> q.day)
    THEN RAISE EXCEPTION 'bank.invalidLines'; END IF;
  IF closing IS NOT NULL THEN
    IF jsonb_typeof(closing) IS DISTINCT FROM 'object' OR jsonb_typeof(closing->'amount') IS DISTINCT FROM 'string'
      OR (closing->>'amount') !~ '^(0|-?[1-9][0-9]{0,17})$' OR (closing->>'on') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR to_char(to_date(closing->>'on', 'YYYY-MM-DD'), 'YYYY-MM-DD') <> closing->>'on'
      THEN RAISE EXCEPTION 'bank.invalidLines'; END IF;
    closing_amount := (closing->>'amount')::bigint; closing_day := to_date(closing->>'on', 'YYYY-MM-DD'); END IF;
  SELECT count(*), min(to_date(v->>'postedOn', 'YYYY-MM-DD')), max(to_date(v->>'postedOn', 'YYYY-MM-DD'))
    INTO n, first_day, last_day FROM jsonb_array_elements(lines) v; BEGIN
    INSERT INTO platform.ledger_bank_statements (tenant_id, environment_id, company_id, statement_id, bank_account_id,
        currency_code, file_id, file_sha256, parser, mapping, period_from, period_to, line_count, closing_balance,
        closing_on, imported_by)
      VALUES (t, e, company, statement, f.bank_account_id, currency, file, f.file_sha256, parser, mapping, first_day,
        last_day, n, closing_amount, closing_day, f.principal_id);
  EXCEPTION WHEN unique_violation THEN
    SELECT s.statement_id INTO earlier FROM platform.ledger_bank_statements s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.file_sha256) = (t, e, company, f.file_sha256)
        AND s.withdrawn_at IS NULL;
    RAISE EXCEPTION 'bank.duplicateFile' USING DETAIL = coalesce(earlier::text, ''); END;
  -- A line equal in day, amount and reference (or description, when the bank gives no
  -- reference) to a line of an earlier live statement of this bank account is flagged.
  INSERT INTO platform.ledger_bank_statement_lines (tenant_id, environment_id, company_id, statement_id, line_number,
      bank_account_id, currency_code, posted_on, amount, description, reference, repeats_statement_id, repeats_line_number)
    SELECT t, e, company, statement, (v->>'lineNumber')::integer, f.bank_account_id, currency,
        to_date(v->>'postedOn', 'YYYY-MM-DD'), (v->>'amount')::bigint, v->>'description', v->>'reference',
        prior.statement_id, prior.line_number
      FROM jsonb_array_elements(lines) v
      LEFT JOIN LATERAL (SELECT o.statement_id, o.line_number FROM platform.ledger_bank_statement_lines o
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.bank_account_id) = (t, e, company, f.bank_account_id)
          AND o.statement_id <> statement AND o.posted_on = to_date(v->>'postedOn', 'YYYY-MM-DD')
          AND o.amount = (v->>'amount')::bigint
          AND coalesce(o.reference, o.description) = coalesce(v->>'reference', v->>'description')
          AND EXISTS (SELECT FROM platform.ledger_bank_statements w WHERE (w.tenant_id, w.environment_id, w.company_id,
            w.statement_id) = (o.tenant_id, o.environment_id, o.company_id, o.statement_id) AND w.withdrawn_at IS NULL)
        ORDER BY o.statement_id, o.line_number LIMIT 1) prior ON true;
  SELECT count(*) INTO repeats FROM platform.ledger_bank_statement_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.statement_id) = (t, e, company, statement)
      AND l.repeats_statement_id IS NOT NULL;
  SELECT coalesce(jsonb_agg(s.statement_id ORDER BY s.period_from, s.statement_id), '[]') INTO overlapping
    FROM platform.ledger_bank_statements s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.bank_account_id) = (t, e, company, f.bank_account_id)
      AND s.statement_id <> statement AND s.period_from <= last_day AND s.period_to >= first_day
      AND s.withdrawn_at IS NULL;
  RETURN jsonb_build_object('statementId', statement, 'lineCount', n, 'periodFrom', first_day, 'periodTo', last_day,
    'repeatedLines', repeats, 'overlappingStatements', overlapping); END $$;

-- Live matches of a company, and whether a matched journal line's source has since
-- written a later entry on the same account (a void or edit): shown, never hidden.
CREATE FUNCTION north_star_internal.ledger_bank_source_changed(t uuid, e uuid, company uuid, live_match uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_bank_match_lines m
    JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
    JOIN platform.ledger_lines gl ON (gl.tenant_id, gl.environment_id, gl.entry_id, gl.line_number) =
      (m.tenant_id, m.environment_id, m.entry_id, m.gl_line_number)
    JOIN platform.ledger_entries later ON (later.tenant_id, later.environment_id, later.company_id,
        later.source_type_id, later.record_id) = (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id)
      AND later.entry_number > x.entry_number
    WHERE (m.tenant_id, m.environment_id, m.company_id, m.match_id) = (t, e, company, live_match) AND m.ended_at IS NULL
      AND x.record_id IS NOT NULL
      AND EXISTS (SELECT FROM platform.ledger_lines ll WHERE (ll.tenant_id, ll.environment_id, ll.entry_id, ll.account_id) =
        (later.tenant_id, later.environment_id, later.entry_id, gl.account_id)))
$$;

-- The company's statements with their unmatched count and overlapping live statements. A
-- withdrawn statement is listed with who withdrew it and when, and has nothing unmatched.
CREATE FUNCTION platform.ledger_bank_statements_read(company uuid, bank_account uuid)
RETURNS TABLE (statement_id uuid, bank_account_id uuid, currency_code text, file_sha256 text, period_from date,
  period_to date, line_count integer, unmatched_count bigint, closing_balance bigint, closing_on date,
  imported_by uuid, imported_at timestamptz, overlapping_statements uuid[], withdrawn_by uuid, withdrawn_at timestamptz,
  withdraw_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  RETURN QUERY SELECT s.statement_id, s.bank_account_id, s.currency_code, s.file_sha256, s.period_from, s.period_to,
      s.line_count,
      (SELECT count(*) FROM platform.ledger_bank_statement_lines l
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.statement_id) = (s.tenant_id, s.environment_id, s.company_id, s.statement_id)
          AND NOT EXISTS (SELECT FROM platform.ledger_bank_matches m WHERE (m.tenant_id, m.environment_id, m.company_id,
            m.statement_id, m.line_number) = (l.tenant_id, l.environment_id, l.company_id, l.statement_id, l.line_number)
            AND m.ended_at IS NULL) AND s.withdrawn_at IS NULL),
      s.closing_balance, s.closing_on, s.imported_by, s.imported_at,
      coalesce((SELECT array_agg(o.statement_id ORDER BY o.period_from, o.statement_id) FROM platform.ledger_bank_statements o
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.bank_account_id) = (s.tenant_id, s.environment_id, s.company_id, s.bank_account_id)
          AND o.statement_id <> s.statement_id AND o.period_from <= s.period_to AND o.period_to >= s.period_from
          AND o.withdrawn_at IS NULL), '{}'),
      s.withdrawn_by, s.withdrawn_at, s.withdraw_reason
    FROM platform.ledger_bank_statements s
    WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
      AND (bank_account IS NULL OR s.bank_account_id = bank_account)
    ORDER BY s.period_from, s.imported_at, s.statement_id; END $$;

-- Statement lines with their match state: unmatched, matched, sourceChanged, or withdrawn
-- (its statement was withdrawn). With unmatched_only, the lines of every live statement of
-- the bank account that have no live match.
CREATE FUNCTION platform.ledger_bank_lines_read(company uuid, bank_account uuid, statement uuid, unmatched_only boolean)
RETURNS TABLE (statement_id uuid, line_number integer, posted_on date, amount bigint, currency_code text,
  description text, reference text, repeats_statement_id uuid, repeats_line_number integer, match_id uuid,
  match_state text, matched_lines jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  RETURN QUERY SELECT l.statement_id, l.line_number, l.posted_on, l.amount, l.currency_code, l.description, l.reference,
      l.repeats_statement_id, l.repeats_line_number, m.match_id,
      CASE WHEN st.withdrawn_at IS NOT NULL THEN 'withdrawn' WHEN m.match_id IS NULL THEN 'unmatched'
        WHEN north_star_internal.ledger_bank_source_changed(t, e, company, m.match_id) THEN 'sourceChanged'
        ELSE 'matched' END,
      (SELECT jsonb_agg(jsonb_build_object('entryId', ml.entry_id, 'lineNumber', ml.gl_line_number,
          'amount', ml.amount::text) ORDER BY ml.entry_id, ml.gl_line_number)
        FROM platform.ledger_bank_match_lines ml
        WHERE (ml.tenant_id, ml.environment_id, ml.company_id, ml.match_id) = (t, e, company, m.match_id))
    FROM platform.ledger_bank_statement_lines l
    JOIN platform.ledger_bank_statements st ON (st.tenant_id, st.environment_id, st.company_id, st.statement_id) =
      (l.tenant_id, l.environment_id, l.company_id, l.statement_id)
    LEFT JOIN platform.ledger_bank_matches m ON (m.tenant_id, m.environment_id, m.company_id, m.statement_id, m.line_number) =
      (l.tenant_id, l.environment_id, l.company_id, l.statement_id, l.line_number) AND m.ended_at IS NULL
    WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)
      AND (statement IS NULL OR l.statement_id = statement)
      AND (bank_account IS NULL OR l.bank_account_id = bank_account)
      AND (NOT unmatched_only OR (m.match_id IS NULL AND st.withdrawn_at IS NULL))
    ORDER BY l.posted_on, l.statement_id, l.line_number; END $$;

-- Candidate journal lines for one statement line: lines of this company on the bound
-- account, in its currency, on the side the money moved (a deposit debits cash), no
-- larger than the statement amount, dated within the window, and in no live match.
CREATE FUNCTION platform.ledger_bank_candidates(company uuid, statement uuid, line integer, window_days integer)
RETURNS TABLE (entry_id uuid, line_number integer, entry_number bigint, accounting_date date, entry_kind text,
  source_type_id text, record_id uuid, side text, amount bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.ledger_bank_statement_lines; bound uuid; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  PERFORM north_star_internal.ledger_bank_access(company, 'northstar.ledger:permission.bank_match', false);
  IF window_days IS NULL OR window_days NOT BETWEEN 0 AND 62 THEN RAISE EXCEPTION 'bank.window'; END IF;
  SELECT * INTO s FROM platform.ledger_bank_statement_lines x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.statement_id, x.line_number) = (t, e, company, statement, line);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  PERFORM FROM platform.ledger_bank_statements st
    WHERE (st.tenant_id, st.environment_id, st.company_id, st.statement_id) = (t, e, company, statement)
      AND st.withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementWithdrawn'; END IF;
  SELECT b.account_id INTO STRICT bound FROM platform.ledger_bank_accounts b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.bank_account_id) = (t, e, company, s.bank_account_id);
  RETURN QUERY SELECT x.entry_id, gl.line_number, x.entry_number, x.accounting_date, x.entry_kind, x.source_type_id,
      x.record_id, gl.side, gl.amount
    FROM platform.ledger_lines gl
    JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    WHERE (gl.tenant_id, gl.environment_id, gl.company_id, gl.account_id, gl.currency_code) = (t, e, company, bound, s.currency_code)
      AND gl.side = CASE WHEN s.amount > 0 THEN 'D' ELSE 'C' END
      AND gl.amount <= abs(s.amount)
      AND x.accounting_date BETWEEN s.posted_on - window_days AND s.posted_on + window_days
      AND NOT EXISTS (SELECT FROM platform.ledger_bank_match_lines ml WHERE (ml.tenant_id, ml.environment_id,
        ml.entry_id, ml.gl_line_number) = (gl.tenant_id, gl.environment_id, gl.entry_id, gl.line_number) AND ml.ended_at IS NULL)
    ORDER BY gl.amount = abs(s.amount) DESC, abs(x.accounting_date - s.posted_on), x.entry_number, gl.line_number
    LIMIT 200; END $$;

-- A person confirms a match: one statement line, one or more distinct journal lines of
-- this company on the bound account, same currency and side, summing exactly to the
-- statement amount. The two live-match unique indexes refuse a second live match of
-- either side, also under a race (bank.alreadyMatched).
CREATE FUNCTION platform.ledger_bank_match_confirm(company uuid, statement uuid, line integer, gl_lines jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.ledger_bank_statement_lines; bound uuid; new_match uuid := gen_random_uuid(); found_count integer; total numeric;
  wanted integer; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  PERFORM north_star_internal.ledger_bank_access(company, 'northstar.ledger:permission.bank_match', true);
  SELECT * INTO s FROM platform.ledger_bank_statement_lines x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.statement_id, x.line_number) = (t, e, company, statement, line);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  -- Held FOR SHARE until commit, so a withdrawal waits for this match and then sees it.
  PERFORM FROM platform.ledger_bank_statements st
    WHERE (st.tenant_id, st.environment_id, st.company_id, st.statement_id) = (t, e, company, statement)
      AND st.withdrawn_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementWithdrawn'; END IF;
  SELECT b.account_id INTO STRICT bound FROM platform.ledger_bank_accounts b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.bank_account_id) = (t, e, company, s.bank_account_id);
  IF jsonb_typeof(gl_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(gl_lines) NOT BETWEEN 1 AND 50
    OR EXISTS (SELECT FROM jsonb_array_elements(gl_lines) v WHERE jsonb_typeof(v) IS DISTINCT FROM 'object'
      OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v) k) <> ARRAY['entryId','lineNumber']
      OR (v->>'entryId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR (v->>'lineNumber') !~ '^[1-9][0-9]{0,8}$')
    THEN RAISE EXCEPTION 'bank.invalidMatch'; END IF;
  SELECT count(DISTINCT (v->>'entryId', v->>'lineNumber')) INTO wanted FROM jsonb_array_elements(gl_lines) v;
  IF wanted <> jsonb_array_length(gl_lines) THEN RAISE EXCEPTION 'bank.invalidMatch'; END IF;
  SELECT count(*), sum(gl.amount) INTO found_count, total
    FROM jsonb_array_elements(gl_lines) v
    JOIN platform.ledger_lines gl ON (gl.tenant_id, gl.environment_id, gl.entry_id, gl.line_number) =
      (t, e, (v->>'entryId')::uuid, (v->>'lineNumber')::integer)
    WHERE gl.company_id = company AND gl.account_id = bound AND gl.currency_code = s.currency_code
      AND gl.side = CASE WHEN s.amount > 0 THEN 'D' ELSE 'C' END;
  IF found_count <> wanted THEN RAISE EXCEPTION 'bank.invalidMatch'; END IF;
  IF total <> abs(s.amount) THEN RAISE EXCEPTION 'bank.sumMismatch'; END IF; BEGIN
    INSERT INTO platform.ledger_bank_matches (tenant_id, environment_id, company_id, match_id, statement_id, line_number,
        confirmed_by)
      VALUES (t, e, company, new_match, statement, line, nullif(current_setting('north_star.principal_id', true), '')::uuid);
    INSERT INTO platform.ledger_bank_match_lines (tenant_id, environment_id, company_id, match_id, entry_id, gl_line_number, amount)
      SELECT t, e, company, new_match, gl.entry_id, gl.line_number, gl.amount
        FROM jsonb_array_elements(gl_lines) v
        JOIN platform.ledger_lines gl ON (gl.tenant_id, gl.environment_id, gl.entry_id, gl.line_number) =
          (t, e, (v->>'entryId')::uuid, (v->>'lineNumber')::integer);
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'bank.alreadyMatched'; END;
  RETURN new_match; END $$;

-- A person ends a live match with a reason; the statement line and the journal lines
-- become matchable again. The match row and its lines are kept.
CREATE FUNCTION platform.ledger_bank_match_end(company uuid, ended_match uuid, reason text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stamp timestamptz := statement_timestamp(); BEGIN
  PERFORM north_star_internal.ledger_bank_access(company, 'northstar.ledger:permission.bank_match', true);
  IF reason IS NULL OR btrim(reason) = '' OR length(reason) > 500 THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  UPDATE platform.ledger_bank_matches m SET ended_at = stamp, ended_by =
      nullif(current_setting('north_star.principal_id', true), '')::uuid, end_reason = reason
    WHERE (m.tenant_id, m.environment_id, m.company_id, m.match_id) = (t, e, company, ended_match) AND m.ended_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.matchNotFound'; END IF;
  UPDATE platform.ledger_bank_match_lines ml SET ended_at = stamp
    WHERE (ml.tenant_id, ml.environment_id, ml.company_id, ml.match_id) = (t, e, company, ended_match); END $$;

-- A person withdraws a statement that has no live match (end its matches first), with a
-- reason. The statement and its lines are kept, marked withdrawn with who and when; they
-- leave matching, the unmatched list and both duplicate checks, so the corrected file can
-- be imported again. The row lock is taken before the live-match check, so a concurrent
-- confirmation either commits first and refuses this, or waits and is refused.
CREATE FUNCTION platform.ledger_bank_statement_withdraw(company uuid, withdrawn uuid, reason text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  st platform.ledger_bank_statements; BEGIN
  PERFORM north_star_internal.ledger_bank_access(company, 'northstar.ledger:permission.bank_import', true);
  IF reason IS NULL OR btrim(reason) = '' OR length(reason) > 500 THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  SELECT * INTO st FROM platform.ledger_bank_statements s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.statement_id) = (t, e, company, withdrawn) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.unavailable'; END IF;
  IF st.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'bank.statementWithdrawn'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_bank_matches m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.statement_id) = (t, e, company, withdrawn)
        AND m.ended_at IS NULL)
    THEN RAISE EXCEPTION 'bank.statementMatched'; END IF;
  UPDATE platform.ledger_bank_statements s SET withdrawn_at = statement_timestamp(),
      withdrawn_by = nullif(current_setting('north_star.principal_id', true), '')::uuid, withdraw_reason = reason
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.statement_id) = (t, e, company, withdrawn); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.ledger_bank_match_end_only()',
      'north_star_internal.ledger_bank_withdraw_only()',
      'north_star_internal.ledger_bank_access(uuid,text,boolean)',
      'north_star_internal.ledger_bank_source_changed(uuid,uuid,uuid,uuid)',
      'platform.ledger_bank_account_put(uuid,uuid,text,text,text)',
      'platform.ledger_bank_reserve(uuid,uuid,uuid,text,text,text)',
      'platform.ledger_bank_store_scanned(uuid,uuid,uuid,uuid,text,bytea,text)',
      'platform.ledger_bank_import(uuid,uuid,uuid,text,jsonb,jsonb,jsonb)',
      'platform.ledger_bank_statements_read(uuid,uuid)',
      'platform.ledger_bank_lines_read(uuid,uuid,uuid,boolean)',
      'platform.ledger_bank_candidates(uuid,uuid,integer,integer)',
      'platform.ledger_bank_match_confirm(uuid,uuid,integer,jsonb)',
      'platform.ledger_bank_match_end(uuid,uuid,text)',
      'platform.ledger_bank_statement_withdraw(uuid,uuid,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.ledger_bank_account_put(uuid,uuid,text,text,text),
  platform.ledger_bank_reserve(uuid,uuid,uuid,text,text,text),
  platform.ledger_bank_import(uuid,uuid,uuid,text,jsonb,jsonb,jsonb),
  platform.ledger_bank_statements_read(uuid,uuid),
  platform.ledger_bank_lines_read(uuid,uuid,uuid,boolean),
  platform.ledger_bank_candidates(uuid,uuid,integer,integer),
  platform.ledger_bank_match_confirm(uuid,uuid,integer,jsonb),
  platform.ledger_bank_match_end(uuid,uuid,text),
  platform.ledger_bank_statement_withdraw(uuid,uuid,text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_bank_store_scanned(uuid,uuid,uuid,uuid,text,bytea,text) TO north_star_document_scanner;
