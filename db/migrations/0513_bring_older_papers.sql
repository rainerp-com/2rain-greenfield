-- ADOPT-1, slice 2: what the act for people needs of the database to bring in papers that were issued before the books
-- began. No table, no right, no login. The texts of 0506 are changed by phrases, so that each rule stays in one place.
-- A yes of 0506 ends after 24 hours and not before: while the first day, an account, the design or a right of that person is
-- another it sleeps, nothing enters by it, and it goes on once that is put back.
--
-- For the login north_star_runtime alone, each asks the right to set up the books of that company again, or gives a person
-- only their own yes:
--   platform.open_item_adopt_plan    reads every older paper with ALL that keeps it out, the uses between them, the accounts,
--                                    what stands open against what the account holds, and what typed balances hold beside them.
--   platform.open_item_adopt_ties    reads the comparison alone: papers that are in the books against the account, to the cent.
--   platform.open_item_adopt_yes     reads the yes this very person gave under this very form, and which of its groups are in.
--   platform.open_item_adopt_groups  brings several groups of one yes in, in one transaction: all of them, or none.
--   platform.open_item_adopt_count   has PostgreSQL count its two ledger tables (ANALYZE), for whoever has a living yes. It
--                                    gives no right over a table and changes no row.
-- For no login: open_item_adopt_whys (0506's check, but every reason and not the first), open_item_older (the papers that are
-- in no books, and whether something is open in their group), open_item_older_any (whether there is one), open_item_typed (the typed
-- balances), ledger_wrote_here (whose a counter row is). ledger_start_stands (0454) is made anew with one question more.

