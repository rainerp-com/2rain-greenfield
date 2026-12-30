-- BANK-MATCH-1, slice 3: money between own accounts and own companies, what is known of a record
-- that is matched with the bank, and that it happened.
--   * A line may stand for the same money on another own account: a line that went out here and
--     came in there. One press writes the one entry (an ordinary journal, or the step between
--     two companies of 0185 with its two rights) and matches both lines, or nothing.
--   * Undone from either side both lines are open again and the entry is taken back.
--   * bank_record_matched: whether all a record booked on accounts with statements was shown by
--     the bank. A record says so by itself as an engine fact, once for each change.
-- Lock order as in 0428. Two accounts of one company, or two companies, are taken one after the
-- other, company by ID and in it account by ID (the engine calls bank_match_hold for each): whoever
-- holds the second holds the first, and one account alone never waits for a second.
--
-- For the owner's list. New to `north_star_module_runtime`: north_star_internal.bank_record_matched
-- (one of three words: matched, waits, or void: made void and never matched; no amount). platform.bank_match_lookup, for the same
-- login as before, tells more: equal lines of the other accounts of the company, and those of
-- another company to who may match there AND may book between the two. No table, login or permission.

CREATE INDEX bank_lines_by_amount ON platform.bank_lines (tenant_id, environment_id, currency_code, amount) WHERE live;

