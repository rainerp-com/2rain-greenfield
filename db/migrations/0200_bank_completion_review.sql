-- ACCOUNTING-WIRING-1: two review findings on BANK-RECONCILIATION-1 (0199).
--
-- F1: a deposit voided with a void date after a statement's period end made
-- that period impossible to complete. bank_entry_netted treated the deposit as
-- netted whatever the void's date, so the deposit left the period's open lines
-- while the books' balance at the period end still held it (the void is dated
-- later): the difference could never reach zero. A pair now nets only as of a
-- day on or after both its entries' dates (bank_entry_netted_as_of); for a
-- period that ends before the void, the voided deposit stays one of that
-- period's outstanding items as of its end and is carried like any other.
-- bank_open_lines is the same query with that one predicate changed.
--
-- F2: the month completes with exactly the outstanding items the person
-- confirmed. Completion now requires `expectedOutstandingCount` and
-- `expectedOutstandingTotal` (a decimal in the reconciliation's currency, or
-- minor units as a JSON number); when the items the completion would store
-- differ in count or total it is refused `bank.outstandingChanged` and nothing
-- is stored. platform.bank_completion_review is the read the Complete Task's
-- review step shows (the items, their count and total, the difference and the
-- unmatched statement lines), under the same read check as
-- bank_reconciliation_review (bank_may_read, reconcile permission).
--
-- ACCOUNTING-WIRING-2 (amends this unmerged migration in place, no new number):
-- (1a) the completion also binds the review the person saw: the reconciliation,
-- its revision and a digest of the listed items (bank_review_token); any other
-- is refused bank.reviewChanged ("this changed, review again"), so a same-amount
-- swap, or a discard and restart with no items, cannot complete unseen. (1c) an
-- older outstanding item named by an entry number the company does not have is
-- refused by name (bank.outstandingRefused: <number>:<line>), never dropped.
-- (1d) a voided deposit whose deposit entry is on the statement of a period
-- that ends before the void is matched (the pair nets only as of the void, and
-- not while one of its entries is matched); the void is then an ordinary open
-- line of the next period. No posted entry changes. (1e) platform.bank_match_
-- review shows each statement line with its candidate journal lines (date,
-- amount, reference) and resolves typed pairs, under the same read check.
--
-- No posting math changes; ledger_write_entry is not touched. No permission is
-- granted to any role. One GRANT: EXECUTE on platform.bank_completion_review to
-- north_star_runtime (as 0199 grants bank_reconciliation_review).

CREATE FUNCTION north_star_internal.bank_entry_netted_as_of(company uuid, entry uuid, as_of date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_deposits d
      JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id) = (d.tenant_id, d.environment_id, d.void_entry_id)
      -- ACCOUNTING-WIRING-2 (1d): a pair one of whose entries is on a statement
      -- (live-matched) does not net: the other entry is an ordinary open line.
      WHERE NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
          WHERE (m.tenant_id, m.environment_id, m.company_id) = (d.tenant_id, d.environment_id, d.company_id)
            AND m.entry_id IN (d.entry_id, d.void_entry_id) AND m.live)
        AND (d.tenant_id, d.environment_id, d.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND d.state = 'voided' AND $2 IN (d.entry_id, d.void_entry_id)
        AND v.accounting_date <= $3)
    OR EXISTS (SELECT FROM platform.bank_line_posts p
      JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id) = (p.tenant_id, p.environment_id, p.reversal_entry_id)
      WHERE (p.tenant_id, p.environment_id, p.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND NOT p.live AND $2 IN (p.entry_id, p.reversal_entry_id)
        AND v.accounting_date <= $3)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_open_lines(r platform.bank_reconciliations)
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
      AND NOT north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end)
$$;

DROP FUNCTION north_star_internal.bank_entry_netted(uuid, uuid);

