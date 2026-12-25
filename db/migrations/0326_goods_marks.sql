-- SHOP-RESULT-2: the mark that says which shop, department or place a cost belongs
-- to, on goods: sold, used, back, counted, scrapped, a cost that arrives later, the
-- price difference of a supplier's credit, finished goods. The company names the
-- links that give it; without them every plan, digest and entry is the same to the
-- byte as before.
--
-- 1. FIXED ONCE. Every stock posting writes its obligation row before it books, also
--    when it has to wait. The marks of its movements are worked out there and kept on
--    that row: the line's own link, else its paper's, else that of the record the
--    goods are for, else the place's. What takes an earlier movement back has the
--    marks of that one. A release, a part back and a later cost read the row and never
--    ask the place again, wherever it belongs by then.
-- 2. COPIED, NOT ASKED AGAIN. A cost that moves on says what it is taken from; the
--    proof finds each mark on those lines or goods. Neither the poster's right nor an
--    archive is asked, and nothing is held.
-- 3. An undo carries the marks of what it undoes: a count's and a supplier credit's
--    did not.
-- No role, permission, account kind, grant or table. Two columns.

ALTER TABLE platform.stock_accounting_obligations ADD COLUMN marks jsonb;
ALTER TABLE platform.stock_cost_claims ADD COLUMN taken_from jsonb;

-- What each of these goods names, by movement: the members of the declared kinds,
-- sorted as a set holds them. `goods` are rows of movement, line_entity, line, entity,
-- record, cost_entity, cost and location. Null when the release names no such link.
CREATE FUNCTION north_star_internal.stock_marks_of(released uuid,c uuid,goods jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  kinds jsonb; storage jsonb; kind jsonb; link jsonb; rel jsonb; source jsonb; ids uuid[]; named jsonb; found jsonb; marks jsonb:='{}'; BEGIN
  SELECT jsonb_agg(k ORDER BY k->>'dimensionId' COLLATE "C") INTO kinds FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.query-catalog')#>'{ledgerDimensions,kinds}') k WHERE k ? 'goods';
  IF kinds IS NULL THEN RETURN NULL; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT k FROM jsonb_array_elements(kinds) WITH ORDINALITY x(k,n) ORDER BY n LOOP
    found:='{}';
    FOR step IN 1..4 LOOP FOR link IN SELECT l FROM jsonb_array_elements(kind->'goods') l ORDER BY l->>'relationId' COLLATE "C" LOOP
      SELECT array_agg(DISTINCT CASE step WHEN 1 THEN (g->>'line')::uuid WHEN 2 THEN (g->>'record')::uuid WHEN 3 THEN (g->>'cost')::uuid ELSE (g->>'location')::uuid END)
        INTO ids FROM jsonb_array_elements(goods) g WHERE NOT found ? (g->>'movement') AND CASE step WHEN 1 THEN g->>'line_entity'=link->>'entityId'
          WHEN 2 THEN g->>'entity'=link->>'entityId' WHEN 3 THEN g->>'cost_entity'=link->>'entityId' ELSE link->'place'='true'::jsonb END;
      CONTINUE WHEN ids IS NULL;
      SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=link->>'relationId'
        AND r->>'sourceEntityId'=link->>'entityId' AND r->>'targetEntityId'=kind->>'entityId' AND r->>'ownership'='reference';
      SELECT s INTO STRICT source FROM jsonb_array_elements(storage->'entities') s WHERE s->>'entityId'=link->>'entityId';
      EXECUTE format('SELECT jsonb_object_agg(record_id::text,%1$I::text) FROM north_star_module.%2$I
          WHERE (tenant_id,environment_id)=($1,$2) AND record_id=ANY($3) AND %1$I IS NOT NULL AND %3$s',
        rel#>>'{relationColumn,physicalName}',source->>'physicalTableName',
        CASE WHEN source ? 'legalEntity' THEN 'legal_entity_id=$4' ELSE '$4::uuid IS NOT NULL' END) INTO named USING t,e,ids,c;
      CONTINUE WHEN named IS NULL;
      SELECT found||coalesce(jsonb_object_agg(g->>'movement',named->x.id),'{}') INTO found FROM jsonb_array_elements(goods) g
        CROSS JOIN LATERAL (SELECT CASE step WHEN 1 THEN g->>'line' WHEN 2 THEN g->>'record' WHEN 3 THEN g->>'cost' ELSE g->>'location' END AS id) x
        WHERE NOT found ? (g->>'movement') AND named ? x.id AND CASE step WHEN 1 THEN g->>'line_entity'=link->>'entityId'
          WHEN 2 THEN g->>'entity'=link->>'entityId' WHEN 3 THEN g->>'cost_entity'=link->>'entityId' ELSE true END; END LOOP; END LOOP;
    -- A saved record or a place names it: that it exists for this company is asked, nothing of the person. Once for each
    -- record: a hundred lines of one shelf are one question.
    FOR named IN SELECT to_jsonb(f.value) FROM jsonb_each_text(found) f GROUP BY f.value LOOP
      IF NOT north_star_internal.ledger_mark_known(released,c,jsonb_build_object('dimensionId',kind->>'dimensionId','entityId',kind->>'entityId',
          'recordId',named#>>'{}')) THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END LOOP;
    SELECT marks||coalesce(jsonb_object_agg(f.key,coalesce(marks->f.key,'[]')||jsonb_build_array(jsonb_build_object(
        'dimensionId',kind->>'dimensionId','entityId',kind->>'entityId','recordId',f.value))),'{}') INTO marks FROM jsonb_each_text(found) f; END LOOP;
  RETURN marks; END $$;

-- The mark fixed on one movement; null when it has none.
CREATE FUNCTION north_star_internal.stock_mark(c uuid,movement uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT b.marks->m.movement_id::text FROM platform.inventory_movement_facts m
    JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,movement)
$$;

-- Whoever books goods, now or later: the marks stand on the obligation before the entry
-- is written, and no writer states them. A movement without a cost has none to give.
CREATE FUNCTION north_star_internal.stock_marks_fixed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE fresh jsonb; copied jsonb; released uuid; BEGIN
  NEW.marks:=NULL;
  SELECT jsonb_agg(jsonb_build_object('movement',m.movement_id,'line_entity',m.source_line_entity_id,'line',m.source_line_id,'entity',m.source_entity_id,
        'record',m.source_record_id,'cost_entity',m.cost_object_entity_id,'cost',m.cost_object_record_id,'location',m.location_id))
      FILTER (WHERE m.reversal_of_movement_id IS NULL),
    jsonb_object_agg(m.movement_id,north_star_internal.stock_mark(NEW.company_id,m.reversal_of_movement_id)) FILTER (WHERE m.reversal_of_movement_id IS NOT NULL)
    INTO fresh,copied FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id)
      AND m.effect NOT IN ('transferIn','transferOut','mergeOut','mergeIn');
  IF fresh IS NOT NULL THEN
    SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(NEW.tenant_id,NEW.environment_id);
    fresh:=north_star_internal.stock_marks_of(released,NEW.company_id,fresh); END IF;
  NEW.marks:=nullif(coalesce(fresh,'{}')||jsonb_strip_nulls(coalesce(copied,'{}')),'{}');
  RETURN NEW; END $$;
CREATE TRIGGER stock_marks_fixed BEFORE INSERT ON platform.stock_accounting_obligations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_marks_fixed();

-- 0325 whole, plus the goods: what was fixed when they went, and a cost that moves on.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_mark_copied(company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN kind = 'recognition' AND provenance->>'sourceTypeId' = 'northstar.ledger:source.recognition_run' THEN
      EXISTS (SELECT FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company) AND s.marks @> jsonb_build_array(member))
    WHEN kind = 'posting' AND provenance->>'sourceTypeId' = 'northstar.stock:transaction' THEN
      EXISTS (SELECT FROM platform.inventory_movement_facts back
        JOIN platform.inventory_movement_facts issued ON (issued.tenant_id, issued.environment_id, issued.company_id, issued.movement_id)
          = (back.tenant_id, back.environment_id, back.company_id, back.reversal_of_movement_id)
        JOIN platform.stock_accounting_outcomes o ON (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
          = (issued.tenant_id, issued.environment_id, issued.company_id, issued.transaction_id)
        LEFT JOIN platform.stock_accounting_releases r ON (r.tenant_id, r.environment_id, r.company_id, r.transaction_id)
          = (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
        JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id)
          = (o.tenant_id, o.environment_id, o.company_id, coalesce(o.entry_id, r.entry_id))
        JOIN platform.ledger_dimension_sets d ON (d.tenant_id, d.environment_id, d.company_id, d.set_id)
          = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
        WHERE (back.tenant_id, back.environment_id, back.company_id, back.transaction_id, back.effect)
            = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
              (provenance->>'recordId')::uuid, 'return')
          AND d.members @> jsonb_build_array(member))
      -- A mark that was fixed when the goods went, for the entry that books them now or later.
      OR EXISTS (SELECT FROM platform.stock_accounting_obligations b CROSS JOIN LATERAL jsonb_each(b.marks) x(movement,own)
        WHERE (b.tenant_id, b.environment_id, b.company_id, b.transaction_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company, (provenance->>'recordId')::uuid)
          AND x.own @> jsonb_build_array(member))
    -- A cost that moves on: the mark stands on the line it is taken from, on goods it follows, or on the
    -- lines that name the record it was gathered on.
    WHEN kind = 'posting' AND provenance->>'sourceTypeId' = 'northstar.stock:costAddition' THEN
      EXISTS (SELECT FROM platform.stock_cost_claims q
        WHERE (q.tenant_id, q.environment_id, q.company_id, q.claimed_xact) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company, pg_current_xact_id()) AND q.taken_from IS NOT NULL AND (
          EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets d
              ON (d.tenant_id, d.environment_id, d.company_id, d.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number) = (q.tenant_id, q.environment_id, q.company_id,
                (q.taken_from->>'entry')::uuid, (q.taken_from->>'line')::integer) AND d.members @> jsonb_build_array(member))
          OR EXISTS (SELECT FROM jsonb_array_elements_text(q.taken_from->'items') i
            CROSS JOIN LATERAL north_star_internal.stock_cost_items(company, i::uuid) kept(item)
            JOIN platform.inventory_movement_facts m ON (m.tenant_id, m.environment_id, m.company_id, m.item_id) =
              (q.tenant_id, q.environment_id, q.company_id, kept.item)
            WHERE CASE member->>'dimensionId' WHEN 'costObject' THEN m.effect = 'issue' AND (m.cost_object_entity_id, m.cost_object_record_id::text) =
                (member->>'entityId', member->>'recordId')
              ELSE north_star_internal.stock_mark(company, m.movement_id) @> jsonb_build_array(member) END)
          OR EXISTS (SELECT FROM platform.ledger_dimension_sets d JOIN platform.ledger_lines l
              ON (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id) = (d.tenant_id, d.environment_id, d.company_id, d.set_id)
            WHERE (d.tenant_id, d.environment_id, d.company_id) = (q.tenant_id, q.environment_id, q.company_id)
              AND d.members @> jsonb_build_array(q.taken_from->'gathered') AND d.members @> jsonb_build_array(member))))
    ELSE false END $$;