-- ---- An entry written inside a savepoint is this transaction's own ------------------------------------------------------
-- 0272, 0273 and 0506 looked for the counter row of an entry by the ID of the transaction. One written in a savepoint has the
-- savepoint's own ID, so it was missed once the mark of the session was cleared. A counter row that this transaction sees and
-- whose writer is still in progress can only be its own: nobody sees what another one has not committed.
CREATE FUNCTION north_star_internal.ledger_wrote_here(writer xid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE top bigint := pg_current_xact_id()::text::bigint; later bigint; BEGIN
  -- How much younger the writer is than this transaction; savepoints get their IDs after it.
  later := (writer::text::bigint - top % 4294967296 + 6442450944) % 4294967296 - 2147483648;
  IF later <= 0 THEN RETURN later = 0; END IF;
  RETURN pg_xact_status((top + later)::text::xid8) IS NOT DISTINCT FROM 'in progress';
-- A row so old that its ID seems to lie ahead: no writer of today.
EXCEPTION WHEN invalid_parameter_value THEN RETURN false; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_wrote_here(xid) FROM PUBLIC;

DO $$ DECLARE one text; said text; was constant text := 'n.xmin = pg_current_xact_id()::xid'; BEGIN
  FOREACH one IN ARRAY ARRAY['platform.ledger_plan_entries(uuid,uuid,integer,uuid[],integer,text[])',
      'platform.ledger_plan_mirrors(uuid,uuid,uuid[],uuid[])', 'north_star_internal.ledger_plan_adopts(uuid,uuid[])'] LOOP
    said := pg_catalog.pg_get_functiondef(one::regprocedure);
    IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
      RAISE EXCEPTION 'older papers: % no longer says how it finds an entry of its own', one; END IF;
    EXECUTE replace(said, was, 'north_star_internal.ledger_wrote_here(n.xmin)'); END LOOP; END $$;

-- ---- Every reason, not the first --------------------------------------------------------------------------------------------
-- The questions of open_item_adopt_check in its own words, made from its text: a paper has one answer to each of its two
-- questions, about itself and about the money on it. What concerns the books as a whole it still refuses by name.
DO $$ DECLARE said text; pair text[]; cut integer; BEGIN
  SELECT p.prosrc INTO STRICT said FROM pg_catalog.pg_proc p
    WHERE p.oid = 'north_star_internal.open_item_adopt_check(uuid,uuid,date,jsonb,jsonb)'::regprocedure;
  cut := position('  -- The accounts that were read:' IN said);
  IF cut = 0 THEN RAISE EXCEPTION 'older papers: the check no longer ends with its accounts'; END IF;
  said := left(said, cut - 1);
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
      ['  SELECT q.record, q.why INTO bad FROM (SELECT p.record, CASE', '  RETURN QUERY SELECT q.record, q.why FROM (SELECT p.record, CASE'],
      ['  WITH listed AS (', '  RETURN QUERY WITH listed AS ('],
      ['  SELECT q.record, q.why INTO bad FROM (SELECT l.record, CASE', '  SELECT q.record, q.why FROM (SELECT l.record, CASE']] LOOP
    IF length(said) - length(replace(said, pair[1], '')) IS DISTINCT FROM length(pair[1]) THEN
      RAISE EXCEPTION 'older papers: the check no longer asks "%"', pair[1]; END IF;
    said := replace(said, pair[1], pair[2]); END LOOP;
  pair := ARRAY[' ORDER BY q.record LIMIT 1;
  IF bad.why IS NOT NULL THEN RAISE EXCEPTION ''%: %'', bad.why, bad.record; END IF;', ';'];
  IF length(said) - length(replace(said, pair[1], '')) IS DISTINCT FROM 2 * length(pair[1]) THEN
    RAISE EXCEPTION 'older papers: the check no longer stops at its first two answers'; END IF;
  EXECUTE format('CREATE FUNCTION north_star_internal.open_item_adopt_whys(released uuid, of_company uuid, start date, papers jsonb)'
    ' RETURNS TABLE(record uuid, why text) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS %L',
    replace(said, pair[1], pair[2]) || 'END '); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_adopt_whys(uuid, uuid, date, jsonb) FROM PUBLIC;

-- ---- The papers that are in no books ----------------------------------------------------------------------------------------
-- Each paper of a company that was issued while it kept no books and is in none since. `waits`: something is open on it, or on a
-- paper its money leads to. A paper of 0.00 and a group in which all is paid come to nothing, so they do not wait. It reads
-- all of a company at once, so no row is looked up by itself (enable_nestloop): 5,000 papers took 5.3 s, and take 0.7 s.
CREATE FUNCTION north_star_internal.open_item_older(released uuid, of_company uuid)
RETURNS TABLE(entity text, record uuid, item jsonb, revision bigint, currency text, total numeric, balance numeric, day date, number text,
  party uuid, waits boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET enable_nestloop = off SET jit = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); listed jsonb; BEGIN
  SELECT jsonb_agg(jsonb_build_object('entity', d.entity_id, 'record', d.record_id)) INTO listed FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.reason_code, d.not_posted) = (t, e, of_company, 'openItem.issue', 'booksNotStarted')
      AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id) =
        (t, e, d.entity_id, d.record_id) AND v.reason_code IN ('openItem.void', 'openItem.carryIn'));
  IF listed IS NULL THEN RETURN; END IF;
  RETURN QUERY WITH RECURSIVE facts AS MATERIALIZED (SELECT * FROM north_star_internal.open_item_adopt_read(released, listed)),
      uses AS MATERIALIZED (SELECT u.source_id, u.target_id FROM north_star_internal.open_item_uses_of(released, ARRAY(SELECT f.record FROM facts f)) u),
      ends(one, other) AS (SELECT source_id, target_id FROM uses UNION ALL SELECT target_id, source_id FROM uses),
      waiting(record) AS (SELECT f.record FROM facts f WHERE f.balance <> 0
        UNION SELECT x.other FROM waiting w JOIN ends x ON x.one = w.record)
    SELECT l->>'entity', (l->>'record')::uuid, f.item, f.revision, f.currency, f.total, f.balance, f.day, f.number, f.party,
        -- Of a kind this design no longer issues nothing is known, so it is never said that nothing is open.
        f.record IS NULL OR EXISTS (SELECT FROM waiting w WHERE w.record = f.record)
      FROM jsonb_array_elements(listed) l LEFT JOIN facts f ON (f.entity, f.record) = (l->>'entity', (l->>'record')::uuid); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_older(uuid, uuid) FROM PUBLIC;