-- ACCOUNTING-WIRING-2 (1a): what a review showed, as one text: the
-- reconciliation, its revision and the SHA-256 of the listed items (entry,
-- line, number, date, amount, in listing order). The completion recomputes it
-- under the reconciliation's lock and refuses any other.
CREATE FUNCTION north_star_internal.bank_review_token(r platform.bank_reconciliations, items jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.reconciliation_id::text || ':' || r.revision::text || ':'
    || encode(sha256(convert_to(coalesce(items, '[]'::jsonb)::text, 'UTF8')), 'hex')
$$;

-- ACCOUNTING-WIRING-2 (1c): every journal line a list names by entry number
-- ([{entryNumber, lineNumber}], before bank_resolve) is an entry of this
-- company; the first that is not is refused by name (`refusal: number:line`).
CREATE FUNCTION north_star_internal.bank_known_entries(company uuid, list jsonb, refusal text) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE unknown text; BEGIN
  IF jsonb_typeof(list) IS DISTINCT FROM 'array' THEN RETURN; END IF;
  SELECT (x->>'entryNumber') || ':' || coalesce(x->>'lineNumber', '1') INTO unknown
    FROM jsonb_array_elements(list) WITH ORDINALITY AS y(x, n)
    WHERE jsonb_typeof(x) = 'object' AND x ? 'entryNumber' AND NOT x ? 'entryId'
      AND NOT EXISTS (SELECT FROM platform.ledger_entries v
        WHERE (v.tenant_id, v.environment_id, v.company_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), company) AND v.entry_number::text = x->>'entryNumber')
    ORDER BY n LIMIT 1;
  IF unknown IS NOT NULL THEN RAISE EXCEPTION '%: %', refusal, unknown; END IF; END $$;

-- The outstanding items (0199) with one change (1c): a named line whose entry
-- did not resolve (no entryId) is refused, never dropped from the listing.
CREATE OR REPLACE FUNCTION north_star_internal.bank_outstanding(r platform.bank_reconciliations, extra jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE refused text; BEGIN
  SELECT coalesce((SELECT v.entry_number::text FROM platform.ledger_entries v
      WHERE (v.tenant_id, v.environment_id, v.company_id, v.entry_id::text) = (r.tenant_id, r.environment_id, r.company_id, x->>'entryId')),
      x->>'entryId', 'unknown') || ':' || coalesce(x->>'lineNumber', '1') INTO refused
    FROM jsonb_array_elements(extra) x
    WHERE x->>'entryId' IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.bank_open_lines(r) o
      WHERE NOT o.listed AND o.entry_id::text = x->>'entryId' AND o.line_number::text = x->>'lineNumber')
    LIMIT 1;
  IF refused IS NOT NULL THEN RAISE EXCEPTION 'bank.outstandingRefused: %', refused; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('entryId', o.entry_id, 'lineNumber', o.line_number,
        'entryNumber', o.entry_number, 'date', to_char(o.accounting_date, 'YYYY-MM-DD'), 'amount', o.amount)
      ORDER BY o.accounting_date, o.entry_number, o.line_number), '[]')
    FROM north_star_internal.bank_open_lines(r) o
    WHERE o.listed OR EXISTS (SELECT FROM jsonb_array_elements(extra) x
      WHERE o.entry_id::text = x->>'entryId' AND o.line_number::text = x->>'lineNumber')); END $$;