-- 0325 whole, plus the price difference of a supplier's credit.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_mark_derived(released uuid, company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb; storage jsonb; saved jsonb; own jsonb; billed uuid; paper uuid := (provenance->>'recordId')::uuid; BEGIN
  IF kind IS DISTINCT FROM 'posting' OR provenance->>'reasonCode' IS DISTINCT FROM 'openItem.issue' THEN RETURN false; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  -- A supplier's credit for goods sent back: the difference takes the mark those goods came in with.
  IF EXISTS (SELECT FROM platform.supplier_credit_claims q WHERE (q.tenant_id, q.environment_id, q.company_id, q.entity_id, q.record_id, q.reason_code) =
      (t, e, company, provenance->>'sourceTypeId', paper, 'credit.issue')) THEN
    SELECT o#>'{openItem,item}' INTO item FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'lifecycle' = 'active'
      AND o#>>'{openItem,item,entityId}' = provenance->>'sourceTypeId' AND o#>'{openItem,item,returned}' IS NOT NULL LIMIT 1;
    RETURN item IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.open_item_post_facts(
        jsonb_build_object('item', item), storage, paper, company)#>'{returnedGoods,lines}') g
      WHERE north_star_internal.stock_mark(company, (g->>'movementId')::uuid) @> jsonb_build_array(member)); END IF;
  SELECT i INTO item FROM (SELECT coalesce(o#>'{openItem,issue,item}', o#>'{openItem,item}') AS i
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'lifecycle' = 'active') x
    WHERE i->>'entityId' = provenance->>'sourceTypeId' AND i#>>'{posting,id}' = provenance->>'ruleId'
      AND coalesce(i#>'{posting,counterRole,dimensionLinks}', i#>'{credits,invoice,dimensionLinks}') IS NOT NULL LIMIT 1;
  IF item IS NULL THEN RETURN false; END IF;
  IF item#>'{posting,counterRole,dimensionLinks}' IS NOT NULL THEN
    saved := north_star_internal.open_item_saved_marks(item#>'{posting,counterRole,dimensionLinks}', storage, item->>'entityId',
      item->'lines', company, paper);
    RETURN saved->'paper' @> jsonb_build_array(member)
      OR EXISTS (SELECT FROM jsonb_each(saved->'lines') l WHERE l.value @> jsonb_build_array(member)); END IF;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    own#>>ARRAY['at', item#>>'{credits,invoiceRelationId}'], own->>'table') INTO billed USING t, e, paper, company;
  RETURN EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company,
        north_star_internal.open_item_issue_entry(company, item#>>'{credits,invoice,entityId}', billed))
      AND s.members @> jsonb_build_array(member)); END $$;

-- 0202 whole, plus the marks of each movement on its line of cost.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_write(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; legs jsonb; prov jsonb; entry uuid; expense uuid; named jsonb := '[]'; marks jsonb; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- The general ledger allows inactive accounts on mirrors. A held
  -- document return must still wait for both stock accounts to be active.
  IF reason='stock.release' AND original IS NOT NULL AND EXISTS (
      SELECT FROM platform.stock_accounting_obligations WHERE
        (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND document_grant IS NOT NULL) THEN
    PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
    SELECT cost_account INTO STRICT expense FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
      AND account_id IN (b.asset_account,expense) ORDER BY account_id FOR SHARE;
    IF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
      AND active AND account_id IN (b.asset_account,expense))<>2 THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF; END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  IF original IS NULL THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND effect IN ('shipment','issue')) THEN
      SELECT cost_account INTO STRICT expense FROM platform.stock_cost_of_sales_accounts
        WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
    -- COST-OBJECT-SOURCES-1: the issue operations whose reviewed release
    -- declares costObjectLink (always the issue's own costObject role).
    IF expense IS NOT NULL THEN
      SELECT coalesce(jsonb_agg(DISTINCT g.operation_id),'[]') INTO named FROM platform.inventory_document_grants g
        CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,g.release_id)#>'{documentStock,operations}') v
        WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(t,e,c,tx) AND NOT g.reviewed ? 'originalTransaction'
          AND v->>'operationId'=g.operation_id AND v#>>'{block,effect}'='issue' AND v#>'{block,costObjectLink}' IS NOT NULL; END IF;
    -- What was fixed when the goods went, now or at a release later.
    IF expense IS NOT NULL THEN SELECT b2.marks INTO marks FROM platform.stock_accounting_obligations b2
      WHERE (b2.tenant_id,b2.environment_id,b2.company_id,b2.transaction_id)=(t,e,c,tx); END IF;
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN expense IS NULL THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',coalesce(expense,b.clearing_account),
          'roleId',CASE WHEN expense IS NULL THEN 'northstar.ledger:role.accrued_liability' ELSE 'northstar.ledger:role.cost_of_sales' END,
          'side',CASE WHEN expense IS NULL THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint) ||
          CASE WHEN expense IS NOT NULL AND m.effect='issue' AND named ? m.operation_id AND m.cost_object_record_id IS NOT NULL
            THEN jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject',
              'entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id::text))
            ELSE '{}'::jsonb END ||
          CASE WHEN marks ? m.movement_id::text THEN jsonb_build_object('dimensions',marks->m.movement_id::text) ELSE '{}'::jsonb END)) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
      CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
      ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,r,original,north_star_internal.ledger_entry_digest(c,'posting',cur,
      north_star_internal.ledger_business_day(c,instant),legs,prov));
  entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN original IS NULL THEN legs END,prov,original);
  -- GRNI entitlements: a fresh receipt opens one per booked movement, at its clearing line (asset line + 1).
  IF original IS NULL AND expense IS NULL THEN
    INSERT INTO platform.stock_clearing_entitlements(tenant_id,environment_id,company_id,movement_id,transaction_id,
      original_entry_id,original_line_number,clearing_account_id,currency_code,amount_minor,quantity,item_id,base_unit_id,
      source_entity_id,source_record_id,source_line_id)
      SELECT t,e,c,m.movement_id,tx,entry,2*row_number() OVER (ORDER BY m.source_line_id),b.clearing_account,cur,
        k.minor_delta::bigint,m.quantity_delta,m.item_id,m.base_unit_id,m.source_entity_id,m.source_record_id,m.source_line_id
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0
        ORDER BY m.source_line_id; END IF;
  RETURN entry; END $$;