-- Whether one of them waits, for whoever goes by there being none ("Start the books", at each look). One that waits has
-- something open itself, or leads to one that has; so the first that has is the answer, and no use and no group is read.
CREATE FUNCTION north_star_internal.open_item_older_any(released uuid, of_company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET jit = off AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; one text; item jsonb; header jsonb; kinds text[]; there boolean; BEGIN
  SELECT array_agg(DISTINCT d.entity_id) INTO kinds FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.reason_code, d.not_posted) = (t, e, of_company, 'openItem.issue', 'booksNotStarted')
      AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id) =
        (t, e, d.entity_id, d.record_id) AND v.reason_code IN ('openItem.void', 'openItem.carryIn'));
  IF kinds IS NULL THEN RETURN false; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOREACH one IN ARRAY kinds LOOP
    item := NULL; header := NULL;
    SELECT k.item INTO item FROM north_star_internal.open_item_issue_kinds(released) k WHERE k.entity = one;
    SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = one AND h ? 'legalEntity';
    -- Of a kind this design no longer issues nothing is known, so it is never said that nothing is open.
    IF item IS NULL OR header IS NULL THEN RETURN true; END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM platform.open_item_post_dispositions d LEFT JOIN north_star_module.%1$I h'
        ' ON (h.tenant_id, h.environment_id, h.record_id) = (d.tenant_id, d.environment_id, d.record_id) AND h.archived_at IS NULL'
        ' WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.reason_code, d.not_posted) = ($1, $2, $3, $4, ''openItem.issue'', ''booksNotStarted'')'
        ' AND (h.record_id IS NULL OR h.%2$I::numeric <> 0) AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v'
        ' WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id) = ($1, $2, $4, d.record_id) AND v.reason_code IN (''openItem.void'', ''openItem.carryIn'')))',
        header->>'physicalTableName', (SELECT c->>'physicalName' FROM jsonb_array_elements(header->'columns') c WHERE c->>'canonicalFieldId' = item->>'balanceFieldId'))
      INTO there USING t, e, of_company, one;
    IF there THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_older_any(uuid, uuid) FROM PUBLIC;

-- "Papers issued before the books began" named papers that never enter, and a set that waits for none would have waited for good.
-- `asked`: this alone is asked, so that whether the books have begun does not read every paper. `any`: whether a paper waits, in one
-- row, `any` or `none`; no row at all is no answer, for who may not ask.
DROP FUNCTION north_star_internal.ledger_start_stands(uuid);
CREATE FUNCTION north_star_internal.ledger_start_stands(company uuid, asked text DEFAULT NULL) RETURNS TABLE (what text, first_day date, entity text, record uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF north_star_internal.ledger_may(ledger_start_stands.company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books') IS NOT TRUE
    THEN RETURN; END IF;
  IF asked = 'any' THEN
    RETURN QUERY SELECT CASE WHEN north_star_internal.open_item_older_any(p.release_id, ledger_start_stands.company) THEN 'any' ELSE 'none' END,
      NULL::date, NULL::text, NULL::uuid FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
    RETURN; END IF;
  IF asked IS NULL OR asked = 'begun' THEN RETURN QUERY SELECT 'begun', c.books_start, NULL::text, NULL::uuid FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, ledger_start_stands.company) AND c.books_start IS NOT NULL; END IF;
  IF asked IS NULL OR asked = 'issued' THEN RETURN QUERY SELECT 'issued', NULL::date, o.entity, o.record FROM platform.active_release_pointers p
      CROSS JOIN LATERAL north_star_internal.open_item_older(p.release_id, ledger_start_stands.company) o
    WHERE (p.tenant_id, p.environment_id) = (t, e) AND o.waits; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_start_stands(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_start_stands(uuid, text) TO north_star_module_runtime;

-- ---- What a person reads before the yes -------------------------------------------------------------------------------------
-- What stands open on the papers that are in the books, against what the account holds, for each side and currency.
CREATE FUNCTION north_star_internal.open_item_ties(released uuid, of_company uuid)
RETURNS TABLE(direction text, currency text, papers numeric, account numeric)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET enable_nestloop = off SET jit = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; kind record; header jsonb; at jsonb; sums jsonb := '[]'; own jsonb; BEGIN
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT k.entity, k.item FROM north_star_internal.open_item_issue_kinds(released) k ORDER BY k.entity LOOP
    SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = kind.entity AND h ? 'legalEntity';
    IF header IS NULL THEN CONTINUE; END IF;
    SELECT jsonb_object_agg(c->>'canonicalFieldId', c->>'physicalName') INTO at FROM jsonb_array_elements(header->'columns') c;
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''direction'', $5::text, ''currency'', s.currency, ''open'', s.open)), ''[]'')'
        ' FROM (SELECT h.%1$I::text AS currency, sum(h.%2$I::numeric) * $6 AS open FROM north_star_module.%3$I h'
        ' WHERE (h.tenant_id, h.environment_id, h.legal_entity_id) = ($1, $2, $3) AND h.archived_at IS NULL AND h.%2$I::numeric <> 0'
        ' AND EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = ($1, $2, $4, h.record_id)'
        ' AND d.reason_code IN (''openItem.issue'', ''openItem.carryIn'') AND d.entry_id IS NOT NULL)'
        ' AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id, v.reason_code)'
        ' = ($1, $2, $4, h.record_id, ''openItem.void'')) GROUP BY 1) s',
        at->>(kind.item->>'currencyFieldId'), at->>(kind.item->>'balanceFieldId'), header->>'physicalTableName')
      INTO own USING t, e, of_company, kind.entity, kind.item->>'direction',
        CASE WHEN (kind.item->>'side' = 'debit') = (kind.item->>'direction' = 'receivable') THEN 1 ELSE -1 END;
    sums := sums || own; END LOOP;
  RETURN QUERY SELECT coalesce(p.direction, b.direction), coalesce(p.currency, b.currency), coalesce(p.open, 0), coalesce(b.held, 0)
    FROM (SELECT x.direction, x.currency, sum(x.open) AS open FROM jsonb_to_recordset(sums) x(direction text, currency text, open numeric) GROUP BY 1, 2) p
    FULL JOIN (SELECT split_part(a.kind_role_id, 'role.', 2) AS direction, s.currency_code AS currency,
        sum(s.debit_total - s.credit_total) / power(10::numeric, min(k.minor_unit)) AS held
      FROM platform.ledger_balances s JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
        JOIN platform.ledger_currencies k ON k.currency_code = s.currency_code
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, of_company)
        AND a.kind_role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable') GROUP BY 1, 2) b USING (direction, currency)
    WHERE coalesce(p.open, 0) <> 0 OR coalesce(b.held, 0) <> 0 ORDER BY 1, 2; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_ties(uuid, uuid) FROM PUBLIC;

