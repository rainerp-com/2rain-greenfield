-- WORDS-PLAIN (docs/execution/packets/WORDS-PLAIN.md): a record on which somebody is clocked in is not put away.
--
-- Until now only a merge asked for a running clock (0257). An archive asked for a booking and let the clock run on,
-- on a record nobody opens any more; its person was refused elsewhere, for they were clocked in already. The same
-- question stands before both now, and before the lines a bill lets go, which are put away without an archive.
-- Clocking out is never refused for the record's sake, as before, also where a record was put away earlier.
--
-- And two refusals say more, neither lets anything through: goods that leave while something of them waits for the
-- books, and a deposit of an entry that is not there.
--
-- One new function, which only answers "go on" or "somebody is clocked in". The two functions below call it and nobody
-- else may. No table, permission, right or login.
-- `entity` null: whatever type they are.
CREATE FUNCTION north_star_internal.require_clocks_stopped(entity text,records uuid[]) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND h.record_id=ANY(records) AND (entity IS NULL OR h.entity_id=entity) AND h.state='open')
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.require_clocks_stopped(text,uuid[]) FROM PUBLIC;

-- In the archive's question it moves from behind the line that only a merge passes to before it. And the lines a bill
-- lets go are asked where the bill lets them go. Nothing else of these texts changes.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'require_record_archivable', $a$  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
$a$, $b$$b$),
      ('north_star_internal', 'require_record_archivable', $a$  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;$a$, $b$  -- WORDS-PLAIN: whoever is clocked in on it clocks out first, whatever puts it away.
  PERFORM north_star_internal.require_clocks_stopped(entity,ARRAY[record]);
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;$b$),
      ('platform', 'open_item_supply_lines', $a$  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
$a$, $b$  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    -- WORDS-PLAIN: nobody is clocked in on a line that is put away with this.
    PERFORM north_star_internal.require_clocks_stopped(NULL, withdrawn);
$b$),
      -- Goods that leave at what the books hold: which documents of the same goods still wait. A detail beside the same
      -- word, which three other functions catch by its name; only the document's own press reads it, and names what its
      -- reader may open.
      ('north_star_internal', 'stock_ship_relief_average', $a$  IF valid IS NOT TRUE OR cur IS NULL OR minor_digits IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;$a$, $b$  IF valid IS NOT TRUE OR cur IS NULL OR minor_digits IS NULL THEN
    RAISE EXCEPTION 'stockAccounting.costHoldRefused' USING DETAIL='leaving'||coalesce(' '||(SELECT jsonb_agg(jsonb_build_object('type',w.source_entity_id,'record',w.source_record_id,'item',w.item_id) ORDER BY w.first_at,w.source_record_id,w.item_id)::text
      FROM (SELECT m.source_entity_id,m.source_record_id,m.item_id,min(m.recorded_at) AS first_at FROM platform.inventory_movement_facts m
        JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.transaction_id<>tx AND o.disposition='held'
          AND m.item_id IN (SELECT n.item_id FROM platform.inventory_movement_facts n WHERE (n.tenant_id,n.environment_id,n.company_id,n.transaction_id)=(t,e,c,tx))
          AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))
        GROUP BY 1,2,3 ORDER BY 4,2,3 LIMIT 1) w),''); END IF;$b$),
      -- A deposit that names no entry is told so, and not that its amount cannot be read.
      ('north_star_internal', 'bank_resolve', $a$        AND l.entry_id::text = args#>>'{receipts,0,entryId}' AND l.line_number::text = args#>>'{receipts,0,lineNumber}';
$a$, $b$        AND l.entry_id::text = args#>>'{receipts,0,entryId}' AND l.line_number::text = args#>>'{receipts,0,lineNumber}';
    IF NOT FOUND AND jsonb_array_length(args->'receipts') > 0 THEN
      IF EXISTS (SELECT FROM platform.ledger_entries v WHERE (v.tenant_id, v.environment_id, v.company_id) = (t, e, company)
          AND v.entry_id::text = args#>>'{receipts,0,entryId}') THEN RAISE EXCEPTION 'bank.notUndepositedReceipt';
      ELSE RAISE EXCEPTION 'bank.entryUnknown'; END IF; END IF;
$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'WORDS-PLAIN: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
