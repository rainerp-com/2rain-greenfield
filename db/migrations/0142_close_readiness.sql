-- CLOSE-2 (GL-CLOSE-FX design section 6, design-read amendment 7; CLOSE-1 review
-- items 7, 12 and 14 as ruled): the readiness checklist of the books close.
--
-- THE BLOCK (generic; Books is its first user). A command (a gate, named by
-- its capability ID) has declared checks and person items:
--   readiness_checks         one row per declared check of a gate, written only
--                            by migrations: the engine that owns it, its label,
--                            its reader (a function of (scope, release, from,
--                            through) answering {status, count, exceptions,
--                            detail}), its mode and when it runs.
--   readiness_item_versions  person items (free text, tick, note) per gate,
--                            scope and period; append-only versions, so every
--                            change is kept with who made it.
-- Mode: `required` refuses by the check's own name while it fails;
-- `acknowledgeable` refuses until the person acknowledged the exact set of
-- exceptions of every failing acknowledgeable check (one sha256 digest, D11);
-- `shown` never refuses. An unknown answer of a required or acknowledgeable
-- check is never acknowledgeable. A ticked person item is evidence, never a
-- waiver of a declared check: the block never reads items to decide.
-- Timing: a `locked` check runs after the gate holds its lock (a fact a
-- writer could commit while the gate waits); a `snapshot` check is an
-- invariant every committed state keeps (a tie-out), run before the lock so a
-- scan of the whole history never holds writers.
--
-- BOOKS (the first user). Close keeps CLOSE-1's own checks (coverage, the
-- projection, due reversals) and runs the gate's registered checks:
--   heldPostings      stock receipts whose journal is held, dated on or before
--                     the close date; INV-BOOKS-RECEIVE's tables, read by name:
--                     absent, there are none; acknowledgeable, locked
--   receivablesTieOut customer control lines = issued receivable items' open
--                     balances, per currency; acknowledgeable, snapshot
--   payablesTieOut    the same for supplier items and the payables control
-- Paging (CLOSE-1 review 14): coverage is read page by page (up to 1000
-- missing documents acknowledged, each kept on the audit row); the projection
-- check scans the whole window before the lock without a cap, and after the
-- lock rechecks only what entries numbered after that scan touched, capped.
-- The close review reads all of it, the checklist items and the audit rows
-- with reopen reasons (review 12), under the journal read grant.

-- The block: declared checks.
CREATE TABLE platform.readiness_checks (
  gate_id text NOT NULL CHECK (gate_id ~ '^northstar\.[a-z][a-z0-9_]*:capability\.[a-z][a-z0-9_]*$'),
  check_key text NOT NULL CHECK (check_key ~ '^[a-z][A-Za-z0-9]*$'),
  owner_engine text NOT NULL CHECK (owner_engine ~ '^northstar\.[a-z][a-z0-9_]*$'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  order_key integer NOT NULL CHECK (order_key > 0),
  mode text NOT NULL CHECK (mode IN ('required','acknowledgeable','shown')),
  timing text NOT NULL CHECK (timing IN ('locked','snapshot')),
  refusal text NOT NULL CHECK (refusal ~ '^[a-z]+\.[a-z][A-Za-z0-9]*$'),
  reader regprocedure NOT NULL,
  PRIMARY KEY (gate_id, check_key),
  UNIQUE (gate_id, order_key)
);
REVOKE ALL ON platform.readiness_checks FROM PUBLIC;

-- The block: person items, one row per version.
CREATE TABLE platform.readiness_item_versions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  item_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  gate_id text NOT NULL CHECK (gate_id ~ '^northstar\.[a-z][a-z0-9_]*:capability\.[a-z][a-z0-9_]*$'),
  scope_id uuid NOT NULL,
  through date NOT NULL CHECK (isfinite(through)),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 200 AND btrim(label) <> ''),
  done boolean NOT NULL,
  withdrawn boolean NOT NULL,
  note text CHECK (note IS NULL OR (char_length(note) BETWEEN 1 AND 1000 AND btrim(note) <> '')),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, item_id, version),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE INDEX readiness_item_versions_scope ON platform.readiness_item_versions
  (tenant_id, environment_id, gate_id, scope_id, through);
CREATE FUNCTION north_star_internal.readiness_items_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'readiness.appendOnly'; END $$;
CREATE TRIGGER readiness_item_versions_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.readiness_item_versions FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.readiness_items_append_only();
REVOKE ALL ON platform.readiness_item_versions FROM PUBLIC;
ALTER TABLE platform.readiness_item_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.readiness_item_versions FORCE ROW LEVEL SECURITY;

