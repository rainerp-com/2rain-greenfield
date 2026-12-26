-- CREDIT-LINE-ACCOUNT-1: a credit that takes back invoice lines (0241) lowers the
-- account EACH of those lines was billed to, also where the lines of one invoice
-- went to several accounts, and for a supplier's bill as for a customer's invoice.
--
-- Why a migration: only the owner role reads the invoice's entry and the grant it
-- was issued with. The review and the post run the same functions, so what a
-- person confirms and what is written pass the same checks.
--
-- What decides is the invoice's own issue, never today's setting:
--  * its grant names the release and the action it was issued with, and that
--    release says whether its lines chose their account, and in which field;
--  * the entry has the last word: the invoice's lines added up by that choice
--    are the entry's amounts to the minor unit, or the credit is refused.
-- The same holds for its marks (0326): a shop, department or place taken back since
-- still marks the credit of what was booked for it.
-- An invoice whose lines all went to one account gives the plan it gave before.
-- No table, role, grant or permission.

-- What an issued paper was issued under: the release, and the rule of its lines
-- (which account, which marks) as that release says it.
CREATE FUNCTION north_star_internal.open_item_issued_under(company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('releaseId', g.release_id, 'counterRole',
      north_star_internal.open_item_post_binding(g.release_id, g.operation_id, g.capability_id)#>'{item,posting,counterRole}')
    FROM platform.open_item_post_dispositions d JOIN platform.open_item_approval_grants g USING (tenant_id, environment_id, grant_id)
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id, d.reason_code)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record, 'openItem.issue')
      AND d.entry_id IS NOT NULL $$;

