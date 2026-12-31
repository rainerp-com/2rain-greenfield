-- ADOPT-1, slice 1: a paper that was issued before the books began enters them as itself: whole, on the
-- day before they begin, together with every paper that holds its money. Until now 0155 let one in with what
-- was left on it (`adopt`, which no door ever led to); after an older use was taken off, papers and account
-- then stood apart and nobody was told.
--
-- 1. platform.open_item_adopt_yeses: one yes of one person for an exact list of groups. Nobody changes it, no
--    login reads or writes it. It ends after 24 hours. While the first day, an account, the design or a
--    right of that person is another it sleeps: nothing enters by it, and it wakes once that is put back.
-- 2. platform.open_item_adopt_agree: uses up the confirmation of the press, holds the list against the books
--    and keeps the yes. platform.open_item_adopt_group: one group of it, in one transaction: one grant, one
--    entry, one row and one note for each paper. EXECUTE for the runtime login; both ask the right to set up
--    the books and to issue each kind of paper in the list. No right is new.
-- 3. The rule of the group stands on the row of the note, so it is asked for every way in: no live use lies
--    between a paper that is in the books and one that is not.
-- 4. ledger_entry_plans.adopts: the papers a transaction said it will bring in. Nothing else is written beside
--    them, and at commit each has its one entry and together they come to what is open on them.
-- 5. platform.open_item_carry_in brings in bills of another program (`create`) and nothing else.

CREATE TABLE platform.open_item_adopt_yeses (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  yes_id uuid NOT NULL,
  company_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  release_id uuid NOT NULL,
  operation_id text NOT NULL,
  channel text NOT NULL,
  grant_id uuid NOT NULL UNIQUE,
  books_start date NOT NULL CHECK (isfinite(books_start)),
  accounts jsonb NOT NULL CHECK (jsonb_typeof(accounts) = 'array'),
  groups jsonb NOT NULL CHECK (jsonb_typeof(groups) = 'array' AND jsonb_array_length(groups) > 0),
  given_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '24 hours' CHECK (ends_at > given_at),
  PRIMARY KEY (tenant_id, environment_id, yes_id),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies(tenant_id, environment_id, company_id),
  FOREIGN KEY (tenant_id, environment_id, grant_id) REFERENCES platform.ledger_approval_grants(tenant_id, environment_id, grant_id)
);
ALTER TABLE platform.open_item_adopt_yeses ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_adopt_yeses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_adopt_yeses FROM PUBLIC;
CREATE TRIGGER open_item_adopt_yeses_immutable BEFORE DELETE OR UPDATE ON platform.open_item_adopt_yeses
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_append_only();
CREATE TRIGGER open_item_adopt_yeses_no_truncate BEFORE TRUNCATE ON platform.open_item_adopt_yeses
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.open_item_adopt_yeses
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
-- No program writes the table for a person (0469): asked again behind the last new table. How long it is kept (0486): the
-- list says what the papers came to that it brought into the books.
SELECT north_star_internal.program_guard_tables();
SELECT north_star_internal.erasing_answer('open_item_adopt_yeses', 'a booking in the books', false, 'what stands beside a booking in the books',
  '', '', 'groups', 'accounts books_start channel operation_id');

-- What older papers stand against, in one place. The owner may say otherwise (question 2 of the design); the
-- writer takes no other account for them until then.
CREATE FUNCTION north_star_internal.open_item_adopt_against() RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT 'northstar.ledger:role.opening_balance' $$;

-- Sales tax inside a paper: on its total, or owed by the company itself, which is on no total. Refused by name
-- until an accountant has said how it comes in.
CREATE FUNCTION north_star_internal.open_item_adopt_taxed(entity text, record uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record)
      AND (a.tax_total > 0 OR north_star_internal.tax_owed_by_us(a.assessment_id)))
$$;

