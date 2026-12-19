-- BANK-RECONCILIATION-1: bank deposits and bank reconciliation on the ledger.
--
-- A deposit groups posted receipt lines that sit in an undeposited-funds
-- account into one bank deposit: one `manual` journal entry through the one
-- writer (ledger_write_entry, unchanged), Dr the chosen bank (cash-role)
-- account, Cr each undeposited-funds account for its share. A receipt line is
-- held by at most one live deposit (bank_deposit_items_once). Voiding writes
-- the mirror entry (a reversing entry, never an edit) and releases its lines.
--
-- A reconciliation is a statement of one bank account and currency for one
-- period: opening and closing balance and the statement lines. A person
-- confirms matches of statement lines to journal lines on that account; a
-- journal line is matched at most once while the match is live
-- (bank_matches_entry_once). The reconciliation writes no journal entry: an
-- unmatched fee or interest line is posted through an existing document and
-- its journal line is then matched. A fee or interest posted from a statement
-- line is bound to that line (bank_line_posts): undoing that match writes the
-- entry's reversing entry, and a reconciliation is not discarded while one is
-- still bound, so such a line posts at most once (net) whatever is re-imported.
-- Completion requires every statement line matched and a zero difference
-- after the outstanding items (journal lines not yet on a statement, listed and
-- carried to the next reconciliation); a completed reconciliation refuses every
-- match change until an explicit, separately permissioned, audited reopen.
--
-- Every operation is a confirmation-class apply on the books pattern (0074,
-- 0152): consume the exact attested grant, hold the release pointer and the
-- policy epoch, check its own ledger permission on the bank capability, read
-- the company record live. No permission is granted to any role here.
--
-- Lock order: grant (0); pointer, epoch, company master (ledger access); the
-- reconciliation row FOR UPDATE; then the writer's own order (3..7). A deposit
-- writes its entry first and its rows after it, so a raced duplicate waits on
-- the writer's balance rows and is refused by the unique index (23505).

CREATE TABLE platform.bank_deposits (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  deposit_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  total bigint NOT NULL CHECK (total > 0),
  entry_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('posted','voided')),
  void_entry_id uuid,
  void_reason text CHECK (void_reason IS NULL OR (char_length(void_reason) BETWEEN 1 AND 500 AND btrim(void_reason) <> '')),
  invocation_id uuid NOT NULL,
  void_invocation_id uuid,
  void_principal_id uuid,
  voided_at timestamptz,
  principal_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, deposit_id),
  UNIQUE (tenant_id, environment_id, deposit_id),
  CONSTRAINT bank_deposits_void_shape CHECK ((state = 'voided') = (void_entry_id IS NOT NULL)
    AND (state = 'voided') = (void_invocation_id IS NOT NULL) AND (state = 'voided') = (void_reason IS NOT NULL)
    AND (state = 'voided') = (void_principal_id IS NOT NULL) AND (state = 'voided') = (voided_at IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, bank_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id),
  FOREIGN KEY (tenant_id, environment_id, void_entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id)
);

CREATE TABLE platform.bank_deposit_items (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  deposit_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  line_number integer NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  live boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, environment_id, deposit_id, entry_id, line_number),
  FOREIGN KEY (tenant_id, environment_id, company_id, deposit_id) REFERENCES platform.bank_deposits,
  FOREIGN KEY (tenant_id, environment_id, entry_id, line_number) REFERENCES platform.ledger_lines
);
-- A receipt line is in at most one live deposit.
CREATE UNIQUE INDEX bank_deposit_items_once ON platform.bank_deposit_items
  (tenant_id, environment_id, company_id, entry_id, line_number) WHERE live;

CREATE TABLE platform.bank_reconciliations (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  reconciliation_id uuid NOT NULL,
  bank_account_id uuid NOT NULL,
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  period_start date NOT NULL CHECK (isfinite(period_start)),
  period_end date NOT NULL CHECK (isfinite(period_end)),
  opening_balance bigint NOT NULL,
  closing_balance bigint NOT NULL,
  statement_digest text NOT NULL CHECK (statement_digest ~ '^[0-9a-f]{64}$'),
  state text NOT NULL CHECK (state IN ('open','completed','discarded')),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  completed_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, company_id, reconciliation_id),
  UNIQUE (tenant_id, environment_id, reconciliation_id),
  CHECK (period_end >= period_start),
  CHECK ((state = 'completed') = (completed_at IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, bank_account_id) REFERENCES platform.ledger_accounts
);
-- One reconciliation in progress per bank account and currency.
CREATE UNIQUE INDEX bank_reconciliations_one_open ON platform.bank_reconciliations
  (tenant_id, environment_id, company_id, bank_account_id, currency_code) WHERE state = 'open';

CREATE TABLE platform.bank_statement_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  reconciliation_id uuid NOT NULL,
  line_number integer NOT NULL CHECK (line_number >= 1),
  statement_date date NOT NULL CHECK (isfinite(statement_date)),
  -- Signed minor units: money in (+), money out (-), as the statement shows.
  amount bigint NOT NULL CHECK (amount <> 0),
  description text NOT NULL CHECK (char_length(description) <= 500),
  PRIMARY KEY (tenant_id, environment_id, reconciliation_id, line_number),
  FOREIGN KEY (tenant_id, environment_id, company_id, reconciliation_id) REFERENCES platform.bank_reconciliations
);

