-- KIND-COUNT-1: things booked by their name and things asked for by kind share one
-- count, also when the things are stock.
--
-- A kind is a class resource of 0088 whose picked member is booked by its name (`chooseUnit`).
-- Everything new asks booking_kind_plan first: for a release without such a kind it says '{}'
-- and every rule below is the older one, to the letter.
-- 1. booking_unit_occupancy (0088) and booking_blocked_members (0299): when a thing of a kind is
--    taken, day by day, and when it cannot go out at all, also for want of its stock.
-- 2. booking_solve_eligible (0091): the count, by groups of things that are alike, without a limit
--    on how many; booking_class_check and booking_check_class_confirm (0090): totals before and
--    after, and the company's choice whether a booking that no longer fits is refused or said.
-- 3. booking_class_answer (0090), booking_availability (0292) and platform.booking_availability
--    (0242): the page asks that same count.
-- 4. booking_apply_class (0131): chooseUnit and changeCount.
-- 5. booking_stock_left (0242), booking_stock_keep and reservation_stock_keep (0259): stock does not
--    leave, and is not promised to an order, from under what is asked for by kind.
-- 6. require_record_archivable (0307): a kind that still has things stays.
-- 7. platform.booking_kind_short: which bookings can no longer be served, by who asked first.
-- 8. booking_eligible_members (0091): its rule is asked of the members alone.
-- 9. staff_member_closed_part (0350) and staff_part_waits (0347), one line each: the new part stays
--    closed for a signed-in owner until its own review.
-- No table, no grant beyond the one of the new read. CREATE OR REPLACE keeps the others.

-- ---- What a release says of its kinds, read once for each command or page ----

