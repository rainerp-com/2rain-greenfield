-- INTERCO-BILL-1: an issued invoice to one of our own companies becomes a DRAFT bill there. Two tables
-- and the functions that alone touch them. No role, permission, account kind or posting rule; no table
-- grant to anyone. Nothing here posts: the bill is made by its own create, with the person's own rights
-- in the buying company, and is linked here in the same transaction, after it was compared line by line.
--
-- 1. intercompany_parties: in `company_id`, this customer (or supplier) record IS `counterparty_company_id`.
--    A person says it; nothing is proposed from a name. A row is never changed, only ended.
-- 2. intercompany_bills: which bill an invoice became. One live row for each invoice; a bill that was
--    removed or voided is replaced by the next one, and the old row stays.
--
-- Who may: naming takes the right to set the pair's accounts (0189: books_configure here, journal read
-- there). Making a bill takes the right to read the invoice and its lines in the selling company, and to
-- create and read the bill and its lines in the buying one. Every function answers NULL, or with one
-- word, to somebody who may not: it never says that there is another company.
--
-- Locks (ADR-0094 point 9): the caller holds the business write fence and the policy epoch; then a key of
-- the invoice (keys before rows, as every act that runs in a list takes them), then both company rows, the
-- lower ID first as 0189 has it (the seller FOR SHARE, the buyer as the bill's create takes it), then the
-- invoice's row FOR SHARE (a Void of it waits), then the create. A restore takes the invoice's key after its bill.

CREATE TABLE platform.intercompany_parties (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  naming_id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  counterparty_company_id uuid NOT NULL,
  side text NOT NULL CHECK (side IN ('customer', 'supplier')),
  party_entity_id text NOT NULL,
  party_record_id uuid NOT NULL,
  named_by uuid NOT NULL,
  named_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The form that said it, and the one that took it back: a yes whose answer was lost is told it.
  named_request uuid NOT NULL,
  ended_by uuid,
  ended_at timestamptz,
  ended_request uuid,
  PRIMARY KEY (tenant_id, environment_id, naming_id),
  CHECK (company_id <> counterparty_company_id),
  CHECK ((ended_by IS NULL) = (ended_at IS NULL)), CHECK ((ended_request IS NULL) = (ended_at IS NULL))
);
-- One record for each partner, side and record type, and one partner for each record.
CREATE UNIQUE INDEX intercompany_parties_one ON platform.intercompany_parties
  (tenant_id, environment_id, company_id, counterparty_company_id, side, party_entity_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX intercompany_parties_record ON platform.intercompany_parties
  (tenant_id, environment_id, company_id, side, party_entity_id, party_record_id) WHERE ended_at IS NULL;

CREATE TABLE platform.intercompany_bills (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  bill_record_id uuid NOT NULL,
  bill_entity_id text NOT NULL,
  buying_company_id uuid NOT NULL,
  invoice_entity_id text NOT NULL,
  invoice_record_id uuid NOT NULL,
  selling_company_id uuid NOT NULL,
  invoice_revision bigint NOT NULL,
  request_key uuid NOT NULL,
  made_by uuid NOT NULL,
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  replaced_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, bill_record_id),
  CHECK (buying_company_id <> selling_company_id)
);
CREATE UNIQUE INDEX intercompany_bills_once ON platform.intercompany_bills
  (tenant_id, environment_id, invoice_record_id) WHERE replaced_at IS NULL;

CREATE FUNCTION north_star_internal.intercompany_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE only_end text[] := CASE TG_TABLE_NAME WHEN 'intercompany_parties' THEN ARRAY['ended_by', 'ended_request', 'ended_at'] ELSE ARRAY['replaced_at'] END; BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF to_jsonb(OLD) - only_end = to_jsonb(NEW) - only_end
       AND to_jsonb(OLD)->>(only_end[cardinality(only_end)]) IS NULL
       AND to_jsonb(NEW)->>(only_end[cardinality(only_end)]) IS NOT NULL THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'intercompany.immutable'; END $$;

DO $tables$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['intercompany_parties', 'intercompany_bills'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE POLICY %I ON platform.%I USING (
      tenant_id = nullif(current_setting(''north_star.tenant_id'',true),'''')::uuid AND
      environment_id = nullif(current_setting(''north_star.environment_id'',true),'''')::uuid)', 'scoped_' || name, name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW
      EXECUTE FUNCTION north_star_internal.intercompany_forward()', name || '_forward', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.intercompany_forward()', name || '_kept', name); END LOOP; END $tables$;
-- A robot names nothing and makes no bill (0245): that takes a person's yes.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF named_by ON platform.intercompany_parties
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('named_by');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF made_by ON platform.intercompany_bills
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('made_by');

-- Where an invoice or a bill type keeps what is compared, from the live release; NULL when `released`
-- is not the live one or the type is not issued any more.
CREATE FUNCTION north_star_internal.intercompany_shape(released uuid, entity text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE storage jsonb; item jsonb; head jsonb; line jsonb; link jsonb; shape jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), released)) THEN RETURN NULL; END IF;
  SELECT o#>'{openItem,item}' INTO item FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'lifecycle' = 'active' AND o#>>'{effect,capability,targetId}' = 'northstar.openitem:capability.open_item_issue'
      AND o#>>'{openItem,item,entityId}' = entity AND o#>'{openItem,item,lines}' IS NOT NULL;
  IF item IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT v INTO head FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId' = entity AND v->>'lifecycle' = 'active';
  SELECT v, r INTO line, link FROM jsonb_array_elements(storage->'relations') r
    JOIN jsonb_array_elements(storage->'entities') v ON v->>'entityId' = r->>'sourceEntityId' AND v->>'lifecycle' = 'active'
    WHERE r->>'relationId' = item#>>'{lines,relationId}';
  shape := jsonb_build_object('entity', entity, 'item', item, 'table', head->>'physicalTableName', 'company', head#>>'{legalEntity,column}',
    'lineEntity', line->>'entityId', 'lineTable', line->>'physicalTableName', 'parent', link#>>'{relationColumn,physicalName}',
    'lineAmount', (SELECT c->>'physicalName' FROM jsonb_array_elements(line->'columns') c WHERE c->>'canonicalFieldId' = item#>>'{lines,amountFieldId}'),
    'partyEntity', (SELECT r->>'targetEntityId' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = item->>'counterpartyRelationId'),
    'party', (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = item->>'counterpartyRelationId'))
    || (SELECT jsonb_object_agg(k.key, s.name) FROM (VALUES ('state', 'stateFieldId'), ('total', 'totalFieldId'), ('subtotal', 'subtotalFieldId'),
          ('currency', 'currencyFieldId'), ('number', 'numberFieldId')) k(key, field)
        LEFT JOIN (SELECT c->>'canonicalFieldId' AS id, c->>'physicalName' AS name FROM jsonb_array_elements(coalesce(head->'columns', '[]')) c
          UNION ALL SELECT d->>'fieldId', d->>'physicalName' FROM jsonb_array_elements(coalesce(head->'derivedStateFields', '[]')) d) s
          ON s.id = item->>k.field);
  IF EXISTS (SELECT FROM jsonb_each(shape) x WHERE x.value = 'null'::jsonb) THEN RAISE EXCEPTION 'intercompany.unbound'; END IF;
  RETURN shape; END $$;

-- Whether this person may read a type and its lines in this company, and create both when `writing`.
CREATE FUNCTION north_star_internal.intercompany_may(released uuid, company uuid, shape jsonb, writing boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_company_live(company, false) IS NOT NULL AND bool_and(
      coalesce(north_star_internal.ledger_may(company, (SELECT q->>'permissionId'
        FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries') q
        WHERE q->>'queryId' = replace(x.entity, ':entity.', ':query.') || '_get' AND q->>'lifecycle' = 'active'), x.entity), false)
      AND (NOT writing OR coalesce(north_star_internal.ledger_may(company, (SELECT o->>'permissionId'
        FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations') o
        WHERE o->>'operationId' = replace(x.entity, ':entity.', ':operation.') || '_create' AND o->>'lifecycle' = 'active'), x.entity), false)))
    FROM (VALUES (shape->>'entity'), (shape->>'lineEntity')) x(entity)
$$;

-- What the live release says an invoice type becomes.
CREATE FUNCTION north_star_internal.intercompany_declared(released uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.surface-manifest')->'ownCompanyBills', '[]')
$$;

-- Whether a bill is over: removed, or in the void state of its own type. An open item has no ordinary
-- moves, so `docgen_raised_over` would call a voided one standing. One that is not there, or whose type is
-- not issued any more, is not over.
CREATE FUNCTION north_star_internal.intercompany_bill_over(shape jsonb, bill uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE over boolean; BEGIN
  IF shape IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT h.archived_at IS NOT NULL OR h.%I::text = $4 FROM north_star_module.%I h
      WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3)', shape->>'state', shape->>'table')
    INTO over USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), bill, shape#>>'{item,states,void}';
  RETURN coalesce(over, false); END $$;

-- What decides whether this invoice can become a bill. NULL to whoever may not see all of it, and where
-- the customer was not named as one of our companies: the two cannot be told apart from outside.
CREATE FUNCTION platform.intercompany_bill_facts(released uuid, company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice jsonb; bill jsonb; said jsonb; buyer uuid; supplier uuid; made platform.intercompany_bills; BEGIN
  SELECT d INTO said FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) d WHERE d->>'invoiceEntityId' = entity;
  invoice := north_star_internal.intercompany_shape(released, entity);
  bill := north_star_internal.intercompany_shape(released, said->>'billEntityId');
  IF invoice IS NULL OR bill IS NULL OR NOT north_star_internal.intercompany_may(released, company, invoice, false) THEN RETURN NULL; END IF;
  EXECUTE format('SELECT jsonb_build_object(''revision'', h.revision, ''party'', h.%I, ''state'', h.%I::text, ''currency'', h.%I::text,
        ''total'', h.%I::text, ''subtotal'', h.%I::text, ''number'', h.%I::text,
        ''lines'', (SELECT count(*) FROM north_star_module.%I l WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, h.record_id) AND l.archived_at IS NULL))
      FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id, h.%I) = ($1, $2, $3, $4) AND h.archived_at IS NULL',
      invoice->>'party', invoice->>'state', invoice->>'currency', invoice->>'total', invoice->>'subtotal', invoice->>'number',
      invoice->>'lineTable', invoice->>'parent', invoice->>'table', invoice->>'company')
    INTO said USING t, e, record, company;
  IF said IS NULL THEN RETURN NULL; END IF;
  SELECT p.counterparty_company_id INTO buyer FROM platform.intercompany_parties p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.side, p.party_entity_id, p.party_record_id)
      = (t, e, company, 'customer', invoice->>'partyEntity', (said->>'party')::uuid) AND p.ended_at IS NULL;
  IF buyer IS NULL OR NOT north_star_internal.intercompany_may(released, buyer, bill, true) THEN RETURN NULL; END IF;
  SELECT p.party_record_id INTO supplier FROM platform.intercompany_parties p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.counterparty_company_id, p.side, p.party_entity_id)
      = (t, e, buyer, company, 'supplier', bill->>'partyEntity') AND p.ended_at IS NULL;
  SELECT * INTO made FROM platform.intercompany_bills b
    WHERE (b.tenant_id, b.environment_id, b.invoice_record_id) = (t, e, record) AND b.replaced_at IS NULL;
  RETURN jsonb_build_object('buyer', buyer, 'billEntity', bill->>'entity', 'supplierEntity', bill->>'partyEntity', 'supplier', supplier,
    'revision', said->'revision', 'number', said->'number', 'currency', said->'currency', 'total', said->'total', 'lines', said->'lines',
    'issued', coalesce(said->>'state' IN (invoice#>>'{item,states,open}', invoice#>>'{item,states,partiallySettled}', invoice#>>'{item,states,settled}'), false),
    -- How tax applies between two own companies is not decided (companies_taxed): any registration, any assessment,
    -- also of 0.00, or an amount beside the lines, whatever release worked it out.
    'taxed', coalesce(north_star_internal.companies_taxed(company, buyer, entity, record),
      CASE WHEN (said->>'total')::numeric IS DISTINCT FROM (said->>'subtotal')::numeric THEN 'document' END),
    -- The rule of the consolidated read (0189): one currency in both books, or nothing is added up.
    'otherCurrency', EXISTS (SELECT FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id) = (t, e) AND b.company_id IN (company, buyer)
      AND b.currency_code IS DISTINCT FROM said->>'currency'
      GROUP BY b.company_id, b.account_id, b.currency_code HAVING sum(b.debit_total - b.credit_total) <> 0),
    'bill', made.bill_record_id, 'requestKey', made.request_key,
    'standing', made.bill_record_id IS NOT NULL
      AND NOT north_star_internal.intercompany_bill_over(north_star_internal.intercompany_shape(released, made.bill_entity_id), made.bill_record_id)); END $$;

-- The same, once nobody else can make a bill of this invoice and the invoice cannot be voided meanwhile.
CREATE FUNCTION platform.intercompany_bill_open(released uuid, company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); shape jsonb; facts jsonb; one uuid;
  -- Who may not see it waits for nobody and holds nothing.
  buyer uuid := (platform.intercompany_bill_facts(released, company, entity, record)->>'buyer')::uuid; BEGIN
  IF buyer IS NULL THEN RETURN NULL; END IF;
  -- `makeBillThere` names this very text beforehand (own-company-bill-step.ts).
  PERFORM pg_advisory_xact_lock(hashtextextended('intercompany-bill:' || t || ':' || e || ':' || record, 0));
  -- The lower ID first. The bill's own create takes the buyer's row FOR NO KEY UPDATE, so it is taken so at once:
  -- two presses that each held a share of it would wait for one another.
  FOR n IN 1..2 LOOP
    one := CASE n WHEN 1 THEN least(company, buyer) ELSE greatest(company, buyer) END;
    IF one = buyer THEN
      EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) FOR NO KEY UPDATE',
          (SELECT v->>'physicalTableName' FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v ? 'legalEntityMaster'))
        USING t, e, one; END IF;
    IF north_star_internal.ledger_company_live(one, true) IS NULL THEN RETURN NULL; END IF; END LOOP;
  shape := north_star_internal.intercompany_shape(released, entity);
  EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) FOR SHARE', shape->>'table')
    USING t, e, record;
  facts := platform.intercompany_bill_facts(released, company, entity, record);
  -- The customer stands for another company since: its row is not held.
  RETURN CASE WHEN (facts->>'buyer')::uuid = buyer THEN facts END; END $$;

