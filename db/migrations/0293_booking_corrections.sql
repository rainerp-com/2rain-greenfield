-- HIRE-CORRECT-1: the time of a hand-over or a return is corrected, and one that did not
-- take place is taken back, also when the booked unit is stock.
--
-- The booking engine's own `correctActuals` (0059, 0062) does both, under the right it always
-- asked. Nothing is erased: use is revised, and stock gets transfers of its own beside the ones
-- that stand.
--   taken back   a hand-over: its use is void and the unit goes back at the moment it left; a
--                return: its use is open again and the unit goes out at the moment it came back.
--   another time the stretch between the two moments, and nothing else: the unit was out in it
--                (it left earlier, or came back later) or at home in it (left later, back
--                earlier). Two transfers, each at its own moment, on a leg of their own.
-- Where earlier corrections stand in between, there is one such pair for each stretch. So the
-- rule is one, and is asked at commit: what stock says of a unit under a booking is what the
-- booking says of its use, at every moment (booking_stock_true).
-- One transaction with the booking event (0221). The leg is the revision of the booking (0254);
-- the legs of its pairs are that revision and their number, below zero (-7001, -7002).
-- No table, permission, role, table grant or EXECUTE grant. A release without the choice calls
-- none of the new branches: every older grant, event and leg reads as it did.

-- Is this the event of a correction, or one of a booking whose stock was corrected before? Its
-- transfers then follow booking_stock_true and not the one moment of the event.
CREATE FUNCTION north_star_internal.booking_stock_corrected(h platform.booking_history) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (h.before_fact->>'state',h.after_fact->>'state') IN (('returned','inUse'),('inUse','confirmed'))
    OR ((h.before_fact->>'state',h.before_fact->>'resource_key') IS NOT DISTINCT FROM (h.after_fact->>'state',h.after_fact->>'resource_key')
      AND EXISTS (SELECT FROM platform.booking_use_revisions u WHERE (u.tenant_id,u.environment_id,u.booking_id,u.booking_revision)=
        (h.tenant_id,h.environment_id,h.booking_id,h.revision) AND u.evidence_kind='use' AND u.supersedes IS NOT NULL))
    OR EXISTS (SELECT FROM platform.booking_use_revisions u WHERE (u.tenant_id,u.environment_id,u.booking_id)=
      (h.tenant_id,h.environment_id,h.booking_id) AND u.evidence_kind='use' AND u.voided)
    OR EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(h.tenant_id,h.environment_id,h.booking_id::text)
      AND a.reviewed->'custody' ? 'corrects')
$$;