-- Today's storage, with the links a paper was issued with that today's design no
-- longer names. Their columns stay.
CREATE FUNCTION north_star_internal.open_item_issued_storage(storage jsonb, issued jsonb, links jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH gone AS (SELECT k.value AS id FROM jsonb_array_elements(links) l CROSS JOIN LATERAL jsonb_each_text(l) k
      WHERE k.key IN ('headerRelationId', 'lineRelationId')
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = k.value))
  SELECT CASE WHEN NOT EXISTS (SELECT FROM gone) THEN storage ELSE jsonb_set(storage, '{relations}', (storage->'relations') || (
      SELECT coalesce(jsonb_agg(r), '[]') FROM jsonb_array_elements(north_star_internal.ledger_release_projection((issued->>'releaseId')::uuid,
        'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId' IN (SELECT id FROM gone))) END $$;

-- The paper another paper names by one of its links.
CREATE FUNCTION north_star_internal.open_item_linked_paper(storage jsonb, source text, link text, company uuid, record uuid,
  OUT entity text, OUT record_named uuid) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb := north_star_internal.open_item_credit_names(storage, source); BEGIN
  SELECT r->>'targetEntityId' INTO entity FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = link AND r->>'sourceEntityId' = source;
  IF entity IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    names#>>ARRAY['at', link], names->>'table') INTO record_named
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record, company; END $$;

CREATE FUNCTION north_star_internal.open_item_credited_roles(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; credits jsonb := item->'credits'; invoice jsonb := credits->'invoice'; names jsonb; billed uuid; entry uuid;
  payable boolean := item->>'direction' = 'payable'; issued jsonb; rule jsonb; chosen text; col text; lines jsonb; taken jsonb; ours jsonb; books jsonb; minor smallint;
  assessed uuid; BEGIN
  IF credits IS NULL THEN RETURN facts; END IF;
  names := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    names#>>ARRAY['at', credits->>'invoiceRelationId'], names->>'table') INTO billed USING t, e, item_id, company;
  entry := north_star_internal.open_item_issue_entry(company, invoice->>'entityId', billed);
  -- Without an invoice in the books the credit is refused in words by its plan.
  IF entry IS NULL THEN RETURN facts; END IF;
  issued := north_star_internal.open_item_issued_under(company, invoice->>'entityId', billed);
  rule := issued->'counterRole';
  IF rule IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  chosen := rule->>'lineRoleFieldId';
  names := north_star_internal.open_item_credit_names(storage, invoice#>>'{lines,entityId}');
  IF chosen IS NOT NULL THEN
    -- A design put back since may no longer name the field; its column stays.
    col := coalesce(names#>>ARRAY['at', chosen], north_star_internal.open_item_credit_names(
      north_star_internal.ledger_release_projection((issued->>'releaseId')::uuid, 'northstar.compiler:projection-family.storage-target'),
      invoice#>>'{lines,entityId}')#>>ARRAY['at', chosen]);
    IF col IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF; END IF;
  EXECUTE format('SELECT coalesce(jsonb_object_agg(l.record_id::text, jsonb_build_object(''amount'', l.%I::text,
        ''role'', CASE WHEN $5::text IS NULL THEN $6 ELSE to_jsonb(l)->>$5 END)), ''{}'') FROM north_star_module.%I l
      WHERE (l.tenant_id,l.environment_id,l.%I,l.legal_entity_id)=($1,$2,$3,$4) AND l.archived_at IS NULL',
    names#>>ARRAY['at', invoice#>>'{lines,amountFieldId}'], names->>'table', names#>>ARRAY['at', invoice#>>'{lines,relationId}'])
    INTO lines USING t, e, billed, company, col, rule->>'defaultRoleId';
  assessed := north_star_internal.tax_live_assessment(company, invoice->>'entityId', billed);
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_entries x JOIN platform.ledger_currencies c USING (currency_code)
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, entry);
  -- Tax nobody claims back is part of what a supplier's line cost.
  SELECT jsonb_object_agg(role, amount) INTO ours FROM (
    SELECT coalesce(l.value->>'role', '') AS role, north_star_internal.ledger_minor_units(sum((l.value->>'amount')::numeric
        + CASE WHEN payable THEN coalesce((SELECT sum(p.non_recoverable) FROM platform.document_tax_line_components p
            WHERE (p.tenant_id, p.environment_id, p.assessment_id, p.line_id) = (t, e, assessed, l.key::uuid)), 0) ELSE 0 END), minor) AS amount
      FROM jsonb_each(lines) l GROUP BY 1) s WHERE amount <> 0;
  SELECT jsonb_object_agg(role_id, amount) INTO books FROM (
    SELECT l.role_id, sum(CASE l.side WHEN CASE WHEN payable THEN 'D' ELSE 'C' END THEN l.amount ELSE -l.amount END)::bigint AS amount FROM platform.ledger_lines l
      WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, entry)
        AND l.role_id NOT IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.tax_payable',
          'northstar.ledger:role.payable', 'northstar.ledger:role.tax_recoverable') GROUP BY 1) s;
  IF ours IS DISTINCT FROM books THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, %I::text), ''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    names#>>ARRAY['at', credits->>'lineRelationId'], names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}'])
    INTO taken USING t, e, item_id, company;
  -- The asset register keeps what a machine cost by itself, whether it is registered
  -- already or later: its account is never lowered beside it.
  IF EXISTS (SELECT FROM jsonb_each_text(taken) l WHERE lines#>>ARRAY[l.value, 'role'] = 'northstar.ledger:role.fixed_asset') THEN
    -- Only the sentence asks the register: a sold or scrapped asset is never withdrawn,
    -- and its number is told to who may see the register.
    RAISE EXCEPTION 'openItemPost.creditAssetLine: %', (SELECT CASE WHEN bool_or(a.disposed_on IS NOT NULL) THEN 'disposed'
        WHEN NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
          OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')) THEN 'ask'
        ELSE coalesce(string_agg('#' || n.asset_number, ', ' ORDER BY n.asset_number), '') END
      FROM platform.fixed_assets a LEFT JOIN platform.fixed_asset_numbers n USING (tenant_id, environment_id, company_id, asset_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (t, e, company, entry) AND a.withdrawn_at IS NULL); END IF;
  -- A line of another invoice keeps the credit's own role; the plan refuses it.
  RETURN facts || jsonb_build_object('lines', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('role',
        coalesce(lines#>>ARRAY[taken->>(l->>'lineId'), 'role'], l->>'role')) ORDER BY n), '[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END $$;

-- 0326's marks. A credit takes the marks of what it credits, as that was issued.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_marked_facts(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; links jsonb := item#>'{posting,counterRole,dimensionLinks}'; credits jsonb := item->'credits';
  invoice jsonb := credits->'invoice'; saved jsonb; names jsonb; own jsonb; billed uuid; taken jsonb; entry uuid; line jsonb; mark jsonb;
  booked jsonb; lines jsonb := '[]'; issued jsonb; since text := item#>>'{posting,counterRole,recognition,creditsRelationId}'; BEGIN
  IF links IS NOT NULL THEN
    saved := north_star_internal.open_item_saved_marks(links, storage, item->>'entityId', item->'lines', company, item_id);
    IF saved = '{"paper": [], "lines": {}}' THEN RETURN facts; END IF;
    RETURN facts || jsonb_build_object('lines', (SELECT coalesce(jsonb_agg(l
        || CASE WHEN saved->'lines' ? (l->>'lineId') THEN jsonb_build_object('dimensions', saved#>ARRAY['lines', l->>'lineId']) ELSE '{}'::jsonb END
        || CASE WHEN saved->'paper' <> '[]' THEN jsonb_build_object('paperDimensions', saved->'paper') ELSE '{}'::jsonb END ORDER BY n), '[]')
      FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END IF;
  -- A credit note on an invoice with months has a mark of its own only while its
  -- type gives one. Without, it takes the one mark of those months; several are
  -- refused in words, as before (`recognition.creditRecord`).
  IF credits IS NULL AND since IS NOT NULL THEN
    SELECT jsonb_agg(DISTINCT coalesce(s.marks, 'null')) INTO booked FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
        AND (s.entity_id, s.record_id) = (SELECT c.entity, c.record_named FROM north_star_internal.open_item_linked_paper(storage, item->>'entityId', since, company, item_id) c);
    mark := CASE WHEN jsonb_array_length(booked) = 1 AND booked->0 <> 'null' THEN north_star_internal.ledger_dimension_split(booked->0)->'dimensions' END;
    IF mark IS NULL THEN RETURN facts; END IF;
    RETURN facts || jsonb_build_object('lines', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('dimensions', mark) ORDER BY n), '[]')
      FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END IF;
  IF credits IS NULL THEN RETURN facts; END IF;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    own#>>ARRAY['at', credits->>'invoiceRelationId'], own->>'table') INTO billed USING t, e, item_id, company;
  -- The links the invoice was ISSUED with: a kind taken back since still marks its
  -- credit, and one turned on since does not.
  issued := north_star_internal.open_item_issued_under(company, invoice->>'entityId', billed);
  links := issued#>'{counterRole,dimensionLinks}';
  IF links IS NULL THEN RETURN facts; END IF;
  entry := north_star_internal.open_item_issue_entry(company, invoice->>'entityId', billed);
  -- Without an invoice in the books the credit is refused in words by its plan.
  IF entry IS NULL THEN RETURN facts; END IF;
  saved := north_star_internal.open_item_saved_marks(links, north_star_internal.open_item_issued_storage(storage, issued, links), invoice->>'entityId', invoice->'lines', company, billed);
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, %I::text), ''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    names#>>ARRAY['at', credits->>'lineRelationId'], names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}'])
    INTO taken USING t, e, item_id, company;
  FOR line IN SELECT l FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n) ORDER BY n LOOP
    mark := coalesce(north_star_internal.open_item_line_mark(line || jsonb_build_object('paperDimensions', saved->'paper',
      'dimensions', coalesce(saved#>ARRAY['lines', taken->>(line->>'lineId')], '[]')))->'dimensions', '[]');
    SELECT jsonb_agg(DISTINCT coalesce(s.members, '[]')) INTO booked FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.role_id) = (t, e, company, entry, line->>'role');
    IF booked IS NOT NULL AND NOT EXISTS (SELECT FROM jsonb_array_elements(booked) b WHERE b = mark) THEN
      IF jsonb_array_length(booked) > 1 THEN RAISE EXCEPTION 'openItemPost.creditMarkUnknown'; END IF;
      mark := booked->0; END IF;
    lines := lines || jsonb_build_array(line || north_star_internal.ledger_dimension_split(mark)); END LOOP;
  RETURN facts || jsonb_build_object('lines', lines); END $$;

-- Is this mark copied from the paper this credit names? Then nobody chose it and the
-- live design is not asked whether it still knows the kind. A job is asked as before.
CREATE FUNCTION north_star_internal.open_item_mark_credited(company uuid, source text, paper uuid, member jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; link text; named record; BEGIN
  IF member->>'dimensionId' = 'costObject' THEN RETURN false; END IF;
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
  -- A credit whose type gives a mark of its own has it derived, as before.
  SELECT coalesce(i#>>'{credits,invoiceRelationId}', i#>>'{posting,counterRole,recognition,creditsRelationId}') INTO link
    FROM (SELECT coalesce(o#>'{openItem,issue,item}', o#>'{openItem,item}') AS i FROM jsonb_array_elements(
      north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations') o
      WHERE o->>'lifecycle' = 'active') x
    WHERE i->>'entityId' = source AND i->>'side' = 'credit' AND i#>'{posting,counterRole,dimensionLinks}' IS NULL LIMIT 1;
  IF link IS NULL THEN RETURN false; END IF;
  SELECT * INTO named FROM north_star_internal.open_item_linked_paper(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'), source, link, company, paper);
  RETURN EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company,
          north_star_internal.open_item_issue_entry(company, named.entity, named.record_named)) AND s.members @> jsonb_build_array(member))
    OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id) = (t, e, company, named.entity, named.record_named)
        AND s.marks @> jsonb_build_array(member)); END $$;

-- The proof of a copy as it stood, or this one. Wrapped and not stated again, so
-- another change of that proof stays whole when it comes first.
ALTER FUNCTION north_star_internal.ledger_mark_copied(uuid,text,jsonb,jsonb) RENAME TO ledger_mark_copied_before_credits;
CREATE FUNCTION north_star_internal.ledger_mark_copied(company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_mark_copied_before_credits(company, kind, provenance, member)
    OR (kind = 'posting' AND provenance->>'reasonCode' = 'openItem.issue'
      AND north_star_internal.open_item_mark_credited(company, provenance->>'sourceTypeId', (provenance->>'recordId')::uuid, member)) $$;

-- 0326's facts; the kind of account comes first, since a mark is looked up by it.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_saved_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_marked_facts(binding,storage,item_id,company,
    north_star_internal.open_item_credited_roles(binding,storage,item_id,company,
      north_star_internal.open_item_post_line_facts(binding,storage,item_id,company)));
  link_id text := binding#>>'{item,posting,counterRole,costObjectLink}'; rel jsonb; link jsonb; child jsonb; linked jsonb; BEGIN
  IF link_id IS NULL OR NOT (binding->'item' ? 'lines') THEN RETURN facts; END IF;
  SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=binding#>>'{item,lines,relationId}'
    AND r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=binding#>>'{item,entityId}';
  SELECT r INTO STRICT link FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=link_id
    AND r->>'sourceEntityId'=rel->>'sourceEntityId' AND r->>'ownership'='reference';
  SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text,%I),''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL AND %I IS NOT NULL',
    link#>>'{relationColumn,physicalName}',child->>'physicalTableName',rel#>>'{relationColumn,physicalName}',
    link#>>'{relationColumn,physicalName}') INTO linked USING t,e,item_id,company;
  RETURN facts || jsonb_build_object('lines',(SELECT coalesce(jsonb_agg(CASE WHEN linked ? (l->>'lineId') THEN
      l || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',link->>'targetEntityId',
        'recordId',linked->>(l->>'lineId'))) ELSE l END ORDER BY n),'[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l,n))); END $$;

-- 0297's plan, for an invoice booked on one or on several accounts. Only an account
-- this credit goes back to has to be in use.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_base_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice jsonb := facts->'creditedInvoice'; plan jsonb; over record; entry uuid; legs jsonb := '[]'; leg jsonb; booked uuid[]; retired text; own numeric; others numeric; BEGIN
  IF NOT (binding->'item') ? 'credits' THEN
    RETURN north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts, components); END IF;
  IF invoice IS NULL OR (invoice->>'found')::boolean IS DISTINCT FROM true OR (invoice->>'live')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceUnavailable'; END IF;
  IF (invoice->>'sameParty')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditPartyDiffers'; END IF;
  IF (invoice->>'sameCurrency')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditCurrencyDiffers'; END IF;
  IF invoice->>'day' IS NULL OR facts->>'day' IS NULL OR (facts->>'day')::date < (invoice->>'day')::date THEN
    RAISE EXCEPTION 'openItemPost.creditBeforeInvoice'; END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id,a.environment_id,a.assessment_id)
      =(t,e,north_star_internal.tax_live_assessment(company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid)) AND a.tax_total > 0) THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceTaxed'; END IF;
  IF jsonb_array_length(invoice->'lines') = 0 OR EXISTS (SELECT FROM jsonb_array_elements(invoice->'lines') l
      WHERE l->>'document' IS DISTINCT FROM invoice->>'recordId' OR l->>'billed' IS NULL) THEN
    RAISE EXCEPTION 'openItemPost.creditLineOfAnotherInvoice'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(invoice->'lines') l WHERE l->>'taken' IS NULL OR (l->>'taken')::numeric <= 0) THEN
    RAISE EXCEPTION 'openItemPost.creditAmountMissing'; END IF;
  SELECT s.taken, greatest(s.billed - s.prior, 0) AS remaining INTO over FROM (
    SELECT sum((l->>'taken')::numeric) AS taken, max((l->>'billed')::numeric) AS billed,
        max(coalesce((invoice->'prior'->>(l->>'line'))::numeric, 0)) AS prior
      FROM jsonb_array_elements(invoice->'lines') l GROUP BY l->>'line') s
    WHERE s.taken + s.prior > s.billed ORDER BY s.billed - s.prior LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverLine: % % %', facts->>'currency', over.remaining, over.taken; END IF;
  SELECT sum((l->>'taken')::numeric) + (SELECT coalesce(sum((c->>'tax')::numeric), 0) FROM jsonb_array_elements(components) c)
    INTO own FROM jsonb_array_elements(invoice->'lines') l;
  SELECT coalesce(sum((c->>'amount')::numeric), 0) INTO others FROM jsonb_array_elements(invoice->'otherCredits') c;
  IF own + others > (invoice->>'billed')::numeric IS NOT FALSE THEN
    RAISE EXCEPTION 'openItemPost.creditOverInvoice: % % %', facts->>'currency',
      greatest((invoice->>'billed')::numeric - others, 0), own; END IF;
  SELECT x.entry_id INTO entry FROM platform.ledger_entries x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code)=
      (t,e,company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid,'openItem.issue')
      AND x.entry_kind = 'posting';
  SELECT a.account_code || ' ' || a.label INTO retired FROM platform.ledger_lines l
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) AND NOT a.active
      AND (l.role_id IN ('northstar.ledger:role.receivable','northstar.ledger:role.tax_payable',
          'northstar.ledger:role.payable','northstar.ledger:role.tax_recoverable')
        OR l.role_id IN (SELECT c->>'role' FROM jsonb_array_elements(facts->'lines') c)) ORDER BY a.account_code LIMIT 1;
  IF retired IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.creditAccountRetired: %', retired; END IF;
  -- The credit's own rule names one account, whatever the invoice's lines chose. What
  -- it may lower is exactly what its lines are proven to have been booked on.
  plan := north_star_internal.open_item_post_scheduled_plan(CASE WHEN entry IS NULL THEN binding
      ELSE jsonb_set(binding, '{item,posting,counterRole,allowedRoleIds}',
        (SELECT jsonb_agg(DISTINCT c->'role') FROM jsonb_array_elements(facts->'lines') c)) END,
    company, item_id, facts - 'creditedInvoice', components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF entry IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
  -- One leg for each kind of account the credited lines were booked on, and a tax
  -- by its own qualifier: each goes back to the one account the entry has for it.
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    SELECT array_agg(DISTINCT l.account_id) INTO booked FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id,l.role_id)=(t,e,entry,leg->>'roleId')
        AND l.qualifier IS NOT DISTINCT FROM leg->>'qualifier' AND l.side <> leg->>'side';
    IF coalesce(cardinality(booked), 0) <> 1 THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
    legs := legs || jsonb_build_array(leg || jsonb_build_object('accountId', booked[1])); END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs', legs, 'creditedInvoice', invoice->'recordId',
    'otherCredits', invoice->'otherCredits');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_credited_roles(jsonb,jsonb,uuid,uuid,jsonb),
  north_star_internal.open_item_issued_under(uuid,text,uuid),
  north_star_internal.open_item_issued_storage(jsonb,jsonb,jsonb),
  north_star_internal.open_item_linked_paper(jsonb,text,text,uuid,uuid),
  north_star_internal.open_item_mark_credited(uuid,text,uuid,jsonb),
  north_star_internal.ledger_mark_copied(uuid,text,jsonb,jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