-- The entry of a company that this very transaction wrote for a thing the press made: a payment, or a
-- journal, by its record; a step between two companies by the key it was asked for under.
CREATE FUNCTION north_star_internal.bank_made_here(company uuid, made uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.entry_id FROM platform.ledger_entries x CROSS JOIN LATERAL (SELECT pg_current_xact_id()::xid) here(xid)
    WHERE (x.tenant_id, x.environment_id, x.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND ((x.record_id = $2 AND (x.entry_kind, x.reason_code) = ('posting', 'openItem.issue') AND x.xmin = here.xid)
        -- A journal is written under a savepoint, so its yes says when: it was used up here.
        OR (x.record_id = $2 AND x.entry_kind = 'manual' AND x.reverses_entry_id IS NULL AND EXISTS (SELECT FROM platform.ledger_approval_grants g
          WHERE (g.tenant_id, g.environment_id, g.invocation_id) = (x.tenant_id, x.environment_id, x.operation_receipt_id) AND g.xmin = here.xid))
        OR (x.xmin = here.xid AND x.entry_id IN (SELECT unnest(ARRAY[i.from_entry_id, i.to_entry_id]) FROM platform.ledger_intercompany_transactions i
          WHERE (i.tenant_id, i.environment_id, i.request_key) = (x.tenant_id, x.environment_id, $2))))
$$;

-- 0428's text; what the press made is found by bank_made_here.
CREATE OR REPLACE FUNCTION north_star_internal.bank_match_parts(released uuid, company uuid, args jsonb, ticked boolean, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  parts jsonb := args->'parts'; l platform.bank_lines; made platform.bank_match_sets; held integer; payments uuid[]; itself boolean; rule jsonb; BEGIN
  IF args - ARRAY['act','parts','proof'] <> '{}' OR coalesce(jsonb_typeof(args->'proof'), 'object') NOT IN ('object', 'null')
     OR octet_length((args->'proof')::text) > 20000 OR jsonb_typeof(parts) IS DISTINCT FROM 'array' OR jsonb_array_length(parts) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- What this very press made is named by its record, or by the key it was made under; its entry was written here.
  IF EXISTS (SELECT FROM jsonb_array_elements(parts) p WHERE p ? 'made' AND (p - ARRAY['lineId','made','amount'] <> '{}'
      OR north_star_internal.bank_uuid(p->'made') IS NULL)) THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO payments FROM jsonb_array_elements(parts) p
    CROSS JOIN LATERAL north_star_internal.bank_made_here(company, (p->>'made')::uuid) x WHERE p ? 'made';
  IF cardinality(payments) <> (SELECT count(DISTINCT p->>'made') FROM jsonb_array_elements(parts) p WHERE p ? 'made') THEN
    RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
  SELECT jsonb_agg(CASE WHEN p ? 'made' THEN p - 'made' || (SELECT jsonb_build_object('entryId', j.entry_id, 'lineNumber', min(j.line_number))
        FROM platform.ledger_lines j JOIN platform.bank_lines b ON (b.tenant_id, b.environment_id, b.line_id::text) = (t, e, p->>'lineId') AND b.account_id = j.account_id
        WHERE (j.tenant_id, j.environment_id) = (t, e) AND j.entry_id IN (SELECT north_star_internal.bank_made_here(company, (p->>'made')::uuid)) GROUP BY j.entry_id) ELSE p END ORDER BY n)
    INTO parts FROM jsonb_array_elements(parts) WITH ORDINALITY y(p, n);
  -- Not on this account: it was issued into another one.
  IF EXISTS (SELECT FROM jsonb_array_elements(parts) p WHERE jsonb_typeof(p) = 'null') THEN RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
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
  -- By itself: only in an open run of this very person in this company, by their own right and
  -- not by a tick, only where the company says so, only up to its limit, and with a difference
  -- only where it said that too. What it is sure of, the engine worked out and says.
  -- What did not come from a press is told by the channel of its yes, whatever the proof leaves out.
  itself := coalesce(args->'proof' ? 'run', false) OR NOT EXISTS (SELECT FROM platform.ledger_approval_grants g
      WHERE (g.tenant_id, g.environment_id, g.invocation_id, g.capability_id, g.channel) = (t, e, invocation, 'northstar.ledger:capability.bank_match', 'UI'))
    OR north_star_internal.is_not_a_person(t, e, nullif(current_setting('north_star.principal_id', true), '')::uuid);
  IF itself THEN
    rule := north_star_internal.bank_match_rule(released, company, l.account_id)->'itself';
    IF ticked OR NOT EXISTS (SELECT FROM platform.agent_runs r WHERE (r.tenant_id, r.environment_id, r.company_id, r.run_id::text, r.status) = (t, e, company, args#>>'{proof,run}', 'open')
         -- Never a robot's: no run is (0408).
         AND r.owner_principal_id::text = current_setting('north_star.principal_id', true)
      )
       OR rule IS NULL OR coalesce(args#>>'{proof,sure}', '') NOT IN ('exact', 'exactWithDifference')
       OR (args#>>'{proof,sure}' = 'exactWithDifference' AND NOT coalesce((rule->>'difference')::boolean, false))
       OR (SELECT max(abs(b.amount)) FROM platform.bank_lines b WHERE (b.tenant_id, b.environment_id) = (t, e)
            AND b.line_id IN (SELECT (p->>'lineId')::uuid FROM jsonb_array_elements(parts) p))
          > coalesce(CASE WHEN rule ? 'upTo' THEN greatest(north_star_internal.bank_match_most(jsonb_build_object('difference', jsonb_build_object('most', rule->'upTo')), l.currency_code), 0) END, 9007199254740991)
    THEN RAISE EXCEPTION 'bank.asksAPerson'; END IF; END IF;
  SELECT count(*) INTO held FROM north_star_internal.bank_reconciliations_move(company, ARRAY(SELECT (p->>'lineId')::uuid FROM jsonb_array_elements(parts) p));
  made := north_star_internal.bank_match_make(released, company, l.account_id, l.currency_code, parts, NOT ticked, invocation, NULL, NULL);
  IF itself AND made.difference <> 0 AND args#>>'{proof,sure}' <> 'exactWithDifference' THEN RAISE EXCEPTION 'bank.asksAPerson'; END IF;
  INSERT INTO platform.bank_match_proofs (tenant_id, environment_id, company_id, match_set, by_itself, payments, proof)
    VALUES (t, e, company, made.match_set, itself, payments, coalesce(nullif(args->'proof', 'null'), '{}'));
  PERFORM north_star_internal.bank_match_event(made, 'match', invocation);
  RETURN jsonb_build_object('fact', 'match', 'old', NULL, 'new', jsonb_build_object('matchSet', made.match_set, 'parts', jsonb_array_length(parts),
    'difference', made.difference, 'entryId', made.difference_entry)); END $$;

-- What a match has on its other side: the step between two companies or the journal that was made
-- with it, and every match that stands on an entry of that, this one with it. No row: it made none.
CREATE FUNCTION north_star_internal.bank_match_mirror(matched uuid)
RETURNS TABLE (entry_id uuid, transaction_id uuid, from_company uuid, to_company uuid, sets uuid[])
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e)
  SELECT x.entry_id, i.transaction_id, i.from_company_id, i.to_company_id,
      ARRAY(SELECT z.match_set FROM platform.bank_match_sets z JOIN platform.bank_match_proofs p USING (tenant_id, environment_id, match_set)
        WHERE (z.tenant_id, z.environment_id) = (at.t, at.e) AND z.undone_at IS NULL
          AND p.payments && CASE WHEN i.transaction_id IS NULL THEN ARRAY[x.entry_id] ELSE ARRAY[i.from_entry_id, i.to_entry_id] END
        -- The one order in which they are held.
        ORDER BY z.company_id, z.account_id, z.match_set)
    FROM at JOIN platform.bank_match_proofs f ON (f.tenant_id, f.environment_id, f.match_set) = (at.t, at.e, $1)
    JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id) = (at.t, at.e) AND x.entry_id = ANY (f.payments) AND x.reason_code IS DISTINCT FROM 'openItem.issue'
    LEFT JOIN platform.ledger_intercompany_transactions i ON (i.tenant_id, i.environment_id) = (at.t, at.e) AND x.entry_id IN (i.from_entry_id, i.to_entry_id)
$$;

-- What a person reads before the yes: 0428's function tells it as before, and this adds the other
-- side of own money. Of another company only to who matches there and books between the two.
ALTER FUNCTION platform.bank_match_lookup(uuid,uuid,bigint,jsonb) SET SCHEMA north_star_internal;
ALTER FUNCTION north_star_internal.bank_match_lookup(uuid,uuid,bigint,jsonb) RENAME TO bank_match_told;
REVOKE ALL ON FUNCTION north_star_internal.bank_match_told(uuid,uuid,bigint,jsonb) FROM PUBLIC, north_star_runtime;
CREATE FUNCTION platform.bank_match_lookup(company uuid, released uuid, pinned_fence bigint, arguments jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  told jsonb := north_star_internal.bank_match_told(company, released, pinned_fence, arguments); other jsonb; sides jsonb := '[]'; s record; z record;
  l platform.bank_lines; master jsonb; partners uuid[]; mirrors jsonb; BEGIN
  IF told IS NULL OR told ? 'refused' THEN RETURN told; END IF;
  IF arguments ? 'matchSet' THEN
    SELECT * INTO s FROM north_star_internal.bank_match_mirror((arguments->>'matchSet')::uuid);
    IF NOT FOUND OR (told->>'undone')::boolean THEN RETURN told; END IF;
    told := told || jsonb_build_object('payments', (SELECT coalesce(jsonb_agg(p), '[]') FROM jsonb_array_elements(told->'payments') p
      WHERE EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id::text, x.reason_code)
        = (t, e, company, p->>'entityId', p->>'recordId', 'openItem.issue'))), 'parts', '[]'::jsonb);
    FOR z IN SELECT q.* FROM platform.bank_match_sets q WHERE (q.tenant_id, q.environment_id) = (t, e) AND q.match_set = ANY (s.sets)
        ORDER BY q.company_id, q.account_id, q.match_set LOOP
      other := north_star_internal.bank_match_told(z.company_id, released, pinned_fence, jsonb_build_object('matchSet', z.match_set));
      -- Who may not match there is told that it is so, and nothing of it.
      IF other IS NULL THEN RETURN told || jsonb_build_object('mirror', jsonb_build_object('kept', true)); END IF;
      told := told || jsonb_build_object('parts', (told->'parts') || (other->'parts'), 'finished', (told->>'finished')::boolean OR (other->>'finished')::boolean);
      sides := sides || jsonb_build_object('company', z.company_id, 'matchSet', z.match_set); END LOOP;
    RETURN told || jsonb_build_object('mirror', jsonb_build_object('sides', sides, 'transactionId', s.transaction_id, 'fromCompany', s.from_company,
      -- An undo is of the day of the press, and never before what it takes back.
      'today', to_char(greatest(north_star_internal.ledger_business_day(coalesce(s.from_company, company), clock_timestamp()),
        north_star_internal.ledger_business_day(coalesce(s.to_company, company), clock_timestamp()),
        (SELECT x.accounting_date FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, s.entry_id))), 'YYYY-MM-DD'),
      'entry', (SELECT x.entry_number FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, s.entry_id)),
      'entityId', (SELECT x.source_type_id FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, s.entry_id)),
      'recordId', (SELECT x.record_id FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, s.entry_id)))); END IF;
  SELECT * INTO l FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.line_id::text) = (t, e, company, arguments->>'lineId');
  -- `together`: it is matched, and the other line of the same transfer with it. No more is told of that one.
  IF told->>'left' <> l.amount::text THEN RETURN told || jsonb_build_object('mirrors', '[]'::jsonb, 'mirrorsOpen', 0, 'together', EXISTS (
    SELECT FROM platform.bank_reconciliation_matches m CROSS JOIN LATERAL north_star_internal.bank_match_mirror(m.match_set) pair
      WHERE (m.tenant_id, m.environment_id, m.line_id) = (t, e, l.line_id) AND m.live AND cardinality(pair.sets) > 1)); END IF;
  -- Companies this one keeps accounts with, both ways, where the person has both rights in both.
  SELECT coalesce(array_agg(d.counterparty_company_id), '{}') INTO partners FROM platform.ledger_intercompany_accounts d
    JOIN platform.ledger_intercompany_accounts b ON (b.tenant_id, b.environment_id, b.company_id, b.counterparty_company_id)
      = (d.tenant_id, d.environment_id, d.counterparty_company_id, d.company_id)
    WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
      AND north_star_internal.ledger_may_intercompany(company) AND north_star_internal.ledger_may_intercompany(d.counterparty_company_id)
      AND north_star_internal.bank_lines_may(d.counterparty_company_id, released, pinned_fence)
      AND north_star_internal.ledger_company_live(d.counterparty_company_id, false) IS NOT NULL;
  SELECT v INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v ? 'legalEntityMaster';
  EXECUTE format($q$ SELECT jsonb_agg(jsonb_build_object('company', m.record_id, 'code', m.%I, 'name', m.%I)) FROM north_star_module.%I m
      WHERE (m.tenant_id, m.environment_id) = ($1, $2) AND m.record_id = ANY ($3) $q$, master#>>'{legalEntityMaster,fieldColumns,code}',
      master#>>'{legalEntityMaster,fieldColumns,name}', master->>'physicalTableName')
    INTO other USING t, e, partners || company;
  -- The same money the other way round, whole and open, on another account: the nearest first. How many there are is told.
  WITH same AS (SELECT b.line_id, b.company_id, b.day, b.words, a.account_id, a.account_code, a.label, count(*) OVER () AS open,
        row_number() OVER (ORDER BY abs(b.day - l.day), b.line_id) AS nth
      FROM platform.bank_lines b JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
          = (b.tenant_id, b.environment_id, b.company_id, b.account_id) AND a.active
        LEFT JOIN platform.bank_line_totals v ON (v.tenant_id, v.environment_id, v.line_id) = (b.tenant_id, b.environment_id, b.line_id)
      WHERE (b.tenant_id, b.environment_id, b.currency_code, b.amount) = (t, e, l.currency_code, -l.amount) AND b.live AND coalesce(v.matched, 0) = 0
        AND ((b.company_id = company AND b.account_id <> l.account_id) OR b.company_id = ANY (partners)))
  SELECT jsonb_build_object('mirrorsOpen', coalesce(max(m.open), 0), 'mirrors', coalesce(jsonb_agg(jsonb_build_object('lineId', m.line_id,
      'day', to_char(m.day, 'YYYY-MM-DD'), 'words', m.words, 'accountId', m.account_id, 'code', m.account_code, 'label', m.label)
      || CASE WHEN m.company_id = company THEN '{}' ELSE jsonb_build_object('company', (SELECT c FROM jsonb_array_elements(other) c WHERE c->>'company' = m.company_id::text)) END
      ORDER BY m.nth) FILTER (WHERE m.nth <= 20), '[]')) INTO mirrors FROM same m;
  RETURN told || mirrors || jsonb_build_object(
    'own', (SELECT c FROM jsonb_array_elements(other) c WHERE c->>'company' = company::text),
    'accounts', (SELECT coalesce(jsonb_agg(a.label ORDER BY a.account_code), '[]') FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active AND north_star_internal.bank_has_lines(company, a.account_id)),
    'code', (SELECT a.account_code FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, l.account_id)),
    'label', (SELECT a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, l.account_id))); END $$;

