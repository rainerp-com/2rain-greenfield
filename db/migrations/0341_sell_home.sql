-- SELL-HOME-1: the rule on an action that waits until nothing has the record, and the
-- slip its stock leaves by, stay closed in the real sign-in until their own review.
-- 1. staff_member_closed_part: 0340's text, its last, with two rows more.
-- 2. booking_move_open: 0265's text, its last; it also answers `outages`, the times the
--    booking engine has the record out of service. `open`, `named`, `booked` and `clocks` are
--    unchanged. It is read before the yes of such an action and refuses nothing.
-- No table, right, role or grant.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_move_open(r uuid, owner_entity text, owner_id uuid,
  state_field text, to_state text, cancelling boolean, actor uuid, company uuid, see jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; spec jsonb; relation jsonb; due jsonb := '[]'::jsonb;
  owners jsonb := '[]'::jsonb; open jsonb; named boolean; booked jsonb; clocks bigint; outages jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR r IS NULL OR owner_id IS NULL OR owner_entity IS NULL OR state_field IS NULL
    OR to_state IS NULL OR cancelling IS NULL OR actor IS NULL OR jsonb_typeof(see) IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  -- Trigger 2: the released roles 0196 says are due on this move. Called first
  -- on every read, so 0196's own READ COMMITTED guard (booking.releaseNeedsReadCommitted)
  -- is this read's guard too, for both triggers: one guard, not two.
  IF state_field <> '' OR cancelling THEN
    due := north_star_internal.booking_release_due(r, owner_entity, owner_id, state_field, to_state); END IF;
  -- Trigger 1: the record itself and each of its lines (one level of parentScopedChild).
  IF cancelling THEN
    owners := jsonb_build_array(jsonb_build_object('entityId', owner_entity, 'recordId', owner_id));
    storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
    FOR relation IN SELECT value FROM jsonb_array_elements(coalesce(storage->'relations', '[]'))
      WHERE value->>'targetEntityId' = owner_entity AND value->>'ownership' = 'parentScopedChild' LOOP
      SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
        WHERE value->>'entityId' = relation->>'sourceEntityId';
      IF spec IS NULL OR relation#>>'{relationColumn,physicalName}' IS NULL THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
      EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entityId'', $4::text, ''recordId'', record_id)), ''[]''::jsonb)
          FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3',
        spec->>'physicalTableName', relation#>>'{relationColumn,physicalName}')
        INTO open USING t, e, owner_id, relation->>'sourceEntityId';
      owners := owners || open; END LOOP; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('slotId', f.slot_id, 'entityId', o.entity_id, 'state', f.state)
           ORDER BY o.entity_id, f.slot_id, f.state, f.booking_id), '[]'::jsonb)
    INTO open
    FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
   WHERE (f.tenant_id, f.environment_id) = (t, e)
     AND f.parent_id IS NULL
     AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
     AND (f.state IN ('confirmed', 'inUse') OR (f.state = 'hold' AND f.deadline > north_star_internal.booking_now()))
     AND (EXISTS (SELECT FROM jsonb_array_elements(owners) w
                   WHERE w->>'entityId' = o.entity_id AND (w->>'recordId')::uuid = o.record_id)
          OR (o.entity_id = owner_entity AND o.record_id = owner_id
              AND EXISTS (SELECT FROM jsonb_array_elements(due) d WHERE d->>'slotId' = f.slot_id)));
  -- Named only when the person may see the bookings of every record type listed.
  named := NOT EXISTS (
    SELECT FROM jsonb_array_elements(open) b
     WHERE NOT EXISTS (
       SELECT FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles ro USING (tenant_id, environment_id, role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, actor)
          AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
          AND jsonb_typeof(see->(b->>'entityId')) = 'array'
          AND see->(b->>'entityId') ? g.permission_id));
  -- BOOKING-EDGES-1: the live bookings OF this record as the thing booked, in time order.
  -- A confirmed booking whose hours are over and was never handed over holds nothing.
  SELECT coalesce(jsonb_agg(jsonb_build_object('entityId', b.entity_id, 'recordId', b.record_id, 'state', b.state,
           'start', b.entered_interval->>'start', 'end', b.entered_interval->>'end',
           'from', lower(b.agreed_interval), 'until', upper(b.agreed_interval)) ORDER BY b.at, b.booking_id), '[]'::jsonb)
    INTO booked
    FROM (SELECT o.entity_id, o.record_id, f.state, f.entered_interval, f.agreed_interval, f.booking_id, lower(f.agreed_interval) AS at
            FROM platform.booking_resources d
            JOIN platform.booking_commitments f USING (tenant_id, environment_id, resource_key)
            JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
           WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (t, e, owner_entity, owner_id)
             AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
             AND (f.state = 'inUse' OR (f.state = 'confirmed' AND upper(f.occupied_interval) > north_star_internal.booking_now())
                  OR (f.state = 'hold' AND f.deadline > north_star_internal.booking_now()))
           ORDER BY lower(f.agreed_interval), f.booking_id LIMIT 20) b;
  -- GREEN-TAG-1: how many people are clocked in on this record now, in its own company.
  SELECT count(*) INTO clocks FROM platform.time_entry_heads h
   WHERE (h.tenant_id, h.environment_id, h.entity_id, h.record_id) = (t, e, owner_entity, owner_id)
     AND h.company_id IS NOT DISTINCT FROM company AND h.state = 'open';
  -- SELL-HOME-1: the times it is recorded as out of service, now or still to come.
  SELECT coalesce(jsonb_agg(jsonb_build_object('from', b.starts, 'until', b.ends) ORDER BY b.starts, b.booking_id), '[]'::jsonb)
    INTO outages
    FROM (SELECT lower(f.occupied_interval) AS starts, upper(f.occupied_interval) AS ends, f.booking_id
            FROM platform.booking_resources d
            JOIN platform.booking_commitments f USING (tenant_id, environment_id, resource_key)
           WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (t, e, owner_entity, owner_id)
             AND f.binding->>'operation' = 'recordOutage' AND f.state IN ('confirmed', 'inUse')
             AND upper(f.occupied_interval) > north_star_internal.booking_now()
           ORDER BY lower(f.occupied_interval), f.booking_id LIMIT 5) b;
  RETURN jsonb_build_object('open', open, 'named', named, 'booked', booked, 'clocks', clocks, 'outages', outages); END $$;