-- By the record type of the kinds: only those whose picked member is booked by its name
-- (chooseUnit). '{}' for every other release, which then keeps the rules of 0088 to the letter.
CREATE FUNCTION north_star_internal.booking_kind_plan(t uuid,e uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; known text:=current_setting('north_star.booking_kind_plan',true); storage jsonb; answer jsonb:='{}'; pick record; spec jsonb; off jsonb; BEGIN
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e);
  IF starts_with(known,concat_ws(' ',t,e,r)||' ') THEN RETURN substr(known,length(concat_ws(' ',t,e,r))+2)::jsonb; END IF;
  FOR pick IN SELECT DISTINCT ON (op#>>'{booking,resourceEntity}') op->'booking' AS b FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>>'{booking,bindingVersion}'='booking.class/v1' AND op#>>'{booking,operation}'='chooseUnit'
      ORDER BY op#>>'{booking,resourceEntity}',op->>'operationId' COLLATE "C" LOOP
    storage:=coalesce(storage,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'));
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=pick.b->>'memberEntity' AND value->>'lifecycle'='active';
    off:=north_star_internal.booking_current_plan(t,e,r,pick.b->>'memberEntity')->'timeOff';
    answer:=answer||jsonb_build_object(pick.b->>'resourceEntity',jsonb_build_object('member',pick.b->>'memberEntity','warns',pick.b->>'short'='warn' IS TRUE,
      'tab',spec->>'physicalTableName','owned',spec ? 'legalEntity','dated',pick.b ? 'countsFrom',
      'day',(SELECT c->>'physicalName' FROM jsonb_array_elements(spec->'columns') c WHERE c->>'canonicalFieldId'=pick.b->>'countsFrom'),
      'block',north_star_internal.booking_block_operand(t,e,r,pick.b->>'memberEntity'),
      'off',CASE WHEN off IS NOT NULL THEN jsonb_build_object(
        'tab',north_star_internal.booking_plan_column(storage,off->>'entityId',off->>'relationId')->>'table',
        'link',north_star_internal.booking_plan_column(storage,off->>'entityId',off->>'relationId')->>'column',
        'lo',north_star_internal.booking_plan_column(storage,off->>'entityId',off->>'fromFieldId')->>'column',
        'hi',north_star_internal.booking_plan_column(storage,off->>'entityId',off->>'toFieldId')->>'column') END)); END LOOP;
  PERFORM set_config('north_star.booking_kind_plan',concat_ws(' ',t,e,r,answer),true);
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_kind_plan(uuid,uuid) FROM PUBLIC;

-- The plan of one kind's diary, or NULL: then the older rules hold for it.
CREATE FUNCTION north_star_internal.booking_kind_of(class_key uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_kind_plan(d.tenant_id,d.environment_id)->d.entity_id FROM platform.booking_resources d
    WHERE d.resource_key=booking_kind_of.class_key AND d.kind='class'
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_kind_of(uuid) FROM PUBLIC;

-- The first minute of a business day, and the end of the one that is running.
CREATE FUNCTION north_star_internal.booking_day_begins(t uuid,at date) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (at::timestamp+c.business_day_boundary) AT TIME ZONE c.time_zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t
$$;
CREATE FUNCTION north_star_internal.booking_day_ends(t uuid,decision timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.booking_day_begins(t,north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,decision)+1)
    FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_day_begins(uuid,date),north_star_internal.booking_day_ends(uuid,timestamptz) FROM PUBLIC;

-- ---- One answer to "when is a thing of a kind taken" ----

-- Fixed occupancy on unit diaries. For a member of a kind of 0345 every reason has its days:
-- its bookings by name, days off, the days before it arrives; a stage that passes and a use
-- that is late last to the end of the business day that is running, worked out anew at each
-- read, so a late return does not take a thing away from a booking next month. For every other
-- unit this is 0088's rule, to the letter.
CREATE OR REPLACE FUNCTION north_star_internal.booking_unit_occupancy(unit_keys uuid[], decision timestamptz)
RETURNS TABLE(unit_key uuid, win tstzrange) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE one record; plan jsonb; mine uuid[]; tonight timestamptz; bad bigint; BEGIN
  IF coalesce(cardinality(unit_keys),0)=0 THEN RETURN; END IF;
  SELECT d.tenant_id,d.environment_id INTO one FROM platform.booking_resources d WHERE d.resource_key=ANY(unit_keys) LIMIT 1;
  plan:=north_star_internal.booking_kind_plan(one.tenant_id,one.environment_id);
  IF plan<>'{}' THEN tonight:=north_star_internal.booking_day_ends(one.tenant_id,decision); END IF;
  RETURN QUERY SELECT c.resource_key, tstzrange(greatest(lower(c.occupied_interval),decision),
      CASE WHEN c.state='inUse' AND upper(c.occupied_interval)<=decision THEN
        CASE WHEN plan<>'{}' AND EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources k ON k.resource_key=m.class_key
          WHERE m.unit_key=c.resource_key AND plan ? k.entity_id) THEN tonight END ELSE upper(c.occupied_interval) END,'[)')
    FROM platform.booking_commitments c WHERE c.resource_key=ANY(unit_keys) AND c.state IN ('hold','confirmed','inUse')
      AND NOT (c.state='hold' AND c.deadline<=decision) AND (upper(c.occupied_interval)>decision OR c.state='inUse');
  IF plan='{}' THEN RETURN; END IF;
  FOR one IN SELECT k.tenant_id AS t,k.environment_id AS e,plan->k.entity_id AS p,array_agg(m.unit_key) AS keys
      FROM platform.booking_class_members m JOIN platform.booking_resources k ON k.resource_key=m.class_key
      WHERE m.unit_key=ANY(unit_keys) AND plan ? k.entity_id GROUP BY 1,2,3 LOOP
    RETURN QUERY SELECT a.unit_key,tstzrange(decision,a.arrives,'[)') FROM north_star_internal.booking_member_arrivals(one.t,one.e,one.p,one.keys) a
      WHERE a.arrives>decision;
    IF one.p#>'{block,later}' IS NOT NULL THEN
      RETURN QUERY EXECUTE format('SELECT u.resource_key,tstzrange($3,$4,''[)'') FROM platform.booking_resources u JOIN north_star_module.%I m
        ON (m.tenant_id,m.environment_id,m.record_id)=(u.tenant_id,u.environment_id,u.record_id)
        WHERE u.resource_key=ANY($1) AND m.%I::text=ANY($2)',one.p#>>'{block,relation}',one.p#>>'{block,column}')
        USING one.keys,ARRAY(SELECT jsonb_array_elements_text(one.p#>'{block,later}')),decision,tonight; END IF;
    IF one.p->'off'<>'null' THEN
      -- As booking_plan_refusal (0197) reads them; a day off that ends before it begins is refused there and here.
      EXECUTE format('SELECT count(*) FROM north_star_module.%1$I y JOIN platform.booking_resources u ON (y.tenant_id,y.environment_id,y.%2$I)=
          (u.tenant_id,u.environment_id,u.record_id) WHERE u.resource_key=ANY($1) AND y.archived_at IS NULL AND y.%3$I::date>y.%4$I::date',
        one.p#>>'{off,tab}',one.p#>>'{off,link}',one.p#>>'{off,lo}',one.p#>>'{off,hi}') INTO bad USING one.keys;
      IF bad>0 THEN RAISE EXCEPTION 'booking.invalidResourceTimeOff'; END IF;
      RETURN QUERY EXECUTE format('SELECT x.key,x.days FROM (SELECT u.resource_key AS key,tstzrange((y.%3$I::date)::timestamp AT TIME ZONE c.time_zone,
            (coalesce(y.%4$I::date,y.%3$I::date)+1)::timestamp AT TIME ZONE c.time_zone,''[)'')*tstzrange($2,NULL,''[)'') AS days
          FROM north_star_module.%1$I y JOIN platform.booking_resources u ON (y.tenant_id,y.environment_id,y.%2$I)=(u.tenant_id,u.environment_id,u.record_id)
          JOIN platform.inventory_tenant_calendars c ON c.tenant_id=u.tenant_id
          WHERE u.resource_key=ANY($1) AND y.archived_at IS NULL AND y.%3$I IS NOT NULL OFFSET 0) x WHERE NOT isempty(x.days)',
        one.p#>>'{off,tab}',one.p#>>'{off,link}',one.p#>>'{off,lo}',one.p#>>'{off,hi}') USING one.keys,decision; END IF; END LOOP; END $$;

-- The day from which a member is here, where its kind counts by a date of the thing. One
-- without a day is here.
CREATE FUNCTION north_star_internal.booking_member_arrivals(t uuid,e uuid,plan jsonb,unit_keys uuid[]) RETURNS TABLE(unit_key uuid,arrives timestamptz)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT (plan->>'dated')::boolean THEN RETURN; END IF;
  -- A date nobody can read never makes a thing count that may not be here.
  IF plan->>'day' IS NULL OR plan->>'tab' IS NULL THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  RETURN QUERY EXECUTE format('SELECT u.resource_key,north_star_internal.booking_day_begins($1,m.%1$I::date)
      FROM platform.booking_resources u JOIN north_star_module.%2$I m ON (m.tenant_id,m.environment_id,m.record_id)=
        (u.tenant_id,u.environment_id,u.record_id)
      WHERE (u.tenant_id,u.environment_id)=($1,$2) AND u.resource_key=ANY($3) AND m.%1$I IS NOT NULL',plan->>'day',plan->>'tab')
    USING t,e,unit_keys; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_member_arrivals(uuid,uuid,jsonb,uuid[]) FROM PUBLIC;

-- ---- Which things of a kind cannot be handed over at all ----

-- Things kept at a place where fewer pieces lie, less what orders have reserved, than things:
-- the ones booked by name have their piece first, then those that may be booked. Those with a
-- number stand in line for the pieces of that number first (one of a serial number, several of
-- a lot): lying where they are kept, less what is reserved of it. One that is out, or still to
-- come, is not asked; nor is one that is lost (LOST-UNIT-2): its piece left stock, and none that
-- lies here is its own. `back` and `numbers`: pieces, and pieces of each number, at one place
-- taken as still there and free, to tell what one slip or reservation changes.
CREATE FUNCTION north_star_internal.booking_kind_unstocked(t uuid,e uuid,keys uuid[],stopped uuid[],coming uuid[],at_item uuid,at_place uuid,back numeric,numbers jsonb)
RETURNS uuid[] LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; plan jsonb; k jsonb; link jsonb; fact record; found_keys uuid[]; without uuid[]:='{}'; kept text:='0'; promised text:='0'; numbered boolean; BEGIN
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e);
  plan:=north_star_internal.booked_stock_plan(t,e,r); k:=plan->'reservation';
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(plan->'facts') LIMIT 1;
  IF fact IS NULL THEN RETURN without; END IF;
  numbered:=fact.cols->>'trackingNumber' IS NOT NULL;
  IF k<>'null' THEN kept:=format('coalesce((SELECT sum(b.%1$I) FROM north_star_module.%2$I h JOIN north_star_module.%3$I b
      ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%4$I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,a.c) AND (h.%5$I::text,h.%6$I::text)=(a.i::text,a.p::text) AND h.archived_at IS NULL
        AND h.%7$I=ANY($8)),0)',k->>'left',k->>'tab',k->>'kept',k->>'of',k->>'item',k->>'place',k->>'state');
    IF numbered AND k->>'number' IS NOT NULL THEN promised:=format('coalesce((SELECT sum(b.%1$I) FROM north_star_module.%2$I h JOIN north_star_module.%3$I b
      ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%4$I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,h0.c) AND (h.%5$I::text,h.%6$I::text)=(h0.i::text,h0.p::text) AND h.archived_at IS NULL
        AND h.%7$I=ANY($8) AND north_star_internal.stock_number_key(h.%8$I::text)=ANY(h0.own)),0)',
        k->>'left',k->>'tab',k->>'kept',k->>'of',k->>'item',k->>'place',k->>'state',k->>'number'); END IF; END IF;
  FOR link IN SELECT value FROM jsonb_array_elements(plan->'links') WHERE value->>'entity' IN
      (SELECT d.entity_id FROM platform.booking_resources d WHERE d.resource_key=ANY(keys)) LOOP
    EXECUTE format('WITH asked AS MATERIALIZED (SELECT DISTINCT u.legal_entity_id AS c,u.%1$I AS i,u.%2$I AS p FROM north_star_module.%3$I u
          JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$9,u.record_id)
          WHERE d.resource_key=ANY($3) AND (u.tenant_id,u.environment_id)=($1,$2) AND u.archived_at IS NULL AND u.%1$I IS NOT NULL AND u.%2$I IS NOT NULL),
        home AS MATERIALIZED (SELECT a.*,coalesce((SELECT sum(m.%4$I) FROM north_star_module.%5$I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%6$I,m.%7$I)=
              ($1,$2,a.c,a.i,a.p) AND m.archived_at IS NULL),0)+CASE WHEN (a.i,a.p)=($5,$6) THEN $7 ELSE 0 END-%8$s AS pieces,
            CASE WHEN (a.i,a.p)=($5,$6) THEN $11 ELSE ''{}''::jsonb END AS still,
            EXISTS (SELECT FROM north_star_module.%5$I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%6$I)=($1,$2,a.c,a.i) AND %9$s) AS numbered
          FROM asked a),
        thing AS MATERIALIZED (SELECT d.resource_key AS key,h.c,h.i,h.p,h.pieces,h.still,h.numbered,u.record_id,
            EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND f.kind=''unit''
              AND f.state IN (''hold'',''confirmed'') AND NOT (f.state=''hold'' AND f.deadline<=north_star_internal.booking_now())
              AND upper(f.occupied_interval)>north_star_internal.booking_now()) AS named,
            coalesce(d.resource_key=ANY($4),false) AS stopped,
            ARRAY(SELECT DISTINCT north_star_internal.stock_number_key(typed) FROM unnest(ARRAY[%11$s]::text[]) typed WHERE north_star_internal.stock_number_key(typed)<>'''') AS own
          FROM home h JOIN north_star_module.%3$I u ON (u.tenant_id,u.environment_id,u.legal_entity_id,u.%1$I,u.%2$I)=($1,$2,h.c,h.i,h.p) AND u.archived_at IS NULL
          LEFT JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$9,u.record_id)
          WHERE NOT coalesce(d.resource_key=ANY($10),false)
            AND NOT EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND f.kind=''unit'' AND f.state=''inUse'')
            AND NOT coalesce(north_star_internal.booking_unit_lost(d.resource_key),false)),
        mine AS MATERIALIZED (SELECT h0.*,h0.numbered AND h0.own<>''{}'' AS by_number,CASE WHEN h0.numbered AND h0.own<>''{}'' THEN (SELECT coalesce(sum(m.%4$I),0) FROM north_star_module.%5$I m
              WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%6$I,m.%7$I)=($1,$2,h0.c,h0.i,h0.p) AND m.archived_at IS NULL AND %10$s)
            +(SELECT coalesce(sum(v::numeric),0) FROM jsonb_each_text(h0.still) x(k,v) WHERE k=ANY(h0.own))-%12$s END AS own_pieces FROM thing h0),
        lying AS MATERIALIZED (SELECT x.*,by_number AND row_number() OVER (PARTITION BY c,i,p,own ORDER BY named DESC,stopped,record_id)>own_pieces AS gone FROM mine x),
        placed AS (SELECT x.*,row_number() OVER (PARTITION BY c,i,p ORDER BY named DESC,stopped,record_id) AS nth FROM lying x WHERE NOT gone)
      SELECT array_agg(key) FROM (SELECT key FROM placed WHERE nth>pieces UNION ALL
        SELECT key FROM lying WHERE gone) z WHERE key=ANY($3)',
        link->>'item',link->>'place',link->>'tab',fact.cols->>'quantityDelta',fact.tab,fact.cols->>'itemId',fact.cols->>'locationId',kept,
        CASE WHEN numbered THEN format('m.%I IS NOT NULL',fact.cols->>'trackingNumber') ELSE 'false' END,
        CASE WHEN numbered THEN format('m.%I=ANY(h0.own)',fact.cols->>'trackingNumber') ELSE 'false' END,
        (SELECT string_agg(format('u.%I::text',name),',') FROM jsonb_array_elements_text(link->'numbers') name),promised)
      INTO found_keys USING t,e,keys,stopped,at_item,at_place,coalesce(back,0),
        ARRAY(SELECT jsonb_array_elements_text(CASE WHEN k<>'null' THEN k->'live' ELSE '[]' END)),link->>'entity',coming,coalesce(numbers,'{}');
    without:=without||coalesce(found_keys,'{}'); END LOOP;
  RETURN without; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_kind_unstocked(uuid,uuid,uuid[],uuid[],uuid[],uuid,uuid,numeric,jsonb) FROM PUBLIC;

-- Members in a stage that stops bookings and does not pass by itself, gone from stock, lost, or
-- without a piece in stock. A stage that passes has its days in booking_unit_occupancy.
CREATE FUNCTION north_star_internal.booking_kind_blocked(t uuid,e uuid,class_key uuid,plan jsonb,at_item uuid,at_place uuid,back numeric,numbers jsonb) RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; keys uuid[]; stopped uuid[]:='{}'; coming uuid[]; b jsonb:=plan->'block'; BEGIN
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e);
  keys:=ARRAY(SELECT m.unit_key FROM platform.booking_class_members m WHERE m.class_key=booking_kind_blocked.class_key ORDER BY m.unit_key);
  IF cardinality(keys)=0 THEN RETURN keys; END IF;
  IF b<>'null' THEN
    IF b->>'column' IS NULL OR b->>'relation' IS NULL THEN RETURN keys; END IF;
    -- One whose record or status cannot be read is stopped, as booking_eval_block has it.
    EXECUTE format('SELECT coalesce(array_agg(u.resource_key),''{}'') FROM platform.booking_resources u LEFT JOIN north_star_module.%I m
      ON (m.tenant_id,m.environment_id,m.record_id)=(u.tenant_id,u.environment_id,u.record_id) AND m.archived_at IS NULL
      WHERE u.resource_key=ANY($1) AND (NOT m.%2$I::text=ANY($2) OR m.%2$I::text=ANY($3)) IS DISTINCT FROM false',b->>'relation',b->>'column')
      INTO stopped USING keys,ARRAY(SELECT jsonb_array_elements_text(b->'domain')),
        ARRAY(SELECT v FROM jsonb_array_elements_text(b->'values') v WHERE NOT coalesce(b->'later' ? v,false)); END IF;
  stopped:=stopped||ARRAY(SELECT d.resource_key FROM platform.booking_resources d WHERE d.resource_key=ANY(keys) AND d.record_id=ANY(
    north_star_internal.stock_units_gone(t,e,r,plan->>'member',ARRAY(SELECT x.record_id FROM platform.booking_resources x WHERE x.resource_key=ANY(keys)))));
  -- LOST-UNIT-2: one that is lost cannot go out until that is taken back.
  stopped:=stopped||ARRAY(SELECT x FROM unnest(keys) x WHERE north_star_internal.booking_unit_lost(x));
  coming:=ARRAY(SELECT a.unit_key FROM north_star_internal.booking_member_arrivals(t,e,plan,keys) a WHERE a.arrives>north_star_internal.booking_now());
  RETURN ARRAY(SELECT DISTINCT x FROM unnest(stopped||north_star_internal.booking_kind_unstocked(t,e,keys,stopped,coming,at_item,at_place,back,numbers)) x ORDER BY x); END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_kind_blocked(uuid,uuid,uuid,jsonb,uuid,uuid,numeric,jsonb) FROM PUBLIC;

-- The members a class cannot use: a kind with a pick has its own answer, every other class
-- the one of 0299.
CREATE OR REPLACE FUNCTION north_star_internal.booking_blocked_members(t uuid, e uuid, r uuid, classes uuid[])
RETURNS uuid[] LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH members AS MATERIALIZED (SELECT d.entity_id,d.record_id,d.company_id,d.resource_key FROM platform.booking_class_members m
    JOIN platform.booking_resources d ON d.resource_key=m.unit_key WHERE m.class_key=ANY(classes) AND north_star_internal.booking_kind_of(m.class_key) IS NULL
    AND (d.tenant_id,d.environment_id)=(t,e)),
  operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand,
      north_star_internal.stock_units_gone(t,e,r,entity_id,ids) AS gone
    FROM (SELECT entity_id,array_agg(record_id) AS ids FROM members GROUP BY 1) types)
  SELECT ARRAY(SELECT m.resource_key FROM members m JOIN operands USING (entity_id)
    WHERE m.record_id=ANY(gone)
      OR operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,m.company_id,operand) IS DISTINCT FROM false)||coalesce((SELECT array_agg(x) FROM platform.booking_resources k
      CROSS JOIN LATERAL unnest(north_star_internal.booking_kind_blocked(t,e,k.resource_key,north_star_internal.booking_kind_of(k.resource_key),NULL,NULL,0,NULL)) x
      WHERE k.resource_key=ANY(classes) AND k.kind='class' AND north_star_internal.booking_kind_of(k.resource_key) IS NOT NULL),'{}')
$$;

-- The row of the kind itself stands among the resources and has not the field of a thing;
-- asked of it the rule found nothing and refused every booking by kind that must match.
CREATE OR REPLACE FUNCTION north_star_internal.booking_eligible_members(t uuid,e uuid,r uuid,storage jsonb,b jsonb,
  work uuid,work_company uuid,cls uuid) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- The members first: the rule is only ever asked of them, whatever plan PostgreSQL takes.
  WITH members AS MATERIALIZED (SELECT u.* FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE m.class_key=cls AND (u.tenant_id,u.environment_id)=(t,e))
  SELECT CASE WHEN b IS NOT NULL THEN ARRAY(SELECT u.resource_key FROM members u
    WHERE north_star_internal.booking_eligible(t,e,r,storage,b,work,work_company,u.entity_id,u.record_id,u.company_id)
    ORDER BY u.resource_key) END
$$;

-- ---- The count itself ----

-- What is asked of a kind and when its things are taken, as one value: a command keeps it from
-- before its change and compares. `out`: things that cannot go out at all. `also`: hours for
-- which the gaps are wanted although nobody asks for them yet.
CREATE FUNCTION north_star_internal.booking_kind_state(class_key uuid,decision timestamptz,blocked uuid[],also tstzrange DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE asks jsonb; wins tstzmultirange; units uuid[]; gaps jsonb:='[]'; BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('c',x.claim,'o',x.company,'lo',lower(x.win),'hi',upper(x.win),'n',x.places)),'[]'),coalesce(range_agg(x.win),'{}')
    INTO asks,wins FROM north_star_internal.booking_class_demand(booking_kind_state.class_key,decision) x WHERE x.places>0 AND NOT isempty(x.win);
  IF also IS NOT NULL THEN wins:=wins+tstzmultirange(also*tstzrange(decision,NULL,'[)')); END IF;
  units:=ARRAY(SELECT m.unit_key FROM platform.booking_class_members m WHERE m.class_key=booking_kind_state.class_key ORDER BY 1);
  -- A kind of which nothing is asked needs no gaps: a booking by name alone costs nothing here.
  IF NOT isempty(wins) THEN SELECT coalesce(jsonb_agg(jsonb_build_object('u',o.unit_key,'lo',lower(o.win),'hi',upper(o.win))),'[]') INTO gaps
    FROM north_star_internal.booking_unit_occupancy(units,decision) o WHERE NOT isempty(o.win) AND o.win && wins; END IF;
  RETURN jsonb_build_object('units',to_jsonb(units),'out',to_jsonb(ARRAY(SELECT x FROM unnest(blocked) x WHERE x=ANY(units))),'asks',asks,'gaps',gaps); END $$;

-- The asks that touch these hours, and those that hang together with them day after day.
CREATE FUNCTION north_star_internal.booking_kind_near(asks jsonb,focus tstzrange) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH a AS (SELECT v,(v->>'lo')::timestamptz AS lo,coalesce((v->>'hi')::timestamptz,'infinity') AS hi,nr FROM jsonb_array_elements(asks) WITH ORDINALITY x(v,nr)),
  m AS (SELECT *,max(hi) OVER (ORDER BY lo,hi,nr ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS until FROM a),
  k AS (SELECT *,count(*) FILTER (WHERE until IS NULL OR lo>=until) OVER (ORDER BY lo,hi,nr) AS chain FROM m)
  SELECT coalesce(jsonb_agg(v ORDER BY lo,hi,nr),'[]') FROM k
    WHERE focus IS NULL OR chain IN (SELECT chain FROM k GROUP BY chain HAVING tstzrange(min(lo),max(hi),'[)') && focus)
$$;

-- Which things suit each ask: the company's own or shared ones, and what must match (the shop).
-- `sets`: the different answers, as places in `universe`; `of`: the answer of each claim.
CREATE FUNCTION north_star_internal.booking_kind_suits(class_key uuid,asks jsonb,universe uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid; e uuid; r uuid; rules jsonb; storage jsonb; answer jsonb; BEGIN
  SELECT d.tenant_id,d.environment_id,p.release_id INTO STRICT t,e,r FROM platform.booking_resources d
    JOIN platform.active_release_pointers p USING (tenant_id,environment_id) WHERE d.resource_key=booking_kind_suits.class_key;
  rules:=north_star_internal.booking_eligibility_rules(t,e,r);
  IF rules<>'[]' THEN storage:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload'); END IF;
  WITH u AS MATERIALIZED (SELECT x.nr::integer AS nr,d.* FROM unnest(universe) WITH ORDINALITY x(key,nr) JOIN platform.booking_resources d ON d.resource_key=x.key),
  a AS MATERIALIZED (SELECT coalesce(v->>'c','new') AS key,(v->>'o')::uuid AS company,v->'fit' AS fit,(SELECT jsonb_build_object('rule',
        north_star_internal.booking_eligibility_rule(rules,c.binding),'work',o.record_id) FROM platform.booking_commitments c
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE rules<>'[]' AND (c.tenant_id,c.environment_id,c.booking_id)=(t,e,(v->>'c')::uuid)) AS must
      FROM jsonb_array_elements(asks) v),
  own AS MATERIALIZED (SELECT c.company,ARRAY(SELECT u.nr FROM u WHERE u.company_id IS NULL OR u.company_id=c.company ORDER BY 1) AS v FROM (SELECT DISTINCT company FROM a) c),
  suits AS MATERIALIZED (SELECT a.key,CASE WHEN jsonb_typeof(a.fit)='array' THEN ARRAY(SELECT u.nr FROM u WHERE a.fit ? u.resource_key::text AND (u.company_id IS NULL OR u.company_id=a.company) ORDER BY 1)
      WHEN a.must#>>'{rule,resourceEligibility,required}'='true' THEN ARRAY(SELECT u.nr FROM u
        WHERE north_star_internal.booking_eligible(t,e,r,storage,a.must->'rule',(a.must->>'work')::uuid,a.company,u.entity_id,u.record_id,u.company_id) ORDER BY 1)
      ELSE (SELECT own.v FROM own WHERE own.company IS NOT DISTINCT FROM a.company) END AS v FROM a),
  kinds AS (SELECT v,row_number() OVER (ORDER BY v)-1 AS nr FROM (SELECT DISTINCT v FROM suits) x)
  SELECT jsonb_build_object('sets',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY nr) FROM kinds),'[]'),
    'of',coalesce((SELECT jsonb_object_agg(s.key,k.nr) FROM suits s JOIN kinds k ON k.v=s.v),'{}')) INTO answer;
  RETURN answer; END $$;

-- Asks of one corner laid onto groups of things that are alike. `served`: places that got a thing
-- for all of their hours. `bound`: at one moment as many cannot be served, whoever gets which
-- thing; at least `floor`, which is proved already. `sure`: `served` is the most there is; else
-- only `bound` is proved. Without a `floor` only the quick way is tried.
CREATE FUNCTION north_star_internal.booking_kind_fill(d_lo timestamptz[],d_hi timestamptz[],d_n integer[],fits text[],size integer[],nexts timestamptz[],floor integer,
  OUT served integer,OUT bound integer,OUT sure boolean)
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE nd constant integer:=cardinality(d_n); ng constant integer:=cardinality(size); n integer; d integer; g integer; k integer; i integer; j integer; want integer; took integer; pick integer;
  free integer[]:=size; score integer[]; b_g integer[]:='{}'; b_hi timestamptz[]:='{}'; b_n integer[]:='{}';
  cf text[]; cs integer[]; m integer; mask integer; sum_n integer; can integer;
  slot_d integer[]:='{}'; slot_g integer[]:='{}'; last_of integer[]; x integer[]; before integer[]; left_n integer[]; rest integer[]; v integer; steps integer:=0; most integer; target integer;
  p_d integer[]:='{}'; p_g integer[]:='{}'; p_n integer[]:='{}'; t_g integer[]; t_end timestamptz[]; q_d integer[]:='{}'; q_t integer[]:='{}'; q_w real[];
  waits integer[]; step record; looks integer:=0; BEGIN
  SELECT sum(y) INTO n FROM unnest(d_n) y;
  served:=0; bound:=0; sure:=true;
  IF n IS NULL THEN served:=0; RETURN; END IF;
  IF ng=0 THEN bound:=n; RETURN; END IF;
  -- How often each group is still wanted after an ask: the least wanted one is taken first, among
  -- those the one whose next booking comes first.
  score:=array_fill(0,ARRAY[nd*ng]);
  FOR d IN REVERSE nd-1..1 LOOP FOR g IN 1..ng LOOP
    score[(d-1)*ng+g]:=score[d*ng+g]+CASE WHEN substr(fits[d+1],g,1)='y' THEN 1 ELSE 0 END; END LOOP; END LOOP;
  FOR d IN 1..nd LOOP
    FOR i IN 1..cardinality(b_n) LOOP
      IF b_n[i]>0 AND b_hi[i]<=d_lo[d] THEN free[b_g[i]]:=free[b_g[i]]+b_n[i]; b_n[i]:=0; END IF; END LOOP;
    IF cardinality(b_n)>64 THEN SELECT coalesce(array_agg(p),'{}'),coalesce(array_agg(q),'{}'),coalesce(array_agg(w),'{}') INTO b_g,b_hi,b_n FROM unnest(b_g,b_hi,b_n) z(p,q,w) WHERE w>0; END IF;
    want:=d_n[d];
    WHILE want>0 LOOP
      pick:=0; k:=(d-1)*ng;
      FOR g IN 1..ng LOOP
        CONTINUE WHEN free[g]<=0 OR substr(fits[d],g,1)<>'y';
        IF pick=0 OR score[k+g]<score[k+pick] OR (score[k+g]=score[k+pick] AND nexts[k+g]<nexts[k+pick]) THEN pick:=g; END IF; END LOOP;
      EXIT WHEN pick=0;
      took:=least(want,free[pick]); free[pick]:=free[pick]-took; b_g:=b_g||pick; b_hi:=b_hi||d_hi[d]; b_n:=b_n||took;
      p_d:=p_d||d; p_g:=p_g||pick; p_n:=p_n||took; want:=want-took; served:=served+took; END LOOP; END LOOP;
  IF served=n THEN RETURN; END IF;
  IF floor IS NULL THEN sure:=false; RETURN; END IF;
  bound:=floor; IF n-served<=bound THEN bound:=n-served; RETURN; END IF;
  -- At the moment an ask begins: the places that only these groups can serve, less their things.
  -- Where there are very many the worst day has to do.
  FOR d IN 1..CASE WHEN nd*ng<=4000 THEN nd ELSE 0 END LOOP
    SELECT array_agg(f ORDER BY f),array_agg(s ORDER BY f) INTO cf,cs FROM (SELECT fits[y] AS f,sum(d_n[y])::integer AS s FROM generate_series(1,nd) y
      WHERE d_lo[y]<=d_lo[d] AND d_hi[y]>d_lo[d] GROUP BY 1) z;
    m:=cardinality(cf);
    FOR mask IN 1..CASE WHEN m<=5 THEN (1<<m)-1 ELSE m+1 END LOOP
      sum_n:=0; can:=0;
      FOR g IN 1..ng LOOP
        FOR i IN 1..m LOOP
          IF (CASE WHEN m<=5 THEN (mask>>(i-1))&1=1 ELSE mask IN (i,m+1) END) AND substr(cf[i],g,1)='y' THEN can:=can+size[g]; EXIT; END IF; END LOOP; END LOOP;
      FOR i IN 1..m LOOP IF (CASE WHEN m<=5 THEN (mask>>(i-1))&1=1 ELSE mask IN (i,m+1) END) THEN sum_n:=sum_n+cs[i]; END IF; END LOOP;
      bound:=greatest(bound,sum_n-can); END LOOP; END LOOP;
  IF n-served<=bound THEN bound:=n-served; RETURN; END IF;
  -- Whoever is without a thing takes the one whose bookings are the shortest to move, and those
  -- wait for another; who was moved before is moved less easily. A bounded number of moves.
  t_g:=ARRAY(SELECT y FROM generate_series(1,ng) y CROSS JOIN generate_series(1,least(size[y],n)) z ORDER BY y,z);
  t_end:=array_fill('-infinity'::timestamptz,ARRAY[cardinality(t_g)]);
  FOR i IN 1..cardinality(p_n) LOOP d:=p_d[i]; took:=p_n[i];
    FOR j IN array_position(t_g,p_g[i])..cardinality(t_g) LOOP
      EXIT WHEN took=0; CONTINUE WHEN t_end[j]>d_lo[d];
      t_end[j]:=d_hi[d]; q_d:=q_d||d; q_t:=q_t||j; took:=took-1; END LOOP; END LOOP;
  SELECT q_d||coalesce(array_agg(y ORDER BY d_hi[y]-d_lo[y] DESC,y),'{}'),q_t||coalesce(array_agg(0),'{}') INTO q_d,q_t FROM generate_series(1,nd) y
    CROSS JOIN LATERAL generate_series(1,d_n[y]-coalesce((SELECT sum(z.c) FROM unnest(p_d,p_n) z(a,c) WHERE z.a=y),0)) k WHERE position('y' IN fits[y])>0;
  q_w:=ARRAY(SELECT least(extract(epoch FROM d_hi[y]-d_lo[y])/86400,365)::real FROM unnest(q_d) WITH ORDINALITY z(y,nr) ORDER BY nr);
  waits:=ARRAY(SELECT nr::integer FROM unnest(q_t) WITH ORDINALITY z(y,nr) WHERE y=0 ORDER BY nr);
  WHILE cardinality(waits)>0 AND n-served>bound AND looks<least(400,30000/(cardinality(t_g)+cardinality(q_t))) LOOP
    looks:=looks+1; i:=waits[1]; d:=q_d[i];
    SELECT th.t,coalesce(array_agg(z.nr::integer ORDER BY z.nr) FILTER (WHERE z.nr IS NOT NULL),'{}') AS moved INTO step FROM unnest(t_g) WITH ORDINALITY th(g,t)
      LEFT JOIN unnest(q_d,q_t,q_w) WITH ORDINALITY z(a,t,w,nr) ON z.t=th.t AND d_lo[z.a]<d_hi[d] AND d_hi[z.a]>d_lo[d]
      WHERE substr(fits[d],th.g,1)='y' GROUP BY th.t,th.g ORDER BY coalesce(sum(z.w),0),score[(d-1)*ng+th.g],nexts[(d-1)*ng+th.g],th.t LIMIT 1;
    waits:=waits[2:]||step.moved; q_t[i]:=step.t; q_w[i]:=q_w[i]+2;
    FOREACH j IN ARRAY step.moved LOOP q_t[j]:=0; END LOOP;
    served:=greatest(served,cardinality(q_t)-cardinality(waits)); END LOOP;
  IF n-served<=bound THEN bound:=n-served; RETURN; END IF;
  -- How many of each ask go to each group, most first, a bounded number of steps.
  FOR d IN 1..nd LOOP FOR g IN 1..ng LOOP IF substr(fits[d],g,1)='y' THEN slot_d:=slot_d||d; slot_g:=slot_g||g; END IF; END LOOP; END LOOP;
  m:=cardinality(slot_d); target:=n-bound; sure:=false;
  IF m=0 THEN sure:=true; bound:=n; RETURN; END IF;
  IF m>240 THEN RETURN; END IF;
  rest:=array_fill(0,ARRAY[nd+1]); FOR d IN REVERSE nd..1 LOOP rest[d]:=rest[d+1]+CASE WHEN position('y' IN fits[d])>0 THEN d_n[d] ELSE 0 END; END LOOP;
  x:=array_fill(0,ARRAY[m]); before:=x; left_n:=x; v:=1; left_n[1]:=d_n[slot_d[1]]; x[1]:=least(left_n[1],size[slot_g[1]])+1;
  LOOP
    steps:=steps+1; IF steps>6000 THEN RETURN; END IF;
    x[v]:=x[v]-1;
    most:=before[v]+x[v]+CASE WHEN v<m AND slot_d[v+1]=slot_d[v] THEN left_n[v]-x[v] ELSE 0 END+rest[slot_d[v]+1];
    IF x[v]<0 OR most<=served THEN x[v]:=0; v:=v-1; EXIT WHEN v=0; CONTINUE; END IF;
    IF v=m THEN served:=greatest(served,before[v]+x[v]); EXIT WHEN served>=target; CONTINUE; END IF;
    v:=v+1; before[v]:=before[v-1]+x[v-1]; d:=slot_d[v]; g:=slot_g[v];
    left_n[v]:=CASE WHEN d=slot_d[v-1] THEN left_n[v-1]-x[v-1] ELSE d_n[d] END;
    can:=size[g]; FOR j IN 1..v-1 LOOP IF x[j]>0 AND slot_g[j]=g AND d_hi[slot_d[j]]>d_lo[d] THEN can:=can-x[j]; END IF; END LOOP;
    x[v]:=least(left_n[v],greatest(can,0))+1; END LOOP;
  -- Every way was tried, or as many are served as can be.
  sure:=true; bound:=n-served; END $$;

-- The parts of a corner that have things of their own: what suits each of its requests, and
-- these together (every combination where there are few).
CREATE FUNCTION north_star_internal.booking_kind_own(suits jsonb,claims text[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH own AS MATERIALIZED (SELECT v,row_number() OVER (ORDER BY v)::integer AS nr FROM (
      SELECT DISTINCT ARRAY(SELECT jsonb_array_elements_text(suits->'sets'->((suits->'of'->>c)::integer))::integer) AS v FROM unnest(claims) c) x)
  SELECT jsonb_agg(ARRAY(SELECT DISTINCT unnest(own.v) FROM own WHERE CASE WHEN x.m<=4 THEN (mask>>(own.nr-1))&1=1 ELSE mask IN (own.nr,x.m+1) END ORDER BY 1) ORDER BY mask)
    FROM (SELECT count(*)::integer AS m FROM own) x CROSS JOIN LATERAL generate_series(1,CASE WHEN x.m<=4 THEN (1<<x.m)-1 ELSE x.m+1 END) mask
$$;

-- The sum of each day: at each moment, for each part, the places that only its things can serve,
-- less those of its things that are free then.
CREATE FUNCTION north_star_internal.booking_kind_days(state jsonb,asks jsonb,universe uuid[],suits jsonb,own jsonb,moments timestamptz[])
RETURNS TABLE(part bigint,at timestamptz,short integer) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH part AS MATERIALIZED (SELECT nr,ARRAY(SELECT jsonb_array_elements_text(v)::integer) AS v FROM jsonb_array_elements(own) WITH ORDINALITY x(v,nr)),
  ask AS MATERIALIZED (SELECT tstzrange((v->>'lo')::timestamptz,(v->>'hi')::timestamptz,'[)') AS w,(v->>'n')::integer AS n,
      ARRAY(SELECT jsonb_array_elements_text(suits->'sets'->((suits->'of'->>coalesce(v->>'c','new'))::integer))::integer) AS s FROM jsonb_array_elements(asks) v),
  -- One that nothing suits is missing by itself, and never in a part with things.
  asked AS MATERIALIZED (SELECT part.nr,ask.w,ask.n FROM part JOIN ask ON ask.s <@ part.v AND (ask.s<>'{}' OR part.v='{}')),
  good AS MATERIALIZED (SELECT x.key,x.nr::integer AS nr FROM unnest(universe) WITH ORDINALITY x(key,nr) WHERE state->'units' ? x.key::text AND NOT state->'out' ? x.key::text),
  things AS MATERIALIZED (SELECT part.nr,count(*) AS n FROM part JOIN good ON good.nr=ANY(part.v) GROUP BY 1),
  gap AS MATERIALIZED (SELECT good.nr,range_agg(tstzrange((v->>'lo')::timestamptz,(v->>'hi')::timestamptz,'[)')) AS w
    FROM jsonb_array_elements(state->'gaps') v JOIN good ON good.key=(v->>'u')::uuid GROUP BY 1),
  taken AS MATERIALIZED (SELECT part.nr,gap.w FROM part JOIN gap ON gap.nr=ANY(part.v))
  SELECT part.nr,m.at,(coalesce((SELECT sum(x.n) FROM asked x WHERE x.nr=part.nr AND x.w @> m.at),0)-coalesce((SELECT x.n FROM things x WHERE x.nr=part.nr),0)
      +(SELECT count(*) FROM taken x WHERE x.nr=part.nr AND x.w @> m.at))::integer FROM part CROSS JOIN unnest(moments) m(at)
$$;

-- The moments at which such a sum can change.
CREATE FUNCTION north_star_internal.booking_kind_moments(state jsonb,asks jsonb,win tstzrange) RETURNS timestamptz[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT ARRAY(SELECT DISTINCT at FROM (SELECT lower(win) AS at UNION ALL SELECT unnest(ARRAY[(v->>'lo')::timestamptz,(v->>'hi')::timestamptz])
    FROM (SELECT jsonb_array_elements(asks) UNION ALL SELECT jsonb_array_elements(state->'gaps')) x(v)) y WHERE win @> at ORDER BY 1)
$$;

-- The corners of a kind: asks that share hours and things, directly or through others. A
-- shortage stays in its corner: another shop, or another month, is never touched by it.
CREATE FUNCTION north_star_internal.booking_kind_corners(state jsonb,asks jsonb,universe uuid[],suits jsonb)
RETURNS TABLE(win tstzrange,claims text[],reach integer[],missing integer,sure boolean) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE a_c text[]; a_lo timestamptz[]; a_hi timestamptz[]; a_n integer[]; a_s integer[]; meet text[]; m integer; root integer[]; set_at integer[]; set_hi timestamptz[];
  d integer; s integer; p integer; q integer; one integer; here integer[]; g_u integer[]; g_lo timestamptz[]; g_hi timestamptz[]; good integer[];
  size integer[]; sample integer[]; fits text[]; nexts timestamptz[]; f record; total integer; lo timestamptz[]; hi timestamptz[]; many integer[]; least_missing integer; BEGIN
  SELECT array_agg(coalesce(v->>'c','new') ORDER BY lo,hi,nr),array_agg(lo ORDER BY lo,hi,nr),array_agg(hi ORDER BY lo,hi,nr),array_agg((v->>'n')::integer ORDER BY lo,hi,nr),
      array_agg((suits#>>ARRAY['of',coalesce(v->>'c','new')])::integer+1 ORDER BY lo,hi,nr) INTO a_c,a_lo,a_hi,a_n,a_s
    FROM (SELECT v,nr,(v->>'lo')::timestamptz AS lo,coalesce((v->>'hi')::timestamptz,'infinity') AS hi FROM jsonb_array_elements(asks) WITH ORDINALITY x(v,nr) WHERE (v->>'n')::integer>0) y;
  IF a_n IS NULL THEN RETURN; END IF;
  m:=jsonb_array_length(suits->'sets');
  WITH sets AS MATERIALIZED (SELECT nr,ARRAY(SELECT jsonb_array_elements_text(v)::integer) AS v FROM jsonb_array_elements(suits->'sets') WITH ORDINALITY x(v,nr))
    SELECT array_agg(line ORDER BY nr) INTO meet FROM (SELECT x.nr,string_agg(CASE WHEN x.v && y.v THEN 'y' ELSE 'n' END,'' ORDER BY y.nr) AS line FROM sets x CROSS JOIN sets y GROUP BY x.nr) z;
  root:=ARRAY(SELECT generate_series(1,cardinality(a_n))); set_at:=array_fill(NULL::integer,ARRAY[m]); set_hi:=array_fill('-infinity'::timestamptz,ARRAY[m]);
  FOR d IN 1..cardinality(a_n) LOOP
    FOR s IN 1..m LOOP
      IF set_at[s] IS NOT NULL AND set_hi[s]>a_lo[d] AND substr(meet[a_s[d]],s,1)='y' THEN
        p:=set_at[s]; WHILE root[p]<>p LOOP p:=root[p]; END LOOP; q:=d; WHILE root[q]<>q LOOP q:=root[q]; END LOOP;
        IF p<q THEN root[q]:=p; ELSIF q<p THEN root[p]:=q; END IF; END IF; END LOOP;
    s:=a_s[d]; IF set_hi[s]<=a_lo[d] THEN set_hi[s]:=a_hi[d]; ELSE set_hi[s]:=greatest(set_hi[s],a_hi[d]); END IF; set_at[s]:=d; END LOOP;
  FOR d IN 1..cardinality(a_n) LOOP p:=d; WHILE root[p]<>p LOOP p:=root[p]; END LOOP; root[d]:=p; END LOOP;
  good:=ARRAY(SELECT nr::integer FROM unnest(universe) WITH ORDINALITY x(key,nr) WHERE state->'units' ? key::text AND NOT state->'out' ? key::text);
  SELECT array_agg(x.nr::integer),array_agg((v->>'lo')::timestamptz),array_agg(coalesce((v->>'hi')::timestamptz,'infinity')) INTO g_u,g_lo,g_hi
    FROM jsonb_array_elements(state->'gaps') v JOIN unnest(universe) WITH ORDINALITY x(key,nr) ON x.key=(v->>'u')::uuid WHERE x.nr=ANY(good);
  FOR one IN SELECT DISTINCT y FROM unnest(root) y ORDER BY y LOOP
    here:=ARRAY(SELECT nr::integer FROM unnest(root) WITH ORDINALITY x(y,nr) WHERE y=one ORDER BY nr);
    SELECT tstzrange(min(a_lo[y]),max(a_hi[y]),'[)'),array_agg(a_c[y] ORDER BY y),sum(a_n[y]) INTO win,claims,total FROM unnest(here) y;
    reach:=ARRAY(SELECT DISTINCT j.v::integer FROM (SELECT DISTINCT a_s[y] AS s FROM unnest(here) y) z CROSS JOIN LATERAL jsonb_array_elements_text(suits->'sets'->(z.s-1)) j(v) ORDER BY 1);
    -- Things that suit the same asks and have the same gaps are alike.
    WITH mine AS MATERIALIZED (SELECT DISTINCT a_s[y] AS s FROM unnest(here) y), sets AS MATERIALIZED (SELECT s,ARRAY(SELECT jsonb_array_elements_text(suits->'sets'->(s-1))::integer) AS v FROM mine),
      gap AS MATERIALIZED (SELECT u,range_agg(tstzrange(l,h,'[)')) AS w FROM unnest(g_u,g_lo,g_hi) z(u,l,h) WHERE tstzrange(l,h,'[)') && win GROUP BY u),
      thing AS MATERIALIZED (SELECT y AS u,(SELECT string_agg(CASE WHEN y=ANY(sets.v) THEN 'y' ELSE 'n' END,'' ORDER BY sets.s) FROM sets) AS suit,
          coalesce(gap.w,'{}') AS w FROM unnest(reach) y LEFT JOIN gap ON gap.u=y WHERE y=ANY(good)),
      grp AS MATERIALIZED (SELECT row_number() OVER (ORDER BY suit,w) AS nr,min(u) AS u,w,count(*)::integer AS n,ARRAY(SELECT lower(z) FROM unnest(w) z ORDER BY 1) AS starts FROM thing GROUP BY suit,w),
      ask AS MATERIALIZED (SELECT y AS d,tstzrange(a_lo[y],a_hi[y],'[)') AS w,a_hi[y] AS hi,sets.v FROM unnest(here) y JOIN sets ON sets.s=a_s[y]),
      cell AS MATERIALIZED (SELECT ask.d,grp.nr,grp.u=ANY(ask.v) AND NOT grp.w && ask.w AS ok,
          coalesce((SELECT z FROM unnest(grp.starts) z WHERE z>=ask.hi LIMIT 1),'infinity') AS after FROM ask CROSS JOIN grp)
    SELECT coalesce((SELECT array_agg(n ORDER BY nr) FROM grp),'{}'),(SELECT array_agg(line ORDER BY d) FROM (SELECT d,string_agg(CASE WHEN ok THEN 'y' ELSE 'n' END,'' ORDER BY nr) AS line FROM cell GROUP BY d) z),
      (SELECT array_agg(after ORDER BY d,nr) FROM cell) INTO size,fits,nexts;
    lo:=ARRAY(SELECT a_lo[y] FROM unnest(here) WITH ORDINALITY z(y,nr) ORDER BY nr); hi:=ARRAY(SELECT a_hi[y] FROM unnest(here) WITH ORDINALITY z(y,nr) ORDER BY nr);
    many:=ARRAY(SELECT a_n[y] FROM unnest(here) WITH ORDINALITY z(y,nr) ORDER BY nr);
    SELECT * INTO f FROM north_star_internal.booking_kind_fill(lo,hi,many,fits,size,nexts,NULL);
    IF NOT f.sure THEN
      -- As many are missing at least as on the worst day, whoever gets which thing.
      SELECT greatest(0,max(x.short)) INTO least_missing FROM north_star_internal.booking_kind_days(state,asks,universe,suits,
        north_star_internal.booking_kind_own(suits,claims),north_star_internal.booking_kind_moments(state,asks,win)) x;
      SELECT * INTO f FROM north_star_internal.booking_kind_fill(lo,hi,many,fits,size,nexts,least_missing); END IF;
    missing:=CASE WHEN f.sure THEN total-f.served ELSE f.bound END; sure:=f.sure;
    RETURN NEXT; END LOOP; END $$;

-- Day by day: whether at any moment more is missing than before, for the asks of one corner and
-- for each part of it that has things of its own. A shortage that ends in June never pays for
-- one that begins in July.
CREATE FUNCTION north_star_internal.booking_kind_days_shorter(before jsonb,after jsonb,near_b jsonb,near_a jsonb,suits_b jsonb,suits_a jsonb,universe uuid[],win tstzrange,claims text[])
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH own AS MATERIALIZED (SELECT north_star_internal.booking_kind_own(suits_a,claims) AS v),
  moment AS MATERIALIZED (SELECT north_star_internal.booking_kind_moments(before,near_b,win)||north_star_internal.booking_kind_moments(after,near_a,win) AS v)
  SELECT EXISTS (SELECT FROM own CROSS JOIN moment CROSS JOIN LATERAL north_star_internal.booking_kind_days(after,near_a,universe,suits_a,own.v,moment.v) a
    JOIN north_star_internal.booking_kind_days(before,near_b,universe,suits_b,(SELECT v FROM own),(SELECT v FROM moment)) b USING (part,at) WHERE a.short>greatest(0,b.short))
$$;

-- Whether a change leaves a kind shorter than it was, asked corner by corner around the hours it
-- touches: more places without a thing for all of their hours, or more missing on any day. Where
-- the first cannot be proved (`sure` false) the days alone decide.
CREATE FUNCTION north_star_internal.booking_kind_shorter(class_key uuid,before jsonb,after jsonb,focus tstzrange,OUT worse boolean,OUT sure boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE universe uuid[]; near_a jsonb; near_b jsonb; suits_a jsonb; suits_b jsonb; p record; b record; BEGIN
  worse:=false; sure:=true;
  near_a:=north_star_internal.booking_kind_near(after->'asks',focus);
  IF near_a='[]' THEN RETURN; END IF;
  universe:=ARRAY(SELECT DISTINCT x::uuid FROM (SELECT jsonb_array_elements_text(before->'units') UNION ALL SELECT jsonb_array_elements_text(after->'units')) y(x) ORDER BY 1);
  suits_a:=north_star_internal.booking_kind_suits(class_key,near_a,universe);
  FOR p IN SELECT * FROM north_star_internal.booking_kind_corners(after,near_a,universe,suits_a) LOOP
    sure:=sure AND p.sure;
    CONTINUE WHEN p.missing=0;
    near_b:=north_star_internal.booking_kind_near(before->'asks',p.win); suits_b:=north_star_internal.booking_kind_suits(class_key,near_b,universe);
    SELECT coalesce(sum(q.missing),0) AS missing,coalesce(bool_and(q.sure),true) AS sure INTO b
      FROM north_star_internal.booking_kind_corners(before,near_b,universe,suits_b) q WHERE q.win && p.win AND q.reach && p.reach;
    sure:=sure AND b.sure;
    worse:=(p.sure AND b.sure AND p.missing>b.missing)
      OR north_star_internal.booking_kind_days_shorter(before,after,near_b,near_a,suits_b,suits_a,universe,p.win,p.claims);
    IF worse THEN RETURN; END IF; END LOOP; END $$;

-- The solver every page and command calls (0091). For a kind with a pick the answer is the one
-- above: 0 when what is asked about fits as well as everything did before, else 1.
CREATE OR REPLACE FUNCTION north_star_internal.booking_class_solve(
  class_key uuid, decision timestamptz, focus tstzrange, blocked_units uuid[],
  extra_places integer DEFAULT 0, extra_company uuid DEFAULT NULL, extra_window tstzrange DEFAULT NULL,
  fixed_unit uuid DEFAULT NULL, excluded_unit uuid DEFAULT NULL, prior_short jsonb DEFAULT NULL, omitted_claim uuid DEFAULT NULL,
  OUT deficiency integer, OUT exact boolean, OUT place_claims uuid[], OUT place_units uuid[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE was jsonb; now_asks jsonb; hours tstzrange:=coalesce(extra_window,focus)*tstzrange(decision,NULL,'[)'); BEGIN
  IF north_star_internal.booking_kind_of(class_key) IS NULL THEN
    SELECT * INTO deficiency,exact,place_claims,place_units FROM north_star_internal.booking_solve_eligible(class_key,decision,focus,blocked_units,extra_places,
      extra_company,extra_window,fixed_unit,excluded_unit,prior_short,omitted_claim); RETURN; END IF;
  deficiency:=0; exact:=true; place_claims:='{}'; place_units:='{}';
  IF isempty(hours) OR (coalesce(extra_places,0)=0 AND fixed_unit IS NULL) THEN RETURN; END IF;
  was:=north_star_internal.booking_kind_state(class_key,decision,blocked_units,hours); now_asks:=was;
  IF extra_places>0 THEN now_asks:=jsonb_set(now_asks,'{asks}',(was->'asks')||jsonb_build_object('c',NULL,'o',extra_company,'lo',lower(hours),'hi',upper(hours),'n',extra_places)); END IF;
  IF fixed_unit IS NOT NULL THEN now_asks:=jsonb_set(now_asks,'{gaps}',(was->'gaps')||jsonb_build_object('u',fixed_unit,'lo',lower(hours),'hi',upper(hours))); END IF;
  SELECT CASE WHEN s.worse THEN 1 ELSE 0 END INTO deficiency FROM north_star_internal.booking_kind_shorter(class_key,was,now_asks,hours) s; END $$;

-- What a command keeps from before its change: for a kind with a pick its whole state, for every
-- other class 0090's answer.
CREATE OR REPLACE FUNCTION north_star_internal.booking_class_before(classes uuid[], decision timestamptz, focus tstzrange, blocked_units uuid[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(c::text,CASE WHEN north_star_internal.booking_kind_of(c) IS NOT NULL THEN north_star_internal.booking_kind_state(c,decision,blocked_units)
    ELSE (SELECT CASE WHEN s.exact THEN north_star_internal.booking_missing_places(s.place_claims,s.place_units) END
      FROM north_star_internal.booking_class_solve(c,decision,focus,blocked_units) s) END),'{}') FROM unnest(classes) c
$$;

-- Whether a kind is shorter than before. The company may want to be told and not stopped (0345).
-- A class without a pick keeps 0090's rule.
CREATE OR REPLACE FUNCTION north_star_internal.booking_class_check(classes uuid[], decision timestamptz, focus tstzrange, blocked_units uuid[], prior_answers jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c uuid; s record; kind jsonb; BEGIN
  FOREACH c IN ARRAY coalesce(classes,'{}') LOOP
    kind:=north_star_internal.booking_kind_of(c);
    IF kind IS NOT NULL THEN
      CONTINUE WHEN (kind->>'warns')::boolean;
      SELECT * INTO s FROM north_star_internal.booking_kind_shorter(c,prior_answers->c::text,north_star_internal.booking_kind_state(c,decision,blocked_units),focus);
      IF s.worse THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF;
      CONTINUE; END IF;
    SELECT * INTO s FROM north_star_internal.booking_class_solve(c,decision,focus,blocked_units,prior_short=>prior_answers->c::text);
    IF s.deficiency=0 THEN CONTINUE; END IF;
    IF NOT s.exact OR prior_answers->c::text='null'::jsonb THEN RAISE EXCEPTION 'booking.classSearchLimit'; END IF;
    RAISE EXCEPTION 'booking.classCapacityTaken'; END LOOP; END $$;

-- Which claims of a kind go short, the first who asked served first in each corner, so the same
-- loss always names the same bookings. `sure` false: more may be short than is proved; a row
-- without a claim says only that.
CREATE FUNCTION north_star_internal.booking_kind_missing(class_key uuid,decision timestamptz,blocked uuid[],focus tstzrange DEFAULT NULL)
RETURNS TABLE(claim uuid,asked integer,missing integer,sure boolean) LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE state jsonb:=north_star_internal.booking_kind_state(class_key,decision,blocked); near jsonb; universe uuid[]; suits jsonb; p record; ids uuid[]; many integer[];
  waiting jsonb; short jsonb; known integer; low integer; high integer; mid integer; done integer; got integer; BEGIN
  near:=north_star_internal.booking_kind_near(state->'asks',focus);
  IF near='[]' THEN RETURN; END IF;
  universe:=ARRAY(SELECT jsonb_array_elements_text(state->'units')::uuid); suits:=north_star_internal.booking_kind_suits(class_key,near,universe);
  FOR p IN SELECT * FROM north_star_internal.booking_kind_corners(state,near,universe,suits) LOOP
    sure:=p.sure;
    IF p.missing=0 THEN IF NOT p.sure THEN claim:=NULL; asked:=NULL; missing:=NULL; RETURN NEXT; END IF; CONTINUE; END IF;
    SELECT array_agg((v->>'c')::uuid ORDER BY h.recorded_at,h.cursor_value,h.booking_id),array_agg((v->>'n')::integer ORDER BY h.recorded_at,h.cursor_value,h.booking_id) INTO ids,many
      FROM jsonb_array_elements(near) v JOIN platform.booking_history h ON (h.booking_id,h.revision)=((v->>'c')::uuid,1) WHERE v->>'c'=ANY(p.claims);
    short:='{}'; known:=0; done:=0;
    -- The first claim with which more are missing than before; found by halving, then the next one.
    WHILE known<p.missing AND done<cardinality(ids) LOOP
      low:=done+1; high:=cardinality(ids);
      WHILE low<=high LOOP
        mid:=CASE WHEN low=high THEN low ELSE (low+high)/2 END;
        SELECT coalesce(jsonb_agg(jsonb_set(v,'{n}',to_jsonb((v->>'n')::integer-coalesce((short->>(v->>'c'))::integer,0)))),'[]') INTO waiting
          FROM jsonb_array_elements(near) v WHERE (v->>'c')::uuid=ANY(ids[1:mid]);
        SELECT coalesce(sum(q.missing),0) INTO got FROM north_star_internal.booking_kind_corners(state,waiting,universe,suits) q;
        EXIT WHEN low=high;
        IF got>0 THEN high:=mid; ELSE low:=mid+1; END IF; END LOOP;
      IF got=0 THEN claim:=NULL; asked:=NULL; missing:=NULL; sure:=false; RETURN NEXT; EXIT; END IF;
      claim:=ids[low]; asked:=many[low]; missing:=least(got,many[low]); RETURN NEXT;
      short:=short||jsonb_build_object(ids[low],missing); known:=known+missing; done:=low; END LOOP; END LOOP; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_check_class_confirm(claim platform.booking_commitments,decision timestamptz,blocked_units uuid[])
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE served record; others record; BEGIN
  IF claim.short_places>0 THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF;
  -- KIND-COUNT-1: the first who asked is served first, among those of the same days and things;
  -- the company may only want to be told.
  IF north_star_internal.booking_kind_of(claim.resource_key) IS NOT NULL THEN
    IF NOT (north_star_internal.booking_kind_of(claim.resource_key)->>'warns')::boolean AND EXISTS (SELECT FROM north_star_internal.booking_kind_missing(claim.resource_key,decision,
        blocked_units,claim.occupied_interval) x WHERE x.claim=(booking_check_class_confirm.claim).booking_id AND x.missing>0) THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF;
    RETURN; END IF;
  SELECT * INTO served FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units);
  IF served.deficiency=0 THEN RETURN; END IF;
  SELECT * INTO others FROM north_star_internal.booking_class_solve(claim.resource_key,decision,claim.occupied_interval,blocked_units,
    omitted_claim=>claim.booking_id);
  IF NOT served.exact OR NOT others.exact THEN RAISE EXCEPTION 'booking.classSearchLimit'; END IF;
  IF served.deficiency>others.deficiency THEN RAISE EXCEPTION 'booking.classCapacityTaken'; END IF; END $$;

-- How many more of a kind one booking could still get for these hours, by the very question the
-- booking is asked: as many as leave nobody shorter than now. What is wrong already is said
-- beside the number and never replaces it.
CREATE FUNCTION north_star_internal.booking_kind_answer(d platform.booking_resources,as_of timestamptz,from_time timestamptz,until_time timestamptz,
  wanted numeric,blocked_units uuid[],blocked boolean,company uuid,allowed uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE hours tstzrange:=tstzrange(from_time,until_time,'[)')*tstzrange(as_of,NULL,'[)'); state jsonb; near jsonb; universe uuid[]; s record;
  ask jsonb; suits jsonb; low integer:=0; high integer; mid integer; limited boolean:=false; short boolean:=false; BEGIN
  IF until_time>as_of AND NOT blocked THEN
    state:=north_star_internal.booking_kind_state(d.resource_key,as_of,blocked_units,hours);
    near:=north_star_internal.booking_kind_near(state->'asks',hours); universe:=ARRAY(SELECT jsonb_array_elements_text(state->'units')::uuid);
    IF near<>'[]' THEN SELECT coalesce(bool_or(x.missing>0 AND x.win && hours),false) INTO short
      FROM north_star_internal.booking_kind_corners(state,near,universe,north_star_internal.booking_kind_suits(d.resource_key,near,universe)) x; END IF;
    -- Never more than are free at any moment of these hours; mostly that many.
    ask:=jsonb_build_object('c',NULL,'o',company,'lo',lower(hours),'hi',upper(hours),'n',1,'fit',to_jsonb(allowed));
    suits:=north_star_internal.booking_kind_suits(d.resource_key,near||ask,universe);
    SELECT coalesce(min(greatest(0,-x.short)),0) INTO high FROM north_star_internal.booking_kind_days(state,near,universe,suits,
      jsonb_build_array(suits->'sets'->((suits->'of'->>'new')::integer)),north_star_internal.booking_kind_moments(state,near,hours)) x;
    mid:=high;
    WHILE low<high LOOP
      SELECT * INTO s FROM north_star_internal.booking_kind_shorter(d.resource_key,state,jsonb_set(state,'{asks}',(state->'asks')||(ask||jsonb_build_object('n',mid))),hours);
      limited:=limited OR NOT s.sure;
      IF s.worse THEN high:=mid-1; ELSE low:=mid; END IF;
      mid:=(low+high+1)/2; END LOOP; END IF;
  RETURN jsonb_build_object('recordId',d.record_id,'kind','class','unit',d.unit,'available',low::text,'fits',low>=coalesce(wanted,1),
    'shortfall',short,'conflict',short,'limit',limited,'rotating',false,
    'freeUnits',jsonb_build_array(jsonb_build_object('start',from_time,'end',until_time,'free',low::text))); END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_kind_state(uuid,timestamptz,uuid[],tstzrange),north_star_internal.booking_kind_near(jsonb,tstzrange),
  north_star_internal.booking_kind_suits(uuid,jsonb,uuid[]),north_star_internal.booking_kind_fill(timestamptz[],timestamptz[],integer[],text[],integer[],timestamptz[],integer),
  north_star_internal.booking_kind_corners(jsonb,jsonb,uuid[],jsonb),north_star_internal.booking_kind_own(jsonb,text[]),
  north_star_internal.booking_kind_days(jsonb,jsonb,uuid[],jsonb,jsonb,timestamptz[]),north_star_internal.booking_kind_moments(jsonb,jsonb,tstzrange),north_star_internal.booking_kind_days_shorter(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,uuid[],tstzrange,text[]),
  north_star_internal.booking_kind_shorter(uuid,jsonb,jsonb,tstzrange),north_star_internal.booking_kind_missing(uuid,timestamptz,uuid[],tstzrange),
  north_star_internal.booking_kind_answer(platform.booking_resources,timestamptz,timestamptz,timestamptz,numeric,uuid[],boolean,uuid,uuid[]) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_class_answer(d platform.booking_resources,as_of timestamptz,
  from_time timestamptz,until_time timestamptz,wanted numeric, blocked_units uuid[], blocked boolean) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE horizon tstzrange:=tstzrange(from_time,until_time,'[)'); s record; low integer:=0; high integer; mid integer;
  conflict boolean; limited boolean:=false; free_segments jsonb; least_free integer; seg_count integer; eligible uuid[]; BEGIN
  -- KIND-COUNT-1: the number free is what the next booking would still get.
  IF north_star_internal.booking_kind_of(d.resource_key) IS NOT NULL THEN
    RETURN north_star_internal.booking_kind_answer(d,as_of,from_time,until_time,wanted,blocked_units,blocked,d.company_id,NULL); END IF;
  eligible:=ARRAY(SELECT m.unit_key FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE m.class_key=d.resource_key AND NOT (m.unit_key=ANY(blocked_units)) AND (u.company_id IS NULL OR u.company_id=d.company_id) ORDER BY m.unit_key);
  conflict:=EXISTS (SELECT FROM north_star_internal.booking_class_demand(d.resource_key,as_of) x WHERE x.short>0 AND x.win && horizon);
  conflict:=conflict OR north_star_internal.booking_block_conflict(blocked_units,as_of,horizon)
    OR (blocked AND north_star_internal.booking_block_conflict(ARRAY[d.resource_key],as_of,horizon));
  conflict:=conflict OR EXISTS (SELECT FROM platform.booking_class_members m
    CROSS JOIN LATERAL north_star_internal.booking_unit_occupancy(ARRAY[m.unit_key],as_of) a
    WHERE m.class_key=d.resource_key AND a.win && horizon
    GROUP BY m.unit_key,a.win HAVING (SELECT count(*) FROM north_star_internal.booking_unit_occupancy(ARRAY[m.unit_key],as_of) b
      WHERE b.win @> lower(a.win*horizon))>1);
  IF until_time>as_of THEN
    SELECT * INTO s FROM north_star_internal.booking_class_solve(d.resource_key,as_of,horizon,blocked_units);
    IF s.deficiency IS NULL OR NOT s.exact THEN limited:=true; ELSIF s.deficiency>0 THEN conflict:=true; END IF;
    IF NOT conflict AND NOT limited THEN
      high:=cardinality(eligible);
      WHILE low<high LOOP
        mid:=(low+high+1)/2;
        SELECT * INTO s FROM north_star_internal.booking_class_solve(d.resource_key,as_of,horizon,blocked_units,mid,d.company_id,horizon);
        IF s.deficiency=0 THEN low:=mid;
        ELSE high:=mid-1; IF s.deficiency IS NULL OR NOT s.exact THEN limited:=true; END IF; END IF; END LOOP; END IF; END IF;
  WITH members AS (SELECT u.resource_key,u.company_id FROM platform.booking_class_members m JOIN platform.booking_resources u
      ON u.resource_key=m.unit_key WHERE m.class_key=d.resource_key AND NOT (m.unit_key=ANY(blocked_units))),
  occupied AS (SELECT o.unit_key,o.win FROM north_star_internal.booking_unit_occupancy(ARRAY(SELECT resource_key FROM members),as_of) o WHERE o.win && horizon),
  unnamed AS (SELECT x.win,x.places,x.company FROM north_star_internal.booking_class_demand(d.resource_key,as_of) x WHERE x.places>0 AND x.win && horizon),
  bounds AS (SELECT from_time AS at UNION SELECT lower(win) FROM occupied WHERE horizon @> lower(win)
    UNION SELECT upper(win) FROM occupied WHERE NOT upper_inf(win) AND horizon @> upper(win)
    UNION SELECT lower(win) FROM unnamed WHERE horizon @> lower(win)
    UNION SELECT upper(win) FROM unnamed WHERE NOT upper_inf(win) AND horizon @> upper(win)),
  cuts AS (SELECT at,coalesce(lead(at) OVER (ORDER BY at),until_time) AS upto FROM bounds),
  -- Each company's claims take its dedicated units first. Only its excess
  -- demand competes with the other companies for shared units.
  balances AS (SELECT cuts.at,cuts.upto,net.company,sum(net.n) AS balance FROM cuts
    CROSS JOIN LATERAL (SELECT m.company_id AS company,1 AS n FROM members m WHERE NOT EXISTS
      (SELECT FROM occupied o WHERE o.unit_key=m.resource_key AND o.win @> cuts.at)
      UNION ALL SELECT x.company,-x.places FROM unnamed x WHERE x.win @> cuts.at
      UNION ALL SELECT NULL::uuid,0) net GROUP BY cuts.at,cuts.upto,net.company),
  seg AS (SELECT at,upto,greatest(0,sum(CASE WHEN company IS NULL THEN balance ELSE least(balance,0) END))
    +coalesce(sum(greatest(balance,0)) FILTER (WHERE company=d.company_id),0) AS free FROM balances GROUP BY at,upto),
  marked AS (SELECT seg.*,CASE WHEN free IS DISTINCT FROM lag(free) OVER (ORDER BY at) THEN 1 ELSE 0 END AS brk FROM seg),
  grouped AS (SELECT marked.*,sum(brk) OVER (ORDER BY at) AS grp FROM marked),
  merged AS (SELECT min(at) AS s,max(upto) AS u,min(free) AS f FROM grouped GROUP BY grp)
  SELECT jsonb_agg(jsonb_build_object('start',merged.s,'end',merged.u,'free',(CASE WHEN blocked THEN 0 ELSE merged.f END)::text) ORDER BY merged.s),min(merged.f),count(*)
    INTO free_segments,least_free,seg_count FROM merged;
  IF seg_count>256 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
  IF blocked OR limited OR conflict OR until_time<=as_of THEN low:=0; END IF;
  RETURN jsonb_build_object('recordId',d.record_id,'kind','class','unit',d.unit,'available',low::text,
    'fits',low>=coalesce(wanted,1),'shortfall',conflict,'conflict',conflict,'limit',limited,
    'rotating',NOT blocked AND coalesce(least_free,0)>low,'freeUnits',coalesce(free_segments,'[]'::jsonb)); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; ops jsonb; storage jsonb; q jsonb; source_query jsonb; entity text; declared text[];
  id uuid; company uuid; d platform.booking_resources; as_of timestamptz; horizon tstzrange;
  answers jsonb:='[]'; segs jsonb; low numeric; seg_count integer;
  member_diary platform.booking_resources; member_reads record; member_class uuid; member_before record; member_after record; member_ok boolean; member_limit boolean; has_class boolean:=false; blocked_units uuid[]; blocked boolean; block_feature boolean; flag jsonb; conflict boolean;
  lifts boolean; by_kind boolean; BEGIN
  IF principal IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  IF from_time IS NULL OR until_time IS NULL OR NOT isfinite(from_time) OR NOT isfinite(until_time) OR until_time<=from_time
    OR until_time-from_time>interval '400 days' OR ids IS NULL OR cardinality(ids) NOT BETWEEN 1 AND 16
    OR array_position(ids,NULL) IS NOT NULL OR (SELECT count(DISTINCT x) FROM unnest(ids) x)<>cardinality(ids)
    OR (wanted IS NOT NULL AND NOT (wanted>0 AND wanted<'Infinity'))
    THEN RAISE EXCEPTION 'booking.invalidAvailabilityWindow'; END IF;
  SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb INTO STRICT catalog
    FROM platform.tenant_release_chunk_links c JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (c.tenant_id,c.environment_id,c.release_id)=(t,e,r) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload';
  SELECT value INTO STRICT q FROM jsonb_array_elements(catalog->'queries') WHERE value->>'queryId'=qid AND value->>'lifecycle'='active'
    AND value->>'queryType'='get' AND value->>'tier'='q2' AND value#>>'{readModel,capability,targetId}'='northstar.booking:capability.availability'
    AND value#>>'{readModel,binding}'='northstar.booking:protocol.availability_v1';
  SELECT value INTO STRICT source_query FROM jsonb_array_elements(catalog->'queries') WHERE
    value->>'queryId'=q#>>'{readModel,queries,resource,targetId}' AND value->>'lifecycle'='active' AND value->>'queryType'='get'
    AND value->>'tier'='q0' AND value->>'sourceEntityId'=q->>'sourceEntityId' AND NOT (value ? 'readModel')
    AND value->>'permissionId'<>q->>'permissionId';
  entity:=q->>'sourceEntityId';
  storage:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  ops:=north_star_internal.booking_projection(t,e,r,'operationCatalogPayload');
  block_feature:=EXISTS (SELECT FROM jsonb_array_elements(ops->'operations') op
    WHERE op->>'lifecycle'='active' AND (op->'booking' ? 'resourceBlocks' OR op->'booking' ? 'memberBlocks'));
  SELECT array_agg(DISTINCT value#>>'{booking,kind}' ORDER BY value#>>'{booking,kind}') INTO declared
    FROM jsonb_array_elements(ops->'operations') WHERE value->>'lifecycle'='active'
      AND value#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments' AND value#>>'{booking,resourceEntity}'=entity;
  IF declared IS NULL THEN RAISE EXCEPTION 'booking.invalidAvailabilityBinding'; END IF;
  -- Every candidate is checked in its own company, with both declared reads.
  FOREACH id IN ARRAY ids LOOP
    company:=north_star_internal.booking_endpoint(t,e,storage,entity,id,false);
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,source_query->>'permissionId',entity);
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,q->>'permissionId',entity);
    IF EXISTS (SELECT FROM platform.booking_resources x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,entity,id)
      AND x.company_id IS DISTINCT FROM company) THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF; END LOOP;
  -- One decision instant: the clock or the latest writer floor among the candidates.
  SELECT greatest(north_star_internal.booking_now(),coalesce(max(x.decision_floor),'-infinity')) INTO as_of FROM platform.booking_resources x
    WHERE ((x.tenant_id,x.environment_id,x.entity_id)=(t,e,entity) AND x.record_id=ANY(ids))
      OR x.resource_key IN (SELECT m.class_key FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
        WHERE (u.tenant_id,u.environment_id,u.entity_id)=(t,e,entity) AND u.record_id=ANY(ids));
  horizon:=tstzrange(from_time,until_time,'[)');
  FOR id IN SELECT x FROM unnest(ids) x ORDER BY x LOOP
    SELECT * INTO d FROM platform.booking_resources x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,entity,id);
    IF d.resource_key IS NULL THEN
      blocked:=block_feature AND north_star_internal.booking_resource_blocked(t,e,r,entity,id,
        north_star_internal.booking_endpoint(t,e,storage,entity,id,false)) IS DISTINCT FROM false;
      -- HIRE-RIGHT-1: free for hours to come, and said to be blocked now.
      lifts:=blocked AND from_time>as_of AND declared=ARRAY['unit'] AND north_star_internal.booking_block_lifts(t,e,r,entity,id,
        north_star_internal.booking_endpoint(t,e,storage,entity,id,false));
      blocked:=blocked AND NOT lifts;
      flag:=CASE WHEN block_feature THEN jsonb_build_object('blocked',blocked) ELSE '{}'::jsonb END
        ||CASE WHEN lifts THEN '{"blockedNow":true}'::jsonb ELSE '{}'::jsonb END;
      -- Never registered: no claim and no capacity row. Only a unit-only declaration is free.
      low:=CASE WHEN NOT blocked AND declared=ARRAY['unit'] THEN 1 ELSE 0 END;
      answers:=answers||jsonb_build_array(flag||jsonb_build_object('recordId',id,'kind',CASE WHEN cardinality(declared)=1 THEN declared[1] END,
        'unit',NULL,'available',low::text,'fits',low>=coalesce(wanted,1),'shortfall',false,
        'segments',jsonb_build_array(jsonb_build_object('start',from_time,'end',until_time,'remaining',low::text,'shortfall',false))));
      CONTINUE; END IF;
    SELECT m.class_key INTO member_class FROM platform.booking_class_members m WHERE m.unit_key=d.resource_key;
    FOR member_diary IN SELECT u.* FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
      WHERE m.class_key=CASE WHEN d.kind='class' THEN d.resource_key ELSE member_class END ORDER BY u.resource_key LOOP
      SELECT DISTINCT aq->>'permissionId' AS availability,src->>'permissionId' AS detail INTO STRICT member_reads
        FROM jsonb_array_elements(catalog->'queries') aq JOIN jsonb_array_elements(catalog->'queries') src
          ON src->>'queryId'=aq#>>'{readModel,queries,resource,targetId}'
        WHERE aq->>'lifecycle'='active' AND aq->>'tier'='q2' AND aq->>'queryType'='get'
          AND aq#>>'{readModel,capability,targetId}'='northstar.booking:capability.availability'
          AND aq#>>'{readModel,binding}'='northstar.booking:protocol.availability_v1'
          AND aq->>'sourceEntityId'=member_diary.entity_id AND (member_diary.entity_id<>entity OR aq->>'queryId'=qid)
          AND src->>'lifecycle'='active' AND src->>'tier'='q0' AND src->>'queryType'='get' AND NOT src ? 'readModel'
          AND src->>'sourceEntityId'=member_diary.entity_id AND src->>'permissionId'<>aq->>'permissionId'
          AND EXISTS (SELECT FROM platform.booking_resources cls CROSS JOIN jsonb_array_elements(ops->'operations') cmd
            WHERE cls.resource_key=coalesce(member_class,d.resource_key) AND cls.class_member_entity=member_diary.entity_id
              AND cmd->>'lifecycle'='active' AND cmd#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
              AND cmd#>>'{booking,bindingVersion}'='booking.class/v1' AND cmd#>>'{booking,resourceEntity}'=cls.entity_id
              AND cmd#>>'{booking,memberEntity}'=member_diary.entity_id AND cmd#>>'{booking,memberReadPermission}'=src->>'permissionId');
      company:=north_star_internal.booking_endpoint(t,e,storage,member_diary.entity_id,member_diary.record_id,false);
      IF company IS DISTINCT FROM member_diary.company_id THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
      PERFORM north_star_internal.booking_require_permission(t,e,principal,company,member_reads.detail,member_diary.entity_id);
      PERFORM north_star_internal.booking_require_permission(t,e,principal,company,member_reads.availability,member_diary.entity_id); END LOOP;
    blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[coalesce(member_class,d.resource_key)]);
    -- KIND-COUNT-1: a member of a kind with a pick is stopped as it is when booked by its name.
    by_kind:=member_class IS NOT NULL AND north_star_internal.booking_kind_of(member_class) IS NOT NULL;
    blocked:=block_feature AND (CASE WHEN member_class IS NOT NULL AND NOT by_kind THEN d.resource_key=ANY(blocked_units)
      ELSE north_star_internal.booking_resource_blocked(t,e,r,entity,id,d.company_id) IS DISTINCT FROM false END);
    -- HIRE-RIGHT-1: the same for a unit that is booked by itself.
    lifts:=blocked AND from_time>as_of AND d.kind='unit' AND (member_class IS NULL OR by_kind)
      AND north_star_internal.booking_block_lifts(t,e,r,entity,id,d.company_id);
    blocked:=blocked AND NOT lifts;
    flag:=CASE WHEN block_feature THEN jsonb_build_object('blocked',blocked) ELSE '{}'::jsonb END
      ||CASE WHEN lifts THEN '{"blockedNow":true}'::jsonb ELSE '{}'::jsonb END;
    IF d.kind='class' THEN
      answers:=answers||jsonb_build_array(flag||north_star_internal.booking_class_answer(d,as_of,from_time,until_time,wanted,blocked_units,blocked));
      has_class:=true; CONTINUE; END IF;
    conflict:=blocked AND north_star_internal.booking_block_conflict(ARRAY[d.resource_key],as_of,horizon);
    -- LOST-UNIT-2: one of a kind that is lost is not offered, whatever its record says.
    blocked:=blocked OR by_kind AND north_star_internal.booking_unit_lost(d.resource_key);
    IF block_feature THEN flag:=flag||jsonb_build_object('conflict',conflict); END IF;
    WITH demand AS MATERIALIZED (
      SELECT CASE WHEN c.state='inUse' AND upper(c.occupied_interval)<=as_of THEN tstzrange(lower(c.occupied_interval),NULL,'[)')
        ELSE c.occupied_interval END AS win,coalesce(c.out_quantity,c.quantity) AS qty
      FROM platform.booking_commitments c WHERE c.resource_key=d.resource_key AND c.state IN ('hold','confirmed','inUse')
        AND NOT (c.state='hold' AND c.deadline<=as_of)
        AND (c.occupied_interval && horizon OR (c.state='inUse' AND upper(c.occupied_interval)<=as_of))),
    cap AS MATERIALIZED (SELECT k.valid_from,k.valid_to,k.quantity FROM platform.booking_pool_capacity k
      WHERE k.resource_key=d.resource_key AND tstzrange(k.valid_from,k.valid_to,'[)') && horizon),
    bounds AS (
      SELECT from_time AS at UNION SELECT lower(win) FROM demand WHERE horizon @> lower(win)
      UNION SELECT upper(win) FROM demand WHERE NOT upper_inf(win) AND horizon @> upper(win)
      UNION SELECT valid_from FROM cap WHERE horizon @> valid_from
      UNION SELECT valid_to FROM cap WHERE valid_to IS NOT NULL AND horizon @> valid_to),
    cuts AS (SELECT at,coalesce(lead(at) OVER (ORDER BY at),until_time) AS upto FROM bounds),
    seg AS (SELECT at,upto,
      CASE WHEN d.kind='unit' THEN 1 ELSE coalesce((SELECT k.quantity FROM cap k WHERE tstzrange(k.valid_from,k.valid_to,'[)') @> at),0) END
        -coalesce((SELECT sum(m.qty) FROM demand m WHERE m.win @> at),0) AS remaining FROM cuts),
    marked AS (SELECT seg.*,CASE WHEN remaining IS DISTINCT FROM lag(remaining) OVER (ORDER BY at) THEN 1 ELSE 0 END AS brk FROM seg),
    grouped AS (SELECT marked.*,sum(brk) OVER (ORDER BY at) AS grp FROM marked),
    merged AS (SELECT min(at) AS s,max(upto) AS u,min(remaining) AS rem FROM grouped GROUP BY grp)
    SELECT jsonb_agg(jsonb_build_object('start',s,'end',u,'remaining',round(CASE WHEN blocked THEN 0 ELSE greatest(rem,0) END,d.quantity_scale)::text,'shortfall',rem<0) ORDER BY s),
      min(rem),count(*) INTO segs,low,seg_count FROM merged;
    IF seg_count>256 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
    -- F6: a class member is free only if its class keeps every promise with it taken.
    member_ok:=true; member_limit:=false;
    SELECT m.class_key INTO member_class FROM platform.booking_class_members m WHERE m.unit_key=d.resource_key;
    IF NOT blocked AND member_class IS NOT NULL AND until_time>as_of AND low>0 THEN
      SELECT * INTO member_before FROM north_star_internal.booking_class_solve(member_class,as_of,horizon,blocked_units);
      SELECT * INTO member_after FROM north_star_internal.booking_class_solve(member_class,as_of,horizon,blocked_units,0,NULL,horizon,d.resource_key,
        prior_short=>CASE WHEN member_before.exact THEN north_star_internal.booking_missing_places(member_before.place_claims,member_before.place_units) END);
      member_ok:=coalesce(member_after.deficiency=0,false);
      member_limit:=NOT member_ok AND NOT (member_after.exact AND member_before.exact); END IF;
    IF blocked OR NOT member_ok THEN low:=least(low,0); END IF;
    answers:=answers||jsonb_build_array(flag||jsonb_build_object('recordId',id,'kind',d.kind,'unit',d.unit,
      'available',round(greatest(low,0),d.quantity_scale)::text,'fits',member_ok AND low>=coalesce(wanted,1),'shortfall',low<0,'segments',segs)
      ||CASE WHEN member_class IS NOT NULL THEN jsonb_build_object('classMember',true,'limit',member_limit) ELSE '{}'::jsonb END); END LOOP;
  RETURN jsonb_build_object('schemaVersion',CASE WHEN has_class THEN 'booking.availability/v2' ELSE 'booking.availability/v1' END,'asOf',as_of,
    'window',jsonb_build_object('start',from_time,'end',until_time),'quantity',coalesce(wanted,1)::text,'resources',answers);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

CREATE OR REPLACE FUNCTION platform.booking_availability(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,wanted numeric,hold_operation text,work uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  base jsonb; rules jsonb; b jsonb; condition_binding jsonb; storage jsonb; entity text; item jsonb; offers jsonb:='[]';
  rid uuid; company uuid; work_company uuid; cls uuid; as_of timestamptz; offer_window tstzrange;
  blocked uuid[]; allowed uuid[]; total record; cuts timestamptz[]; i integer; part record; segments jsonb; least_free integer; BEGIN
  base:=north_star_internal.booking_availability(r,fence_number,qid,ids,from_time,until_time,wanted);
  SELECT q->>'sourceEntityId' INTO STRICT entity FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries') q
    WHERE q->>'queryId'=qid;
  rules:=north_star_internal.booking_eligibility_rules(t,e,r);
  IF hold_operation IS NULL AND work IS NULL THEN
    IF EXISTS (SELECT FROM jsonb_array_elements(rules) rule WHERE rule->>'resourceEntity'=entity)
      THEN RAISE EXCEPTION 'booking.eligibilityWorkRequired'; END IF;
    RETURN north_star_internal.booking_stock_shown(t,e,r,entity,base); END IF;
  SELECT op->'booking' INTO STRICT b FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'operationId'=hold_operation AND op->>'lifecycle'='active' AND op#>>'{booking,operation}'='hold'
      AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND op#>>'{booking,bindingVersion}'='booking.commitment/v1' AND op#>>'{booking,resourceEntity}'=entity;
  storage:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  work_company:=north_star_internal.booking_endpoint(t,e,storage,b->>'ownerEntity',work,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,work_company,b->>'ownerReadPermission',b->>'ownerEntity');
  condition_binding:=north_star_internal.booking_eligibility_rule(rules,b);
  as_of:=(base->>'asOf')::timestamptz; offer_window:=tstzrange(from_time,until_time,'[)');
  FOR item IN SELECT value FROM jsonb_array_elements(base->'resources') LOOP
    rid:=(item->>'recordId')::uuid;
    IF item->>'kind' IS NOT NULL AND item->>'kind'<>b->>'kind' THEN CONTINUE; END IF;
    company:=north_star_internal.booking_endpoint(t,e,storage,entity,rid,false);
    IF company IS NOT NULL AND company IS DISTINCT FROM work_company THEN CONTINUE; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,b->>'resourceReadPermission',entity);
    IF item->>'kind' IS NULL THEN
      -- No diary exists and the released hold disambiguates the resource kind.
      item:=item||jsonb_build_object('kind',b->>'kind');
      IF b->>'kind'='unit' AND NOT coalesce((item->>'blocked')::boolean,false) THEN
        item:=jsonb_set(item||jsonb_build_object('available','1','fits',coalesce(wanted,1)<=1),'{segments,0,remaining}','"1"'); END IF; END IF;
    IF b->>'kind'<>'class' THEN
      IF NOT north_star_internal.booking_eligible(t,e,r,storage,condition_binding,work,work_company,entity,rid,company) THEN CONTINUE; END IF;
    ELSIF item->>'kind'='class' AND item ? 'freeUnits' THEN
      SELECT resource_key INTO STRICT cls FROM platform.booking_resources WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,entity,rid);
      blocked:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[cls]);
      allowed:=north_star_internal.booking_eligible_members(t,e,r,storage,b,work,work_company,cls);
      -- KIND-COUNT-1: the same one sum, of what suits this work.
      IF north_star_internal.booking_kind_of(cls) IS NOT NULL THEN
        SELECT north_star_internal.booking_kind_answer(x,as_of,from_time,until_time,wanted,blocked,coalesce((item->>'blocked')::boolean,false),work_company,allowed)||
            (item-ARRAY['available','fits','conflict','shortfall','limit','rotating','freeUnits']) INTO STRICT item FROM platform.booking_resources x WHERE x.resource_key=cls;
        offers:=offers||jsonb_build_array(item); CONTINUE; END IF;
      SELECT * INTO total FROM north_star_internal.booking_work_capacity(cls,as_of,offer_window,blocked,allowed,work_company);
      SELECT ARRAY(SELECT DISTINCT at FROM (
        SELECT from_time AS at UNION ALL SELECT until_time UNION ALL
        SELECT unnest(ARRAY[lower(o.win),upper(o.win)]) FROM north_star_internal.booking_unit_occupancy(
          ARRAY(SELECT unit_key FROM platform.booking_class_members WHERE class_key=cls),as_of) o WHERE o.win && offer_window
        UNION ALL SELECT unnest(ARRAY[lower(x.win),upper(x.win)]) FROM north_star_internal.booking_class_demand(cls,as_of) x
          WHERE x.places>0 AND x.win && offer_window) changes WHERE at BETWEEN from_time AND until_time ORDER BY at LIMIT 258) INTO cuts;
      IF cardinality(cuts)>257 THEN RAISE EXCEPTION 'booking.availabilityLimit'; END IF;
      segments:='[]'; least_free:=NULL;
      FOR i IN 1..cardinality(cuts)-1 LOOP
        SELECT * INTO part FROM north_star_internal.booking_work_capacity(cls,as_of,tstzrange(cuts[i],cuts[i+1],'[)'),blocked,allowed,work_company);
        IF (item->>'blocked')::boolean THEN part.available:=0; END IF;
        least_free:=least(least_free,part.available);
        IF segments#>>'{-1,free}'=part.available::text THEN
          segments:=jsonb_set(segments,'{-1,end}',to_jsonb(cuts[i+1]));
        ELSE segments:=segments||jsonb_build_array(jsonb_build_object('start',cuts[i],'end',cuts[i+1],'free',part.available::text)); END IF;
        total.limited:=total.limited OR part.limited; END LOOP;
      total.limited:=total.limited OR (item->>'limit')::boolean;
      IF (item->>'blocked')::boolean OR (item->>'conflict')::boolean OR total.limited THEN total.available:=0; END IF;
      item:=item||jsonb_build_object('available',total.available::text,'fits',total.available>=coalesce(wanted,1),
        'limit',total.limited,'rotating',least_free>total.available,'freeUnits',segments); END IF;
    offers:=offers||jsonb_build_array(item); END LOOP;
  RETURN jsonb_set(base,'{resources}',offers);
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- ---- The pick, and another count ----

-- Whether two records of one type are lines of the same record.
CREATE FUNCTION north_star_internal.booking_same_parent(t uuid,e uuid,storage jsonb,entity text,one uuid,other uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tab text; col text; same boolean; BEGIN
  SELECT value->>'physicalTableName' INTO tab FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity;
  SELECT value#>>'{relationColumn,physicalName}' INTO col FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'sourceEntityId'=entity AND value->>'ownership'='parentScopedChild' LIMIT 1;
  IF tab IS NULL OR col IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT count(DISTINCT %1$I)=1 AND count(%1$I)=2 FROM north_star_module.%2$I WHERE tenant_id=$1 AND environment_id=$2
    AND record_id IN ($3,$4)',col,tab) INTO same USING t,e,one,other;
  RETURN coalesce(same,false); END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_same_parent(uuid,uuid,jsonb,text,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_apply_class(t uuid,e uuid,r uuid,fence_number bigint,op jsonb,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  class_binding jsonb:=op->'booking'; command text:=class_binding->>'operation'; action text:=op->>'operationId';
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  storage jsonb:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  member_binding jsonb; owner_id uuid:=(input->>'recordId')::uuid; class_record uuid;
  unit_record uuid:=(input->>'resourceId')::uuid; from_record uuid:=(input->>'fromResourceId')::uuid;
  expected_rev integer:=(input->>'expectedRevision')::integer;
  class_diary platform.booking_resources; unit_diary platform.booking_resources; from_diary platform.booking_resources;
  d platform.booking_resources; keys uuid[]; endpoint_keys uuid[]; owner_company uuid; company uuid; class_key uuid;
  owner_row platform.booking_owner_cursors; approval platform.booking_approval_grants; prior_receipt platform.booking_receipts;
  policy_version text; owner_table text; owner_revision bigint; decision timestamptz; calendar jsonb; term record;
  prior_fact platform.booking_commitments; fact platform.booking_commitments; place platform.booking_commitments;
  released platform.booking_commitments; prior_answers jsonb; now_answer record; auto boolean:=false; readmit boolean:=false;
  endpoint record; plans jsonb; pins uuid[]; missing jsonb; affected record; change_op jsonb; blocked_units uuid[];
  -- KIND-COUNT-1: the record that takes the picked one by name, and that role's own Hold.
  into_id uuid:=coalesce((nullif(input->>'intoRecordId',''))::uuid,owner_id); into_row platform.booking_owner_cursors; named jsonb;
  places integer; parents uuid[]; denied uuid[]:='{}'; denied_short integer:=0; latest integer; change text; result jsonb; receipt uuid:=gen_random_uuid(); BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF command IS NULL OR command NOT IN ('assignUnit','releaseUnit','addMember','removeMember','recordOutage','chooseUnit','changeCount')
    OR class_binding->>'kind' IS DISTINCT FROM 'class' OR class_binding->>'memberEntity' IS NULL OR class_binding->>'memberReadPermission' IS NULL
    OR (command IN ('addMember','removeMember') AND class_binding->>'ownerEntity' IS DISTINCT FROM class_binding->>'resourceEntity')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  IF command='chooseUnit' THEN
    SELECT value INTO named FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'operationId'=class_binding#>>'{names,holdOperationId}' AND value->>'lifecycle'='active';
    IF named#>>'{booking,operation}' IS DISTINCT FROM 'hold' OR named#>>'{booking,kind}' IS DISTINCT FROM 'unit'
      OR (named#>>'{booking,slotId}',named#>>'{booking,ownerEntity}',named#>>'{booking,resourceEntity}') IS DISTINCT FROM
        (class_binding#>>'{names,slotId}',class_binding->>'ownerEntity',class_binding->>'memberEntity')
      THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    IF unit_record IS NULL THEN RAISE EXCEPTION 'booking.kindPickRequired'; END IF; END IF;
  member_binding:=jsonb_build_object('resourceEntity',class_binding->>'memberEntity','kind','unit','unit',class_binding->>'unit','scale',0);
  -- Discovery reads identities only; everything is rechecked under the locks below.
  IF command IN ('assignUnit','releaseUnit','chooseUnit','changeCount') THEN
    SELECT dc.record_id INTO STRICT class_record FROM platform.booking_commitments f
      JOIN platform.booking_resources dc USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid) AND f.kind='class'
        AND (o.entity_id,o.record_id,f.slot_id,dc.entity_id)=(class_binding->>'ownerEntity',owner_id,class_binding->>'slotId',class_binding->>'resourceEntity');
  ELSIF command IN ('addMember','removeMember') THEN class_record:=owner_id; END IF;

  -- F3: a unit chosen for the caller is picked before any lock, then locked with its class
  -- in one ascending statement and rechecked. The class row is never held while waiting on it.
  IF command='assignUnit' AND unit_record IS NULL THEN
    auto:=true;
    SELECT (b.result->>'unitId')::uuid INTO unit_record FROM platform.booking_receipts b
      WHERE (b.tenant_id,b.environment_id,b.request_key,b.actor_id,b.operation_id)=(t,e,key,principal,action) AND NOT b.system_expiry;
    IF unit_record IS NULL THEN
    SELECT u.record_id INTO unit_record FROM platform.booking_commitments f JOIN platform.booking_resources cls ON cls.resource_key=f.resource_key JOIN platform.booking_resources u
      ON u.resource_key=north_star_internal.booking_class_pick(f,greatest(north_star_internal.booking_now(),cls.decision_floor),
        north_star_internal.booking_blocked_members(t,e,r,ARRAY[cls.resource_key]))
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid); END IF; END IF;
  IF from_record IS NOT NULL AND (command<>'assignUnit' OR from_record=unit_record) THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  FOR endpoint IN SELECT v.* FROM (VALUES (class_binding,class_record,'class'),(member_binding,unit_record,'unit'),
    (member_binding,from_record,'from')) v(binding,id,role) WHERE v.id IS NOT NULL
    ORDER BY v.binding->>'resourceEntity',v.id,v.role LOOP
    d:=north_star_internal.booking_register_resource(t,e,storage,endpoint.binding,endpoint.id);
    CASE endpoint.role WHEN 'class' THEN class_diary:=d; WHEN 'unit' THEN unit_diary:=d; ELSE from_diary:=d; END CASE; END LOOP;
  keys:=array_remove(ARRAY[class_diary.resource_key,unit_diary.resource_key,from_diary.resource_key],NULL);
  IF cardinality(keys)=0 THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  endpoint_keys:=keys; keys:=north_star_internal.booking_lock_diaries(keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  IF command='recordOutage' THEN
    -- The class lock stabilizes the possible parents, including anonymous demand.
    -- Lock their module records and ancestor scopes in the ordinary endpoint order.
    SELECT jsonb_agg(jsonb_build_object('binding',jsonb_build_object('ownerEntity',x.entity,'resourceEntity',unit_diary.entity_id),
      'member',jsonb_build_object('recordId',x.id),'target',unit_record)) INTO plans FROM (
      SELECT class_binding->>'ownerEntity' AS entity,owner_id AS id
      UNION SELECT o.entity_id,o.record_id FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key)
        WHERE c.resource_key=ANY(keys) AND c.kind='class' AND c.state IN ('hold','confirmed')) x;
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,plans);
  ELSIF command='chooseUnit' THEN
    -- The record that asked and the one that takes it, in the same one order.
    SELECT jsonb_agg(jsonb_build_object('binding',jsonb_build_object('ownerEntity',class_binding->>'ownerEntity','resourceEntity',x.entity),
      'member',jsonb_build_object('recordId',x.owner),'target',x.id)) INTO plans FROM (
      SELECT DISTINCT o.id AS owner,v.entity,v.id FROM unnest(ARRAY[owner_id,into_id]) o(id)
        CROSS JOIN (VALUES (class_binding->>'resourceEntity',class_record),(class_binding->>'memberEntity',unit_record)) v(entity,id)) x;
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,plans);
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,class_binding->>'ownerEntity',owner_id,endpoint_keys); END IF;
  owner_company:=north_star_internal.booking_endpoint(t,e,storage,class_binding->>'ownerEntity',owner_id,false);
  IF into_id<>owner_id THEN
    -- Onto another line of the same record only: same company, same parent.
    IF north_star_internal.booking_endpoint(t,e,storage,class_binding->>'ownerEntity',into_id,false) IS DISTINCT FROM owner_company
      OR NOT north_star_internal.booking_same_parent(t,e,storage,class_binding->>'ownerEntity',owner_id,into_id)
      THEN RAISE EXCEPTION 'booking.kindOtherRecord'; END IF; END IF;
  policy_version:=platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',class_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,class_binding->>'ownerReadPermission',class_binding->>'ownerEntity');
  -- Each endpoint in its own stored company. A claim or an outage may use a unit that is
  -- shared or the owner's (F5); a class may hold shared units and its own company's units.
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(endpoint_keys) ORDER BY resource_key LOOP
    company:=north_star_internal.booking_endpoint(t,e,storage,d.entity_id,d.record_id,false);
    IF company IS DISTINCT FROM d.company_id OR (d.kind,d.unit,d.quantity_scale) IS DISTINCT FROM
      (CASE WHEN d.resource_key=class_diary.resource_key THEN 'class' ELSE 'unit' END,class_binding->>'unit',0)
      OR (company IS NOT NULL AND company IS DISTINCT FROM owner_company
        AND NOT (command IN ('addMember','removeMember') AND owner_company IS NULL))
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,
      CASE WHEN d.resource_key=class_diary.resource_key THEN class_binding->>'resourceReadPermission' ELSE class_binding->>'memberReadPermission' END,d.entity_id); END LOOP;
  SELECT g.* INTO approval FROM platform.booking_approval_grants g WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
    AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)=
      (t,e,principal,r,fence_number,action,key,booking_apply_class.input,actor->>'channel') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
  actor:=actor||jsonb_build_object('approvingHumanId',approval.human_id);
  SELECT * INTO prior_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior_receipt.actor_id,prior_receipt.operation_id,prior_receipt.input,prior_receipt.release_id)
      IS DISTINCT FROM (principal,action,input,r) THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    IF auto AND prior_receipt.result->>'unitId' IS DISTINCT FROM unit_record::text THEN
      RAISE EXCEPTION 'booking.endpointChanged' USING ERRCODE='40001'; END IF;
    RETURN prior_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=class_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (input->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
  IF command='changeCount' AND NOT north_star_internal.booking_owner_state_allowed(t,e,storage,class_binding->>'ownerEntity','changeInterval',op->'precondition',owner_id)
    THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
  IF command='chooseUnit' THEN
    -- The stages in which the role books are asked of the record that takes it.
    IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,class_binding->>'ownerEntity','hold',named->'precondition',into_id)
      THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,class_binding->>'ownerEntity',owner_company,into_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT into_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,class_binding->>'ownerEntity',into_id); END IF;
  IF command NOT IN ('addMember','removeMember') THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,class_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,class_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key IN (owner_row.owner_key,into_row.owner_key) OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(d.resource_key,decision); END LOOP;
  /* Refusals return a typed result, so due history commits even when the command loses. */ BEGIN
    IF class_diary.resource_key IS NOT NULL THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,class_diary.resource_key,class_binding); END IF;
    IF command IN ('assignUnit','releaseUnit','chooseUnit','changeCount') THEN
      SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
        (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,class_diary.resource_key);
      IF prior_fact.state NOT IN ('hold','confirmed','inUse') THEN RAISE EXCEPTION 'booking.closed'; END IF;
      IF expected_rev IS DISTINCT FROM prior_fact.revision THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF prior_fact.state='inUse' OR upper(prior_fact.occupied_interval)<=decision THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      SELECT count(*) INTO places FROM platform.booking_commitments p
        WHERE (p.tenant_id,p.environment_id,p.parent_id)=(t,e,prior_fact.booking_id) AND p.state<>'cancelled'; END IF;
    CASE command
    WHEN 'assignUnit' THEN
      IF unit_diary.resource_key IS NULL THEN RAISE EXCEPTION 'booking.classUnitTaken'; END IF;
      IF NOT EXISTS (SELECT FROM platform.booking_class_members m WHERE (m.unit_key,m.class_key)=(unit_diary.resource_key,class_diary.resource_key))
        THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
      PERFORM north_star_internal.booking_require_unblocked(t,e,r,class_diary.entity_id,class_diary.record_id,class_diary.company_id);
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
      IF auto AND unit_diary.resource_key=ANY(blocked_units) THEN RAISE EXCEPTION 'booking.tryAgain'; END IF;
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units);
      IF from_diary.resource_key IS NOT NULL THEN
        UPDATE platform.booking_commitments SET state='cancelled' WHERE (tenant_id,environment_id,parent_id,resource_key)=
          (t,e,prior_fact.booking_id,from_diary.resource_key) AND state<>'cancelled' RETURNING * INTO released;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.classUnitNotAssigned'; END IF;
        places:=places-1; END IF;
      IF prior_fact.quantity-prior_fact.short_places-places<=0 THEN
        IF prior_fact.short_places=0 THEN RAISE EXCEPTION 'booking.classFullyAssigned'; END IF;
        readmit:=true; END IF;
      UPDATE platform.booking_commitments SET revision=revision+1,short_places=short_places-CASE WHEN readmit THEN 1 ELSE 0 END
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,parent_id,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES (t,e,fact.owner_key,fact.slot_id,unit_diary.resource_key,'unit',unit_diary.resource_key,fact.booking_id,
          fact.fulfilment_mode,fact.binding,fact.calendar,fact.entered_interval,fact.agreed_interval,fact.occupied_interval,1,
          unit_diary.unit,fact.state,fact.deadline,fact.revision) RETURNING * INTO STRICT place;
      /* The witness may be stale by the time the locks are held: an auto-pick retries. */ BEGIN
        PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units,prior_answers);
      EXCEPTION WHEN raise_exception THEN IF auto AND SQLERRM='booking.classCapacityTaken' THEN RAISE EXCEPTION 'booking.tryAgain'; END IF; RAISE; END;
      result:=north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id],fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('placeId',place.booking_id,'unitId',unit_record,'placesNamed',places+1,'shortPlaces',fact.short_places));
      IF released.booking_id IS NOT NULL THEN
        INSERT INTO platform.booking_class_assignments VALUES (t,e,fact.booking_id,fact.revision,released.booking_id,released.resource_key,'released',input->>'reason',decision); END IF;
      INSERT INTO platform.booking_class_assignments VALUES (t,e,fact.booking_id,fact.revision,place.booking_id,place.resource_key,
        CASE WHEN readmit THEN 'readmitted' ELSE 'assigned' END,input->>'reason',decision);
      RETURN result;
    WHEN 'chooseUnit' THEN
      IF NOT EXISTS (SELECT FROM platform.booking_class_members m WHERE (m.unit_key,m.class_key)=(unit_diary.resource_key,class_diary.resource_key))
        THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
      IF prior_fact.quantity-prior_fact.short_places-places<=0 THEN RAISE EXCEPTION 'booking.classFullyAssigned'; END IF;
      -- Its stage, its days off and times out of service are asked as of a Hold by name (0293, 0197).
      IF EXISTS (SELECT FROM north_star_internal.booking_member_arrivals(t,e,north_star_internal.booking_kind_of(class_diary.resource_key),ARRAY[unit_diary.resource_key]) x
        WHERE x.arrives>greatest(lower(prior_fact.occupied_interval),decision)) THEN RAISE EXCEPTION 'booking.kindNotArrived'; END IF;
      -- LOST-UNIT-2: nobody is promised one that is lost.
      IF north_star_internal.booking_unit_lost(unit_diary.resource_key) THEN RAISE EXCEPTION 'booking.resourceBlocked'; END IF;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units);
      -- One less is asked for before one more is booked by name: the count never sees both.
      UPDATE platform.booking_commitments SET revision=revision+1,quantity=CASE WHEN quantity>1 THEN quantity-1 ELSE quantity END,
          state=CASE WHEN quantity>1 THEN state ELSE 'cancelled' END
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES (t,e,into_row.owner_key,named#>>'{booking,slotId}',unit_diary.resource_key,'unit',unit_diary.resource_key,
          named#>>'{booking,fulfilmentMode}',named->'booking',prior_fact.calendar,prior_fact.entered_interval,prior_fact.agreed_interval,
          prior_fact.occupied_interval,1,unit_diary.unit,prior_fact.state,prior_fact.deadline,1) RETURNING * INTO STRICT place;
      PERFORM north_star_internal.booking_check_remaining(unit_diary,decision,
        tstzrange(greatest(decision,lower(place.occupied_interval)),upper(place.occupied_interval),'[)'));
      PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units,prior_answers);
      RETURN north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id,place.booking_id],place.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('unitId',unit_record,'stillAsked',CASE WHEN fact.state='cancelled' THEN 0 ELSE fact.quantity::integer END));
    WHEN 'changeCount' THEN
      IF (input->>'quantity') IS NULL OR NOT pg_input_is_valid(input->>'quantity','numeric') THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
      IF (input->>'quantity')::numeric NOT BETWEEN 1 AND 100000 OR trunc((input->>'quantity')::numeric)<>(input->>'quantity')::numeric
        OR (input->>'quantity')::numeric=prior_fact.quantity THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
      -- Where the company asks by kind no more, what was asked for never grows.
      IF (input->>'quantity')::numeric>prior_fact.quantity AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') x
        WHERE x->>'lifecycle'='active' AND x#>>'{booking,operation}'='chooseUnit' AND x#>>'{booking,slotId}'=class_binding->>'slotId' AND x->'booking' ? 'ended')
        THEN RAISE EXCEPTION 'booking.kindEnded'; END IF;
      PERFORM north_star_internal.booking_require_unblocked(t,e,r,class_diary.entity_id,class_diary.record_id,class_diary.company_id);
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units);
      UPDATE platform.booking_commitments SET revision=revision+1,quantity=(input->>'quantity')::numeric
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      IF fact.quantity>prior_fact.quantity THEN
        PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,prior_fact.occupied_interval,blocked_units,prior_answers); END IF;
      RETURN north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id],fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('stillAsked',fact.quantity::integer));
    WHEN 'releaseUnit' THEN
      UPDATE platform.booking_commitments SET state='cancelled' WHERE (tenant_id,environment_id,parent_id,resource_key)=
        (t,e,prior_fact.booking_id,unit_diary.resource_key) AND state<>'cancelled' RETURNING * INTO released;
      IF NOT FOUND THEN RAISE EXCEPTION 'booking.classUnitNotAssigned'; END IF;
      UPDATE platform.booking_commitments SET revision=revision+1
        WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      result:=north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id],fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('placeId',released.booking_id,'unitId',unit_record,'placesNamed',places-1,'shortPlaces',fact.short_places));
      INSERT INTO platform.booking_class_assignments VALUES (t,e,fact.booking_id,fact.revision,released.booking_id,released.resource_key,'released',input->>'reason',decision);
      RETURN result;
    WHEN 'addMember','removeMember' THEN
      IF unit_diary.resource_key IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
      IF nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.reasonRequired'; END IF;
      SELECT coalesce(max(mc.revision),0) INTO latest FROM platform.booking_class_membership_changes mc
        WHERE (mc.tenant_id,mc.environment_id,mc.class_key)=(t,e,class_diary.resource_key);
      -- KIND-COUNT-1: `asNow`, whatever else joined or left the kind since the page was read.
      IF input->'asNow' IS DISTINCT FROM 'true'::jsonb AND expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='addMember' THEN
        -- One class per unit: the unit key is the membership's primary key.
        IF EXISTS (SELECT FROM platform.booking_class_members WHERE unit_key=unit_diary.resource_key) THEN RAISE EXCEPTION 'booking.classMemberExists'; END IF;
        INSERT INTO platform.booking_class_member_rows (tenant_id,environment_id,unit_key,class_key,added_revision)
          VALUES (t,e,unit_diary.resource_key,class_diary.resource_key,latest+1);
        change:='added';
      ELSE
        IF NOT EXISTS (SELECT FROM platform.booking_class_members m WHERE (m.unit_key,m.class_key)=(unit_diary.resource_key,class_diary.resource_key))
          THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
        IF EXISTS (SELECT FROM platform.booking_commitments p WHERE p.resource_key=unit_diary.resource_key AND p.parent_id IS NOT NULL
          AND p.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.classMemberAssigned'; END IF;
        -- F2: the class must still keep every promise without this member.
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_diary.resource_key]);
        prior_answers:=north_star_internal.booking_class_before(ARRAY[class_diary.resource_key],decision,tstzrange(decision,NULL,'[)'),blocked_units);
        UPDATE platform.booking_class_member_rows SET removed_revision=latest+1 WHERE unit_key=unit_diary.resource_key AND removed_revision IS NULL;
        PERFORM north_star_internal.booking_class_check(ARRAY[class_diary.resource_key],decision,tstzrange(decision,NULL,'[)'),blocked_units,prior_answers);
        change:='removed'; END IF;
      INSERT INTO platform.booking_class_membership_changes VALUES (t,e,class_diary.resource_key,latest+1,unit_diary.resource_key,change,input->>'reason',decision,receipt);
      RETURN north_star_internal.booking_evidence(t,e,r,actor,action,key,input,receipt,class_diary.resource_key,latest+1,
        CASE WHEN latest>0 THEN jsonb_build_object('membershipRevision',latest) END,
        jsonb_build_object('membershipRevision',latest+1,'unitKey',unit_diary.resource_key,'change',change),decision,'booking.membershipChanged',
        jsonb_build_object('classKey',class_diary.resource_key,'membershipRevision',latest+1,'unitKey',unit_diary.resource_key,'change',change),
        jsonb_build_object('resourceKey',class_diary.resource_key,'revision',latest+1,'unitKey',unit_diary.resource_key,'change',change));
    WHEN 'recordOutage' THEN
      SELECT m.class_key INTO class_key FROM platform.booking_class_members m WHERE m.unit_key=unit_diary.resource_key;
      IF class_key IS NULL OR NOT (class_key=ANY(keys)) THEN RAISE EXCEPTION 'booking.classMemberRequired'; END IF;
      IF nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.reasonRequired'; END IF;
      IF expected_rev IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',calendar,decision,NULL);
      PERFORM north_star_internal.booking_bind_class(t,e,r,class_key,class_binding);
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,ARRAY[class_key]);
      prior_answers:=north_star_internal.booking_class_before(ARRAY[class_key],decision,term.occupied,blocked_units);
      -- Physical possession survives the outage. Its overlap is a visible conflict.
      -- F4: the outage always records. A place whose owner the caller may not change in
      -- that owner's own company stays on the unit and reads as a conflict with the
      -- outage (never healthy); only authorized owners lose or re-home places.
      FOR affected IN SELECT DISTINCT c.booking_id,c.slot_id,c.binding,o.entity_id,o.record_id,o.company_id
        FROM platform.booking_commitments p JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
        JOIN platform.booking_owner_cursors o ON o.owner_key=c.owner_key
        WHERE p.resource_key=unit_diary.resource_key AND p.parent_id IS NOT NULL AND p.state IN ('hold','confirmed')
          AND p.occupied_interval && term.occupied ORDER BY c.booking_id LOOP
        IF NOT north_star_internal.booking_outage_owner_allowed(t,e,r,storage,principal,class_binding,unit_diary.entity_id,
          affected.entity_id,affected.record_id,affected.company_id,affected.slot_id,affected.binding)
          THEN denied:=denied||affected.booking_id; END IF; END LOOP;
      WITH released_pins AS (UPDATE platform.booking_commitments p SET state='cancelled'
        WHERE p.resource_key=unit_diary.resource_key AND p.parent_id IS NOT NULL AND p.state IN ('hold','confirmed')
          AND p.occupied_interval && term.occupied AND NOT (p.parent_id=ANY(denied)) RETURNING p.booking_id)
        SELECT ARRAY(SELECT booking_id FROM released_pins ORDER BY booking_id) INTO pins;
      IF cardinality(pins)>64 THEN RAISE EXCEPTION 'booking.lockSetLimit'; END IF;
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES (t,e,owner_row.owner_key,class_binding->>'slotId',unit_diary.resource_key,'unit',unit_diary.resource_key,
          class_binding->>'fulfilmentMode',class_binding,calendar,input->'interval',term.agreed,term.occupied,1,unit_diary.unit,'confirmed',
          upper(term.occupied),1) RETURNING * INTO STRICT fact;
      SELECT * INTO now_answer FROM north_star_internal.booking_class_solve(class_key,decision,term.occupied,blocked_units,
        prior_short=>prior_answers->class_key::text);
      -- An incomplete search is reported explicitly. Only an exact witness decides
      -- which customers lose places; persisted shorts never migrate between claims.
      missing:=CASE WHEN now_answer.exact THEN north_star_internal.booking_missing_places(now_answer.place_claims,now_answer.place_units)
        ELSE '{}'::jsonb END;
      parents:=ARRAY(SELECT p.parent_id FROM platform.booking_commitments p WHERE p.booking_id=ANY(pins)
        UNION SELECT jsonb_object_keys(missing)::uuid ORDER BY 1);
      FOR affected IN SELECT c.booking_id,c.revision,c.slot_id,c.binding,o.entity_id,o.record_id,o.company_id
        FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key)
        WHERE c.booking_id=ANY(parents) ORDER BY c.booking_id LOOP
        IF affected.booking_id=ANY(denied) OR NOT north_star_internal.booking_outage_owner_allowed(t,e,r,storage,principal,class_binding,
          unit_diary.entity_id,affected.entity_id,affected.record_id,affected.company_id,affected.slot_id,affected.binding) THEN
          -- An unauthorized owner with no released pin keeps its claim unchanged; the
          -- class read reports its unhomed place as a conflict.
          denied:=denied||affected.booking_id; CONTINUE; END IF;
        UPDATE platform.booking_commitments SET revision=revision+1,
          short_places=short_places+coalesce((missing->>affected.booking_id::text)::integer,0)
          WHERE booking_id=affected.booking_id AND revision=affected.revision;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRevision'; END IF; END LOOP;
      parents:=ARRAY(SELECT x FROM unnest(parents) x WHERE NOT (x=ANY(denied)) ORDER BY x);
      SELECT coalesce(sum(m.value::integer),0) INTO denied_short FROM jsonb_each_text(missing) m WHERE m.key::uuid=ANY(denied);
      missing:=missing-ARRAY(SELECT x::text FROM unnest(denied) x);
      INSERT INTO platform.booking_class_assignments SELECT t,e,p.parent_id,c.revision,p.booking_id,p.resource_key,'released',input->>'reason',decision
        FROM platform.booking_commitments p JOIN platform.booking_commitments c ON c.booking_id=p.parent_id WHERE p.booking_id=ANY(pins);
      -- Name the released pin in assignment history when that claim lost a place.
      -- Anonymous losses are recorded by count in the same claim revision.
      INSERT INTO platform.booking_class_assignments SELECT t,e,p.parent_id,c.revision,p.booking_id,p.resource_key,'short',input->>'reason',decision
        FROM platform.booking_commitments p JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
        WHERE p.booking_id=ANY(pins) AND missing ? p.parent_id::text;
      result:=north_star_internal.booking_record_set(t,e,ARRAY[fact.booking_id]||parents,fact.booking_id,r,actor,action,key,input,decision,decision,
        jsonb_build_object('releasedPlaces',cardinality(pins),'shortPlaces',(SELECT coalesce(sum(value::integer),0) FROM jsonb_each_text(missing)),
          'conflictPlaces',denied_short+(SELECT count(*) FROM platform.booking_commitments p WHERE p.resource_key=unit_diary.resource_key
            AND p.parent_id IS NOT NULL AND p.state IN ('hold','confirmed','inUse') AND (p.occupied_interval && term.occupied
              OR (p.state='inUse' AND upper(p.occupied_interval)<=decision AND tstzrange(lower(p.occupied_interval),NULL,'[)') && term.occupied))),
          'limit',NOT now_answer.exact));
      RETURN result; END CASE;
  EXCEPTION WHEN exclusion_violation THEN
      RETURN jsonb_build_object('refused',CASE WHEN command IN ('assignUnit','chooseUnit') THEN 'booking.classUnitTaken' ELSE 'booking.noLongerAvailable' END);
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); END IF;
      IF SQLERRM LIKE '%booking_class_member_current%' THEN RETURN jsonb_build_object('refused','booking.classMemberExists'); END IF; RAISE;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- ---- Stock under what is asked for by kind ----

-- The kinds of 0345 of which this place keeps things of this item, asked for or not: the first
-- request may be in flight.
CREATE FUNCTION north_star_internal.booking_kinds_kept(t uuid,e uuid,r uuid,c uuid,item uuid,place uuid) RETURNS uuid[]
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE link jsonb; more uuid[]; kept uuid[]:='{}'; BEGIN
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') LOOP
    EXECUTE format('SELECT array_agg(DISTINCT m.class_key) FROM north_star_module.%I u
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$6,u.record_id)
        JOIN platform.booking_class_members m ON m.unit_key=d.resource_key
        WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I,u.%I)=($1,$2,$3,$4,$5) AND u.archived_at IS NULL',
      link->>'tab',link->>'item',link->>'place') INTO more USING t,e,c,item,place,link->>'entity';
    kept:=kept||coalesce(more,'{}'); END LOOP;
  -- What the release says of its kinds is read only where a thing here belongs to one.
  IF cardinality(kept)=0 THEN RETURN kept; END IF;
  RETURN ARRAY(SELECT DISTINCT x FROM unnest(kept) x WHERE north_star_internal.booking_kind_of(x) IS NOT NULL ORDER BY x); END $$;

-- Pieces that leave this place, or are promised to an order here: refused where a kind is then
-- shorter than it was with them, unless the company only wants to be told. Under the kinds' rows.
CREATE FUNCTION north_star_internal.booking_kind_stock_keep(t uuid,e uuid,r uuid,c uuid,item uuid,place uuid,pieces numeric,numbers jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE k uuid; plan jsonb; decision timestamptz; now_state jsonb; was_state jsonb; s record; asked bigint; BEGIN
  FOREACH k IN ARRAY north_star_internal.booking_kinds_kept(t,e,r,c,item,place) LOOP
    plan:=north_star_internal.booking_kind_of(k);
    CONTINUE WHEN (plan->>'warns')::boolean;
    SELECT greatest(north_star_internal.booking_now(),d.decision_floor) INTO decision FROM platform.booking_resources d WHERE d.resource_key=k;
    now_state:=north_star_internal.booking_kind_state(k,decision,north_star_internal.booking_kind_blocked(t,e,k,plan,NULL,NULL,0,NULL));
    CONTINUE WHEN now_state->'asks'='[]';
    was_state:=north_star_internal.booking_kind_state(k,decision,north_star_internal.booking_kind_blocked(t,e,k,plan,item,place,pieces,numbers));
    CONTINUE WHEN now_state->'out'=was_state->'out';
    SELECT * INTO s FROM north_star_internal.booking_kind_shorter(k,was_state,now_state,NULL);
    CONTINUE WHEN NOT s.worse;
    -- Never what another company asks of a kind both use.
    SELECT coalesce(sum((v->>'n')::integer),0) INTO asked FROM jsonb_array_elements(now_state->'asks') v WHERE v->>'o'=booking_kind_stock_keep.c::text;
    RAISE EXCEPTION USING MESSAGE='stock.askedByKind',DETAIL=jsonb_build_object('itemId',item,'locationId',place,'asked',asked::text)::text; END LOOP; END $$;

-- What this transaction took from one place beyond what it took from reservations, in all and of
-- each number. A reservation it used, or let go, was never free.
CREATE FUNCTION north_star_internal.booking_kind_moved(t uuid,e uuid,r uuid,c uuid,root regclass,cols jsonb,item uuid,place uuid,OUT pieces numeric,OUT numbers jsonb)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE k jsonb:=north_star_internal.booked_stock_plan(t,e,r)->'reservation'; reserved text:='SELECT NULL::text,0::numeric WHERE false'; BEGIN
  IF k<>'null' THEN reserved:=format('SELECT %9$s,CASE WHEN h.%2$I=$6 THEN h.%3$I ELSE h.%3$I-b.%1$I END FROM north_star_module.%4$I h
      JOIN north_star_module.%5$I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%6$I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,$3) AND (h.%7$I::text,h.%8$I::text)=($4::text,$5::text) AND h.archived_at IS NULL
        AND (h.%2$I=$6 AND age(h.xmin)<=0 OR h.%2$I=ANY($7) AND age(b.xmin)<=0)',k->>'left',k->>'state',k->>'quantity',k->>'tab',k->>'kept',k->>'of',k->>'item',k->>'place',
      CASE WHEN k->>'number' IS NULL THEN 'NULL::text' ELSE format('north_star_internal.stock_number_key(h.%I::text)',k->>'number') END); END IF;
  EXECUTE format('WITH took AS (SELECT %5$s AS number,-m.%1$I AS n FROM %2$s m
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%3$I,m.%4$I)=($1,$2,$3,$4,$5) AND m.archived_at IS NULL AND age(m.xmin)<=0),
    held(number,n) AS (%6$s),
    sums AS (SELECT number,sum(n) AS n FROM (SELECT number,n FROM took UNION ALL SELECT number,-n FROM held) x WHERE number<>'''' GROUP BY 1)
    SELECT greatest(0,coalesce((SELECT sum(n) FROM took),0)-coalesce((SELECT sum(n) FROM held),0)),coalesce((SELECT jsonb_object_agg(number,n) FROM sums WHERE n>0),''{}'')',
    cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId',CASE WHEN cols->>'trackingNumber' IS NULL THEN 'NULL::text' ELSE format('m.%I::text',cols->>'trackingNumber') END,reserved)
    INTO pieces,numbers USING t,e,c,item,place,k->>'released',ARRAY(SELECT jsonb_array_elements_text(CASE WHEN k<>'null' THEN k->'live' ELSE '[]' END)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_kinds_kept(uuid,uuid,uuid,uuid,uuid,uuid),
  north_star_internal.booking_kind_stock_keep(uuid,uuid,uuid,uuid,uuid,uuid,numeric,jsonb),
  north_star_internal.booking_kind_moved(uuid,uuid,uuid,uuid,regclass,jsonb,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_left(t uuid,e uuid,r uuid,c uuid,root regclass,cols jsonb,item uuid,place uuid,
  OUT held bigint,OUT on_hand numeric,OUT reserved numeric,OUT used boolean,OUT turned boolean)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.booked_stock_plan(t,e,r); link jsonb; k jsonb:=plan->'reservation'; own text:='false'; let_go numeric; anew numeric; taken numeric; asked uuid[]; patience text; BEGIN
  held:=0; reserved:=0; used:=false; turned:=false;
  -- Never "is anything booked yet" here: the first booking may be in flight.
  IF plan->'links'='[]' AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a JOIN platform.booking_commitments f
      ON (f.tenant_id,f.environment_id,f.booking_id::text)=(a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')
      WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.company_id)=(t,e,c) AND f.state='inUse')
    THEN RETURN; END IF;
  -- A booking being made right now of a unit kept here holds the unit's row. Never
  -- wait for it: this posting already holds the item, and the two could stop each
  -- other. A hand-over or return of this item here is already kept out by the
  -- stock locks; a unit kept elsewhere is no concern of this posting.
  FOR link IN SELECT value FROM jsonb_array_elements(plan->'links') LOOP BEGIN
      EXECUTE format('SELECT FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I,u.%I)=($1,$2,$3,$4,$5)
        AND u.archived_at IS NULL ORDER BY u.record_id FOR SHARE NOWAIT',link->>'tab',link->>'item',link->>'place') USING t,e,c,item,place;
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'stock.bookingChanging'; END; END LOOP;
  -- KIND-COUNT-1: things kept here may belong to a kind, whose bookings by kind, the first one
  -- too, and other sales take turns under its row. Only a moment: a hand-over may hold it and
  -- want this item; less than the time after which PostgreSQL looks for a deadlock.
  asked:=north_star_internal.booking_kinds_kept(t,e,r,c,item,place);
  IF cardinality(asked)>0 THEN BEGIN
      patience:=current_setting('lock_timeout'); PERFORM set_config('lock_timeout','700ms',true);
      PERFORM FROM platform.booking_resources k WHERE k.resource_key=ANY(asked) ORDER BY k.resource_key FOR NO KEY UPDATE;
      PERFORM set_config('lock_timeout',patience,true);
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'stock.bookingChanging'; END; END IF;
  SELECT count(*) INTO held FROM north_star_internal.booking_stock_held(t,e,r,c,item,place) h;
  IF held=0 AND cardinality(asked)=0 THEN RETURN; END IF;
  -- age(xmin)<=0: written by this transaction. Others are kept out by the stock locks.
  EXECUTE format('SELECT coalesce(sum(m.%1$I),0),coalesce(-sum(m.%1$I) FILTER (WHERE m.%1$I<0 AND age(m.xmin)<=0),0) FROM %2$s m
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%3$I,m.%4$I)=($1,$2,$3,$4,$5) AND m.archived_at IS NULL',
    cols->>'quantityDelta',root,cols->>'itemId',cols->>'locationId') INTO on_hand,taken USING t,e,c,item,place;
  IF k='null' THEN RETURN; END IF;
  -- The coverage row says when a hold was let go: a later move may still rewrite
  -- the reason of a hold released long ago.
  IF k->>'for' IS NOT NULL THEN own:=format('h.%I IS NOT NULL AND age(b.xmin)<=0',k->>'for'); END IF;
  EXECUTE format('SELECT coalesce(sum(b.%1$I) FILTER (WHERE h.%2$I=ANY($6)),0),coalesce(bool_or(age(b.xmin)<=0) FILTER (WHERE h.%2$I=ANY($6)),false),
      coalesce(sum(h.%3$I) FILTER (WHERE h.%2$I=$7 AND %4$s),0),coalesce(sum(b.%1$I) FILTER (WHERE h.%2$I=ANY($6) AND %4$s),0)
      FROM north_star_module.%5$I h
      JOIN north_star_module.%6$I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%7$I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id)=($1,$2,$3) AND (h.%8$I::text,h.%9$I::text)=($4::text,$5::text)
        AND h.archived_at IS NULL AND (h.%2$I=ANY($6) OR h.%2$I=$7 AND age(h.xmin)<=0)',k->>'left',k->>'state',k->>'quantity',own,
      k->>'tab',k->>'kept',k->>'of',k->>'item',k->>'place')
    INTO reserved,used,let_go,anew USING t,e,c,item,place,ARRAY(SELECT jsonb_array_elements_text(k->'live')),k->>'released';
  turned:=let_go>0 AND taken+anew<=let_go; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_keep(moved jsonb,root regclass) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=(moved->>'tenant_id')::uuid; e uuid:=(moved->>'environment_id')::uuid; c uuid:=(moved->>'legal_entity_id')::uuid;
  r uuid; cols jsonb; item uuid; place uuid; s record; beyond record; n text; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  SELECT value INTO cols FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts')
    WHERE to_regclass(format('north_star_module.%I',key))=root;
  IF NOT (moved->>(cols->>'quantityDelta'))::numeric<0 IS TRUE OR moved->>(cols->>'sourceType')='stockCount' THEN RETURN; END IF;
  IF pg_input_is_valid(moved->>(cols->>'sourceId'),'uuid') AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL
      AND a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,(moved->>(cols->>'sourceId'))::uuid)) THEN RETURN; END IF;
  item:=(moved->>(cols->>'itemId'))::uuid; place:=(moved->>(cols->>'locationId'))::uuid;
  s:=north_star_internal.booking_stock_left(t,e,r,c,root,cols,item,place);
  -- KIND-COUNT-1: also where nothing is booked by its name.
  IF NOT coalesce(s.turned,false) THEN
    SELECT * INTO beyond FROM north_star_internal.booking_kind_moved(t,e,r,c,root,cols,item,place);
    PERFORM north_star_internal.booking_kind_stock_keep(t,e,r,c,item,place,beyond.pieces,beyond.numbers); END IF;
  IF s.held=0 THEN RETURN; END IF;
  n:=moved->>(cols->>'trackingNumber');
  IF n IS NOT NULL THEN PERFORM north_star_internal.booking_number_keep(t,e,r,c,root,cols,item,place,n,NOT s.used AND NOT s.turned); END IF;
  IF s.on_hand<s.held THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBooking',item,place,s.held,s.on_hand,s.reserved); END IF;
  IF NOT s.used AND NOT s.turned AND s.on_hand<s.held+s.reserved
    THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBookingAndOrders',item,place,s.held,s.on_hand,s.reserved); END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.reservation_stock_keep() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; r uuid; plan jsonb; k jsonb; fact record; made record; s record; back boolean; BEGIN
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  plan:=north_star_internal.booked_stock_plan(t,e,r); k:=plan->'reservation';
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(plan->'facts') LIMIT 1;
  IF k='null' OR fact IS NULL THEN RETURN NULL; END IF;
  FOR made IN EXECUTE format('SELECT h.legal_entity_id AS c,h.%I::text::uuid AS item,h.%I::text::uuid AS place,%s AS number,b.%I AS pieces FROM north_star_module.%I h
      JOIN north_star_module.%I b ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.%I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE (h.tenant_id,h.environment_id)=($1,$2) AND h.record_id::text=$3 AND h.archived_at IS NULL AND h.%I=$4 AND b.%I>0 AND age(b.xmin)<=0',
      k->>'item',k->>'place',CASE WHEN k->>'number' IS NULL THEN 'NULL::text' ELSE format('h.%I::text',k->>'number') END,k->>'left',k->>'tab',k->>'kept',k->>'of',k->>'state',k->>'left') USING t,e,NEW.record_id::text,k#>>'{live,0}' LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I,m.%I)=($1,$2,$3,$4,$5)
      AND m.%I>0 AND age(m.xmin)<=0)',fact.tab,fact.cols->>'itemId',fact.cols->>'locationId',fact.cols->>'quantityDelta')
      INTO back USING t,e,made.c,made.item,made.place;
    IF back THEN CONTINUE; END IF;
    s:=north_star_internal.booking_stock_left(t,e,r,made.c,format('north_star_module.%I',fact.tab)::regclass,fact.cols,made.item,made.place);
    IF NOT s.turned THEN PERFORM north_star_internal.booking_kind_stock_keep(t,e,r,made.c,made.item,made.place,made.pieces,
      CASE WHEN north_star_internal.stock_number_key(made.number)<>'' THEN jsonb_build_object(north_star_internal.stock_number_key(made.number),made.pieces) END); END IF;
    IF s.held>0 AND NOT s.turned AND north_star_internal.stock_number_key(made.number)<>'' THEN PERFORM north_star_internal.booking_number_keep(
      t,e,r,made.c,format('north_star_module.%I',fact.tab)::regclass,fact.cols,made.item,made.place,north_star_internal.stock_number_key(made.number),true); END IF;
    IF s.held>0 AND NOT s.turned AND s.on_hand-s.reserved<s.held
      THEN PERFORM north_star_internal.booking_stock_refuse('stock.heldByBooking',made.item,made.place,s.held,s.on_hand,s.reserved); END IF; END LOOP;
  RETURN NULL; END $$;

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

