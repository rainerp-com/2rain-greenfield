-- BANK-MATCH-1, slice 2: a line finds what it stands for, also among papers nobody booked a
-- payment for yet. The finder and the proof are fixed code of the engine
-- (find-parts.ts and match-rule.ts of the canonical model); here stands what the books must hold.
--   * One press may make a payment for each party and use it on its papers, book the
--     difference and match all of it, or nothing. That is several entries in one
--     transaction: a customer's payment and a bank difference become classes of the plan of
--     0272, each proven from stored rows, and their undos classes of 0273.
--   * bank_match_proofs: beside a match, what it was made from (the line as read, what was
--     found, the rule) and the payments the press itself made, which its undo takes back.
--   * Booking by itself is the same act in a run of the AI (0408), as the signed-in person the
--     run belongs to, with their rights and never wider. It is refused unless that run is open,
--     theirs and of this company, and the design of the company says so for that amount. A robot
--     (0245) never does it. NOTHING STARTS IT: no kind of work is registered.
-- Lock order: the parties; the papers; then as in 0427 the company, the account's lines and the
-- reconciliation (bank_match_hold); the plan; the entries; the receipt keys; the totals. The
-- parties stand first because whoever issues, voids or settles a paper takes them first and
-- the company after them. A match without papers begins at the company, as before.
--
-- For the owner's list. New to `north_star_runtime`: platform.bank_match_hold (locks, tells
-- nothing) and platform.bank_match_undo_plan (locks for an undo; it gives no right, each undo
-- still needs its own yes). One table no login reaches. No permission.

CREATE TABLE platform.bank_match_proofs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  match_set uuid NOT NULL,
  -- Done in a run of the AI and with no press of a person; the proof names the run.
  by_itself boolean NOT NULL,
  -- The entries of the payments that were made with it.
  payments uuid[] NOT NULL,
  proof jsonb NOT NULL CHECK (jsonb_typeof(proof) = 'object' AND by_itself = (proof ? 'run')),
  PRIMARY KEY (tenant_id, environment_id, match_set),
  FOREIGN KEY (tenant_id, environment_id, match_set) REFERENCES platform.bank_match_sets
);
CREATE TRIGGER bank_match_proofs_frozen BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.bank_match_proofs FOR EACH STATEMENT
  EXECUTE FUNCTION north_star_internal.bank_rows_frozen();
REVOKE ALL ON platform.bank_match_proofs FROM PUBLIC, north_star_runtime;
ALTER TABLE platform.bank_match_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.bank_match_proofs FORCE ROW LEVEL SECURITY;

