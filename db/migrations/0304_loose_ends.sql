-- LOOSE-ENDS-271 (docs/execution/packets/LOOSE-ENDS-271.md).
--
-- 1. A merge of two customers asks only for clocked time that a button can still bill. Time that was
--    corrected or added after its record was approved waits for a new approval, as time that ended
--    after it does; at a last stage that never comes, so it stands in nobody's way.
-- 2. No clock starts on a record whose work is over, whether or not the owner chose stages.
--
-- No table, no grant. Two functions nobody may call directly are new.

-- Whether an entry counts as approved since then: it had ended, and nobody corrected or added it
-- since. The same seconds as `isApproved` in docgen-time.ts. Not known since when: it counts.
CREATE FUNCTION north_star_internal.time_approved(h platform.time_entry_heads,since timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT since IS NULL OR floor(extract(epoch FROM h.ended_at))<floor(extract(epoch FROM since))
    AND NOT EXISTS (SELECT FROM platform.time_entry_revisions v
      WHERE (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
        AND v.cause IN ('correct','add') AND floor(extract(epoch FROM v.recorded_at))>=floor(extract(epoch FROM since)))
$$;
REVOKE ALL ON FUNCTION north_star_internal.time_approved(platform.time_entry_heads,timestamptz) FROM PUBLIC;

-- 0303's body whole, asking time_approved. `since`: only time approved by then is billed.
-- CREATE OR REPLACE keeps the grants, here and below.
CREATE OR REPLACE FUNCTION north_star_internal.time_still_due(entity text,record uuid,party uuid,money text,since timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH lines AS MATERIALIZED (SELECT s.line_id,s.supply_key,s.counterparty_id,s.currency,s.sources->0 AS source
      FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND s.supplier='northstar.docgen:capability.generate'
        AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',entity,'recordId',record::text))
    ), billed AS (SELECT coalesce(l.source->>'corrects',l.line_id::text) AS base,l.*,
        (l.source->>'cents')::numeric-coalesce((SELECT sum((b.source->>'cents')::numeric) FROM lines b
          WHERE starts_with(b.supply_key,'["$timeback",') AND b.source->>'corrects'=l.line_id::text),0) AS stands
      FROM lines l WHERE starts_with(l.supply_key,'["$time",') AND l.source ? 'rate' AND l.source ? 'rounding' AND l.source ? 'cents'
    ), chains AS (SELECT base,sum(stands) AS stands,min(source->>'rate')::numeric AS rate,min(source->>'rounding') AS rounding
      FROM billed GROUP BY base HAVING bool_and(counterparty_id=party AND currency=money)
    ), entries AS (SELECT b.base,k.key::uuid AS entry,max((k.value->>'revision')::integer) AS revision
      FROM billed b CROSS JOIN LATERAL jsonb_each(b.source->'entries') k GROUP BY 1,2
    ), now AS (SELECT c.base,c.stands,c.rate,sum(CASE c.rounding WHEN 'exact' THEN t.seconds ELSE ceil(t.seconds/900)*900 END)*c.rate*100 AS owed,
        coalesce(bool_or(h.revision<>x.revision AND h.state<>'void' AND NOT north_star_internal.time_approved(h,since)),false) AS late
      FROM chains c JOIN entries x USING (base)
      LEFT JOIN platform.time_entry_heads h ON (h.tenant_id,h.environment_id,h.entry_id,h.entity_id,h.record_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),x.entry,entity,record)
      CROSS JOIN LATERAL (SELECT coalesce(extract(epoch FROM h.ended_at-h.started_at),0) AS seconds) t
      GROUP BY c.base,c.stands,c.rate
    ) SELECT EXISTS (SELECT FROM now CROSS JOIN LATERAL (SELECT div(owed,3600) AS whole,owed-div(owed,3600)*3600 AS rest) d
      WHERE NOT now.late AND d.whole+CASE WHEN d.rest*2>3600 OR (d.rest*2=3600 AND d.whole%2=1) THEN 1 ELSE 0 END>now.stands)
$$;

-- 0303's body whole, asking time_approved of time that no invoice holds.
CREATE OR REPLACE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid) RETURNS void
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
      -- does not show is unknown.
      UNION ALL SELECT n.e,n.r,5 FROM n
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
    ) SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held'])[h.rank]))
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
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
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
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;

-- The stage a record is in, read under a share lock, as 0303's time_stage_allows read it.
CREATE FUNCTION north_star_internal.time_stage_of(t uuid,e uuid,storage jsonb,rule jsonb,at_record uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE spec jsonb; col text; stage text; BEGIN
  SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=rule->>'entityId';
  SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'columns','[]'))
    WHERE value->>'canonicalFieldId'=rule->>'stateFieldId';
  IF col IS NULL THEN
    SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'derivedStateFields','[]'))
      WHERE value->>'fieldId'=rule->>'stateFieldId'; END IF;
  IF col IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
    col,spec->>'physicalTableName') INTO stage USING t,e,at_record;
  RETURN stage; END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_stage_of(uuid,uuid,jsonb,jsonb,uuid) FROM PUBLIC;

-- 0303's body with that read, and the stages at which the work is over.
CREATE OR REPLACE FUNCTION north_star_internal.time_stage_allows(
  t uuid,e uuid,storage jsonb,binding jsonb,link jsonb,record_key uuid,owner uuid
) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE rule jsonb; at_record uuid; stage text; BEGIN
  FOR rule IN SELECT value FROM jsonb_array_elements(coalesce(binding->'stages','[]')) LOOP
    IF rule->>'entityId'=binding->>'entityId' THEN at_record := record_key;
    ELSIF rule->>'entityId'=link->>'targetEntityId' THEN at_record := owner;
    -- A rule this function cannot ask is never passed over.
    ELSE RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    stage := north_star_internal.time_stage_of(t,e,storage,rule,at_record);
    IF stage IS NULL OR NOT rule->'stateIds' ? stage THEN RETURN false; END IF; END LOOP;
  -- LOOSE-ENDS-271: nor where the work on the record, or on the one whose line it is, is over. The
  -- caller reads those stages from the pinned release and names them in this transaction.
  FOR rule IN SELECT value FROM jsonb_array_elements(coalesce(nullif(current_setting('north_star.clock_over',true),'')::jsonb,'[]')) LOOP
    IF rule->>'entityId'=binding->>'entityId' THEN at_record := record_key;
    ELSIF rule->>'entityId'=link->>'targetEntityId' THEN at_record := owner;
    ELSE RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    IF rule->'stateIds' ? north_star_internal.time_stage_of(t,e,storage,rule,at_record) THEN RAISE EXCEPTION 'timeClock.recordOver'; END IF; END LOOP;
  RETURN true; END $$;