-- Every live use at which one of these papers stands, by the design of this release: a use has two ends.
CREATE FUNCTION north_star_internal.open_item_uses_of(released uuid, records uuid[])
RETURNS TABLE(use_id uuid, source_entity text, source_id uuid, target_entity text, target_id uuid, amount numeric)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE storage jsonb; kind record; BEGIN
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT DISTINCT x.b#>>'{application,entityId}' AS entity, x.b#>>'{application,sourceRelationId}' AS source,
        x.b#>>'{application,targetRelationId}' AS target, x.b#>>'{application,amountFieldId}' AS amount,
        x.b#>>'{source,entityId}' AS source_type, x.b#>>'{target,entityId}' AS target_type
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.operation-catalog')->'operations') op
        CROSS JOIN LATERAL (VALUES (op->'openItem'), (op#>'{openItem,apply}')) x(b)
      WHERE x.b#>>'{application,entityId}' IS NOT NULL ORDER BY 1, 2, 3 LOOP
    RETURN QUERY EXECUTE (SELECT format('SELECT u.record_id, $4::text, u.%1$I, $5::text, u.%2$I, u.%3$I::numeric FROM north_star_module.%4$I u'
        ' WHERE (u.tenant_id, u.environment_id) = ($1, $2) AND u.archived_at IS NULL AND (u.%1$I = ANY ($3) OR u.%2$I = ANY ($3))',
        (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = kind.source),
        (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = kind.target),
        north_star_internal.ledger_bound_column(h, kind.amount), h->>'physicalTableName')
      FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = kind.entity)
      USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), records, kind.source_type, kind.target_type; END LOOP; END $$;

-- Each kind of paper as its ISSUE knows it: side, direction, fields and rule. No type has to declare anything
-- else to enter. `permission`: every right by which one of that kind may be issued.
CREATE FUNCTION north_star_internal.open_item_issue_kinds(released uuid)
RETURNS TABLE(entity text, item jsonb, permissions text[])
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.b#>>'{item,entityId}', (array_agg(x.b->'item' ORDER BY op->>'operationId' COLLATE "C"))[1], array_agg(op->>'permissionId')
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op
      CROSS JOIN LATERAL (VALUES (op->'openItem'), (op#>'{openItem,issue}')) x(b)
    WHERE op->>'lifecycle' = 'active' AND x.b->>'bindingVersion' LIKE 'openItem.issue/%' AND x.b#>>'{item,entityId}' IS NOT NULL
    GROUP BY 1
$$;

-- The stored papers of a list as they are now, by the columns their issue names.
CREATE FUNCTION north_star_internal.open_item_adopt_read(released uuid, papers jsonb)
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
        ' WHERE (h.tenant_id, h.environment_id) = ($1, $2) AND h.record_id = ANY ($3) AND h.archived_at IS NULL',
        at->>(kind.item->>'stateFieldId'), at->>(kind.item->>'currencyFieldId'), at->>(kind.item->>'totalFieldId'),
        at->>(kind.item->>'appliedFieldId'), at->>(kind.item->>'balanceFieldId'),
        CASE WHEN kind.item ? 'posting' THEN format('h.%I::date', at->>(kind.item#>>'{posting,documentDateFieldId}')) ELSE 'NULL::date' END,
        at->>(kind.item->>'numberFieldId'), link#>>'{relationColumn,physicalName}', other->>'physicalTableName',
        CASE WHEN other ? 'legalEntity' THEN 'AND p.legal_entity_id = h.legal_entity_id' ELSE '' END, header->>'physicalTableName')
      USING t, e, kind.records, kind.entity, kind.item; END LOOP; END $$;

-- The two accounts of older papers of one side in one currency, found as the issue finds what a customer owes.
CREATE FUNCTION north_star_internal.open_item_adopt_account(company uuid, role text, currency text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); account uuid; candidates uuid[]; BEGIN
  SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, role) AND b.qualifier IS NULL
      AND (b.currency_code = currency OR b.currency_code IS NULL) ORDER BY b.currency_code NULLS LAST LIMIT 1;
  IF account IS NULL THEN
    SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
      JOIN platform.ledger_companies c USING (tenant_id, environment_id, company_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, role) AND a.active
        AND north_star_internal.currency_fits(a, c.home_currency, currency);
    IF cardinality(candidates) > 1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %', role; END IF;
    account := candidates[1]; END IF;
  IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % ', role; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id, a.kind_role_id) =
      (t, e, company, account, role) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
  RETURN account; END $$;

-- Whether these papers can enter now, as they were agreed to: asked before the yes is kept, and again for a
-- group behind its locks. The first thing in the way is named, with the paper. `papers`: the group, type, ID,
-- revision, total and what is left of each. Returns the facts of each paper with the side of its own line.
CREATE FUNCTION north_star_internal.open_item_adopt_check(released uuid, of_company uuid, start date, accounts jsonb, papers jsonb)
RETURNS TABLE(entity text, record uuid, item jsonb, revision bigint, currency text, minor bigint, side text, day date, number text, party uuid,
  control uuid, against uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; facts jsonb; bad record; known jsonb; BEGIN
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, of_company);
  IF books.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF books.books_start IS DISTINCT FROM start THEN RAISE EXCEPTION 'openItemAdopt.yesEnded: day'; END IF;
  IF books.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  IF books.closed_through >= start - 1 THEN RAISE EXCEPTION 'ledger.closedBooks: %', books.closed_through; END IF;
  IF start - 1 > north_star_internal.ledger_business_day(of_company, clock_timestamp()) THEN
    RAISE EXCEPTION 'openItemCarryIn.cutoverNotReached: %', start - 1; END IF;

  WITH may AS MATERIALIZED (SELECT k.entity, (SELECT bool_or(north_star_internal.ledger_may(of_company, one, k.entity)) FROM unnest(k.permissions) one) AS permitted
      FROM north_star_internal.open_item_issue_kinds(released) k)
  SELECT coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('permitted', m.permitted, 'places', c.minor_unit)), '[]') INTO facts
    FROM north_star_internal.open_item_adopt_read(released, papers) r JOIN may m ON m.entity = r.entity
    LEFT JOIN platform.ledger_currencies c ON c.currency_code = r.currency;

  SELECT q.record, q.why INTO bad FROM (SELECT p.record, CASE
      -- Not there, of another company, or of a kind this person may not issue: one answer, which tells nothing.
      WHEN f.record IS NULL OR f.company IS DISTINCT FROM of_company OR f.permitted IS NOT TRUE THEN 'openItemAdopt.paperUnavailable'
      WHEN carried.grant_id IS NOT NULL OR issued.entry_id IS NOT NULL THEN 'openItemAdopt.alreadyIn'
      WHEN f.standing = 'void' THEN 'openItemAdopt.paperVoid'
      WHEN issued.grant_id IS NULL OR f.standing IS NULL OR f.standing NOT IN ('open', 'partiallySettled', 'settled') THEN 'openItemAdopt.notIssued'
      WHEN NOT f.item ? 'posting' OR issued.not_posted = 'undeclared' THEN 'openItemAdopt.neverBooked'
      WHEN issued.not_posted IS DISTINCT FROM 'booksNotStarted' OR coalesce(f.total, 0) <= 0 THEN 'openItemAdopt.nothingOnIt'
      WHEN (f.revision, f.total, f.balance) IS DISTINCT FROM (p.revision, p.total, p.left) THEN 'openItemAdopt.paperChanged'
      WHEN f.day IS NULL OR f.day >= start THEN 'openItemAdopt.datedInsideTheBooks'
      WHEN f.party_live IS NOT TRUE THEN 'openItemAdopt.nameUnavailable'
      WHEN north_star_internal.open_item_adopt_taxed(p.entity, p.record) THEN 'openItemAdopt.taxInside'
      WHEN (f.item->>'side' IN ('debit', 'credit') AND f.item->>'direction' IN ('receivable', 'payable')) IS NOT TRUE
        OR f.places IS NULL OR f.total <> round(f.total, f.places) OR f.number IS NULL OR f.number = '' THEN 'openItemAdopt.kindUnknown' END AS why
    FROM jsonb_to_recordset(papers) p("group" integer, entity text, record uuid, revision bigint, total numeric, "left" numeric)
    LEFT JOIN jsonb_to_recordset(facts) f(entity text, record uuid, company uuid, item jsonb, permitted boolean, revision bigint, standing text,
        total numeric, balance numeric, day date, number text, party_live boolean, places smallint)
      ON (f.entity, f.record) = (p.entity, p.record)
    LEFT JOIN platform.open_item_post_dispositions issued ON (issued.tenant_id, issued.environment_id, issued.entity_id, issued.record_id, issued.reason_code)
      = (t, e, p.entity, p.record, 'openItem.issue')
    LEFT JOIN platform.open_item_post_dispositions carried ON (carried.tenant_id, carried.environment_id, carried.entity_id, carried.record_id, carried.reason_code)
      = (t, e, p.entity, p.record, 'openItem.carryIn')) q WHERE q.why IS NOT NULL ORDER BY q.record LIMIT 1;
  IF bad.why IS NOT NULL THEN RAISE EXCEPTION '%: %', bad.why, bad.record; END IF;

  -- Papers that hold each other's money enter together, and each says of its money what its uses say.
  WITH listed AS (SELECT * FROM jsonb_to_recordset(papers) p("group" integer, entity text, record uuid)),
    uses AS MATERIALIZED (SELECT * FROM north_star_internal.open_item_uses_of(released, (SELECT array_agg(record) FROM listed))),
    ends AS (SELECT u.use_id, u.source_entity AS entity, u.source_id AS record, u.target_entity AS other_entity, u.target_id AS other, u.amount FROM uses u
      UNION ALL SELECT u.use_id, u.target_entity, u.target_id, u.source_entity, u.source_id, u.amount FROM uses u)
  SELECT q.record, q.why INTO bad FROM (SELECT l.record, CASE WHEN EXISTS (SELECT FROM ends x WHERE (x.entity, x.record) = (l.entity, l.record) AND NOT EXISTS (SELECT FROM listed o
          WHERE (o.entity, o.record, o."group") = (x.other_entity, x.other, l."group"))) THEN 'openItemAdopt.usedOutside'
      WHEN (f.applied, f.total - f.balance) IS DISTINCT FROM (s.used, s.used) THEN 'openItemAdopt.figuresDiffer'
      -- An older use has no worth at home, so such a paper could take no new money and never lose the use.
      WHEN s.used > 0 AND books.home_currency <> f.currency THEN 'openItemAdopt.useInOtherCurrency' END AS why
    FROM listed l JOIN jsonb_to_recordset(facts) f(entity text, record uuid, currency text, total numeric, applied numeric, balance numeric)
      ON (f.entity, f.record) = (l.entity, l.record)
    CROSS JOIN LATERAL (SELECT coalesce(sum(x.amount), 0) AS used FROM ends x WHERE (x.entity, x.record) = (l.entity, l.record)) s) q
    WHERE q.why IS NOT NULL ORDER BY q.record LIMIT 1;
  IF bad.why IS NOT NULL THEN RAISE EXCEPTION '%: %', bad.why, bad.record; END IF;

  -- The accounts that were read: each that is needed here is among them, and still the one the books would take.
  SELECT coalesce(jsonb_agg(jsonb_build_object('direction', k.direction, 'currency', k.currency,
      'control', north_star_internal.open_item_adopt_account(of_company, 'northstar.ledger:role.' || k.direction, k.currency),
      'against', north_star_internal.open_item_adopt_account(of_company, north_star_internal.open_item_adopt_against(), k.currency))
      ORDER BY k.direction COLLATE "C", k.currency COLLATE "C"), '[]') INTO known
    FROM (SELECT DISTINCT f#>>'{item,direction}' AS direction, f->>'currency' AS currency FROM jsonb_array_elements(facts) f) k;
  IF EXISTS (SELECT FROM jsonb_array_elements(known) k WHERE NOT accounts @> jsonb_build_array(k)) THEN RAISE EXCEPTION 'openItemAdopt.yesEnded: accounts'; END IF;

  RETURN QUERY SELECT f.entity, f.record, f.item, f.revision, f.currency, north_star_internal.ledger_minor_units(f.total, f.places),
      CASE WHEN (f.item->>'side' = 'debit') = (f.item->>'direction' = 'receivable') THEN 'D' ELSE 'C' END, f.day, f.number, f.party,
      (k->>'control')::uuid, (k->>'against')::uuid
    FROM jsonb_to_recordset(facts) f(entity text, record uuid, item jsonb, revision bigint, currency text, total numeric, places smallint, day date, number text, party uuid)
    JOIN jsonb_array_elements(known) k ON (k->>'direction', k->>'currency') = (f.item->>'direction', f.currency)
    ORDER BY f.record; END $$;

-- One yes for many papers. What was attested is the list itself, so nothing is worked out here that the person
-- did not read; what does not hold is refused, and no yes is kept.
CREATE FUNCTION platform.open_item_adopt_agree(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; start date; invocation uuid; locked text; stored bigint; papers jsonb; yes platform.open_item_adopt_yeses; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number' OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'booksStart' - 'accounts' - 'groups' <> '{}'
     OR jsonb_typeof(args->'accounts') IS DISTINCT FROM 'array' OR jsonb_typeof(args->'groups') IS DISTINCT FROM 'array'
     OR EXISTS (SELECT FROM jsonb_array_elements(args->'groups') g WHERE jsonb_typeof(g) <> 'array') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid; start := north_star_internal.ledger_civil_date(args->>'booksStart');
  IF start IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(args->'groups') g, jsonb_array_elements(g) p
      WHERE jsonb_typeof(p) <> 'object' OR p - 'entity' - 'record' - 'revision' - 'total' - 'left' <> '{}'
        OR coalesce(p->>'entity', '') = '' OR coalesce(p->>'record', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        OR jsonb_typeof(p->'revision') IS DISTINCT FROM 'number' OR (p->>'revision') !~ '^[1-9][0-9]{0,17}$'
        OR coalesce(p->>'total', '') !~ '^[0-9]{1,18}([.][0-9]{1,6})?$' OR coalesce(p->>'left', '') !~ '^[0-9]{1,18}([.][0-9]{1,6})?$') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- A group is one transaction, so it stays small; a paper stands in one group, once.
  IF EXISTS (SELECT FROM jsonb_array_elements(args->'groups') g WHERE jsonb_array_length(g) NOT BETWEEN 1 AND 250) THEN RAISE EXCEPTION 'openItemAdopt.groupSize: 250'; END IF;
  SELECT jsonb_agg(p || jsonb_build_object('group', g.n)) INTO papers FROM jsonb_array_elements(args->'groups') WITH ORDINALITY g(one, n), jsonb_array_elements(g.one) p;
  IF papers IS NULL OR jsonb_array_length(papers) > 10000 THEN RAISE EXCEPTION 'openItemAdopt.listSize: 10000'; END IF;
  IF (SELECT count(DISTINCT p->>'record') FROM jsonb_array_elements(papers) p) <> jsonb_array_length(papers) THEN RAISE EXCEPTION 'openItemAdopt.paperTwice'; END IF;

  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_older_papers', released, expected_fence, operation, request_key, input, channel);
  -- A person says this yes themselves: it stands for a day, and nobody watches the presses it is used by.
  IF NOT EXISTS (SELECT FROM platform.ledger_approval_grants a WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, grant_key) AND a.principal_id = a.human_id)
    THEN RAISE EXCEPTION 'openItemAdopt.needsAPerson'; END IF;
  SELECT a.policy_epoch, a.revision INTO locked, stored FROM north_star_internal.ledger_operation_access(company, released, expected_fence, true) a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  PERFORM north_star_internal.open_item_adopt_check(released, company, start, args->'accounts', papers);
  INSERT INTO platform.open_item_adopt_yeses (tenant_id, environment_id, yes_id, company_id, principal_id, release_id, operation_id, channel, grant_id, books_start, accounts, groups)
    VALUES (t, e, gen_random_uuid(), company, nullif(current_setting('north_star.principal_id', true), '')::uuid, released, operation, channel, grant_key,
      start, args->'accounts', args->'groups') RETURNING * INTO yes;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked, 'revision', stored, 'yes', yes.yes_id,
    'endsAt', to_char(yes.ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'groups', jsonb_array_length(yes.groups), 'papers', jsonb_array_length(papers),
    'changes', jsonb_build_array(jsonb_build_object('fact', 'olderPapersAgreed', 'old', NULL, 'new', yes.yes_id))); END $$;

-- The locks of a group are held: from here on its transaction writes the entries of these papers and no other.
CREATE FUNCTION north_star_internal.ledger_plan_adopts(company uuid, papers uuid[]) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF coalesce(current_setting('north_star.ledger_entry_written', true), '') <> ''
     OR EXISTS (SELECT FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) = (t, e, pg_current_xact_id()))
     OR EXISTS (SELECT FROM platform.ledger_entry_counters n WHERE (n.tenant_id, n.environment_id) = (t, e)
        AND n.last_number > 0 AND n.xmin = pg_current_xact_id()::xid) THEN RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences, adopts) VALUES (t, e, company, '{}', '{}', papers); END $$;