-- 0309 whole, plus the marks of each difference; the undo claims the lines with the marks they have.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_difference(a platform.inventory_legacy_grants,tx uuid,shown boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; b platform.stock_accounting_companies; instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz;
  account uuid; cur text; back bigint; facts bigint; original uuid; source platform.stock_accounting_outcomes; total bigint; pairs bigint; ids uuid[]; legs jsonb; prov jsonb; entry uuid; day date; marks jsonb;
  opening boolean:=coalesce(a.reviewed->'opening'='true'::jsonb,false); kind text; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  kind:=CASE WHEN opening THEN 'opening' ELSE 'posting' END;
  day:=CASE WHEN opening THEN north_star_internal.stock_opening_day(c,instant) ELSE north_star_internal.stock_difference_day(c,instant) END;
  account:=CASE WHEN opening THEN north_star_internal.stock_opening_account(c) ELSE north_star_internal.stock_difference_account(c) END;
  SELECT count(*),count(m.reversal_of_movement_id) INTO facts,back FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  -- Counted, and nothing is different.
  IF facts=0 THEN RETURN; END IF;
  IF opening THEN PERFORM north_star_internal.stock_opening_alone(c,tx,back>0); END IF;
  IF back=0 THEN
    cur:=CASE WHEN opening THEN north_star_internal.stock_opening_value(c,tx,coalesce(a.reviewed->'foundCosts','{}'))
      ELSE north_star_internal.stock_difference_value(c,tx,coalesce(a.reviewed->'foundCosts','{}')) END;
    IF a.reviewed->>'differenceDigest' IS DISTINCT FROM (CASE WHEN shown THEN north_star_internal.stock_difference_digest(c,tx,account)
      ELSE north_star_internal.stock_difference_unseen(c,tx,account) END) THEN RAISE EXCEPTION 'stockDifference.changed'; END IF;
  ELSE
    -- A whole mirror of one booked document: every difference of it, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition IS NULL OR source.disposition NOT IN ('posted','zeroValue')
        -- An opening is taken back as one, on its own day, and nothing else is.
        OR north_star_internal.stock_opening_booked(c,original)<>opening OR EXISTS (SELECT FROM
        (SELECT * FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT *,count(*) OVER (PARTITION BY x.reversal_of_movement_id) AS copies FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta OR m.copies<>1 OR o.reversal_of_movement_id IS NOT NULL
          OR o.effect NOT IN ('count','correction','adjustment') OR o.disposition<>'complete'
          OR (o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.item_id,m.location_id,m.base_unit_id))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    <<still_here>> BEGIN
    -- What was found must be here still: stock that left since took a part of its cost.
    PERFORM north_star_internal.stock_require_receipt_returnable(t,e,c,original);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'stockAccounting.receiptInUse' THEN RAISE; END IF;
      RAISE EXCEPTION 'stockDifference.leftSince'; END;
    cur:=source.currency_code;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,
        jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),k.unit_cost,
        jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) i
        CROSS JOIN LATERAL north_star_internal.stock_cost_pool(c,i.item_id) p WHERE p.units<0 OR p.minor<0 OR (p.units=0 AND p.minor<>0))
      THEN RAISE EXCEPTION 'stockDifference.leftSince'; END IF; END IF;
  -- Nothing has left at a cost before an opening, so of two people who press at one moment neither is out of order.
  IF NOT opening THEN PERFORM north_star_internal.stock_require_append(t,e,c,tx); END IF;
  SELECT sum(k.minor_delta),count(*) FILTER (WHERE k.minor_delta<>0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,pairs,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF pairs=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',(a.reviewed->>'revision')::bigint+1,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN opening THEN 'stock.opening' ELSE 'stock.difference' END||CASE WHEN back=0 THEN '' ELSE 'Mirror' END)
    ||CASE WHEN opening THEN jsonb_build_object('entryOrdinal',1,'operationReceiptId',(SELECT p.invocation_id FROM platform.inventory_legacy_posts p
      WHERE (p.tenant_id,p.environment_id,p.company_id,p.transaction_id)=(t,e,c,tx))) ELSE '{}'::jsonb END;
  IF back=0 THEN
    IF NOT opening THEN SELECT q.marks INTO marks FROM platform.stock_accounting_obligations q
      WHERE (q.tenant_id,q.environment_id,q.company_id,q.transaction_id)=(t,e,c,tx); END IF;
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN k.minor_delta>0 THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',account,'roleId',CASE WHEN opening THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END,
          'side',CASE WHEN k.minor_delta>0 THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint) ||
          CASE WHEN marks ? m.movement_id::text THEN jsonb_build_object('dimensions',marks->m.movement_id::text) ELSE '{}'::jsonb END)) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
        'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
        CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id) WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,source.entry_id,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,a.release_id,CASE WHEN NOT opening THEN source.entry_id END,north_star_internal.ledger_entry_digest(c,kind,cur,day,legs,prov));
  entry:=north_star_internal.ledger_write_entry(a.release_id,c,kind,jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN back=0 OR opening THEN legs END,prov,CASE WHEN NOT opening THEN source.entry_id END);
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,entry_id,mirror_of,movement_ids)
    VALUES(t,e,c,tx,'posted',cur,total,entry,source.transaction_id,ids); END $$;

