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
-- ACCOUNTING-WIRING-2 review fixes (orchestrator ruling B, review M2/L0): a
-- returned deposit. (i) A voided deposit and its void that net as of the
-- statement's end are matched together, in one Match step, when the statement
-- carries both lines (the bank shows the deposit and its return); alone, either
-- is still refused bank.depositVoided. (ii) A deposit matched on a completed
-- reconciliation may be voided when the void is dated after the latest
-- completed reconciliation of that bank account and currency: the completed
-- month is not reopened and no posted entry changes; the void is an open line
-- of the statement on which the bank shows the return. Matched on an open
-- reconciliation, or dated into a completed one, it is still refused
-- bank.depositReconciled. (L7) the match candidates carry how many there are.
-- (L5) an intercompany partner company resolves by code only for a person who
-- may read it or post intercompany in it, and the post step checks
-- intercompany_post in both companies before it resolves any account code, so
-- an unknown code and one the person may not use read alike (ledger.unavailable).
--
-- No posting math changes; ledger_write_entry is not touched. No permission is
-- granted to any role. Two GRANTs: EXECUTE on platform.bank_completion_review
-- and platform.bank_match_review to north_star_runtime (as 0199 grants
-- bank_reconciliation_review).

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
  reversal uuid; pair_entry uuid; BEGIN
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
    -- period's open line). Review fix (ruling B i): a pair that nets is
    -- matched when this step matches both of its entries (the statement shows
    -- the deposit and its return); either alone is refused.
    deposit_state := NULL; pair_entry := NULL;
    SELECT x.state, CASE WHEN x.entry_id = (m->>'entryId')::uuid THEN x.void_entry_id ELSE x.entry_id END
      INTO deposit_state, pair_entry FROM platform.bank_deposits x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, r.company_id)
        AND (x.entry_id = (m->>'entryId')::uuid OR x.void_entry_id = (m->>'entryId')::uuid) FOR SHARE;
    IF deposit_state = 'voided'
       AND north_star_internal.bank_entry_netted_as_of(r.company_id, (m->>'entryId')::uuid, r.period_end)
       AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(args->'match', '[]')) y
         WHERE y->>'entryId' = pair_entry::text) THEN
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
    'lines', (WITH candidate AS (SELECT u.line_number AS statement_line,
          jsonb_build_object('entryNumber', o.entry_number, 'lineNumber', o.line_number,
            'date', to_char(o.accounting_date, 'YYYY-MM-DD'), 'amount', o.amount,
            'reference', north_star_internal.bank_entry_reference(r.company_id, o.entry_id),
            'returnedWith', d.pair_number) AS c,
          abs(o.accounting_date - u.statement_date) AS distance, o.entry_number AS number, o.line_number AS line
        FROM platform.bank_statement_lines u
        JOIN (SELECT b.entry_id, b.line_number, b.amount, b.entry_number, b.accounting_date
            FROM north_star_internal.bank_open_lines(r) b
          -- A voided deposit and its void that net as of the statement end
          -- are no open lines, but are matched together (ruling B i).
          UNION ALL SELECT j.entry_id, j.line_number, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END,
              x.entry_number, x.accounting_date
            FROM platform.bank_deposits dd
            JOIN platform.ledger_lines j ON (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
                = (dd.tenant_id, dd.environment_id, dd.company_id, r.bank_account_id, r.currency_code)
              AND j.entry_id IN (dd.entry_id, dd.void_entry_id)
            JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
            WHERE (dd.tenant_id, dd.environment_id, dd.company_id) = (t, e, r.company_id) AND dd.state = 'voided'
              AND x.accounting_date <= r.period_end
              AND north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end)) o
          ON o.amount = u.amount
        -- A voided deposit's entry that nets as of the statement end, and the
        -- entry number of the other one (its pair): offered only when the
        -- statement also carries an unmatched line of the opposite amount (the
        -- bank shows the deposit and its return), to be matched together.
        LEFT JOIN LATERAL (SELECT v.entry_number AS pair_number FROM platform.bank_deposits x
            JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id)
              = (x.tenant_id, x.environment_id, CASE WHEN x.entry_id = o.entry_id THEN x.void_entry_id ELSE x.entry_id END)
            WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, r.company_id) AND x.state = 'voided'
              AND o.entry_id IN (x.entry_id, x.void_entry_id)
              AND north_star_internal.bank_entry_netted_as_of(r.company_id, o.entry_id, r.period_end)) d ON true
        WHERE (u.tenant_id, u.environment_id, u.reconciliation_id) = (t, e, r.reconciliation_id)
          AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
            WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, u.line_number)
              AND m.live)
          AND (d.pair_number IS NULL OR EXISTS (SELECT FROM platform.bank_statement_lines w
            WHERE (w.tenant_id, w.environment_id, w.reconciliation_id) = (t, e, r.reconciliation_id) AND w.amount = -u.amount
              AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
                WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, w.line_number)
                  AND m.live))))
      SELECT coalesce(jsonb_agg(jsonb_build_object('line', s.line_number,
        'date', to_char(s.statement_date, 'YYYY-MM-DD'), 'amount', s.amount, 'description', s.description,
        'match', (SELECT jsonb_build_object('entryNumber', x.entry_number, 'lineNumber', m.entry_line)
          FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
            ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
          WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, s.line_number)
            AND m.live),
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
            'date', to_char(v.accounting_date, 'YYYY-MM-DD'), 'amount', CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END,
            'reference', north_star_internal.bank_entry_reference(r.company_id, j.entry_id),
            -- A voided deposit's entry that nets: the entry number of its pair,
            -- which the same step must match (ruling B i).
            'returnedWith', (SELECT w.entry_number FROM platform.bank_deposits d
                JOIN platform.ledger_entries w ON (w.tenant_id, w.environment_id, w.entry_id)
                  = (d.tenant_id, d.environment_id, CASE WHEN d.entry_id = j.entry_id THEN d.void_entry_id ELSE d.entry_id END)
                WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, r.company_id) AND d.state = 'voided'
                  AND j.entry_id IN (d.entry_id, d.void_entry_id)
                  AND north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end)))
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

