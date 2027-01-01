-- CREDIT-FREED-COMPANY-1. Follow the company and both typed ends of the
-- stored credit. A bare credit UUID can occur in another company. Its work,
-- older credits, later drafts, claims and locks stay with that company.
-- Keep the public signatures, confirmation checks and order of locks.
--
-- A read has a company. A write, or the final lock before it, has a single
-- live source in the operation's own table, just as at preparation. No caller
-- supplies the company on a write. Never choose one of two possible owners.
CREATE FUNCTION north_star_internal.open_item_paper_at(note jsonb,storage jsonb,paper uuid,held uuid)
RETURNS TABLE (company_id uuid,invoice_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE head jsonb; invoice text := 'NULL::uuid'; BEGIN
  IF note->>'entityId' IS NULL THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  head := north_star_internal.open_item_credit_names(storage,note->>'entityId');
  IF note ? 'credits' THEN
    invoice := format('h.%I',head#>>ARRAY['at',note#>>'{credits,invoiceRelationId}']); END IF;
  EXECUTE format('SELECT h.legal_entity_id,%s FROM north_star_module.%I h
      WHERE (h.tenant_id,h.environment_id,h.record_id)=($1,$2,$3)
        AND h.archived_at IS NULL AND ($4 IS NULL OR h.legal_entity_id=$4)',invoice,head->>'table')
    INTO STRICT company_id,invoice_id USING north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),paper,held;
  IF company_id IS NULL THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  RETURN NEXT;
EXCEPTION WHEN no_data_found THEN
  IF held IS NULL THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
WHEN too_many_rows THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END $$;

-- The legacy mark does not distinguish two types that have the same
-- header and line IDs. An archived match in one type does not prove
-- the draft was removed when another type can also own the pair.
CREATE FUNCTION north_star_internal.open_item_other_lines(released uuid,note jsonb,storage jsonb,
  paper uuid,held uuid,kept uuid[]) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  lines jsonb; other jsonb; ambiguous boolean; BEGIN
  FOR other IN SELECT DISTINCT p->'lines'
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op
      CROSS JOIN LATERAL (SELECT coalesce(op#>'{openItem,issue,item}',op#>'{openItem,item}') AS p) binding
      WHERE p ? 'lines' AND p->>'entityId'<>note->>'entityId' LOOP
    lines := north_star_internal.open_item_credit_names(storage,other->>'entityId');
    EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I l
        WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.record_id=ANY($5))',
        lines->>'table',lines#>>ARRAY['at',other->>'relationId'])
      INTO ambiguous USING t,e,held,paper,kept;
    IF ambiguous THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- A supplied line remembers the paper ID and its company, but no type.
-- Match the line and its parent in this type. If another type also owns
-- that exact pair, the original mark cannot pick between them safely.
CREATE FUNCTION north_star_internal.open_item_paper_lines(released uuid,note jsonb,storage jsonb,
  paper uuid,held uuid,wanted uuid[]) RETURNS uuid[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  lines jsonb; kept uuid[]; ambiguous boolean; BEGIN
  IF coalesce(cardinality(wanted),0)=0 OR note#>>'{lines,entityId}' IS NULL THEN RETURN '{}'; END IF;
  lines := north_star_internal.open_item_credit_names(storage,note#>>'{lines,entityId}');
  EXECUTE format('SELECT array_agg(l.record_id) FROM north_star_module.%I l
      WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.record_id=ANY($5)',
      lines->>'table',lines#>>ARRAY['at',note#>>'{lines,relationId}'])
    INTO kept USING t,e,held,paper,wanted;
  IF kept IS NULL THEN RETURN '{}'; END IF;
  ambiguous := north_star_internal.open_item_other_lines(released,note,storage,paper,held,kept);
  IF ambiguous THEN RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
  RETURN kept; END $$;

-- Exclude this credit's own stored lines, not every credit that happens
-- to have the same header ID. The old total already counts all the other
-- IDs. Add any different type sharing this ID for this very billed line.
CREATE FUNCTION north_star_internal.open_item_credited_before(billed uuid,credit uuid,held uuid,mine uuid[])
RETURNS TABLE (quantity numeric,amount_minor bigint)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.open_item_credited(billed,credit)
      + coalesce(sum(p.quantity) FILTER (WHERE p.credit_id=credit),0),
      coalesce(sum(p.amount_minor),0)::bigint
    FROM platform.open_item_credited_claims p
    WHERE (p.tenant_id,p.environment_id,p.legal_entity_id,p.line_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),held,billed)
      AND p.released_at IS NULL AND (p.credit_id<>credit OR p.credit_line_id<>ALL(mine)) $$;

CREATE FUNCTION north_star_internal.open_item_credit_claims(item jsonb, storage jsonb, credit uuid, held uuid)
RETURNS TABLE(credit_line_id uuid, line_id uuid, company uuid, origin uuid, taken numeric, amount numeric,
  claimed numeric, claimed_minor bigint, earlier numeric, earlier_minor bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  billed jsonb := north_star_internal.open_item_credit_names(storage,item#>>'{credits,invoice,lines,entityId}');
  quantity text := names#>>ARRAY['at', item#>>'{credits,quantityFieldId}']; invoice uuid; mine uuid[]; BEGIN
  SELECT p.invoice_id INTO invoice FROM north_star_internal.open_item_paper_at(item,storage,credit,held) p;
  EXECUTE format('SELECT array_agg(l.record_id) FROM north_star_module.%I l
      WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',
      names->>'table',names#>>ARRAY['at',item#>>'{lines,relationId}'])
    INTO mine USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),held,credit;
  RETURN QUERY EXECUTE format('SELECT l.record_id, s.line_id, s.legal_entity_id, s.origin_line_id, %s, l.%I::numeric,
      s.quantity, s.amount_minor, prior.quantity, prior.amount_minor
    FROM north_star_module.%I l JOIN platform.open_item_supplied_lines s
      ON (s.tenant_id, s.environment_id, s.legal_entity_id, s.line_id) = (l.tenant_id, l.environment_id, l.legal_entity_id, l.%I)
    JOIN north_star_module.%I b
      ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.record_id,b.%I)
        = (s.tenant_id,s.environment_id,s.legal_entity_id,s.line_id,s.item_id)
    CROSS JOIN LATERAL north_star_internal.open_item_credited_before(s.line_id,$3,$4,$6) prior
    WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, $3) AND l.archived_at IS NULL
      AND l.legal_entity_id = $4 AND s.item_id = $5
      AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND s.quantity_line_id IS NOT NULL ORDER BY 1',
    CASE WHEN quantity IS NULL THEN 'NULL::numeric' ELSE format('l.%I::numeric', quantity) END,
    names#>>ARRAY['at', item#>>'{lines,amountFieldId}'], names->>'table',
    names#>>ARRAY['at', item#>>'{credits,lineRelationId}'], billed->>'table',
    billed#>>ARRAY['at',item#>>'{credits,invoice,lines,relationId}'], names#>>ARRAY['at', item#>>'{lines,relationId}'])
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), credit, held, invoice, mine; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_typed_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE facts jsonb := north_star_internal.open_item_post_credit_facts(binding, storage, item_id, company); BEGIN
  IF NOT coalesce(binding#>'{item,credits}' ? 'quantityFieldId', false) OR facts IS NULL THEN RETURN facts; END IF;
  RETURN facts || jsonb_build_object('creditedClaims', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'taken', trim_scale(c.taken)::text, 'amount', c.amount::text, 'claimed', trim_scale(c.claimed)::text,
      'claimedMinor', c.claimed_minor::text, 'earlier', trim_scale(c.earlier)::text, 'earlierMinor', c.earlier_minor::text, 'line', c.line_id) ORDER BY c.credit_line_id), '[]')
    FROM north_star_internal.open_item_credit_claims(binding->'item', storage, item_id, company) c)); END $$;

-- Only claims belonging to the invoice the credit actually names.
CREATE FUNCTION north_star_internal.open_item_credit_named(note jsonb,storage jsonb,credit uuid,held uuid,released uuid)
RETURNS uuid[] LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE own jsonb; named uuid[]; invoice uuid; BEGIN
  IF held IS NULL OR note IS NULL OR NOT note ? 'credits' THEN RETURN '{}'; END IF;
  SELECT p.invoice_id INTO invoice FROM north_star_internal.open_item_paper_at(note,storage,credit,held) p;
  IF invoice IS NULL THEN RETURN '{}'; END IF;
  own := north_star_internal.open_item_credit_names(storage,note#>>'{lines,entityId}');
  EXECUTE format('SELECT array_agg(DISTINCT s.line_id) FROM north_star_module.%I l
      JOIN platform.open_item_supplied_lines s
        ON (s.tenant_id,s.environment_id,s.legal_entity_id,s.line_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4)
        AND s.item_id=$5 AND l.archived_at IS NULL',
    own->>'table',own#>>ARRAY['at',note#>>'{credits,lineRelationId}'],own#>>ARRAY['at',note#>>'{lines,relationId}'])
    INTO named USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),held,credit,invoice;
  RETURN north_star_internal.open_item_paper_lines(released,note#>'{credits,invoice}',storage,invoice,held,named); END $$;

-- Issue and void only this paper's supplied lines and quantity claims (0323).
CREATE OR REPLACE FUNCTION platform.open_item_mark_supplied(grant_key uuid, item uuid, lines uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; changed integer; note jsonb; storage jsonb; over record; held uuid; owned uuid[]; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.input->>'recordId' IS DISTINCT FROM item::text THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  SELECT p.note,p.storage INTO note,storage FROM north_star_internal.open_item_note_of(g.release_id,g.operation_id) p;
  SELECT p.company_id INTO held FROM north_star_internal.open_item_paper_at(note,storage,item,NULL) p;
  owned := north_star_internal.open_item_paper_lines(g.release_id,note,storage,item,held,ARRAY(
      SELECT m.line_id FROM platform.open_item_supplied_lines m
        WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.item_id)=(tenant,environment,held,item)
          AND m.released_at IS NULL
      UNION ALL SELECT a.credit_line_id FROM platform.open_item_credited_claims a
        WHERE note ? 'credits' AND (a.tenant_id,a.environment_id,a.legal_entity_id,a.credit_id)=(tenant,environment,held,item)
          AND a.released_at IS NULL));
  IF note ? 'credits' THEN
    PERFORM north_star_internal.open_item_credit_named(note,storage,item,held,g.release_id); END IF;
  IF g.capability_id = 'northstar.openitem:capability.open_item_issue' THEN
    PERFORM north_star_internal.open_item_lock_origins(ARRAY(
      SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.legal_entity_id, s.item_id) = (tenant, environment, held, item)
          AND s.line_id = ANY(owned) AND s.released_at IS NULL));
    IF lines IS NULL OR EXISTS (SELECT FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.legal_entity_id, s.item_id) = (tenant, environment, held, item)
          AND s.line_id = ANY(owned)
          AND s.issued_at IS NULL AND s.released_at IS NULL AND s.line_id <> ALL(lines)) THEN
      RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
    IF EXISTS (SELECT FROM platform.open_item_supplied_lines s,
          LATERAL north_star_internal.stock_line_out(s.legal_entity_id, ARRAY[s.quantity_line_id]) o
        WHERE (s.tenant_id, s.environment_id, s.legal_entity_id, s.item_id) = (tenant, environment, held, item)
          AND s.line_id = ANY(owned)
          AND s.quantity_line_id IS NOT NULL AND s.issued_at IS NULL AND s.released_at IS NULL
          AND s.quantity > o.quantity_out) THEN
      RAISE EXCEPTION 'openItem.supplyOverTaken'; END IF;
    UPDATE platform.open_item_supplied_lines s SET issued_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.legal_entity_id, s.item_id) = (tenant, environment, held, item)
          AND s.line_id = ANY(owned)
        AND s.line_id = ANY(lines) AND s.issued_at IS NULL AND s.released_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> coalesce(array_length(lines, 1), 0) THEN RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
    IF note ? 'credits' THEN
      PERFORM north_star_internal.open_item_lock_origins(ARRAY(
        SELECT c.origin::text FROM north_star_internal.open_item_credit_claims(note, storage, item, held) c));
      IF EXISTS (SELECT FROM north_star_internal.open_item_credit_claims(note, storage, item, held) c WHERE c.taken <= 0) THEN
        RAISE EXCEPTION 'openItemPost.creditQuantityInvalid'; END IF;
      -- Never more than was billed, over every credit of the line.
      SELECT greatest(max(c.claimed - c.earlier), 0) AS remaining, sum(c.taken) AS taken INTO over
        FROM north_star_internal.open_item_credit_claims(note, storage, item, held) c GROUP BY c.line_id
        HAVING sum(c.taken) > max(c.claimed - c.earlier) LIMIT 1;
      IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverQuantity: % %', trim_scale(over.remaining), trim_scale(over.taken); END IF;
      INSERT INTO platform.open_item_credited_claims
          (tenant_id, environment_id, legal_entity_id, credit_id, credit_line_id, line_id, quantity, amount_minor, beside)
        SELECT tenant, environment, c.company, item, c.credit_line_id, c.line_id, c.taken, round(c.amount * 100)::bigint,
          ARRAY(SELECT o.line_id FROM platform.open_item_supplied_lines o
            WHERE (o.tenant_id, o.environment_id, o.legal_entity_id, o.origin_line_id) = (tenant, environment, c.company, c.origin)
              AND o.released_at IS NULL
              AND NOT EXISTS (SELECT FROM platform.open_item_credited_claims p
                WHERE (p.tenant_id, p.environment_id, p.legal_entity_id, p.line_id) = (tenant, environment, held, c.line_id)
                  AND p.released_at IS NULL AND p.quantity IS NOT NULL AND o.line_id <> ALL (p.beside)))
        FROM north_star_internal.open_item_credit_claims(note, storage, item, held) c; END IF;
  ELSIF g.capability_id = 'northstar.openitem:capability.open_item_void' AND lines IS NULL THEN
    PERFORM north_star_internal.open_item_lock_origins(ARRAY(
      SELECT s.origin_line_id::text FROM platform.open_item_credited_claims c
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, legal_entity_id, line_id)
        WHERE note ? 'credits' AND (c.tenant_id, c.environment_id, c.legal_entity_id, c.credit_id) = (tenant, environment, held, item)
          AND c.credit_line_id = ANY(owned) AND c.released_at IS NULL));
    IF EXISTS (SELECT FROM platform.open_item_credited_claims c
          JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, legal_entity_id, line_id)
          CROSS JOIN LATERAL north_star_internal.stock_line_out(s.legal_entity_id, ARRAY[s.quantity_line_id]) o
          JOIN platform.open_item_supplied_lines n ON (n.tenant_id, n.environment_id, n.legal_entity_id, n.origin_line_id)
              = (s.tenant_id, s.environment_id, s.legal_entity_id, s.origin_line_id)
            AND n.released_at IS NULL AND n.line_id <> ALL (c.beside)
        WHERE note ? 'credits' AND (c.tenant_id, c.environment_id, c.legal_entity_id, c.credit_id) = (tenant, environment, held, item)
          AND c.credit_line_id = ANY(owned) AND c.released_at IS NULL
          AND c.quantity IS NOT NULL AND s.released_at IS NULL
          AND s.quantity - (SELECT prior.quantity FROM north_star_internal.open_item_credited_before(
            s.line_id,item,held,owned) prior) > o.quantity_out) THEN
      RAISE EXCEPTION 'openItem.creditVoidBilledSince'; END IF;
    UPDATE platform.open_item_credited_claims c SET released_at = clock_timestamp()
      WHERE note ? 'credits' AND (c.tenant_id, c.environment_id, c.legal_entity_id, c.credit_id) = (tenant, environment, held, item)
          AND c.credit_line_id = ANY(owned) AND c.released_at IS NULL;
    -- MONEY-ASKS-1: "do not bill it again" is in the input the person confirmed. The lines stay
    -- issued and unreleased, so everything that asks what is billed goes on finding them billed.
    IF g.input#>>'{arguments,again}' = 'notBilled' THEN
      IF NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
          WHERE (s.tenant_id, s.environment_id, s.legal_entity_id, s.item_id) = (tenant, environment, held, item)
          AND s.line_id = ANY(owned)
            AND s.issued_at IS NOT NULL AND s.released_at IS NULL) THEN
        RAISE EXCEPTION 'openItem.voidNothingDue'; END IF;
      RETURN; END IF;
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.legal_entity_id, s.item_id) = (tenant, environment, held, item)
          AND s.line_id = ANY(owned) AND s.released_at IS NULL;
  ELSE RAISE EXCEPTION 'openItem.supplyUnbound'; END IF; END $$;

