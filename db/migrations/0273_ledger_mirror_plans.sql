-- LEDGER-ENTRIES-2 (ADR-0093 section 6, R4): the undo of several journal entries in one
-- transaction. 0272's plan took the locks of new entries; this one takes those of their
-- mirrors: the void of a customer's issued invoice, the whole put-back of a slip at cost.
--
-- 1. ledger_entry_plans.mirrors: the entries this transaction said it will undo.
-- 2. platform.ledger_plan_mirrors: takes the locks. EXECUTE for the runtime login; it gives no
--    right: each undo still needs its own grant, review and checks. The caller names documents;
--    the entry of each is read here. Counted are entries, as in 0272: with fewer than two there
--    is no plan and nothing is held, and the one undo stands under the guard it always had.
--    What Void by hand takes before its rows is ASKED for and never waited for: Void takes the
--    supplied lines before the customer's key, so waiting for them here would be a circle. So is
--    the place of the goods, a record like the invoice, which others lock before an item.
--    Then, in the order of 0272: number series; the entries by ID; items by ID (with the part a
--    merged one leads to); the stock period row; the books row. It waits at most four seconds.
--    A document whose entry is undone already is no reason to speak here: its own operation
--    refuses it, in its own words. But where the put-back could only be HELD (the books closed
--    through today, an inactive stock account) the press ends here, before anything is written.
--    Answer: the item and place of each stock key the caller must hold (the key is made
--    outside the database).
-- 3. north_star_internal.ledger_entry_planned: 0272's text for a plan without mirrors. A plan with
--    mirrors accepts those and nothing else, each once, read from stored rows.
-- 4. At commit every named entry has its POSTED undo, all of one day, the day of the press, or
--    nothing of the transaction stays. A held put-back stays possible where it is confirmed alone.
-- ledger_write_entry, platform.ledger_plan_entries and the two single undos are not touched.