-- The transfers of a booking, unit by unit in the order stock counts them: after each, how often
-- the unit is out, and until when that stands.
CREATE FUNCTION north_star_internal.booking_stock_steps(t uuid,e uuid,b uuid)
RETURNS TABLE(entity_id text,record_id uuid,nth bigint,is_out boolean,at timestamptz,until timestamptz,depth bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.source_entity_id,a.source_record_id,row_number() OVER w,a.reviewed#>>'{custody,phase}'='out',m.effective_at,lead(m.effective_at) OVER w,
      sum(CASE a.reviewed#>>'{custody,phase}' WHEN 'out' THEN 1 ELSE -1 END) OVER w
    FROM platform.inventory_document_grants a CROSS JOIN LATERAL (SELECT f.effective_at,f.recorded_at FROM platform.inventory_movement_facts f
      WHERE (f.tenant_id,f.environment_id,f.company_id,f.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,a.transaction_id) LIMIT 1) m
    WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(t,e,b::text)
    WINDOW w AS (PARTITION BY a.source_entity_id,a.source_record_id ORDER BY m.effective_at,m.recorded_at,a.grant_id)
$$;

-- Does stock say of every unit of this booking what its use says? Moments are milliseconds, and a
-- stretch closes one before the transfer that stands at its end, so a single one is not looked at.
CREATE FUNCTION north_star_internal.booking_stock_true(t uuid,e uuid,b uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH step AS (SELECT * FROM north_star_internal.booking_stock_steps(t,e,b)),
    stretch AS (SELECT s.entity_id,s.record_id,s.at,coalesce(s.until,'infinity') AS until,s.depth FROM step s
      UNION ALL SELECT s.entity_id,s.record_id,'-infinity',s.at,0 FROM step s WHERE s.nth=1),
    used AS (SELECT DISTINCT ON (u.evidence_id) d.entity_id,d.record_id,u.voided,date_trunc('milliseconds',u.effective_start) AS since,
        coalesce(date_trunc('milliseconds',u.effective_end),'infinity') AS until
      FROM platform.booking_use_revisions u JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
      WHERE (u.tenant_id,u.environment_id,u.booking_id)=(t,e,b) AND u.evidence_kind='use' ORDER BY u.evidence_id,u.revision DESC)
  SELECT NOT EXISTS (SELECT FROM stretch s WHERE s.depth NOT IN (0,1)
    OR (s.depth=1 AND s.until>s.at+interval '1 millisecond' AND NOT EXISTS (SELECT FROM used u WHERE NOT u.voided
      AND (u.entity_id,u.record_id)=(s.entity_id,s.record_id) AND u.since<=s.at AND u.until>=s.until))
    OR (s.depth=0 AND EXISTS (SELECT FROM used u WHERE NOT u.voided AND (u.entity_id,u.record_id)=(s.entity_id,s.record_id)
      AND least(u.until,s.until)>greatest(u.since,s.at)+interval '1 millisecond')))
$$;

-- Is this consumed grant one half of a stretch that this event of its booking put right?
CREATE FUNCTION north_star_internal.booking_stock_corrects(a platform.inventory_document_grants,h platform.booking_history)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.consumed_at IS NOT NULL AND (a.tenant_id,a.environment_id)=(h.tenant_id,h.environment_id)
    AND (a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,corrects}',div(-(a.reviewed#>>'{custody,leg}')::numeric,1000))=(h.booking_id::text,'time',h.revision)
    AND EXISTS (SELECT FROM platform.booking_receipts b WHERE
      (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id) AND NOT b.system_expiry
      AND (b.request_key::text,b.actor_id,b.release_id)=(a.reviewed#>>'{custody,requestKey}',a.principal_id,a.release_id))
    AND EXISTS (SELECT FROM platform.booking_resources d JOIN platform.booking_owner_cursors o ON o.owner_key=h.owner_key
      WHERE d.resource_key=(h.after_fact->>'resource_key')::uuid AND h.after_fact->>'resource_key'=h.before_fact->>'resource_key'
      AND (d.entity_id,d.record_id,d.company_id,o.company_id)=(a.source_entity_id,a.source_record_id,a.company_id,a.company_id))
    AND north_star_internal.booking_stock_corrected(h)
    AND north_star_internal.booking_stock_link(a.tenant_id,a.environment_id,a.release_id,h.after_fact->>'slot_id')=a.operation_id
$$;

-- What a take-back opens again went out once: an `out` whose unit and places are those of the
-- transfer it repeats, whatever the unit says of itself by now.
CREATE FUNCTION north_star_internal.inventory_custody_repeats(a platform.inventory_document_grants) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.inventory_document_grants s WHERE s.consumed_at IS NOT NULL AND s.reviewed ? 'custody' AND s.grant_id<>a.grant_id
    AND (s.tenant_id,s.environment_id,s.company_id,s.source_entity_id,s.source_record_id,s.reviewed#>>'{custody,bookingId}')=
      (a.tenant_id,a.environment_id,a.company_id,a.source_entity_id,a.source_record_id,a.reviewed#>>'{custody,bookingId}')
    AND NOT s.reviewed->'custody' ? 'corrects' AND s.reviewed#>>'{custody,phase}'='out'
    AND s.reviewed#>'{lines,0}'=CASE WHEN a.reviewed#>>'{custody,phase}'='out' THEN a.reviewed#>'{lines,0}'
      ELSE a.reviewed#>'{lines,0}'||jsonb_build_object('fromLocationId',a.reviewed#>'{lines,0,toLocationId}','toLocationId',a.reviewed#>'{lines,0,fromLocationId}') END)
$$;

-- 0254 whole. A unit goes out on the leg of the event when its booking had one out before: by an
-- exchange, by a return taken back, or handed over again after its first hand-over was taken back.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_matches(a platform.inventory_document_grants,h platform.booking_history,phase text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.consumed_at IS NOT NULL AND (a.tenant_id,a.environment_id)=(h.tenant_id,h.environment_id)
    AND a.reviewed#>>'{custody,bookingId}'=h.booking_id::text AND a.reviewed#>>'{custody,phase}'=phase
    AND (phase='back' OR (a.reviewed#>>'{custody,leg}') IS NOT DISTINCT FROM CASE WHEN h.before_fact->>'state' IN ('inUse','returned')
      OR EXISTS (SELECT FROM platform.inventory_document_grants e WHERE e.consumed_at IS NOT NULL AND e.reviewed ? 'custody'
        AND (e.tenant_id,e.environment_id,e.reviewed#>>'{custody,bookingId}',e.reviewed#>>'{custody,phase}')=(h.tenant_id,h.environment_id,h.booking_id::text,'out')
        AND e.reviewed#>>'{custody,requestKey}' IS DISTINCT FROM a.reviewed#>>'{custody,requestKey}')
      THEN h.revision::text END)
    AND NOT a.reviewed->'custody' @> '{"corrects":"time"}'
    AND EXISTS (SELECT FROM platform.booking_receipts b WHERE
      (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id) AND NOT b.system_expiry
      AND (b.request_key::text,b.actor_id,b.release_id)=(a.reviewed#>>'{custody,requestKey}',a.principal_id,a.release_id))
    AND EXISTS (SELECT FROM platform.booking_resources d JOIN platform.booking_owner_cursors o ON o.owner_key=h.owner_key
      WHERE d.resource_key=(CASE WHEN phase='back' THEN h.before_fact ELSE h.after_fact END->>'resource_key')::uuid
      AND (d.entity_id,d.record_id,d.company_id,o.company_id)=(a.source_entity_id,a.source_record_id,a.company_id,a.company_id))
    AND (north_star_internal.booking_stock_corrected(h) OR CASE WHEN a.reviewed->>'effectiveAt' IS NOT NULL THEN (a.reviewed->>'effectiveAt')::timestamptz=h.effective_at
      ELSE (SELECT count(*)=2 AND bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at)) FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,a.transaction_id)) END)
    AND north_star_internal.booking_stock_link(a.tenant_id,a.environment_id,a.release_id,h.after_fact->>'slot_id')=a.operation_id
$$;
-- 0254 whole. After a correction, stock and use of the booking must say the same.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE same boolean:=(NEW.after_fact->>'resource_key') IS NOT DISTINCT FROM (NEW.before_fact->>'resource_key');
  was boolean:=(NEW.before_fact->>'state') IS NOT DISTINCT FROM 'inUse'; now_out boolean:=(NEW.after_fact->>'state') IS NOT DISTINCT FROM 'inUse';
  link text; key text; fixed boolean:=north_star_internal.booking_stock_corrected(NEW); BEGIN
  IF NOT fixed AND ((was AND now_out AND same) OR NOT (was OR now_out)) THEN RETURN NULL; END IF;
  SELECT north_star_internal.booking_stock_link(NEW.tenant_id,NEW.environment_id,b.release_id,NEW.after_fact->>'slot_id'),b.request_key::text
    INTO link,key FROM platform.booking_receipts b
    WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(NEW.tenant_id,NEW.environment_id,NEW.receipt_id);
  IF fixed THEN
    -- A unit that left before its role was linked to stock has none to correct.
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
        AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
        AND a.reviewed#>>'{custody,requestKey}' IS DISTINCT FROM key) THEN
      -- Handed over again, after its role was linked: that one needs its stock.
      IF NOT north_star_internal.booking_is_handover(NEW) THEN RETURN NULL; END IF;
      fixed:=false; END IF; END IF;
  IF fixed THEN
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT north_star_internal.booking_stock_true(NEW.tenant_id,NEW.environment_id,NEW.booking_id) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
    IF (was AND now_out AND same) OR NOT (was OR now_out) THEN RETURN NULL; END IF; END IF;
  -- A unit that left before its role was linked to stock has none to bring back.
  IF was AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
      AND north_star_internal.booking_stock_open(a,key)) THEN
    -- The unit left as stock and this release no longer links its role: say that,
    -- not "use Return", which is what the person did.
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'back')
      AND north_star_internal.booking_stock_matches(a,NEW,'back')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF; END IF;
  IF now_out AND link IS NOT NULL AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
    AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
      (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'out')
    AND north_star_internal.booking_stock_matches(a,NEW,'out')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
  RETURN NULL; END $$;
DROP TRIGGER booking_stock_paired ON platform.booking_history;
CREATE CONSTRAINT TRIGGER booking_stock_paired AFTER INSERT ON platform.booking_history
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW.before_fact->>'state' IN ('inUse','returned') OR NEW.after_fact->>'state'='inUse')
  EXECUTE FUNCTION north_star_internal.booking_stock_paired();

-- 0254 whole. The transfers of a corrected time, and the `out` of a return taken back, repeat a
-- transfer of this booking that stands.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_custody_movements(a platform.inventory_document_grants,plan jsonb,route jsonb,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE movement jsonb; cols jsonb; line jsonb:=a.reviewed#>'{lines,0}'; q numeric; matched bigint; stored bigint; BEGIN
  q:=(line->>'quantity')::numeric;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v6' OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
    OR a.reviewed ?| ARRAY['costDigest','figuresDigest','stockJournal','originalTransaction','originalRecord','effect'] OR a.book_plan IS NOT NULL
    OR jsonb_array_length(a.reviewed->'lines')<>1 OR jsonb_array_length(facts)<>2 OR q IS DISTINCT FROM 1
    OR (line->>'id')::uuid IS DISTINCT FROM a.source_record_id OR a.reviewed->>'lineEntity' IS DISTINCT FROM a.source_entity_id
    OR (a.reviewed#>>'{custody,phase}') IS NULL OR a.reviewed#>>'{custody,phase}' NOT IN ('out','back')
    OR (a.reviewed#>>'{custody,bookingId}') IS NULL OR line->>'fromLocationId' IS NULL OR line->>'toLocationId' IS NULL
    OR line->>'fromLocationId'=line->>'toLocationId'
    OR (a.reviewed->'custody' ? 'corrects' AND (a.reviewed#>>'{custody,corrects}' NOT IN ('time','return')
      OR (a.reviewed#>>'{custody,corrects}'='return' AND a.reviewed#>>'{custody,phase}'<>'out') OR a.reviewed->>'effectiveAt' IS NULL
      OR NOT a.reviewed->'custody' ? 'leg'
      OR (a.reviewed#>>'{custody,corrects}'='time')=((a.reviewed#>>'{custody,leg}')::numeric>0) OR NOT north_star_internal.inventory_custody_repeats(a)))
    OR (a.reviewed->'custody' ? 'leg' AND jsonb_typeof(a.reviewed#>'{custody,leg}') IS DISTINCT FROM 'number')
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE coalesce(x->>'cost_plan',x->>'basis_digest') IS NOT NULL
      OR x->>'reversal_of_movement_id' IS NOT NULL OR x->>'cost_object_record_id' IS NOT NULL)
    THEN RETURN false; END IF;
  IF a.reviewed#>>'{custody,phase}'='back' AND NOT a.reviewed->'custody' ? 'corrects' AND (SELECT count(*) FROM platform.inventory_document_grants sent
      JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE sent.consumed_at IS NOT NULL AND sent.reviewed ? 'custody'
        AND (sent.tenant_id,sent.environment_id,sent.reviewed#>>'{custody,bookingId}',sent.reviewed#>>'{custody,phase}')=
          (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}','out')
        AND (sent.reviewed#>>'{custody,leg}') IS NOT DISTINCT FROM (a.reviewed#>>'{custody,leg}')
        AND (sent.company_id,sent.source_entity_id,sent.source_record_id)=(a.company_id,a.source_entity_id,a.source_record_id)
        AND (m.item_id::text,m.base_unit_id,abs(m.quantity_delta))=(line->>'itemId',line->>'unitId',q)
        AND m.location_id::text=CASE m.effect WHEN 'transferIn' THEN line->>'fromLocationId' WHEN 'transferOut' THEN line->>'toLocationId' END)<>2
    THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  EXECUTE format('SELECT count(DISTINCT m.record_id) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,source_line_id uuid,source_line_entity_id text,item_id uuid,location_id uuid,
      base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz,business_day date)
      ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN (VALUES (''1:out'',$2->>''fromLocationId'',-$3),(''1:in'',$2->>''toLocationId'',$3)) side(line,location,delta)
      ON m.%I::text=side.line
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($4,$5,$6) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$7 AND m.%I=$8 AND m.%I=$9
      AND (m.%I::text,m.%I::text,m.%I,m.%I)=($2->>''itemId'',side.location,$2->>''unitId'',side.delta)
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.quantity_delta)=($2->>''itemId'',side.location,$2->>''unitId'',side.delta)
      AND x.source_line_id=$10 AND x.source_line_entity_id=$11
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND x.effective_at=coalesce($12,x.recorded_at)',
    movement->>'physicalTableName',cols->>'sourceLine',cols->>'sourceType',cols->>'sourceId',cols->>'sourceRevision',cols->>'postingRole',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}')
    INTO matched USING facts,line,q,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,
      plan#>>'{documentStock,members,movement,transfer}',a.source_record_id,a.source_entity_id,(a.reviewed->>'effectiveAt')::timestamptz;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched=2 AND stored=2; END $$;
-- 0258 whole: the event of a transfer may be a correction.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_document_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.semantic_operation_receipts s
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
    WHERE (s.tenant_id,s.environment_id,s.invocation_id,s.action_id,s.principal_id,s.release_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.invocation_id,NEW.operation_id,NEW.principal_id,NEW.release_id)
    AND s.input_digest_version=7 AND s.mutation_result->>'transactionId'=NEW.transaction_id::text
    AND i.action_id=NEW.operation_id AND i.outcome='SUCCEEDED' AND i.execution_principal_id=NEW.principal_id
    AND i.channel=NEW.channel AND NEW.human_id=coalesce(i.approving_human_id,
      CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
    AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+CASE WHEN NEW.reviewed ?| ARRAY['custody','merge'] THEN 0 ELSE 1 END
    AND CASE WHEN NEW.reviewed->'merge' ? 'carry' THEN true
      WHEN NEW.reviewed ? 'merge' THEN EXISTS (SELECT FROM platform.trust_business_change_documents z WHERE
        (z.tenant_id,z.environment_id,z.record_type,z.record_id,z.revision,z.writer_xid)=
          (NEW.tenant_id,NEW.environment_id,NEW.source_entity_id,NEW.source_record_id::text,NEW.source_revision+1,pg_current_xact_id())
        AND z.changes @> jsonb_build_array(
          jsonb_build_object('fieldId','mergedInto','newState',jsonb_build_object('value',NEW.reviewed#>>'{merge,into}')),
          jsonb_build_object('fieldId','mergedStock','newState',jsonb_build_object('value',NEW.transaction_id::text))))
      WHEN NEW.reviewed ? 'custody' THEN EXISTS (SELECT FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(NEW.tenant_id,NEW.environment_id,(NEW.reviewed#>>'{custody,bookingId}')::uuid)
        AND CASE WHEN NEW.reviewed->'custody' @> '{"corrects":"time"}' THEN north_star_internal.booking_stock_corrects(NEW,h)
          ELSE CASE WHEN NEW.reviewed#>>'{custody,phase}'='out' THEN h.after_fact ELSE h.before_fact END->>'state'='inUse'
            AND (h.after_fact->>'state',h.after_fact->>'resource_key') IS DISTINCT FROM (h.before_fact->>'state',h.before_fact->>'resource_key')
            AND (h.before_fact->>'state'='returned')=(coalesce(NEW.reviewed#>>'{custody,corrects}','')='return')
            AND north_star_internal.booking_stock_matches(NEW,h,NEW.reviewed#>>'{custody,phase}') END)
      ELSE EXISTS (SELECT FROM platform.record_creation_occurrences o JOIN platform.record_creation_batches b
      USING (tenant_id,environment_id,writer_xid,request_id,action_id) WHERE
      (o.tenant_id,o.environment_id,o.company_id,o.action_id,o.record_type,o.record_id,o.kind,b.outbox_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.operation_id,NEW.source_entity_id,NEW.source_record_id,'transitioned',s.outbox_id)) END
    AND jsonb_array_length(s.mutation_result->'movements')>0
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(s.mutation_result->'movements') v WHERE NOT EXISTS
      (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.movement_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id,(v->>'movementId')::uuid))))
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  RETURN NULL; END $function$;
-- 0258 whole: what repeats a transfer that stands was asked above, not of the unit as it is now.
CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid, inv uuid, tx uuid, facts jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET book_plan=facts#>>'{0,cost_plan}', consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(inventory_document_grants.tenant_id,inventory_document_grants.environment_id,inventory_document_grants.release_id,inventory_document_grants.fence))
    AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE (x->>'basis_digest') IS DISTINCT FROM (a.reviewed->>'costDigest'))
    OR north_star_internal.inventory_reviewed_movements(a,tx,facts) IS NOT TRUE THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF a.reviewed ? 'merge' THEN IF NOT north_star_internal.inventory_merge_whole(a) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF; END IF;
  -- Its own IF: only a hand-over has a phase, and NULL AND x still asks x.
  IF a.reviewed#>>'{custody,phase}'='out' AND NOT a.reviewed->'custody' ? 'corrects' THEN IF NOT north_star_internal.inventory_custody_declared(a) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF; END IF;
  IF a.book_plan IS NOT NULL AND EXISTS (SELECT FROM jsonb_to_recordset(facts) x(item_id uuid,effective_at timestamptz,
      recorded_at timestamptz,source_line_id uuid,movement_id uuid) JOIN platform.inventory_movement_facts m ON
      (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(a.tenant_id,a.environment_id,a.company_id,x.item_id) AND m.basis_digest IS NOT NULL
      WHERE (m.effective_at,m.recorded_at,m.transaction_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'merge' THEN 'mergeIn' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'inventory.documentCostOrder'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,coverage_reason,unvalued_quantity_delta)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,
    CASE WHEN a.reviewed ? 'merge' THEN CASE WHEN x.quantity_delta<0 THEN 'mergeOut' ELSE 'mergeIn' END
      WHEN a.reviewed ? 'custody' THEN CASE WHEN x.quantity_delta<0 THEN 'transferOut' ELSE 'transferIn' END
      WHEN a.reviewed->>'effect'='receive' THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,
    CASE WHEN a.book_plan IS NULL THEN 'quantityOnly' ELSE cost->>'disposition' END,x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id,
    a.reviewed->>'costDigest',cost->>'coverageReason',cost->'unvaluedQuantityDelta'
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    CROSS JOIN LATERAL (SELECT a.book_plan::jsonb->x.source_line_id::text AS cost) plan
    WHERE a.reviewed ?| ARRAY['custody','merge'] OR (x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL);
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
    minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,c.currency,c."minorScale",c."minorDelta",
      c."coveredQuantityDelta",c."unitCost",c."valueDelta" FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_id uuid)
      CROSS JOIN LATERAL jsonb_to_recordset(a.book_plan::jsonb->x.source_line_id::text->'components')
        c(currency text,"minorScale" smallint,"minorDelta" numeric,"coveredQuantityDelta" jsonb,"unitCost" jsonb,"valueDelta" jsonb);
  PERFORM north_star_internal.stock_book_document(a); END $function$;
-- Down time that ended because its use did: by the return itself, by a later time of it, or entered
-- after it until that very moment. Down time somebody ended before the return is not.
CREATE FUNCTION north_star_internal.booking_ended_with_use(p platform.booking_use_revisions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.booking_use_revisions u WHERE (u.tenant_id,u.environment_id,u.booking_id)=
      (p.tenant_id,p.environment_id,p.booking_id) AND u.booking_revision<=p.booking_revision AND u.evidence_kind='use'
      AND NOT u.voided AND u.effective_end=p.effective_end)
$$;
-- A stop of the charge that a return, or an earlier time of it, took off: it was back before it began.
CREATE FUNCTION north_star_internal.booking_stop_passed(p platform.booking_use_revisions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.voided AND p.evidence_kind='pause' AND p.reason='operatorRequested' AND EXISTS (SELECT FROM platform.booking_use_revisions u
    WHERE (u.tenant_id,u.environment_id,u.booking_id,u.booking_revision)=(p.tenant_id,p.environment_id,p.booking_id,p.booking_revision)
      AND u.evidence_kind='use' AND NOT u.voided AND u.effective_end<=p.effective_start)
$$;

-- 0282 whole. `correctActuals` also takes back the last hand-over or return of a unit, a return is
-- measured from when it came back, and down time that a return ended moves with it.
CREATE OR REPLACE FUNCTION north_star_internal.booking_fulfil(previous platform.booking_commitments,d platform.booking_resources,
  dest platform.booking_resources,command text,input jsonb,binding jsonb,decision timestamptz,effective timestamptz)
RETURNS platform.booking_commitments LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  f platform.booking_commitments:=previous;
  ev platform.booking_use_revisions; prev_ev platform.booking_use_revisions; matched platform.booking_use_revisions;
  amount numeric; end_at timestamptz; reason text:=input->>'reason';
  actual_day_limit integer:=(binding->>'maxCorrectionAgeDays')::integer;
  zone_name text:=f.calendar->>'zone'; closing platform.booking_history;
  -- PAUSE-RENT-1: what this operation records, and nothing else.
  why text:=CASE binding->>'records' WHEN 'pauses' THEN 'serviceInterrupted' WHEN 'chargeStops' THEN 'operatorRequested' END; BEGIN
  f.revision:=f.revision+1;
  IF command IN ('start','return','pause','resume') AND f.fulfilment_mode<>'tracked' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
  -- PAUSE-RENT-1: a pause that is over may be entered after the return too.
  IF command IN ('return','pause','resume') AND f.state<>'inUse'
    AND NOT (command='pause' AND f.state='returned' AND input->>'until' IS NOT NULL) THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
  CASE command
  WHEN 'start' THEN
    IF f.state NOT IN ('confirmed','noShow') OR NOT (f.agreed_interval @> effective) THEN RAISE EXCEPTION 'booking.invalidStart'; END IF;
    f.state:='inUse'; f.out_quantity:=f.quantity;
    PERFORM north_star_internal.booking_check_handover(d,f,decision,false);
    IF previous.state='noShow' AND NOT EXISTS (SELECT FROM platform.booking_history h WHERE h.booking_id=f.booking_id AND
      h.revision=previous.revision AND h.operation='markNoShow') THEN RAISE EXCEPTION 'booking.closed'; END IF;
    PERFORM north_star_internal.booking_check_use(previous,d,NULL,effective,decision,f.out_quantity);
    IF previous.state='noShow' THEN
      SELECT * INTO STRICT ev FROM north_star_internal.booking_current_evidence(previous) attendance
        WHERE attendance.evidence_kind='attendance' AND attendance.reason='noShow' AND NOT attendance.voided;
      ev.voided:=true;
      PERFORM north_star_internal.booking_write_evidence(f,ev,decision); END IF;
    PERFORM north_star_internal.booking_open_use(f,effective,decision);
  WHEN 'return' THEN
    amount:=CASE WHEN input ? 'returnedQuantity' THEN (input->>'returnedQuantity')::numeric ELSE f.out_quantity END;
    IF amount IS NULL OR amount<=0 OR amount>f.out_quantity OR trunc(amount,d.quantity_scale)<>amount THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
    PERFORM north_star_internal.booking_close_evidence(f,ARRAY['use','assignment'],effective,decision);
    IF amount=f.out_quantity THEN
      -- PAUSE-RENT-1: back before a planned stop began, there is nothing to stop.
      FOR ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE p.evidence_kind='pause'
        AND p.reason='operatorRequested' AND p.effective_end IS NULL AND NOT p.voided AND p.effective_start>effective LOOP
        ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,ev,decision); END LOOP;
      PERFORM north_star_internal.booking_close_evidence(f,ARRAY['pause'],effective,decision);
      f.state:='returned'; f.out_quantity:=NULL;
      IF decision>lower(f.occupied_interval) AND decision<upper(f.occupied_interval) THEN
        f.occupied_interval:=tstzrange(lower(f.occupied_interval),decision,'[)'); END IF;
    ELSE
      f.out_quantity:=f.out_quantity-amount;
      PERFORM north_star_internal.booking_check_use(f,d,NULL,effective,decision,f.out_quantity);
      PERFORM north_star_internal.booking_open_use(f,effective,decision); END IF;
  WHEN 'swap' THEN
    IF f.kind<>'unit' OR f.state NOT IN ('hold','confirmed','inUse') OR dest.resource_key IS NULL OR dest.resource_key=d.resource_key
      THEN RAISE EXCEPTION 'booking.invalidSwap'; END IF;
    f.requested_resource_key:=coalesce(f.requested_resource_key,d.resource_key);
    f.resource_key:=dest.resource_key; f.assigned_unit_key:=dest.resource_key;
    IF decision>lower(f.occupied_interval) AND decision<upper(f.occupied_interval) THEN
      f.occupied_interval:=tstzrange(decision,upper(f.occupied_interval),'[)'); END IF;
    IF f.state='inUse' THEN
      PERFORM north_star_internal.booking_close_evidence(f,ARRAY['use','assignment'],effective,decision);
      -- PAUSE-RENT-1: the one that did not work leaves, so its pause may end here.
      IF input->'endPause' IS NOT DISTINCT FROM 'true'::jsonb THEN
        PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',effective,decision); END IF;
      PERFORM north_star_internal.booking_check_handover(dest,f,decision,false);
      PERFORM north_star_internal.booking_check_use(f,dest,NULL,effective,decision,f.out_quantity);
      PERFORM north_star_internal.booking_open_use(f,effective,decision); END IF;
  WHEN 'pause','resume' THEN
    SELECT * INTO ev FROM north_star_internal.booking_current_evidence(f) WHERE evidence_kind='pause' AND effective_end IS NULL AND NOT voided
      AND (why IS NULL OR booking_current_evidence.reason=why);
    IF command='pause' AND why IS NOT NULL AND input->>'pauseReason' IS DISTINCT FROM why THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
    IF command='pause' AND why='operatorRequested' THEN
      IF input->>'until' IS NOT NULL OR (ev.evidence_id IS NOT NULL AND ev.effective_start<=decision) THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      -- One still to come is moved: the old day is taken back with the new one.
      IF ev.evidence_id IS NOT NULL THEN
        ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,ev,decision); ev:=NULL; END IF;
      ev.evidence_kind:='pause'; ev.reason:=why; ev.effective_start:=effective;
      IF effective<=decision THEN PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',effective,decision); END IF;
    ELSIF command='resume' AND why='operatorRequested' THEN
      IF ev.evidence_id IS NULL THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      IF ev.effective_start>decision THEN ev.voided:=true;
      ELSE
        IF effective<ev.effective_start THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
        IF north_star_internal.booking_time_invoiced(f,effective) THEN RAISE EXCEPTION 'booking.stopInvoiced'; END IF;
        -- One that was down when the charge stopped is in use again.
        PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',ev.effective_start,decision);
        ev.effective_end:=effective; END IF;
    ELSIF command='pause' AND input->>'until' IS NOT NULL THEN
      -- PAUSE-RENT-1: with its end, beside whatever is recorded; the timeline
      -- check below refuses one that meets another or leaves the time out.
      IF input->>'pauseReason' IS NULL OR input->>'pauseReason' NOT IN ('operatorRequested','serviceInterrupted')
        THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      ev:=NULL; ev.evidence_kind:='pause'; ev.reason:=input->>'pauseReason'; ev.effective_start:=effective;
      ev.effective_end:=north_star_internal.booking_effective_instant(input->>'until',decision,zone_name,CASE WHEN binding->>'records' IS NOT DISTINCT FROM 'pauses'
        THEN actual_day_limit ELSE (f.binding->>'maxBackdateDays')::integer END,reason);
      IF ev.effective_end<=ev.effective_start THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
    ELSIF command='pause' THEN
      IF FOUND OR input->>'pauseReason' IS NULL OR input->>'pauseReason' NOT IN ('operatorRequested','serviceInterrupted')
        THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      ev.evidence_kind:='pause'; ev.reason:=input->>'pauseReason'; ev.effective_start:=effective;
    ELSE
      IF NOT FOUND OR effective<ev.effective_start THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      ev.effective_end:=effective; END IF;
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision);
  WHEN 'noShow' THEN
    IF f.state<>'confirmed' OR decision<lower(f.agreed_interval) THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
    f.state:='noShow'; ev.evidence_kind:='attendance'; ev.reason:='noShow'; ev.effective_start:=decision; ev.effective_end:=decision;
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision);
  WHEN 'changeQuantity' THEN
    amount:=(input->>'quantity')::numeric;
    IF f.state NOT IN ('hold','confirmed') OR f.kind NOT IN ('pool','class') THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
    IF amount IS NULL OR amount<=0 OR amount>='Infinity' OR trunc(amount,d.quantity_scale)<>amount THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
    IF f.kind='class' THEN
      SELECT least(f.short_places,amount-count(*)) INTO f.short_places FROM platform.booking_commitments p
        WHERE p.parent_id=f.booking_id AND p.state<>'cancelled'; END IF;
    f.quantity:=amount;
  WHEN 'correctActuals' THEN
    IF nullif(trim(reason),'') IS NULL OR actual_day_limit IS NULL THEN RAISE EXCEPTION 'booking.correctionReasonRequired'; END IF;
    SELECT * INTO ev FROM north_star_internal.booking_current_evidence(f) WHERE evidence_id=(input->>'evidenceId')::uuid;
    IF NOT FOUND OR ev.voided OR ev.revision IS DISTINCT FROM (input->>'evidenceRevision')::integer THEN RAISE EXCEPTION 'booking.staleEvidence'; END IF;
    prev_ev:=ev;
    -- A return is as old as the return, not as the hand-over before it.
    IF (decision AT TIME ZONE zone_name)::date-(CASE WHEN ev.evidence_kind IN ('use','assignment') AND NOT input ? 'start'
        AND (input ? 'end' OR input ? 'takeBack') THEN coalesce(ev.effective_end,ev.effective_start) ELSE ev.effective_start END AT TIME ZONE zone_name)::date>actual_day_limit THEN RAISE EXCEPTION 'booking.effectiveTimeOutsideBound'; END IF;
    IF input ? 'takeBack' THEN
      -- The last thing that happened to this unit's use, and nothing before it.
      IF input->'takeBack'<>'true'::jsonb OR input ?| ARRAY['start','end','void','outcome'] OR ev.evidence_kind<>'use' OR f.kind<>'unit'
        OR f.group_id IS NOT NULL OR dest.resource_key IS DISTINCT FROM f.resource_key OR ev.resource_key IS DISTINCT FROM f.resource_key
        THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
      SELECT * INTO STRICT matched FROM north_star_internal.booking_current_evidence(f) WHERE evidence_kind='assignment' AND resource_key=ev.resource_key
        AND effective_start=ev.effective_start AND effective_end IS NOT DISTINCT FROM ev.effective_end AND NOT voided;
      IF f.state='inUse' AND ev.effective_end IS NULL THEN
        -- Taken over from before the records here begin: it never was a confirmed booking.
        IF NOT EXISTS (SELECT FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND north_star_internal.booking_is_handover(h)) THEN RAISE EXCEPTION 'booking.correctionBeforeRecord'; END IF;
        IF EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) u
          WHERE u.evidence_kind='use' AND NOT u.voided AND u.evidence_id<>ev.evidence_id) THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
        ev.voided:=true; matched.voided:=true; f.state:='confirmed'; f.out_quantity:=NULL;
        -- Down time of a use that never was is no down time.
        FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) WHERE evidence_kind='pause' AND NOT voided LOOP
          prev_ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
      ELSIF f.state='returned' AND ev.effective_end IS NOT NULL THEN
        SELECT * INTO STRICT closing FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND north_star_internal.booking_is_return(h) ORDER BY h.revision DESC LIMIT 1;
        IF EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided AND u.effective_start>ev.effective_start)
          THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
        f.state:='inUse'; f.out_quantity:=f.quantity;
        f.occupied_interval:=(closing.before_fact->>'occupied_interval')::platform.booking_interval;
        PERFORM north_star_internal.booking_check_handover(d,f,decision,false);
        PERFORM north_star_internal.booking_check_use(f,d,ev.evidence_id,ev.effective_end,decision,f.out_quantity);
        -- Down time the return ended goes on: it was not ended by anybody.
        FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE evidence_kind='pause' AND NOT voided
          AND effective_end=ev.effective_end AND north_star_internal.booking_ended_with_use(p) LOOP
          prev_ev.effective_end:=NULL; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
        -- A stop planned for later, which that return took off, is planned again.
        FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE north_star_internal.booking_stop_passed(p) LOOP
          prev_ev.voided:=false; prev_ev.effective_end:=NULL; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
        ev.effective_end:=NULL; matched.effective_end:=NULL;
      ELSE RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
      PERFORM north_star_internal.booking_write_evidence(f,matched,decision);
    ELSE
    IF input ? 'start' THEN
      IF input->>'start' IS NULL THEN RAISE EXCEPTION 'booking.invalidEffectiveTime'; END IF;
      ev.effective_start:=north_star_internal.booking_effective_instant(input->>'start',decision,zone_name,actual_day_limit,reason); END IF;
    IF input ? 'end' THEN
      ev.effective_end:=CASE WHEN input->>'end' IS NOT NULL THEN
        north_star_internal.booking_effective_instant(input->>'end',decision,zone_name,actual_day_limit,reason) END; END IF;
    IF ev.effective_end<ev.effective_start OR ((prev_ev.effective_end IS NULL)<>(ev.effective_end IS NULL))
      THEN RAISE EXCEPTION 'booking.inconsistentTimeline'; END IF;
    -- PAUSE-RENT-1: an operation that corrects pauses only takes one back, also
    -- one that still goes on, and touches nothing else.
    IF binding->>'records' IS NOT DISTINCT FROM 'pauses' AND (ev.evidence_kind<>'pause' OR NOT input ? 'void'
      OR ev.reason<>'serviceInterrupted'
      OR input ?| ARRAY['start','end','outcome']) THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    IF input ? 'void' THEN
      IF ev.evidence_kind<>'pause' OR (ev.effective_end IS NULL AND binding->>'records' IS DISTINCT FROM 'pauses') OR input->'void'<>'true'::jsonb THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
      ev.voided:=true; END IF;
    IF input ? 'outcome' THEN
      IF ev.evidence_kind<>'attendance' OR input->>'outcome' NOT IN ('completed','noShow') THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
      ev.reason:=input->>'outcome';
      IF f.state IN ('completed','noShow') THEN f.state:=ev.reason; END IF; END IF;
    IF ev IS NOT DISTINCT FROM prev_ev THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    IF ev.evidence_kind='use' AND ev.effective_end<>prev_ev.effective_end THEN
      FOR matched IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE evidence_kind='pause' AND NOT voided
        AND effective_end=prev_ev.effective_end AND north_star_internal.booking_ended_with_use(p) LOOP
        IF ev.effective_end<=matched.effective_start AND matched.reason='operatorRequested' THEN matched.voided:=true;
        ELSIF ev.effective_end<matched.effective_start THEN RAISE EXCEPTION 'booking.inconsistentTimeline';
        ELSE matched.effective_end:=ev.effective_end; END IF;
        PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END LOOP;
      -- And one that the earlier time had taken off counts again, until it came back.
      FOR matched IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE north_star_internal.booking_stop_passed(p)
        AND p.booking_revision<f.revision AND p.effective_start<ev.effective_end LOOP
        matched.voided:=false; matched.effective_end:=ev.effective_end; PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END LOOP; END IF;
    IF ev.evidence_kind IN ('assignment','use') THEN
      IF dest.resource_key IS DISTINCT FROM ev.resource_key THEN RAISE EXCEPTION 'booking.staleEvidence'; END IF;
      IF f.kind='unit' THEN
        SELECT * INTO STRICT matched FROM north_star_internal.booking_current_evidence(f) WHERE
          evidence_kind=CASE WHEN ev.evidence_kind='use' THEN 'assignment' ELSE 'use' END AND resource_key=ev.resource_key
          AND effective_start=prev_ev.effective_start AND effective_end IS NOT DISTINCT FROM prev_ev.effective_end AND NOT voided;
        matched.effective_start:=ev.effective_start; matched.effective_end:=ev.effective_end;
        PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END IF;
      PERFORM north_star_internal.booking_check_use(f,dest,CASE WHEN ev.evidence_kind='use' THEN ev.evidence_id ELSE matched.evidence_id END,
        ev.effective_start,coalesce(ev.effective_end,decision),coalesce(ev.quantity,matched.quantity)); END IF; END IF;
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision);
  ELSE RAISE EXCEPTION 'booking.unsupportedBinding'; END CASE;
  IF EXISTS (WITH evidence AS (SELECT * FROM north_star_internal.booking_current_evidence(f) WHERE NOT voided)
    SELECT FROM evidence a JOIN evidence b ON a.evidence_id<b.evidence_id AND a.evidence_kind=b.evidence_kind
      AND a.evidence_kind IN ('pause','use','assignment')
      -- PAUSE-RENT-1: one that is down when the charge stops: a charge takes their time off once.
      AND (a.evidence_kind<>'pause' OR a.reason=b.reason) AND tstzrange(a.effective_start,a.effective_end,'[)') && tstzrange(b.effective_start,b.effective_end,'[)')
    UNION ALL SELECT FROM evidence p WHERE p.evidence_kind='pause' AND NOT coalesce(
      (SELECT range_agg(tstzrange(u.effective_start,u.effective_end,'[)')) @> tstzrange(p.effective_start,p.effective_end,'[)')
       FROM evidence u WHERE u.evidence_kind='use'),false))
    THEN RAISE EXCEPTION 'booking.inconsistentTimeline'; END IF;
  UPDATE platform.booking_commitments SET
    (state,revision,quantity,out_quantity,resource_key,requested_resource_key,assigned_unit_key,occupied_interval,short_places)=
    (f.state,f.revision,f.quantity,f.out_quantity,f.resource_key,f.requested_resource_key,f.assigned_unit_key,f.occupied_interval,f.short_places)
    WHERE (tenant_id,environment_id,booking_id)=(f.tenant_id,f.environment_id,f.booking_id);
  IF NOT EXISTS (SELECT FROM platform.booking_commitments saved WHERE saved IS NOT DISTINCT FROM f)
    THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
  RETURN f; END $$;
-- 0292 whole: a role that moves stock may correct its use when its correction moves stock too.
CREATE OR REPLACE FUNCTION north_star_internal.booking_apply(r uuid, expected_fence bigint, action text, key uuid, input jsonb, actor jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; released_binding jsonb; storage jsonb; command text; calendar jsonb;
  target uuid := (input->>'resourceId')::uuid; owner_id uuid := (input->>'recordId')::uuid;
  target_company uuid; owner_company uuid; diary platform.booking_resources; owner_row platform.booking_owner_cursors;
  prior_receipt platform.booking_receipts; prior_fact platform.booking_commitments; fact platform.booking_commitments;
  decision timestamptz; amount numeric; term record; capacity platform.booking_pool_capacity;
  receipt uuid := gen_random_uuid(); result jsonb; expected_rev integer := (input->>'expectedRevision')::integer;
  latest integer; policy_version text; owner_table text; owner_revision bigint; approval platform.booking_approval_grants;
  dest platform.booking_resources; keys uuid[]; endpoint_keys uuid[]; imported_target uuid; locked_diary platform.booking_resources; effective timestamptz;
  classes uuid[]; blocked_units uuid[]; named_keys uuid[]; class_focus tstzrange; class_before jsonb; places integer; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'booking.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=action AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  released_binding := op->'booking'; command := released_binding->>'operation';
  IF released_binding->>'bindingVersion' IN ('booking.kit/v1','booking.exactSet/v1') THEN
    IF (command<>'hold' OR released_binding->>'bindingVersion'='booking.exactSet/v1') AND op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_kit(t,e,r,expected_fence,op,key,input,actor); END IF;
  -- G19: assignment, release, membership and outage commands on a class.
  IF released_binding->>'bindingVersion'='booking.class/v1' THEN
    IF op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_class(t,e,r,expected_fence,op,key,input,actor); END IF;
  IF released_binding->>'kind' IS NULL OR released_binding->>'kind' NOT IN ('pool','unit','class') OR command IS NULL OR
    (CASE released_binding->>'bindingVersion'
      WHEN 'booking.commitment/v1' THEN command NOT IN ('hold','confirm','cancel','changeInterval','setCapacity')
      WHEN 'booking.fulfilment/v1' THEN command NOT IN ('start','return','pause','resume','changeQuantity','noShow','swap','correctActuals','recordExisting')
      ELSE true END) OR (command<>'hold' AND op->>'confirmation' IS DISTINCT FROM 'humanRequired')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  IF command IN ('swap','changeQuantity','correctActuals','recordExisting')
    AND north_star_internal.booking_stock_link(t,e,r,released_binding->>'slotId') IS NOT NULL
    AND NOT (command IN ('swap','correctActuals') AND released_binding ? 'stock')
    -- PAUSE-RENT-1: taking a pause back changes neither who has the unit nor when.
    AND NOT (command='correctActuals' AND released_binding->>'records' IS NOT DISTINCT FROM 'pauses') THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  -- Discovery reads identities only. Recheck the endpoints, including parents, under locks below.
  IF command NOT IN ('hold','setCapacity','recordExisting') THEN
    SELECT d.record_id INTO STRICT target FROM platform.booking_commitments f
      JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid)
        AND o.record_id=owner_id AND o.entity_id=released_binding->>'ownerEntity' AND f.slot_id=released_binding->>'slotId'
        AND d.entity_id=released_binding->>'resourceEntity'; END IF;
  IF command='recordExisting' THEN
    IF jsonb_typeof(input->'actuals') IS DISTINCT FROM 'array' OR jsonb_array_length(input->'actuals')>128 THEN RAISE EXCEPTION 'booking.invalidImport'; END IF;
    FOR imported_target IN SELECT target UNION SELECT (value->>'resourceId')::uuid FROM jsonb_array_elements(input->'actuals')
      WHERE value ? 'resourceId' ORDER BY 1 LOOP
      locked_diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,imported_target);
      keys:=array_append(keys,locked_diary.resource_key); END LOOP; END IF;
  diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,target);
  IF command='swap' THEN
    dest:=north_star_internal.booking_register_resource(t,e,storage,released_binding,(input->>'replacementResourceId')::uuid);
  ELSIF command='correctActuals' THEN
    SELECT d.* INTO dest FROM platform.booking_use_revisions u JOIN platform.booking_resources d ON d.resource_key=u.resource_key
      WHERE (u.tenant_id,u.environment_id,u.booking_id,u.evidence_id,u.revision)=
        (t,e,(input->>'bookingId')::uuid,(input->>'evidenceId')::uuid,(input->>'evidenceRevision')::integer); END IF;
  keys:=array_remove(keys||ARRAY[diary.resource_key,dest.resource_key],NULL);
  endpoint_keys:=keys; keys:=north_star_internal.booking_lock_diaries(keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  -- The locked class diary stabilizes its named pins. Lock their module rows
  -- together with the existing endpoints in one canonical order.
  named_keys:=endpoint_keys;
  IF diary.kind='class' AND command IN ('confirm','changeInterval','start') THEN
    named_keys:=named_keys||ARRAY(SELECT p.resource_key FROM platform.booking_commitments p
      JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
      WHERE c.resource_key=diary.resource_key AND c.booking_id=(input->>'bookingId')::uuid AND p.state<>'cancelled'); END IF;
  IF command IN ('start','return','swap','correctActuals') AND released_binding ? 'stock' THEN
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,(SELECT jsonb_agg(jsonb_build_object('binding',released_binding,
      'member',jsonb_build_object('recordId',owner_id),'target',unit.id)||coalesce((SELECT jsonb_build_object('stockItem',jsonb_build_object(
        'entity',(SELECT rel->>'targetEntityId' FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
          JOIN jsonb_array_elements(storage->'relations') rel ON rel->>'relationId'=v#>>'{block,roles,item}'
          WHERE v->>'operationId'=released_binding#>>'{stock,operationId}'),'id',g.reviewed#>>'{lines,0,itemId}'))
      FROM platform.inventory_document_grants g WHERE g.reviewed ? 'custody' AND (g.tenant_id,g.environment_id,g.principal_id,g.operation_id,
        g.reviewed#>>'{custody,requestKey}')=(t,e,principal,released_binding#>>'{stock,operationId}',key::text) AND g.source_record_id=unit.id ORDER BY g.attested_at DESC LIMIT 1),'{}'))
      FROM unnest(array_remove(ARRAY[target,CASE WHEN command='swap' THEN (input->>'replacementResourceId')::uuid END],NULL)) unit(id)));
  ELSIF cardinality(named_keys)=1 THEN
    PERFORM north_star_internal.booking_lock_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,released_binding->>'resourceEntity',target);
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,named_keys); END IF;
  owner_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'ownerEntity',owner_id,false);
  target_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'resourceEntity',target,false);
  IF (diary.kind,diary.unit,diary.quantity_scale) IS DISTINCT FROM (released_binding->>'kind',released_binding->>'unit',(released_binding->>'scale')::integer)
    OR target_company IS DISTINCT FROM diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  policy_version := platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',released_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'ownerReadPermission',released_binding->>'ownerEntity');
  PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',diary.entity_id);
  IF command IN ('correctActuals','recordExisting') THEN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity'); END IF;
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(endpoint_keys) AND resource_key<>diary.resource_key LOOP
    target_company:=north_star_internal.booking_endpoint(t,e,storage,locked_diary.entity_id,locked_diary.record_id,false);
    IF (locked_diary.kind,locked_diary.unit,locked_diary.quantity_scale) IS DISTINCT FROM (diary.kind,diary.unit,diary.quantity_scale)
      OR target_company IS DISTINCT FROM locked_diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',locked_diary.entity_id); END LOOP;
  IF command='setCapacity' AND (owner_id<>target OR released_binding->>'ownerEntity'<>diary.entity_id OR diary.kind<>'pool') THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
  IF op->>'confirmation'='humanRequired' OR actor->>'channel'='WORKFLOW' THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g
      WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
        AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)
          =(t,e,principal,r,expected_fence,action,key,booking_apply.input,actor->>'channel') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    actor := actor || jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO prior_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior_receipt.actor_id,prior_receipt.operation_id,prior_receipt.input,prior_receipt.release_id)
      IS DISTINCT FROM (principal,action,input,r) THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    RETURN prior_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  IF approval.grant_id IS NOT NULL THEN
    UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id; END IF;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=released_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (input->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
  -- BOOKING-SLOT-UI slice 3: after the receipt replay and the owner revision, the operation's own state limit.
  IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,released_binding->>'ownerEntity',command,op->'precondition',owner_id)
    THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
  -- Acquire all affected owner cursor locks in one order, including other companies' due holds.
  IF command<>'setCapacity' THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,released_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,released_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key=owner_row.owner_key OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(locked_diary.resource_key,decision); END LOOP;
  -- The locked closure names every class whose promises this command can touch.
  classes:=ARRAY(SELECT resource_key FROM platform.booking_resources WHERE resource_key=ANY(keys) AND kind='class' ORDER BY resource_key);
  effective:=decision; BEGIN
  -- Refused decisions after expiry return a typed result, so due history commits even when a confirmation loses.
    IF diary.kind='class' AND command IN ('hold','changeInterval','changeQuantity','start') THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,diary.resource_key,released_binding); END IF;
    IF diary.kind='class' AND command IN ('swap','recordExisting','correctActuals') THEN RAISE EXCEPTION 'booking.unsupportedForClass'; END IF;
    IF command='recordExisting' THEN
      IF expected_rev IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      SELECT b.* INTO prior_receipt FROM platform.booking_commitments f JOIN platform.booking_history h USING (tenant_id,environment_id,booking_id)
        JOIN platform.booking_receipts b USING (tenant_id,environment_id,receipt_id)
        WHERE f.owner_key=owner_row.owner_key AND f.slot_id=released_binding->>'slotId' AND f.import_source_key=booking_apply.input->>'sourceKey' AND h.revision=1;
      IF FOUND THEN
        IF (prior_receipt.actor_id,prior_receipt.release_id,prior_receipt.operation_id,prior_receipt.input) IS DISTINCT FROM (principal,r,action,input)
          THEN RAISE EXCEPTION 'booking.sourceConflict'; END IF;
        RETURN prior_receipt.result; END IF; END IF;
    -- A command that adds planned demand to a class or a member compares the class
    -- answer before and after (Q1). Cancel, return, expiry, decrease and shorten do not.
    IF cardinality(classes)>0 AND command IN ('hold','changeInterval','changeQuantity','start','swap','recordExisting') THEN
      IF command IN ('hold','recordExisting') THEN
        SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
          FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
        SELECT occupied INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',calendar,
          CASE WHEN command='hold' THEN decision ELSE '-infinity' END,NULL);
        IF command='recordExisting' AND input->>'state'='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF;
      ELSE
        SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
          (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
        class_focus:=prior_fact.occupied_interval;
        IF command='changeInterval' THEN
          SELECT range_merge(class_focus,occupied) INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',
            prior_fact.calendar,decision,prior_fact.agreed_interval); END IF;
        IF prior_fact.state='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF; END IF;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
      class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF;
    IF command='setCapacity' THEN
      amount := (input->>'quantity')::numeric;
      IF amount IS NULL OR amount<0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount OR
        nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
      SELECT * INTO capacity FROM platform.booking_pool_capacity WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      latest := coalesce(capacity.revision,0);
      IF expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      UPDATE platform.booking_pool_capacity SET valid_to=decision WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      INSERT INTO platform.booking_pool_capacity (tenant_id,environment_id,resource_key,revision,valid_from,quantity,receipt_id)
        VALUES (t,e,diary.resource_key,latest+1,decision,amount,receipt);
      PERFORM north_star_internal.booking_check_capacity(diary.resource_key);
      IF capacity.revision IS NOT NULL AND amount<capacity.quantity THEN
        PERFORM north_star_internal.booking_check_remaining(diary,decision,tstzrange(decision,NULL,'[)'));
        IF amount<(SELECT coalesce(sum(out_quantity),0) FROM platform.booking_commitments WHERE resource_key=diary.resource_key AND state='inUse')
          THEN RAISE EXCEPTION 'booking.capacityTaken'; END IF; END IF;
      RETURN north_star_internal.booking_evidence(t,e,r,actor,action,key,input,receipt,diary.resource_key,latest+1,
        to_jsonb(capacity),to_jsonb(amount),decision,'booking.capacityChanged',
        jsonb_build_object('resourceKey',diary.resource_key,'capacityRevision',latest+1,'validFrom',decision,'validTo',null),
        jsonb_build_object('resourceKey',diary.resource_key,'revision',latest+1)); END IF;
    IF command='recordExisting' THEN
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      fact:=north_star_internal.booking_import(owner_row,diary,released_binding,input,calendar,decision);
    ELSIF command='hold' THEN
      amount := (input->>'quantity')::numeric;
      IF expected_rev IS DISTINCT FROM 0 OR amount IS NULL OR amount<=0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount
        OR (diary.kind='unit' AND amount<>1) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',calendar,decision,NULL);
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision,short_places)
        VALUES (t,e,owner_row.owner_key,released_binding->>'slotId',diary.resource_key,diary.kind,
          CASE WHEN diary.kind='unit' THEN diary.resource_key END,released_binding->>'fulfilmentMode',released_binding,calendar,input->'interval',
          term.agreed,term.occupied,amount,diary.unit,'hold',least(upper(term.occupied),decision+make_interval(secs=>coalesce((released_binding->>'holdSeconds')::integer,900))),1,
          CASE WHEN diary.kind='class' THEN 0 END)
        RETURNING * INTO STRICT fact;
    ELSE
      SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
        (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
      IF prior_fact.group_id IS NOT NULL AND (command IN ('confirm','cancel','changeInterval') OR (command='correctActuals' AND input ? 'takeBack')) THEN RAISE EXCEPTION 'booking.groupOperationRequired'; END IF;
      -- A named place belongs to its class claim: only the class commands move it.
      IF prior_fact.parent_id IS NOT NULL THEN RAISE EXCEPTION 'booking.classPlaceOperationRequired'; END IF;
      IF prior_fact.kind='class' THEN
        SELECT count(*) INTO places FROM platform.booking_commitments p
          WHERE (p.tenant_id,p.environment_id,p.parent_id)=(t,e,prior_fact.booking_id) AND p.state<>'cancelled';
        -- Slice 1 hands over named units only, at the decision instant, and takes them back together.
        IF command='start' AND (input->>'effectiveAt' IS NOT NULL OR prior_fact.short_places<>0 OR places<>prior_fact.quantity)
          THEN RAISE EXCEPTION 'booking.classUnassigned'; END IF;
        IF command='return' AND input ? 'returnedQuantity' AND (input->>'returnedQuantity')::numeric IS DISTINCT FROM prior_fact.out_quantity
          THEN RAISE EXCEPTION 'booking.classPartialReturn'; END IF;
        IF command='changeQuantity' THEN
          amount:=(input->>'quantity')::numeric;
          IF amount IS NULL OR amount<=0 OR amount>='Infinity' OR amount<>trunc(amount) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
          IF amount<places THEN RAISE EXCEPTION 'booking.classPlacesAssigned'; END IF; END IF; END IF;
      IF prior_fact.state IN ('cancelled','completed','noShow','returned') AND command<>'correctActuals'
        AND NOT (prior_fact.state='noShow' AND prior_fact.fulfilment_mode='tracked' AND command='start')
        -- PAUSE-RENT-1: a pause that is over, entered after the return.
        AND NOT (prior_fact.state='returned' AND command='pause' AND input->>'until' IS NOT NULL)
        THEN RAISE EXCEPTION 'booking.closed'; END IF;
      -- HIRE-RIGHT-1: the clock's own "no show" (settled above, in this press or since the page
      -- was read) is the one step a late hand-over may be behind.
      IF expected_rev IS DISTINCT FROM prior_fact.revision
        AND NOT (command='start' AND prior_fact.state='noShow' AND expected_rev=prior_fact.revision-1
          AND EXISTS (SELECT FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision,h.operation)=
            (t,e,prior_fact.booking_id,prior_fact.revision,'markNoShow') AND h.before_fact->>'state'='confirmed'))
        THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='confirm' AND prior_fact.state<>'hold' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      IF command='confirm' AND prior_fact.kind='class' AND places<prior_fact.quantity THEN
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
        PERFORM north_star_internal.booking_check_class_confirm(prior_fact,decision,blocked_units); END IF;
      IF released_binding->>'bindingVersion'='booking.fulfilment/v1' THEN
        -- PAUSE-RENT-1: down time is often heard of later than a hand-over. It may be
        -- entered as late as this role's use may be corrected; later than its hand-overs,
        -- only by who holds the role's right to correct them.
        IF command IN ('pause','resume') AND released_binding ? 'records' THEN
          effective:=CASE WHEN command='pause' AND released_binding->>'records'='chargeStops' THEN north_star_internal.booking_planned_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',
            (released_binding->>'maxCorrectionAgeDays')::integer,input->>'reason')
            ELSE north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',
              (released_binding->>'maxCorrectionAgeDays')::integer,input->>'reason') END;
          IF (decision AT TIME ZONE (prior_fact.calendar->>'zone'))::date-(effective AT TIME ZONE (prior_fact.calendar->>'zone'))::date
              >coalesce((prior_fact.binding->>'maxBackdateDays')::integer,0) THEN BEGIN
              PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity');
            EXCEPTION WHEN raise_exception THEN RAISE EXCEPTION 'booking.lateEntryNeedsCorrectionRight'; END; END IF;
        ELSE
          effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',(prior_fact.binding->>'maxBackdateDays')::integer,input->>'reason'); END IF;
        -- A unit that is stock moves with its correction: only the last use of the booking, and one end of it.
        IF command='correctActuals' AND released_binding ? 'stock' AND (dest.resource_key IS DISTINCT FROM diary.resource_key OR input ?& ARRAY['start','end']
          OR EXISTS (SELECT FROM north_star_internal.booking_current_evidence(prior_fact) u JOIN platform.booking_use_revisions n ON
              (n.tenant_id,n.environment_id,n.booking_id,n.evidence_id,n.revision)=(u.tenant_id,u.environment_id,u.booking_id,(input->>'evidenceId')::uuid,(input->>'evidenceRevision')::integer)
            WHERE u.evidence_kind='use' AND NOT u.voided AND u.evidence_id<>n.evidence_id AND n.evidence_kind='use'
              AND (u.effective_start>n.effective_start OR input ? 'start'))) THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
        -- HIRE-RIGHT-1: never one the record has booked something else after.
        IF command='start' AND prior_fact.state='noShow' AND NOT north_star_internal.booking_may_go_out_late(prior_fact,decision)
          THEN RAISE EXCEPTION 'booking.closed'; END IF;
        fact:=north_star_internal.booking_fulfil(prior_fact,diary,dest,command,input,released_binding,decision,effective);
      ELSIF command='changeInterval' THEN
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',prior_fact.calendar,decision,prior_fact.agreed_interval);
        UPDATE platform.booking_commitments SET agreed_interval=term.agreed,occupied_interval=term.occupied,entered_interval=input->'interval',
          deadline=least(deadline,upper(term.occupied)),revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      ELSE
        IF command='cancel' AND prior_fact.state NOT IN ('hold','confirmed') THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
        UPDATE platform.booking_commitments SET state=CASE WHEN command='confirm' THEN 'confirmed' ELSE 'cancelled' END,
          revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact; END IF; END IF;
    IF command IN ('hold','changeQuantity','changeInterval','swap','recordExisting') AND upper(fact.occupied_interval)>decision
      AND (CASE WHEN command='swap' THEN dest ELSE diary END).kind<>'class' THEN
      PERFORM north_star_internal.booking_check_remaining(CASE WHEN command='swap' THEN dest ELSE diary END,
        decision,tstzrange(greatest(decision,lower(fact.occupied_interval)),upper(fact.occupied_interval),'[)')); END IF;
    IF diary.kind='pool' THEN PERFORM north_star_internal.booking_check_capacity(diary.resource_key); END IF;
    IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF;
    result := north_star_internal.booking_record_change(prior_fact,fact,r,actor,action,key,input,input->>'reason',effective,decision);
    RETURN result;
  EXCEPTION WHEN exclusion_violation THEN IF command='start' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; RETURN jsonb_build_object('refused','booking.noLongerAvailable');
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_open_unit%' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); ELSE RAISE; END IF;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); ELSE RAISE; END IF; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $function$;
-- 0078 whole: a take-back undoes an event and is none itself, so nothing that waits for "handed
-- over" starts a second time. The next real one is told as ever.
CREATE OR REPLACE FUNCTION north_star_internal.booking_emit_state_fact(
  previous_state text, fact platform.booking_commitments, owner_row platform.booking_owner_cursors,
  r uuid, receipt uuid
) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE spec jsonb; BEGIN
  IF (previous_state,fact.state) IN (('returned','inUse'),('inUse','confirmed')) THEN RETURN; END IF;
  IF previous_state IS NULL OR previous_state = fact.state OR owner_row.company_id IS NULL THEN RETURN; END IF;
  SELECT value INTO spec
    FROM jsonb_array_elements(north_star_internal.booking_projection(
      fact.tenant_id, fact.environment_id, r, 'storageTargetPayload')->'entities')
   WHERE value->>'entityId' = owner_row.entity_id;
  -- The release r ran a command on this commitment, so it stores the owner
  -- type; a type with no company column of its own cannot be a trigger record.
  IF spec IS NULL OR NOT spec ? 'legalEntity' THEN RETURN; END IF;
  PERFORM north_star_internal.engine_facts(
    fact.tenant_id, fact.environment_id, 'northstar.booking:fact.commitment-state', receipt,
    spec->>'physicalTableName', coalesce(spec->'recordIdentity'->>'column', 'record_id'),
    owner_row.entity_id, owner_row.company_id, owner_row.record_id,
    fact.booking_id, fact.revision,
    north_star_internal.booking_state_value(previous_state), north_star_internal.booking_state_value(fact.state)); END $$;
-- What the page of the record offers to correct: of each role whose release corrects its use, the
-- last hand-over or return of its last booking. Only with the choice, so every other answer keeps its bytes.
CREATE FUNCTION north_star_internal.booking_owner_corrections(own platform.booking_owner_cursors,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('slotId',b.slot_id,'bookingId',b.booking_id,'revision',b.revision,'state',b.state,
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(b)),'evidenceId',u.evidence_id,'evidenceRevision',u.revision,
      'handedOver',u.effective_start,'returned',u.effective_end,'exchanged',u.legs>1,
      -- The press that recorded a return: a record it opened is found by it.
      'pressed',(SELECT receipt.request_key FROM platform.booking_history h JOIN platform.booking_receipts receipt USING (tenant_id,environment_id,receipt_id)
        WHERE (h.tenant_id,h.environment_id,h.booking_id)=(b.tenant_id,b.environment_id,b.booking_id) AND b.state='returned'
          AND north_star_internal.booking_is_return(h) ORDER BY h.revision DESC LIMIT 1),
      -- Down time recorded in it, which goes with it or moves with its return.
      'paused',(SELECT count(*) FROM north_star_internal.booking_current_evidence(b) p WHERE p.evidence_kind='pause' AND NOT p.voided),
      -- A planned stop of the charge that its return took off, which counts again once it was back later.
      'stop',(SELECT min(p.effective_start) FROM north_star_internal.booking_current_evidence(b) p WHERE north_star_internal.booking_stop_passed(p)),
      -- Who else had the same one while a correction can still reach, each named only to a person who may read it.
      'others',(SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('start',x.effective_start,'end',x.effective_end,
          'by',CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(b.tenant_id,b.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
                AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=o.company_id)
                AND (g.permission_id,g.resource_id)=(f.binding->>'ownerReadPermission',o.entity_id))
            THEN jsonb_build_object('entityId',o.entity_id,'recordId',o.record_id) END)) ORDER BY x.effective_start),'[]')
        FROM (SELECT DISTINCT ON (y.booking_id,y.evidence_id) y.* FROM platform.booking_use_revisions y WHERE y.resource_key=b.resource_key AND y.evidence_kind='use'
            AND y.booking_id<>b.booking_id ORDER BY y.booking_id,y.evidence_id,y.revision DESC) x
          JOIN platform.booking_commitments f ON f.booking_id=x.booking_id JOIN platform.booking_owner_cursors o ON o.owner_key=f.owner_key
        WHERE NOT x.voided AND coalesce(x.effective_end,'infinity')>u.effective_start-make_interval(days=>(op#>>'{booking,maxCorrectionAgeDays}')::integer)),
      'agreed',jsonb_build_object('start',lower(b.agreed_interval),'end',upper(b.agreed_interval))) ORDER BY b.slot_id)
    FROM jsonb_array_elements(north_star_internal.booking_projection(own.tenant_id,own.environment_id,r,'operationCatalogPayload')->'operations') op
    CROSS JOIN LATERAL (SELECT f.* FROM platform.booking_commitments f WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=
        (own.tenant_id,own.environment_id,own.owner_key,op#>>'{booking,slotId}') AND f.parent_id IS NULL AND f.group_id IS NULL AND f.state IN ('inUse','returned')
      ORDER BY (f.state='inUse') DESC,(SELECT max(h.recorded_at) FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)) DESC,f.booking_id LIMIT 1) b
    CROSS JOIN LATERAL (SELECT ev.*,count(*) OVER () AS legs FROM north_star_internal.booking_current_evidence(b) ev WHERE ev.evidence_kind='use' AND NOT ev.voided
      ORDER BY ev.effective_start DESC LIMIT 1) u
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,kind}'='unit' AND op#>>'{booking,ownerEntity}'=own.entity_id
$$;

-- What the charges of a role ask of its corrections. `booking`: the one whose use stands, and
-- `changed` whether something of it was put right; `earlier`: those whose every hand-over was taken
-- back; `since`: the change of this record from which on its use belongs to the one that stands;
-- `again`: the change that took its hand-over back last, when no other booking of the role stood. What
-- was billed before that was for a hand-over that never was.
CREATE FUNCTION north_star_internal.booking_owner_corrected(own platform.booking_owner_cursors,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('slotId',slot.id,'since',told.since,'again',told.again,'booking',told.booking)) ||
      jsonb_build_object('earlier',coalesce(told.earlier,'[]'),'changed',coalesce(told.changed,false)) ORDER BY slot.id)
    FROM (SELECT DISTINCT op#>>'{booking,slotId}' AS id
      FROM jsonb_array_elements(north_star_internal.booking_projection(own.tenant_id,own.environment_id,r,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,ownerEntity}'=own.entity_id) slot
    CROSS JOIN LATERAL (WITH uses AS MATERIALIZED (SELECT f.booking_id,h.cursor_value,
          -- Taken back, or the same use of the same unit said anew.
          (h.before_fact->>'state',h.after_fact->>'state') IN (('returned','inUse'),('inUse','confirmed')) OR v.supersedes IS NOT NULL
            AND (h.before_fact->>'state',h.before_fact->>'resource_key')=(h.after_fact->>'state',h.after_fact->>'resource_key') AS corrects,
          (h.before_fact->>'state',h.after_fact->>'state')=('inUse','confirmed') AS undone,
          EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided) AS stands
        FROM platform.booking_commitments f
        JOIN platform.booking_use_revisions v USING (tenant_id,environment_id,booking_id)
        JOIN platform.booking_history h ON (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(v.tenant_id,v.environment_id,v.booking_id,v.booking_revision)
        WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=(own.tenant_id,own.environment_id,own.owner_key,slot.id) AND v.evidence_kind='use'),
      begun AS (SELECT min(cursor_value) AS at FROM uses WHERE stands)
      SELECT (SELECT b.at::text FROM begun b WHERE EXISTS (SELECT FROM uses e WHERE e.cursor_value<b.at)) AS since,
        (SELECT max(u.cursor_value)::text FROM uses u WHERE u.stands AND u.undone AND NOT EXISTS (SELECT FROM uses e
          WHERE e.stands AND e.booking_id<>u.booking_id AND e.cursor_value<u.cursor_value)) AS again,
        (SELECT u.booking_id FROM uses u WHERE u.stands ORDER BY u.cursor_value DESC LIMIT 1) AS booking,
        (SELECT jsonb_agg(DISTINCT u.booking_id) FROM uses u WHERE NOT u.stands) AS earlier,
        (SELECT bool_or(u.corrects) FROM uses u WHERE u.stands) AS changed) told
    WHERE told.changed OR told.earlier IS NOT NULL
$$;

-- The roles whose every hand-over was taken back: nothing of them is billed by use.
CREATE FUNCTION north_star_internal.booking_owner_undone(own platform.booking_owner_cursors,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(slot.id ORDER BY slot.id) FROM (SELECT DISTINCT op#>>'{booking,slotId}' AS id
      FROM jsonb_array_elements(north_star_internal.booking_projection(own.tenant_id,own.environment_id,r,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,ownerEntity}'=own.entity_id) slot
    WHERE (SELECT bool_and(u.voided) FROM platform.booking_commitments f CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
      WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=(own.tenant_id,own.environment_id,own.owner_key,slot.id) AND u.evidence_kind='use')
$$;

-- What stock says of a booking's unit and what the booking says of its use: a correction, and every
-- transfer after one, is worked out from both. Only where a role's release corrects stock.
CREATE FUNCTION north_star_internal.booking_owner_stock(own platform.booking_owner_cursors,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('bookingId',f.booking_id,'corrected',s.corrected,'steps',s.steps,
      'uses',(SELECT coalesce(jsonb_agg(jsonb_build_object('evidenceId',u.evidence_id,'start',u.effective_start,'end',u.effective_end) ORDER BY u.effective_start),'[]')
        FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided AND u.resource_key=f.resource_key)) ORDER BY f.booking_id)
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('out',x.is_out,'at',x.at) ORDER BY x.nth) AS steps,
        EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
          AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(f.tenant_id,f.environment_id,f.booking_id::text)
          AND (a.source_entity_id,a.source_record_id)=(d.entity_id,d.record_id)
          AND (a.reviewed->'custody' ? 'corrects' OR EXISTS (SELECT FROM platform.booking_use_revisions v WHERE
            (v.tenant_id,v.environment_id,v.booking_id)=(f.tenant_id,f.environment_id,f.booking_id) AND v.evidence_kind='use' AND v.voided))) AS corrected
      FROM north_star_internal.booking_stock_steps(f.tenant_id,f.environment_id,f.booking_id) x WHERE (x.entity_id,x.record_id)=(d.entity_id,d.record_id)) s
    WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL AND f.group_id IS NULL
      AND f.state IN ('confirmed','inUse','returned') AND s.steps IS NOT NULL
      AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.booking_projection(own.tenant_id,own.environment_id,r,'operationCatalogPayload')->'operations') op
        WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op->'booking' ? 'stock'
          AND op#>>'{booking,slotId}'=f.slot_id AND op#>>'{booking,ownerEntity}'=own.entity_id)
$$;

-- 0292 whole, plus these.
CREATE OR REPLACE FUNCTION platform.booking_owner_live(r uuid,fence_number bigint,qid text,id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE own platform.booking_owner_cursors; bookings jsonb; exchanged jsonb; lapsed jsonb; down jsonb; corrections jsonb; stock jsonb; undone jsonb; corrected jsonb; zone text; as_of timestamptz:=statement_timestamp(); BEGIN
  own:=north_star_internal.booking_usage_owner(r,fence_number,qid,id);
  SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id,f.booking_id),'[]'::jsonb)
    INTO bookings FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key
      AND f.state IN ('hold','confirmed','inUse') AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  -- Bounded by the roles on the owner (one live booking per role); kept as a guard.
  IF jsonb_array_length(bookings)>512 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  SELECT c.time_zone INTO zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id;
  exchanged:=north_star_internal.booking_owner_exchanges(own);
  -- HIRE-RIGHT-1: the last booking of a role that ended without a hand-over, while the role
  -- still takes a hand-over that late and nothing else is booked in it.
  SELECT jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id) INTO lapsed
    FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key AND f.state='noShow'
      AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now());
  corrections:=north_star_internal.booking_owner_corrections(own,r);
  stock:=north_star_internal.booking_owner_stock(own,r); undone:=north_star_internal.booking_owner_undone(own,r);
  corrected:=north_star_internal.booking_owner_corrected(own,r);
  down:=north_star_internal.booking_owner_pauses(own,r);
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings)
    ||CASE WHEN exchanged IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchanged',exchanged) END
    ||CASE WHEN lapsed IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('lapsed',lapsed) END
    ||CASE WHEN down IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pauses',down) END
    ||CASE WHEN corrections IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('corrections',corrections) END
    ||CASE WHEN stock IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('stock',stock) END
    ||CASE WHEN undone IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('undone',undone) END
    ||CASE WHEN corrected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('corrected',corrected) END; END $$;