-- Links the draft that this very transaction made, after comparing it with the invoice. Every refusal of
-- the page is asked here again: this is the wall, the page only has the words.
CREATE FUNCTION platform.intercompany_bill_link(released uuid, company uuid, entity text, record uuid, bill uuid, request uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  facts jsonb := platform.intercompany_bill_open(released, company, entity, record);
  own jsonb := north_star_internal.intercompany_shape(released, entity); other jsonb; same boolean; BEGIN
  IF facts IS NULL OR person IS NULL OR bill IS NULL OR request IS NULL THEN RAISE EXCEPTION 'intercompany.unavailable'; END IF;
  IF (facts->>'standing')::boolean THEN RAISE EXCEPTION 'intercompany.billStands'; END IF;
  IF NOT (facts->>'issued')::boolean THEN RAISE EXCEPTION 'intercompany.notIssued'; END IF;
  IF facts->>'taxed' IS NOT NULL THEN RAISE EXCEPTION 'intercompany.taxed'; END IF;
  IF (facts->>'otherCurrency')::boolean THEN RAISE EXCEPTION 'intercompany.otherCurrency'; END IF;
  IF (facts->>'lines')::int = 0 THEN RAISE EXCEPTION 'intercompany.noLines'; END IF;
  IF facts->>'supplier' IS NULL THEN RAISE EXCEPTION 'intercompany.supplierMissing'; END IF;
  other := north_star_internal.intercompany_shape(released, facts->>'billEntity');
  EXECUTE format('SELECT true FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id, h.%I, h.%I, h.%I::text, h.%I::text)
        = ($1, $2, $3, $4, $5, $6, $7) AND h.archived_at IS NULL AND h.xmin = pg_current_xact_id()::xid
      AND (SELECT array_agg(l.%I ORDER BY l.%I) FROM north_star_module.%I l WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, $3) AND l.archived_at IS NULL)
        = (SELECT array_agg(l.%I ORDER BY l.%I) FROM north_star_module.%I l WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, $8) AND l.archived_at IS NULL)
      AND (SELECT sum(l.%I) FROM north_star_module.%I l WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, $3) AND l.archived_at IS NULL) = $9',
      other->>'table', other->>'company', other->>'party', other->>'currency', other->>'state',
      other->>'lineAmount', other->>'lineAmount', other->>'lineTable', other->>'parent',
      own->>'lineAmount', own->>'lineAmount', own->>'lineTable', own->>'parent',
      other->>'lineAmount', other->>'lineTable', other->>'parent')
    INTO same USING t, e, bill, (facts->>'buyer')::uuid, (facts->>'supplier')::uuid, facts->>'currency', other#>>'{item,states,draft}',
      record, (facts->>'total')::numeric;
  IF same IS NOT TRUE THEN RAISE EXCEPTION 'intercompany.billDiffers'; END IF;
  UPDATE platform.intercompany_bills b SET replaced_at = clock_timestamp()
    WHERE (b.tenant_id, b.environment_id, b.invoice_record_id) = (t, e, record) AND b.replaced_at IS NULL;
  INSERT INTO platform.intercompany_bills (tenant_id, environment_id, bill_record_id, bill_entity_id, buying_company_id, invoice_entity_id,
      invoice_record_id, selling_company_id, invoice_revision, request_key, made_by)
    VALUES (t, e, bill, facts->>'billEntity', (facts->>'buyer')::uuid, entity, record, company, (facts->>'revision')::bigint, request, person); END $$;

