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
-- One check for an archive, a merge and the withdrawal of a supplied line. Null is a shared record.
CREATE FUNCTION north_star_internal.require_clocks_stopped(entity text,owner_id uuid,records uuid[]) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND h.entity_id=entity AND h.company_id IS NOT DISTINCT FROM owner_id AND h.record_id=ANY(records) AND h.state='open')
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.require_clocks_stopped(text,uuid,uuid[]) FROM PUBLIC;

-- A supplied line names its company and draft. Find its declared type by both the line and its parent.
-- A clock on a different type that has the same ID is no reason to keep this line.
CREATE FUNCTION north_star_internal.withdrawn_clock_targets(provider text, removing uuid[])
RETURNS TABLE(line_type text, line_company uuid, line_key uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; storage jsonb; target record; kind record; present boolean; BEGIN
  FOR target IN SELECT s.line_id, s.item_id, s.legal_entity_id FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id,s.environment_id,s.supplier)=(t,e,provider) AND s.line_id=ANY(removing)
      AND s.issued_at IS NULL AND s.released_at IS NULL
      AND EXISTS (SELECT FROM platform.time_entry_heads h
        WHERE (h.tenant_id,h.environment_id,h.company_id,h.record_id)=(t,e,s.legal_entity_id,s.line_id) AND h.state='open') LOOP
    IF storage IS NULL THEN
      SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
      storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); END IF;
    line_key := target.line_id; line_company := target.legal_entity_id; line_type := NULL;
    FOR kind IN SELECT DISTINCT h->>'entityId' AS id, h->>'physicalTableName' AS tbl, r#>>'{relationColumn,physicalName}' AS parent
      FROM north_star_internal.open_item_issue_kinds(released) k
      JOIN LATERAL jsonb_array_elements(storage->'entities') h ON h->>'entityId'=k.item#>>'{lines,entityId}' AND h ? 'legalEntity'
      JOIN LATERAL jsonb_array_elements(storage->'relations') r ON r->>'relationId'=k.item#>>'{lines,relationId}'
        AND r->>'sourceEntityId'=h->>'entityId' AND r->>'targetEntityId'=k.entity LOOP
      EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I
        WHERE (tenant_id,environment_id,legal_entity_id,record_id,%I)=($1,$2,$3,$4,$5))',kind.tbl,kind.parent)
        INTO present USING t,e,line_company,line_key,target.item_id;
      IF present THEN
        IF line_type IS NOT NULL AND line_type<>kind.id THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF;
        line_type := kind.id; END IF; END LOOP;
    IF line_type IS NULL THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF;
    RETURN NEXT; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.withdrawn_clock_targets(text,uuid[]) FROM PUBLIC;

-- Preserve the previous guard and all its later changes. Its only caller role stays the same.
-- The company is the one read under the record lock. Two arguments still work for shared records.
DO $scope$
DECLARE said text := pg_catalog.pg_get_functiondef('north_star_internal.require_record_archivable(text,uuid)'::regprocedure);
  before text := 'require_record_archivable(entity text, record uuid)'; BEGIN
  IF length(said)-length(replace(said,before,'')) IS DISTINCT FROM length(before) THEN
    RAISE EXCEPTION 'WORDS-PLAIN: unknown archive guard signature'; END IF;
  EXECUTE replace(said,before,'require_record_archivable(entity text, record uuid, record_company uuid DEFAULT NULL)'); END $scope$;
DROP FUNCTION north_star_internal.require_record_archivable(text,uuid);
REVOKE ALL ON FUNCTION north_star_internal.require_record_archivable(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.require_record_archivable(text,uuid,uuid) TO north_star_module_runtime;
COMMENT ON FUNCTION north_star_internal.require_record_archivable(text,uuid,uuid) IS
  'After archive authorization the module runtime can check allocations and clocks on the record in its own company.';

-- In the archive's question it moves from behind the line that only a merge passes to before it. And the lines a bill
-- lets go are asked where the bill lets them go. Nothing else of these texts changes.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'require_record_archivable', $a$  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
$a$, $b$$b$),
      ('north_star_internal', 'require_record_archivable', $a$  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;$a$, $b$  -- WORDS-PLAIN: whoever is clocked in on it clocks out first, whatever puts it away.
  PERFORM north_star_internal.require_clocks_stopped(entity,record_company,ARRAY[record]);
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;$b$),
      ('platform', 'open_item_supply_lines', $a$  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
$a$, $b$  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    -- WORDS-PLAIN: nobody is clocked in on a line that is put away with this.
    PERFORM north_star_internal.require_clocks_stopped(x.line_type,x.line_company,ARRAY[x.line_key])
      FROM north_star_internal.withdrawn_clock_targets($1,withdrawn) x;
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