-- One entry of a difference against the plan of its transaction. Written: two lines, under a
-- yes for a match that was used up here; that its match stands and names it is asked at commit
-- (0427). Taken back: the whole opposite of the one entry the plan names and a match still has.
CREATE FUNCTION north_star_internal.bank_difference_planned(plan north_star_internal.ledger_entry_plans, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce($2 = 'manual' AND $5 IS NULL AND jsonb_array_length($3) = 2 AND CASE $4->>'reasonCode'
      WHEN 'bank.difference' THEN cardinality(($1).mirrors) = 0 AND EXISTS (SELECT FROM platform.ledger_approval_grants g
        WHERE (g.tenant_id, g.environment_id, g.invocation_id, g.capability_id)
          = (($1).tenant_id, ($1).environment_id, ($4->>'operationReceiptId')::uuid, 'northstar.ledger:capability.bank_match'))
      WHEN 'bank.differenceUndo' THEN EXISTS (SELECT FROM platform.bank_match_sets q
        WHERE (q.tenant_id, q.environment_id, q.company_id) = (($1).tenant_id, ($1).environment_id, ($1).company_id)
          AND q.difference_entry = ANY (($1).mirrors) AND q.undone_at IS NULL
          AND NOT EXISTS ((SELECT l->>'accountId', l->>'side', (l->>'amount')::bigint FROM jsonb_array_elements($3) l)
            EXCEPT (SELECT j.account_id::text, CASE j.side WHEN 'D' THEN 'C' ELSE 'D' END, j.amount FROM platform.ledger_lines j
              WHERE (j.tenant_id, j.environment_id, j.entry_id) = (q.tenant_id, q.environment_id, q.difference_entry))))
      ELSE false END, false) $$;

-- 0407's text and two more kinds of entry: a customer's payment, a bank difference.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN cardinality(s.mirrors) > 0
    THEN s.company_id = company AND (north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
      OR north_star_internal.bank_difference_planned(s, kind, lines, provenance, original))
    ELSE (s.company_id = company AND north_star_internal.bank_difference_planned(s, kind, lines, provenance, original)) OR coalesce(kind = 'posting' AND (original IS NULL OR provenance->>'reasonCode' = 'stock.shipmentMirror')
      AND s.company_id = company
      AND CASE
        -- DROP-SHIP-1: an arrival beside the slip that takes the same goods to the customer; and
        -- the undo of both: the slip put back, the goods sent back. Each item its movements name.
        WHEN provenance->>'reasonCode' IN ('stock.receipt', 'stock.shipmentPartReturn', 'stock.shipmentMirror', 'stock.supplierReturn')
          THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND (SELECT bool_and(m.item_id = ANY (s.items) AND (m.effect, m.quantity_delta > 0) IN (VALUES
              ('receive', provenance->>'reasonCode' = 'stock.receipt'),
              ('return', provenance->>'reasonCode' IN ('stock.shipmentPartReturn', 'stock.shipmentMirror')))
              AND (m.effect = 'receive') = (provenance->>'reasonCode' IN ('stock.receipt', 'stock.supplierReturn')))
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)) IS TRUE
        ELSE CASE provenance->>'reasonCode'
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
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.cash' AND l->>'side' = 'C'))
          -- BANK-MATCH-1: a customer's payment is its other side: money in, into the bank or not yet
          -- banked, against what customers owe, and nothing else. Its locks are the same.
          OR (jsonb_array_length(lines) = 2
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'side' = 'D'
              AND l->>'roleId' IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds'))
            AND EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'C'))
          -- BILL-FIRST-1: a supplier's bill whose goods came in in this very transaction: its claim
          -- names their movements, and every one was written here, of an item the plan holds. What it
          -- clears then belongs to nobody else, so nothing is waited for behind the books.
          OR EXISTS (SELECT FROM platform.bill_clearing_claims c
            WHERE (c.tenant_id, c.environment_id, c.company_id, c.entity_id, c.record_id, c.reason_code, c.claimed_xact) =
              (s.tenant_id, s.environment_id, s.company_id, provenance->>'sourceTypeId', (provenance->>'recordId')::uuid,
                'openItem.issue', s.planned_xact)
              AND cardinality(c.movements) > 0
              AND NOT EXISTS (SELECT FROM unnest(c.movements) named(id) LEFT JOIN platform.inventory_movement_facts m
                ON (m.tenant_id, m.environment_id, m.company_id, m.movement_id) = (s.tenant_id, s.environment_id, s.company_id, named.id)
                WHERE (m.effect = 'receive' AND m.quantity_delta > 0 AND m.item_id = ANY (s.items)
                  AND m.xmin = pg_current_xact_id()::xid) IS NOT TRUE)))
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;

-- 0273's text: the undo of a difference is known by its match.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_mirrors_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE posted integer; days date[]; BEGIN
  SELECT count(v.entry_id), array_agg(DISTINCT v.accounting_date) INTO posted, days FROM platform.ledger_entries x
    LEFT JOIN platform.stock_accounting_outcomes o ON x.reason_code NOT IN ('openItem.issue', 'bank.difference')
      AND (o.tenant_id, o.environment_id, o.company_id, o.mirror_of) = (x.tenant_id, x.environment_id, x.company_id, x.record_id)
    LEFT JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.company_id) = (x.tenant_id, x.environment_id, x.company_id)
      AND CASE x.reason_code WHEN 'openItem.issue' THEN (v.source_type_id, v.record_id, v.entry_kind, v.reason_code)
        = (x.source_type_id, x.record_id, 'posting', 'openItem.void')
        -- BANK-MATCH-1: the undo of a difference is the one its match names.
        WHEN 'bank.difference' THEN v.entry_id = (SELECT q.undo_entry FROM platform.bank_match_sets q
          WHERE (q.tenant_id, q.environment_id, q.difference_entry) = (x.tenant_id, x.environment_id, x.entry_id))
        ELSE v.entry_id = o.entry_id END
    WHERE (x.tenant_id, x.environment_id) = (NEW.tenant_id, NEW.environment_id) AND x.entry_id = ANY (NEW.mirrors);
  IF posted <> cardinality(NEW.mirrors) THEN RAISE EXCEPTION 'ledger.planMirrorMissing'; END IF;
  -- The press may pass midnight between its first lock and its last entry, but its entries share one day.
  IF cardinality(days) <> 1 OR days[1] NOT IN (north_star_internal.ledger_business_day(NEW.company_id, NEW.began_at),
      north_star_internal.ledger_business_day(NEW.company_id, clock_timestamp())) THEN
    RAISE EXCEPTION 'ledger.mirrorDay: %', array_to_string(days, ', '); END IF;
  RETURN NULL; END $$;