-- Whether this person may read both papers of such a link, and the live release still makes the one of
-- the other. Asked once for each pair of companies and types: it reads the release several times.
CREATE FUNCTION north_star_internal.intercompany_pair_may(released uuid, seller uuid, invoice_entity text, buyer uuid, bill_entity text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE invoice jsonb; bill jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) d
      WHERE (d->>'invoiceEntityId', d->>'billEntityId') = (invoice_entity, bill_entity)) THEN RETURN false; END IF;
  invoice := north_star_internal.intercompany_shape(released, invoice_entity);
  bill := north_star_internal.intercompany_shape(released, bill_entity);
  RETURN invoice IS NOT NULL AND bill IS NOT NULL AND north_star_internal.intercompany_may(released, seller, invoice, false)
    AND north_star_internal.intercompany_may(released, buyer, bill, false); END $$;

CREATE FUNCTION north_star_internal.intercompany_link(b platform.intercompany_bills) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('invoiceEntity', b.invoice_entity_id, 'invoice', b.invoice_record_id, 'seller', b.selling_company_id,
    'billEntity', b.bill_entity_id, 'bill', b.bill_record_id, 'buyer', b.buying_company_id)
$$;

-- The two papers of a link, from either of them; NULL without one, and to whoever may not read both.
CREATE FUNCTION platform.intercompany_bill_links(released uuid, company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE b platform.intercompany_bills; BEGIN
  SELECT * INTO b FROM platform.intercompany_bills x
    WHERE (x.tenant_id, x.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id()) AND x.replaced_at IS NULL
      AND ((x.invoice_entity_id, x.invoice_record_id, x.selling_company_id) = (entity, record, company)
        OR (x.bill_entity_id, x.bill_record_id, x.buying_company_id) = (entity, record, company));
  IF NOT FOUND OR NOT north_star_internal.intercompany_pair_may(released, b.selling_company_id, b.invoice_entity_id, b.buying_company_id, b.bill_entity_id)
    THEN RETURN NULL; END IF;
  RETURN north_star_internal.intercompany_link(b); END $$;

-- What the form with this key made of the invoice, also when that bill is over or was replaced since: a yes
-- whose answer was lost is told it. NULL when it made nothing, and to whoever may not read both papers.
CREATE FUNCTION platform.intercompany_bill_did(released uuid, company uuid, entity text, record uuid, request uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE b platform.intercompany_bills; BEGIN
  SELECT * INTO b FROM platform.intercompany_bills x
    WHERE (x.tenant_id, x.environment_id, x.invoice_entity_id, x.invoice_record_id, x.selling_company_id, x.request_key)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record, company, request);
  IF NOT FOUND OR NOT north_star_internal.intercompany_pair_may(released, b.selling_company_id, b.invoice_entity_id, b.buying_company_id, b.bill_entity_id)
    THEN RETURN NULL; END IF;
  RETURN north_star_internal.intercompany_link(b) || jsonb_build_object('over', b.replaced_at IS NOT NULL
    OR north_star_internal.intercompany_bill_over(north_star_internal.intercompany_shape(released, b.bill_entity_id), b.bill_record_id)); END $$;

-- Whether a removed bill may come back: not one that another bill has replaced since. It would stand
-- beside that one, or come back as a bill no invoice shows. The invoice makes the next one. The key is the
-- press's own, so a restore and a new press at one moment never both pass.
CREATE FUNCTION north_star_internal.intercompany_bill_back(entity text, record uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); invoice uuid; BEGIN
  SELECT b.invoice_record_id INTO invoice FROM platform.intercompany_bills b
    WHERE (b.tenant_id, b.environment_id, b.bill_entity_id, b.bill_record_id) = (t, e, entity, record);
  IF invoice IS NULL THEN RETURN true; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('intercompany-bill:' || t || ':' || e || ':' || invoice, 0));
  RETURN EXISTS (SELECT FROM platform.intercompany_bills b
    WHERE (b.tenant_id, b.environment_id, b.bill_record_id) = (t, e, record) AND b.replaced_at IS NULL); END $$;