-- 0261 whole; what is gone counts by the record and the marks of each take.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_plan(released uuid,c uuid,entity text,record uuid,args jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  coarse constant numeric:=100000000000000000000; whole constant numeric:=10000000000000000000000000000000000000000;
  b platform.stock_accounting_companies; books platform.ledger_companies; src record; wanted uuid[]; typed jsonb:='{}'; pair text;
  split text:=args->>'split'; amount bigint; scale smallint; day date; r record; lines jsonb:='[]'; weights numeric[]:='{}'; shares numeric[];
  trace jsonb; stocked bigint; stocked_total bigint:=0; exact numeric; n integer:=0; units text[]; charged integer; cost uuid;
  named jsonb; gone jsonb; jobs jsonb:='[]'; parts numeric[]; legs jsonb:='[]'; traces jsonb:='{}'; stands text; plan jsonb; BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.noStockBooks'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- Tax on the bill: whether it belongs in the cost is not decided here (owner, accountant).
  IF EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id,a.environment_id,a.company_id,a.document_entity_id,a.record_id)=
      (t,e,c,entity,record) AND a.tax_total<>0) THEN RAISE EXCEPTION 'stockCost.taxed'; END IF;
  SELECT count(*) INTO charged FROM north_star_internal.stock_cost_sources(c,entity,record);
  IF charged=0 THEN RAISE EXCEPTION 'stockCost.nothingCharged'; END IF;
  IF charged>1 AND args->>'charge' IS NULL THEN RAISE EXCEPTION 'stockCost.chargeNeeded'; END IF;
  SELECT * INTO src FROM north_star_internal.stock_cost_sources(c,entity,record) s WHERE args->>'charge' IS NULL OR s.line_number::text=args->>'charge';
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.chargeNeeded'; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=src.currency;
  amount:=north_star_internal.stock_cost_minor(args->>'amount',scale);
  IF amount=0 THEN RAISE EXCEPTION 'stockCost.amountInvalid: %',args->>'amount'; END IF;
  IF amount>src.amount-src.used THEN RAISE EXCEPTION 'stockCost.moreThanLeft: %',src.amount-src.used; END IF;
  IF split IS NULL OR split NOT IN ('value','quantity','typed') THEN RAISE EXCEPTION 'stockCost.splitNeeded'; END IF;
  -- `receipts`: received lines, comma-separated; with a typed split each is `line=amount`.
  FOREACH pair IN ARRAY string_to_array(coalesce(args->>'receipts',''),',') LOOP
    pair:=btrim(pair);
    IF pair !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(=[0-9.]+)?$' OR (split='typed')<>(position('=' IN pair)>0) THEN
      RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
    IF typed ? split_part(pair,'=',1) THEN RAISE EXCEPTION 'stockCost.receiptRepeated'; END IF;
    typed:=typed||jsonb_build_object(split_part(pair,'=',1),split_part(pair,'=',2)); END LOOP;
  SELECT array_agg(k::uuid) INTO wanted FROM jsonb_object_keys(typed) k;
  IF wanted IS NULL THEN RAISE EXCEPTION 'stockCost.receiptNeeded'; END IF;
  IF cardinality(wanted)>200 THEN RAISE EXCEPTION 'stockCost.tooMany'; END IF;
  day:=src.day;
  FOR r IN SELECT * FROM north_star_internal.stock_cost_receipts(c,released) x WHERE x.movement_id=ANY(wanted)
      ORDER BY x.effective_at,x.transaction_id,x.source_line_id,x.movement_id LOOP
    IF r.currency<>src.currency THEN RAISE EXCEPTION 'stockCost.otherCurrency: %',r.currency; END IF;
    n:=n+1; day:=greatest(day,coalesce(r.entry_day,r.day)); units:=units||r.unit;
    weights:=weights||CASE split WHEN 'value' THEN r.minor WHEN 'quantity' THEN trunc(r.quantity*1000000000000000000)
      ELSE north_star_internal.stock_cost_minor(typed->>r.movement_id::text,scale)::numeric END;
    lines:=lines||jsonb_build_object('movement',r.movement_id,'item',r.item_id,'unit',r.unit,'quantity',trim_scale(r.quantity)::text,
      'day',r.day,'entry',r.entry_number,'cost',r.minor::text); END LOOP;
  IF n<>cardinality(wanted) THEN RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
  IF split='quantity' AND (SELECT count(DISTINCT u) FROM unnest(units) u)>1 THEN RAISE EXCEPTION 'stockCost.unitsDiffer'; END IF;
  IF split='typed' THEN
    IF (SELECT sum(w) FROM unnest(weights) w)<>amount THEN
      RAISE EXCEPTION 'stockCost.typedTotal: %',(SELECT sum(w) FROM unnest(weights) w); END IF;
    shares:=weights;
  ELSE
    IF (SELECT sum(w) FROM unnest(weights) w)=0 THEN RAISE EXCEPTION 'stockCost.noValue'; END IF;
    shares:=north_star_internal.stock_cost_allocate(amount,weights); END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT north_star_internal.stock_cost_items(c,(l->>'item')::uuid) FROM jsonb_array_elements(lines) l)) THEN
    RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  FOR i IN 1..n LOOP
    stocked:=0; stands:=lines#>>ARRAY[(i-1)::text,'item'];
    IF shares[i]>0 THEN
      trace:=north_star_internal.stock_cost_trace(c,(lines#>>ARRAY[(i-1)::text,'movement'])::uuid,(lines#>>ARRAY[(i-1)::text,'item'])::uuid,shares[i]);
      -- Half up on the exact share, after dropping the last digits of its 60.
      exact:=div((trace->>'stays')::numeric+coarse/2,coarse);
      stocked:=div(2*exact+whole,2*whole); stands:=trace->>'stands';
      SELECT traces||coalesce(jsonb_object_agg(g->>'movement',((g->>'part')::numeric+coalesce((traces->>(g->>'movement'))::numeric,0))::text),'{}')
        INTO traces FROM jsonb_array_elements(trace->'gone') g; END IF;
    stocked_total:=stocked_total+stocked;
    lines:=jsonb_set(lines,ARRAY[(i-1)::text],(lines->(i-1))||jsonb_build_object('share',shares[i]::text,'stocked',stocked::text,'stands',stands)); END LOOP;
  -- What is gone, on the record each take named when its action counts costs there (0202).
  IF amount>stocked_total THEN
    SELECT cost_account INTO cost FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.noCostOfSales'; END IF;
    SELECT jsonb_agg(jsonb_build_object('entity',g.entity,'record',g.record,'part',g.part::text)||
          CASE WHEN g.marks IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',g.marks) END
          ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST),
        array_agg(g.part ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record,g.marks::text COLLATE "C" NULLS FIRST) INTO jobs,parts FROM (
      SELECT CASE WHEN tagged THEN m.cost_object_entity_id END AS entity,CASE WHEN tagged THEN m.cost_object_record_id END AS record,
          north_star_internal.stock_mark(c,m.movement_id) AS marks,sum(z.carried::numeric) AS part
        FROM jsonb_each_text(traces) z(taken,carried) JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,z.taken::uuid)
        CROSS JOIN LATERAL (SELECT m.effect='issue' AND m.cost_object_record_id IS NOT NULL AND EXISTS (
          SELECT FROM platform.inventory_document_grants g
            CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,g.release_id)#>'{documentStock,operations}') v
            WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(t,e,c,m.transaction_id)
              AND v->>'operationId'=g.operation_id AND v#>'{block,costObjectLink}' IS NOT NULL) AS tagged) named
        GROUP BY 1,2,3) g;
    IF jobs IS NULL THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
    parts:=north_star_internal.stock_cost_allocate(amount-stocked_total,parts);
    SELECT jsonb_agg((j-'part')||jsonb_build_object('amount',parts[i]::text) ORDER BY i) INTO jobs FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i); END IF;
  IF stocked_total>0 THEN legs:=legs||jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
    'side','D','amount',stocked_total); END IF;
  SELECT legs||coalesce(jsonb_agg(jsonb_build_object('accountId',cost,'roleId','northstar.ledger:role.cost_of_sales','side','D',
      'amount',(j->>'amount')::bigint)||CASE WHEN j->>'record' IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('costObject',
        jsonb_build_object('dimensionId','costObject','entityId',j->>'entity','recordId',j->>'record')) END||
      CASE WHEN j ? 'dimensions' THEN jsonb_build_object('dimensions',j->'dimensions') ELSE '{}'::jsonb END ORDER BY i),'[]') INTO legs
    FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i) WHERE j->>'amount'<>'0';
  legs:=legs||(jsonb_build_object('accountId',src.account_id,'roleId',src.role_id,'side','C','amount',amount)||
    CASE WHEN src.members IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(src.members) END);
  -- In the period of the bill, or of the goods when they came later. Never into a closed month.
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN
    RAISE EXCEPTION 'stockCost.closed: % %',day,books.closed_through; END IF;
  plan:=jsonb_build_object('company',c,'entity',entity,'record',record,'entry',src.entry_id,'line',src.line_number,'account',src.code,
    'accountLabel',src.label,'currency',src.currency,'scale',scale,'amount',amount::text,'charged',src.amount::text,'used',src.used::text,
    'split',split,'date',day,'lines',lines,'stocked',stocked_total::text,'gone',jobs,'legs',legs);
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0261 whole, plus what the cost is taken from, for the proof of its marks.
DROP FUNCTION north_star_internal.stock_cost_journal(uuid,uuid,uuid,text,date,jsonb,uuid,text);
CREATE FUNCTION north_star_internal.stock_cost_journal(released uuid,c uuid,id uuid,cur text,day date,legs jsonb,original uuid,reason text,taken_from jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE at timestamptz:=north_star_internal.stock_cost_instant(c,day); prov jsonb:=jsonb_build_object('sourceTypeId','northstar.stock:costAddition',
    'recordId',id,'sourceHeaderRevision',1,'sourceLineSetVersion',1,'ruleId','stockCost/v1','ruleVersion',1,'reasonCode',reason); BEGIN
  INSERT INTO platform.stock_cost_claims(tenant_id,environment_id,company_id,release_id,original_entry_id,inputs_digest,taken_from)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,released,original,
      north_star_internal.ledger_entry_digest(c,'posting',cur,day,legs,prov),taken_from);
  RETURN north_star_internal.ledger_write_entry(released,c,'posting',jsonb_build_object('instant',
    to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),cur,CASE WHEN original IS NULL THEN legs END,prov,original); END $$;

-- 0261 whole, but for that word.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_add(released uuid,operation text,c uuid,entity text,record uuid,args jsonb,
  digest text,invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; plan jsonb; id uuid:=gen_random_uuid(); entry uuid; at timestamptz; BEGIN
  PERFORM north_star_internal.stock_cost_lock(released,c,ARRAY(SELECT DISTINCT i FROM platform.inventory_movement_facts m
    CROSS JOIN LATERAL north_star_internal.stock_cost_items(c,m.item_id) i
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
      AND m.movement_id::text=ANY(SELECT btrim(split_part(p,'=',1)) FROM unnest(string_to_array(coalesce(args->>'receipts',''),',')) p)));
  plan:=north_star_internal.stock_cost_plan(released,c,entity,record,args);
  IF digest IS DISTINCT FROM plan->>'digest' THEN RAISE EXCEPTION 'stockCost.reviewChanged'; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  entry:=north_star_internal.stock_cost_journal(released,c,id,plan->>'currency',(plan->>'date')::date,plan->'legs',NULL,'stock.costAdded',
    jsonb_build_object('entry',plan->'entry','line',plan->'line','items',(SELECT jsonb_agg(DISTINCT l->'item') FROM jsonb_array_elements(plan->'lines') l)));
  INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,
      source_record_id,source_entry_id,source_line_number,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,
      principal_id,invocation_id,recorded_at)
    VALUES(t,e,c,id,released,operation,entity,record,(plan->>'entry')::uuid,(plan->>'line')::integer,plan->>'currency',
      (plan->>'scale')::smallint,(plan->>'amount')::bigint,plan->>'split',entry,(plan->>'date')::date,who,invocation,at);
  INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,
      effective_at,recorded_at)
    SELECT t,e,c,id,(l->>'movement')::uuid,(l->>'stands')::uuid,(l->>'share')::bigint,(l->>'stocked')::bigint,p.effective_at,greatest(at,p.recorded_at)
      FROM jsonb_array_elements(plan->'lines') l CROSS JOIN LATERAL north_star_internal.stock_cost_place(c,(l->>'stands')::uuid) p;
  RETURN jsonb_build_object('id',id,'entry',entry,'amount',plan->>'amount','currency',plan->>'currency'); END $$;