-- Balances somebody typed: what they hold as owed to the company or by it, on any other account than the two sides' own. `late`:
-- whether it was typed after `since`, the moment of a yes.
CREATE FUNCTION north_star_internal.open_item_typed(of_company uuid, since timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('entry', x.entry_number, 'currency', x.currency_code, 'account', a.account_code || ' ' || a.label,
      'amount', trim_scale(l.amount / power(10::numeric, y.minor_unit))::text, 'owes', l.side = 'C', 'late', coalesce(x.recorded_at > since, false)) ORDER BY x.currency_code, a.account_code), '[]')
    FROM platform.ledger_currencies y CROSS JOIN LATERAL north_star_internal.ledger_opening_stands(of_company, y.currency_code) x
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (x.tenant_id, x.environment_id, x.entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
    WHERE x.entry_id IS NOT NULL AND r.role_class IN ('asset', 'liability') AND split_part(a.kind_role_id, 'role.', 2) <> ALL (ARRAY['cash', 'undeposited_funds',
      'currency_clearing', 'inventory_asset', 'fixed_asset', 'accumulated_depreciation', 'receivable', 'payable', 'tax_payable', 'tax_recoverable']) $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_typed(uuid, timestamptz) FROM PUBLIC;

CREATE FUNCTION platform.open_item_adopt_ties(released uuid, expected_fence bigint, of_company uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.ledger_operation_access(of_company, released, expected_fence, false);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('direction', x.direction, 'currency', x.currency, 'papers', trim_scale(x.papers)::text,
      'account', trim_scale(x.account)::text)), '[]') FROM north_star_internal.open_item_ties(released, of_company) x); END $$;

