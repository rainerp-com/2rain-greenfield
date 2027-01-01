-- ADOPT-4: papers of a company without books, or before their first day.
--
-- 1. north_star_internal.books_begun: the one place that says whether the books of a company have begun: a first day is set
--    and has come, on the company's own calendar. A first day that is still to come stops nobody: a paper is issued, paid,
--    used, credited and made void as in a company without books, with the note `booksNotStarted`, and is an older paper
--    (0506) when the day comes. Asked by the plan of an issue, the void, the plan of a payment in another currency, whether
--    a paper can be paid online, and what is said of the books. The writer of the books is not touched.
-- 2. The void of a paper that is in no books: no entry, for there is nothing to take back. Never with a use on it; and once
--    the books have begun never with sales tax inside, until an accountant has said in which return it comes back.
-- 3. platform.open_item_carry_in in a company without books: the open bill of another program gets the same note and no
--    entry; not where Issue of its type waits for an approval, which it would go past. platform.open_item_old_numbers keeps its number, once per company, also against the bills that came in with an
--    entry, and frees it with the void. No login reads or writes the table, and no right is new.

-- `eve`: whether the day before the first day has come, on which opening amounts are booked.
CREATE FUNCTION north_star_internal.books_begun(company uuid, eve boolean DEFAULT false) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT c.books_start - CASE WHEN eve THEN 1 ELSE 0 END <= north_star_internal.ledger_business_day($1, clock_timestamp())
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1) AND c.books_start IS NOT NULL), false) $$;