CREATE TABLE platform.bank_reconciliation_matches (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  match_id uuid NOT NULL DEFAULT gen_random_uuid(),
  reconciliation_id uuid NOT NULL,
  statement_line integer NOT NULL,
  entry_id uuid NOT NULL,
  entry_line integer NOT NULL,
  live boolean NOT NULL DEFAULT true,
  invocation_id uuid NOT NULL,
  unmatch_invocation_id uuid,
  PRIMARY KEY (tenant_id, environment_id, match_id),
  CHECK (live = (unmatch_invocation_id IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, reconciliation_id, statement_line) REFERENCES platform.bank_statement_lines,
  FOREIGN KEY (tenant_id, environment_id, company_id, reconciliation_id) REFERENCES platform.bank_reconciliations,
  FOREIGN KEY (tenant_id, environment_id, entry_id, entry_line) REFERENCES platform.ledger_lines
);
-- A journal line is matched to at most one statement line while live, across
-- every reconciliation; a statement line to at most one journal line.
CREATE UNIQUE INDEX bank_matches_entry_once ON platform.bank_reconciliation_matches
  (tenant_id, environment_id, company_id, entry_id, entry_line) WHERE live;
CREATE UNIQUE INDEX bank_matches_statement_once ON platform.bank_reconciliation_matches
  (tenant_id, environment_id, reconciliation_id, statement_line) WHERE live;

-- A fee or interest entry posted from a statement line (bank_apply_line_post),
-- bound to that line while live. Undoing its match writes the mirror entry and
-- ends the binding (live false, the reversal kept); a statement line has at
-- most one live post, and a reconciliation with a live post is not discarded.
CREATE TABLE platform.bank_line_posts (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  reconciliation_id uuid NOT NULL,
  statement_line integer NOT NULL,
  entry_id uuid NOT NULL,
  live boolean NOT NULL DEFAULT true,
  invocation_id uuid NOT NULL,
  reversal_entry_id uuid,
  reversal_invocation_id uuid,
  PRIMARY KEY (tenant_id, environment_id, entry_id),
  CHECK (live = (reversal_entry_id IS NULL)),
  CHECK ((reversal_entry_id IS NULL) = (reversal_invocation_id IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, reconciliation_id, statement_line) REFERENCES platform.bank_statement_lines,
  FOREIGN KEY (tenant_id, environment_id, company_id, reconciliation_id) REFERENCES platform.bank_reconciliations,
  FOREIGN KEY (tenant_id, environment_id, entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id),
  FOREIGN KEY (tenant_id, environment_id, reversal_entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id)
);
CREATE UNIQUE INDEX bank_line_posts_once ON platform.bank_line_posts
  (tenant_id, environment_id, reconciliation_id, statement_line) WHERE live;

-- The outstanding items a completion listed: journal lines on the bank account
-- not on any statement yet (uncleared cheques, deposits in transit), with the
-- revision the completion gave the reconciliation. The next reconciliation of
-- the account and currency carries the ones still unmatched.
CREATE TABLE platform.bank_outstanding_items (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  reconciliation_id uuid NOT NULL,
  completion bigint NOT NULL CHECK (completion >= 1),
  entry_id uuid NOT NULL,
  entry_line integer NOT NULL,
  amount bigint NOT NULL CHECK (amount <> 0),
  PRIMARY KEY (tenant_id, environment_id, reconciliation_id, completion, entry_id, entry_line),
  FOREIGN KEY (tenant_id, environment_id, company_id, reconciliation_id) REFERENCES platform.bank_reconciliations,
  FOREIGN KEY (tenant_id, environment_id, entry_id, entry_line) REFERENCES platform.ledger_lines
);

-- The audit of every reconciliation step, one row per step, append-only.
CREATE TABLE platform.bank_reconciliation_events (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  reconciliation_id uuid NOT NULL,
  event_number bigint NOT NULL CHECK (event_number >= 1),
  action text NOT NULL CHECK (action IN ('statement','match','post','complete','reopen','discard')),
  reason text CHECK (reason IS NULL OR (char_length(reason) BETWEEN 1 AND 500 AND btrim(reason) <> '')),
  detail jsonb NOT NULL DEFAULT '{}',
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, reconciliation_id, event_number),
  CHECK ((action IN ('reopen','discard')) = (reason IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, reconciliation_id) REFERENCES platform.bank_reconciliations
);

-- Append-only facts; the state columns move only forward or by the named
-- operations (a deposit to voided; a match or a line post to not live; a
-- reconciliation between open and completed with its revision advanced).
CREATE FUNCTION north_star_internal.bank_rows_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE old_row jsonb; new_row jsonb; moving text[]; BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'bank.appendOnly'; END IF;
  old_row := to_jsonb(OLD); new_row := to_jsonb(NEW);
  moving := CASE TG_TABLE_NAME
    WHEN 'bank_deposits' THEN ARRAY['state','void_entry_id','void_reason','void_invocation_id','void_principal_id','voided_at']
    WHEN 'bank_reconciliations' THEN ARRAY['state','revision','completed_at']
    WHEN 'bank_line_posts' THEN ARRAY['live','reversal_entry_id','reversal_invocation_id']
    ELSE ARRAY['live','unmatch_invocation_id'] END;
  IF (new_row - moving) <> (old_row - moving)
     OR (TG_TABLE_NAME = 'bank_deposits' AND NOT (old_row->>'state' = 'posted' AND new_row->>'state' = 'voided'))
     OR (TG_TABLE_NAME = 'bank_reconciliations'
       AND ((new_row->>'revision')::bigint <> (old_row->>'revision')::bigint + 1 OR old_row->>'state' = 'discarded'))
     OR (TG_TABLE_NAME IN ('bank_deposit_items','bank_reconciliation_matches','bank_line_posts')
       AND NOT ((old_row->>'live')::boolean AND NOT (new_row->>'live')::boolean)) THEN
    RAISE EXCEPTION 'bank.appendOnly'; END IF;
  RETURN NEW; END $$;
CREATE FUNCTION north_star_internal.bank_rows_frozen() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'bank.appendOnly'; END $$;
DO $guards$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['bank_deposits','bank_deposit_items','bank_reconciliations','bank_reconciliation_matches',
      'bank_line_posts'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW
      EXECUTE FUNCTION north_star_internal.bank_rows_guard()', name || '_guard', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.bank_rows_frozen()', name || '_no_truncate', name); END LOOP;
  FOREACH name IN ARRAY ARRAY['bank_statement_lines','bank_reconciliation_events','bank_outstanding_items'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.bank_rows_frozen()', name || '_append_only', name); END LOOP;
  FOREACH name IN ARRAY ARRAY['bank_deposits','bank_deposit_items','bank_reconciliations','bank_statement_lines',
      'bank_reconciliation_matches','bank_reconciliation_events','bank_line_posts','bank_outstanding_items'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name); END LOOP; END $guards$;

-- The apply's result in the ledger executor's evidence shape: each change's
-- old and new value is text (here the canonical JSON of the fact) or null.
CREATE FUNCTION north_star_internal.bank_textual(result jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_set($1, '{changes}', (SELECT jsonb_agg(jsonb_build_object('fact', c->'fact',
      'old', CASE WHEN jsonb_typeof(c->'old') IN ('object','array') THEN to_jsonb((c->'old')::text) ELSE c->'old' END,
      'new', CASE WHEN jsonb_typeof(c->'new') IN ('object','array') THEN to_jsonb((c->'new')::text) ELSE c->'new' END)
      ORDER BY n) FROM jsonb_array_elements($1->'changes') WITH ORDINALITY AS x(c, n)))
$$;

-- The common head of every bank apply: the input shape (recordId is the
-- company, expectedRevision its record revision, arguments the operation's own
-- keys), the grant, the ledger access under the operation's own permission on
-- the bank capability, the policy version and the company revision.
CREATE FUNCTION north_star_internal.bank_apply_head(grant_key uuid, capability text, permission text, released uuid,
  expected_fence bigint, operation text, request_key uuid, channel text, policy_version text, input jsonb, keys text[],
  OUT company uuid, OUT invocation uuid, OUT locked text)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE stored bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object'
     OR (input->'arguments') - keys <> '{}' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, capability, released, expected_fence, operation,
    request_key, input, channel);
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id());
  IF NOT north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.bank')
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  stored := north_star_internal.ledger_company_live(company, true);
  IF stored IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF; END $$;

CREATE FUNCTION north_star_internal.bank_uuid(value jsonb) RETURNS uuid
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF jsonb_typeof(value) IS DISTINCT FROM 'string'
     OR value #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  RETURN (value #>> '{}')::uuid; END $$;

-- A civil date (YYYY-MM-DD) or NULL for anything else, so a statement's dates
-- are refused by name (review L5) instead of a raw conversion error.
CREATE FUNCTION north_star_internal.bank_civil_date(civil text) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN north_star_internal.ledger_civil_date(civil);
EXCEPTION WHEN OTHERS THEN RETURN NULL; END $$;

CREATE FUNCTION north_star_internal.bank_minor(value jsonb) RETURNS bigint
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF jsonb_typeof(value) IS DISTINCT FROM 'number' OR value::text !~ '^-?[0-9]{1,15}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  RETURN value::text::bigint; END $$;

-- The page's form of the arguments, made canonical before any check: an
-- account may be named by its code, a journal line by its company entry number
-- (the number the journal shows), a deposit by its entry number, an amount as a
-- decimal text in the currency's minor unit (a JSON number stays minor units),
-- a new deposit or reconciliation ID may be left out (generated), and the
-- reconciliation of a step may be named by its bank account and, when the
-- account has reconciliations in more than one currency, its currency (the open
-- one; for reopen the latest completed one; more than one candidate is refused
-- by name, never guessed), its revision then read as it stands.
-- Every canonical value is still checked by the apply that follows.
CREATE FUNCTION north_star_internal.bank_amount(value jsonb, currency text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE exponent smallint; parts text[]; BEGIN
  IF jsonb_typeof(value) IS DISTINCT FROM 'string' THEN RETURN value; END IF;
  SELECT c.minor_unit INTO exponent FROM platform.ledger_currencies c WHERE c.currency_code = currency;
  parts := regexp_match(btrim(value #>> '{}'), '^([+-]?)([0-9]{1,15})(?:[.]([0-9]+))?$');
  IF exponent IS NULL OR parts IS NULL OR char_length(coalesce(parts[3], '')) > exponent
     OR char_length(parts[2] || rpad(coalesce(parts[3], ''), exponent, '0')) > 16 THEN
    RAISE EXCEPTION 'bank.amountInvalid: %', value #>> '{}'; END IF;
  RETURN to_jsonb(((CASE parts[1] WHEN '-' THEN '-' ELSE '' END) || parts[2] || rpad(coalesce(parts[3], ''), exponent, '0'))::bigint); END $$;

CREATE FUNCTION north_star_internal.bank_resolve(company uuid, args jsonb, step text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  uuid_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'; key text; found_id uuid;
  currency text; r platform.bank_reconciliations; candidates integer; BEGIN
  IF jsonb_typeof(args) IS DISTINCT FROM 'object' THEN RETURN args; END IF;
  -- Accounts by code.
  FOREACH key IN ARRAY ARRAY['bankAccountId', 'accountId'] LOOP
    IF jsonb_typeof(args->key) = 'string' AND args->>key !~ uuid_re THEN
      SELECT a.account_id INTO found_id FROM platform.ledger_accounts a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, btrim(args->>key));
      IF NOT FOUND THEN RAISE EXCEPTION 'bank.accountUnknown: %', args->>key; END IF;
      args := jsonb_set(args, ARRAY[key], to_jsonb(found_id)); END IF; END LOOP;
  -- Journal lines by entry number.
  FOREACH key IN ARRAY ARRAY['receipts', 'match', 'outstanding'] LOOP
    IF jsonb_typeof(args->key) = 'array' THEN
      args := jsonb_set(args, ARRAY[key], (SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(x) = 'object' AND x ? 'entryNumber'
            AND NOT x ? 'entryId' THEN (x - 'entryNumber') || jsonb_build_object('entryId', coalesce((SELECT to_jsonb(v.entry_id)
              FROM platform.ledger_entries v WHERE (v.tenant_id, v.environment_id, v.company_id) = (t, e, company)
                AND v.entry_number::text = x->>'entryNumber'), 'null'::jsonb)) ELSE x END ORDER BY n), '[]')
        FROM jsonb_array_elements(args->key) WITH ORDINALITY AS y(x, n))); END IF; END LOOP;
  -- A deposit by its entry number.
  IF step = 'void' AND jsonb_typeof(args->'depositId') IN ('string', 'number') AND args->>'depositId' ~ '^[1-9][0-9]{0,17}$' THEN
    SELECT d.deposit_id INTO found_id FROM platform.bank_deposits d JOIN platform.ledger_entries v
        ON (v.tenant_id, v.environment_id, v.entry_id) = (d.tenant_id, d.environment_id, d.entry_id)
      WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company) AND v.entry_number::text = args->>'depositId';
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.depositUnavailable'; END IF;
    args := jsonb_set(args, '{depositId}', to_jsonb(found_id)); END IF;
  -- New IDs.
  IF step = 'deposit' AND NOT args ? 'depositId' THEN args := args || jsonb_build_object('depositId', gen_random_uuid()); END IF;
  IF step = 'statement' AND NOT args ? 'reconciliationId' THEN
    args := args || jsonb_build_object('reconciliationId', gen_random_uuid()); END IF;
  -- Amounts.
  IF step = 'statement' AND jsonb_typeof(args->'currency') = 'string' THEN
    currency := args->>'currency';
    FOREACH key IN ARRAY ARRAY['openingBalance', 'closingBalance'] LOOP
      IF args ? key THEN args := jsonb_set(args, ARRAY[key], north_star_internal.bank_amount(args->key, currency)); END IF; END LOOP;
    IF jsonb_typeof(args->'lines') = 'array' THEN
      args := jsonb_set(args, '{lines}', (SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(x) = 'object' AND x ? 'amount'
          THEN jsonb_set(x, '{amount}', north_star_internal.bank_amount(x->'amount', currency)) ELSE x END ORDER BY n), '[]')
        FROM jsonb_array_elements(args->'lines') WITH ORDINALITY AS y(x, n))); END IF; END IF;
  IF step = 'deposit' AND jsonb_typeof(args->'expectedTotal') = 'string' AND jsonb_typeof(args->'receipts') = 'array' THEN
    SELECT l.currency_code INTO currency FROM platform.ledger_lines l
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)
        AND l.entry_id::text = args#>>'{receipts,0,entryId}' AND l.line_number::text = args#>>'{receipts,0,lineNumber}';
    args := jsonb_set(args, '{expectedTotal}', north_star_internal.bank_amount(args->'expectedTotal', currency)); END IF;
  -- The reconciliation by its bank account.
  IF step IN ('match', 'post', 'complete', 'discard', 'reopen') AND NOT args ? 'reconciliationId' THEN
    IF jsonb_typeof(args->'bankAccountId') IS DISTINCT FROM 'string'
       OR coalesce(jsonb_typeof(args->'currency'), 'string') <> 'string' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    -- One open reconciliation exists per account AND currency: an account with
    -- several currencies in play needs the currency named.
    SELECT count(DISTINCT x.currency_code) INTO candidates FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.bank_account_id::text = args->>'bankAccountId'
        AND x.state = CASE step WHEN 'reopen' THEN 'completed' ELSE 'open' END
        AND (args->>'currency' IS NULL OR x.currency_code = btrim(args->>'currency'));
    IF candidates > 1 THEN RAISE EXCEPTION 'bank.reconciliationAmbiguous'; END IF;
    SELECT * INTO r FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.bank_account_id::text = args->>'bankAccountId'
        AND x.state = CASE step WHEN 'reopen' THEN 'completed' ELSE 'open' END
        AND (args->>'currency' IS NULL OR x.currency_code = btrim(args->>'currency'))
      ORDER BY x.period_end DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.reconciliationUnavailable'; END IF;
    args := args || jsonb_build_object('reconciliationId', r.reconciliation_id);
    IF NOT args ? 'reconciliationRevision' THEN args := args || jsonb_build_object('reconciliationRevision', r.revision); END IF; END IF;
  IF step IN ('match', 'post', 'complete', 'discard', 'reopen') THEN args := args - 'bankAccountId' - 'currency'; END IF;
  RETURN args; END $$;