-- 0288 whole; the goods of a slip count once, on the line of their own marks.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_lines(c uuid,entity text,record uuid,made uuid[])
RETURNS TABLE(entry_number bigint,source_type text,source_id uuid,day date,account_id uuid,role_id text,code text,label text,members jsonb,currency text,net numeric,counted numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH named AS (SELECT x.entry_id,x.entry_number,x.accounting_date AS day,x.source_type_id,x.record_id,x.reason_code,l.account_id,l.role_id,a.account_code,a.label,
      s.members,l.currency_code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
    FROM platform.ledger_dimension_sets s
    JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)=(s.tenant_id,s.environment_id,s.company_id,s.set_id)
    JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(l.tenant_id,l.environment_id,l.entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record::text))
      AND l.role_id=a.kind_role_id AND a.kind_role_id IN ('northstar.ledger:role.cost_of_sales','northstar.ledger:role.expense','northstar.ledger:role.other_expense')
      AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id))
    GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12)
  SELECT n.entry_number,n.source_type_id,n.record_id,n.day,n.account_id,n.role_id,n.account_code,n.label,n.members,n.currency_code,n.net,CASE
      WHEN n.source_type_id='northstar.stock:transaction' THEN coalesce((SELECT -sum(k.minor_delta) FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,k.currency)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.record_id,entity,record,n.currency_code)
            -- One slip can hold lines of several marks: each counts the goods of its own.
            AND coalesce(north_star_internal.stock_mark(c,m.movement_id),'[]')=coalesce(north_star_internal.ledger_dimension_split(n.members)->'dimensions','[]')
            AND m.effect IN ('issue','return') AND m.item_id<>ALL(made)),0)
      WHEN d.addition_id IS NOT NULL THEN CASE WHEN d.split='gathered' OR n.role_id<>'northstar.ledger:role.cost_of_sales' OR NOT EXISTS (
          SELECT FROM platform.stock_cost_shares h WHERE (h.tenant_id,h.environment_id,h.company_id,h.addition_id)=(d.tenant_id,d.environment_id,d.company_id,d.addition_id)
            AND h.item_id=ANY(made)) THEN n.net ELSE 0 END
      WHEN n.reason_code IN ('openItem.issue','openItem.void') AND EXISTS (SELECT FROM platform.ledger_lines p WHERE (p.tenant_id,p.environment_id,p.company_id,p.entry_id,p.role_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'northstar.ledger:role.payable')) THEN n.net
      ELSE 0 END
    FROM named n LEFT JOIN platform.stock_cost_additions d ON (d.tenant_id,d.environment_id,d.company_id,d.entry_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id)
$$;

