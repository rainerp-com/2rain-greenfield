-- ACCRUE-1: what a company expects and does not have. Two tables, closed to every login, and four functions for the
-- pages' login. Nothing here posts, and nothing makes a draft by itself: a press writes an ordinary journal draft
-- through the draft's own form, in one transaction with the row that takes the month (as 0310). No role, login or right of
-- a person is added; the functions ask the rights of the journal draft again (`ledger_repeat_access`, 0310).
--
-- 1. What a company said: what counts as regular, the account on the other side, what is not expected, which month a paper
--    is for, and whether an entry by hand was it. The newest word counts; none is ever changed.
CREATE TABLE platform.no_bill_yet_words (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  word_id uuid NOT NULL,
  number bigint GENERATED ALWAYS AS IDENTITY,
  rule_id text NOT NULL CHECK (length(rule_id) BETWEEN 3 AND 180),
  -- What it is about: a party with an account and a currency, or a type, as its engine writes it. Empty: all of the rule.
  thing text NOT NULL CHECK (length(thing) <= 400),
  kind text NOT NULL CHECK (kind IN ('numbers', 'account', 'cost', 'counted', 'month', 'good', 'paper', 'hand', 'apart')),
  words jsonb NOT NULL CHECK (jsonb_typeof(words) = 'object' AND pg_column_size(words) <= 4096),
  principal_id uuid NOT NULL,
  said_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, word_id),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies (tenant_id, environment_id, company_id)
);
CREATE INDEX no_bill_yet_words_company ON platform.no_bill_yet_words (tenant_id, environment_id, company_id, rule_id, number);
-- 2. Which draft was made for which month of which thing, and at which month-end. `opposite`: the entry that takes one
--    out of its month again. Another one can follow only once the draft before it was archived, or its opposite is posted.
CREATE TABLE platform.no_bill_yet_takes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  rule_id text NOT NULL CHECK (length(rule_id) BETWEEN 3 AND 180),
  thing text NOT NULL CHECK (length(thing) BETWEEN 1 AND 400),
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  month_end date NOT NULL CHECK (extract(day FROM month_end) = 1 AND month_end >= month),
  part text NOT NULL CHECK (part IN ('entry', 'opposite')),
  number integer NOT NULL CHECK (number BETWEEN 1 AND 1000),
  record_id uuid NOT NULL,
  -- The form it was pressed on: sent again after a lost answer, it is told what it did.
  form_id uuid NOT NULL,
  -- The oldest month of the company that was still owed or in an open month when this one was made: what was taken for
  -- an earlier one is settled, and no page reads the books back to it again.
  open_from date NOT NULL CHECK (extract(day FROM open_from) = 1 AND open_from <= month),
  -- The entry an opposite takes out.
  of_record uuid CHECK ((of_record IS NOT NULL) = (part = 'opposite')),
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  amount numeric NOT NULL CHECK (amount > 0),
  principal_id uuid NOT NULL,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, rule_id, thing, month, month_end, part, number),
  UNIQUE (tenant_id, environment_id, record_id),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies (tenant_id, environment_id, company_id)
);
ALTER TABLE platform.no_bill_yet_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.no_bill_yet_words FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.no_bill_yet_takes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.no_bill_yet_takes FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_no_bill_yet_words ON platform.no_bill_yet_words USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_no_bill_yet_takes ON platform.no_bill_yet_takes USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.no_bill_yet_words, platform.no_bill_yet_takes FROM PUBLIC;
CREATE FUNCTION north_star_internal.no_bill_yet_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'noBillYet.immutable'; END $$;
CREATE TRIGGER no_bill_yet_words_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.no_bill_yet_words
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.no_bill_yet_immutable();
CREATE TRIGGER no_bill_yet_takes_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.no_bill_yet_takes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.no_bill_yet_immutable();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.no_bill_yet_words
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.no_bill_yet_takes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- One key for a company: whoever says or takes something waits for whoever was first.
CREATE FUNCTION north_star_internal.no_bill_yet_lock(company uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('northstar.no_bill_yet:' || north_star_internal.trusted_tenant_id() || ':'
    || north_star_internal.trusted_environment_id() || ':' || company, 0)) $$;