-- Every declared check of a gate (or those of one timing), in order, each
-- through its reader. A reader's answer that is not exactly the contract is
-- `unknown`, never a pass.
CREATE FUNCTION north_star_internal.readiness_evaluate(gate text, scope uuid, released uuid, from_day date,
  through date, phase text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c record; answer jsonb; status text; n bigint; listed integer; checks jsonb := '[]'; BEGIN
  FOR c IN SELECT * FROM platform.readiness_checks r WHERE r.gate_id = gate AND (phase IS NULL OR r.timing = phase)
      ORDER BY r.order_key LOOP
    EXECUTE format('SELECT %s($1,$2,$3,$4)', c.reader::regproc) INTO answer USING scope, released, from_day, through;
    status := 'unknown'; n := 0; listed := 0;
    IF jsonb_typeof(answer) = 'object' AND answer->>'status' IN ('pass','fail','unknown')
       AND jsonb_typeof(answer->'count') = 'number' AND jsonb_typeof(answer->'exceptions') = 'array'
       AND coalesce(jsonb_typeof(answer->'detail'), 'object') = 'object' THEN
      n := (answer->>'count')::bigint; listed := jsonb_array_length(answer->'exceptions');
      IF (answer->>'status' = 'pass' AND n = 0 AND listed = 0)
         OR (answer->>'status' = 'fail' AND n >= 1 AND n <= 1000 AND listed = n) THEN status := answer->>'status'; END IF; END IF;
    checks := checks || jsonb_build_array(jsonb_build_object('key', c.check_key, 'label', c.label,
      'owner', c.owner_engine, 'order', c.order_key, 'mode', c.mode, 'timing', c.timing, 'refusal', c.refusal,
      'status', status, 'count', CASE WHEN status = 'unknown' THEN NULL ELSE n END,
      'exceptions', CASE WHEN status = 'fail' THEN answer->'exceptions' ELSE '[]'::jsonb END,
      'detail', coalesce(answer->'detail', '{}'::jsonb))); END LOOP;
  RETURN checks; END $$;

-- The exact exception set a person acknowledges: every failing
-- acknowledgeable check's key and exceptions, in check order. Null when none.
CREATE FUNCTION north_star_internal.readiness_digest(gate text, scope uuid, through date, checks jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*) = 0 THEN NULL ELSE encode(sha256(convert_to(jsonb_build_object('gate', gate,
    'scope', scope, 'through', through, 'checks', jsonb_agg(jsonb_build_object('key', c->>'key',
      'exceptions', c->'exceptions') ORDER BY (c->>'order')::integer))::text, 'UTF8')), 'hex') END
  FROM jsonb_array_elements(checks) c WHERE c->>'mode' = 'acknowledgeable' AND c->>'status' = 'fail' $$;

-- The gate's decision: a failing required check refuses by its own name, an
-- unknown one never passes, and failing acknowledgeable checks refuse unless
-- `acknowledged` is exactly their digest. Returns the digest it accepted.
CREATE FUNCTION north_star_internal.readiness_assert(gate text, scope uuid, through date, checks jsonb,
  acknowledged text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c jsonb; digest text; failing integer; BEGIN
  FOR c IN SELECT value FROM jsonb_array_elements(checks) ORDER BY (value->>'order')::integer LOOP
    IF c->>'mode' <> 'shown' AND c->>'status' = 'unknown' THEN
      RAISE EXCEPTION 'readiness.checkUnknown: %', c->>'key'; END IF;
    IF c->>'mode' = 'required' AND c->>'status' = 'fail' THEN
      RAISE EXCEPTION '%: %', c->>'refusal', c->>'count'; END IF; END LOOP;
  digest := north_star_internal.readiness_digest(gate, scope, through, checks);
  IF digest IS DISTINCT FROM nullif(acknowledged, '') THEN
    SELECT count(*) INTO failing FROM jsonb_array_elements(checks) x
      WHERE x->>'mode' = 'acknowledgeable' AND x->>'status' = 'fail';
    RAISE EXCEPTION 'readiness.exceptionsChanged: % failing, digest %', failing, coalesce(digest, 'none'); END IF;
  RETURN digest; END $$;

-- A person item: a new one (expected 0) or the next version of one, never
-- moved to another gate, scope or period, never changed once withdrawn.
CREATE FUNCTION north_star_internal.readiness_item_put(gate text, scope uuid, item uuid, expected integer,
  period date, label text, done boolean, note text, withdrawn boolean, invocation uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  prior platform.readiness_item_versions; BEGIN
  SELECT * INTO prior FROM platform.readiness_item_versions v
    WHERE (v.tenant_id, v.environment_id, v.item_id) = (t, e, item) ORDER BY v.version DESC LIMIT 1 FOR UPDATE;
  IF coalesce(prior.version, 0) <> expected THEN RAISE EXCEPTION 'readiness.itemChanged'; END IF;
  IF prior.item_id IS NOT NULL AND (prior.gate_id, prior.scope_id, prior.through) IS DISTINCT FROM (gate, scope, period)
    THEN RAISE EXCEPTION 'readiness.itemMoved'; END IF;
  IF prior.withdrawn THEN RAISE EXCEPTION 'readiness.itemWithdrawn'; END IF; BEGIN
    INSERT INTO platform.readiness_item_versions (tenant_id, environment_id, item_id, version, gate_id, scope_id, through,
        label, done, withdrawn, note, principal_id, invocation_id)
      VALUES (t, e, item, expected + 1, gate, scope, period, label, done, withdrawn, note,
        nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation);
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'readiness.itemChanged'; END;
  RETURN expected + 1; END $$;

-- The current version of each item of a gate, scope and period (withdrawn
-- included, so the review shows what was withdrawn and by whom).
CREATE FUNCTION north_star_internal.readiness_items(gate text, scope uuid, period date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('item', v.item_id, 'version', v.version, 'label', v.label,
    'done', v.done, 'withdrawn', v.withdrawn, 'note', v.note, 'principal', v.principal_id, 'recordedAt', v.recorded_at)
    ORDER BY first.recorded_at, v.item_id), '[]')
  FROM (SELECT DISTINCT ON (x.item_id) x.* FROM platform.readiness_item_versions x
    WHERE (x.tenant_id, x.environment_id, x.gate_id, x.scope_id, x.through) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), gate, scope, period)
    ORDER BY x.item_id, x.version DESC) v
  JOIN platform.readiness_item_versions first ON (first.tenant_id, first.environment_id, first.item_id, first.version) =
    (v.tenant_id, v.environment_id, v.item_id, 1) $$;