ALTER TABLE north_star_internal.ledger_entry_plans ADD COLUMN mirrors uuid[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN north_star_internal.ledger_entry_plans.mirrors IS
  'LEDGER-ENTRIES-2: the entries this transaction undoes. When it names any, it writes nothing else.';

CREATE FUNCTION platform.ledger_plan_mirrors(released uuid, company uuid, invoices uuid[], slips uuid[])
RETURNS TABLE (item_id uuid, location_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stored north_star_internal.ledger_entry_plans; originals uuid[]; storage jsonb; catalog jsonb; doc record;
  item_entity text; item_table text; place_table text; period_table text; party text; series text;
  places jsonb; again jsonb; wanted uuid[]; held uuid[]; closed date; inactive text;
  leads text := 'SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object(''item'', i.id, ''place'', m.location_id)), ''[]'')'
    ' FROM platform.inventory_movement_facts m CROSS JOIN LATERAL (VALUES (m.item_id),'
    ' (north_star_internal.inventory_merged_into($1, $2, $5, $6, m.item_id))) i(id)'
    ' WHERE (m.tenant_id, m.environment_id, m.company_id) = ($1, $2, $3) AND m.transaction_id = ANY ($4) AND i.id IS NOT NULL'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL OR released IS NULL OR company IS NULL OR invoices IS NULL OR slips IS NULL
    THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id, d.environment_id, d.reason_code) = (t, e, 'openItem.issue')
        AND d.record_id = ANY (invoices) AND d.company_id <> company)
     OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id) = (t, e)
        AND m.transaction_id = ANY (slips) AND m.company_id <> company) THEN RAISE EXCEPTION 'ledger.planOneCompany'; END IF;
  -- Only a customer's invoice, issued here, and a slip: every other undo locks more.
  IF EXISTS (SELECT FROM unnest(invoices) n(id) WHERE NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d
        WHERE (d.tenant_id, d.environment_id, d.record_id, d.reason_code) = (t, e, n.id, 'openItem.issue') AND (d.entry_id IS NULL OR
          (EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id, l.role_id, l.side)
              = (t, e, d.entry_id, 'northstar.ledger:role.receivable', 'D'))
            AND NOT EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id, l.role_id)
              = (t, e, d.entry_id, 'northstar.ledger:role.payable'))))))
     OR EXISTS (SELECT FROM unnest(slips) n(id) WHERE (SELECT bool_and(m.effect = 'issue') FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id, m.environment_id, m.transaction_id) = (t, e, n.id)) IS NOT TRUE)
    THEN RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  -- The one entry of each that has no undo yet. A slip that was held has the entry of its release
  -- (0258); one that still is has none, and its put-back answers for itself, as by hand.
  SELECT coalesce(array_agg(x.entry_id ORDER BY x.entry_id), '{}') INTO originals FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.entry_id IN (
      SELECT d.entry_id FROM platform.open_item_post_dispositions d
        WHERE (d.tenant_id, d.environment_id, d.reason_code) = (t, e, 'openItem.issue') AND d.record_id = ANY (invoices)
      UNION ALL SELECT coalesce(o.entry_id, r.entry_id) FROM platform.stock_accounting_outcomes o
        LEFT JOIN platform.stock_accounting_releases r USING (tenant_id, environment_id, company_id, transaction_id)
        WHERE (o.tenant_id, o.environment_id, o.company_id) = (t, e, company) AND o.transaction_id = ANY (slips))
    AND NOT north_star_internal.ledger_mirror_stored(x);
  IF cardinality(originals) < 2 THEN RETURN; END IF;
  SELECT * INTO stored FROM north_star_internal.ledger_entry_plans s
    WHERE (s.tenant_id, s.environment_id, s.planned_xact) = (t, e, pg_current_xact_id()) AND s.began_at = transaction_timestamp();
  IF stored.company_id <> company THEN RAISE EXCEPTION 'ledger.planOneCompany'; END IF;
  -- A second plan that names more, or a plan after an entry, would take locks out of order (0272).
  IF NOT coalesce(stored.mirrors @> originals, false) AND (stored.company_id IS NOT NULL
      OR coalesce(current_setting('north_star.ledger_entry_written', true), '') <> ''
      OR EXISTS (SELECT FROM platform.ledger_entry_counters n WHERE (n.tenant_id, n.environment_id) = (t, e)
        AND n.last_number > 0 AND n.xmin = pg_current_xact_id()::xid)) THEN RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;

  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  IF cardinality(slips) > 0 THEN
    SELECT split_part(f->>'entityId', ':', 1) || ':entity.item' INTO item_entity FROM jsonb_array_elements(storage->'entities') f WHERE f ? 'factStorage';
    SELECT i->>'physicalTableName' INTO item_table FROM jsonb_array_elements(storage->'entities') i WHERE i->>'entityId' = item_entity;
    SELECT i->>'physicalTableName' INTO place_table FROM jsonb_array_elements(storage->'entities') i
      WHERE i->>'entityId' = split_part(item_entity, ':', 1) || ':entity.location';
    SELECT p->>'physicalTableName' INTO period_table FROM jsonb_array_elements(storage->'entities') p WHERE p ? 'periodLock';
    IF item_table IS NULL OR place_table IS NULL OR period_table IS NULL THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
    EXECUTE leads INTO places USING t, e, company, slips, storage, item_entity; END IF;
  -- Asked again for what is held already: nothing to do but the answer.
  IF stored.company_id IS NULL THEN
    catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
    -- Held by the caller, or free; somebody else's is "try again" (55P03) at once.
    FOR doc IN SELECT d.record_id, d.entity_id, h->>'physicalTableName' AS tab, r#>>'{relationColumn,physicalName}' AS party
        FROM platform.open_item_post_dispositions d
        LEFT JOIN LATERAL (SELECT op#>'{openItem,item}' AS item FROM jsonb_array_elements(catalog) op
          WHERE op#>>'{openItem,bindingVersion}' = 'openItem.void/v1' AND op#>>'{openItem,item,entityId}' = d.entity_id LIMIT 1) b ON true
        LEFT JOIN LATERAL jsonb_array_elements(storage->'entities') h ON h->>'entityId' = d.entity_id
        LEFT JOIN LATERAL jsonb_array_elements(storage->'relations') r ON r->>'relationId' = b.item->>'counterpartyRelationId'
        WHERE (d.tenant_id, d.environment_id, d.reason_code) = (t, e, 'openItem.issue') AND d.record_id = ANY (invoices) ORDER BY d.record_id LOOP
      IF doc.tab IS NULL OR doc.party IS NULL THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
      EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id, environment_id, legal_entity_id, record_id) = ($1, $2, $3, $4)'
        ' FOR NO KEY UPDATE NOWAIT', doc.party, doc.tab) INTO party USING t, e, company, doc.record_id;
      IF party IS NULL THEN RAISE EXCEPTION 'ledger.invalidPlan'; END IF;
      IF NOT pg_try_advisory_xact_lock(hashtextextended('northstar.openitem:counterparty:' || t || ':' || e || ':' || company || ':' || party, 0)) THEN
        RAISE EXCEPTION 'ledger.planBusy' USING ERRCODE = 'lock_not_available'; END IF;
      PERFORM FROM platform.open_item_supplied_lines s WHERE (s.tenant_id, s.environment_id, s.item_id) = (t, e, doc.record_id)
        AND s.released_at IS NULL ORDER BY s.line_id FOR NO KEY UPDATE NOWAIT;
      PERFORM FROM platform.ledger_recognition_schedule s WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, doc.entity_id, doc.record_id)
        ORDER BY s.schedule_id FOR UPDATE NOWAIT; END LOOP;
    -- The place, which a put-back holds as it stands (0258's caller reads it FOR SHARE).
    IF cardinality(slips) > 0 THEN
      EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id) = ($1, $2)'
        ' AND record_id IN (SELECT (p->>''place'')::uuid FROM jsonb_array_elements($3) p) ORDER BY record_id FOR SHARE NOWAIT) l', place_table)
        USING t, e, places; END IF;
    FOR series IN SELECT DISTINCT 'northstar.openitem:number:' || t || ':' || e || ':' || company || ':' || n.sequence_id
        FROM platform.open_item_issued_numbers n WHERE (n.tenant_id, n.environment_id, n.legal_entity_id) = (t, e, company)
          AND n.record_id = ANY (invoices) ORDER BY 1 LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended(series, 0)); END LOOP;
    PERFORM FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (originals)
      ORDER BY x.entry_id FOR NO KEY UPDATE;
    IF cardinality(slips) > 0 THEN
      SELECT array_agg(DISTINCT (p->>'item')::uuid) INTO wanted FROM jsonb_array_elements(places) p;
      EXECUTE format('SELECT array_agg(i.record_id) FROM (SELECT record_id FROM north_star_module.%I'
        ' WHERE (tenant_id, environment_id) = ($1, $2) AND record_id = ANY ($3) ORDER BY record_id FOR NO KEY UPDATE) i', item_table)
        INTO held USING t, e, wanted;
      -- Merged away while this waited: another part takes the goods now.
      EXECUTE leads INTO again USING t, e, company, slips, storage, item_entity;
      IF again <> places THEN RAISE EXCEPTION 'ledger.planBusy' USING ERRCODE = 'lock_not_available'; END IF;
      EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, legal_entity_id) = ($1, $2, $3)'
        ' AND archived_at IS NULL FOR NO KEY UPDATE) p', period_table) USING t, e, company; END IF;
    SELECT c.closed_through INTO closed FROM platform.ledger_companies c
      WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE;
    -- What 0258 would hold a put-back of today for; behind the books row it stays so to the end.
    IF closed >= north_star_internal.ledger_business_day(company, clock_timestamp()) THEN RAISE EXCEPTION 'ledger.closedBooks: %', closed; END IF;
    SELECT string_agg(a.account_code, ', ' ORDER BY a.account_code) INTO inactive FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND NOT a.active AND cardinality(slips) > 0 AND a.account_id IN (
        SELECT b.asset_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)
        UNION ALL SELECT k.cost_account FROM platform.stock_cost_of_sales_accounts k WHERE (k.tenant_id, k.environment_id, k.company_id) = (t, e, company));
    IF inactive IS NOT NULL THEN RAISE EXCEPTION 'ledger.mirrorAccountInactive: %', inactive; END IF;
    INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences, mirrors)
      VALUES (t, e, company, coalesce(held, '{}'), '{}', originals); END IF;
  RETURN QUERY SELECT (p->>'item')::uuid, (p->>'place')::uuid FROM jsonb_array_elements(coalesce(places, '[]')) p; END $$;