-- The type of a journal draft in a release.
CREATE FUNCTION north_star_internal.no_bill_yet_journal(released uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT o#>>'{documentPosting,header,entity}' FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o#>>'{documentPosting,engine}' = 'northstar.ledger:capability.general_ledger' AND o->>'lifecycle' = 'active'
    ORDER BY o->>'operationId' COLLATE "C" LIMIT 1 $$;

-- The entry a journal draft became, with the job and the marks of each line, and whether its way back is in the books.
-- No row: it is not posted. `journal`, its type, is what the index of the journals goes by.
CREATE FUNCTION north_star_internal.no_bill_yet_entry(company uuid, journal text, draft uuid,
  OUT entry_number bigint, OUT amount numeric, OUT turned_back boolean, OUT lines jsonb) RETURNS SETOF record
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.entry_number,
      (SELECT sum(l.amount) FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.side) =
        (x.tenant_id, x.environment_id, x.company_id, x.entry_id, 'D')) / 10::numeric ^ u.minor_unit,
      coalesce(r.state = 'posted', false),
      (SELECT jsonb_agg(jsonb_build_object('account', a.account_code, 'side', l.side, 'amount', trim_scale(l.amount / 10::numeric ^ u.minor_unit)::text,
            'marks', coalesce((SELECT jsonb_object_agg(m->>'dimensionId', m->>'recordId') FROM platform.ledger_dimension_sets s
              CROSS JOIN LATERAL jsonb_array_elements(s.members) m
              WHERE (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)), '{}'))
          ORDER BY l.line_number) FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (x.tenant_id, x.environment_id, x.company_id, x.entry_id))
    FROM platform.ledger_entries x JOIN platform.ledger_currencies u USING (currency_code)
    LEFT JOIN platform.ledger_scheduled_reversals r ON (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) =
      (x.tenant_id, x.environment_id, x.company_id, x.entry_id)
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, journal, draft)
      AND x.entry_kind = 'manual' $$;

-- Whether a journal draft is archived, or is not there: read from the draft's own table in the live design.
CREATE FUNCTION north_star_internal.no_bill_yet_gone(released uuid, company uuid, draft uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE header jsonb; found_live boolean; BEGIN
  SELECT v INTO header FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v->>'entityId' = north_star_internal.no_bill_yet_journal(released);
  IF header IS NULL THEN RAISE EXCEPTION 'ledger.bindingUnavailable'; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I x WHERE x.tenant_id = $1 AND x.environment_id = $2'
      ' AND x.legal_entity_id = $3 AND x.%I = $4 AND x.%I IS NULL)', header->>'physicalTableName',
      header#>>'{recordIdentity,column}', header#>>'{archive,archivedAtColumn}')
    INTO found_live USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, draft;
  RETURN NOT found_live; END $$;

-- What was said and taken for the rules that are asked for, and what of the company's books it goes by. `locking`: a press
-- reads it under the company's key, and nobody else says or takes anything until it is done.
CREATE FUNCTION platform.no_bill_yet_read(released uuid, company uuid, rules text[], locking boolean) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  journal text := north_star_internal.no_bill_yet_journal(released); BEGIN
  PERFORM north_star_internal.ledger_repeat_access(released, company, locking);
  IF locking THEN PERFORM north_star_internal.no_bill_yet_lock(company); END IF;
  RETURN (SELECT jsonb_build_object(
      'today', to_char(north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()), 'YYYY-MM-DD'),
      'booksStart', to_char(c.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(c.closed_through, 'YYYY-MM-DD'),
      -- The currency its books are mostly kept in: where a person is asked for one, it starts there.
      'currency', (SELECT b.currency_code FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)
          GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1),
      -- The accounts no journal may use: a paper with a line on one brought goods in or cleared them.
      'ofGoods', coalesce((SELECT jsonb_agg(a.account_code ORDER BY a.account_code) FROM platform.ledger_origin_accounts o
          JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
          WHERE (o.tenant_id, o.environment_id, o.company_id) = (t, e, company)), '[]'),
      'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.account_id, 'code', a.account_code, 'label', a.label,
            'kind', split_part(a.kind_role_id, ':role.', 2), 'class', k.role_class, 'active', a.active) ORDER BY a.account_code)
          FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
          WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)), '[]'),
      -- The entries by hand that were turned back, and on which day: the way back names no journal in the lines of the books.
      'back', coalesce((SELECT jsonb_object_agg(o.entry_number, to_char(r.accounting_date, 'YYYY-MM-DD')) FROM platform.ledger_entries r
          JOIN platform.ledger_entries o ON (o.tenant_id, o.environment_id, o.company_id, o.entry_id) = (r.tenant_id, r.environment_id, r.company_id, r.reverses_entry_id)
          WHERE (r.tenant_id, r.environment_id, r.company_id, r.entry_kind) = (t, e, company, 'reversal')
            AND r.accounting_date > coalesce(c.closed_through, '-infinity') - interval '2 years'), '{}'),
      -- The accounts of the journals that repeat here: said beside a row, so that nobody writes both.
      'repeated', coalesce((SELECT jsonb_agg(DISTINCT l->>'account') FROM (
            SELECT DISTINCT ON (r.repeat_id) r.journal FROM platform.ledger_journal_repeats r
              WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company) ORDER BY r.repeat_id, r.version DESC) r
          CROSS JOIN LATERAL jsonb_array_elements(r.journal->'lines') l WHERE r.journal IS NOT NULL), '[]'),
      'words', coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.word_id, 'rule', w.rule_id, 'thing', w.thing, 'kind', w.kind, 'words', w.words,
            'by', w.principal_id, 'on', to_char(north_star_internal.ledger_business_day(company, w.said_at), 'YYYY-MM-DD')) ORDER BY w.number)
          FROM platform.no_bill_yet_words w WHERE (w.tenant_id, w.environment_id, w.company_id) = (t, e, company) AND w.rule_id = ANY (rules)), '[]'),
      'takes', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('rule', k.rule_id, 'thing', k.thing, 'form', k.form_id, 'by', k.principal_id,
            'month', to_char(k.month, 'YYYY-MM-DD'), 'end', to_char(k.month_end, 'YYYY-MM-DD'), 'part', k.part, 'number', k.number, 'openFrom', to_char(k.open_from, 'YYYY-MM-DD'),
            'draft', k.record_id, 'of', k.of_record, 'currency', k.currency_code, 'amount', trim_scale(k.amount)::text,
            'entry', x.entry_number, 'posted', trim_scale(x.amount)::text,
            'turnedBack', x.turned_back, 'lines', x.lines)) ORDER BY k.made_at, k.record_id)
          FROM platform.no_bill_yet_takes k LEFT JOIN LATERAL north_star_internal.no_bill_yet_entry(company, journal, k.record_id) x ON true
          WHERE (k.tenant_id, k.environment_id, k.company_id) = (t, e, company) AND k.rule_id = ANY (rules)), '[]'))
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)); END $$;