-- BOOKS' CHECKS.

-- Held postings: a stock receipt whose journal was held (books closed or an
-- account unmapped) and not yet released, by the business day of its
-- movements, on or before the close date. INV-BOOKS-RECEIVE's tables by name:
-- until its release table exists there are none; once it exists a renamed
-- column fails the read, and Close with it.
CREATE FUNCTION north_star_internal.ledger_check_held_postings(company uuid, released uuid, from_day date, through date)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  held jsonb := '[]'; n bigint := 0; BEGIN
  IF to_regclass('platform.stock_accounting_releases') IS NOT NULL THEN
    EXECUTE 'SELECT coalesce(jsonb_agg(to_jsonb(h.transaction_id::text) ORDER BY h.transaction_id), ''[]''), count(*)
      FROM (SELECT o.transaction_id FROM platform.stock_accounting_outcomes o
        WHERE (o.tenant_id, o.environment_id, o.company_id) = ($1, $2, $3) AND o.disposition = ''held''
          AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
            WHERE (x.tenant_id, x.environment_id, x.company_id, x.transaction_id) =
                  (o.tenant_id, o.environment_id, o.company_id, o.transaction_id))
          AND (SELECT min(m.business_day) FROM platform.inventory_movement_facts m
            WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
                  (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)) <= $4
        ORDER BY o.transaction_id LIMIT 1001) h'
      INTO held, n USING t, e, company, through; END IF;
  IF n > 1000 THEN RETURN jsonb_build_object('status', 'unknown', 'count', n, 'exceptions', '[]'::jsonb,
    'detail', jsonb_build_object('limit', 1000)); END IF;
  RETURN jsonb_build_object('status', CASE WHEN n = 0 THEN 'pass' ELSE 'fail' END, 'count', n, 'exceptions', held,
    'detail', jsonb_build_object('source', CASE WHEN to_regclass('platform.stock_accounting_releases') IS NULL
      THEN 'absent' ELSE 'stockAccounting' END)); END $$;