REVOKE ALL ON FUNCTION north_star_internal.intercompany_bill_back(text,uuid) FROM PUBLIC;
-- Asked beside docgen_restore_raised, by the same role.
GRANT EXECUTE ON FUNCTION north_star_internal.intercompany_bill_back(text,uuid) TO north_star_module_runtime;

-- The last links of this company, as seller or as buyer, whose two papers this person may both read, and
-- `more` when that is not all of them: above `most`, counted before anything is left out, or a type that is
-- not in the part any more, or a company that is not theirs. Who holds no other company of any link is
-- answered as if there were none: that there is one is not theirs to know.
CREATE FUNCTION platform.intercompany_bill_pairs(released uuid, company uuid, most integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH own AS MATERIALIZED (SELECT b.*, row_number() OVER (ORDER BY b.made_at DESC, b.bill_record_id) AS n FROM platform.intercompany_bills b
      WHERE (b.tenant_id, b.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
        AND company IN (b.selling_company_id, b.buying_company_id) AND b.replaced_at IS NULL
      ORDER BY b.made_at DESC, b.bill_record_id LIMIT least(most, 1000) + 1),
    groups AS MATERIALIZED (SELECT DISTINCT selling_company_id, invoice_entity_id, buying_company_id, bill_entity_id FROM own),
    kinds AS MATERIALIZED (SELECT k.*, north_star_internal.intercompany_pair_may(released, k.selling_company_id, k.invoice_entity_id, k.buying_company_id, k.bill_entity_id) AS ok,
        north_star_internal.ledger_may_read(k.selling_company_id) AND north_star_internal.ledger_may_read(k.buying_company_id) AS holds
      FROM groups k)
  SELECT jsonb_build_object(
    'links', (SELECT coalesce(jsonb_agg(jsonb_build_object('invoiceEntity', o.invoice_entity_id, 'invoice', o.invoice_record_id, 'seller', o.selling_company_id,
        'billEntity', o.bill_entity_id, 'bill', o.bill_record_id, 'buyer', o.buying_company_id) ORDER BY o.n), '[]')
      FROM own o JOIN kinds k USING (selling_company_id, invoice_entity_id, buying_company_id, bill_entity_id) WHERE k.ok AND o.n <= least(most, 1000)),
    'more', (SELECT coalesce(bool_or(k.ok OR k.holds) AND (bool_or(NOT k.ok) OR (SELECT count(*) FROM own) > least(most, 1000)), false) FROM kinds k))
$$;

-- Every link of one pair of companies, one way, also of bills that were replaced since: for what the papers
-- owed on a day. All of them or NULL, never a part: NULL to whoever may not read both companies' books, and
-- when a type among them is not in the part any more or may not be read.
CREATE FUNCTION platform.intercompany_bill_between(released uuid, seller uuid, buyer uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT coalesce(north_star_internal.ledger_may_read(seller) AND north_star_internal.ledger_may_read(buyer), false) THEN RETURN NULL; END IF;
  -- MATERIALIZED, or the planner may ask the rights below the DISTINCT: once for every link again.
  IF EXISTS (WITH k AS MATERIALIZED (SELECT DISTINCT b.invoice_entity_id, b.bill_entity_id FROM platform.intercompany_bills b
        WHERE (b.tenant_id, b.environment_id, b.selling_company_id, b.buying_company_id) = (t, e, seller, buyer))
      SELECT FROM k WHERE NOT north_star_internal.intercompany_pair_may(released, seller, k.invoice_entity_id, buyer, k.bill_entity_id)) THEN RETURN NULL; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('invoice', b.invoice_record_id, 'bill', b.bill_record_id)), '[]') FROM platform.intercompany_bills b
    WHERE (b.tenant_id, b.environment_id, b.selling_company_id, b.buying_company_id) = (t, e, seller, buyer)); END $$;