-- One group of a yes, whole or not at all. The order of the locks is that of every use and void: the design,
-- the rights, the turn of the customer or supplier, the papers by their ID, the company's books.
CREATE FUNCTION platform.open_item_adopt_group(yes_key uuid, group_number integer, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  yes platform.open_item_adopt_yeses; papers jsonb; records uuid[]; parties uuid[]; storage jsonb; paper record; locked text; stored bigint;
  invocation uuid := gen_random_uuid(); one uuid; entry uuid; at integer := 0; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO yes FROM platform.open_item_adopt_yeses y WHERE (y.tenant_id, y.environment_id, y.yes_id) = (t, e, yes_key);
  IF NOT FOUND OR (yes.principal_id, yes.operation_id, yes.channel) IS DISTINCT FROM (nullif(current_setting('north_star.principal_id', true), '')::uuid, operation, channel)
    THEN RAISE EXCEPTION 'openItemAdopt.yesUnavailable'; END IF;
  IF clock_timestamp() >= yes.ends_at THEN RAISE EXCEPTION 'openItemAdopt.yesEnded: time'; END IF;
  IF yes.release_id IS DISTINCT FROM released THEN RAISE EXCEPTION 'openItemAdopt.yesEnded: design'; END IF;
  papers := yes.groups->(group_number - 1);
  IF papers IS NULL OR group_number < 1 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT array_agg((p->>'record')::uuid ORDER BY (p->>'record')::uuid), jsonb_agg(p || '{"group":1}') INTO records, papers FROM jsonb_array_elements(papers) p;
  SELECT a.policy_epoch, a.revision INTO locked, stored FROM north_star_internal.ledger_operation_access(yes.company_id, released, expected_fence, true) a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;

  SELECT array_agg(DISTINCT r.party) INTO parties FROM north_star_internal.open_item_adopt_read(released, papers) r;
  FOR paper IN SELECT DISTINCT 'northstar.openitem:counterparty:' || t || ':' || e || ':' || yes.company_id || ':' || p AS turn FROM unnest(parties) p ORDER BY 1 LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(paper.turn, 0)); END LOOP;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR paper IN SELECT (p->>'record')::uuid AS record, h->>'physicalTableName' AS place FROM jsonb_array_elements(papers) p
      JOIN jsonb_array_elements(storage->'entities') h ON h->>'entityId' = p->>'entity' ORDER BY 1 LOOP
    EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) FOR NO KEY UPDATE', paper.place)
      INTO one USING t, e, paper.record; END LOOP;
  PERFORM north_star_internal.ledger_plan_adopts(yes.company_id, records);

  -- Everything is read again now that nobody else can change it.
  FOR paper IN SELECT * FROM north_star_internal.open_item_adopt_check(released, yes.company_id, yes.books_start, yes.accounts, papers) LOOP
    IF paper.party <> ALL (parties) THEN RAISE EXCEPTION 'openItemAdopt.paperChanged: %', paper.record; END IF;
    at := at + 1; one := gen_random_uuid();
    INSERT INTO platform.open_item_approval_grants (tenant_id, environment_id, grant_id, capability_id, principal_id, human_id, release_id, fence, operation_id,
        request_key, input, channel)
      VALUES (t, e, one, 'northstar.openitem:capability.open_item_adopt', yes.principal_id, yes.principal_id, released, expected_fence, operation, request_key,
        jsonb_build_object('recordId', paper.record, 'expectedRevision', paper.revision, 'arguments', jsonb_build_object('yes', yes_key, 'group', group_number)), channel);
    UPDATE platform.open_item_approval_grants a SET consumed_at = clock_timestamp(), invocation_id = invocation, consumed_xact = pg_current_xact_id()
      WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, one);
    -- The void of a paper takes number 2 of its entries, so those of one press are 1, 3, 5 and on.
    entry := north_star_internal.ledger_write_entry(released, yes.company_id, 'opening', jsonb_build_object('civil', to_char(yes.books_start - 1, 'YYYY-MM-DD')), paper.currency,
      (SELECT jsonb_agg(jsonb_build_object('accountId', l.account, 'roleId', l.role, 'side', l.side, 'amount', paper.minor) ORDER BY l.role)
        FROM (VALUES (paper.control, 'northstar.ledger:role.' || (paper.item->>'direction'), paper.side),
          (paper.against, north_star_internal.open_item_adopt_against(), CASE paper.side WHEN 'D' THEN 'C' ELSE 'D' END)) l(account, role, side)),
      jsonb_build_object('sourceTypeId', paper.entity, 'recordId', paper.record, 'sourceHeaderRevision', paper.revision, 'sourceLineSetVersion', 0,
        'ruleId', paper.item#>>'{posting,id}', 'ruleVersion', paper.item#>'{posting,version}', 'reasonCode', 'openItem.carryIn',
        'operationReceiptId', invocation, 'entryOrdinal', 2 * at - 1, 'grantId', one), NULL);
    INSERT INTO platform.open_item_carry_ins (tenant_id, environment_id, company_id, entity_id, record_id, mode, number_scope, legacy_number, document_date,
        currency_code, outstanding, grant_id, entry_id)
      VALUES (t, e, yes.company_id, paper.entity, paper.record, 'adopt', CASE WHEN paper.item->>'direction' = 'payable' THEN paper.party
        ELSE '00000000-0000-0000-0000-000000000000'::uuid END, paper.number, paper.day, paper.currency, paper.minor, one, entry);
    INSERT INTO platform.open_item_post_dispositions (tenant_id, environment_id, company_id, entity_id, record_id, reason_code, grant_id, entry_id, currency_code, not_posted)
      VALUES (t, e, yes.company_id, paper.entity, paper.record, 'openItem.carryIn', one, entry, paper.currency, NULL); END LOOP;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked, 'revision', stored, 'company', yes.company_id, 'papers', at,
    'changes', jsonb_build_array(jsonb_build_object('fact', 'olderPapersBroughtIn', 'old', NULL, 'new', at::text))); END $$;