-- What a record booked on accounts with statements: its own entries, and the deposit that took its
-- money to the bank. True: the bank showed all of it. False: not yet, or it was undone. NULL: nothing
-- of it stands where a bank could show it.
CREATE FUNCTION north_star_internal.bank_shown(company uuid, entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT bool_and(coalesce(k.matched, 0) = CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) FROM platform.ledger_lines j
    LEFT JOIN platform.bank_entry_totals k ON (k.tenant_id, k.environment_id, k.entry_id, k.entry_line) = (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
    WHERE (j.tenant_id, j.environment_id, j.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND north_star_internal.bank_has_lines($1, j.account_id)
      AND (j.entry_id = $2 OR j.entry_id IN (SELECT d.entry_id FROM platform.bank_deposit_items i JOIN platform.bank_deposits d
          ON (d.tenant_id, d.environment_id, d.deposit_id) = (i.tenant_id, i.environment_id, i.deposit_id)
        WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id) = (j.tenant_id, j.environment_id, $1, $2) AND i.live))
$$;
-- An entry and its opposite net to nothing while neither is matched, whatever their day (the pairs of
-- 0427, asked for the entries of this record alone: those of a deposit, a posted line, a difference or a
-- step between companies stand for no record). With one half matched both count, so it waits.
-- 'matched': the bank showed all that is left. 'void': nothing is left, and the record posts no more.
-- 'none': nothing is left, and its rule could post it again; whether its stage still allows that is
-- asked by who reads this. 'waits': all else.
CREATE FUNCTION north_star_internal.bank_record_matched(company uuid, entity text, record uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  -- One arm for each index that finds the entries of a record; no other kind stands for one.
  own AS MATERIALIZED (
    SELECT x AS r FROM at JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id)
      = (at.t, at.e, $1, $2, $3) AND x.entry_kind IN ('posting', 'recognition')
    UNION ALL SELECT x FROM at JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id)
      = (at.t, at.e, $1, $2, $3) AND x.entry_kind IN ('manual', 'opening')),
  pairs(entry_id, undo_id, again) AS (
    SELECT (x.r).entry_id, (v.r).entry_id, false FROM own v JOIN own x ON (x.r).reason_code IN ('openItem.issue', 'openItem.carryIn')
      WHERE (v.r).reason_code IN ('openItem.void', 'openItem.carryInVoid')
    UNION ALL SELECT north_star_internal.posting_rule_reversed_entry(v.r), (v.r).entry_id, true FROM own v WHERE (v.r).reason_code = 'postingRule.reverse'
    UNION ALL SELECT v.reverses_entry_id, v.entry_id, false FROM at CROSS JOIN own x JOIN platform.ledger_entries v
      ON (v.tenant_id, v.environment_id, v.company_id, v.reverses_entry_id) = (at.t, at.e, $1, (x.r).entry_id) AND v.reverses_entry_id IS NOT NULL),
  netted AS (SELECT p.* FROM at CROSS JOIN pairs p WHERE p.entry_id IS NOT NULL AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (at.t, at.e, $1) AND m.entry_id IN (p.entry_id, p.undo_id) AND m.live)),
  -- The opposite of a journal stands for no record, so it is brought in with its half.
  asked AS (SELECT (o.r).entry_id FROM own o UNION SELECT p.undo_id FROM pairs p),
  rest AS (SELECT bool_and(north_star_internal.bank_shown($1, a.entry_id)) AS shown, count(*) AS entries FROM asked a
    WHERE NOT EXISTS (SELECT FROM netted n WHERE a.entry_id IN (n.entry_id, n.undo_id)))
  SELECT CASE WHEN rest.shown THEN 'matched'
    WHEN rest.shown IS NULL AND EXISTS (SELECT FROM netted n WHERE NOT n.again) THEN 'void'
    WHEN rest.entries = 0 THEN 'none' ELSE 'waits' END FROM rest