-- The active bank (cash-role) account of the company, read FOR SHARE.
CREATE FUNCTION north_star_internal.bank_account(company uuid, account uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, account)
      AND a.kind_role_id = 'northstar.ledger:role.cash' AND a.active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.accountNotBank'; END IF; END $$;

-- The lock of one receipt's document (company, source type, record). A deposit
-- takes it for each of its receipts after its own journal entry is written,
-- and the receipt-void guard takes it when the void entry is inserted, so both
-- take it after the writer's company counter (lock 7) and neither can commit
-- without seeing the other.
CREATE FUNCTION north_star_internal.bank_receipt_lock(company uuid, source_type text, record uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bank.receipt:'
    || north_star_internal.trusted_tenant_id() || ':' || north_star_internal.trusted_environment_id() || ':'
    || $1 || ':' || coalesce($2, '') || ':' || coalesce($3::text, ''), 0))
$$;

-- BANK-RECEIPT-VOID-GUARD (ruling 3): the void of a receipt is refused while any
-- line of that receipt's postings is held by a live deposit; void the deposit
-- first. The open-item engine is not edited: the guard is on the journal.
CREATE FUNCTION north_star_internal.bank_receipt_void_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.bank_receipt_lock(NEW.company_id, NEW.source_type_id, NEW.record_id);
  IF EXISTS (SELECT FROM platform.ledger_entries x
      JOIN platform.bank_deposit_items i ON (i.tenant_id, i.environment_id, i.company_id, i.entry_id)
        = (x.tenant_id, x.environment_id, x.company_id, x.entry_id) AND i.live
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id)
        = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.source_type_id, NEW.record_id)) THEN
    RAISE EXCEPTION 'bank.receiptDeposited'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER bank_receipt_void_guard BEFORE INSERT ON platform.ledger_entries FOR EACH ROW
  WHEN (NEW.reason_code = 'openItem.void') EXECUTE FUNCTION north_star_internal.bank_receipt_void_guard();

