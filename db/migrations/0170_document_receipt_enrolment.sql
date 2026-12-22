-- A published actual-cost receipt can be the first accounting-capable
-- operation. Enrolment alone enables no posting. Keep the separate
-- company, release and operation designation in stock_enable_document_books.
CREATE OR REPLACE FUNCTION north_star_internal.stock_enrol_company(c uuid,asset uuid,clearing uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; storage jsonb; period_table text; movement_table text; movement_rel regclass; locked uuid; used boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'lifecycle'='active' AND (op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      OR (op#>>'{documentPosting,bindingVersion}'='documentStock/v5'
        AND op#>>'{documentPosting,costing}'='actual' AND op#>>'{documentPosting,effect}'='receive'
        AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
          WHERE v->>'operationId'=op->>'operationId' AND v->'block'=op->'documentPosting'))))
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  storage:=north_star_internal.ledger_release_projection(r,'northstar.compiler:projection-family.storage-target');
  SELECT ent->>'physicalTableName' INTO STRICT period_table FROM jsonb_array_elements(storage->'entities') ent WHERE ent ? 'periodLock';
  SELECT ent->>'physicalTableName' INTO STRICT movement_table FROM jsonb_array_elements(storage->'entities') ent WHERE ent ? 'factStorage';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
    AND archived_at IS NULL FOR UPDATE',period_table) INTO locked USING t,e,c;
  IF locked IS NULL THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND books_start IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE
    (b.tenant_id,b.environment_id,b.company_id,b.asset_account,b.clearing_account)=(t,e,c,asset,clearing)) THEN RETURN; END IF;
  -- The current release and the reservation triggers identify writable families independently
  -- of the completeness constraint. Check both parents and their writable partitions.
  FOR movement_rel IN SELECT format('north_star_module.%I',movement_table)::regclass
    UNION SELECT tr.tgrelid FROM pg_trigger tr JOIN pg_class cl ON cl.oid=tr.tgrelid
      WHERE tr.tgfoid IN ('north_star_internal.reserve_inventory_movement_effect()'::regprocedure,
                           'north_star_internal.stock_movement_complete()'::regprocedure)
        AND NOT cl.relispartition AND cl.relnamespace='north_star_module'::regnamespace LOOP
    IF EXISTS (SELECT FROM (SELECT movement_rel AS relid UNION SELECT relid FROM pg_partition_tree(movement_rel)) family
      WHERE NOT EXISTS (SELECT FROM pg_trigger tr WHERE tr.tgrelid=family.relid
        AND tr.tgfoid='north_star_internal.stock_movement_complete()'::regprocedure AND tr.tgtype=5 AND tr.tgqual IS NULL
        AND tr.tgdeferrable AND tr.tginitdeferred AND tr.tgenabled IN ('O','A')))
      THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3))',
      movement_rel) INTO used USING t,e,c;
    IF used THEN RAISE EXCEPTION 'stockAccounting.nonEmpty'; END IF; END LOOP;
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset,clearing) ORDER BY account_id FOR SHARE;
  IF (SELECT count(*) FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,c)
    AND a.active AND (a.account_id,a.kind_role_id) IN ((asset,'northstar.ledger:role.inventory_asset'),(clearing,'northstar.ledger:role.accrued_liability')))<>2
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_balances b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
    AND b.account_id IN (asset,clearing) GROUP BY b.account_id,b.currency_code HAVING sum(b.debit_total)<>sum(b.credit_total))
    THEN RAISE EXCEPTION 'stockAccounting.nonEmpty'; END IF;
  -- Only the durable issue/void pair proves an entry has been mirrored. Opposite manual entries do not.
  IF EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c)
    AND l.account_id IN (asset,clearing) AND NOT EXISTS (
      SELECT FROM platform.open_item_post_dispositions i JOIN platform.open_item_post_dispositions v
      USING(tenant_id,environment_id,company_id,entity_id,record_id,currency_code)
      WHERE (i.tenant_id,i.environment_id,i.company_id)=(t,e,c) AND i.reason_code='openItem.issue' AND v.reason_code='openItem.void'
      AND i.entry_id IS NOT NULL AND v.entry_id IS NOT NULL AND l.entry_id IN (i.entry_id,v.entry_id)))
    THEN RAISE EXCEPTION 'stockAccounting.liveEntry'; END IF;
  INSERT INTO platform.ledger_origin_accounts VALUES(t,e,c,asset),(t,e,c,clearing);
  INSERT INTO platform.stock_accounting_companies VALUES(t,e,c,asset,clearing,r);
  -- A lock alone is invisible to a writer on an older repeatable snapshot.
  UPDATE platform.ledger_companies SET books_start=books_start WHERE (tenant_id,environment_id,company_id)=(t,e,c); END $$;