$$;

-- It happened: an entry of a record is shown by the bank whole, or is not any more. One occurrence for
-- each change, under the invocation of the act (0077): a record of a company alone, of the live release.
CREATE FUNCTION north_star_internal.bank_match_happened() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m record; x platform.ledger_entries; storage jsonb; spec jsonb; now_shown boolean; last record; BEGIN
  FOR m IN SELECT DISTINCT c.tenant_id, c.environment_id, c.company_id, coalesce(c.unmatch_invocation_id, c.invocation_id) AS invocation, v.entry_id
      FROM changed c CROSS JOIN LATERAL (SELECT c.entry_id UNION SELECT i.entry_id FROM platform.bank_deposits d JOIN platform.bank_deposit_items i
          ON (i.tenant_id, i.environment_id, i.deposit_id) = (d.tenant_id, d.environment_id, d.deposit_id) AND i.live
        WHERE (d.tenant_id, d.environment_id, d.company_id, d.entry_id) = (c.tenant_id, c.environment_id, c.company_id, c.entry_id)) v ORDER BY v.entry_id LOOP
    SELECT * INTO x FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id, y.entry_id) = (m.tenant_id, m.environment_id, m.entry_id);
    CONTINUE WHEN x.source_type_id IS NULL OR x.record_id IS NULL;
    storage := coalesce(storage, north_star_internal.ledger_release_storage());
    SELECT v INTO spec FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId' = x.source_type_id;
    CONTINUE WHEN spec IS NULL OR NOT spec ? 'legalEntity';
    now_shown := coalesce(north_star_internal.bank_shown(m.company_id, m.entry_id), false);
    -- Whoever changes one entry holds its total (0427), so nobody counts beside this.
    SELECT o.subject_revision AS revision, o.to_state = 'northstar.bank:value.matched' AS shown INTO last FROM platform.record_creation_occurrences o
      WHERE (o.tenant_id, o.environment_id, o.fact_id, o.subject_id) = (m.tenant_id, m.environment_id, 'northstar.bank:fact.matched', m.entry_id)
      ORDER BY o.subject_revision DESC LIMIT 1;
    CONTINUE WHEN now_shown = coalesce(last.shown, false);
    PERFORM north_star_internal.engine_facts(m.tenant_id, m.environment_id, 'northstar.bank:fact.matched', m.invocation,
      spec->>'physicalTableName', coalesce(spec#>>'{recordIdentity,column}', 'record_id'), x.source_type_id, m.company_id, x.record_id,
      m.entry_id, coalesce(last.revision, 0) + 1,
      CASE WHEN now_shown THEN 'northstar.bank:value.not_matched' ELSE 'northstar.bank:value.matched' END,
      CASE WHEN now_shown THEN 'northstar.bank:value.matched' ELSE 'northstar.bank:value.not_matched' END); END LOOP;
  RETURN NULL; END $$;
-- After the totals of 0427: triggers of one table and moment run by their name.
CREATE TRIGGER bank_matches_happened_came AFTER INSERT ON platform.bank_reconciliation_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bank_match_happened();
CREATE TRIGGER bank_matches_happened_gone AFTER UPDATE ON platform.bank_reconciliation_matches
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.bank_match_happened();

-- 0428's text: an action that waits for the bank stays closed to a member of staff who signs in, until the
-- owner opens it. STAFF_PARTS_CLOSED in staff-review-kinds.ts holds the same.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      -- BANK-MATCH-1: what is booked with nobody asked.
      ('declareMatching','$.**.byItself'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      -- BUTTON-ACTS-1: a button that starts an engine's action.
      ('addPopupActionRevision','$.**.kind ? (@ == "engineAction")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      -- LINES-MOVE-1: lines with their hours and held stock on another record.
      ('declareDocumentGeneration','$.**.kind ? (@ == "moveLines")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
      ('addRatePlanVersion','$.**.orWith'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- GOING-OUT-1: what goes out only when it is paid, and who lets it go; and after its booked end.
      ('guardMove','$.**.kind ? (@ == "billsPaid")'),
      ('addBookingSlotTasks','$.**.late'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- BILL-FIRST-1: the same one is never dealt with twice.
      ('guardMove','$.**.kind ? (@ == "noOther")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      -- SCAN-1: the code of the record on a paper, and labels.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "code")'),
      ('addDocumentTemplateRevision','$.**.documentKind ? (@ == "label")'),
      ('declareRecordCodes','$.**.camera'),
      -- and a button that a scan starts.
      ('addPopupActionRevision','$.**.scan'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      -- REPORT-OPENS-1: grouped by the record a paper was raised from.
      ('addReportRevision','$.**.raised'),
      ('addReportRevision','$.**.booked'),
      ('addMeasureRevision','$.**.raised'),
      ('addMeasureRevision','$.**.booked'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
      ('addDerivedValue','$.**.savedRecords'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above'),
      -- BILL-FIRST-1: a step that posts a record which is there; a day copied into a new one.
      ('addLinkedStep','$.**.posts'),
      ('addLinkedStep','$.**.kind ? (@ == "field")'),
      -- RENT-STOPS-1: that it was collected, both moments put right, and a record that follows the stop.
      ('addBookingSlotTasks','$.**.moments'),
      ('declareFollower','$.**.stopOf'),
      -- FACTS-OF-DATES-1: months, weeks and days between two dates; a condition on a link.
      ('addDerivedValue','$.**.kind ? (@ == "booking")'),
      ('addDerivedValue','$.**.kind ? (@ == "calendarCount")'),
      ('addValidation','$.**.whenThen'),
      -- FORMULAS-1: a formula that works with texts, days and yes or no, and a rule with a formula.
      ('addDerivedValue','$.**.kind ? (@ == "call")'),
      ('addDerivedValue','$.**.kind ? (@ == "choose")'),
      ('addDerivedValue','$.**.kind ? (@ == "test")'),
      ('addDerivedValue','$.**.kind ? (@ == "textLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "dateLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "yesNoLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "not")'),
      ('addDerivedValue','$.**.kind ? (@ == "yes")'),
      ('addDerivedValue','$.**.as'),
      ('addDerivedValue','$.**.gives'),
      ('addDerivedValue','$.**.emptyIs'),
      ('addDerivedValue','$.**.rounding ? (@ == "awayFromZero")'),
      ('addDerivedValue','$.**.rounding ? (@ == "towardZero")'),
      ('addValidation','$.**.expression'),
      ('guardMove','$.**.kind ? (@ == "whenThen")'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "condition")'),
      -- LINES-FOLLOW-1: held and taken stock that follows a changed line; an item chosen later.
      ('extendLifecycle','$.**.linesFollow'),
      ('extendLifecycle','$.**.itemLater'),
      -- STAGE-BILLS-1: an agreed total, what waits, a difference and a deposit that follows.
      ('declareDocumentGeneration','$.**.kind ? (@ == "rules")'),
      -- SMART-LIST-1: a view that compares days, numbers and amounts, a list of its own over an
      -- engine's rows, a changed or taken off view, what is added up, and what a change takes over.
      ('saveListView','$.**.conditions'),
      ('saveListView','$.**.listLabel'),
      ('saveListView','$.**.view'),
      ('saveListView','$.**.off'),
      ('saveListView','$.**.totals'),
      ('saveListView','$.**.written'),
      ('arrangeLayout','$.**.written'),
      -- BOOKS-REPORT-1: a report on what an engine lists.
      ('addReportRevision','$.**.sourceId'),
      -- TICK-ACT-1: a button over the ticked rows of a list.
      ('addPopupActionRevision','$.**.kind ? (@ == "tickedRows")'),
      -- RECORD-PARTS-1: what an engine knows of a record, placed on its page.
      ('addLayoutRevision','$.**.kind ? (@ == "arrangeParts")'),
      ('addLayoutRevision','$.**.kind ? (@ == "placePart")'),
      ('addLayoutRevision','$.**.kind ? (@ == "removePart")'),
      -- IMPORT-BOOKS-1: an import whose rows run a step.
      ('declareFileImport','$.**.step'),
      ('declareBudget','$.**.step'),
      ('declareOpenItemCarryIn','$.**.step'),
      -- BILL-FIRST-1: how many days back stock may be dated.
      ('declareFarDates','$.**.of ? (@ == "stockBack")'),
      -- BANK-MATCH-1: an action that waits until the bank shows the money of its record.
      ('guardMove','$.**.kind ? (@ == "bankMatched")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- And inside a set, which asks this one and not the list above: the last text (0416 and 0419) with the two
-- parts of the bank; anything else stops here. `onNoForm` in staff-review-kinds.ts holds the same.
DO $$ DECLARE said text; was constant text:='    -- LINK-DAYS-1: a customer link that stays open for days.'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_part_waits(uuid,uuid,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'BANK-MATCH-1: staff_part_waits is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,$b$    -- BANK-MATCH-1: nor what is booked with nobody asked, or waits until the bank showed its money.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareMatching").**.byItself')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "bankMatched")')
$b$||was); END $$;

REVOKE ALL ON FUNCTION north_star_internal.bank_made_here(uuid,uuid), north_star_internal.bank_match_mirror(uuid), north_star_internal.bank_shown(uuid,uuid),
  north_star_internal.bank_match_happened(), north_star_internal.bank_record_matched(uuid,text,uuid), platform.bank_match_lookup(uuid,uuid,bigint,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bank_match_lookup(uuid,uuid,bigint,jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.bank_record_matched(uuid,text,uuid) TO north_star_module_runtime;