-- Post a deposit. Arguments: depositId, date (civil), bankAccountId, receipts
-- [{entryId, lineNumber}] (1-200, distinct) and expectedTotal, the minor-unit
-- total the person confirmed. A receipt line is a debit of an undeposited-funds
-- account of this company by a document posting, not voided, in one currency.
CREATE FUNCTION platform.bank_apply_deposit(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; deposit uuid; bank uuid; receipts jsonb; picked jsonb;
  currency text; total bigint; entry uuid; legs jsonb; day date; source record; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_deposit',
    'northstar.ledger:permission.bank_deposit', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['depositId','date','bankAccountId','receipts','expectedTotal']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'deposit');
  deposit := north_star_internal.bank_uuid(args->'depositId');
  bank := north_star_internal.bank_uuid(args->'bankAccountId');
  receipts := args->'receipts';
  IF jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(receipts) IS DISTINCT FROM 'array'
     OR jsonb_array_length(receipts) NOT BETWEEN 1 AND 200
     OR EXISTS (SELECT FROM jsonb_array_elements(receipts) r WHERE jsonb_typeof(r) IS DISTINCT FROM 'object'
       OR r - 'entryId' - 'lineNumber' <> '{}' OR jsonb_typeof(r->'lineNumber') IS DISTINCT FROM 'number'
       OR (r->>'lineNumber') !~ '^[1-9][0-9]{0,8}$'
       OR coalesce(r->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (SELECT count(DISTINCT (r->>'entryId', r->>'lineNumber')) FROM jsonb_array_elements(receipts) r)
        <> jsonb_array_length(receipts) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM north_star_internal.bank_minor(args->'expectedTotal');
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF EXISTS (SELECT FROM platform.bank_deposits x WHERE (x.tenant_id, x.environment_id, x.deposit_id) = (t, e, deposit)) THEN
    RAISE EXCEPTION 'bank.depositExists'; END IF;
  PERFORM north_star_internal.bank_account(head.company, bank);
  -- Each named line, read in this company only: another company's line is not there.
  SELECT jsonb_agg(jsonb_build_object('entryId', l.entry_id, 'lineNumber', l.line_number, 'accountId', l.account_id,
           'amount', l.amount, 'currency', l.currency_code, 'date', x.accounting_date,
           'sourceTypeId', x.source_type_id, 'recordId', x.record_id, 'eligible', x.entry_kind = 'posting' AND l.side = 'D'
             AND a.kind_role_id = 'northstar.ledger:role.undeposited_funds'
             AND NOT EXISTS (SELECT FROM platform.ledger_entries v
               WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
                 = (t, e, head.company, x.source_type_id, x.record_id, 'openItem.void')))
           ORDER BY l.entry_id, l.line_number)
    INTO picked
    FROM jsonb_array_elements(receipts) r
    JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id, l.line_number)
      = (t, e, (r->>'entryId')::uuid, (r->>'lineNumber')::integer)
    JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
    WHERE l.company_id = head.company;
  IF picked IS NULL OR jsonb_array_length(picked) <> jsonb_array_length(receipts) THEN
    RAISE EXCEPTION 'bank.receiptUnavailable'; END IF;
  IF jsonb_path_exists(picked, '$[*] ? (@.eligible == false)') THEN RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  IF (SELECT count(DISTINCT p->>'currency') FROM jsonb_array_elements(picked) p) <> 1 THEN
    RAISE EXCEPTION 'bank.mixedCurrencies'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.bank_deposit_items i
      ON (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number)
        = (t, e, head.company, (p->>'entryId')::uuid, (p->>'lineNumber')::integer) AND i.live) THEN
    RAISE EXCEPTION 'bank.receiptAlreadyDeposited'; END IF;
  currency := picked->0->>'currency';
  -- A deposit cannot hold money before it was received (ruling 2).
  IF day < (SELECT max((p->>'date')::date) FROM jsonb_array_elements(picked) p) THEN
    RAISE EXCEPTION 'bank.depositBeforeReceipt: %', (SELECT max(p->>'date') FROM jsonb_array_elements(picked) p); END IF;
  SELECT sum((p->>'amount')::bigint) INTO total FROM jsonb_array_elements(picked) p;
  IF total IS DISTINCT FROM north_star_internal.bank_minor(args->'expectedTotal') THEN
    RAISE EXCEPTION 'bank.depositTotalChanged: %', total; END IF;
  SELECT jsonb_build_array(jsonb_build_object('accountId', bank, 'side', 'D', 'amount', total))
      || jsonb_agg(jsonb_build_object('accountId', s.account, 'side', 'C', 'amount', s.amount) ORDER BY s.account)
    INTO legs FROM (SELECT (p->>'accountId')::uuid AS account, sum((p->>'amount')::bigint) AS amount
      FROM jsonb_array_elements(picked) p GROUP BY 1) s;
  entry := north_star_internal.ledger_write_entry(released, head.company, 'manual',
    jsonb_build_object('civil', args->>'date'), currency, legs,
    jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.deposit'), NULL);
  -- The receipts' locks, shared with the receipt-void guard, then the void
  -- check again: a void that committed while this entry was written is seen.
  FOR source IN SELECT DISTINCT p->>'sourceTypeId' AS type_id, (p->>'recordId')::uuid AS record_id
      FROM jsonb_array_elements(picked) p ORDER BY 1, 2 LOOP
    PERFORM north_star_internal.bank_receipt_lock(head.company, source.type_id, source.record_id); END LOOP;
  IF EXISTS (SELECT FROM jsonb_array_elements(picked) p JOIN platform.ledger_entries v
      ON (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
        = (t, e, head.company, p->>'sourceTypeId', (p->>'recordId')::uuid, 'openItem.void')) THEN
    RAISE EXCEPTION 'bank.notUndepositedReceipt'; END IF;
  INSERT INTO platform.bank_deposits (tenant_id, environment_id, company_id, deposit_id, bank_account_id, currency_code,
      total, entry_id, state, invocation_id, principal_id)
    VALUES (t, e, head.company, deposit, bank, currency, total, entry, 'posted', head.invocation,
      nullif(current_setting('north_star.principal_id', true), '')::uuid);
  INSERT INTO platform.bank_deposit_items (tenant_id, environment_id, company_id, deposit_id, entry_id, line_number, amount)
    SELECT t, e, head.company, deposit, (p->>'entryId')::uuid, (p->>'lineNumber')::integer, (p->>'amount')::bigint
      FROM jsonb_array_elements(picked) p;
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact', 'deposit',
      'old', NULL, 'new', jsonb_build_object('depositId', deposit, 'entryId', entry, 'total', total,
        'currency', currency, 'receipts', jsonb_array_length(picked)))))); END $$;