-- The other companies this person may name a record for, and what stands named; NULL without the right.
CREATE FUNCTION platform.intercompany_parties_read(released uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); master jsonb; others uuid[]; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released))
     OR jsonb_array_length(north_star_internal.intercompany_declared(released)) = 0
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
     OR north_star_internal.ledger_company_live(company, false) IS NULL THEN RETURN NULL; END IF;
  SELECT v INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v ? 'legalEntityMaster';
  EXECUTE format('SELECT array_agg(record_id ORDER BY %I) FROM north_star_module.%I WHERE (tenant_id, environment_id) = ($1, $2) AND record_id <> $3 AND archived_at IS NULL',
      master#>>'{legalEntityMaster,fieldColumns,code}', master->>'physicalTableName') INTO others USING t, e, company;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('company', x.id, 'named', (SELECT coalesce(jsonb_agg(jsonb_build_object('side', p.side,
        'entity', p.party_entity_id, 'record', p.party_record_id) ORDER BY p.side, p.party_entity_id), '[]') FROM platform.intercompany_parties p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.counterparty_company_id) = (t, e, company, x.id) AND p.ended_at IS NULL)) ORDER BY x.n), '[]')
    FROM unnest(others) WITH ORDINALITY x(id, n)
    WHERE north_star_internal.ledger_may_read(x.id) AND north_star_internal.ledger_company_live(x.id, false) IS NOT NULL); END $$;