-- The same question as booking_require_permission, answered instead of refused.
CREATE FUNCTION north_star_internal.booking_may(t uuid,e uuid,actor uuid,company uuid,permission text,resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT permission IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,actor)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company) AND (g.permission_id,g.resource_id)=(permission,resource))
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_may(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC;

-- The bookings by kind that can no longer be served, for whoever may see how many are free. A
-- booking is named only to a person who may read the record and its bookings; of the others only
-- the number is said. `owner` or `kind` narrows it to one record. `more`: kinds not looked at;
-- `closed`: kinds of which this person may not see how many are free; `loose`: things of the
-- counted types that belong to no kind, said where all kinds are asked about.
CREATE FUNCTION platform.booking_kind_short(r uuid,fence_number bigint,company uuid,owner uuid,kind uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; plan jsonb; one record; n bigint;
  ops jsonb; queries jsonb; d record; short record; f record; as_of timestamptz; named boolean;
  rows jsonb:='[]'; loose jsonb:='[]'; hidden integer:=0; unsure integer:=0; closed integer:=0; more boolean:=false; doubt boolean; seen integer:=0; BEGIN
  IF principal IS NULL OR company IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  plan:=north_star_internal.booking_kind_plan(t,e);
  IF plan='{}' THEN RETURN NULL; END IF;
  SELECT jsonb_agg(op->'booking') INTO ops FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='chooseUnit';
  queries:=north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries';
  FOR d IN SELECT c.*,(SELECT b->>'resourceReadPermission' FROM jsonb_array_elements(ops) b WHERE b->>'resourceEntity'=c.entity_id LIMIT 1) AS reads,
      (SELECT q->>'permissionId' FROM jsonb_array_elements(queries) q WHERE q->>'lifecycle'='active' AND q->>'sourceEntityId'=c.entity_id
        AND q#>>'{readModel,capability,targetId}'='northstar.booking:capability.availability' LIMIT 1) AS counts
      FROM platform.booking_resources c WHERE (c.tenant_id,c.environment_id,c.kind)=(t,e,'class') AND plan ? c.entity_id
        AND (c.company_id IS NULL OR c.company_id=booking_kind_short.company) AND (booking_kind_short.kind IS NULL OR c.record_id=booking_kind_short.kind)
        AND EXISTS (SELECT FROM platform.booking_commitments x JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE x.resource_key=c.resource_key AND x.kind='class' AND x.state IN ('hold','confirmed')
            AND (booking_kind_short.owner IS NULL OR o.record_id=booking_kind_short.owner))
      ORDER BY c.entity_id,c.record_id LIMIT 201 LOOP
    seen:=seen+1;
    IF seen>200 THEN more:=true; EXIT; END IF;
    -- For a kind that every company uses the right is asked in the company one works in.
    IF NOT north_star_internal.booking_may(t,e,principal,coalesce(d.company_id,company),d.reads,d.entity_id)
      OR NOT north_star_internal.booking_may(t,e,principal,coalesce(d.company_id,company),d.counts,d.entity_id) THEN closed:=closed+1; CONTINUE; END IF;
    as_of:=greatest(north_star_internal.booking_now(),d.decision_floor); doubt:=false;
    FOR short IN SELECT * FROM north_star_internal.booking_kind_missing(d.resource_key,as_of,north_star_internal.booking_blocked_members(t,e,r,ARRAY[d.resource_key])) LOOP
      doubt:=doubt OR NOT short.sure; CONTINUE WHEN short.missing IS NULL;
      SELECT x.agreed_interval,x.slot_id,x.binding,o.entity_id AS owner_type,o.record_id AS owner_id,o.company_id INTO f
        FROM platform.booking_commitments x JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE x.booking_id=short.claim;
      -- Another company's booking of a shared kind is not this company's to know.
      CONTINUE WHEN f.company_id IS DISTINCT FROM booking_kind_short.company
        OR (booking_kind_short.owner IS NOT NULL AND f.owner_id<>booking_kind_short.owner);
      named:=north_star_internal.booking_may(t,e,principal,f.company_id,f.binding->>'ownerReadPermission',f.owner_type)
        AND north_star_internal.booking_may(t,e,principal,f.company_id,(SELECT q->>'permissionId' FROM jsonb_array_elements(queries) q
          WHERE q->>'lifecycle'='active' AND q->>'sourceEntityId'=f.owner_type
            AND q#>>'{readModel,capability,targetId}'='northstar.booking:capability.owner_usage' LIMIT 1),f.owner_type);
      IF NOT named THEN hidden:=hidden+short.missing; CONTINUE; END IF;
      rows:=rows||jsonb_build_array(jsonb_build_object('kindEntity',d.entity_id,'kindId',d.record_id,'ownerEntity',f.owner_type,
        'ownerId',f.owner_id,'slotId',f.slot_id,'bookingId',short.claim,'start',lower(f.agreed_interval),'end',upper(f.agreed_interval),
        'asked',short.asked,'missing',short.missing)); END LOOP;
    unsure:=unsure+doubt::integer; END LOOP;
  IF owner IS NULL AND kind IS NULL THEN
    FOR one IN SELECT DISTINCT ON (b->>'memberEntity') b->>'memberEntity' AS entity,b->>'memberReadPermission' AS reads,plan->(b->>'resourceEntity') AS p
        FROM jsonb_array_elements(ops) b ORDER BY b->>'memberEntity' LOOP
      CONTINUE WHEN NOT north_star_internal.booking_may(t,e,principal,company,one.reads,one.entity);
      EXECUTE format('SELECT count(*) FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id)=($1,$2) AND m.archived_at IS NULL AND %s
          AND NOT EXISTS (SELECT FROM platform.booking_class_members x JOIN platform.booking_resources u ON u.resource_key=x.unit_key
            WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=($1,$2,$4,m.record_id))',one.p->>'tab',
        CASE WHEN (one.p->>'owned')::boolean THEN 'm.legal_entity_id=$3' ELSE '$3 IS NOT NULL' END) INTO n USING t,e,company,one.entity;
      IF n>0 THEN loose:=loose||jsonb_build_array(jsonb_build_object('entityId',one.entity,'count',n)); END IF; END LOOP; END IF;
  RETURN jsonb_build_object('short',rows,'hidden',hidden,'unsure',unsure,'closed',closed,'more',more,'loose',loose); END $$;
REVOKE ALL ON FUNCTION platform.booking_kind_short(uuid,bigint,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_kind_short(uuid,bigint,uuid,uuid,uuid) TO north_star_runtime;

-- 0259 whole, plus where stock is asked for by kind, for the list of the day (PICK-LIST-1).
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_shown(t uuid,e uuid,r uuid,entity text,base jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE unit_table text; link jsonb; asked jsonb; companies uuid[]; exchanged jsonb; reader uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  -- Asked about one unit, its own page: where it was on bookings that were exchanged.
  IF jsonb_array_length(base->'resources')=1 THEN
    exchanged:=north_star_internal.booking_unit_exchanges(t,e,entity,(base#>>'{resources,0,recordId}')::uuid);
    IF exchanged IS NOT NULL THEN base:=base||jsonb_build_object('exchanged',exchanged,
      'zone',(SELECT c.time_zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t)); END IF; END IF;
  SELECT x INTO link FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') x WHERE x->>'entity'=entity LIMIT 1;
  unit_table:=link->>'tab';
  IF unit_table IS NULL THEN RETURN base; END IF;
  -- From the unit itself: one nobody ever booked is not known to the booking engine.
  EXECUTE format('SELECT array_agg(DISTINCT u.legal_entity_id) FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id)=($1,$2)
    AND u.record_id::text IN (SELECT item->>''recordId'' FROM jsonb_array_elements($3) item)',unit_table) INTO companies USING t,e,base->'resources';
  -- KIND-COUNT-1: where things of a kind are kept of which some are asked for by kind and must not
  -- be missed: a slip there may be refused although nothing is booked by its name. Only what the
  -- company of those things asks itself: another one never gets them, and nobody reads of it here.
  IF north_star_internal.booking_kind_plan(t,e)<>'{}' THEN
    EXECUTE format('WITH kept AS MATERIALIZED (SELECT DISTINCT u.%1$I AS item,u.%2$I AS place,u.legal_entity_id AS company,m.class_key FROM north_star_module.%3$I u
          JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$4,u.record_id)
          JOIN platform.booking_class_members m ON m.unit_key=d.resource_key
          WHERE (u.tenant_id,u.environment_id)=($1,$2) AND u.legal_entity_id=ANY($3) AND u.archived_at IS NULL AND u.%1$I IS NOT NULL AND u.%2$I IS NOT NULL),
        kinds AS MATERIALIZED (SELECT k.class_key,k.company FROM (SELECT DISTINCT class_key,company FROM kept) k WHERE NOT (north_star_internal.booking_kind_of(k.class_key)->>''warns'')::boolean
          AND EXISTS (SELECT FROM north_star_internal.booking_class_demand(k.class_key,north_star_internal.booking_now()) x WHERE x.company=k.company AND x.places>0 AND NOT isempty(x.win)))
      SELECT jsonb_agg(DISTINCT jsonb_build_object(''itemId'',kept.item,''locationId'',kept.place)) FROM kept JOIN kinds USING (class_key,company)',
      link->>'item',link->>'place',unit_table) INTO asked USING t,e,companies,entity; END IF;
  RETURN base||(WITH company AS (SELECT unnest(companies) AS company_id),
        held AS (SELECT h.item_id,h.location_id,count(*) AS n,(jsonb_agg(jsonb_build_object('recordId',h.record_id,'out',h.is_out) ORDER BY h.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_held(t,e,r,company.company_id,NULL,NULL) h WHERE h.entity_id=entity GROUP BY 1,2),
        numbered AS (SELECT u.item_id,u.location_id,jsonb_agg(jsonb_strip_nulls(jsonb_build_object('number',u.number,'recordId',u.record_id,'out',u.is_out,
            'from',f.since,'work',f.work)) ORDER BY u.number,u.record_id) AS numbers
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_numbers(t,e,r,company.company_id,NULL,NULL,NULL) u
          CROSS JOIN LATERAL north_star_internal.booking_number_for(t,e,reader,u.entity_id,u.record_id) f WHERE u.entity_id=entity GROUP BY 1,2),
        loose AS (SELECT b.item_id,count(*) AS n,(jsonb_agg(b.record_id ORDER BY b.record_id)) AS units
          FROM company CROSS JOIN LATERAL north_star_internal.booking_stock_booked(t,e,r,company.company_id,NULL,NULL) b
          WHERE b.entity_id=entity AND (b.item_id IS NULL OR b.location_id IS NULL) GROUP BY 1)
      SELECT jsonb_build_object('stock',jsonb_build_object(
        'places',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'locationId',location_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]'))||CASE WHEN numbers IS NULL THEN '{}' ELSE jsonb_build_object('numbers',numbers) END
          ORDER BY item_id,location_id),'[]') FROM held LEFT JOIN numbered USING (item_id,location_id)),
        'uncounted',(SELECT coalesce(jsonb_agg(jsonb_build_object('itemId',item_id,'count',n,'units',
          jsonb_path_query_array(units,'$[0 to 9]')) ORDER BY item_id),'[]') FROM loose))||CASE WHEN asked IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('askedByKind',asked) END)); END $$;

-- 0088's lock of what a record has booked, before a list of steps takes the stock: it took the things
-- and not their kinds, so two lists with two things of one kind could stop each other. CREATE OR
-- REPLACE keeps the grant.
CREATE OR REPLACE FUNCTION platform.lock_record_allocations(entity text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  PERFORM FROM platform.booking_resources d
   WHERE d.tenant_id=north_star_internal.trusted_tenant_id() AND d.environment_id=north_star_internal.trusted_environment_id()
     AND ((d.entity_id,d.record_id)=(entity,record) OR EXISTS
       (SELECT FROM platform.booking_owner_cursors o JOIN platform.booking_commitments f USING (tenant_id,environment_id,owner_key)
         WHERE (o.tenant_id,o.environment_id,o.entity_id,o.record_id)=(d.tenant_id,d.environment_id,entity,record)
           AND f.resource_key=d.resource_key AND f.state IN ('hold','confirmed','inUse'))
       -- KIND-COUNT-1: and the kinds of the things it has booked, as each step by its own button takes them.
       OR d.resource_key=ANY(ARRAY(SELECT m.class_key FROM platform.booking_owner_cursors o JOIN platform.booking_commitments f USING (tenant_id,environment_id,owner_key)
         JOIN platform.booking_class_members m ON m.unit_key=f.resource_key
         WHERE (o.tenant_id,o.environment_id,o.entity_id,o.record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record)
           AND f.state IN ('hold','confirmed','inUse')))
       OR EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
         WHERE m.class_key=d.resource_key AND (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=(d.tenant_id,d.environment_id,entity,record)))
   ORDER BY d.resource_key FOR UPDATE OF d; END $$;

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
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
      ('addDerivedValue','$.**.savedRecords'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