-- The subledger tie-out of one direction: per currency, the control lines of
-- the direction's role (receivable: debits less credits; payable: credits less
-- debits) against the open balances of every issued item of that direction
-- whose issue posted (open, partially settled, settled; archived included),
-- signed by its side, in minor units. Both read in ONE statement, one
-- snapshot. A void item and an item whose issue posted nothing are left out:
-- coverage counts those. A declaration the storage plan cannot place, or a
-- balance finer than the currency's minor unit, is unknown.
CREATE FUNCTION north_star_internal.ledger_subledger_tieout(company uuid, released uuid, direction text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; item jsonb; header jsonb; parts text[] := '{}'; rows jsonb; unusable bigint;
  role text := CASE direction WHEN 'receivable' THEN 'northstar.ledger:role.receivable'
    WHEN 'payable' THEN 'northstar.ledger:role.payable' END;
  normal text := CASE direction WHEN 'receivable' THEN 'D' WHEN 'payable' THEN 'C' END; BEGIN
  IF role IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog');
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  IF catalog IS NULL OR storage IS NULL THEN
    RETURN jsonb_build_object('status', 'unknown', 'count', 0, 'exceptions', '[]'::jsonb); END IF;
  FOR item IN SELECT d.item FROM (SELECT op#>'{openItem,item}' AS item, row_number() OVER (
        PARTITION BY op#>>'{openItem,item,entityId}'
        ORDER BY (op#>'{openItem,item}' ? 'posting') DESC, op->>'operationId' COLLATE "C") AS n
      FROM jsonb_array_elements(catalog->'operations') op
      WHERE op#>>'{openItem,bindingVersion}' ~ '^openItem\.(issue|void)/' AND op#>>'{openItem,item,entityId}' IS NOT NULL) d
      WHERE d.n = 1 AND d.item->>'direction' = direction ORDER BY d.item->>'entityId' COLLATE "C" LOOP
    header := NULL;
    SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h
      WHERE h->>'entityId' = item->>'entityId' AND h ? 'legalEntity';
    IF header IS NULL OR item->>'side' NOT IN ('debit','credit') THEN
      RETURN jsonb_build_object('status', 'unknown', 'count', 0, 'exceptions', '[]'::jsonb); END IF;
    parts := parts || format($q$SELECT CASE WHEN h.%1$I::text ~ '^[A-Z]{3}$' THEN h.%1$I::text END AS currency,
        %2$s::numeric * h.%3$I::numeric AS balance
      FROM north_star_module.%4$I h
      JOIN platform.open_item_post_dispositions i ON (i.tenant_id, i.environment_id, i.entity_id, i.record_id, i.reason_code)
        = ($1, $2, %5$L, h.%6$I, 'openItem.issue')
      WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.%7$I = $3 AND i.entry_id IS NOT NULL
        AND h.%8$I::text IN (%9$L, %10$L, %11$L)$q$,
      north_star_internal.ledger_bound_column(header, item->>'currencyFieldId'),
      CASE WHEN (item->>'side' = 'debit') = (direction = 'receivable') THEN '1' ELSE '-1' END,
      north_star_internal.ledger_bound_column(header, item->>'balanceFieldId'),
      header->>'physicalTableName', item->>'entityId', header#>>'{recordIdentity,column}',
      header#>>'{legalEntity,column}', north_star_internal.ledger_bound_column(header, item->>'stateFieldId'),
      item#>>'{states,open}', item#>>'{states,partiallySettled}', item#>>'{states,settled}'); END LOOP;
  EXECUTE format($q$
    WITH items AS (%1$s),
    sub AS (SELECT i.currency, count(*) AS amount,
        sum(i.balance * (10::numeric ^ c.minor_unit)) AS minor,
        bool_or(c.currency_code IS NULL OR i.balance IS NULL) AS unknown_currency
      FROM items i LEFT JOIN platform.ledger_currencies c ON c.currency_code = i.currency GROUP BY i.currency),
    ctl AS (SELECT l.currency_code AS currency, sum(CASE WHEN l.side = %2$L THEN l.amount ELSE -l.amount END) AS minor
      FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.company_id) = ($1, $2, $3) AND l.role_id = %3$L
      GROUP BY l.currency_code),
    joined AS (SELECT coalesce(s.currency, c.currency) AS currency, coalesce(c.minor, 0) AS control,
        coalesce(s.minor, 0) AS subledger, coalesce(s.unknown_currency, false) OR s.currency IS NULL AND s.amount IS NOT NULL
          OR coalesce(s.minor, 0) <> trunc(coalesce(s.minor, 0)) AS unusable
      FROM sub s FULL JOIN ctl c ON c.currency = s.currency)
    SELECT coalesce(jsonb_agg(jsonb_build_array(coalesce(j.currency, ''), j.control::text, trunc(j.subledger)::text)
        ORDER BY coalesce(j.currency, '') COLLATE "C") FILTER (WHERE NOT j.unusable AND j.control <> j.subledger), '[]'),
      count(*) FILTER (WHERE j.unusable)
    FROM joined j$q$,
    CASE WHEN cardinality(parts) = 0 THEN 'SELECT NULL::text AS currency, NULL::numeric AS balance WHERE false'
      ELSE array_to_string(parts, ' UNION ALL ') END, normal, role)
    INTO rows, unusable USING t, e, company;
  IF unusable > 0 THEN RETURN jsonb_build_object('status', 'unknown', 'count', 0, 'exceptions', '[]'::jsonb,
    'detail', jsonb_build_object('direction', direction, 'unusable', unusable)); END IF;
  RETURN jsonb_build_object('status', CASE WHEN jsonb_array_length(rows) = 0 THEN 'pass' ELSE 'fail' END,
    'count', jsonb_array_length(rows), 'exceptions', rows, 'detail', jsonb_build_object('direction', direction,
      'minorUnits', (SELECT jsonb_object_agg(c.currency_code, c.minor_unit) FROM platform.ledger_currencies c))); END $$;

CREATE FUNCTION north_star_internal.ledger_check_receivables(company uuid, released uuid, from_day date, through date)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_subledger_tieout(company, released, 'receivable') $$;
CREATE FUNCTION north_star_internal.ledger_check_payables(company uuid, released uuid, from_day date, through date)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_subledger_tieout(company, released, 'payable') $$;

INSERT INTO platform.readiness_checks (gate_id, check_key, owner_engine, label, order_key, mode, timing, refusal, reader)
VALUES
  ('northstar.ledger:capability.ledger_books_close', 'heldPostings', 'northstar.ledger',
   'No held stock postings dated on or before the close date', 10, 'acknowledgeable', 'locked',
   'ledger.closeHeldPostings', 'north_star_internal.ledger_check_held_postings(uuid,uuid,date,date)'),
  ('northstar.ledger:capability.ledger_books_close', 'receivablesTieOut', 'northstar.ledger',
   'Customer balances equal the receivables control account', 20, 'acknowledgeable', 'snapshot',
   'ledger.closeSubledgerDiffers', 'north_star_internal.ledger_check_receivables(uuid,uuid,date,date)'),
  ('northstar.ledger:capability.ledger_books_close', 'payablesTieOut', 'northstar.ledger',
   'Supplier balances equal the payables control account', 30, 'acknowledgeable', 'snapshot',
   'ledger.closeSubledgerDiffers', 'north_star_internal.ledger_check_payables(uuid,uuid,date,date)');

-- The projection check (balances = lines per account, currency and month) of
-- the months a close spans. `after_number` null: the whole window, no cap.
-- Set: only the (account, currency, month) keys that entries numbered after
-- it touched, capped at 50000 lines (refuses rather than waits).
CREATE FUNCTION north_star_internal.ledger_close_projection(company uuid, from_day date, day date, after_number bigint)
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  first_month date := from_day - (extract(day FROM from_day)::integer - 1); last_month date := day - (extract(day FROM day)::integer - 1);
  scanned bigint; BEGIN
  IF after_number IS NOT NULL THEN
    SELECT count(*) INTO scanned FROM (WITH touched AS (SELECT DISTINCT l.account_id, l.currency_code,
          (x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1)) AS month
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.entry_number > after_number
          AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month')
      SELECT FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
        JOIN touched k ON (k.account_id, k.currency_code, k.month) =
          (l.account_id, l.currency_code, (x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1)))
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
          AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month'
        LIMIT 50001) capped;
    IF scanned > 50000 THEN RETURN 'tooLarge'; END IF; END IF;
  IF EXISTS (WITH touched AS (SELECT DISTINCT l.account_id, l.currency_code,
          (x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1)) AS month
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.entry_number > after_number
          AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month')
      SELECT FROM (SELECT l.account_id, l.currency_code, (x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1)) AS month,
          sum(l.amount) FILTER (WHERE l.side = 'D') AS debits, sum(l.amount) FILTER (WHERE l.side = 'C') AS credits
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
          AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month'
          AND (after_number IS NULL OR (l.account_id, l.currency_code, (x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1)))
            IN (SELECT k.account_id, k.currency_code, k.month FROM touched k))
        GROUP BY 1, 2, 3) s
      FULL JOIN (SELECT b.account_id, b.currency_code, b.accounting_month AS month, b.debit_total, b.credit_total
        FROM platform.ledger_balances b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)
          AND b.accounting_month BETWEEN first_month AND last_month
          AND (after_number IS NULL OR (b.account_id, b.currency_code, b.accounting_month)
            IN (SELECT k.account_id, k.currency_code, k.month FROM touched k))) p
        USING (account_id, currency_code, month)
      WHERE (coalesce(s.debits, 0), coalesce(s.credits, 0)) IS DISTINCT FROM
            (coalesce(p.debit_total, 0), coalesce(p.credit_total, 0))) THEN RETURN 'mismatch'; END IF;
  RETURN 'ok'; END $$;