-- Count the stored credit, its earlier credits and the billed amount inside one company.
CREATE FUNCTION north_star_internal.open_item_credit_whole(note jsonb,storage jsonb,credit uuid,held uuid,released uuid)
RETURNS TABLE (line_id uuid,item_id uuid,company uuid,credits uuid[],earlier numeric)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice uuid; own jsonb; billed jsonb; one jsonb; head jsonb; line jsonb; named uuid[]; mine jsonb; found jsonb; taken jsonb := '[]'; BEGIN
  IF held IS NULL OR note IS NULL OR NOT note ? 'credits' THEN RETURN; END IF;
  SELECT p.invoice_id INTO invoice FROM north_star_internal.open_item_paper_at(note,storage,credit,held) p;
  IF invoice IS NULL THEN RETURN; END IF;
  own := north_star_internal.open_item_credit_names(storage,note#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''credit'',$3,''line'',l.%1$I,''amount'',l.%2$I)),''[]''),
        array_agg(l.%1$I) FILTER (WHERE NOT EXISTS (SELECT FROM platform.open_item_supplied_lines m
          WHERE (m.tenant_id,m.environment_id,m.line_id)=($1,$2,l.record_id) AND m.legal_entity_id=$4 AND m.item_id=$3 AND m.released_at IS NULL))
      FROM north_star_module.%3$I l WHERE (l.tenant_id,l.environment_id,l.%4$I)=($1,$2,$3)
        AND l.legal_entity_id=$4 AND l.archived_at IS NULL',
    own#>>ARRAY['at',note#>>'{credits,lineRelationId}'],own#>>ARRAY['at',note#>>'{lines,amountFieldId}'],
    own->>'table',own#>>ARRAY['at',note#>>'{lines,relationId}']) INTO mine,named USING t,e,credit,held;
  IF named IS NULL THEN RETURN; END IF;
  named := north_star_internal.open_item_paper_lines(released,note#>'{credits,invoice}',storage,invoice,held,named);
  IF cardinality(named)=0 THEN RETURN; END IF;
  taken := mine;
  FOR one IN SELECT c FROM jsonb_array_elements(note#>'{credits,creditors}') c LOOP
    head := north_star_internal.open_item_credit_names(storage,one->>'entityId');
    line := north_star_internal.open_item_credit_names(storage,one#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''credit'',h.record_id,''earlier'',true,''line'',l.%I,''amount'',l.%I)),''[]'')
        FROM north_star_module.%I h JOIN north_star_module.%I l
          ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
        WHERE (h.tenant_id,h.environment_id)=($1,$2) AND l.%I = ANY ($4) AND h.record_id IS DISTINCT FROM $3
          AND h.legal_entity_id=$6 AND h.%I=$7
          AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($5)',
      line#>>ARRAY['at',one->>'lineRelationId'],line#>>ARRAY['at',one#>>'{lines,amountFieldId}'],
      head->>'table',line->>'table',line#>>ARRAY['at',one#>>'{lines,relationId}'],
      line#>>ARRAY['at',one->>'lineRelationId'],head#>>ARRAY['at',one->>'invoiceRelationId'],
      head#>>ARRAY['at',one->>'stateFieldId'])
      INTO found USING t,e,CASE WHEN one->>'entityId'=note->>'entityId' THEN credit END,
        named,ARRAY(SELECT jsonb_array_elements_text(one->'live')),held,invoice;
    taken := taken || found; END LOOP;
  billed := north_star_internal.open_item_credit_names(storage,note#>>'{credits,invoice,lines,entityId}');
  RETURN QUERY EXECUTE format('SELECT s.line_id,s.item_id,s.legal_entity_id,k.credits,k.earlier
      FROM platform.open_item_supplied_lines s
      JOIN north_star_module.%I b ON (b.tenant_id,b.environment_id,b.record_id)=(s.tenant_id,s.environment_id,s.line_id)
      CROSS JOIN LATERAL (SELECT sum((x->>''amount'')::numeric) AS amount,array_agg(DISTINCT (x->>''credit'')::uuid) AS credits,
          coalesce(sum((x->>''amount'')::numeric) FILTER (WHERE x ? ''earlier''),0) AS earlier
        FROM jsonb_array_elements($4) x WHERE (x->>''line'')::uuid=s.line_id) k
      WHERE (s.tenant_id,s.environment_id)=($1,$2) AND s.line_id=ANY($3) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
        AND s.legal_entity_id=$5 AND s.item_id=$6 AND b.legal_entity_id=$5 AND b.%3$I=s.item_id
        AND b.%2$I>0 AND k.amount>=b.%2$I
        AND (s.quantity_line_id IS NULL
          OR (SELECT o.quantity_out FROM north_star_internal.stock_line_out(s.legal_entity_id,ARRAY[s.quantity_line_id]) o)>0)
      ORDER BY 1',billed->>'table',billed#>>ARRAY['at',note#>>'{credits,invoice,lines,amountFieldId}'],
        billed#>>ARRAY['at',note#>>'{credits,invoice,lines,relationId}'])
    USING t,e,named,taken,held,invoice; END $$;

CREATE OR REPLACE FUNCTION platform.open_item_credit_due(released uuid,operation text,record uuid,company uuid)
RETURNS TABLE (line_id uuid,item_id uuid,earlier numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT w.line_id,w.item_id,w.earlier FROM north_star_internal.open_item_note_of(released,operation) n
    CROSS JOIN LATERAL north_star_internal.open_item_credit_whole(n.note,n.storage,record,company,released) w
    WHERE w.company = open_item_credit_due.company $$;

CREATE OR REPLACE FUNCTION platform.open_item_credit_coverage(released uuid,operation text,record uuid,company uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); named uuid[]; BEGIN
  SELECT north_star_internal.open_item_credit_named(n.note,n.storage,record,company,released)
    INTO named FROM north_star_internal.open_item_note_of(released,operation) n;
  PERFORM FROM platform.billing_service_coverage c
    JOIN (SELECT x->>'recordId' AS id,bool_or(cs.service_record::text=x->>'recordId' AND jsonb_array_length(s.sources)>1) AS unit
        FROM platform.open_item_supplied_lines s
        JOIN platform.billing_charge_lines l USING (tenant_id,environment_id,line_id)
        JOIN platform.billing_charge_sets cs USING (tenant_id,environment_id,charge_set_id)
        CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
        WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.legal_entity_id=company AND cs.legal_entity_id=company
          AND s.line_id=ANY(named) GROUP BY 1) r ON r.id=c.service_record::text
    WHERE (c.tenant_id,c.environment_id,c.legal_entity_id)=(t,e,company)
    ORDER BY r.unit,c.service_record,c.plan_id COLLATE "C" FOR UPDATE OF c; END $$;

CREATE OR REPLACE FUNCTION platform.open_item_credit_origins(released uuid,operation text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); named uuid[]; n record; held uuid; BEGIN
  SELECT * INTO n FROM north_star_internal.open_item_note_of(released,operation);
  IF n.note IS NULL OR NOT n.note ? 'credits' THEN RETURN; END IF;
  SELECT p.company_id INTO held FROM north_star_internal.open_item_paper_at(n.note,n.storage,record,NULL) p;
  named := north_star_internal.open_item_credit_named(n.note,n.storage,record,held,released);
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(
    SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.legal_entity_id=held AND s.line_id=ANY(named)
    UNION SELECT x->>'recordId' FROM platform.open_item_supplied_lines s,jsonb_array_elements(s.sources) x
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.legal_entity_id=held AND s.line_id=ANY(named))); END $$;

CREATE OR REPLACE FUNCTION platform.open_item_credit_free(grant_key uuid,record uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; n record; shown uuid[]; whole uuid[]; company_day date; person text; company uuid; freed integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  -- A step of another press or an older client says nothing: the lines stay billed.
  IF g.input#>'{arguments,dueLines}' IS NULL THEN RETURN 0; END IF;
  SELECT * INTO n FROM north_star_internal.open_item_note_of(g.release_id,g.operation_id);
  SELECT p.company_id INTO company FROM north_star_internal.open_item_paper_at(n.note,n.storage,record,NULL) p;
  shown := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(g.input#>'{arguments,dueLines}') x ORDER BY 1);
  SELECT coalesce(array_agg(w.line_id ORDER BY w.line_id),'{}') INTO whole
    FROM north_star_internal.open_item_credit_whole(n.note,n.storage,record,company,g.release_id) w;
  IF whole <> shown THEN RAISE EXCEPTION 'openItem.creditDueChanged'; END IF;
  IF g.input#>>'{arguments,again}' IS DISTINCT FROM 'bill' THEN RETURN 0; END IF;
  IF cardinality(whole) = 0 THEN RAISE EXCEPTION 'openItem.creditDueChanged'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,company);
  INSERT INTO platform.open_item_freed_lines
    (tenant_id,environment_id,line_id,item_id,credit_id,company_id,credits,beside,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    SELECT t,e,w.line_id,w.item_id,record,w.company,w.credits,ARRAY(SELECT b.line_id FROM north_star_internal.open_item_same_work(w.line_id) b
          WHERE b.line_id<>ALL(whole)),g.human_id,person,
        coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id
      FROM north_star_internal.open_item_credit_whole(n.note,n.storage,record,company,g.release_id) w;
  UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
    WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.legal_entity_id=company AND s.line_id=ANY(whole) AND s.issued_at IS NOT NULL AND s.released_at IS NULL;
  GET DIAGNOSTICS freed = ROW_COUNT;
  IF freed <> cardinality(whole) THEN RAISE EXCEPTION 'openItem.creditDueChanged'; END IF;
  RETURN freed; END $$;

-- A contributing ID in the old array is necessary, never sufficient. The
-- typed credit still has to name this original invoice and line in this company.
CREATE FUNCTION north_star_internal.open_item_freed_for(note jsonb,storage jsonb,credit uuid,held uuid,released uuid)
RETURNS uuid[] LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE named uuid[] := north_star_internal.open_item_credit_named(note,storage,credit,held,released); BEGIN
  RETURN ARRAY(SELECT f.line_id FROM platform.open_item_freed_lines f
    JOIN platform.open_item_supplied_lines s
      ON (s.tenant_id,s.environment_id,s.legal_entity_id,s.item_id,s.line_id)
        =(f.tenant_id,f.environment_id,f.company_id,f.item_id,f.line_id)
    WHERE (f.tenant_id,f.environment_id,f.company_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),held)
      AND f.taken_back_at IS NULL AND f.credits @> ARRAY[credit] AND f.line_id=ANY(named)
      AND s.issued_at IS NOT NULL AND s.released_at IS NOT NULL ORDER BY 1); END $$;

CREATE FUNCTION north_star_internal.open_item_freed_billed(note jsonb,storage jsonb,credit uuid, held uuid,freed uuid[],released uuid)
RETURNS TABLE (line_id uuid,item_id uuid,issued boolean,gone boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  head jsonb; line jsonb; one record; BEGIN
  IF note IS NULL OR NOT note ? 'credits' THEN RETURN; END IF;
  head := north_star_internal.open_item_credit_names(storage,note#>>'{credits,invoice,entityId}');
  line := north_star_internal.open_item_credit_names(storage,note#>>'{credits,invoice,lines,entityId}');
  FOR one IN SELECT DISTINCT n.line_id,n.item_id,n.issued_at IS NOT NULL AS stands
      FROM platform.open_item_freed_lines f CROSS JOIN LATERAL north_star_internal.open_item_same_work(f.line_id) w
      JOIN platform.open_item_supplied_lines n ON (n.tenant_id,n.environment_id,n.line_id)=(f.tenant_id,f.environment_id,w.line_id)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.company_id=held AND n.legal_entity_id=held
        AND f.taken_back_at IS NULL AND f.credits @> ARRAY[credit] AND f.line_id=ANY(freed)
        AND w.line_id<>ALL(f.beside) ORDER BY 1 LOOP
    line_id := one.line_id; item_id := one.item_id; issued := one.stands; gone := false;
    -- A line that this type of bill does not hold stands: nothing is judged by a guess.
    IF NOT one.stands THEN
      EXECUTE format('SELECT h.archived_at IS NOT NULL OR l.archived_at IS NOT NULL FROM north_star_module.%I h JOIN north_star_module.%I l
          ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
          WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,$3) AND h.legal_entity_id=$4 AND h.record_id=$5',
        head->>'table',line->>'table',line#>>ARRAY['at',note#>>'{credits,invoice,lines,relationId}'])
        INTO gone USING t,e,one.line_id,held,one.item_id;
      gone := coalesce(gone,false);
      IF gone AND north_star_internal.open_item_other_lines(released,note#>'{credits,invoice}',storage,
          one.item_id,held,ARRAY[one.line_id]) THEN gone := false; END IF; END IF;
    RETURN NEXT; END LOOP; END $$;

CREATE OR REPLACE FUNCTION platform.open_item_credit_billed_since(released uuid,operation text,record uuid,company uuid)
RETURNS TABLE (line_id uuid,item_id uuid,issued boolean,gone boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.* FROM north_star_internal.open_item_note_of(released,operation) n
    CROSS JOIN LATERAL north_star_internal.open_item_freed_billed(n.note,n.storage,record,company,
      north_star_internal.open_item_freed_for(n.note,n.storage,record,company,released),released) b ORDER BY 1 $$;

CREATE OR REPLACE FUNCTION platform.open_item_credit_take_back(grant_key uuid,record uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; n record; held uuid; freed uuid[]; drafted uuid[]; back integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_void'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  SELECT * INTO n FROM north_star_internal.open_item_note_of(g.release_id,g.operation_id);
  SELECT p.company_id INTO held FROM north_star_internal.open_item_paper_at(n.note,n.storage,record,NULL) p;
  freed := north_star_internal.open_item_freed_for(n.note,n.storage,record,held,g.release_id);
  IF cardinality(freed) = 0 THEN RETURN 0; END IF;
  SELECT array_agg(b.line_id) FILTER (WHERE b.gone),count(*) FILTER (WHERE NOT b.gone) INTO drafted,back
    FROM north_star_internal.open_item_freed_billed(n.note,n.storage,record,held,freed,g.release_id) b;
  IF back > 0 THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END IF;
  UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
    WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.legal_entity_id=held AND s.line_id=ANY(drafted) AND s.issued_at IS NULL AND s.released_at IS NULL;
  UPDATE platform.open_item_freed_lines f SET taken_back_at = clock_timestamp(),taken_back_xact = pg_current_xact_id()
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.company_id=held AND f.credits @> ARRAY[record]
      AND f.taken_back_at IS NULL AND f.line_id=ANY(freed);
  GET DIAGNOSTICS back = ROW_COUNT;
  IF back <> cardinality(freed) THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END IF;
  <<claim>> BEGIN
    UPDATE platform.open_item_supplied_lines s SET released_at = NULL
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.legal_entity_id=held AND s.line_id=ANY(freed) AND s.released_at IS NOT NULL;
    GET DIAGNOSTICS back = ROW_COUNT;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END;
  IF back <> cardinality(freed) THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END IF;
  RETURN back; END $$;

-- No runtime grant on these helpers. Retire the unscoped signatures only
-- after both the posting and supply callers have changed.
REVOKE ALL ON FUNCTION north_star_internal.open_item_paper_at(jsonb,jsonb,uuid,uuid),
  north_star_internal.open_item_paper_lines(uuid,jsonb,jsonb,uuid,uuid,uuid[]),
  north_star_internal.open_item_other_lines(uuid,jsonb,jsonb,uuid,uuid,uuid[]),
  north_star_internal.open_item_credited_before(uuid,uuid,uuid,uuid[]),
  north_star_internal.open_item_credit_claims(jsonb,jsonb,uuid,uuid),
  north_star_internal.open_item_credit_named(jsonb,jsonb,uuid,uuid,uuid),
  north_star_internal.open_item_credit_whole(jsonb,jsonb,uuid,uuid,uuid),
  north_star_internal.open_item_freed_for(jsonb,jsonb,uuid,uuid,uuid),
  north_star_internal.open_item_freed_billed(jsonb,jsonb,uuid,uuid,uuid[],uuid) FROM PUBLIC;
DROP FUNCTION north_star_internal.open_item_credit_claims(jsonb,jsonb,uuid);
DROP FUNCTION north_star_internal.open_item_credit_named(uuid,text,uuid);
DROP FUNCTION north_star_internal.open_item_credit_whole(jsonb,jsonb,uuid);
DROP FUNCTION north_star_internal.open_item_freed_billed(jsonb,jsonb,uuid);