-- 0288 whole; a part is named when its cost names the order, not when it has any mark.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_plan(released uuid,operation text,c uuid,record uuid,made uuid,quantity numeric,used numeric,day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=north_star_internal.inventory_stock_plan(t,e,released); route jsonb; ord record; books platform.ledger_companies; asset uuid;
  finished numeric; remaining numeric; divisor numeric; kinds uuid[]; missing integer; other jsonb; latest date; currencies text[]; held numeric; amount numeric; accounts jsonb; legs jsonb; scale smallint; plan jsonb; BEGIN
  SELECT asset_account INTO asset FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  SELECT v INTO route FROM jsonb_array_elements(stock#>'{documentStock,operations}') v WHERE v->>'operationId'=operation AND v#>'{block,gathers}' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(stock,route,c,record);
  IF ord.item IS NULL THEN RAISE EXCEPTION 'stockFinish.itemMissing'; END IF;
  IF ord.item<>made THEN RAISE EXCEPTION 'stockFinish.otherItem'; END IF;
  IF coalesce(ord.planned,0)<=0 THEN RAISE EXCEPTION 'stockFinish.quantityMissing'; END IF;
  kinds:=north_star_internal.stock_finish_kinds(c,ord.entity,record,ord.item); finished:=north_star_internal.stock_finished(c,ord.entity,record);
  remaining:=ord.planned-finished;
  IF remaining<=0 THEN RAISE EXCEPTION 'stockFinish.allDone: %',trim_scale(ord.planned); END IF;
  IF quantity>remaining THEN RAISE EXCEPTION 'stockFinish.tooMany: %',trim_scale(remaining); END IF;
  -- For how many the cost so far was: as the person says, or all that are still to finish.
  divisor:=coalesce(used,remaining);
  IF divisor<quantity OR divisor>remaining THEN RAISE EXCEPTION 'stockFinish.usedFor: % %',trim_scale(quantity),trim_scale(remaining); END IF;
  -- Parts taken for the order whose cost is not in the journal yet, or stands there without the order's name.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record)
        AND m.effect IN ('issue','return') AND m.item_id<>ALL(kinds) AND (o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.partsWait'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.role_id)=(t,e,c,coalesce(o.entry_id,r.entry_id),'northstar.ledger:role.cost_of_sales')
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record) AND m.effect='issue' AND m.item_id<>ALL(kinds)
        AND NOT EXISTS (SELECT FROM platform.ledger_dimension_sets d WHERE (d.tenant_id,d.environment_id,d.company_id,d.set_id)=(t,e,c,l.dimension_set_id)
          AND d.members @> '[{"dimensionId":"costObject"}]') AND coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'stockFinish.partsUnnamed'; END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY[made]) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
  SELECT array_agg(DISTINCT h.currency) FILTER (WHERE h.net<>0),max(h.last_day),coalesce(sum(h.net),0) INTO currencies,latest,held
    FROM north_star_internal.stock_finish_held(c,ord.entity,record,kinds) h;
  IF cardinality(currencies)>1 THEN RAISE EXCEPTION 'stockFinish.currencies: %',array_to_string(currencies,', '); END IF;
  IF currencies IS NULL OR held<=0 THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  -- Tax on a bill that names the record: whether it belongs in the cost is not decided here (owner, accountant).
  IF EXISTS (SELECT FROM north_star_internal.stock_finish_lines(c,ord.entity,record,kinds) l JOIN platform.document_tax_assessments x
      ON (x.tenant_id,x.environment_id,x.company_id,x.document_entity_id,x.record_id)=(t,e,c,l.source_type,l.source_id) WHERE x.tax_total<>0
      GROUP BY l.source_type,l.source_id HAVING sum(l.counted)<>0) THEN RAISE EXCEPTION 'stockFinish.taxed'; END IF;
  IF day<latest THEN RAISE EXCEPTION 'stockFinish.beforeCost: %',latest; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=currencies[1];
  -- Each account by itself, half up on its size: the last goods take exactly what each still holds.
  WITH part AS (SELECT h.*,round(h.net*quantity/divisor) AS share FROM north_star_internal.stock_finish_held(c,ord.entity,record,kinds) h WHERE h.net<>0)
  SELECT coalesce(sum(share),0),jsonb_agg(jsonb_build_object('code',code,'label',label,'held',net::text,'share',share::text)
        ||north_star_internal.ledger_dimension_split(members)-'costObject' ORDER BY code COLLATE "C",members::text COLLATE "C"),
      jsonb_agg(jsonb_build_object('accountId',account_id,'roleId',role_id,'side',CASE WHEN share>0 THEN 'C' ELSE 'D' END,'amount',abs(share)::bigint)
        ||north_star_internal.ledger_dimension_split(members) ORDER BY code COLLATE "C",members::text COLLATE "C") FILTER (WHERE share<>0)
    INTO amount,accounts,legs FROM part;
  IF amount<0 THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  IF amount>0 THEN legs:=jsonb_build_array(jsonb_build_object('accountId',asset,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',amount::bigint))||legs;
  ELSE legs:='[]'; END IF;
  missing:=north_star_internal.stock_finish_short(released,c,ord.entity,record);
  other:=north_star_internal.stock_finish_other(c,ord.entity,record,kinds);
  plan:=jsonb_build_object('act','finish','company',c,'entity',ord.entity,'record',record,'item',made,'quantity',trim_scale(quantity)::text,
    'planned',trim_scale(ord.planned)::text,'finished',trim_scale(finished)::text,'remaining',trim_scale(remaining)::text,'usedFor',trim_scale(divisor)::text,'short',missing,'other',other,'currency',currencies[1],'scale',scale,
    'held',held::text,'amount',amount::text,'left',(held-amount)::text,'date',day,'accounts',accounts,'legs',legs);
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0288 whole, but for what the cost is taken from.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_book(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; m platform.inventory_movement_facts; plan jsonb; id uuid; entry uuid; at timestamptz; BEGIN
  SELECT * INTO STRICT m FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id);
  IF m.quantity_delta<=0 OR (SELECT y.disposition FROM platform.stock_accounting_outcomes y WHERE (y.tenant_id,y.environment_id,y.company_id,y.transaction_id)=
      (t,e,c,a.transaction_id)) IS DISTINCT FROM 'zeroValue' THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,a.operation_id) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_plan(a.release_id,a.operation_id,c,m.cost_object_record_id,m.item_id,m.quantity_delta,
    north_star_internal.stock_finish_used(a.release_id,a.operation_id,c,a.source_record_id),north_star_internal.ledger_business_day(c,m.effective_at));
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  IF plan->>'amount'<>'0' THEN
    id:=gen_random_uuid();
    entry:=north_star_internal.stock_cost_journal(a.release_id,c,id,plan->>'currency',(plan->>'date')::date,plan->'legs',NULL,'stock.finished',
      jsonb_build_object('gathered',jsonb_build_object('dimensionId','costObject','entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id)));
    INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,
        source_record_id,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      VALUES(t,e,c,id,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
        (plan->>'amount')::bigint,'gathered',entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
    INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
      SELECT t,e,c,id,m.movement_id,m.item_id,(plan->>'amount')::bigint,(plan->>'amount')::bigint,p.effective_at,greatest(at,p.recorded_at)
        FROM north_star_internal.stock_cost_place(c,m.item_id) p;
    INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor)
      SELECT t,e,c,id,n-1,(l->>'accountId')::uuid,l->>'roleId',north_star_internal.ledger_dimension_join(l->'costObject',l->'dimensions'),
          CASE l->>'side' WHEN 'C' THEN 1 ELSE -1 END*(l->>'amount')::bigint
        FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n) WHERE n>1; END IF;
  INSERT INTO platform.stock_finishes(tenant_id,environment_id,company_id,movement_id,transaction_id,order_entity_id,order_record_id,item_id,quantity,planned,addition_id,recorded_at)
    VALUES(t,e,c,m.movement_id,a.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.quantity_delta,(plan->>'planned')::numeric,id,at); END $$;

-- 0317 whole; the price difference is one line for each mark of the goods.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_credit_plan(binding jsonb,company uuid,item_id uuid,facts jsonb,components jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  goods jsonb:=facts->'returnedGoods'; plan jsonb; control jsonb; clearing jsonb; lines jsonb; over jsonb; total bigint; difference bigint; minor smallint; taxes jsonb; booked jsonb := '[]'; tax_leg jsonb; kept uuid[]; retired text; apart jsonb;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; BEGIN
  IF NOT (binding->'item') ? 'returned' THEN
    RETURN north_star_internal.open_item_post_base_plan(binding,company,item_id,facts,components); END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND (components IS DISTINCT FROM '[]'::jsonb OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=
        (t,e,north_star_internal.tax_live_assessment(company,l->>'billEntity',(l->>'billId')::uuid)) WHERE a.tax_total>0)) THEN
    RAISE EXCEPTION 'supplierCredit.taxed'; END IF;
  IF goods IS NULL OR goods->>'returnId' IS NULL OR goods->'lines'='[]'::jsonb THEN RAISE EXCEPTION 'supplierCredit.returnMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'document' IS DISTINCT FROM goods->>'returnId') THEN
    RAISE EXCEPTION 'supplierCredit.lineOfAnotherReturn'; END IF;
  -- A company without stock in its books: nothing ever waits there, billed or not.
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)) THEN
    RAISE EXCEPTION 'supplierCredit.stockNotInBooks'; END IF;
  -- Not billed when they went back, or sent back before stock was in the books.
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE NOT l ? 'movementId') THEN RAISE EXCEPTION 'supplierCredit.nothingWaits'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l GROUP BY l->>'movementId' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'supplierCredit.lineTwice'; END IF;
  IF goods->>'supplier' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'supplier' IS DISTINCT FROM goods->>'supplier') THEN
    RAISE EXCEPTION 'supplierCredit.supplierDiffers'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'currency' IS DISTINCT FROM facts->>'currency') THEN
    RAISE EXCEPTION 'supplierCredit.currencyDiffers'; END IF;
  IF facts->>'day' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE (facts->>'day')::date<(l->>'day')::date) THEN
    RAISE EXCEPTION 'supplierCredit.beforeReturn'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'quantity')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.quantityMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'credited')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.amountMissing'; END IF;
  SELECT l INTO over FROM jsonb_array_elements(goods->'lines') l
    WHERE (l->>'quantity')::numeric>(l->>'sentBack')::numeric-(l->>'usedUnits')::numeric ORDER BY l->>'lineId' LIMIT 1;
  IF over IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.moreThanReturned: % %',
    trim_scale((over->>'sentBack')::numeric-(over->>'usedUnits')::numeric),trim_scale((over->>'quantity')::numeric); END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  -- A difference needs its account: without one the credit is refused, even where
  -- this one happens to have none, so a company sets it up once.
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,variance) AND a.active) THEN
    RAISE EXCEPTION 'supplierCredit.accountMissing'; END IF;
  SELECT jsonb_agg(l||jsonb_build_object('creditedMinor',north_star_internal.ledger_minor_units((l->>'credited')::numeric,minor)::text,
      'clearingMinor',north_star_internal.stock_live_part((l->>'sentBack')::numeric,(l->>'dueMinor')::numeric,
        (l->>'usedUnits')::numeric,(l->>'usedMinor')::numeric,(l->>'quantity')::numeric)::text) ORDER BY l->>'lineId') INTO lines
    FROM jsonb_array_elements(goods->'lines') l;
  -- The plan of any credit checks dates, books, scale and the payable; its one
  -- counter leg is replaced by what the goods wait at, and what is between.
  plan:=north_star_internal.open_item_post_base_plan(binding,company,item_id,facts-'returnedGoods',components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RAISE EXCEPTION 'supplierCredit.notInBooks'; END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,'amount',c.amount::text,'side','C') ORDER BY a.account_id)
      FILTER (WHERE c.amount>0),sum(c.amount) INTO clearing,total
    FROM (SELECT (l->>'accountId')::uuid AS account_id,sum((l->>'clearingMinor')::bigint) AS amount FROM jsonb_array_elements(lines) l GROUP BY 1) c
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF total IS DISTINCT FROM (SELECT sum((l->>'clearingMinor')::bigint) FROM jsonb_array_elements(lines) l) THEN
    RAISE EXCEPTION 'supplierCredit.accountInactive'; END IF;
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE l->>'roleId'='northstar.ledger:role.tax_recoverable' AND l->>'side'='C';
  IF control->>'side' IS DISTINCT FROM 'D'
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l)
       + (SELECT coalesce(sum((l->>'amount')::bigint),0) FROM jsonb_array_elements(taxes) l)
     OR (SELECT count(*) FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance)<>1
     OR jsonb_array_length(plan->'legs')<>2+jsonb_array_length(taxes) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  difference:=total-(SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l);
  -- By what the goods were marked with when they came in; without any mark the one line there always was.
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE north_star_internal.stock_mark(company,(l->>'movementId')::uuid) IS NOT NULL) THEN
    SELECT coalesce(jsonb_agg(v||jsonb_build_object('amount',abs(d.net)::text,'side',CASE WHEN d.net>0 THEN 'D' ELSE 'C' END)
          ||CASE WHEN d.own IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',d.own) END ORDER BY d.own::text COLLATE "C" NULLS FIRST),'[]') INTO apart
      FROM (SELECT north_star_internal.stock_mark(company,(l->>'movementId')::uuid) AS own,sum((l->>'clearingMinor')::bigint-(l->>'creditedMinor')::bigint) AS net
          FROM jsonb_array_elements(lines) l GROUP BY 1) d CROSS JOIN jsonb_array_elements(plan->'legs') v WHERE d.net<>0 AND v->>'roleId'=variance; END IF;
  -- Each tax goes back to the account the bill booked it on, whatever account is
  -- chosen for it today (as 0297 does for a customer's credit).
  FOR tax_leg IN SELECT l FROM jsonb_array_elements(taxes) l LOOP
    SELECT array_agg(DISTINCT l.account_id),min(a.account_code||' '||a.label) FILTER (WHERE NOT a.active) INTO kept,retired
      FROM (SELECT DISTINCT g->>'billEntity' AS entity,(g->>'billId')::uuid AS record FROM jsonb_array_elements(goods->'lines') g) b
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code,x.entry_kind)=
        (t,e,company,b.entity,b.record,'openItem.issue','posting')
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.role_id,l.qualifier,l.side)=
        (t,e,x.entry_id,tax_leg->>'roleId',tax_leg->>'qualifier','D')
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,l.account_id);
    IF coalesce(cardinality(kept),0)<>1 THEN RAISE EXCEPTION 'supplierCredit.taxAccount'; END IF;
    IF retired IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.taxAccountRetired: %',retired; END IF;
    booked:=booked||jsonb_build_array(tax_leg||jsonb_build_object('accountId',kept[1])); END LOOP;
  plan:=(plan-'postingDigest')||jsonb_build_object('returnedGoods',goods||jsonb_build_object('lines',lines,'differenceMinor',difference::text),
    'legs',jsonb_build_array(control)||coalesce(clearing,'[]')||booked||CASE WHEN apart IS NOT NULL THEN apart WHEN difference=0 THEN '[]'::jsonb ELSE (
      SELECT jsonb_build_array(l||jsonb_build_object('amount',abs(difference)::text,'side',CASE WHEN difference>0 THEN 'D' ELSE 'C' END))
        FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance) END);
  RETURN plan||jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0251 whole; the void claims the lines with the marks they have.