-- The confirmed count and total (F2), read from the arguments: the count a
-- non-negative whole number (JSON number or digit text), the total minor units
-- (a JSON number) or a decimal text in the reconciliation's currency.
CREATE FUNCTION north_star_internal.bank_confirmed_outstanding(r platform.bank_reconciliations, args jsonb,
  OUT confirmed_count bigint, OUT confirmed_total bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF coalesce(jsonb_typeof(args->'expectedOutstandingCount'), 'null') NOT IN ('number', 'string')
     OR coalesce(btrim(args->>'expectedOutstandingCount'), '') !~ '^[0-9]{1,6}$'
     OR coalesce(jsonb_typeof(args->'expectedOutstandingTotal'), 'null') NOT IN ('number', 'string') THEN
    RAISE EXCEPTION 'bank.outstandingConfirmationRequired'; END IF;
  confirmed_count := btrim(args->>'expectedOutstandingCount')::bigint;
  confirmed_total := north_star_internal.bank_minor(north_star_internal.bank_amount(args->'expectedOutstandingTotal',
    r.currency_code)); END $$;

-- Complete (0199) with the F2 confirmation; otherwise the same body.
CREATE OR REPLACE FUNCTION platform.bank_apply_complete(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; head record; r platform.bank_reconciliations; figures jsonb; extra jsonb; items jsonb;
  confirmed record; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_complete',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','bankAccountId','currency','outstanding',
      'expectedOutstandingCount','expectedOutstandingTotal','expectedReview']);
  PERFORM north_star_internal.bank_known_entries(head.company, input->'arguments'->'outstanding', 'bank.outstandingRefused');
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
  SELECT * INTO confirmed FROM north_star_internal.bank_confirmed_outstanding(r, args);
  IF (figures->>'outstandingItems')::bigint <> confirmed.confirmed_count
     OR (figures->>'outstanding')::bigint <> confirmed.confirmed_total THEN
    RAISE EXCEPTION 'bank.outstandingChanged: %', (figures->>'outstandingItems') || ':' || (figures->>'outstanding'); END IF;
  -- ACCOUNTING-WIRING-2 (1a): the review the person confirmed, exactly.
  IF jsonb_typeof(args->'expectedReview') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'bank.outstandingConfirmationRequired'; END IF;
  IF args->>'expectedReview' IS DISTINCT FROM north_star_internal.bank_review_token(r, items) THEN
    RAISE EXCEPTION 'bank.reviewChanged'; END IF;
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

-- The Complete Task's review read (F2): the open reconciliation the step's
-- arguments name (bank account code, optional currency, optional older items
-- by entry number), resolved as the apply resolves them, and the outstanding
-- items a completion would store now, with their count, total, the difference
-- and the unmatched statement lines. NULL without the read check; a refusal by
-- name ({"refused": code}) when the arguments name nothing completable.
CREATE FUNCTION platform.bank_completion_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb)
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
    'difference', figures->'difference', 'unmatchedLines', figures->'unmatchedLines'); END $$;

-- Match (0199) with ACCOUNTING-WIRING-2's two changes: an unknown entry number is
-- refused by name (1c), and a voided deposit is refused only while it nets as
-- of this statement's end (1d). Otherwise the same body.
CREATE OR REPLACE FUNCTION platform.bank_apply_match(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; m jsonb; s platform.bank_statement_lines;
  l record; matched integer := 0; unmatched integer := 0; n integer; deposit_state text; released_entry uuid;
  reversal uuid; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_match',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','match','unmatch','bankAccountId','currency']);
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
    -- match of the same deposit cannot both commit. A voided deposit's entries
    -- (the deposit and its mirror) are not matched while they net as of this
    -- statement's end (ACCOUNTING-WIRING-2, 1d: a deposit on this statement
    -- that is voided after its end is matched; its void is then the next
    -- period's open line).
    deposit_state := NULL;
    SELECT x.state INTO deposit_state FROM platform.bank_deposits x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, r.company_id)
        AND (x.entry_id = (m->>'entryId')::uuid OR x.void_entry_id = (m->>'entryId')::uuid) FOR SHARE;
    IF deposit_state = 'voided'
       AND north_star_internal.bank_entry_netted_as_of(r.company_id, (m->>'entryId')::uuid, r.period_end) THEN
      RAISE EXCEPTION 'bank.depositVoided'; END IF;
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