-- Everything the plan is worked out from, in one moment. It names records by their ID and says no name of anybody: the act asks
-- for each whether this person may see it, and tells of the others by their number alone.
CREATE FUNCTION platform.open_item_adopt_plan(released uuid, expected_fence bigint, of_company uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stored bigint; books platform.ledger_companies; papers jsonb; whys jsonb := '[]'; accounts jsonb := '[]'; uses jsonb; problem text; k record;
  control uuid; against uuid; no text; rate platform.dated_factors; BEGIN
  SELECT a.revision INTO stored FROM north_star_internal.ledger_operation_access(of_company, released, expected_fence, false) a;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, of_company);
  SELECT coalesce(jsonb_agg(jsonb_build_object('group', 1, 'entity', o.entity, 'record', o.record, 'revision', o.revision, 'total', trim_scale(o.total)::text,
      'left', trim_scale(o.balance)::text, 'currency', o.currency, 'day', o.day, 'number', o.number, 'party', o.party, 'waits', o.waits,
      'direction', o.item->>'direction', 'side', o.item->>'side', 'known', o.item IS NOT NULL) ORDER BY o.day, o.number, o.record), '[]')
    INTO papers FROM north_star_internal.open_item_older(released, of_company) o; BEGIN
    -- What concerns the whole of it: no first day yet, that day still to come, a closed month, a start that was sealed.
    SELECT coalesce(jsonb_agg(jsonb_build_object('record', w.record, 'why', w.why)), '[]') INTO whys
      FROM north_star_internal.open_item_adopt_whys(released, of_company, books.books_start,
        (SELECT coalesce(jsonb_agg(p), '[]') FROM jsonb_array_elements(papers) p WHERE (p->>'waits')::boolean AND (p->>'known')::boolean)) w;
  EXCEPTION WHEN raise_exception THEN problem := SQLERRM; END;
  SELECT coalesce(jsonb_agg(jsonb_build_array(u.source_id, u.target_id)), '[]') INTO uses FROM north_star_internal.open_item_uses_of(released,
    ARRAY(SELECT (p->>'record')::uuid FROM jsonb_array_elements(papers) p WHERE (p->>'waits')::boolean)) u;
  -- The two accounts of each side and currency, and the rate of the day they come in on; or why there is none.
  FOR k IN SELECT DISTINCT p->>'direction' AS direction, p->>'currency' AS currency FROM jsonb_array_elements(papers) p
      WHERE problem IS NULL AND (p->>'waits')::boolean AND (p->>'known')::boolean ORDER BY 1, 2 LOOP
    no := NULL; BEGIN
      control := north_star_internal.open_item_adopt_account(of_company, 'northstar.ledger:role.' || k.direction, k.currency);
      against := north_star_internal.open_item_adopt_account(of_company, north_star_internal.open_item_adopt_against(), k.currency);
      rate := north_star_internal.currency_rate_for(of_company, k.currency, books.books_start - 1);
    EXCEPTION WHEN raise_exception THEN no := SQLERRM; END;
    accounts := accounts || jsonb_build_array(CASE WHEN no IS NOT NULL THEN jsonb_build_object('direction', k.direction, 'currency', k.currency, 'why', no)
      ELSE jsonb_build_object('direction', k.direction, 'currency', k.currency, 'control', control, 'against', against,
        'rate', trim_scale(rate.factor)::text, 'home', books.home_currency, 'names', (SELECT jsonb_object_agg(a.account_id, a.account_code || ' ' || a.label) FROM platform.ledger_accounts a
          WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, of_company) AND a.account_id IN (control, against))) END); END LOOP;
  RETURN jsonb_build_object('revision', stored, 'start', to_char(books.books_start, 'YYYY-MM-DD'), 'eve', to_char(books.books_start - 1, 'YYYY-MM-DD'),
    'problem', problem, 'papers', papers, 'whys', whys, 'uses', uses, 'accounts', accounts,
    'ties', platform.open_item_adopt_ties(released, expected_fence, of_company),
    'beside', north_star_internal.open_item_typed(of_company)); END $$;