-- What a close through `day` would find (CLOSE-1's checks, paged). Coverage
-- is read page by page from the window after the stored date: up to 1000
-- missing documents are listed and bound; more is `tooMany`; a page that
-- disagrees with the first page's count, or lists fewer than it counts, is
-- unknown. The projection is ledger_close_projection with `after_number`.
DROP FUNCTION north_star_internal.ledger_close_findings(uuid, uuid, bigint, text, date, date, date);
CREATE FUNCTION north_star_internal.ledger_close_findings(company uuid, released uuid, pinned_fence bigint,
  epoch text, prior date, books date, day date, after_number bigint) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  from_day date := least(coalesce(prior + 1, books), day); coverage jsonb; known boolean := true;
  exceptions jsonb := '[]'; missing bigint; counted bigint; seek jsonb := NULL; listed jsonb;
  projection text; due bigint := 0; BEGIN
  LOOP
    coverage := NULL; BEGIN
      coverage := platform.ledger_posting_coverage(company, released, pinned_fence, epoch, from_day, day, seek, 50);
    EXCEPTION WHEN undefined_function THEN coverage := NULL; END;
    IF NOT coalesce(jsonb_typeof(coverage) = 'object' AND coverage->>'kind' = 'coverage'
        AND jsonb_typeof(coverage->'missing') = 'array' AND jsonb_typeof(coverage->'rows') = 'array', false) THEN
      known := false; EXIT; END IF;
    SELECT coalesce(sum((m->>'count')::bigint), 0) INTO counted FROM jsonb_array_elements(coverage->'missing') m;
    IF missing IS NULL THEN missing := counted; ELSIF counted <> missing THEN known := false; EXIT; END IF;
    IF missing > 1000 THEN EXIT; END IF;
    SELECT coalesce(jsonb_agg(r->'seek' ORDER BY n), '[]') INTO listed
      FROM jsonb_array_elements(coverage->'rows') WITH ORDINALITY AS x(r, n) WHERE n <= 50;
    exceptions := exceptions || listed;
    IF jsonb_array_length(coverage->'rows') <= 50 OR jsonb_array_length(listed) = 0
       OR jsonb_array_length(exceptions) >= missing THEN EXIT; END IF;
    seek := listed->(jsonb_array_length(listed) - 1); END LOOP;
  -- Every missing document is listed and bound, or the set is not known.
  known := known AND (missing > 1000 OR missing = jsonb_array_length(exceptions));
  IF to_regclass('platform.ledger_scheduled_reversals') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id, r.environment_id, r.company_id) = ($1, $2, $3) AND r.state <> ''posted'' AND r.reverse_on <= $4'
      INTO due USING t, e, company, day; END IF;
  projection := north_star_internal.ledger_close_projection(company, from_day, day, after_number);
  RETURN jsonb_build_object('from', from_day, 'through', day,
    'coverage', CASE WHEN NOT known THEN 'unknown' WHEN missing > 1000 THEN 'tooMany' ELSE 'known' END,
    'exceptionCount', CASE WHEN known THEN missing END,
    'exceptions', CASE WHEN known AND missing <= 1000 THEN exceptions END,
    'digest', CASE WHEN known AND missing BETWEEN 1 AND 1000 THEN
      encode(sha256(convert_to(jsonb_build_object('company', company, 'from', from_day, 'through', day,
        'exceptions', exceptions)::text, 'UTF8')), 'hex') END,
    'projection', projection, 'reversalsDue', due); END $$;

