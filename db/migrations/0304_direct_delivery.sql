-- DROP-SHIP-1: goods that the supplier delivers straight to the customer come in and leave in one
-- transaction, and are taken back in one: two stock postings, so two journal entries where the
-- company keeps its stock in the books (LEDGER-ENTRIES-1, 0272).
--
-- 1. platform.delivery_undo_hold: before the locks of a plan, the undo takes what the two sides'
--    bills take before the books row: the keys of the customer's lines (0262), then the clearing
--    rows of the arrival, ascending. Then it answers whether one of them is billed. It takes locks
--    and gives no right: each half still needs its own grant, review and checks. EXECUTE for the
--    runtime login, as platform.ledger_plan_entries.
-- 2. north_star_internal.ledger_entry_planned: 0273's text, and in a plan of new entries also an
--    arrival's entry and the two of the undo, only for items the plan holds. What such an entry
--    locks beside them is locked before the plan: an arrival writes new clearing rows, its undo
--    holds them by 1.
-- No table, account, ledger role, right or grant to a person.

CREATE FUNCTION platform.delivery_undo_hold(company uuid, slip_lines uuid[], customer_lines uuid[], arrival_lines uuid[])
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '4s' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF t IS NULL OR e IS NULL OR company IS NULL OR slip_lines IS NULL OR customer_lines IS NULL OR arrival_lines IS NULL
    THEN RAISE EXCEPTION 'delivery.invalid'; END IF;
  -- A bill issued while this waited must be seen.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(SELECT l::text FROM unnest(customer_lines) l));
  PERFORM FROM platform.stock_clearing_entitlements r JOIN platform.inventory_movement_facts m
      USING (tenant_id, environment_id, company_id, movement_id)
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)
    ORDER BY r.movement_id FOR UPDATE OF r;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id, s.environment_id, s.legal_entity_id) = (t, e, company)
      AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND (s.quantity_line_id = ANY (slip_lines)
        OR (s.quantity_line_id IS NULL AND EXISTS (SELECT FROM jsonb_array_elements(s.sources) x
          WHERE x->>'recordId' = ANY (ARRAY(SELECT l::text FROM unnest(customer_lines) l))))))
    THEN RETURN 'customer'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_receipt_position(t, e, company, m.movement_id) p
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.source_line_id = ANY (arrival_lines)
        AND m.effect = 'receive' AND m.reversal_of_movement_id IS NULL AND p.billed)
    THEN RETURN 'supplier'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION platform.delivery_undo_hold(uuid, uuid[], uuid[], uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.delivery_undo_hold(uuid, uuid[], uuid[], uuid[]) TO north_star_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_planned(company uuid, kind text, lines jsonb, provenance jsonb, original uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN cardinality(s.mirrors) > 0
    THEN s.company_id = company AND north_star_internal.ledger_mirror_planned(s, kind, provenance, original)
    ELSE coalesce(kind = 'posting' AND (original IS NULL OR provenance->>'reasonCode' = 'stock.shipmentMirror')
      AND s.company_id = company
      AND CASE
        -- DROP-SHIP-1: an arrival beside the slip that takes the same goods to the customer; and
        -- the undo of both: the slip put back, the goods sent back. Each item its movements name.
        WHEN provenance->>'reasonCode' IN ('stock.receipt', 'stock.shipmentPartReturn', 'stock.shipmentMirror', 'stock.supplierReturn')
          THEN provenance->>'sourceTypeId' = 'northstar.stock:transaction'
          AND (SELECT bool_and(m.item_id = ANY (s.items) AND (m.effect, m.quantity_delta > 0) IN (VALUES
              ('receive', provenance->>'reasonCode' = 'stock.receipt'),
              ('return', provenance->>'reasonCode' IN ('stock.shipmentPartReturn', 'stock.shipmentMirror')))
              AND (m.effect = 'receive') = (provenance->>'reasonCode' IN ('stock.receipt', 'stock.supplierReturn')))
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id, m.environment_id, m.company_id, m.transaction_id) =
              (s.tenant_id, s.environment_id, s.company_id, (provenance->>'recordId')::uuid)) IS TRUE
        ELSE CASE provenance->>'reasonCode'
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
        ELSE false END END, false) END
    FROM north_star_internal.ledger_entry_plans s WHERE (s.tenant_id, s.environment_id, s.planned_xact) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pg_current_xact_id())
      AND s.began_at = transaction_timestamp() $$;