-- The yes this person gave under this form, as they gave it: a page that goes on by itself sends no list again. Of nobody
-- else's yes it says anything, not even that there is one. `beside`: the typed balances that stand now, and which of them came
-- after the yes, for it was not asked about those; told only to who may still set up the books.
CREATE FUNCTION platform.open_item_adopt_yes(operation text, request_key uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('yes', y.yes_id, 'company', y.company_id, 'release', y.release_id, 'input', g.input, 'over', clock_timestamp() >= y.ends_at,
      'beside', CASE WHEN north_star_internal.ledger_may(y.company_id, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
        THEN north_star_internal.open_item_typed(y.company_id, y.given_at) ELSE '[]' END,
      'in', (SELECT coalesce(jsonb_agg(n.n ORDER BY n.n), '[]') FROM jsonb_array_elements(y.groups) WITH ORDINALITY n(one, n)
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(n.one) p WHERE NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d
          WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code)
            = (y.tenant_id, y.environment_id, p->>'entity', (p->>'record')::uuid, 'openItem.carryIn')))))
    FROM platform.open_item_adopt_yeses y JOIN platform.ledger_approval_grants g USING (tenant_id, environment_id, grant_id)
    WHERE (y.tenant_id, y.environment_id, y.principal_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
        nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND (g.operation_id, g.request_key) = (open_item_adopt_yes.operation, open_item_adopt_yes.request_key)
$$;

-- ---- Several groups in one press --------------------------------------------------------------------------------------------
-- What is asked once for a transaction (the design, the rights, the locks) is asked once for many small groups. Nothing else
-- changes: each group is whole or not there, and one that cannot enter takes the others of its press with it, unwritten; the
-- act then presses them one by one, so that only that one stays out. The text of 0506 goes with the name; four places change.
ALTER FUNCTION platform.open_item_adopt_group(uuid, integer, uuid, bigint, text, uuid, text, text) RENAME TO open_item_adopt_groups;
DO $$ DECLARE said text; pair text[]; BEGIN
  said := pg_catalog.pg_get_functiondef('platform.open_item_adopt_groups(uuid,integer,uuid,bigint,text,uuid,text,text)'::regprocedure);
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
      ['platform.open_item_adopt_groups(yes_key uuid, group_number integer,', 'platform.open_item_adopt_groups(yes_key uuid, group_numbers integer[],'],
      ['  papers := yes.groups->(group_number - 1);
  IF papers IS NULL OR group_number < 1 THEN RAISE EXCEPTION ''ledger.invalidOperation''; END IF;
', '  IF coalesce(cardinality(group_numbers), 0) = 0 OR cardinality(group_numbers) <> (SELECT count(DISTINCT n) FROM unnest(group_numbers) n
      WHERE n BETWEEN 1 AND jsonb_array_length(yes.groups)) THEN RAISE EXCEPTION ''ledger.invalidOperation''; END IF;
  SELECT jsonb_agg(p.one || jsonb_build_object(''group'', n)) INTO papers FROM unnest(group_numbers) n
    CROSS JOIN LATERAL jsonb_array_elements(yes.groups->(n - 1)) p(one);
  IF jsonb_array_length(papers) > 250 THEN RAISE EXCEPTION ''openItemAdopt.groupSize: 250''; END IF;
'],
      ['ORDER BY (p->>''record'')::uuid), jsonb_agg(p || ''{"group":1}'') INTO records, papers FROM', 'ORDER BY (p->>''record'')::uuid) INTO records FROM'],
      ['''group'', group_number)', '''group'', (SELECT p->''group'' FROM jsonb_array_elements(papers) p WHERE p->>''record'' = paper.record::text))']] LOOP
    IF length(said) - length(replace(said, pair[1], '')) IS DISTINCT FROM length(pair[1]) THEN
      RAISE EXCEPTION 'older papers: the press of a group no longer says "%"', pair[1]; END IF;
    said := replace(said, pair[1], pair[2]); END LOOP;
  EXECUTE said;
  DROP FUNCTION platform.open_item_adopt_groups(uuid, integer, uuid, bigint, text, uuid, text, text); END $$;
-- One group is several of one.
CREATE FUNCTION platform.open_item_adopt_group(yes_key uuid, group_number integer, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.open_item_adopt_groups(yes_key, ARRAY[group_number], released, expected_fence, operation, request_key, channel, policy_version) $$;

-- The rule of the group reads the design. For the papers a plan names it is asked once for all of them, where the plan is held
-- to them at commit; for any other note on its own row, as before.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('north_star_internal.open_item_carried_with_its_money()', 'DECLARE outside uuid; BEGIN
', 'DECLARE outside uuid; BEGIN
  IF EXISTS (SELECT FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (NEW.tenant_id, NEW.environment_id, pg_current_xact_id()) AND NEW.record_id = ANY (s.adopts)) THEN RETURN NULL; END IF;
'),
    ('north_star_internal.ledger_adopts_complete()', '  -- Each came in with its total, never with what was left on it.
', '  -- No live use lies between one of them and a paper that is not in the books.
  IF EXISTS (SELECT FROM north_star_internal.open_item_uses_of(released, NEW.adopts) u
      CROSS JOIN LATERAL (VALUES (u.source_entity, u.source_id), (u.target_entity, u.target_id)) x(entity, record)
      WHERE NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id)
          = (NEW.tenant_id, NEW.environment_id, x.entity, x.record) AND d.reason_code IN (''openItem.issue'', ''openItem.carryIn'') AND d.entry_id IS NOT NULL))
    THEN RAISE EXCEPTION ''openItemAdopt.usedOutside''; END IF;
  -- Each came in with its total, never with what was left on it.
')) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'older papers: % no longer says what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

-- The writer adds the month up at every entry. Until PostgreSQL has once counted the two tables it holds each line against each
-- entry, so the time grows with the square of what is in. Books that begin are exactly that case. SKIP_LOCKED: it waits for nobody.
CREATE FUNCTION platform.open_item_adopt_count(yes_key uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.open_item_adopt_yeses y WHERE (y.tenant_id, y.environment_id, y.yes_id, y.principal_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), yes_key,
        nullif(current_setting('north_star.principal_id', true), '')::uuid) AND y.ends_at > clock_timestamp()) THEN
    RAISE EXCEPTION 'openItemAdopt.yesUnavailable'; END IF;
  ANALYZE (SKIP_LOCKED) platform.ledger_lines, platform.ledger_entries; END $$;

-- ---- Who knew the issue alone ------------------------------------------------------------------------------------------------
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- "Issued, but not in the books": a paper that came in later is posted; made void since, its opposite has to be there too.
    ('platform.ledger_posting_coverage(uuid,uuid,bigint,text,date,date,jsonb,integer)', 'CASE WHEN i.record_id IS NULL THEN ''noDisposition''
              WHEN i.not_posted IS NOT NULL THEN i.not_posted', 'CASE WHEN n.entry_id IS NULL AND i.record_id IS NULL THEN ''noDisposition''
              WHEN n.entry_id IS NULL AND i.not_posted IS NOT NULL THEN i.not_posted'),
    ('platform.ledger_posting_coverage(uuid,uuid,bigint,text,date,date,jsonb,integer)', '=($1,$2,$6::text,h.%1$I,''openItem.void'')
', '=($1,$2,$6::text,h.%1$I,''openItem.void'')
          LEFT JOIN platform.open_item_post_dispositions n ON (n.tenant_id,n.environment_id,n.entity_id,n.record_id,n.reason_code)
            =($1,$2,$6::text,h.%1$I,''openItem.carryIn'')
'),
    -- Asking for an online payment: whether the books hold the paper.
    ('north_star_internal.pay_stand(uuid,text,uuid,boolean)', 'SELECT d.entry_id IS NOT NULL INTO booked FROM', 'SELECT bool_or(d.entry_id IS NOT NULL) INTO booked FROM'),
    ('north_star_internal.pay_stand(uuid,text,uuid,boolean)', 'd.record_id, d.reason_code) = (t, e, company, entity, record, ''openItem.issue'');',
      'd.record_id) = (t, e, company, entity, record) AND d.reason_code IN (''openItem.issue'', ''openItem.carryIn'');'),
    -- The page of open bills of another program lists those alone.
    ('platform.opening_bills_read(uuid,bigint,text,uuid,text)', 'AND i.released_at IS NULL),''[]'')', 'AND i.released_at IS NULL AND i.mode=''create''),''[]'')')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'older papers: % no longer says "%"', x.routine, x.was; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

REVOKE ALL ON FUNCTION platform.open_item_adopt_ties(uuid, bigint, uuid), platform.open_item_adopt_plan(uuid, bigint, uuid),
  platform.open_item_adopt_group(uuid, integer, uuid, bigint, text, uuid, text, text),
  platform.open_item_adopt_yes(text, uuid), platform.open_item_adopt_count(uuid),
  platform.open_item_adopt_groups(uuid, integer[], uuid, bigint, text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_adopt_ties(uuid, bigint, uuid), platform.open_item_adopt_plan(uuid, bigint, uuid),
  platform.open_item_adopt_group(uuid, integer, uuid, bigint, text, uuid, text, text),
  platform.open_item_adopt_yes(text, uuid), platform.open_item_adopt_count(uuid),
  platform.open_item_adopt_groups(uuid, integer[], uuid, bigint, text, uuid, text, text) TO north_star_runtime;