-- One word of a person. The same form sent twice is one word.
CREATE FUNCTION platform.no_bill_yet_say(released uuid, company uuid, said uuid, rule text, about text, what text, said_words jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid; earlier platform.no_bill_yet_words; BEGIN
  person := north_star_internal.ledger_repeat_access(released, company, true);
  PERFORM north_star_internal.no_bill_yet_lock(company);
  SELECT * INTO earlier FROM platform.no_bill_yet_words w WHERE (w.tenant_id, w.environment_id, w.word_id) = (t, e, said);
  IF FOUND THEN
    IF (earlier.company_id, earlier.principal_id, earlier.rule_id, earlier.thing, earlier.kind, earlier.words) IS DISTINCT FROM
      (company, person, rule, about, what, said_words) THEN RAISE EXCEPTION 'noBillYet.invalid'; END IF;
    RETURN false; END IF;
  -- What it says is checked here too: a word that cannot be read later would stop the whole list.
  IF said IS NULL OR rule IS NULL OR about IS NULL OR what IS NULL OR said_words IS NULL OR (CASE what
      WHEN 'numbers' THEN said_words - ARRAY['months', 'least', 'stopAfter', 'from'] = '{}'
        AND (said_words->>'months') ~ '^[0-9]{1,2}$' AND (said_words->>'least') ~ '^[0-9]{1,2}$' AND (said_words->>'stopAfter') ~ '^[0-9]{1,2}$'
        AND (said_words->>'months')::integer BETWEEN 1 AND 24 AND (said_words->>'least')::integer BETWEEN 1 AND (said_words->>'months')::integer
        AND (said_words->>'stopAfter')::integer BETWEEN 1 AND (said_words->>'months')::integer
        AND (said_words->>'from') ~ '^[0-9]{1,14}([.][0-9]{1,4})?$'
      WHEN 'account' THEN said_words - 'code' = '{}' AND EXISTS (SELECT FROM platform.ledger_accounts a
          WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, said_words->>'code') AND a.active
            AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) =
              (t, e, company, a.account_id)))
      -- The account a cost goes to that names none itself.
      WHEN 'cost' THEN said_words - 'code' = '{}' AND EXISTS (SELECT FROM platform.ledger_accounts a JOIN platform.ledger_core_roles k
          ON k.role_id = a.kind_role_id WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (t, e, company, said_words->>'code')
            AND a.active AND k.role_class = 'expense')
      -- What one of something counted costs on average, and up to which day it stood in the books at a
      -- month-end: of nobody in particular.
      WHEN 'counted' THEN said_words - ARRAY['rate', 'currency', 'through', 'end'] = '{}' AND (said_words->>'end') ~ '^\d{4}-\d{2}-01$' AND (said_words->>'rate') ~ '^[0-9]{1,9}([.][0-9]{1,4})?$'
        AND (said_words->>'rate')::numeric > 0 AND (said_words->>'through') ~ '^\d{4}-\d{2}-\d{2}$'
        AND EXISTS (SELECT FROM platform.ledger_currencies u WHERE u.currency_code = said_words->>'currency')
      -- `is`: false takes the word before it back.
      WHEN 'month' THEN about <> '' AND said_words - ARRAY['month', 'is', 'reason'] = '{}' AND (said_words->>'month') ~ '^\d{4}-\d{2}-01$'
        AND jsonb_typeof(said_words->'is') = 'boolean' AND length(btrim(said_words->>'reason')) BETWEEN 1 AND 500
      WHEN 'good' THEN about <> '' AND said_words - ARRAY['month', 'is', 'reason'] = '{}' AND (said_words->>'month') ~ '^\d{4}-\d{2}-01$'
        AND jsonb_typeof(said_words->'is') = 'boolean' AND length(btrim(said_words->>'reason')) BETWEEN 1 AND 500
      WHEN 'paper' THEN about <> '' AND said_words - ARRAY['paper', 'month'] = '{}' AND length(said_words->>'paper') BETWEEN 1 AND 300
        AND (said_words->>'month') ~ '^\d{4}-\d{2}-01$'
      WHEN 'hand' THEN about <> '' AND said_words - ARRAY['entry', 'month', 'is'] = '{}' AND (said_words->>'entry') ~ '^\d{1,18}$'
        AND (said_words->>'month') ~ '^\d{4}-\d{2}-01$' AND jsonb_typeof(said_words->'is') = 'boolean'
      -- Two things that would be asked for once are two: both are owed.
      WHEN 'apart' THEN about <> '' AND said_words - ARRAY['rule', 'thing'] = '{}' AND length(said_words->>'rule') BETWEEN 3 AND 180
        AND length(said_words->>'thing') BETWEEN 1 AND 400
      ELSE false END) IS NOT TRUE THEN RAISE EXCEPTION 'noBillYet.invalid'; END IF;
  INSERT INTO platform.no_bill_yet_words (tenant_id, environment_id, company_id, word_id, rule_id, thing, kind, words, principal_id)
    VALUES (t, e, company, said, rule, about, what, said_words, person);
  RETURN true; END $$;