-- The registered checks' exceptions acknowledged at a close, kept on its row.
ALTER TABLE platform.boundary_lock_events
  ADD COLUMN checks_digest text CHECK (checks_digest ~ '^[0-9a-f]{64}$'),
  ADD COLUMN check_exceptions jsonb NOT NULL DEFAULT '[]',
  ADD CONSTRAINT boundary_lock_events_checks_kept CHECK (jsonb_typeof(check_exceptions) = 'array'
    AND (checks_digest IS NULL) = (jsonb_array_length(check_exceptions) = 0));

-- The direction of a move (CLOSE-1), restated unchanged beside the live Close
-- so one control can remove both of its guards, as CLOSE-1 placed it (review 9).
ALTER TABLE platform.boundary_lock_events DROP CONSTRAINT boundary_lock_events_direction;
ALTER TABLE platform.boundary_lock_events ADD CONSTRAINT boundary_lock_events_direction CHECK (
    (action = 'close' AND (prior_through IS NULL OR new_through > prior_through) AND reason IS NULL)
    OR (action = 'reopen' AND prior_through IS NOT NULL AND new_through < prior_through AND reason IS NOT NULL
      AND span = 'period'));

-- Close the books through a day (CLOSE-1, replaced). Adds the argument
-- `acknowledgedChecks` (the readiness digest the person reviewed; empty when
-- none), the projection scan before the lock with a capped recheck after it,
-- coverage paged, and the gate's registered checks.
CREATE OR REPLACE FUNCTION platform.ledger_apply_books_close(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; prior date; books date; span text; invocation uuid;
  locked text; stored bigint; today date; cal record; findings jsonb; counter bigint; number bigint;
  seen_prior date; seen_books date; scanned_through bigint; scanned text; checks jsonb; accepted text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object'
     OR args - 'date' - 'expectedPrior' - 'span' - 'acknowledged' - 'acknowledgedChecks' <> '{}'
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string'
     OR coalesce(jsonb_typeof(args->'expectedPrior'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'span'), 'null') NOT IN ('null', 'string')
     OR coalesce(nullif(args->>'span', ''), 'period') NOT IN ('period', 'year')
     OR coalesce(jsonb_typeof(args->'acknowledged'), 'null') NOT IN ('null', 'string')
     OR coalesce(nullif(args->>'acknowledged', ''), repeat('0', 64)) !~ '^[0-9a-f]{64}$'
     OR coalesce(jsonb_typeof(args->'acknowledgedChecks'), 'null') NOT IN ('null', 'string')
     OR coalesce(nullif(args->>'acknowledgedChecks', ''), repeat('0', 64)) !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  span := coalesce(nullif(args->>'span', ''), 'period');
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_books_close',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.books_close') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  -- Before the books lock, holding no writer: the entry counter, then the
  -- whole window's projection and the snapshot checks. Every entry numbered
  -- at or below the counter has committed (writers number under the counter's
  -- row lock), so after the lock only entries numbered above it are rechecked.
  SELECT c.closed_through, c.books_start INTO seen_prior, seen_books FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company);
  SELECT n.last_number INTO scanned_through FROM platform.ledger_entry_counters n
    WHERE (n.tenant_id, n.environment_id, n.company_id) = (tenant, environment, company);
  IF seen_books IS NOT NULL THEN
    scanned := north_star_internal.ledger_close_projection(company,
      least(coalesce(seen_prior + 1, seen_books), day), day, NULL);
    checks := north_star_internal.readiness_evaluate('northstar.ledger:capability.ledger_books_close', company, released,
      least(coalesce(seen_prior + 1, seen_books), day), day, 'snapshot'); END IF;
  -- Lock 3, FOR UPDATE: every writer holding it FOR SHARE has committed once
  -- this returns, and each statement below reads a snapshot taken after it.
  SELECT c.closed_through, c.books_start INTO prior, books FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF NOT FOUND OR books IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF to_char(prior, 'YYYY-MM-DD') IS DISTINCT FROM nullif(args->>'expectedPrior', '') THEN
    RAISE EXCEPTION 'ledger.closePriorChanged'; END IF;
  IF prior IS NOT NULL AND day <= prior THEN RAISE EXCEPTION 'ledger.closeNotForward'; END IF;
  IF day < books - 1 THEN RAISE EXCEPTION 'ledger.closeBeforeBooksStart'; END IF;
  today := north_star_internal.ledger_business_day(company, clock_timestamp());
  IF day >= today THEN RAISE EXCEPTION 'ledger.closeFuture'; END IF;
  IF span = 'year' THEN
    SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(tenant, environment, company, day);
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.calendarUnavailable'; END IF;
    IF north_star_internal.ledger_fiscal_start(day + 1, cal.fiscal_month) <> day + 1 THEN
      RAISE EXCEPTION 'ledger.closeNotYearEnd'; END IF; END IF;
  -- The window the scan read is the window closed, or nothing it read counts.
  IF (seen_prior, seen_books) IS DISTINCT FROM (prior, books) THEN RAISE EXCEPTION 'ledger.closePriorChanged'; END IF;
  findings := north_star_internal.ledger_close_findings(company, released, expected_fence, policy_version, prior, books,
    day, coalesce(scanned_through, 0));
  IF findings->>'coverage' = 'tooMany' THEN RAISE EXCEPTION
    'ledger.closeExceptionsTooMany: % missing; a close acknowledges at most 1000', findings->>'exceptionCount'; END IF;
  IF findings->>'coverage' <> 'known' THEN RAISE EXCEPTION 'ledger.closeCoverageUnknown'; END IF;
  IF findings->>'projection' = 'tooLarge' THEN RAISE EXCEPTION 'ledger.closeCheckTooLarge: over 50000 journal lines %',
    'were posted into the months closed while close checked them; close again'; END IF;
  IF findings->>'projection' <> 'ok' OR scanned IS DISTINCT FROM 'ok' THEN
    RAISE EXCEPTION 'ledger.closeProjectionMismatch'; END IF;
  IF (findings->>'reversalsDue')::bigint > 0 THEN RAISE EXCEPTION 'ledger.closeReversalDue: %',
    findings->>'reversalsDue'; END IF;
  IF (findings->>'digest') IS DISTINCT FROM nullif(args->>'acknowledged', '') THEN
    RAISE EXCEPTION 'ledger.closeExceptionsChanged: % missing, digest %', findings->>'exceptionCount',
      coalesce(findings->>'digest', 'none'); END IF;
  -- The gate's registered checks: the snapshot ones read before the lock, the
  -- locked ones now; one digest over every failing acknowledgeable check.
  checks := coalesce(checks, '[]') || north_star_internal.readiness_evaluate('northstar.ledger:capability.ledger_books_close',
    company, released, north_star_internal.ledger_civil_date(findings->>'from'), day, 'locked');
  accepted := north_star_internal.readiness_assert('northstar.ledger:capability.ledger_books_close', company, day, checks,
    args->>'acknowledgedChecks');
  SELECT n.last_number INTO counter FROM platform.ledger_entry_counters n
    WHERE (n.tenant_id, n.environment_id, n.company_id) = (tenant, environment, company);
  SELECT coalesce(max(v.event_number), 0) + 1 INTO number FROM platform.boundary_lock_events v
    WHERE (v.tenant_id, v.environment_id, v.owner_engine, v.boundary, v.scope_id) =
          (tenant, environment, 'northstar.ledger', 'closedThrough', company);
  INSERT INTO platform.boundary_lock_events (tenant_id, environment_id, owner_engine, boundary, scope_id, event_number,
      action, span, prior_through, new_through, reason, snapshot_counter, exception_count, exceptions_digest,
      exceptions, checks_digest, check_exceptions, principal_id, invocation_id)
    VALUES (tenant, environment, 'northstar.ledger', 'closedThrough', company, number, 'close', span, prior, day, NULL,
      coalesce(counter, 0), (findings->>'exceptionCount')::integer, findings->>'digest', findings->'exceptions',
      accepted, coalesce((SELECT jsonb_agg(jsonb_build_object('key', c->>'key', 'exceptions', c->'exceptions')
        ORDER BY (c->>'order')::integer) FROM jsonb_array_elements(checks) c
        WHERE c->>'mode' = 'acknowledgeable' AND c->>'status' = 'fail'), '[]'),
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation);
  PERFORM north_star_internal.ledger_set_closed_through(company, day);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'closedThrough',
      'old', to_char(prior, 'YYYY-MM-DD'), 'new', to_char(day, 'YYYY-MM-DD')))); END $$;

