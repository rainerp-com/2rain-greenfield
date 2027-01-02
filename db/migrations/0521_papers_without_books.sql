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
  PRIMARY KEY (tenant_id, environment_id, company_id, entity_id, record_id),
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

-- Company and type are both part of a paper's address. The 0506 callers gain a
-- company below, before 0521 takes a copy of their checks for the review.
CREATE FUNCTION north_star_internal.open_item_adopt_taxed(entity text, record uuid, of_company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record)
      AND a.company_id = of_company AND (a.tax_total > 0 OR north_star_internal.tax_owed_by_us(a.assessment_id)))
$$;

-- A use can touch the list at either end. Compare each end with records of its
-- own type, and keep uses that lead outside the list for the group check.
CREATE FUNCTION north_star_internal.open_item_uses_of(released uuid, of_company uuid, papers jsonb)
RETURNS TABLE(use_id uuid, source_entity text, source_id uuid, target_entity text, target_id uuid, amount numeric)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE storage jsonb; kind record; sources uuid[]; targets uuid[]; BEGIN
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT DISTINCT x.b#>>'{application,entityId}' AS entity, x.b#>>'{application,sourceRelationId}' AS source,
        x.b#>>'{application,targetRelationId}' AS target, x.b#>>'{application,amountFieldId}' AS amount,
        x.b#>>'{source,entityId}' AS source_type, x.b#>>'{target,entityId}' AS target_type
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.operation-catalog')->'operations') op
        CROSS JOIN LATERAL (VALUES (op->'openItem'), (op#>'{openItem,apply}')) x(b)
      WHERE x.b#>>'{application,entityId}' IS NOT NULL ORDER BY 1, 2, 3 LOOP
    SELECT array_agg((p->>'record')::uuid) FILTER (WHERE p->>'entity' = kind.source_type),
        array_agg((p->>'record')::uuid) FILTER (WHERE p->>'entity' = kind.target_type)
      INTO sources, targets FROM jsonb_array_elements(papers) p;
    IF sources IS NULL AND targets IS NULL THEN CONTINUE; END IF;
    RETURN QUERY EXECUTE (SELECT format('SELECT u.record_id, $4::text, u.%1$I, $5::text, u.%2$I, u.%3$I::numeric FROM north_star_module.%4$I u'
        ' WHERE (u.tenant_id, u.environment_id) = ($1, $2) AND u.legal_entity_id = $6 AND u.archived_at IS NULL'
        ' AND (u.%1$I = ANY ($3) OR u.%2$I = ANY ($7))',
        (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = kind.source),
        (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = kind.target),
        north_star_internal.ledger_bound_column(h, kind.amount), h->>'physicalTableName')
      FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = kind.entity)
      USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), sources, kind.source_type, kind.target_type, of_company, targets; END LOOP; END $$;

-- A matching draft in another company supplies neither figures nor a name.
CREATE FUNCTION north_star_internal.open_item_adopt_read(released uuid, papers jsonb, of_company uuid)
RETURNS TABLE(entity text, record uuid, company uuid, item jsonb, revision bigint, standing text, currency text,
  total numeric, applied numeric, balance numeric, day date, number text, party uuid, party_live boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; kind record; header jsonb; link jsonb; other jsonb; at jsonb; BEGIN
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT k.entity, k.item, w.records FROM (SELECT p->>'entity' AS entity, array_agg((p->>'record')::uuid) AS records
        FROM jsonb_array_elements(papers) p GROUP BY 1) w
      JOIN north_star_internal.open_item_issue_kinds(released) k ON k.entity = w.entity ORDER BY k.entity LOOP
    SELECT h INTO header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = kind.entity AND h ? 'legalEntity';
    SELECT r INTO link FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = kind.item->>'counterpartyRelationId';
    SELECT h INTO other FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = link->>'targetEntityId';
    IF header IS NULL OR other IS NULL THEN CONTINUE; END IF;
    SELECT jsonb_object_agg(c->>'canonicalFieldId', c->>'physicalName') INTO at FROM jsonb_array_elements(header->'columns') c;
    RETURN QUERY EXECUTE format('SELECT $4::text, h.record_id, h.legal_entity_id, $5::jsonb, h.revision::bigint,'
        ' (SELECT s.key FROM jsonb_each_text($5->''states'') s WHERE s.value = h.%1$I::text), h.%2$I::text, h.%3$I::numeric, h.%4$I::numeric, h.%5$I::numeric,'
        ' %6$s, btrim(h.%7$I::text), h.%8$I, EXISTS (SELECT FROM north_star_module.%9$I p WHERE (p.tenant_id, p.environment_id, p.record_id)'
        ' = (h.tenant_id, h.environment_id, h.%8$I) AND p.archived_at IS NULL %10$s) FROM north_star_module.%11$I h'
        ' WHERE (h.tenant_id, h.environment_id) = ($1, $2) AND h.legal_entity_id = $6 AND h.record_id = ANY ($3) AND h.archived_at IS NULL',
        at->>(kind.item->>'stateFieldId'), at->>(kind.item->>'currencyFieldId'), at->>(kind.item->>'totalFieldId'),
        at->>(kind.item->>'appliedFieldId'), at->>(kind.item->>'balanceFieldId'),
        CASE WHEN kind.item ? 'posting' THEN format('h.%I::date', at->>(kind.item#>>'{posting,documentDateFieldId}')) ELSE 'NULL::date' END,
        at->>(kind.item->>'numberFieldId'), link#>>'{relationColumn,physicalName}', other->>'physicalTableName',
        CASE WHEN other ? 'legalEntity' THEN 'AND p.legal_entity_id = h.legal_entity_id' ELSE '' END, header->>'physicalTableName')
      USING t, e, kind.records, kind.entity, kind.item, of_company; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_adopt_taxed(text, uuid, uuid),
  north_star_internal.open_item_uses_of(uuid, uuid, jsonb), north_star_internal.open_item_adopt_read(uuid, jsonb, uuid) FROM PUBLIC;

DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- Read the very same papers for the review, the consent, the locked
    -- press, the check on a single row and the check on a whole group.
    ('north_star_internal.open_item_adopt_check(uuid,uuid,date,jsonb,jsonb)',
      'open_item_adopt_read(released, papers)',
      'open_item_adopt_read(released, papers, of_company)'),
    ('north_star_internal.open_item_adopt_check(uuid,uuid,date,jsonb,jsonb)',
      'open_item_adopt_taxed(p.entity, p.record)',
      'open_item_adopt_taxed(p.entity, p.record, of_company)'),
    ('north_star_internal.open_item_adopt_check(uuid,uuid,date,jsonb,jsonb)',
      'ON (issued.tenant_id, issued.environment_id, issued.entity_id',
      'ON issued.company_id = of_company AND (issued.tenant_id, issued.environment_id, issued.entity_id'),
    ('north_star_internal.open_item_adopt_check(uuid,uuid,date,jsonb,jsonb)',
      'ON (carried.tenant_id, carried.environment_id, carried.entity_id',
      'ON carried.company_id = of_company AND (carried.tenant_id, carried.environment_id, carried.entity_id'),
    ('north_star_internal.open_item_adopt_check(uuid,uuid,date,jsonb,jsonb)',
      'open_item_uses_of(released, (SELECT array_agg(record) FROM listed))',
      'open_item_uses_of(released, of_company, papers)'),
    ('platform.open_item_adopt_group(uuid,integer,uuid,bigint,text,uuid,text,text)',
      'open_item_adopt_read(released, papers)',
      'open_item_adopt_read(released, papers, yes.company_id)'),
    ('platform.open_item_adopt_group(uuid,integer,uuid,bigint,text,uuid,text,text)',
      '= ($1, $2, $3) FOR NO KEY UPDATE',
      '= ($1, $2, $3) AND legal_entity_id = $4 FOR NO KEY UPDATE'),
    ('platform.open_item_adopt_group(uuid,integer,uuid,bigint,text,uuid,text,text)',
      'INTO one USING t, e, paper.record;',
      'INTO one USING t, e, paper.record, yes.company_id;'),
    ('north_star_internal.open_item_carried_with_its_money()',
      ', ARRAY[NEW.record_id]) u',
      ', NEW.company_id,
        jsonb_build_array(jsonb_build_object(''entity'', NEW.entity_id, ''record'', NEW.record_id))) u'),
    ('north_star_internal.open_item_carried_with_its_money()',
      'WHERE (d.tenant_id, d.environment_id, d.entity_id',
      'WHERE d.company_id = NEW.company_id AND (d.tenant_id, d.environment_id, d.entity_id'),
    ('north_star_internal.ledger_adopts_complete()',
      'open_item_adopt_read(released, papers) r JOIN platform.ledger_currencies k ON k.currency_code = r.currency
      LEFT JOIN',
      'open_item_adopt_read(released, papers, NEW.company_id) r JOIN platform.ledger_currencies k ON k.currency_code = r.currency
      LEFT JOIN'),
    ('north_star_internal.ledger_adopts_complete()',
      'open_item_adopt_read(released, papers) r JOIN platform.ledger_currencies k ON k.currency_code = r.currency GROUP BY 1, 2) p',
      'open_item_adopt_read(released, papers, NEW.company_id) r JOIN platform.ledger_currencies k ON k.currency_code = r.currency GROUP BY 1, 2) p'),
    ('north_star_internal.ledger_adopts_complete()',
      'LEFT JOIN platform.open_item_carry_ins c ON (c.tenant_id, c.environment_id, c.entity_id',
      'LEFT JOIN platform.open_item_carry_ins c ON c.company_id = NEW.company_id AND (c.tenant_id, c.environment_id, c.entity_id'),
    ('north_star_internal.ledger_adopts_complete()',
      'FROM platform.open_item_carry_ins c JOIN platform.ledger_lines l ON (l.tenant_id,',
      'FROM platform.open_item_carry_ins c JOIN platform.ledger_lines l ON l.company_id = c.company_id AND (l.tenant_id,'),
    ('north_star_internal.ledger_adopts_complete()',
      'IF written <> cardinality(NEW.adopts) THEN',
      'IF written <> cardinality(NEW.adopts)
    OR written <> (SELECT count(DISTINCT p->>''record'') FROM jsonb_array_elements(papers) p)
    OR written <> (SELECT count(*) FROM north_star_internal.open_item_adopt_read(released, papers, NEW.company_id)) THEN'),
    ('platform.open_item_adopt_agree(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'count(DISTINCT p->>''record'')',
      'count(DISTINCT (p->>''record'')::uuid)'),
    -- Older calls that carry only an ID must find exactly one live header
    -- under lock. With two, neither company is a safe guess.
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      'SELECT legal_entity_id FROM north_star_module.%I WHERE',
      'SELECT CASE WHEN count(*) = 1 THEN (array_agg(legal_entity_id))[1] END FROM (SELECT legal_entity_id FROM north_star_module.%I WHERE'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      'AND archived_at IS NULL FOR NO KEY UPDATE',
      'AND archived_at IS NULL FOR NO KEY UPDATE) locked'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      '(d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code)',
      'd.company_id=company AND (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code)'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'SELECT legal_entity_id FROM north_star_module.%I WHERE',
      'SELECT CASE WHEN count(*) = 1 THEN (array_agg(legal_entity_id))[1] END FROM (SELECT legal_entity_id FROM north_star_module.%I WHERE'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'AND archived_at IS NULL FOR NO KEY UPDATE',
      'AND archived_at IS NULL FOR NO KEY UPDATE) locked'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      '(d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code)',
      'd.company_id=company AND (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code)'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      'SELECT * INTO carried FROM platform.open_item_carry_ins c
        WHERE (c.tenant_id',
      'SELECT * INTO carried FROM platform.open_item_carry_ins c
        WHERE c.company_id=company AND (c.tenant_id'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      'WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id) = (t,e,item->>''entityId'',item_id); END IF;',
      'WHERE c.company_id=company AND (c.tenant_id,c.environment_id,c.entity_id,c.record_id) = (t,e,item->>''entityId'',item_id); END IF;'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'IF EXISTS (SELECT FROM platform.open_item_carry_ins c
      WHERE (c.tenant_id,c.environment_id,c.entity_id',
      'IF EXISTS (SELECT FROM platform.open_item_carry_ins c
      WHERE c.company_id=company AND (c.tenant_id,c.environment_id,c.entity_id'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'IF EXISTS (SELECT FROM platform.open_item_carry_ins c WHERE (c.tenant_id,c.environment_id,c.entity_id',
      'IF EXISTS (SELECT FROM platform.open_item_carry_ins c WHERE c.company_id=company AND (c.tenant_id,c.environment_id,c.entity_id'),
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
      IF prior.not_posted = ''booksNotStarted'' AND north_star_internal.open_item_adopt_taxed(item->>''entityId'', item_id, company) THEN
        RAISE EXCEPTION ''openItemPost.voidTaxBeforeBooks''; END IF;
      IF EXISTS (SELECT FROM north_star_internal.open_item_uses_of(released, company,
          jsonb_build_array(jsonb_build_object(''entity'', item->>''entityId'', ''record'', item_id)))) THEN RAISE EXCEPTION ''openItem.applied''; END IF;
      disposition := prior.not_posted;'),
    ('north_star_internal.open_item_post_v1(uuid,uuid,text,uuid)',
      '  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,',
      '  IF reason = ''openItem.void'' THEN
    UPDATE platform.open_item_old_numbers c SET released_at = clock_timestamp(), release_grant_id = grant_key
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id) = (t,e,item->>''entityId'',item_id) AND c.company_id = company AND c.released_at IS NULL; END IF;
  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,'),
    -- A payment in another currency plans two entries only where it is booked; what was booked is always planned back.
    ('north_star_internal.currency_paper_plan(uuid,text,uuid[],uuid)', 'AND c.books_start IS NOT NULL FOR NO KEY UPDATE',
      'AND (undoing IS NOT NULL OR north_star_internal.books_begun(company)) FOR NO KEY UPDATE'),
    -- Asking for an online payment: a paper outside the books is as it should be until they begin.
    ('north_star_internal.pay_stand(uuid,text,uuid,boolean)', '(SELECT b.books_start IS NOT NULL FROM platform.ledger_companies b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company))', 'north_star_internal.books_begun(company)'),
    -- The open bill of another program, where no books have begun: its number is kept, and no entry is written.
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'l WHERE (l.tenant_id,l.environment_id,l.%I)=($1,$2,$3)',
      'l WHERE (l.tenant_id,l.environment_id,l.%I)=($1,$2,$3) AND l.legal_entity_id=$4'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'INTO lines_left USING t,e,item_id;', 'INTO lines_left USING t,e,item_id,company;'),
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

DROP FUNCTION north_star_internal.open_item_adopt_taxed(text, uuid),
  north_star_internal.open_item_uses_of(uuid, uuid[]), north_star_internal.open_item_adopt_read(uuid, jsonb);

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
CREATE FUNCTION platform.books_first_day_of(released uuid, entity text, record uuid, of_company uuid DEFAULT NULL) RETURNS TABLE (begun boolean, sets_up boolean, reads boolean, day_set boolean, eve boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); held text; owner uuid; BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id) = (t, e) AND NOT north_star_internal.books_begun(c.company_id)) THEN RETURN; END IF;
  SELECT h->>'physicalTableName' INTO held FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  IF held IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT CASE WHEN count(*) = 1 THEN (array_agg(h.legal_entity_id))[1] END FROM north_star_module.%I h'
      ' WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3) AND ($4::uuid IS NULL OR h.legal_entity_id = $4)', held)
    INTO owner USING t, e, record, of_company;
  IF owner IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT f.begun, f.sets_up, f.reads, f.day_set, f.eve FROM platform.books_first_day(owner) f; END $$;

REVOKE ALL ON FUNCTION north_star_internal.books_begun(uuid, boolean),
  north_star_internal.open_item_old_number_free(uuid, text, uuid, text, text, boolean),
  platform.books_first_day(uuid), platform.books_first_day_of(uuid, text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.books_first_day(uuid), platform.books_first_day_of(uuid, text, uuid, uuid) TO north_star_runtime;