-- Void a deposit: the exact mirror of its entry, dated `date` (any open day on
-- or after the deposit), with a typed reason; its receipt lines are released
-- for another deposit. Refused while its bank line is matched in a
-- reconciliation (bank_apply_match locks the same deposit row FOR SHARE), and
-- by name while one of its accounts is retired (the writer restores retired
-- accounts only for its own mirror kinds).
CREATE FUNCTION platform.bank_apply_deposit_void(grant_key uuid, released uuid, expected_fence bigint,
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
  SELECT * INTO d FROM platform.bank_deposits x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.deposit_id)
      = (t, e, head.company, north_star_internal.bank_uuid(args->'depositId')) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.depositUnavailable'; END IF;
  IF d.state <> 'posted' THEN RAISE EXCEPTION 'bank.depositVoided'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (t, e, head.company, d.entry_id) AND m.live) THEN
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

CREATE FUNCTION north_star_internal.bank_event(company uuid, reconciliation uuid, action text, reason text,
  detail jsonb, invocation uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.bank_reconciliation_events (tenant_id, environment_id, company_id, reconciliation_id,
      event_number, action, reason, detail, principal_id, invocation_id)
    SELECT north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1,
      $2, coalesce(max(v.event_number), 0) + 1, $3, $4, $5,
      nullif(current_setting('north_star.principal_id', true), '')::uuid, $6
    FROM platform.bank_reconciliation_events v
    WHERE (v.tenant_id, v.environment_id, v.reconciliation_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), $2)
$$;

-- Start a reconciliation from a statement. Arguments: reconciliationId,
-- bankAccountId, currency, periodStart, periodEnd, openingBalance,
-- closingBalance (signed minor units) and lines [{date, amount, description}]
-- (0-2000, dated inside the period, amount nonzero). The statement must add up:
-- opening + sum(lines) = closing (ruling 7); a month without activity is an
-- empty statement with closing = opening. After a completed reconciliation of
-- the same account and currency, the period starts after its end and the
-- opening balance is its closing balance. One open reconciliation per account
-- and currency; an unfinished one can be discarded (bank_apply_discard).
CREATE FUNCTION platform.bank_apply_statement(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; reconciliation uuid; bank uuid; currency text; first date; last date;
  opening bigint; closing bigint; lines jsonb; prior platform.bank_reconciliations; digest text; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_statement',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','bankAccountId','currency','periodStart','periodEnd',
      'openingBalance','closingBalance','lines']);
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
  IF closing - opening <> (SELECT coalesce(sum((l->>'amount')::bigint), 0) FROM jsonb_array_elements(lines) l) THEN
    RAISE EXCEPTION 'bank.statementDoesNotAddUp: %',
      closing - opening - (SELECT coalesce(sum((l->>'amount')::bigint), 0) FROM jsonb_array_elements(lines) l); END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, reconciliation)) THEN
    RAISE EXCEPTION 'bank.reconciliationExists'; END IF;
  PERFORM north_star_internal.bank_account(head.company, bank);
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
  digest := encode(sha256(convert_to(lines::text, 'UTF8')), 'hex');
  INSERT INTO platform.bank_reconciliations (tenant_id, environment_id, company_id, reconciliation_id, bank_account_id,
      currency_code, period_start, period_end, opening_balance, closing_balance, statement_digest, state)
    VALUES (t, e, head.company, reconciliation, bank, currency, first, last, opening, closing, digest, 'open');
  INSERT INTO platform.bank_statement_lines (tenant_id, environment_id, company_id, reconciliation_id, line_number,
      statement_date, amount, description)
    SELECT t, e, head.company, reconciliation, n, north_star_internal.ledger_civil_date(l->>'date'),
      (l->>'amount')::bigint, l->>'description'
      FROM jsonb_array_elements(lines) WITH ORDINALITY AS x(l, n);
  PERFORM north_star_internal.bank_event(head.company, reconciliation, 'statement', NULL,
    jsonb_build_object('lines', jsonb_array_length(lines), 'digest', digest), head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', NULL, 'new', jsonb_build_object('reconciliationId', reconciliation, 'state', 'open',
        'lines', jsonb_array_length(lines), 'revision', 1))))); END $$;

-- The open reconciliation, locked, at the revision the person saw.
CREATE FUNCTION north_star_internal.bank_open_reconciliation(company uuid, args jsonb)
RETURNS platform.bank_reconciliations LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.bank_reconciliations; BEGIN
  IF jsonb_typeof(args->'reconciliationRevision') IS DISTINCT FROM 'number'
     OR (args->>'reconciliationRevision') !~ '^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO r FROM platform.bank_reconciliations x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, north_star_internal.bank_uuid(args->'reconciliationId'))
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.reconciliationUnavailable'; END IF;
  IF r.revision <> (args->>'reconciliationRevision')::bigint THEN RAISE EXCEPTION 'bank.reconciliationChanged'; END IF;
  RETURN r; END $$;

-- A journal entry that a later entry has netted to zero on the bank account
-- (a voided deposit and its void; a reversed statement-line post and its
-- reversal): never matched, never an outstanding item.
CREATE FUNCTION north_star_internal.bank_entry_netted(company uuid, entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_deposits d
      WHERE (d.tenant_id, d.environment_id, d.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND d.state = 'voided' AND $2 IN (d.entry_id, d.void_entry_id))
    OR EXISTS (SELECT FROM platform.bank_line_posts p
      WHERE (p.tenant_id, p.environment_id, p.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND NOT p.live AND $2 IN (p.entry_id, p.reversal_entry_id))
$$;

-- Undo the binding of a fee or interest entry posted from a statement line:
-- the exact mirror of the entry through the one writer, dated as the entry
-- (so refused by the writer when that day is in closed books), reason
-- bank.postReversal; the binding is kept as history with its reversal.
CREATE FUNCTION north_star_internal.bank_reverse_post(released uuid, company uuid, posted uuid, invocation uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  legs jsonb; day date; currency text; reversal uuid; BEGIN
  SELECT x.accounting_date, x.currency_code INTO day, currency FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (t, e, company, posted);
  SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id, 'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
      'amount', l.amount) ORDER BY l.line_number) INTO legs
    FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, posted);
  reversal := north_star_internal.ledger_write_entry(released, company, 'manual',
    jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), currency, legs,
    jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.postReversal'), NULL);
  UPDATE platform.bank_line_posts p SET live = false, reversal_entry_id = reversal, reversal_invocation_id = invocation
    WHERE (p.tenant_id, p.environment_id, p.entry_id) = (t, e, posted) AND p.live;
  RETURN reversal; END $$;