-- Takes, before anything of the press is written, what a match holds: the company, the lines of the
-- account and the reconciliations of what is matched. Names a line, or a match to undo.
CREATE FUNCTION platform.bank_match_hold(company uuid, released uuid, pinned_fence bigint, line uuid, matched uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); account uuid; master text; BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- As the first record of the press will take it: taken shared now and so later, two presses
  -- would each hold a share and wait for the other.
  SELECT v->>'physicalTableName' INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v
    WHERE v ? 'legalEntityMaster';
  EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) FOR NO KEY UPDATE) c', master)
    USING t, e, company;
  IF north_star_internal.ledger_company_live(company, false) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT x.account_id INTO account FROM platform.bank_lines x WHERE (x.tenant_id, x.environment_id, x.company_id, x.line_id) = (t, e, company, line);
  IF account IS NULL THEN
    SELECT x.account_id INTO account FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.match_set) = (t, e, company, matched); END IF;
  IF account IS NULL THEN RAISE EXCEPTION 'bank.lineUnavailable'; END IF;
  PERFORM north_star_internal.bank_account_lock(company, account, false);
  PERFORM FROM platform.bank_reconciliations x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
      AND x.reconciliation_id IN (SELECT h.reconciliation_id FROM platform.bank_statement_lines h
        WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.held AND (h.line_id = line OR h.line_id IN (
          SELECT m.line_id FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, matched))))
    ORDER BY x.reconciliation_id FOR UPDATE; END $$;

-- The plan of 0273 for one match that takes entries back: its difference and the payments that
-- came with it, never another entry. With fewer than two there is no plan, as there. The caller
-- holds the parties and the records already; what it forgot is asked for and never waited for.
CREATE FUNCTION platform.bank_match_undo_plan(company uuid, matched uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  s platform.bank_match_sets; originals uuid[]; series text; closed date; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO s FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.match_set) = (t, e, company, matched);
  IF NOT FOUND OR s.undone_at IS NOT NULL THEN RAISE EXCEPTION 'bank.matchUndone'; END IF;
  SELECT array_agg(x.entry_id ORDER BY x.entry_id) INTO originals FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND NOT north_star_internal.ledger_mirror_stored(x)
      AND (x.entry_id = s.difference_entry OR x.entry_id IN (SELECT unnest(f.payments) FROM platform.bank_match_proofs f
        WHERE (f.tenant_id, f.environment_id, f.match_set) = (t, e, matched)));
  IF coalesce(cardinality(originals), 0) < 2 THEN RETURN; END IF;
  IF EXISTS (SELECT FROM north_star_internal.ledger_entry_plans p WHERE (p.tenant_id, p.environment_id, p.planned_xact) = (t, e, pg_current_xact_id()))
     OR coalesce(current_setting('north_star.ledger_entry_written', true), '') <> ''
     OR EXISTS (SELECT FROM platform.ledger_entry_counters n WHERE (n.tenant_id, n.environment_id) = (t, e)
        AND n.last_number > 0 AND n.xmin = pg_current_xact_id()::xid) THEN RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  FOR series IN SELECT DISTINCT 'northstar.openitem:number:' || t || ':' || e || ':' || company || ':' || n.sequence_id
      FROM platform.open_item_issued_numbers n JOIN platform.ledger_entries x
        ON (x.tenant_id, x.environment_id, x.company_id, x.record_id) = (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id)
      WHERE (n.tenant_id, n.environment_id, n.legal_entity_id) = (t, e, company) AND x.entry_id = ANY (originals) ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(series, 0)); END LOOP;
  PERFORM FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (originals)
    ORDER BY x.entry_id FOR NO KEY UPDATE;
  SELECT c.closed_through INTO closed FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE;
  IF closed >= north_star_internal.ledger_business_day(company, clock_timestamp()) THEN RAISE EXCEPTION 'ledger.closedBooks: %', closed; END IF;
  INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences, mirrors)
    VALUES (t, e, company, '{}', '{}', originals); END $$;