CREATE OR REPLACE FUNCTION north_star_internal.supplier_credit_void(grant_key uuid,released uuid,operation text,item_id uuid,binding jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; item jsonb:=binding->'item'; storage jsonb; company uuid; revision bigint; issue platform.supplier_credit_claims;
  original platform.ledger_entries; day date; mirror jsonb; claim uuid; undone integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_void'
     OR binding->>'bindingVersion' IS DISTINCT FROM 'openItem.void/v1'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
     OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  EXECUTE format('SELECT legal_entity_id,revision FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL AND xmin=pg_current_xact_id()::xid FOR NO KEY UPDATE',north_star_internal.bill_issue_storage_table(storage,item->>'entityId'))
    INTO company,revision USING t,e,item_id;
  IF company IS NULL OR revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1 THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  SELECT * INTO issue FROM platform.supplier_credit_claims c WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
    (t,e,company,item->>'entityId',item_id,'credit.issue');
  IF NOT FOUND THEN RAISE EXCEPTION 'supplierCredit.voidUnavailable'; END IF;
  SELECT x.* INTO original FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x
      ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code)=(t,e,company,d.entry_id,d.currency_code)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
        (t,e,company,item->>'entityId',item_id,'openItem.issue',issue.grant_id)
      AND x.entry_kind='posting' AND x.reason_code='openItem.issue' AND x.inputs_digest=issue.inputs_digest;
  IF NOT FOUND THEN RAISE EXCEPTION 'supplierCredit.voidUnavailable'; END IF;
  PERFORM FROM north_star_internal.bill_lock_receipts(company,original.currency_code,ARRAY(SELECT DISTINCT d.receipt_movement_id
    FROM platform.stock_return_credit_uses u JOIN platform.stock_return_credits_due d USING(tenant_id,environment_id,company_id,movement_id)
    WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,company,issue.claim_id)));
  day:=greatest(north_star_internal.ledger_business_day(company,clock_timestamp()),original.accounting_date);
  SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
      CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END ORDER BY l.line_number) INTO mirror
    FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id) WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=
      (t,e,company,original.entry_id,original.currency_code);
  INSERT INTO platform.supplier_credit_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,original_entry_id,inputs_digest)
    VALUES (t,e,company,item->>'entityId',item_id,'credit.void',grant_key,released,original.entry_id,
      north_star_internal.ledger_entry_digest(company,'posting',original.currency_code,day,mirror,
        jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',revision,
          'sourceLineSetVersion',0,'ruleId',original.rule_id,'ruleVersion',original.rule_version,'reasonCode','openItem.void',
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key))) RETURNING claim_id INTO claim;
  PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id);
  INSERT INTO platform.stock_return_credit_uses(tenant_id,environment_id,company_id,claim_id,movement_id,line_id,kind,currency_code,
      quantity,clearing_minor,credited_minor,difference_minor,reversal_of)
    SELECT t,e,company,claim,u.movement_id,u.line_id,'credit',u.currency_code,-u.quantity,-u.clearing_minor,-u.credited_minor,-u.difference_minor,u.use_id
      FROM platform.stock_return_credit_uses u WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,company,issue.claim_id) ORDER BY u.line_id;
  GET DIAGNOSTICS undone=ROW_COUNT;
  IF undone=0 THEN RAISE EXCEPTION 'supplierCredit.voidUnavailable'; END IF; END $$;

-- 0251 whole; two marks whose differences cancel out leave nothing on the account.
CREATE OR REPLACE FUNCTION north_star_internal.supplier_credit_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.company_id; entry uuid; issue uuid;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; difference constant uuid:='00000000-0000-0000-0000-000000000000'; BEGIN
  SELECT x.entry_id INTO entry FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x USING(tenant_id,environment_id,company_id,entry_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.grant_id,d.reason_code)=(t,e,c,NEW.entity_id,NEW.record_id,NEW.grant_id,
      CASE NEW.reason_code WHEN 'credit.issue' THEN 'openItem.issue' ELSE 'openItem.void' END) AND x.inputs_digest=NEW.inputs_digest;
  IF NEW.claimed_xact<>pg_current_xact_id() OR entry IS NULL OR NOT EXISTS (SELECT FROM platform.stock_return_credit_uses u
      WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id) AND u.kind='credit' AND (u.reversal_of IS NULL)=(NEW.reason_code='credit.issue')) THEN
    RAISE EXCEPTION 'supplierCredit.postingRequired'; END IF;
  IF NEW.reason_code='credit.void' THEN
    SELECT h.claim_id INTO issue FROM platform.supplier_credit_claims h WHERE (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,h.reason_code)=
      (t,e,c,NEW.entity_id,NEW.record_id,'credit.issue');
    IF EXISTS (SELECT FROM (SELECT * FROM platform.stock_return_credit_uses WHERE (tenant_id,environment_id,company_id,claim_id)=(t,e,c,issue)) o
        FULL JOIN (SELECT * FROM platform.stock_return_credit_uses WHERE (tenant_id,environment_id,company_id,claim_id)=(t,e,c,NEW.claim_id)) u ON u.reversal_of=o.use_id
        WHERE (o.movement_id,o.line_id,-o.quantity,-o.clearing_minor,-o.credited_minor,-o.difference_minor) IS DISTINCT FROM
          (u.movement_id,u.line_id,u.quantity,u.clearing_minor,u.credited_minor,u.difference_minor)) THEN
      RAISE EXCEPTION 'supplierCredit.postingRequired'; END IF; END IF;
  IF EXISTS (SELECT FROM
      (SELECT CASE WHEN a.kind_role_id=variance THEN difference ELSE l.account_id END AS account,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
        FROM platform.ledger_lines l JOIN platform.ledger_origin_accounts o USING(tenant_id,environment_id,company_id,account_id)
        JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) GROUP BY 1
        HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0) posted
      FULL JOIN (SELECT account,sum(net) AS net FROM (SELECT d.clearing_account_id AS account,-u.clearing_minor AS net
            FROM platform.stock_return_credit_uses u JOIN platform.stock_return_credits_due d USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id)
          UNION ALL SELECT difference,u.difference_minor FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id)) x GROUP BY 1 HAVING sum(net)<>0) used USING (account)
      WHERE posted.net IS DISTINCT FROM used.net) THEN RAISE EXCEPTION 'supplierCredit.postingRequired'; END IF;
  RETURN NULL; END $$;

-- ---- What a person reads before the yes ------------------------------------