-- Takes one month of a thing at one month-end for the draft `made_as`, which the same transaction writes. Answers with the
-- draft of whoever was first, or null: it is taken now.
CREATE FUNCTION platform.no_bill_yet_take(released uuid, company uuid, rule text, about text, for_month date, at_end date,
  as_part text, as_number integer, made_as uuid, takes_out uuid, currency text, amount_of numeric, form uuid, still_open date) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  journal text := north_star_internal.no_bill_yet_journal(released); person uuid; books platform.ledger_companies; latest platform.no_bill_yet_takes; last_day date := (at_end + interval '1 month')::date - 1; BEGIN
  person := north_star_internal.ledger_repeat_access(released, company, true);
  IF for_month IS NULL OR at_end IS NULL OR made_as IS NULL OR as_number IS NULL OR form IS NULL
    -- What is known by itself (a record, a paper, a list) is owed once at a month-end, for whatever month and whoever it is
    -- said to be today: its key names no party, and its month is the month-end.
    OR (about LIKE '-|%' AND for_month <> at_end) THEN RAISE EXCEPTION 'noBillYet.invalid'; END IF;
  PERFORM north_star_internal.no_bill_yet_lock(company);
  SELECT * INTO latest FROM platform.no_bill_yet_takes k WHERE (k.tenant_id, k.environment_id, k.company_id, k.thing, k.month, k.month_end, k.part) =
      (t, e, company, about, for_month, at_end, as_part) AND k.of_record IS NOT DISTINCT FROM takes_out ORDER BY k.number DESC, k.made_at DESC LIMIT 1;
  IF FOUND AND NOT north_star_internal.no_bill_yet_gone(released, company, latest.record_id)
    -- An entry whose opposite is posted stands no more, so another one may follow it.
    AND NOT EXISTS (SELECT FROM platform.no_bill_yet_takes o CROSS JOIN LATERAL north_star_internal.no_bill_yet_entry(company, journal, o.record_id) x
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.of_record) = (t, e, company, latest.record_id)) THEN RETURN latest.record_id; END IF;
  IF as_number <> 1 + coalesce((SELECT max(k.number) FROM platform.no_bill_yet_takes k WHERE (k.tenant_id, k.environment_id, k.company_id, k.rule_id,
      k.thing, k.month, k.month_end, k.part) = (t, e, company, rule, about, for_month, at_end, as_part)), 0) THEN RAISE EXCEPTION 'noBillYet.changed'; END IF;
  IF as_part = 'opposite' AND NOT EXISTS (SELECT FROM platform.no_bill_yet_takes k CROSS JOIN LATERAL north_star_internal.no_bill_yet_entry(company, journal, k.record_id) x
      WHERE (k.tenant_id, k.environment_id, k.company_id, k.thing, k.month, k.month_end, k.part, k.record_id) =
        (t, e, company, about, for_month, at_end, 'entry', takes_out)) THEN RAISE EXCEPTION 'noBillYet.changed'; END IF;
  IF last_day >= north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()) THEN RAISE EXCEPTION 'noBillYet.notEnded'; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR SHARE;
  IF books.closed_through >= last_day THEN RAISE EXCEPTION 'ledger.closedBooks: %', books.closed_through; END IF;
  IF books.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF last_day < books.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  INSERT INTO platform.no_bill_yet_takes (tenant_id, environment_id, company_id, rule_id, thing, month, month_end, part, number, record_id, of_record,
      currency_code, amount, principal_id, form_id, open_from)
    VALUES (t, e, company, rule, about, for_month, at_end, as_part, as_number, made_as, takes_out, currency, amount_of, person, form, still_open);
  RETURN NULL; END $$;