-- The companies in whose books this person may say who is who.
CREATE FUNCTION platform.intercompany_naming_companies(released uuid) RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); found uuid[]; BEGIN
  IF jsonb_array_length(north_star_internal.intercompany_declared(released)) = 0 THEN RETURN '{}'; END IF;
  SELECT array_agg(c.company_id ORDER BY c.company_id) INTO found FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id) = (t, e)
    AND north_star_internal.ledger_may(c.company_id, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
    AND north_star_internal.ledger_company_live(c.company_id, false) IS NOT NULL;
  RETURN coalesce(found, '{}'); END $$;

-- The companies this person may make such a bill in: those that are somebody's own customer at all.
CREATE FUNCTION platform.intercompany_bill_buyers(released uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT c.id), '{}') FROM (SELECT DISTINCT p.counterparty_company_id AS id FROM platform.intercompany_parties p
      WHERE (p.tenant_id, p.environment_id, p.side) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), 'customer') AND p.ended_at IS NULL) c
    CROSS JOIN (SELECT DISTINCT d->>'billEntityId' AS entity FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) d) b
    CROSS JOIN LATERAL (SELECT north_star_internal.intercompany_shape(released, b.entity) AS shape) s
   WHERE s.shape IS NOT NULL AND north_star_internal.intercompany_may(released, c.id, s.shape, true)