-- 0427's text: a payment of this press by its record, the proof, and what the AI does by itself.
CREATE OR REPLACE FUNCTION north_star_internal.bank_match_parts(released uuid, company uuid, args jsonb, ticked boolean, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  parts jsonb := args->'parts'; l platform.bank_lines; made platform.bank_match_sets; held integer; payments uuid[]; itself boolean; rule jsonb; BEGIN
  IF args - ARRAY['act','parts','proof'] <> '{}' OR coalesce(jsonb_typeof(args->'proof'), 'object') NOT IN ('object', 'null')
     OR octet_length((args->'proof')::text) > 20000 OR jsonb_typeof(parts) IS DISTINCT FROM 'array' OR jsonb_array_length(parts) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- A payment this very press made is named by its record; its entry was written here.
  IF EXISTS (SELECT FROM jsonb_array_elements(parts) p WHERE p ? 'made' AND (p - ARRAY['lineId','made','amount'] <> '{}'
      OR north_star_internal.bank_uuid(p->'made') IS NULL)) THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT coalesce(array_agg(DISTINCT x.entry_id), '{}') INTO payments FROM jsonb_array_elements(parts) p JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.company_id, x.record_id::text, x.reason_code, x.entry_kind) = (t, e, company, p->>'made', 'openItem.issue', 'posting')
    WHERE x.xmin = pg_current_xact_id()::xid;
  IF cardinality(payments) <> (SELECT count(DISTINCT p->>'made') FROM jsonb_array_elements(parts) p WHERE p ? 'made') THEN
    RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
  SELECT jsonb_agg(CASE WHEN p ? 'made' THEN p - 'made' || (SELECT jsonb_build_object('entryId', j.entry_id, 'lineNumber', min(j.line_number))
        FROM platform.ledger_lines j JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
        JOIN platform.bank_lines b ON (b.tenant_id, b.environment_id, b.line_id::text) = (t, e, p->>'lineId') AND b.account_id = j.account_id
        WHERE (j.tenant_id, j.environment_id) = (t, e) AND j.entry_id = ANY (payments) AND x.record_id::text = p->>'made' GROUP BY j.entry_id) ELSE p END ORDER BY n)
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