-- One mark in words, as far as this person may read the list it stands in: its name, an archived one
-- too; otherwise that there is one, and nothing else.
CREATE FUNCTION north_star_internal.stock_mark_name(c uuid,released uuid,member jsonb) RETURNS text
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE kind jsonb; named text; label text; BEGIN
  SELECT k INTO kind FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.query-catalog')#>'{ledgerDimensions,kinds}') k WHERE k->>'dimensionId'=member->>'dimensionId';
  IF north_star_internal.ledger_may(c,kind#>>'{read,permissionId}',kind#>>'{read,resourceId}') THEN
    named:=north_star_internal.stock_cost_texts(released,member->>'entityId',kind#>>'{read,labelFieldId}',ARRAY[(member->>'recordId')::uuid])->>(member->>'recordId'); END IF;
  label:=coalesce(kind->>'label',member->>'dimensionId');
  RETURN coalesce(named,CASE WHEN label ~* '^[aeiou]' THEN 'an ' ELSE 'a ' END||lower(left(label,1))||substr(label,2)||' you may not see'); END $$;
CREATE FUNCTION north_star_internal.stock_mark_names(c uuid,released uuid,own jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT string_agg(north_star_internal.stock_mark_name(c,released,m),', ' ORDER BY n) FROM jsonb_array_elements(own) WITH ORDINALITY x(m,n)
$$;
-- What goods would be marked with if they went now, by movement and kind, in words; null when the release has no such link.
CREATE FUNCTION platform.stock_marks_shown(released uuid,expected_fence bigint,c uuid,goods jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE marks jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released,expected_fence)) THEN RETURN NULL; END IF;
  marks:=north_star_internal.stock_marks_of(released,c,goods);
  IF marks IS NULL THEN RETURN NULL; END IF;
  RETURN (WITH each AS MATERIALIZED (SELECT DISTINCT m FROM jsonb_each(marks) g CROSS JOIN LATERAL jsonb_array_elements(g.value) m),
    named AS MATERIALIZED (SELECT m,north_star_internal.stock_mark_name(c,released,m) AS name FROM each)
    SELECT coalesce(jsonb_object_agg(g.key,(SELECT jsonb_object_agg(n.m->>'dimensionId',n.name) FROM jsonb_array_elements(g.value) o JOIN named n ON n.m=o)),'{}')
      FROM jsonb_each(marks) g); END $$;

-- 0261 whole, plus the shop, department or place that line was booked for.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_charged_on(c uuid,released uuid,members jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object('on',north_star_internal.stock_cost_names(c,released,m->>'entityId',ARRAY[(m->>'recordId')::uuid])->>(m->>'recordId'))
    FROM jsonb_array_elements(members) m WHERE m->>'dimensionId'='costObject'),'{}'::jsonb)
    ||coalesce((SELECT jsonb_build_object('for',north_star_internal.stock_mark_names(c,released,d.own))
      FROM (SELECT north_star_internal.ledger_dimension_split(members)->'dimensions' AS own) d WHERE d.own IS NOT NULL),'{}'::jsonb)
$$;

-- 0261 whole, plus for whom the cost of goods already gone is booked.
CREATE OR REPLACE FUNCTION platform.stock_cost_review(released uuid,operation text,record uuid,args jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  at record; found_ids uuid[]; answer jsonb; plan jsonb; BEGIN
  SELECT * INTO at FROM north_star_internal.stock_cost_target(released,operation,record,false);
  answer:=jsonb_build_object('act',at.act);
  IF at.act='add' THEN
    answer:=answer||jsonb_build_object('sources',(SELECT coalesce(jsonb_agg(jsonb_build_object('line',s.line_number,'code',s.code,'label',s.label,'currency',s.currency,
        'scale',m.minor_unit,'amount',s.amount::text,'left',(s.amount-s.used)::text)||north_star_internal.stock_cost_charged_on(at.company,released,s.members)
        ORDER BY s.code,s.line_number),'[]')
      FROM north_star_internal.stock_cost_sources(at.company,at.entity,record) s JOIN platform.ledger_currencies m ON m.currency_code=s.currency));
    IF args IS NULL THEN
      -- The last 100 arrivals' lines, newest first.
      WITH lines AS (SELECT * FROM north_star_internal.stock_cost_receipts(at.company,released) r
        ORDER BY r.effective_at DESC,r.transaction_id,r.source_line_id LIMIT 101)
      SELECT array_agg(l.movement_id),answer||jsonb_build_object('receipts',coalesce(jsonb_agg(jsonb_build_object('movement',l.movement_id,
          'quantity',trim_scale(l.quantity)::text,'unit',l.unit,'currency',l.currency,'cost',l.minor::text,'day',l.day,'scale',m.minor_unit)
          ORDER BY l.effective_at DESC,l.transaction_id,l.source_line_id),'[]'))
        INTO found_ids,answer FROM lines l JOIN platform.ledger_currencies m ON m.currency_code=l.currency;
      RETURN answer||jsonb_build_object('words',north_star_internal.stock_cost_words(at.company,released,coalesce(found_ids,'{}')),
        -- Arrivals some of whose goods went back to the supplier are not offered; the page says so.
        'partlyBack',north_star_internal.stock_cost_right(at.company,released) AND EXISTS (SELECT FROM platform.inventory_movement_facts m
          JOIN platform.inventory_movement_facts b ON (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,at.company) AND m.effect IN ('receipt','receive') AND m.reversal_of_movement_id IS NULL
          GROUP BY m.movement_id,m.quantity_delta HAVING -sum(b.quantity_delta)<m.quantity_delta)); END IF;
    plan:=north_star_internal.stock_cost_plan(released,at.company,at.entity,record,args);
    RETURN answer||jsonb_build_object('plan',CASE WHEN jsonb_path_exists(plan,'$.gone[*].dimensions') THEN jsonb_set(plan-'legs','{gone}',(
        SELECT jsonb_agg((g-'dimensions')||CASE WHEN g ? 'dimensions' THEN jsonb_build_object('for',north_star_internal.stock_mark_names(at.company,released,g->'dimensions'))
          ELSE '{}'::jsonb END ORDER BY n) FROM jsonb_array_elements(plan->'gone') WITH ORDINALITY x(g,n))) ELSE plan-'legs' END,'words',north_star_internal.stock_cost_words(at.company,released,
      ARRAY(SELECT (l->>'movement')::uuid FROM jsonb_array_elements(plan->'lines') l))); END IF;
  answer:=answer||jsonb_build_object('additions',(SELECT coalesce(jsonb_agg(jsonb_build_object('addition',a.addition_id,'currency',a.currency_code,
      'scale',a.minor_scale,'amount',a.amount_minor::text,'date',a.accounting_date,'entry',x.entry_number,'lines',(SELECT count(*) FROM platform.stock_cost_shares s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,at.company,a.addition_id)))||(
        SELECT jsonb_build_object('code',s.code,'label',s.label)||north_star_internal.stock_cost_charged_on(at.company,released,s.members)
          FROM north_star_internal.stock_cost_sources(at.company,at.entity,record) s WHERE (s.entry_id,s.line_number)=(a.source_entry_id,a.source_line_number)) ORDER BY x.entry_number DESC),'[]')
    FROM platform.stock_cost_additions a JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(a.tenant_id,a.environment_id,a.entry_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.source_entity_id,a.source_record_id)=(t,e,at.company,at.entity,record)
      AND north_star_internal.stock_cost_standing(at.company,a.addition_id)));
  IF args IS NULL THEN RETURN answer; END IF;
  IF coalesce(args->>'addition','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  plan:=north_star_internal.stock_cost_undo_plan(at.company,at.entity,record,(args->>'addition')::uuid);
  -- What the goods carry of it is a cost; the amount is the bill's own.
  RETURN answer||jsonb_build_object('plan',CASE WHEN north_star_internal.stock_cost_told(at.company,released,(args->>'addition')::uuid)
    THEN plan ELSE plan-'stocked' END); END $$;

-- 0288 whole, plus for whom each part of the cost was booked.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_review(operation text,c uuid,released uuid,original uuid,document uuid,record uuid,made uuid,quantity numeric,at timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ DECLARE plan jsonb; BEGIN
  IF north_star_internal.inventory_valued_route(operation,c,released) IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,released,north_star_internal.stock_finish_of(released,operation)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  IF original IS NOT NULL THEN RETURN north_star_internal.stock_finish_undo_plan(c,original,quantity,north_star_internal.ledger_business_day(c,at),NULL)-'entry'; END IF;
  plan:=north_star_internal.stock_finish_plan(released,operation,c,record,made,quantity,north_star_internal.stock_finish_used(released,operation,c,document),
    north_star_internal.ledger_business_day(c,at))-'legs';
  -- The names stand beside what the digest covers, never in it: they depend on who reads.
  IF jsonb_path_exists(plan,'$.accounts[*].dimensions') THEN plan:=jsonb_set(plan,'{accounts}',(SELECT jsonb_agg((a-'dimensions')||CASE WHEN a ? 'dimensions'
    THEN jsonb_build_object('for',north_star_internal.stock_mark_names(c,released,a->'dimensions')) ELSE '{}'::jsonb END ORDER BY n)
    FROM jsonb_array_elements(plan->'accounts') WITH ORDINALITY x(a,n))); END IF;
  RETURN plan; END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_marks_of(uuid,uuid,jsonb),north_star_internal.stock_mark(uuid,uuid),
  north_star_internal.stock_marks_fixed(),north_star_internal.stock_cost_journal(uuid,uuid,uuid,text,date,jsonb,uuid,text,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.stock_mark_name(uuid,uuid,jsonb),north_star_internal.stock_mark_names(uuid,uuid,jsonb),
  platform.stock_marks_shown(uuid,bigint,uuid,jsonb) FROM PUBLIC,north_star_runtime,north_star_module_runtime;
-- As every other question a stock page asks; the names it answers are those this person may read.
GRANT EXECUTE ON FUNCTION platform.stock_marks_shown(uuid,bigint,uuid,jsonb) TO north_star_runtime;