$$;

-- Whether the form with this key said something of this record before.
CREATE FUNCTION platform.intercompany_party_did(entity text, record uuid, request uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.intercompany_parties p WHERE (p.tenant_id, p.environment_id, p.party_entity_id, p.party_record_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record) AND request IN (p.named_request, p.ended_request)
    AND north_star_internal.ledger_may(p.company_id, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books'))
$$;

-- Says that in `company` this record is `counterparty`, or, without a record, that none is any more.
-- `shown` is the record that stood for it when the person read it. Answers whether anything changed.
CREATE FUNCTION platform.intercompany_party_name(released uuid, company uuid, counterparty uuid, as_side text, entity text, record uuid, shown uuid, request uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; now_named uuid; target jsonb; permission text; there boolean; BEGIN
  IF person IS NULL OR request IS NULL OR company IS NULL OR counterparty IS NULL OR company = counterparty
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
     OR NOT north_star_internal.ledger_may_read(counterparty) THEN RAISE EXCEPTION 'intercompany.unavailable'; END IF;
  IF north_star_internal.ledger_company_live(least(company, counterparty), true) IS NULL
     OR north_star_internal.ledger_company_live(greatest(company, counterparty), true) IS NULL THEN RAISE EXCEPTION 'intercompany.unavailable'; END IF;
  -- Only the record type that the invoices, or the bills, of the part name.
  IF as_side NOT IN ('customer', 'supplier') IS NOT FALSE OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) d
      WHERE north_star_internal.intercompany_shape(released, d->>(CASE as_side WHEN 'customer' THEN 'invoiceEntityId' ELSE 'billEntityId' END))->>'partyEntity' = entity)
    THEN RAISE EXCEPTION 'intercompany.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('intercompany-parties:' || t || ':' || e || ':' || company, 0));
  SELECT p.party_record_id INTO now_named FROM platform.intercompany_parties p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.counterparty_company_id, p.side, p.party_entity_id) = (t, e, company, counterparty, as_side, entity)
      AND p.ended_at IS NULL;
  IF now_named IS DISTINCT FROM shown THEN RAISE EXCEPTION 'intercompany.changed'; END IF;
  IF now_named IS NOT DISTINCT FROM record THEN RETURN false; END IF;
  IF record IS NOT NULL THEN
    SELECT v INTO target FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v->>'entityId' = entity AND v->>'lifecycle' = 'active';
    SELECT q->>'permissionId' INTO permission FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'queryId' = replace(entity, ':entity.', ':query.') || '_get' AND q->>'lifecycle' = 'active';
    IF target IS NOT NULL AND permission IS NOT NULL AND north_star_internal.ledger_may(company, permission, entity) THEN
      EXECUTE format('SELECT true FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3) AND archived_at IS NULL %s FOR SHARE',
          target->>'physicalTableName', CASE WHEN target ? 'legalEntity' THEN format('AND %I = $4', target#>>'{legalEntity,column}') ELSE 'AND $4 IS NOT NULL' END)
        INTO there USING t, e, record, company; END IF;
    IF there IS NOT TRUE THEN RAISE EXCEPTION 'intercompany.partyUnavailable'; END IF;
    -- Which company that is, is not said: it may be one this person does not hold.
    IF EXISTS (SELECT FROM platform.intercompany_parties p WHERE (p.tenant_id, p.environment_id, p.company_id, p.party_entity_id, p.party_record_id)
        = (t, e, company, entity, record) AND p.counterparty_company_id <> counterparty AND p.ended_at IS NULL) THEN
      RAISE EXCEPTION 'intercompany.partyTaken'; END IF; END IF;
  UPDATE platform.intercompany_parties p SET ended_by = person, ended_at = clock_timestamp(), ended_request = request
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.counterparty_company_id, p.side, p.party_entity_id) = (t, e, company, counterparty, as_side, entity)
      AND p.ended_at IS NULL;
  IF record IS NOT NULL THEN
    INSERT INTO platform.intercompany_parties (tenant_id, environment_id, company_id, counterparty_company_id, side, party_entity_id, party_record_id, named_by, named_request)
      VALUES (t, e, company, counterparty, as_side, entity, record, person, request); END IF;
  RETURN true; END $$;

-- Whether a record stands for one of our companies, in any company: a merge asks it before the record goes.
CREATE FUNCTION north_star_internal.intercompany_party_stands(entity text, record uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.intercompany_parties p WHERE (p.tenant_id, p.environment_id, p.party_entity_id, p.party_record_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record) AND p.ended_at IS NULL)
$$;
REVOKE ALL ON FUNCTION north_star_internal.intercompany_party_stands(text,uuid) FROM PUBLIC;
-- Asked beside require_record_archivable, by the same role.
GRANT EXECUTE ON FUNCTION north_star_internal.intercompany_party_stands(text,uuid) TO north_star_module_runtime;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.intercompany_forward()',
      'north_star_internal.intercompany_shape(uuid,text)',
      'north_star_internal.intercompany_may(uuid,uuid,jsonb,boolean)',
      'north_star_internal.intercompany_bill_over(jsonb,uuid)',
      'north_star_internal.intercompany_pair_may(uuid,uuid,text,uuid,text)',
      'north_star_internal.intercompany_link(platform.intercompany_bills)',
      'north_star_internal.intercompany_declared(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP;
  FOREACH routine IN ARRAY ARRAY[
      'platform.intercompany_bill_facts(uuid,uuid,text,uuid)',
      'platform.intercompany_bill_open(uuid,uuid,text,uuid)',
      'platform.intercompany_bill_link(uuid,uuid,text,uuid,uuid,uuid)',
      'platform.intercompany_bill_links(uuid,uuid,text,uuid)',
      'platform.intercompany_bill_did(uuid,uuid,text,uuid,uuid)',
      'platform.intercompany_bill_pairs(uuid,uuid,integer)',
      'platform.intercompany_bill_between(uuid,uuid,uuid)',
      'platform.intercompany_parties_read(uuid,uuid)',
      'platform.intercompany_naming_companies(uuid)',
      'platform.intercompany_bill_buyers(uuid)',
      'platform.intercompany_party_did(text,uuid,uuid)',
      'platform.intercompany_party_name(uuid,uuid,uuid,text,text,uuid,uuid,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO north_star_runtime', routine); END LOOP; END $access$;