-- Confirm matches and undo matches on an open reconciliation. Arguments:
-- reconciliationId, reconciliationRevision, match [{statementLine, entryId,
-- lineNumber}] and unmatch [statementLine] (unmatch first; together 1-500).
-- A journal line matches when it is on the reconciliation's account, company
-- and currency, dated on or before the period end, its signed amount (debit +,
-- credit -) equals the statement line's, it is not matched elsewhere and not
-- netted. Undoing the match of a line whose fee or interest was posted from it
-- writes that entry's reversing entry (one such line per step: the writer
-- writes one entry per transaction).
CREATE FUNCTION platform.bank_apply_match(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; m jsonb; s platform.bank_statement_lines;
  l record; matched integer := 0; unmatched integer := 0; n integer; deposit_state text; released_entry uuid;
  reversal uuid; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_match',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','match','unmatch','bankAccountId','currency']);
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
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  FOR n IN SELECT x::text::integer FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x LOOP
    UPDATE platform.bank_reconciliation_matches x SET live = false, unmatch_invocation_id = head.invocation
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.statement_line) = (t, e, r.reconciliation_id, n) AND x.live
      RETURNING x.entry_id INTO released_entry;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.notMatched: %', n; END IF;
    -- The line's posted fee or interest is reversed, never left behind (M1).
    IF EXISTS (SELECT FROM platform.bank_line_posts p
        WHERE (p.tenant_id, p.environment_id, p.reconciliation_id, p.statement_line, p.entry_id)
          = (t, e, r.reconciliation_id, n, released_entry) AND p.live) THEN
      IF reversal IS NOT NULL THEN RAISE EXCEPTION 'bank.onePostedLinePerStep'; END IF;
      reversal := north_star_internal.bank_reverse_post(released, r.company_id, released_entry, head.invocation); END IF;
    unmatched := unmatched + 1; END LOOP;
  FOR m IN SELECT x FROM jsonb_array_elements(coalesce(args->'match', '[]')) x LOOP
    SELECT * INTO s FROM platform.bank_statement_lines x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.line_number)
        = (t, e, r.reconciliation_id, (m->>'statementLine')::integer);
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementLineUnavailable: %', m->>'statementLine'; END IF;
    -- The journal line, in this reconciliation's company and on its account only.
    SELECT x.accounting_date, x.currency_code, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END AS signed INTO l
      FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      WHERE (j.tenant_id, j.environment_id, j.entry_id, j.line_number) = (t, e, (m->>'entryId')::uuid, (m->>'lineNumber')::integer)
        AND (j.company_id, j.account_id) = (r.company_id, r.bank_account_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
    -- A deposit's own row, shared with its void (FOR UPDATE there): a void and a
    -- match of the same deposit cannot both commit; a voided deposit's entries
    -- (the deposit and its mirror) are not matched.
    SELECT x.state INTO deposit_state FROM platform.bank_deposits x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, r.company_id)
        AND (x.entry_id = (m->>'entryId')::uuid OR x.void_entry_id = (m->>'entryId')::uuid) FOR SHARE;
    IF deposit_state = 'voided' THEN RAISE EXCEPTION 'bank.depositVoided'; END IF;
    -- A reversed statement-line post and its reversal net to zero.
    IF EXISTS (SELECT FROM platform.bank_line_posts p
        WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, r.company_id) AND NOT p.live
          AND (m->>'entryId')::uuid IN (p.entry_id, p.reversal_entry_id)) THEN
      RAISE EXCEPTION 'bank.entryReversed'; END IF;
    IF l.currency_code <> r.currency_code THEN RAISE EXCEPTION 'bank.currencyMismatch'; END IF;
    IF l.accounting_date > r.period_end THEN RAISE EXCEPTION 'bank.entryAfterPeriod'; END IF;
    IF l.signed <> s.amount THEN RAISE EXCEPTION 'bank.amountMismatch: statement %, journal %', s.amount, l.signed; END IF;
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id, x.entry_line)
          = (t, e, r.company_id, (m->>'entryId')::uuid, (m->>'lineNumber')::integer) AND x.live) THEN
      RAISE EXCEPTION 'bank.entryAlreadyMatched'; END IF;
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches x
        WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.statement_line) = (t, e, r.reconciliation_id, s.line_number)
          AND x.live) THEN RAISE EXCEPTION 'bank.statementLineMatched: %', s.line_number; END IF;
    INSERT INTO platform.bank_reconciliation_matches (tenant_id, environment_id, company_id, reconciliation_id,
        statement_line, entry_id, entry_line, invocation_id)
      VALUES (t, e, r.company_id, r.reconciliation_id, s.line_number, (m->>'entryId')::uuid,
        (m->>'lineNumber')::integer, head.invocation);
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

-- The journal lines of a reconciliation's account and currency that are not on
-- any statement: dated on or before the period end, not live-matched anywhere,
-- not netted. `listed` marks the ones a completion lists by default as its
-- outstanding items (ruling 2): after a completed reconciliation of the account
-- and currency, the lines dated after its period end and the outstanding
-- items it carried; for the first one, the lines dated inside its period.
-- Older lines (part of the bank's typed opening balance, or cleared before)
-- are listed only when the person names them.
CREATE FUNCTION north_star_internal.bank_open_lines(r platform.bank_reconciliations)
RETURNS TABLE (entry_id uuid, line_number integer, amount bigint, entry_number bigint, accounting_date date, listed boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT j.entry_id, j.line_number, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END, x.entry_number, x.accounting_date,
      CASE WHEN prior.reconciliation_id IS NULL THEN x.accounting_date >= r.period_start
        ELSE x.accounting_date > prior.period_end OR EXISTS (SELECT FROM platform.bank_outstanding_items c
          WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
            = (prior.tenant_id, prior.environment_id, prior.reconciliation_id, prior.revision, j.entry_id, j.line_number)) END
    FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code)
          = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
          AND p.state = 'completed' AND p.period_end < r.period_start
        ORDER BY p.period_end DESC LIMIT 1) prior ON true
    WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
        = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
      AND x.accounting_date <= r.period_end
      AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
        WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line)
          = (j.tenant_id, j.environment_id, j.company_id, j.entry_id, j.line_number) AND m.live)
      AND NOT north_star_internal.bank_entry_netted(r.company_id, j.entry_id)
$$;

-- The outstanding items of a reconciliation: the listed open lines plus the
-- older open lines the person names in `extra` ([{entryId, lineNumber}]); a
-- named line that is not an older open line of this account is refused.
CREATE FUNCTION north_star_internal.bank_outstanding(r platform.bank_reconciliations, extra jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE refused text; BEGIN
  SELECT coalesce((SELECT v.entry_number::text FROM platform.ledger_entries v
      WHERE (v.tenant_id, v.environment_id, v.company_id, v.entry_id::text) = (r.tenant_id, r.environment_id, r.company_id, x->>'entryId')),
      x->>'entryId') || ':' || (x->>'lineNumber') INTO refused
    FROM jsonb_array_elements(extra) x
    WHERE NOT EXISTS (SELECT FROM north_star_internal.bank_open_lines(r) o
      WHERE NOT o.listed AND o.entry_id::text = x->>'entryId' AND o.line_number::text = x->>'lineNumber')
    LIMIT 1;
  IF refused IS NOT NULL THEN RAISE EXCEPTION 'bank.outstandingRefused: %', refused; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('entryId', o.entry_id, 'lineNumber', o.line_number,
        'entryNumber', o.entry_number, 'date', to_char(o.accounting_date, 'YYYY-MM-DD'), 'amount', o.amount)
      ORDER BY o.accounting_date, o.entry_number, o.line_number), '[]')
    FROM north_star_internal.bank_open_lines(r) o
    WHERE o.listed OR EXISTS (SELECT FROM jsonb_array_elements(extra) x
      WHERE o.entry_id::text = x->>'entryId' AND o.line_number::text = x->>'lineNumber')); END $$;

-- The figures of a reconciliation with its outstanding `items`. cleared: the
-- sum of its live matched journal lines (signed, debit +). book: the balance
-- of the bank account in the reconciliation's currency in the books at the
-- statement date (every journal line on it dated on or before the period
-- end). outstanding: the sum of the items. difference = opening + cleared +
-- outstanding - book: zero means the statement balance plus the outstanding
-- items equals the books (ruling 2; with every statement line matched,
-- opening + cleared is the closing balance, the statement having added up).
CREATE FUNCTION north_star_internal.bank_figures(r platform.bank_reconciliations, items jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH cleared AS (SELECT coalesce(sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END), 0) AS amount
      FROM platform.bank_reconciliation_matches m
      JOIN platform.ledger_lines j ON (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
        = (m.tenant_id, m.environment_id, m.entry_id, m.entry_line)
      WHERE (m.tenant_id, m.environment_id, m.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id)
        AND m.live),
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
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
          WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line)
            = (s.tenant_id, s.environment_id, s.reconciliation_id, s.line_number) AND m.live)))
  FROM cleared, book, outstanding