-- The close review (CLOSE-1, replaced): what Close would check through
-- `through` (null: the last day of the month before the company's today),
-- its registered checks and their digest, the person items of that period,
-- and the audit rows of the books lock (newest first, 20 a page, from
-- before event number `before`; null = the newest) with each reopen reason.
-- Under the journal read grant; null when the reader may not read the books
-- or they have not started.
DROP FUNCTION platform.ledger_close_review(uuid, uuid, bigint, text, date);
CREATE FUNCTION platform.ledger_close_review(company uuid, released uuid, pinned_fence bigint, epoch text, through date,
  before bigint DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  prior date; books date; cal record; year_closed date; findings jsonb; checks jsonb; history jsonb; today date; BEGIN
  IF NOT coalesce(isfinite(through), true) OR (before IS NOT NULL AND before < 1)
     OR platform.ledger_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.closed_through, c.books_start INTO prior, books FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books IS NULL THEN RETURN NULL; END IF;
  today := north_star_internal.ledger_business_day(company, clock_timestamp());
  -- No day asked: the last day of the month before the company's today.
  through := coalesce(through, today - extract(day FROM today)::integer);
  IF prior IS NOT NULL THEN
    SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t, e, company, prior);
    IF FOUND THEN year_closed := north_star_internal.ledger_fiscal_start(prior + 1, cal.fiscal_month) - 1; END IF; END IF;
  IF prior IS NULL OR through > prior THEN
    findings := north_star_internal.ledger_close_findings(company, released, pinned_fence, epoch, prior, books, through, NULL);
    checks := north_star_internal.readiness_evaluate('northstar.ledger:capability.ledger_books_close', company, released,
      north_star_internal.ledger_civil_date(findings->>'from'), through, NULL); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('event', v.event_number, 'action', v.action, 'span', v.span,
      'prior', v.prior_through, 'through', v.new_through, 'reason', v.reason, 'missing', v.exception_count,
      'checksAcknowledged', jsonb_array_length(v.check_exceptions), 'principal', v.principal_id,
      'recordedAt', v.recorded_at) ORDER BY v.event_number DESC), '[]') INTO history
    FROM (SELECT * FROM platform.boundary_lock_events x
      WHERE (x.tenant_id, x.environment_id, x.owner_engine, x.boundary, x.scope_id) =
            (t, e, 'northstar.ledger', 'closedThrough', company) AND (before IS NULL OR x.event_number < before)
      ORDER BY x.event_number DESC LIMIT 21) v;
  RETURN jsonb_build_object('company', company, 'through', through, 'booksStart', books, 'closedThrough', prior,
    'fiscalYearClosedThrough', year_closed, 'today', today, 'findings', findings, 'checks', checks,
    'checksDigest', CASE WHEN checks IS NOT NULL THEN
      north_star_internal.readiness_digest('northstar.ledger:capability.ledger_books_close', company, through, checks) END,
    'items', north_star_internal.readiness_items('northstar.ledger:capability.ledger_books_close', company, through),
    'history', CASE WHEN jsonb_array_length(history) > 20 THEN history - 20 ELSE history END,
    'historyBefore', CASE WHEN jsonb_array_length(history) > 20 THEN history->19->'event' END); END $$;