-- Whether an entry of one of the two kinds has its undo: a void's entry, or the outcome of a
-- put-back, posted or held (one confirmed alone may be held, and is still the one undo).
CREATE FUNCTION north_star_internal.ledger_mirror_stored(x platform.ledger_entries)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_entries v WHERE x.reason_code = 'openItem.issue'
        AND (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id, v.entry_kind, v.reason_code)
          = (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, 'posting', 'openItem.void'))
    OR EXISTS (SELECT FROM platform.stock_accounting_outcomes o WHERE x.reason_code IN ('stock.shipment', 'stock.release')
        AND (o.tenant_id, o.environment_id, o.company_id, o.mirror_of) = (x.tenant_id, x.environment_id, x.company_id, x.record_id)) $$;

-- One undo against the plan of its transaction: the entry is named there, it is of the document
-- this undo is of, and no undo of it is stored yet.
CREATE FUNCTION north_star_internal.ledger_mirror_planned(plan north_star_internal.ledger_entry_plans, kind text, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(kind = 'posting' AND original = ANY (plan.mirrors) AND (SELECT CASE provenance->>'reasonCode'
      WHEN 'openItem.void' THEN x.reason_code = 'openItem.issue'
        AND (x.source_type_id, x.record_id) = (provenance->>'sourceTypeId', (provenance->>'recordId')::uuid)
      -- Every movement that comes back is one of the named slip's, of an item in the plan.
      WHEN 'stock.shipmentMirror' THEN x.reason_code IN ('stock.shipment', 'stock.release') AND provenance->>'sourceTypeId' = 'northstar.stock:transaction'
        AND (SELECT bool_and(m.effect = 'return' AND m.item_id = ANY (plan.items) AND EXISTS (SELECT FROM platform.inventory_movement_facts o
              WHERE (o.tenant_id, o.environment_id, o.company_id, o.movement_id, o.transaction_id)
                = (m.tenant_id, m.environment_id, m.company_id, m.reversal_of_movement_id, x.record_id)))
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id)
              = (plan.tenant_id, plan.environment_id, plan.company_id, (provenance->>'recordId')::uuid))
      ELSE false END AND NOT north_star_internal.ledger_mirror_stored(x)
    FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id)
      = (plan.tenant_id, plan.environment_id, plan.company_id, original)), false) $$;