$$;

-- Complete: every statement line matched and a zero difference: the
-- statement balance plus the outstanding items (the listed ones and the older
-- ones named in `outstanding`, [{entryId, lineNumber}], at most 500) equals the
-- books' bank balance at the statement date. The items are stored with the
-- completion and carried to the next reconciliation; the matches are locked
-- until an explicit reopen. The bank account row is read FOR SHARE, which keeps
-- it active but does NOT stop a journal line dated in the period from being
-- written during or after completion (the writer takes accounts FOR SHARE
-- too); nothing re-checks such a line yet (follow-up BANK-CLOSE-CHECK).
CREATE FUNCTION platform.bank_apply_complete(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; head record; r platform.bank_reconciliations; figures jsonb; extra jsonb; items jsonb; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_complete',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','bankAccountId','currency','outstanding']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'complete');
  extra := coalesce(args->'outstanding', '[]');
  IF jsonb_typeof(extra) <> 'array' OR jsonb_array_length(extra) > 500
     OR EXISTS (SELECT FROM jsonb_array_elements(extra) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object'
       OR x - 'entryId' - 'lineNumber' <> '{}' OR jsonb_typeof(x->'lineNumber') IS DISTINCT FROM 'number'
       OR (x->>'lineNumber') !~ '^[1-9][0-9]{0,8}$'
       OR coalesce(x->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (SELECT count(DISTINCT (x->>'entryId', x->>'lineNumber')) FROM jsonb_array_elements(extra) x)
        <> jsonb_array_length(extra) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  PERFORM north_star_internal.bank_account(head.company, r.bank_account_id);
  items := north_star_internal.bank_outstanding(r, extra);
  figures := north_star_internal.bank_figures(r, items);
  IF (figures->>'unmatchedLines')::bigint > 0 THEN
    RAISE EXCEPTION 'bank.statementLinesUnmatched: %', figures->>'unmatchedLines'; END IF;
  IF (figures->>'difference')::bigint <> 0 THEN
    RAISE EXCEPTION 'bank.differenceNotZero: %', figures->>'difference'; END IF;
  UPDATE platform.bank_reconciliations x SET state = 'completed', completed_at = clock_timestamp(), revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  INSERT INTO platform.bank_outstanding_items (tenant_id, environment_id, company_id, reconciliation_id, completion,
      entry_id, entry_line, amount)
    SELECT t, e, r.company_id, r.reconciliation_id, r.revision + 1, (i->>'entryId')::uuid, (i->>'lineNumber')::integer,
      (i->>'amount')::bigint FROM jsonb_array_elements(items) i;
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'complete', NULL, figures, head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('state', 'open', 'revision', r.revision),
      'new', jsonb_build_object('state', 'completed', 'revision', r.revision + 1,
        'outstandingItems', jsonb_array_length(items)))))); END $$;

-- Reopen (un-reconcile) the latest completed reconciliation of its account and
-- currency, with a typed reason, under its own permission.
CREATE FUNCTION platform.bank_apply_reopen(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; reason text; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_reopen',
    'northstar.ledger:permission.bank_unreconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','reason','bankAccountId','currency']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'reopen');
  IF coalesce(jsonb_typeof(args->'reason'), 'null') NOT IN ('null', 'string')
     OR char_length(coalesce(args->>'reason', '')) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  reason := nullif(btrim(coalesce(args->>'reason', '')), '');
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'completed' THEN RAISE EXCEPTION 'bank.reconciliationNotCompleted'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
        = (t, e, r.company_id, r.bank_account_id, r.currency_code)
        AND x.reconciliation_id <> r.reconciliation_id AND x.state <> 'discarded'
        AND (x.state = 'open' OR x.period_end > r.period_end)) THEN
    RAISE EXCEPTION 'bank.laterReconciliationExists'; END IF;
  UPDATE platform.bank_reconciliations x SET state = 'open', completed_at = NULL, revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'reopen', reason, '{}', head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('state', 'completed', 'revision', r.revision),
      'new', jsonb_build_object('state', 'open', 'revision', r.revision + 1))))); END $$;

-- Post a bank fee or interest from an unmatched statement line, through the one
-- writer, and match it to that line in the same step (owner-visible: a journal
-- entry with reason bank.fee or bank.interest, and a 'post' event row). The
-- entry is bound to the line (bank_line_posts): undoing the match reverses it,
-- and the reconciliation is not discarded while it is bound, so the line posts
-- at most once (net) even when the statement is discarded and imported again.
-- Arguments: reconciliationId, reconciliationRevision, statementLine,
-- accountId. Money out (a negative line) is a fee: Dr the chosen bank-fees or
-- other-expense account, Cr the bank. Money in is interest: Dr the bank, Cr
-- the chosen other-income account. Dated the statement line's date; refused in
-- closed books by the writer.
CREATE FUNCTION platform.bank_apply_line_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; s platform.bank_statement_lines;
  counter uuid; counter_role text; entry uuid; reason text; bank_line integer; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_line_post',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','statementLine','accountId','bankAccountId',
      'currency']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'post');
  IF jsonb_typeof(args->'statementLine') IS DISTINCT FROM 'number' OR (args->>'statementLine') !~ '^[1-9][0-9]{0,8}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  counter := north_star_internal.bank_uuid(args->'accountId');
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  SELECT * INTO s FROM platform.bank_statement_lines x
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.line_number)
      = (t, e, r.reconciliation_id, (args->>'statementLine')::integer);
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementLineUnavailable: %', args->>'statementLine'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.statement_line) = (t, e, r.reconciliation_id, s.line_number)
        AND x.live) THEN RAISE EXCEPTION 'bank.statementLineMatched: %', s.line_number; END IF;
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
  INSERT INTO platform.bank_reconciliation_matches (tenant_id, environment_id, company_id, reconciliation_id,
      statement_line, entry_id, entry_line, invocation_id)
    VALUES (t, e, r.company_id, r.reconciliation_id, s.line_number, entry, bank_line, head.invocation);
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

-- Discard an unfinished (open) reconciliation, with a typed reason: its matches
-- are released, its statement and events stay as history, and the account's
-- one open slot is free for a corrected statement (ruling 7). Never a
-- completed one (that is reopen, then discard). Refused while a fee or interest
-- posted from one of its lines is still bound (bank.postedLinesBound: lines):
-- undo each such match first, which writes its reversing entry, so no posted
-- entry outlives its statement line (M1).
CREATE FUNCTION platform.bank_apply_discard(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; reason text; released_matches integer; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_discard',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','reason','bankAccountId','currency']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'discard');
  IF coalesce(jsonb_typeof(args->'reason'), 'null') NOT IN ('null', 'string')
     OR char_length(coalesce(args->>'reason', '')) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  reason := nullif(btrim(coalesce(args->>'reason', '')), '');
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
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
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'discard', reason,
    jsonb_build_object('releasedMatches', released_matches), head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('state', 'open', 'revision', r.revision),
      'new', jsonb_build_object('state', 'discarded', 'revision', r.revision + 1, 'releasedMatches', released_matches))))); END $$;