CREATE TABLE platform.open_item_old_numbers (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  entity_id text NOT NULL,
  record_id uuid NOT NULL,
  number_scope uuid NOT NULL,
  legacy_number text NOT NULL CHECK (legacy_number = btrim(legacy_number) AND legacy_number <> '' AND length(legacy_number) <= 120),
  legacy_folded text GENERATED ALWAYS AS (lower(legacy_number)) STORED,
  document_date date NOT NULL CHECK (isfinite(document_date)),
  currency_code text NOT NULL,
  outstanding bigint NOT NULL CHECK (outstanding > 0),
  source_key text CHECK (source_key = btrim(source_key) AND source_key <> '' AND length(source_key) <= 200),
  grant_id uuid NOT NULL UNIQUE,
  released_at timestamptz CHECK (isfinite(released_at)),
  release_grant_id uuid,
  PRIMARY KEY (tenant_id, environment_id, entity_id, record_id),
  CHECK ((released_at IS NULL) = (release_grant_id IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies(tenant_id, environment_id, company_id),
  FOREIGN KEY (tenant_id, environment_id, grant_id) REFERENCES platform.open_item_approval_grants(tenant_id, environment_id, grant_id),
  FOREIGN KEY (tenant_id, environment_id, release_grant_id) REFERENCES platform.open_item_approval_grants(tenant_id, environment_id, grant_id)
);
CREATE UNIQUE INDEX open_item_old_numbers_number ON platform.open_item_old_numbers (tenant_id, environment_id, company_id, entity_id, number_scope, legacy_folded)
  WHERE released_at IS NULL;
CREATE UNIQUE INDEX open_item_old_numbers_source_key ON platform.open_item_old_numbers (tenant_id, environment_id, company_id, source_key)
  WHERE source_key IS NOT NULL AND released_at IS NULL;
ALTER TABLE platform.open_item_old_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_old_numbers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_old_numbers FROM PUBLIC;
-- A row changes once, by the void of its bill, as beside a bill that came in with an entry (0155).
CREATE TRIGGER open_item_old_numbers_immutable BEFORE DELETE OR UPDATE ON platform.open_item_old_numbers
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_carry_in_immutable();
CREATE TRIGGER open_item_old_numbers_no_truncate BEFORE TRUNCATE ON platform.open_item_old_numbers
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_number_immutable();
SELECT north_star_internal.program_guard_tables();
SELECT north_star_internal.erasing_answer('open_item_old_numbers', 'a bill', false, 'what stands beside a bill',
  '', '', 'document_date legacy_folded legacy_number', 'currency_code entity_id source_key');

-- An old number stands once in a company, whether its bill came in with an entry or without one. Two tables keep them, so
-- two presses with one number wait for each other here. `booked`: this one comes in with an entry; the table of those
-- refuses its own second one (0155).
CREATE FUNCTION north_star_internal.open_item_old_number_free(company uuid, entity text, scope uuid, number text, source text, booked boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem:old-number:' || t || ':' || e || ':' || company || ':' || entity || ':' || scope || ':' || lower(number), 0));
  IF NOT booked AND EXISTS (SELECT FROM platform.open_item_carry_ins c WHERE (c.tenant_id, c.environment_id, c.company_id, c.source_key) = (t, e, company, source) AND c.released_at IS NULL)
    OR EXISTS (SELECT FROM platform.open_item_old_numbers c WHERE (c.tenant_id, c.environment_id, c.company_id, c.source_key) = (t, e, company, source) AND c.released_at IS NULL)
    THEN RAISE EXCEPTION 'openItemCarryIn.sourceKeyTaken'; END IF;
  IF NOT booked AND EXISTS (SELECT FROM platform.open_item_carry_ins c WHERE (c.tenant_id, c.environment_id, c.company_id, c.entity_id, c.number_scope, c.legacy_folded)
        = (t, e, company, entity, scope, lower(number)) AND c.released_at IS NULL)
    OR EXISTS (SELECT FROM platform.open_item_old_numbers c WHERE (c.tenant_id, c.environment_id, c.company_id, c.entity_id, c.number_scope, c.legacy_folded)
        = (t, e, company, entity, scope, lower(number)) AND c.released_at IS NULL)
    THEN RAISE EXCEPTION 'openItemCarryIn.legacyNumberTaken'; END IF; END $$;

DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- An issue: before the first day the paper is outside the books, whole, as where there is none.
    ('north_star_internal.open_item_post_account_plan(jsonb,uuid,uuid,jsonb,jsonb)',
      '  SELECT m.version INTO map_version FROM platform.ledger_account_maps m',
      '  IF NOT north_star_internal.books_begun(company) THEN period.books_start := NULL; END IF;
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m'),
    -- An issue of the first version, and every void. What has an entry is always turned back by its opposite.
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      '    today := north_star_internal.ledger_business_day(company, clock_timestamp());',
      '    today := north_star_internal.ledger_business_day(company, clock_timestamp());
    -- Asked after today: at midnight sharp a paper is refused, and is never left outside books that have begun.
    IF original.entry_id IS NULL AND NOT north_star_internal.books_begun(company) THEN period.books_start := NULL; END IF;'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      '      IF prior.not_posted IS DISTINCT FROM ''zeroTotal'' THEN RAISE EXCEPTION ''openItemPost.voidBeforeBooks''; END IF;
      disposition := ''zeroTotal'';',
      '      IF prior.not_posted IS NULL OR prior.not_posted NOT IN (''zeroTotal'', ''booksNotStarted'') THEN RAISE EXCEPTION ''openItemPost.voidBeforeBooks''; END IF;
      IF prior.not_posted = ''booksNotStarted'' AND north_star_internal.open_item_adopt_taxed(item->>''entityId'', item_id) THEN
        RAISE EXCEPTION ''openItemPost.voidTaxBeforeBooks''; END IF;
      IF EXISTS (SELECT FROM north_star_internal.open_item_uses_of(released, ARRAY[item_id])) THEN RAISE EXCEPTION ''openItem.applied''; END IF;
      disposition := prior.not_posted;'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      '  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,',
      '  IF reason = ''openItem.void'' THEN
    UPDATE platform.open_item_old_numbers c SET released_at = clock_timestamp(), release_grant_id = grant_key
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id) = (t,e,item->>''entityId'',item_id) AND c.released_at IS NULL; END IF;
  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,'),
    -- A payment in another currency plans two entries only where it is booked; what was booked is always planned back.
    ('north_star_internal.currency_paper_plan(uuid,text,uuid[],uuid)', 'AND c.books_start IS NOT NULL FOR NO KEY UPDATE',
      'AND (undoing IS NOT NULL OR north_star_internal.books_begun(company)) FOR NO KEY UPDATE'),
    -- Asking for an online payment: a paper outside the books is as it should be until they begin.
    ('north_star_internal.pay_stand(uuid,text,uuid,boolean)', '(SELECT b.books_start IS NOT NULL FROM platform.ledger_companies b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company))', 'north_star_internal.books_begun(company)'),
    -- The open bill of another program, where no books have begun: its number is kept, and no entry is written.
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)', '  IF period.books_start IS NULL THEN
    RAISE EXCEPTION ''ledger.booksNotStarted''; END IF;
', '  IF NOT north_star_internal.books_begun(company, true) THEN
    IF day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN RAISE EXCEPTION ''openItemPost.forwardDate''; END IF;
    -- No first day tells an old bill from one of today, so none comes in past the approval that Issue of its type asks for.
    IF EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          ''northstar.compiler:projection-family.operation-catalog'')->''operations'') op
        WHERE op->>''lifecycle'' = ''active'' AND op#>>''{effect,approvedMove,entityId}'' = item->>''entityId'' AND op#>''{effect,approval}'' IS NOT NULL)
      THEN RAISE EXCEPTION ''openItemCarryIn.approvalAsked''; END IF;
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = currency;
    IF NOT FOUND THEN RAISE EXCEPTION ''ledger.unknownCurrency''; END IF;
    IF (item->>''scale'')::int > minor OR outstanding <> trunc(outstanding, minor) THEN RAISE EXCEPTION ''openItemPost.scaleExceedsCurrency''; END IF;
    PERFORM north_star_internal.open_item_old_number_free(company, item->>''entityId'', CASE WHEN item->>''direction'' = ''payable'' THEN party
      ELSE ''00000000-0000-0000-0000-000000000000''::uuid END, legacy, btrim(g.input#>>''{arguments,sourceKey}''), false);
    INSERT INTO platform.open_item_old_numbers (tenant_id, environment_id, company_id, entity_id, record_id, number_scope, legacy_number, document_date,
        currency_code, outstanding, source_key, grant_id)
      VALUES (t, e, company, item->>''entityId'', item_id, CASE WHEN item->>''direction'' = ''payable'' THEN party
        ELSE ''00000000-0000-0000-0000-000000000000''::uuid END, legacy, day, currency, north_star_internal.ledger_minor_units(outstanding, minor),
        btrim(g.input#>>''{arguments,sourceKey}''), grant_key);
    INSERT INTO platform.open_item_post_dispositions (tenant_id, environment_id, company_id, entity_id, record_id, reason_code, grant_id, entry_id, currency_code, not_posted)
      VALUES (t, e, company, item->>''entityId'', item_id, ''openItem.issue'', grant_key, NULL, currency, ''booksNotStarted'');
    RETURN NULL; END IF;
'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)', '  -- One item, one writer call, one entry (STOP item 3).
', '  PERFORM north_star_internal.open_item_old_number_free(company, item->>''entityId'', CASE WHEN payable THEN party
    ELSE ''00000000-0000-0000-0000-000000000000''::uuid END, legacy, btrim(g.input#>>''{arguments,sourceKey}''), true);
  -- One item, one writer call, one entry (STOP item 3).
'),
    -- Such a bill never waits to be sent: the old program sent it.
    ('north_star_internal.open_items_not_waiting(text,uuid[])', '  SELECT c.record_id,''carriedIn'' FROM platform.open_item_carry_ins c
', '  SELECT o.record_id,''carriedIn'' FROM platform.open_item_old_numbers o
    WHERE (o.tenant_id,o.environment_id,o.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND (records IS NULL OR o.record_id = ANY(records))
  UNION ALL
  SELECT c.record_id,''carriedIn'' FROM platform.open_item_carry_ins c
'),
    ('north_star_internal.open_item_sends_read(text,uuid[],uuid[])', 'JOIN platform.open_item_carry_ins c ON',
      'JOIN (SELECT i.tenant_id,i.environment_id,i.entity_id,i.record_id,i.company_id FROM platform.open_item_carry_ins i
        UNION SELECT o.tenant_id,o.environment_id,o.entity_id,o.record_id,o.company_id FROM platform.open_item_old_numbers o) c ON'),
    -- The page of such bills: without books it takes them, and says no day; the bills are those of another program alone.
    ('platform.opening_bills_read(uuid,bigint,text,uuid,text)', 'FROM platform.open_item_carry_ins i JOIN',
      'FROM (SELECT o.tenant_id,o.environment_id,o.company_id,o.entity_id,o.record_id,o.legacy_number,o.legacy_folded,o.document_date,o.currency_code,o.outstanding,
            o.released_at,''create''::text AS mode FROM platform.open_item_old_numbers o
          UNION ALL SELECT k.tenant_id,k.environment_id,k.company_id,k.entity_id,k.record_id,k.legacy_number,k.legacy_folded,k.document_date,k.currency_code,k.outstanding,
            k.released_at,k.mode FROM platform.open_item_carry_ins k WHERE k.mode=''create'') i JOIN'),
    ('platform.opening_bills_read(uuid,bigint,text,uuid,text)', '  RETURN (CASE WHEN books.home_currency IS NULL',
      '  IF NOT north_star_internal.books_begun(c,true) THEN books.books_start:=NULL; END IF;
  RETURN (CASE WHEN books.home_currency IS NULL'),
    ('platform.opening_bills_read(uuid,bigint,text,uuid,text)', '''open'',coalesce(', '''open'',books.books_start IS NULL OR coalesce('),
    -- What was owed on an earlier day, held against the account: once books have begun, a paper that was in none of them and is
    -- void stood on no day of theirs. Its void is of its own date (the reader takes the later of the two).
    ('platform.opening_bills_taken_back(uuid,uuid[])', 'AND i.record_id=ANY(records) AND i.released_at IS NOT NULL', 'AND i.record_id=ANY(records) AND i.released_at IS NOT NULL
  UNION ALL SELECT v.entity_id,v.record_id,''0001-01-01'' FROM platform.open_item_post_dispositions v
    WHERE (v.tenant_id,v.environment_id,v.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND v.record_id=ANY(records) AND v.reason_code=''openItem.void'' AND v.not_posted=''booksNotStarted'' AND north_star_internal.books_begun(c,true)'),
    -- "Issued, but not in the books": a paper made void that never was in them is missing nowhere.
    ('platform.ledger_posting_coverage(uuid,uuid,bigint,text,date,date,jsonb,integer)', 'AND h.%6$I::text IN ($7,$8,$9,$10)
', 'AND h.%6$I::text IN ($7,$8,$9,$10)
          AND (i.not_posted IS DISTINCT FROM ''booksNotStarted'' OR v.not_posted IS DISTINCT FROM ''booksNotStarted'')
')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'papers without books: % no longer says "%"', x.routine, x.was; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

-- What may be said of the books (0504): `begun` is the answer of the one question above, so before their first day nobody
-- reads of them. `day_set`: there is such a day, still to come or not; it is told to who sets up the books, and to nobody else.
-- `eve`: the day before it has come too, on which opening amounts are booked; told to who reads the journal they stand in.
DROP FUNCTION platform.books_first_day_of(uuid,text,uuid);
DROP FUNCTION platform.books_first_day(uuid);
CREATE FUNCTION platform.books_first_day(company uuid) RETURNS TABLE (begun boolean, sets_up boolean, reads boolean, day_set boolean, eve boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.books_begun($1), m.sets_up, m.reads,
      m.sets_up AND EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1) AND c.books_start IS NOT NULL),
      m.reads AND north_star_internal.books_begun($1, true)
    FROM (SELECT coalesce(north_star_internal.ledger_may($1, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books'), false) AS sets_up,
      coalesce(north_star_internal.ledger_may_read($1), false) AS reads) m
    WHERE EXISTS (SELECT FROM platform.current_policy_memberships m WHERE (m.tenant_id, m.environment_id, m.principal_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id = $1))
    -- A company the ledger never saw is one all the same; what is no company is told nothing.
    AND CASE WHEN EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)) THEN true
      ELSE north_star_internal.ledger_company_live($1, false) IS NOT NULL END
$$;
-- The same of the company a stored record belongs to. Where the books of every company have begun there is nothing to word
-- otherwise: no row, and no design is opened for it.
CREATE FUNCTION platform.books_first_day_of(released uuid, entity text, record uuid) RETURNS TABLE (begun boolean, sets_up boolean, reads boolean, day_set boolean, eve boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); held text; owner uuid; BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id) = (t, e) AND NOT north_star_internal.books_begun(c.company_id)) THEN RETURN; END IF;
  SELECT h->>'physicalTableName' INTO held FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  IF held IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT h.legal_entity_id FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3)', held)
    INTO owner USING t, e, record;
  RETURN QUERY SELECT f.begun, f.sets_up, f.reads, f.day_set, f.eve FROM platform.books_first_day(owner) f; END $$;

REVOKE ALL ON FUNCTION north_star_internal.books_begun(uuid, boolean),
  north_star_internal.open_item_old_number_free(uuid, text, uuid, text, text, boolean),
  platform.books_first_day(uuid), platform.books_first_day_of(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.books_first_day(uuid), platform.books_first_day_of(uuid, text, uuid) TO north_star_runtime;