-- 0131 whole. A return that is taken back is no new booking: the unit has been out all along, so a
-- stage that stops bookings does not stop saying so.
CREATE OR REPLACE FUNCTION north_star_internal.booking_guard_fixed_unit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE decision timestamptz; proposed tstzrange; unchanged boolean; d platform.booking_resources; r uuid; BEGIN
  unchanged:=TG_OP='UPDATE' AND OLD.resource_key=NEW.resource_key AND OLD.occupied_interval @> NEW.occupied_interval
    AND OLD.state IN ('hold','confirmed','inUse') AND (NEW.state<>'inUse' OR OLD.state='inUse');
  -- Confirming a hold extends it past its deadline: it must clear any outage recorded
  -- since. The hold already owns its interval, so nothing else is rechecked for it.
  IF unchanged AND NEW.quantity<=OLD.quantity AND NOT (OLD.state='hold' AND NEW.state='confirmed') THEN RETURN NEW; END IF;
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=NEW.resource_key;
  decision:=greatest(north_star_internal.booking_now(),d.decision_floor);
  proposed:=NEW.occupied_interval*tstzrange(decision,NULL,'[)');
  -- A swap during overdue possession and a late handover add actual occupancy
  -- even when the entire planned interval has elapsed. An already-out import does not.
  IF (TG_OP='UPDATE' AND NEW.state='inUse' AND
      (OLD.state<>'inUse' OR OLD.resource_key<>NEW.resource_key)) OR
    (NOT isempty(proposed) AND (TG_OP='INSERT' OR OLD.resource_key<>NEW.resource_key
      OR NOT (OLD.occupied_interval @> proposed) OR NEW.quantity>OLD.quantity
      OR (OLD.state='hold' AND NEW.state='confirmed') OR (OLD.state<>'inUse' AND NEW.state='inUse'))) THEN
    SELECT release_id INTO STRICT r FROM platform.active_release_pointers
      WHERE (tenant_id,environment_id)=(NEW.tenant_id,NEW.environment_id);
    -- HIRE-RIGHT-1: not for a plan that has not begun, against a status that ends by itself.
    -- HIRE-CORRECT-1: nor for a unit that is out again because its return was taken back.
    IF NOT (TG_OP='UPDATE' AND OLD.state='returned')
      AND NOT (NEW.kind='unit' AND NEW.state IN ('hold','confirmed') AND lower(NEW.occupied_interval)>decision
        AND north_star_internal.booking_block_lifts(d.tenant_id,d.environment_id,r,d.entity_id,d.record_id,d.company_id)) THEN
      PERFORM north_star_internal.booking_require_unblocked(d.tenant_id,d.environment_id,r,d.entity_id,d.record_id,d.company_id); END IF; END IF;
  IF NEW.kind<>'unit' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments c WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id
    AND c.binding->>'operation'='recordOutage' AND c.state IN ('confirmed','inUse') AND (c.occupied_interval && proposed
      OR (c.state='inUse' AND upper(c.occupied_interval)<=decision AND tstzrange(lower(c.occupied_interval),NULL,'[)') && proposed)))
    THEN RAISE EXCEPTION 'booking.unitOutage'; END IF;
  IF unchanged THEN RETURN NEW; END IF;
  IF NEW.parent_id IS NOT NULL AND NOT isempty(proposed) AND EXISTS (SELECT FROM platform.booking_commitments c
    WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id AND c.state='inUse' AND upper(c.occupied_interval)<=decision)
    THEN RAISE EXCEPTION 'booking.classUnitTaken'; END IF;
  RETURN NEW; END $$;