-- Void a deposit (0199) with one change (ruling B ii, review M2/L0): a deposit
-- matched on a statement may be voided when every reconciliation that matched
-- it is completed and the void is dated after the latest completed
-- reconciliation of that bank account and currency. The completed month keeps
-- its matches, figures and stored items (nothing it reads is dated on or
-- before its end); the void is an open line of the next statement (a pair with
-- a matched entry does not net, bank_entry_netted_as_of). Otherwise the same
-- body. Lock order (0199): the account's reconciliation rows (FOR SHARE, so a
-- completion or reopen racing this void waits or is seen), then the deposit.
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
     AND (EXISTS (SELECT FROM platform.bank_reconciliation_matches m JOIN platform.bank_reconciliations x
           USING (tenant_id, environment_id, reconciliation_id)
         WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (t, e, head.company, d.entry_id) AND m.live
           AND x.state <> 'completed')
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

-- Intercompany (0189), review L5: a partner company resolves by its code only
-- for a person who may read it or post intercompany in it; otherwise it reads
-- as no company (the callers' one refusal, ledger.unavailable), exactly like a
-- code nobody has. Otherwise the same body.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_intercompany_company(code text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE master jsonb; found uuid; BEGIN
  IF code IS NULL OR code = '' THEN RETURN NULL; END IF; BEGIN
    SELECT v INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v
      WHERE v ? 'legalEntityMaster';
  EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'ledger.companyRegistryUnavailable'; END;
  EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND archived_at IS NULL AND %I = $3 AND %I = $4',
      master->>'physicalTableName', master#>>'{legalEntityMaster,fieldColumns,code}',
      master#>>'{legalEntityMaster,fieldColumns,status}')
    INTO found USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), code,
      master#>>'{legalEntityMaster,activeStatusValue}';
  IF found IS NOT NULL AND NOT north_star_internal.ledger_may_read(found)
     AND NOT north_star_internal.ledger_may_intercompany(found) THEN RETURN NULL; END IF;
  RETURN found; END $$;

-- The resolved step (0189), review L5: intercompany_post in both companies is
-- checked before any account code is resolved, so a person permitted in one
-- company learns nothing of the other's account codes (ledger.unavailable for
-- both). Otherwise the same body.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_intercompany_step(company uuid, args jsonb,
  OUT to_company uuid, OUT currency text, OUT amount bigint, OUT civil text, OUT offset_from uuid, OUT offset_to uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  to_company := north_star_internal.ledger_intercompany_company(args->>'counterpartyCode');
  currency := args->>'currency';
  amount := north_star_internal.ledger_intercompany_minor(args->>'amount', currency);
  civil := args->>'date';
  IF to_company IS NULL OR to_company = company THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF NOT north_star_internal.ledger_may_intercompany(company)
     OR NOT north_star_internal.ledger_may_intercompany(to_company) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF amount IS NULL OR north_star_internal.ledger_civil_date(civil) IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  offset_from := north_star_internal.ledger_intercompany_account(company, args->>'fromAccountCode');
  offset_to := north_star_internal.ledger_intercompany_account(to_company, args->>'toAccountCode');
  IF offset_from IS NULL OR offset_to IS NULL THEN RAISE EXCEPTION 'ledger.intercompanyAccountUnknown'; END IF; END $$;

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
      'platform.bank_match_review(uuid,uuid,bigint,jsonb)',
      'platform.bank_apply_deposit_void(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'north_star_internal.ledger_intercompany_company(text)',
      'north_star_internal.ledger_intercompany_step(uuid,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.bank_completion_review(uuid,uuid,bigint,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.bank_match_review(uuid,uuid,bigint,jsonb) TO north_star_runtime;