-- Put a close checklist item of a company and period: a new one (`item`
-- empty, `expectedVersion` empty) or the next version of one. Its own
-- permission (books_close_prepare), so a preparer need not be able to close.
CREATE FUNCTION platform.ledger_apply_close_item_put(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; item uuid; expected integer; period date; invocation uuid; locked text;
  stored bigint; version integer; done boolean; withdrawn boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object'
     OR args - 'item' - 'expectedVersion' - 'through' - 'label' - 'done' - 'note' - 'withdrawn' <> '{}'
     OR EXISTS (SELECT FROM jsonb_each(args) a WHERE jsonb_typeof(a.value) NOT IN ('string', 'null'))
     OR coalesce(args->>'item', '') !~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$'
     OR coalesce(args->>'expectedVersion', '') !~ '^([1-9][0-9]{0,8})?$'
     OR (coalesce(args->>'item', '') = '') <> (coalesce(args->>'expectedVersion', '') = '')
     OR coalesce(args->>'through', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     OR coalesce(args->>'done', '') NOT IN ('', 'yes', 'no') OR coalesce(args->>'withdrawn', '') NOT IN ('', 'yes', 'no')
     OR char_length(btrim(coalesce(args->>'label', ''))) NOT BETWEEN 1 AND 200
     OR char_length(btrim(coalesce(args->>'note', ''))) > 1000 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  item := coalesce(nullif(args->>'item', '')::uuid, gen_random_uuid());
  expected := coalesce(nullif(args->>'expectedVersion', '')::integer, 0);
  period := north_star_internal.ledger_civil_date(args->>'through');
  done := coalesce(args->>'done', '') = 'yes'; withdrawn := coalesce(args->>'withdrawn', '') = 'yes';
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_close_item_put',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.books_close_prepare') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) =
      (tenant, environment, company) AND c.books_start IS NOT NULL) THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  version := north_star_internal.readiness_item_put('northstar.ledger:capability.ledger_books_close', company, item, expected,
    period, btrim(args->>'label'), done, nullif(btrim(coalesce(args->>'note', '')), ''), withdrawn, invocation);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'closeChecklistItem',
      'old', CASE WHEN expected = 0 THEN NULL ELSE item::text || ' v' || expected END,
      'new', item::text || ' v' || version || CASE WHEN withdrawn THEN ' withdrawn' WHEN done THEN ' done' ELSE ' open' END))); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.readiness_items_append_only()',
      'north_star_internal.readiness_evaluate(text,uuid,uuid,date,date,text)',
      'north_star_internal.readiness_digest(text,uuid,date,jsonb)',
      'north_star_internal.readiness_assert(text,uuid,date,jsonb,text)',
      'north_star_internal.readiness_item_put(text,uuid,uuid,integer,date,text,boolean,text,boolean,uuid)',
      'north_star_internal.readiness_items(text,uuid,date)',
      'north_star_internal.ledger_check_held_postings(uuid,uuid,date,date)',
      'north_star_internal.ledger_subledger_tieout(uuid,uuid,text)',
      'north_star_internal.ledger_check_receivables(uuid,uuid,date,date)',
      'north_star_internal.ledger_check_payables(uuid,uuid,date,date)',
      'north_star_internal.ledger_close_projection(uuid,date,date,bigint)',
      'north_star_internal.ledger_close_findings(uuid,uuid,bigint,text,date,date,date,bigint)',
      'platform.ledger_close_review(uuid,uuid,bigint,text,date,bigint)',
      'platform.ledger_apply_close_item_put(uuid,uuid,bigint,text,uuid,text,text,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.ledger_close_review(uuid,uuid,bigint,text,date,bigint),
  platform.ledger_apply_close_item_put(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;