-- The rule of the group, on the row of the note: whoever wrote it, by whatever kind of yes.
CREATE FUNCTION north_star_internal.open_item_carried_with_its_money() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE outside uuid; BEGIN
  SELECT x.other INTO outside FROM north_star_internal.open_item_uses_of((SELECT g.release_id FROM platform.open_item_approval_grants g
        WHERE (g.tenant_id, g.environment_id, g.grant_id) = (NEW.tenant_id, NEW.environment_id, NEW.grant_id)), ARRAY[NEW.record_id]) u
      CROSS JOIN LATERAL (VALUES (u.source_entity, u.source_id, u.target_entity, u.target_id), (u.target_entity, u.target_id, u.source_entity, u.source_id)) x(entity, record, other_entity, other)
    WHERE (x.entity, x.record) = (NEW.entity_id, NEW.record_id) AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d
      WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (NEW.tenant_id, NEW.environment_id, x.other_entity, x.other)
        AND d.reason_code IN ('openItem.issue', 'openItem.carryIn') AND d.entry_id IS NOT NULL) LIMIT 1;
  IF outside IS NOT NULL THEN RAISE EXCEPTION 'openItemAdopt.usedOutside: %', NEW.record_id; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER open_item_carried_with_its_money AFTER INSERT ON platform.open_item_post_dispositions DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.reason_code = 'openItem.carryIn') EXECUTE FUNCTION north_star_internal.open_item_carried_with_its_money();