-- ACCOUNTING-WIRING-2 (1e): the Match Task's review read. The open
-- reconciliation the step's arguments name (bank account code, optional
-- currency), every statement line with its live match or, unmatched, its
-- candidate journal lines (open lines of the account with the exact signed
-- amount, nearest date first, at most 5: entry number, line, date, amount and
-- reference), and each typed pair resolved to its journal line (or null when
-- that line is not on the account). NULL without the read check; a refusal by
-- name ({"refused": code, "detail": text}) when the arguments name nothing.
CREATE FUNCTION platform.bank_match_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; r platform.bank_reconciliations; BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence,
      'northstar.ledger:permission.bank_reconcile') THEN RETURN NULL; END IF;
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
    'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object('line', s.line_number,
        'date', to_char(s.statement_date, 'YYYY-MM-DD'), 'amount', s.amount, 'description', s.description,
        'match', (SELECT jsonb_build_object('entryNumber', x.entry_number, 'lineNumber', m.entry_line)
          FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
            ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
          WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, s.line_number)
            AND m.live),
        'candidates', (SELECT coalesce(jsonb_agg(p.c ORDER BY p.distance, p.number, p.line), '[]')
          FROM (SELECT jsonb_build_object('entryNumber', o.entry_number, 'lineNumber', o.line_number,
                  'date', to_char(o.accounting_date, 'YYYY-MM-DD'), 'amount', o.amount,
                  'reference', north_star_internal.bank_entry_reference(r.company_id, o.entry_id)) AS c,
                abs(o.accounting_date - s.statement_date) AS distance, o.entry_number AS number, o.line_number AS line
            FROM north_star_internal.bank_open_lines(r) o
            WHERE o.amount = s.amount AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
                WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, s.line_number)
                  AND m.live)
              AND NOT (EXISTS (SELECT FROM platform.bank_deposits d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, r.company_id)
                  AND o.entry_id IN (d.entry_id, d.void_entry_id) AND d.state = 'voided')
                AND north_star_internal.bank_entry_netted_as_of(r.company_id, o.entry_id, r.period_end))
            ORDER BY distance, number, line LIMIT 5) p))
        ORDER BY s.line_number), '[]')
      FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, r.reconciliation_id)),
    'typed', (SELECT coalesce(jsonb_agg(jsonb_build_object('statementLine', x->'statementLine',
        'entry', (SELECT jsonb_build_object('entryNumber', v.entry_number, 'lineNumber', j.line_number,
            'date', to_char(v.accounting_date, 'YYYY-MM-DD'), 'amount', CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END,
            'reference', north_star_internal.bank_entry_reference(r.company_id, j.entry_id))
          FROM platform.ledger_lines j JOIN platform.ledger_entries v USING (tenant_id, environment_id, entry_id)
          WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.entry_id::text, j.line_number::text)
            = (t, e, r.company_id, r.bank_account_id, x->>'entryId', x->>'lineNumber'))) ORDER BY n), '[]')
      FROM jsonb_array_elements(coalesce(args->'match', '[]')) WITH ORDINALITY AS y(x, n))); END $$;

-- What a journal entry is, in a few words, for the candidates: its document
-- type's last name part (e.g. customer_receipt) or its reason (e.g.
-- bank.deposit), else its kind.
CREATE FUNCTION north_star_internal.bank_entry_reference(company uuid, entry uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(nullif(regexp_replace(coalesce(x.source_type_id, ''), '^.*[.:]', ''), ''), x.reason_code, x.entry_kind)
    FROM platform.ledger_entries x
   WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id)
     = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2)
$$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.bank_entry_netted_as_of(uuid,uuid,date)',
      'north_star_internal.bank_open_lines(platform.bank_reconciliations)',
      'north_star_internal.bank_confirmed_outstanding(platform.bank_reconciliations,jsonb)',
      'platform.bank_apply_complete(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_completion_review(uuid,uuid,bigint,jsonb)',
      'north_star_internal.bank_review_token(platform.bank_reconciliations,jsonb)',
      'north_star_internal.bank_known_entries(uuid,jsonb,text)',
      'north_star_internal.bank_outstanding(platform.bank_reconciliations,jsonb)',
      'north_star_internal.bank_entry_reference(uuid,uuid)',
      'platform.bank_apply_match(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_match_review(uuid,uuid,bigint,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.bank_completion_review(uuid,uuid,bigint,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.bank_match_review(uuid,uuid,bigint,jsonb) TO north_star_runtime;