-- 0427's text, and what the finder asks: what each entry is of, the other open lines, what was
-- chosen for such words before, whether a payment can be made into this account.
CREATE OR REPLACE FUNCTION platform.bank_match_lookup(company uuid, released uuid, pinned_fence bigint, arguments jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  l platform.bank_lines; s platform.bank_match_sets; k platform.bank_reconciliations; rule jsonb; after integer; told jsonb; BEGIN
  IF NOT north_star_internal.bank_lines_may(company, released, pinned_fence) THEN RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF arguments ? 'matchSet' THEN
    SELECT * INTO s FROM platform.bank_match_sets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.match_set::text) = (t, e, company, arguments->>'matchSet');
    IF NOT FOUND THEN RETURN jsonb_build_object('refused', 'bank.matchUnavailable'); END IF;
    RETURN jsonb_build_object('undone', s.undone_at IS NOT NULL,
      -- The payments that came with it, which go with it.
      'payments', (SELECT coalesce(jsonb_agg(jsonb_build_object('entityId', x.source_type_id, 'recordId', x.record_id) ORDER BY x.entry_id), '[]')
        FROM platform.bank_match_proofs f JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id) = (f.tenant_id, f.environment_id) AND x.entry_id = ANY (f.payments)
        WHERE (f.tenant_id, f.environment_id, f.match_set) = (t, e, s.match_set)), 'currency', s.currency_code, 'difference', s.difference::text,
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
  WITH open AS (SELECT j.entry_id, j.line_number, x.entry_number, x.source_type_id, x.record_id, x.accounting_date AS day,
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
        'of', north_star_internal.bank_entry_reference(company, r.entry_id), 'entityId', r.source_type_id, 'recordId', r.record_id) ORDER BY r.nth), '[]') FROM ranked r WHERE r.nth <= 300)) INTO told;
  RETURN told || jsonb_build_object(
    'accountId', l.account_id, 'rule', coalesce(rule, '{}') - 'account',
    'cash', EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id, a.kind_role_id)
      = (t, e, company, l.account_id, 'northstar.ledger:role.cash') AND a.active),
    -- Other lines that could be meant by the same money: whatever takes an open amount from this one.
    'others', (SELECT coalesce(jsonb_agg(jsonb_build_object('amount', o.left_of::text, 'day', to_char(o.day, 'YYYY-MM-DD')) ORDER BY o.day, o.line_id), '[]') FROM (
      SELECT b.line_id, b.day, b.amount - coalesce(v.matched, 0) AS left_of FROM platform.bank_lines b
        LEFT JOIN platform.bank_line_totals v ON (v.tenant_id, v.environment_id, v.line_id) = (b.tenant_id, b.environment_id, b.line_id)
        WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code) = (t, e, company, l.account_id, l.currency_code) AND b.live
          AND b.line_id <> l.line_id AND sign(b.amount) = sign(l.amount) AND b.amount <> coalesce(v.matched, 0)) o),
    -- What lines with the same words were matched with before, latest first; a figure in them tells nothing.
    'before', (SELECT coalesce(jsonb_agg(jsonb_build_object('entityId', q.source_type_id, 'recordId', q.record_id)), '[]') FROM (
      SELECT x.source_type_id, x.record_id FROM platform.bank_lines b
        JOIN platform.bank_reconciliation_matches m ON (m.tenant_id, m.environment_id, m.line_id) = (b.tenant_id, b.environment_id, b.line_id) AND m.live
        JOIN platform.bank_match_sets z ON (z.tenant_id, z.environment_id, z.match_set) = (m.tenant_id, m.environment_id, m.match_set)
        JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id) AND x.record_id IS NOT NULL
        WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (t, e, company, l.account_id) AND b.live AND b.line_id <> l.line_id
          AND lower(btrim(regexp_replace(b.words, '[0-9[:space:][:punct:]]+', ' ', 'g'))) = lower(btrim(regexp_replace(l.words, '[0-9[:space:][:punct:]]+', ' ', 'g')))
        ORDER BY z.recorded_at DESC, x.entry_id LIMIT 20) q),
    'day', to_char(l.day, 'YYYY-MM-DD'), 'words', l.words, 'amount', l.amount::text, 'left', north_star_internal.bank_line_left(l.line_id)::text,
    'currency', l.currency_code, 'minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = l.currency_code),
    'account', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, l.account_id)),
    'finished', k.state IS NOT DISTINCT FROM 'completed',
    'most', north_star_internal.bank_match_most(rule, l.currency_code)::text,
    -- By the tick of who prepares the month none is booked: the act asks the same.
    'mayDiffer', NOT north_star_internal.role_press_only('prepareMonth', company, 'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank'),
    'differenceAccount', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code)
      = (t, e, company, rule#>>'{difference,account}'))); END $$;

-- 0407's text: booking by itself stays closed to a member of staff who signs in, until the owner
-- opens it. STAFF_PARTS_CLOSED in staff-review-kinds.ts holds the same.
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
      ('declareFarDates','$.**.of ? (@ == "stockBack")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

REVOKE ALL ON FUNCTION north_star_internal.bank_difference_planned(north_star_internal.ledger_entry_plans,text,jsonb,jsonb,uuid),
  platform.bank_match_hold(uuid,uuid,bigint,uuid,uuid), platform.bank_match_undo_plan(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bank_match_hold(uuid,uuid,bigint,uuid,uuid), platform.bank_match_undo_plan(uuid,uuid) TO north_star_runtime;