-- When what a linked step recorded was taken back afterwards; null while it stands.
CREATE FUNCTION north_star_internal.linked_step_taken_back(l platform.linked_step_runs) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT min(h.recorded_at) FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id)=(l.tenant_id,l.environment_id,l.booking_id)
    AND h.before_fact->>'state'=CASE l.outcome WHEN 'returned' THEN 'returned' ELSE 'inUse' END
    AND h.after_fact->>'state'=CASE l.outcome WHEN 'returned' THEN 'inUse' ELSE 'confirmed' END
    AND h.revision>(SELECT made.revision FROM platform.booking_history made JOIN platform.booking_receipts b USING (tenant_id,environment_id,receipt_id)
      WHERE (made.tenant_id,made.environment_id,made.booking_id)=(l.tenant_id,l.environment_id,l.booking_id) AND b.request_key=l.booking_request_key)
$$;

-- 0139 whole, plus that, only where it is so.
CREATE OR REPLACE FUNCTION platform.linked_step_runs_for(r uuid,operation_id text,record_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; owner_company uuid; rows jsonb; BEGIN
  IF principal IS NULL OR record_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR role_binding->>'operation' IS NULL
    OR role_binding->>'operation' NOT IN ('start','return')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  -- B's own read: the owner exists in this release's storage, in a company, and
  -- the viewer holds the role's owner read permission for that company.
  owner_company := north_star_internal.booking_endpoint(t,e,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'),
    role_binding->>'ownerEntity',record_id,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  SELECT coalesce(jsonb_agg(jsonb_build_object('stepId',l.step_id,'aRecord',l.a_record,'aOperation',l.a_operation,
      'bRecord',l.b_record,'bookingId',l.booking_id,'outcome',l.outcome,'bookingRequestKey',l.booking_request_key,
      'handedOverBy',l.handed_over_by,'handedOverByName',hb.display_name,'handedOverAt',l.handed_over_at,
      'humanId',l.human_id,'humanName',hn.display_name,'createdAt',l.created_at)
      ||CASE WHEN north_star_internal.linked_step_taken_back(l) IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('takenBackAt',north_star_internal.linked_step_taken_back(l)) END
      ORDER BY l.created_at,l.parent_request_key),'[]'::jsonb)
    INTO rows FROM platform.linked_step_runs l
    JOIN platform.booking_commitments f ON (f.tenant_id,f.environment_id,f.booking_id)=(l.tenant_id,l.environment_id,l.booking_id)
    LEFT JOIN platform.staff_accounts hb ON (hb.tenant_id,hb.environment_id,hb.principal_id)=(l.tenant_id,l.environment_id,l.handed_over_by)
    LEFT JOIN platform.staff_accounts hn ON (hn.tenant_id,hn.environment_id,hn.principal_id)=(l.tenant_id,l.environment_id,l.human_id)
    WHERE (l.tenant_id,l.environment_id)=(t,e) AND l.b_record=record_id AND f.slot_id=role_binding->>'slotId'
      AND l.outcome = ANY (CASE WHEN role_binding->>'operation'='return' THEN ARRAY['returned','alreadyReturned']
        ELSE ARRAY['handedOver','alreadyOut'] END);
  RETURN rows;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.linked_step_taken_back(platform.linked_step_runs),
  north_star_internal.booking_stock_corrected(platform.booking_history),
  north_star_internal.booking_stock_steps(uuid,uuid,uuid),
  north_star_internal.booking_stock_true(uuid,uuid,uuid),
  north_star_internal.booking_stock_corrects(platform.inventory_document_grants,platform.booking_history),
  north_star_internal.inventory_custody_repeats(platform.inventory_document_grants),
  north_star_internal.booking_owner_corrections(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_owner_undone(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_owner_corrected(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_ended_with_use(platform.booking_use_revisions),
  north_star_internal.booking_stop_passed(platform.booking_use_revisions),
  north_star_internal.booking_owner_stock(platform.booking_owner_cursors,uuid) FROM PUBLIC;

-- BATCH-268: two new parts of a booking role, closed for a signed-in owner until a full review
-- of their own: hours that are changed, and a hand-over or return that is put right
-- (STAFF_PARTS_CLOSED holds the same), and prices that differ by what is billed (0290). 0291's
-- body, its last text, with these rows.
-- CREATE OR REPLACE keeps the grants.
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
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- BATCH-268: 0289's body, with what this batch adds. Two money parts of the price rule form wait
-- for a name of their own, as the stock parts do:
--   pricedBy  prices that differ by the record, its type or the customer (0290)
--   fillGaps  a price that was left out comes from the price for everyone
-- A price rule without them stays as it was. CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
$$;