-- Asked at every Post of a journal: was this draft made for something missing? Null for every other journal. The month it
-- is for, the month-end, and whether it is the newest one; no party, no account and no amount.
CREATE FUNCTION platform.no_bill_yet_draft(company uuid, draft uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('rule', k.rule_id, 'part', k.part, 'month', to_char(k.month, 'YYYY-MM-DD'), 'end', to_char(k.month_end, 'YYYY-MM-DD'),
      'newest', NOT EXISTS (SELECT FROM platform.no_bill_yet_takes n WHERE (n.tenant_id, n.environment_id, n.company_id, n.thing, n.month, n.month_end, n.part) =
        (k.tenant_id, k.environment_id, k.company_id, k.thing, k.month, k.month_end, k.part) AND n.of_record IS NOT DISTINCT FROM k.of_record AND n.made_at > k.made_at))
    FROM platform.no_bill_yet_takes k WHERE (k.tenant_id, k.environment_id, k.company_id, k.record_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, draft) $$;

REVOKE ALL ON FUNCTION north_star_internal.no_bill_yet_immutable(), north_star_internal.no_bill_yet_lock(uuid), north_star_internal.no_bill_yet_journal(uuid), north_star_internal.no_bill_yet_entry(uuid, text, uuid),
  north_star_internal.no_bill_yet_gone(uuid, uuid, uuid), platform.no_bill_yet_read(uuid, uuid, text[], boolean),
  platform.no_bill_yet_say(uuid, uuid, uuid, text, text, text, jsonb),
  platform.no_bill_yet_take(uuid, uuid, text, text, date, date, text, integer, uuid, uuid, text, numeric, uuid, date), platform.no_bill_yet_draft(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.no_bill_yet_read(uuid, uuid, text[], boolean), platform.no_bill_yet_say(uuid, uuid, uuid, text, text, text, jsonb),
  platform.no_bill_yet_take(uuid, uuid, text, text, date, date, text, integer, uuid, uuid, text, numeric, uuid, date), platform.no_bill_yet_draft(uuid, uuid) TO north_star_runtime;