-- MIGRATION 0157's rule, extended: an AI employee's approval of a bank step is
-- pinned to the consuming issuance like Close and Reopen (the approved record is
-- the company), so the commit-time receipt check compares the delegation.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_grant_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'ledger.grantImmutable'; END IF;
  IF OLD.consumed_at IS NOT NULL OR NEW.consumed_at IS NULL
     OR (to_jsonb(NEW) - 'consumed_at' - 'invocation_id') <> (to_jsonb(OLD) - 'consumed_at' - 'invocation_id') THEN
    RAISE EXCEPTION 'ledger.grantImmutable'; END IF;
  IF NEW.capability_id IN ('northstar.ledger:capability.ledger_books_close', 'northstar.ledger:capability.ledger_books_reopen',
       'northstar.ledger:capability.ledger_recognition_run', 'northstar.ledger:capability.ledger_recognition_reverse',
       'northstar.ledger:capability.bank_deposit', 'northstar.ledger:capability.bank_deposit_void',
       'northstar.ledger:capability.bank_statement', 'northstar.ledger:capability.bank_match',
       'northstar.ledger:capability.bank_line_post', 'northstar.ledger:capability.bank_complete',
       'northstar.ledger:capability.bank_reopen', 'northstar.ledger:capability.bank_discard')
     AND platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.principal_id) THEN
    NEW.consuming_issuance_id := nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid;
    IF NOT platform.ai_employee_may_act(NEW.consuming_issuance_id, NEW.human_id, (NEW.input->>'recordId')::uuid)
      THEN RAISE EXCEPTION 'ledger.approvalDelegation'; END IF; END IF;
  RETURN NEW; END $$;

-- The read access of the bank reads: the pointer at the pinned fence, the
-- permission on the bank capability, a live company. False when not allowed.
CREATE FUNCTION north_star_internal.bank_may_read(company uuid, released uuid, pinned_fence bigint, permission text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), released, pinned_fence))
    AND north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.bank')
    AND north_star_internal.ledger_company_live(company, false) IS NOT NULL; END $$;

-- The receipt lines that a deposit may take: debits of undeposited-funds
-- accounts by document postings, not voided, not in a live deposit (at most 500).
CREATE FUNCTION platform.bank_deposit_candidates(company uuid, released uuid, pinned_fence bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_deposit') THEN
    RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(c ORDER BY c->>'date', (c->>'entryNumber')::bigint, (c->>'lineNumber')::integer), '[]')
    FROM (SELECT jsonb_build_object('entryId', l.entry_id, 'lineNumber', l.line_number, 'entryNumber', x.entry_number,
        'date', to_char(x.accounting_date, 'YYYY-MM-DD'), 'accountId', l.account_id, 'currency', l.currency_code,
        'amount', l.amount, 'sourceTypeId', x.source_type_id, 'recordId', x.record_id) AS c
      FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) AND l.side = 'D' AND x.entry_kind = 'posting'
        AND a.kind_role_id = 'northstar.ledger:role.undeposited_funds'
        AND NOT EXISTS (SELECT FROM platform.ledger_entries v
          WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.reason_code)
            = (t, e, company, x.source_type_id, x.record_id, 'openItem.void'))
        AND NOT EXISTS (SELECT FROM platform.bank_deposit_items i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id, i.line_number)
            = (t, e, company, l.entry_id, l.line_number) AND i.live)
      ORDER BY x.accounting_date, x.entry_number, l.line_number LIMIT 500) candidates); END $$;

-- A reconciliation's figures, its statement lines with their match, and for
-- each unmatched line the proposed journal lines: same account, company and
-- currency, the exact signed amount, dated within `window_days` of the line
-- (0-31), not matched anywhere, nearest date first (at most 5 per line).
CREATE FUNCTION platform.bank_reconciliation_review(company uuid, released uuid, pinned_fence bigint,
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
          FROM platform.bank_reconciliation_matches m
          WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, s.line_number)
            AND m.live),
        'proposals', CASE WHEN r.state = 'open' THEN (SELECT coalesce(jsonb_agg(p.c ORDER BY p.distance, p.number, p.line), '[]')
          FROM (SELECT jsonb_build_object('entryId', j.entry_id, 'lineNumber', j.line_number, 'entryNumber', x.entry_number,
                  'date', to_char(x.accounting_date, 'YYYY-MM-DD')) AS c,
                abs(x.accounting_date - s.statement_date) AS distance, x.entry_number AS number, j.line_number AS line
            FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
                = (t, e, r.company_id, r.bank_account_id, r.currency_code)
              AND CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END = s.amount
              AND abs(x.accounting_date - s.statement_date) <= window_days AND x.accounting_date <= r.period_end
              AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
                WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line)
                  = (t, e, r.company_id, j.entry_id, j.line_number) AND m.live)
            ORDER BY distance, number, line LIMIT 5) p) END)
        ORDER BY s.line_number), '[]')
      FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, r.reconciliation_id))); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.bank_rows_guard()',
      'north_star_internal.bank_rows_frozen()',
      'north_star_internal.bank_receipt_lock(uuid,text,uuid)',
      'north_star_internal.bank_receipt_void_guard()',
      'north_star_internal.bank_apply_head(uuid,text,text,uuid,bigint,text,uuid,text,text,jsonb,text[])',
      'north_star_internal.bank_uuid(jsonb)',
      'north_star_internal.bank_minor(jsonb)',
      'north_star_internal.bank_civil_date(text)',
      'north_star_internal.bank_textual(jsonb)',
      'north_star_internal.bank_amount(jsonb,text)',
      'north_star_internal.bank_resolve(uuid,jsonb,text)',
      'north_star_internal.bank_account(uuid,uuid)',
      'north_star_internal.bank_event(uuid,uuid,text,text,jsonb,uuid)',
      'north_star_internal.bank_open_reconciliation(uuid,jsonb)',
      'north_star_internal.bank_figures(platform.bank_reconciliations,jsonb)',
      'north_star_internal.bank_entry_netted(uuid,uuid)',
      'north_star_internal.bank_reverse_post(uuid,uuid,uuid,uuid)',
      'north_star_internal.bank_open_lines(platform.bank_reconciliations)',
      'north_star_internal.bank_outstanding(platform.bank_reconciliations,jsonb)',
      'north_star_internal.bank_may_read(uuid,uuid,bigint,text)',
      'platform.bank_apply_deposit(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_deposit_void(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_statement(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_match(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_complete(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_reopen(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_line_post(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_apply_discard(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_deposit_candidates(uuid,uuid,bigint)',
      'platform.bank_reconciliation_review(uuid,uuid,bigint,uuid,integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.bank_apply_deposit(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_deposit_void(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_statement(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_match(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_complete(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_reopen(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_line_post(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_apply_discard(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.bank_deposit_candidates(uuid,uuid,bigint),
  platform.bank_reconciliation_review(uuid,uuid,bigint,uuid,integer) TO north_star_runtime;

-- Batch 245: OWNER-SEAT-1's engine grant catalog (0192) carries the grants
-- each registered capability's executor declares (ledger-capability-executor.ts).
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id) VALUES
  ('northstar.ledger:capability.bank_deposit','','northstar.ledger:permission.bank_deposit','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_deposit_void','','northstar.ledger:permission.bank_deposit','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_statement','','northstar.ledger:permission.bank_reconcile','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_match','','northstar.ledger:permission.bank_reconcile','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_line_post','','northstar.ledger:permission.bank_reconcile','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_complete','','northstar.ledger:permission.bank_reconcile','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_reopen','','northstar.ledger:permission.bank_unreconcile','northstar.ledger:capability.bank'),
  ('northstar.ledger:capability.bank_discard','','northstar.ledger:permission.bank_reconcile','northstar.ledger:capability.bank');