-- 0272's body, but for its first lines: a plan that names mirrors is asked for those alone.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN cardinality(s.mirrors) > 0
    THEN s.company_id = company AND north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
    ELSE coalesce(kind = 'posting' AND original IS NULL AND s.company_id = company
      AND CASE provenance->>'reasonCode'
        -- A slip at cost: each item its stock movements name.
        WHEN 'stock.shipment' THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid))
          AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
            (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)
              AND (m.effect <> 'issue' OR m.item_id <> ALL (s.items)))
        -- A customer's invoice: the series its number came from.
        WHEN 'openItem.issue' THEN EXISTS (SELECT FROM platform.open_item_issued_numbers n
            WHERE (n.tenant_id, n.environment_id, n.legal_entity_id, n.record_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid) AND n.sequence_id = ANY (s.sequences))
          AND EXISTS (SELECT FROM jsonb_array_elements(lines) l
            WHERE l->>'roleId' = 'northstar.ledger:role.receivable' AND l->>'side' = 'D')
          AND NOT EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'roleId' = 'northstar.ledger:role.payable')
          -- A line that bills what was taken holds the key of its order line (0262): no class of the plan.
          AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines o WHERE (o.tenant_id, o.environment_id, o.item_id) =
            (s.tenant_id, s.environment_id, (provenance->>'recordId')::uuid) AND o.origin_line_id IS NOT NULL AND o.released_at IS NULL)
        ELSE false END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;

CREATE FUNCTION north_star_internal.ledger_mirrors_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE posted integer; days date[]; BEGIN
  SELECT count(v.entry_id), array_agg(DISTINCT v.accounting_date) INTO posted, days FROM platform.ledger_entries x
    LEFT JOIN platform.stock_accounting_outcomes o ON x.reason_code <> 'openItem.issue'
      AND (o.tenant_id, o.environment_id, o.company_id, o.mirror_of) = (x.tenant_id, x.environment_id, x.company_id, x.record_id)
    LEFT JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.company_id) = (x.tenant_id, x.environment_id, x.company_id)
      AND CASE x.reason_code WHEN 'openItem.issue' THEN (v.source_type_id, v.record_id, v.entry_kind, v.reason_code)
        = (x.source_type_id, x.record_id, 'posting', 'openItem.void') ELSE v.entry_id = o.entry_id END
    WHERE (x.tenant_id, x.environment_id) = (NEW.tenant_id, NEW.environment_id) AND x.entry_id = ANY (NEW.mirrors);
  IF posted <> cardinality(NEW.mirrors) THEN RAISE EXCEPTION 'ledger.planMirrorMissing'; END IF;
  -- The press may pass midnight between its first lock and its last entry, but its entries share one day.
  IF cardinality(days) <> 1 OR days[1] NOT IN (north_star_internal.ledger_business_day(NEW.company_id, NEW.began_at),
      north_star_internal.ledger_business_day(NEW.company_id, clock_timestamp())) THEN
    RAISE EXCEPTION 'ledger.mirrorDay: %', array_to_string(days, ', '); END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ledger_mirrors_complete AFTER INSERT ON north_star_internal.ledger_entry_plans
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.mirrors <> '{}')
  EXECUTE FUNCTION north_star_internal.ledger_mirrors_complete();

REVOKE ALL ON FUNCTION platform.ledger_plan_mirrors(uuid, uuid, uuid[], uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_mirror_planned(north_star_internal.ledger_entry_plans, text, jsonb, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_mirror_stored(platform.ledger_entries) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_mirrors_complete() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_plan_mirrors(uuid, uuid, uuid[], uuid[]) TO north_star_runtime;