-- The plan names its papers, and holds its transaction to them.
ALTER TABLE north_star_internal.ledger_entry_plans ADD COLUMN adopts uuid[] NOT NULL DEFAULT '{}';
CREATE FUNCTION north_star_internal.ledger_adopts_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE written integer; released uuid; papers jsonb; BEGIN
  SELECT count(*), (array_agg(g.release_id))[1], jsonb_agg(jsonb_build_object('entity', d.entity_id, 'record', d.record_id)) INTO written, released, papers
    FROM platform.open_item_post_dispositions d
    JOIN platform.open_item_approval_grants g ON (g.tenant_id, g.environment_id, g.grant_id) = (d.tenant_id, d.environment_id, d.grant_id)
      AND g.capability_id = 'northstar.openitem:capability.open_item_adopt' AND g.consumed_xact = NEW.planned_xact
    JOIN platform.open_item_carry_ins c ON (c.tenant_id, c.environment_id, c.company_id, c.entity_id, c.record_id, c.grant_id, c.entry_id, c.mode)
      = (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id, d.grant_id, d.entry_id, 'adopt')
    JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id, x.source_type_id, x.record_id, x.entry_kind, x.reason_code)
      = (d.tenant_id, d.environment_id, d.company_id, d.entry_id, d.entity_id, d.record_id, 'opening', 'openItem.carryIn')
      AND x.accounting_date = (SELECT b.books_start - 1 FROM platform.ledger_companies b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id))
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.reason_code) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, 'openItem.carryIn')
      AND d.record_id = ANY (NEW.adopts);
  IF written <> cardinality(NEW.adopts) THEN RAISE EXCEPTION 'openItemAdopt.entryMissing'; END IF;
  -- Each came in with its total, never with what was left on it.
  IF EXISTS (SELECT FROM north_star_internal.open_item_adopt_read(released, papers) r JOIN platform.ledger_currencies k ON k.currency_code = r.currency
      LEFT JOIN platform.open_item_carry_ins c ON (c.tenant_id, c.environment_id, c.entity_id, c.record_id) = (NEW.tenant_id, NEW.environment_id, r.entity, r.record)
      WHERE c.outstanding IS DISTINCT FROM r.total * power(10::numeric, k.minor_unit)) THEN RAISE EXCEPTION 'openItemAdopt.notWhole'; END IF;
  -- What the entries put on the accounts of customers and suppliers is what stands open on the papers, to the cent.
  IF EXISTS (SELECT FROM (SELECT r.item->>'direction' AS direction, r.currency,
          sum(CASE WHEN (r.item->>'side' = 'debit') = (r.item->>'direction' = 'receivable') THEN r.balance ELSE -r.balance END * power(10::numeric, k.minor_unit)) AS open
        FROM north_star_internal.open_item_adopt_read(released, papers) r JOIN platform.ledger_currencies k ON k.currency_code = r.currency GROUP BY 1, 2) p
      FULL JOIN (SELECT split_part(l.role_id, 'role.', 2) AS direction, l.currency_code AS currency, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS booked
        FROM platform.open_item_carry_ins c JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (c.tenant_id, c.environment_id, c.entry_id)
        WHERE (c.tenant_id, c.environment_id, c.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id) AND c.record_id = ANY (NEW.adopts)
          AND l.role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable') GROUP BY 1, 2) b USING (direction, currency)
      WHERE p.open IS DISTINCT FROM b.booked) THEN RAISE EXCEPTION 'openItemAdopt.accountDiffers'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ledger_adopts_complete AFTER INSERT ON north_star_internal.ledger_entry_plans DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.adopts <> '{}'::uuid[]) EXECUTE FUNCTION north_star_internal.ledger_adopts_complete();

DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- Such a plan stands alone: each named paper once, and no other entry of any kind.
    ('north_star_internal.ledger_entry_planned(uuid,text,jsonb,jsonb,uuid)',
      'SELECT CASE WHEN provenance->>''reasonCode'' LIKE ''currency.%''',
      'SELECT CASE WHEN cardinality(s.adopts) > 0 THEN coalesce(s.company_id = company AND kind = ''opening'' AND original IS NULL
      AND provenance->>''reasonCode'' = ''openItem.carryIn'' AND (provenance->>''recordId'')::uuid = ANY (s.adopts), false)
    WHEN provenance->>''reasonCode'' LIKE ''currency.%'''),
    -- A grant of a group without the note of its paper is refused, as for an issue.
    ('north_star_internal.open_item_verify_post()',
      '''northstar.openitem:capability.open_item_carry_in'') THEN', '''northstar.openitem:capability.open_item_carry_in'',''northstar.openitem:capability.open_item_adopt'') THEN'),
    -- The receipt of such a press stands on the company of its yes, once for the whole group.
    ('north_star_internal.open_item_grant_receipt()',
      '  IF NEW.invocation_id IS NOT NULL AND NEW.capability_id = ''northstar.openitem:capability.open_item_apply''',
      '  IF NEW.capability_id = ''northstar.openitem:capability.open_item_adopt'' THEN
    SELECT y.company_id::text INTO confirmed FROM platform.open_item_adopt_yeses y
      WHERE (y.tenant_id, y.environment_id, y.yes_id) = (NEW.tenant_id, NEW.environment_id, (NEW.input#>>''{arguments,yes}'')::uuid); END IF;
  IF NEW.invocation_id IS NOT NULL AND NEW.capability_id = ''northstar.openitem:capability.open_item_apply'''),
    -- 0155 without `adopt`: what is left on a paper is never what enters.
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)', 'mode NOT IN (''create'',''adopt'')', 'mode <> ''create'''),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      '(cells->>(col->>(item->>''stateFieldId'')) IS DISTINCT FROM item#>>''{states,open}''
        AND (mode <> ''adopt'' OR cells->>(col->>(item->>''stateFieldId'')) IS DISTINCT FROM item#>>''{states,partiallySettled}''))',
      'cells->>(col->>(item->>''stateFieldId'')) IS DISTINCT FROM item#>>''{states,open}'''),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      '
  IF mode = ''adopt'' AND prior.grant_id IS NULL THEN RAISE EXCEPTION ''openItemCarryIn.modeInvalid''; END IF;
  IF mode = ''adopt'' AND prior.not_posted IS DISTINCT FROM ''booksNotStarted'' THEN RAISE EXCEPTION ''openItemCarryIn.alreadyPosted''; END IF;', ''),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      '  -- The person confirmed this amount; adopt''s must equal the current balance exactly.', '  -- The person confirmed this amount.'),
    ('platform.open_item_carry_in(uuid,uuid,text,uuid)',
      'RAISE EXCEPTION ''%'', CASE mode WHEN ''adopt'' THEN ''openItemCarryIn.adoptMismatch'' ELSE ''openItemCarryIn.amountMismatch'' END;',
      'RAISE EXCEPTION ''openItemCarryIn.amountMismatch'';')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'older papers: % no longer says what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_adopt_against(), north_star_internal.open_item_adopt_taxed(text, uuid),
  north_star_internal.open_item_uses_of(uuid, uuid[]), north_star_internal.open_item_issue_kinds(uuid), north_star_internal.open_item_adopt_read(uuid, jsonb),
  north_star_internal.open_item_adopt_account(uuid, text, text), north_star_internal.open_item_adopt_check(uuid, uuid, date, jsonb, jsonb),
  north_star_internal.ledger_plan_adopts(uuid, uuid[]), north_star_internal.open_item_carried_with_its_money(), north_star_internal.ledger_adopts_complete(),
  platform.open_item_adopt_agree(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.open_item_adopt_group(uuid, integer, uuid, bigint, text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_adopt_agree(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.open_item_adopt_group(uuid, integer, uuid, bigint, text, uuid, text, text) TO north_star_runtime;
