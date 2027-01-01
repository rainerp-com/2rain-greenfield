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

-- The company comes from the locked record. A shared record has no company.
-- This is the guard of 0406 with the additions of 0493. The clock check now
-- comes before the merge-only work, with the same rights as before.
CREATE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid,record_company uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb:=nullif(current_setting('north_star.merging_names',true),'')::jsonb; busy jsonb; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  -- Which of the finished records that name the duplicate, or of their lines, still has a unit out,
  -- a booking, a running clock, a live customer link, clocked time not billed yet or goods the
  -- supplier still has to credit: a stage never says that. All in one answer.
  IF names IS NOT NULL THEN
    WITH n AS MATERIALIZED (SELECT DISTINCT x.e,x.r,x.t FROM jsonb_to_recordset(names) x(e text,r uuid,t jsonb)), live AS (
      SELECT f.state,o.entity_id AS e,o.record_id AS r FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
      UNION ALL SELECT f.state,d.entity_id,d.record_id FROM platform.booking_commitments f
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id)=(f.tenant_id,f.environment_id)
          AND d.resource_key IN (f.resource_key,f.assigned_unit_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
    ), hits AS (
      SELECT n.e,n.r,CASE WHEN live.state='inUse' THEN 1 ELSE 2 END AS rank FROM n JOIN live USING (e,r)
      UNION ALL SELECT n.e,n.r,3 FROM n JOIN platform.time_entry_heads h ON (h.entity_id,h.record_id)=(n.e,n.r)
        WHERE (h.tenant_id,h.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND h.ended_at IS NULL
      -- As contact_open_link_count (0140): a link of an older release no longer opens.
      UNION ALL SELECT n.e,n.r,4 FROM n JOIN platform.contact_grants g ON (g.entity_id,g.record_id)=(n.e,n.r)
        JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms m USING (tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING (tenant_id,environment_id,company_id,account_id,generation)
        WHERE (g.tenant_id,g.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
      -- `t`: a button of this release bills the time of the record at its present stage. An ended entry
      -- stays open until an issued line holds it. Where only approved time is billed, one that ended, was
      -- corrected or was added after the record's present approval never is; an approval its history
      -- does not show is unknown, and said as such (8): the button may never bill that time.
      UNION ALL SELECT n.e,n.r,CASE WHEN n.t ? 'approved' AND entered.since IS NULL THEN 8 ELSE 5 END FROM n
        LEFT JOIN LATERAL (SELECT min(a.at) FILTER (WHERE a.rev>coalesce(a.before,0)) AS since
          FROM (SELECT d.recorded_at AS at,d.revision AS rev,
              max(d.revision) FILTER (WHERE NOT n.t->'approved' ? (c#>>'{newState,value}')) OVER () AS before
            FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=
                (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r::text)
              AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=n.t->>'field' AND c#>>'{newState,value}' IS NOT NULL) a) entered ON true
        WHERE n.t IS NOT NULL AND EXISTS (SELECT FROM platform.time_entry_heads h
          WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r)
            AND extract(epoch FROM h.ended_at-h.started_at)::bigint>0
            AND (NOT n.t ? 'approved' OR north_star_internal.time_approved(h,entered.since))
            AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
              WHERE (s.tenant_id,s.environment_id)=(h.tenant_id,h.environment_id) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
                AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',n.e,'recordId',n.r::text))
                AND s.sources#>'{0,entries}' ? h.entry_id::text))
          -- CLOCK-FIX-1: or something of invoiced time is due again, corrected or its invoice voided.
          OR n.t IS NOT NULL AND north_star_internal.time_still_due(n.e,n.r,(n.t->>'party')::uuid,n.t->>'currency',entered.since)
      -- Billed goods that went back: on the return, on the bill, on the arrival, on the part itself.
      UNION ALL SELECT n.e,n.r,6 FROM platform.stock_return_credits_due d
        JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)
        JOIN platform.bill_clearing_claims b ON (b.tenant_id,b.environment_id,b.company_id,b.claim_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.bill_claim_id)
        JOIN n ON n.r=m.item_id OR (n.e,n.r) IN ((m.source_entity_id,m.source_record_id),(o.source_entity_id,o.source_record_id),(b.entity_id,b.record_id))
        WHERE (d.tenant_id,d.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)),0)
      -- BOOKING-EDGES-1: a record that has another one, or that another one has.
      UNION ALL SELECT n.e,n.r,7 FROM n JOIN north_star_internal.record_holds_among((SELECT array_agg(n.r) FROM n)) h ON (h.entity_id,h.record_id)=(n.e,n.r)
    ) SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held','timeUnapproved'])[h.rank]))
      INTO busy FROM (SELECT DISTINCT hits.r,hits.rank FROM hits) h;
    IF busy IS NOT NULL THEN RAISE EXCEPTION 'merge.namedLive' USING DETAIL=busy::text; END IF; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
      AND ((d.entity_id,d.record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record))
      AND f.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.activeAllocation'; END IF;
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;
  -- KIND-COUNT-1: a kind that still has things; they could join no other one.
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources k ON k.resource_key=m.class_key
    WHERE (k.tenant_id,k.environment_id,k.entity_id,k.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record)
      AND north_star_internal.booking_kind_of(m.class_key) IS NOT NULL) THEN RAISE EXCEPTION 'booking.kindHasThings'; END IF;
  -- MADE-COST-1: what still waits on an account goes back, or into goods, by the page of this very record: whatever puts it away.
  IF EXISTS (SELECT FROM (SELECT DISTINCT w.company_id FROM platform.cost_waits w WHERE (w.tenant_id,w.environment_id,w.entity_id,w.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record)) w CROSS JOIN LATERAL north_star_internal.cost_waiting(w.company_id,entity,record))
    THEN RAISE EXCEPTION 'stockFinish.stillWaits'; END IF;
  -- GOODS-ODD-1: goods used on it, or on a line of it, that nobody settled yet; and an item of which some were.
  IF EXISTS (SELECT FROM platform.goods_beyond n CROSS JOIN LATERAL north_star_internal.goods_beyond_left(n.company_id,ARRAY[n.note_id]) l
      WHERE (n.tenant_id,n.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND record IN (n.record_id,n.line_id,n.item_id) AND l.quantity>0)
    THEN RAISE EXCEPTION 'goodsOdd.stillOpen'; END IF;
  -- WORDS-PLAIN: whoever is clocked in on it clocks out first, whatever puts it away.
  PERFORM north_star_internal.require_clocks_stopped(entity,record_company,ARRAY[record]);
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_type,a.contact_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.contactAccount'; END IF;
  IF EXISTS (SELECT FROM platform.connection_links c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.connection'; END IF;
  IF EXISTS (SELECT FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record::text))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  -- PRICE-KIND-1: prices for this item or group, or for this customer on one of them.
  IF EXISTS (SELECT FROM platform.billing_rate_tables b WHERE (b.tenant_id,b.environment_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND b.selector->>'kind' IN ('record','item','group','customerItem','customerGroup','listGroup')
      AND record::text IN (b.selector->>'recordId',b.selector->>'itemId',b.selector->>'groupId',b.selector->>'customerId'))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets f WHERE (f.tenant_id,f.environment_id,f.entity_id,f.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL AND f.withdrawn_at IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;
DROP FUNCTION north_star_internal.require_record_archivable(text,uuid);
REVOKE ALL ON FUNCTION north_star_internal.require_record_archivable(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.require_record_archivable(text,uuid,uuid) TO north_star_module_runtime;
COMMENT ON FUNCTION north_star_internal.require_record_archivable(text,uuid,uuid) IS
  'After archive authorization the module runtime can check allocations and clocks on the record in its own company.';

-- A supplied line is checked when the draft lets it go.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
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
