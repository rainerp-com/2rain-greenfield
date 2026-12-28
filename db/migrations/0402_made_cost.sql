-- MADE-COST-1, part 3: a cost rate by any field of the hour, the closest match wins.
--
-- A rate line (0220) named a person. It may now also say what the hour was: a choice its clock asked at
-- the end, a choice or a link of the record it ran on; and it may leave the person out. No table, right,
-- role or grant is new; the three functions a login may call keep their names, arguments and checks.
--
-- Which line counts, for one hour: its day is reached, it names nobody or this person, and everything it
-- says fits. Of those the one that says most; then the one that names the person; then the latest day; then
-- the one written last. A line of before says nothing but the person, so an older design and its figures
-- are what they were.
--
-- What the hour was: the answer its clock got, where one was given, else what the record says now. A record
-- merged into another one is that other one, for the rates written before the merge too.

ALTER TABLE platform.labour_rate_lines ALTER COLUMN worker_record_id DROP NOT NULL,
  ADD COLUMN matches jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(matches)='object'),
  -- Whose cost it tells: a line that names a person, by itself or by a link to somebody who works or signs
  -- in, is that person's. It is kept with the line, so a later design cannot make it anybody's.
  ADD COLUMN names_person boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT labour_rate_lines_person CHECK (names_person OR worker_record_id IS NULL);

-- What an hour's clock was answered, each as a list of one.
CREATE FUNCTION north_star_internal.labour_rate_said(t uuid,e uuid,entry uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(w.about,jsonb_build_array(w.value)),'{}') FROM (SELECT DISTINCT ON (x.about) x.about,x.value
      FROM platform.time_entry_words x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(t,e,entry) ORDER BY x.about,x.seq DESC) w
    WHERE w.value IS NOT NULL $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_said(uuid,uuid,uuid) FROM PUBLIC;

-- A record and all that were merged into it (0257, as 0280 reads it): one brought back since has a later
-- document, so its merge stands no more.
CREATE FUNCTION north_star_internal.labour_rate_names(t uuid,e uuid,target_entity text,target text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE found text[] := ARRAY[target]; more text[] := ARRAY[target]; BEGIN
  LOOP
    SELECT coalesce(array_agg(DISTINCT d.record_id),'{}') INTO more FROM platform.trust_business_change_documents d
        CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE (d.tenant_id,d.environment_id,d.record_type)=(t,e,target_entity) AND d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb
        AND c->>'fieldId'='mergedInto' AND c#>>'{newState,value}'=ANY(more) AND d.record_id<>ALL(found)
        AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents l
          WHERE (l.tenant_id,l.environment_id,l.record_type,l.record_id)=(d.tenant_id,d.environment_id,d.record_type,d.record_id)
            AND l.revision>d.revision);
    EXIT WHEN more='{}';
    found := found||more; END LOOP;
  RETURN to_jsonb(found); END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_names(uuid,uuid,text,text) FROM PUBLIC;

-- What the record says of everything a rate of this block names.
CREATE FUNCTION north_star_internal.labour_rate_facts(t uuid,e uuid,r uuid,block text,entity text,record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE storage jsonb; spec jsonb; other jsonb; facts jsonb := '{}'; about text; col text; said text; BEGIN
  FOR about IN SELECT DISTINCT k FROM platform.labour_rate_lines l CROSS JOIN LATERAL jsonb_object_keys(l.matches) k
      WHERE (l.tenant_id,l.environment_id,l.block_id)=(t,e,block) ORDER BY k LOOP
    storage := coalesce(storage,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'));
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity;
    other := NULL;
    SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(spec->'columns') WHERE value->>'canonicalFieldId'=about;
    IF col IS NULL THEN
      SELECT x.value#>>'{relationColumn,physicalName}',y.value INTO col,other FROM jsonb_array_elements(storage->'relations') x
        JOIN jsonb_array_elements(storage->'entities') y ON y.value->>'entityId'=x.value->>'targetEntityId'
        WHERE x.value->>'relationId'=about AND x.value->>'sourceEntityId'=entity; END IF;
    CONTINUE WHEN col IS NULL;
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      col,spec->>'physicalTableName') INTO said USING t,e,record;
    CONTINUE WHEN said IS NULL;
    facts := facts||jsonb_build_object(about,CASE WHEN other IS NULL THEN jsonb_build_array(said)
      ELSE north_star_internal.labour_rate_names(t,e,other->>'entityId',said) END); END LOOP;
  RETURN facts; END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_facts(uuid,uuid,uuid,text,text,uuid) FROM PUBLIC;

-- The one rule: the line that counts for one hour.
CREATE FUNCTION north_star_internal.labour_rate_for_hour(
  t uuid,e uuid,block text,company uuid,worker_entity text,worker_record uuid,day date,facts jsonb,of_work boolean DEFAULT false
) RETURNS TABLE(line_id uuid,rate numeric,currency text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.line_id,l.rate,l.currency FROM platform.labour_rate_lines l
   WHERE (l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id)=(t,e,block,company,worker_entity)
     AND (l.worker_record_id IS NULL OR l.worker_record_id=worker_record) AND l.effective_from<=day
     -- For the books: never a line that tells what a person costs.
     AND NOT (of_work AND l.names_person)
     AND NOT EXISTS (SELECT FROM jsonb_each_text(l.matches) m WHERE NOT coalesce(facts->m.key,'[]') ? m.value)
   ORDER BY (SELECT count(*) FROM jsonb_object_keys(l.matches)) DESC,(l.worker_record_id IS NOT NULL) DESC,l.effective_from DESC,l.sequence DESC LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_for_hour(uuid,uuid,text,uuid,text,uuid,date,jsonb,boolean) FROM PUBLIC;

-- Whether a rate may be for this: a choice the field has, or a record that is there, of this company
-- where its type is kept for each company.
CREATE FUNCTION north_star_internal.labour_rate_about(t uuid,e uuid,storage jsonb,company uuid,entity text,field jsonb,said text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE spec jsonb; there boolean; BEGIN
  IF field->>'kind'='choice' THEN RETURN EXISTS (SELECT FROM jsonb_array_elements(field->'options') o WHERE o.value->>'id'=said); END IF;
  IF NOT pg_input_is_valid(said,'uuid') THEN RETURN false; END IF;
  SELECT y.value INTO spec FROM jsonb_array_elements(storage->'relations') x
    JOIN jsonb_array_elements(storage->'entities') y ON y.value->>'entityId'=x.value->>'targetEntityId'
    WHERE x.value->>'relationId'=field->>'fieldId' AND x.value->>'sourceEntityId'=entity AND y.value->>'lifecycle'='active';
  IF spec IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL',
    spec->>'physicalTableName')||CASE WHEN spec ? 'legalEntity' THEN ' AND legal_entity_id=$4' ELSE ' AND $4 IS NOT NULL' END
    INTO there USING t,e,said::uuid,company;
  RETURN coalesce(there,false); END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_about(uuid,uuid,jsonb,uuid,text,jsonb,text) FROM PUBLIC;

-- 0220's cost of a record's hours: each hour at the line that fits it closest.
CREATE OR REPLACE FUNCTION north_star_internal.labour_cost_for_record(
  r uuid, entity text, record uuid, company uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; withheld jsonb := '{"status":"withheld"}';
  binding jsonb; permission text; block text; facts jsonb; booked jsonb; BEGIN
  IF p IS NULL OR r IS NULL OR entity IS NULL OR record IS NULL THEN RETURN NULL; END IF;
  binding := north_star_internal.labour_rate_binding(t,e,r,entity);
  permission := binding->>'rateReadPermission'; block := binding->>'blockId';
  IF permission IS NULL OR block IS NULL THEN RETURN NULL; END IF;
  -- The record's own company first: no rate read there, nothing at all.
  IF NOT north_star_internal.labour_rates_readable(t,e,p,company,permission,entity) THEN RETURN withheld; END IF;
  -- Every entry on the record, whatever its company: one unreadable entry
  -- withholds the whole figure, never a partial total.
  IF EXISTS (SELECT FROM platform.time_entry_heads h
      WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(t,e,entity,record,block)
        AND NOT coalesce(north_star_internal.labour_rates_readable(t,e,p,h.company_id,permission,entity),false))
    THEN RETURN withheld; END IF;
  facts := north_star_internal.labour_rate_facts(t,e,r,block,entity,record);
  -- MADE-COST-1: hours that wait on an account or are in goods are a cost there; here they are named, in hours alone.
  SELECT jsonb_object_agg(b.entry,b.waiting+b.goods)||jsonb_build_object('waiting',sum(b.waiting),'goods',sum(b.goods)) INTO booked
    FROM north_star_internal.cost_hours_booked(entity,record) b;
  RETURN (
    WITH counted AS (
      SELECT v.entry_id, greatest(v.seconds-coalesce((booked->>v.entry_id::text)::numeric,0),0) AS seconds, v.company_id, rate.rate, rate.currency
        FROM platform.time_entry_heads h
        JOIN platform.time_entry_revisions v
          ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
        LEFT JOIN LATERAL north_star_internal.labour_rate_for_hour(t,e,block,v.company_id,v.worker_entity_id,v.worker_record_id,v.work_day,
          facts||north_star_internal.labour_rate_said(t,e,v.entry_id)) rate ON true
       WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(t,e,entity,record,block)
         AND v.seconds IS NOT NULL AND v.ended_at IS NOT NULL AND v.state <> 'void'),
    totals AS (
      SELECT c.currency, round(sum(c.seconds * c.rate) / 3600, k.minor_unit) AS amount, count(*) AS entries
        FROM counted c JOIN platform.ledger_currencies k ON k.currency_code=c.currency
       WHERE c.rate IS NOT NULL AND (booked IS NULL OR c.seconds > 0) GROUP BY c.currency,k.minor_unit)
    SELECT jsonb_build_object('status','shown',
      'entries',(SELECT count(*) FROM counted),
      'missing',(SELECT count(*) FROM counted WHERE rate IS NULL AND (booked IS NULL OR seconds > 0)),
      'running',(SELECT count(*) FROM platform.time_entry_heads h
         WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(t,e,entity,record,block) AND h.state='open'),
      'totals',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,
          'amount',amount::text,'entries',entries) ORDER BY currency) FROM totals),'[]'::jsonb))
      || CASE WHEN booked IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('booked',jsonb_build_object('waiting',round((booked->>'waiting')::numeric),'goods',round((booked->>'goods')::numeric))) END); END $$;

-- 0220's list, with what each line is for.
CREATE OR REPLACE FUNCTION platform.labour_rates_for_record(r uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  binding jsonb; storage_table text; company uuid; at_now timestamptz; today date; BEGIN
  IF p IS NULL OR r IS NULL OR entity IS NULL OR record IS NULL THEN RETURN NULL; END IF;
  binding := north_star_internal.labour_rate_binding(t,e,r,entity);
  IF binding IS NULL THEN RETURN NULL; END IF;
  SELECT value->>'physicalTableName' INTO storage_table
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'entities')
    WHERE value->>'entityId'=entity AND value->>'lifecycle'='active' AND value ? 'legalEntity';
  IF storage_table IS NULL OR storage_table !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RETURN NULL; END IF;
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
    storage_table) INTO company USING t,e,record;
  IF company IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,binding->>'recordReadPermission',entity) THEN RETURN NULL; END IF;
  IF NOT north_star_internal.labour_rates_readable(t,e,p,company,binding->>'rateReadPermission',entity) THEN RETURN NULL; END IF;
  -- Today is the company's business day, as on a time entry.
  at_now := north_star_internal.time_now();
  SELECT north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,at_now) INTO today
    FROM north_star_internal.business_calendar_at(t,e,company,at_now) c;
  today := coalesce(today,at_now::date);
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('lineId',l.line_id,'workerEntityId',l.worker_entity_id,
      'workerRecordId',l.worker_record_id,'personName',named.display_name,'effectiveFrom',l.effective_from,
      'rate',round(l.rate,greatest(2,scale(trim_scale(l.rate))))::text,'currency',l.currency,'addedBy',a.display_name,
      'state',CASE WHEN l.sequence < last_of_day.sequence THEN 'corrected' WHEN l.effective_from > today THEN 'later'
        WHEN l.line_id = now_in_force.line_id THEN 'inForce' ELSE 'earlier' END)
      ||CASE WHEN l.matches<>'{}' THEN jsonb_build_object('matches',l.matches) ELSE '{}' END
      ORDER BY named.display_name,l.worker_record_id,l.matches::text COLLATE "C",l.effective_from DESC,l.sequence DESC)
    FROM platform.labour_rate_lines l
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(l.tenant_id,l.environment_id,l.recorded_by)
    CROSS JOIN LATERAL (SELECT max(s.sequence) AS sequence FROM platform.labour_rate_lines s
      WHERE (s.tenant_id,s.environment_id,s.block_id,s.company_id,s.worker_entity_id,s.effective_from,s.matches)
          = (l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id,l.effective_from,l.matches)
        AND s.worker_record_id IS NOT DISTINCT FROM l.worker_record_id) last_of_day
    -- In force among the lines for the same person and the same work.
    LEFT JOIN LATERAL (SELECT s.line_id FROM platform.labour_rate_lines s
      WHERE (s.tenant_id,s.environment_id,s.block_id,s.company_id,s.worker_entity_id,s.matches)
          = (l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id,l.matches)
        AND s.worker_record_id IS NOT DISTINCT FROM l.worker_record_id AND s.effective_from<=today
      ORDER BY s.effective_from DESC,s.sequence DESC LIMIT 1) now_in_force ON true
    LEFT JOIN LATERAL (SELECT s.display_name FROM platform.staff_record_links k
      JOIN platform.staff_accounts s USING (tenant_id,environment_id,principal_id)
      WHERE (k.tenant_id,k.environment_id,k.entity_id,k.record_id)=(t,e,l.worker_entity_id,l.worker_record_id)
      ORDER BY k.link_id DESC LIMIT 1) named ON true
    WHERE (l.tenant_id,l.environment_id,l.block_id)=(t,e,binding->>'blockId')
      AND l.company_id = company),'[]'::jsonb); END $$;

-- 0220's writer: the person may be left out where the type says what a rate can be for.
CREATE OR REPLACE FUNCTION platform.labour_rate_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; storage jsonb; spec jsonb; worker_spec jsonb; record_key uuid; company uuid; present boolean;
  worker_present boolean; prior platform.time_receipts; at_now timestamptz; line uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid(); day date; amount numeric; person uuid; matches jsonb := '{}'; named boolean; one record; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'timeClock.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; BEGIN
    -- A person sets a rate; never an automation or an AI employee.
    IF actor->'executionPrincipal'->>'kind' IS DISTINCT FROM 'HUMAN' THEN RAISE EXCEPTION 'timeClock.humanOnly'; END IF;
    PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.staleRelease'; END IF;
    SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'operationId'=action AND value->>'lifecycle'='active'
        AND value->'effect'->'capability'->>'targetId'='northstar.time:capability.entries'
        AND value->'timeClock'->>'bindingVersion'='time.entry/v1' AND value->'timeClock'->>'operation'='setRate';
    IF op IS NULL OR op->>'confirmation' IS DISTINCT FROM 'none' THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    binding := op->'timeClock';
    -- The closed input; every value is text the writer parses itself.
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(ARRAY['recordId','workerRecordId','effectiveFrom','rate','currency']) AND NOT (binding ? 'by' AND k LIKE 'about:%'))
      OR jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string'
      OR (jsonb_typeof(input->'workerRecordId') IS DISTINCT FROM 'string' AND NOT binding ? 'by')
      OR jsonb_typeof(coalesce(input->'workerRecordId','null')) NOT IN ('string','null')
      THEN RAISE EXCEPTION 'timeClock.rateRefused'; END IF;
    -- Each mistyped value is refused under its own code, never echoed.
    IF coalesce(input->>'effectiveFrom','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR NOT pg_input_is_valid(input->>'effectiveFrom','date') THEN RAISE EXCEPTION 'timeClock.rateDateRefused'; END IF;
    day := (input->>'effectiveFrom')::date;
    IF coalesce(input->>'rate','') !~ '^[0-9]{1,12}([.][0-9]{1,4})?$' THEN RAISE EXCEPTION 'timeClock.rateAmountRefused'; END IF;
    amount := (input->>'rate')::numeric;
    person := nullif(btrim(coalesce(input->>'workerRecordId','')),'')::uuid;
    IF person IS NULL AND NOT binding ? 'by' THEN RAISE EXCEPTION 'timeClock.rateRefused'; END IF;
    IF NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code=input->>'currency')
      THEN RAISE EXCEPTION 'timeClock.rateCurrencyUnknown'; END IF;
    record_key := (input->>'recordId')::uuid;
    PERFORM pg_advisory_xact_lock(hashtextextended('time:'||t::text||e::text||key::text,0));
    storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
    IF spec IS NULL OR NOT spec ? 'legalEntity' OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    EXECUTE format('SELECT legal_entity_id,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
      spec->>'physicalTableName') INTO company,present USING t,e,record_key;
    IF present IS DISTINCT FROM true OR company IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
      THEN RAISE EXCEPTION 'timeClock.stalePolicy'; END IF;
    -- The add permission, the rate read and the record read, in the record's company.
    IF NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'rateReadPermission',binding->>'entityId')
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId')
      THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    SELECT * INTO prior FROM platform.time_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
    IF FOUND THEN
      IF (prior.actor_id,prior.operation_id,prior.input,prior.release_id) IS DISTINCT FROM
         (principal,action,jsonb_build_object('digest',encode(sha256(convert_to((input-'rate')::text,'UTF8')),'hex')),r)
        OR NOT EXISTS (SELECT FROM platform.labour_rate_lines l
          WHERE (l.tenant_id,l.environment_id,l.request_key)=(t,e,key) AND l.rate=amount)
        THEN RAISE EXCEPTION 'timeClock.requestKeyConflict'; END IF;
      RETURN prior.result; END IF;
    -- The person is a record of the block's person type.
    SELECT value INTO worker_spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=binding->>'workerEntityId' AND value->>'lifecycle'='active';
    IF worker_spec IS NULL OR worker_spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'timeClock.rateRefused'; END IF;
    IF person IS NOT NULL THEN
      EXECUTE format('SELECT true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
        worker_spec->>'physicalTableName') INTO worker_present USING t,e,person;
      IF worker_present IS DISTINCT FROM true THEN RAISE EXCEPTION 'timeClock.ratePersonUnknown'; END IF; END IF;
    named := person IS NOT NULL;
    -- What the rate is for: only what this type offers, a choice it has, a record that is there.
    FOR one IN SELECT b.value->>'fieldId' AS id,btrim(coalesce(a.value#>>'{}','')) AS said,jsonb_typeof(a.value) AS form,b.value AS field
        FROM jsonb_each(input) a LEFT JOIN jsonb_array_elements(binding->'by') b ON 'about:'||(b.value->>'fieldId')=a.key
        WHERE a.key LIKE 'about:%' ORDER BY a.key LOOP
      CONTINUE WHEN one.said='' AND one.field IS NOT NULL;
      IF one.field IS NULL OR one.form<>'string' OR NOT north_star_internal.labour_rate_about(t,e,storage,company,binding->>'entityId',one.field,one.said)
        THEN RAISE EXCEPTION 'timeClock.rateAboutUnknown'; END IF;
      matches := matches||jsonb_build_object(one.id,CASE WHEN one.field->>'kind'='link' THEN one.said::uuid::text ELSE one.said END);
      named := named OR coalesce((one.field->>'person')::boolean,false); END LOOP;
    -- One person's lines are appended one at a time, so the append sequence is
    -- the order they were accepted in, whatever the host clock did.
    PERFORM pg_advisory_xact_lock(hashtextextended('labour-rate:'||t::text||e::text||(binding->>'blockId')||company::text
      ||(binding->>'workerEntityId')||coalesce(person::text,'work'),0));
    at_now := date_trunc('microseconds',north_star_internal.time_now());
    INSERT INTO platform.labour_rate_lines (tenant_id,environment_id,line_id,block_id,entity_id,company_id,worker_entity_id,worker_record_id,
        effective_from,rate,currency,recorded_at,recorded_by,release_id,request_key,invocation_id,matches,names_person) VALUES (t,e,line,binding->>'blockId',binding->>'entityId',company,
      binding->>'workerEntityId',person,day,amount,input->>'currency',at_now,principal,r,key,receipt,matches,named);
    RETURN north_star_internal.labour_rate_evidence(t,e,r,actor,action,key,input,receipt,line,at_now,
      jsonb_build_object('operation','setRate','lineId',line,'effectiveFrom',input->>'effectiveFrom'),
      jsonb_build_object('lineId',line,'effectiveFrom',input->>'effectiveFrom'));
  EXCEPTION
    WHEN raise_exception THEN IF SQLERRM LIKE 'timeClock.%' THEN
      IF SQLERRM = 'timeClock.historyImmutable' THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation OR datetime_field_overflow OR numeric_value_out_of_range
  THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END $$;

DROP FUNCTION north_star_internal.labour_rate_in_force(uuid,uuid,text,uuid,text,uuid,date);

-- MADE-COST-1, parts 1 and 2: hours, overhead and other costs go into what is made, and wait on an account of
-- the company's own while it is being made.
--
-- A record type's finish (0288) may name cost lines beside its parts and bills: the hours clocked on the record, so
-- much an hour, a percentage of other lines, a money field of the record. Which of them a company uses, on which
-- accounts and since when, is its own dated choice (`cost_ways`). Without one the finish is 0348's, asked under its
-- own name, and not a byte of a plan differs.
--
-- One figure for each line, for the guard, the plan, the page and the check of the books:
--   what it comes to up to the day  =  what waits now  +  what goods took  +  what stands where it was booked.
-- * Parts and bills are read from the journal, account by account and mark by mark, as before.
-- * Any other line stands on the account its company named. Goods take at most what it comes to less what they
--   took, never less than nothing; what waits beyond that has to go back first (T1).
-- * `cost_waits` keeps each move to and from a waiting account, with the account it left and its marks: the journal
--   lets no asset line name a job. `stock_finish_sources` says of every cent goods took which line it is and where
--   it came from.
-- * Hours are booked only at a rate that names no person (0402): the amount is open to who reads the books.
--
-- Rights: the finish's own two (`stock_finish_may`) and, to choose, `stock_setup`. EXECUTE, as the owner said yes on
-- 28 December 2026: cost_ways_read, cost_ways_apply, cost_wait_review, cost_wait_apply for north_star_runtime.

CREATE TABLE platform.cost_ways (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, entity_id text NOT NULL,
  version integer NOT NULL CHECK (version>0), from_day date NOT NULL, lines jsonb NOT NULL CHECK (jsonb_typeof(lines)='array'),
  chosen_by uuid NOT NULL, invocation_id uuid NOT NULL, recorded_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,entity_id,version),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies
);
CREATE TABLE platform.cost_waits (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, press_id uuid NOT NULL, position integer NOT NULL CHECK (position>0),
  entity_id text NOT NULL, record_id uuid NOT NULL, line_id text NOT NULL,
  account_id uuid NOT NULL, role_id text NOT NULL, members jsonb, waiting_account_id uuid NOT NULL,
  currency_code text NOT NULL, amount_minor bigint NOT NULL CHECK (amount_minor<>0),
  entry_id uuid NOT NULL, accounting_date date NOT NULL, principal_id uuid NOT NULL, invocation_id uuid NOT NULL, recorded_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,press_id,position),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies,
  FOREIGN KEY (tenant_id,environment_id,company_id,account_id) REFERENCES platform.ledger_accounts(tenant_id,environment_id,company_id,account_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,waiting_account_id) REFERENCES platform.ledger_accounts(tenant_id,environment_id,company_id,account_id),
  FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
CREATE INDEX cost_waits_record ON platform.cost_waits (tenant_id,environment_id,company_id,entity_id,record_id);
-- Which hours a press counted, and what they came to then: what part of them goods took follows from the amounts.
CREATE TABLE platform.cost_hours (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, press_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL, line_id text NOT NULL, came_minor bigint NOT NULL CHECK (came_minor>=0),
  hours jsonb NOT NULL CHECK (jsonb_typeof(hours)='object'), sequence bigint GENERATED ALWAYS AS IDENTITY, recorded_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,press_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies
);
CREATE INDEX cost_hours_record ON platform.cost_hours (tenant_id,environment_id,entity_id,record_id,sequence);
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['cost_ways','cost_waits','cost_hours'] LOOP
    EXECUTE format('ALTER TABLE platform.%1$I ENABLE ROW LEVEL SECURITY; ALTER TABLE platform.%1$I FORCE ROW LEVEL SECURITY;
      CREATE POLICY scoped_%1$s ON platform.%1$I USING (tenant_id=nullif(current_setting(''north_star.tenant_id'',true),'''')::uuid
        AND environment_id=nullif(current_setting(''north_star.environment_id'',true),'''')::uuid);
      REVOKE ALL ON platform.%1$I FROM PUBLIC;
      CREATE TRIGGER %1$s_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%1$I
        FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only()',one); END LOOP; END $$;

-- What goods took: of which line, and where it stood before it waited.
ALTER TABLE platform.stock_finish_sources ALTER COLUMN members DROP NOT NULL,
  ADD COLUMN line_id text NOT NULL DEFAULT 'parts', ADD COLUMN origin_account_id uuid, ADD COLUMN origin_role_id text, ADD COLUMN origin_members jsonb,
  ADD CONSTRAINT stock_finish_sources_waiting CHECK ((origin_account_id IS NULL)=(origin_role_id IS NULL) AND (origin_members IS NULL OR origin_account_id IS NOT NULL)
    AND (members IS NOT NULL OR line_id<>'parts' OR origin_account_id IS NOT NULL));

-- The cost lines a type's finish names beside its parts and bills.
CREATE FUNCTION north_star_internal.cost_lines_of(released uuid,operation text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(v#>'{block,gathers,lines}','[]') FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(),released)#>'{documentStock,operations}') v WHERE v->>'operationId'=operation AND v#>'{block,gathers}' IS NOT NULL $$;

-- The choice in force on a day; the last one written of the last day that is reached.
CREATE FUNCTION north_star_internal.cost_way_on(c uuid,entity text,day date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_object_agg(l->>'line',l) FROM jsonb_array_elements(w.lines) l),'{}') FROM platform.cost_ways w
    WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity)
      AND w.from_day<=day ORDER BY w.from_day DESC,w.version DESC LIMIT 1 $$;

-- What waits now of one record: each line, the account it left, its marks, and where it waits.
CREATE FUNCTION north_star_internal.cost_waiting(c uuid,entity text,record uuid)
RETURNS TABLE(line_id text,account_id uuid,role_id text,members jsonb,waiting_account_id uuid,currency text,amount numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.line_id,x.account_id,x.role_id,x.members,x.waiting,x.currency_code,sum(x.minor) FROM (
    SELECT w.line_id,w.account_id,w.role_id,w.members,w.waiting_account_id AS waiting,w.currency_code,w.amount_minor AS minor FROM platform.cost_waits w
      WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id,w.record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)
    UNION ALL SELECT s.line_id,s.origin_account_id,s.origin_role_id,s.origin_members,s.account_id,a.currency_code,-s.amount_minor FROM platform.stock_finishes f
      JOIN platform.stock_cost_additions a ON (a.tenant_id,a.environment_id,a.company_id)=(f.tenant_id,f.environment_id,f.company_id) AND f.addition_id IN (a.addition_id,a.undoes)
      JOIN platform.stock_finish_sources s ON (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.addition_id)
      WHERE (f.tenant_id,f.environment_id,f.company_id,f.order_entity_id,f.order_record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)
        AND s.origin_account_id IS NOT NULL) x GROUP BY 1,2,3,4,5,6 HAVING sum(x.minor)<>0 $$;

-- What goods of one record took of each line, wherever it stood; an undone finish took nothing.
CREATE FUNCTION north_star_internal.cost_taken(c uuid,entity text,record uuid) RETURNS TABLE(line_id text,currency text,amount numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.line_id,a.currency_code,sum(s.amount_minor) FROM platform.stock_finishes f
    JOIN platform.stock_cost_additions a ON (a.tenant_id,a.environment_id,a.company_id)=(f.tenant_id,f.environment_id,f.company_id) AND f.addition_id IN (a.addition_id,a.undoes)
    JOIN platform.stock_finish_sources s ON (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.addition_id)
    WHERE (f.tenant_id,f.environment_id,f.company_id,f.order_entity_id,f.order_record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)
    GROUP BY 1,2 HAVING sum(s.amount_minor)<>0 $$;

-- The shop, department or place the record itself says, never the record: what its hours cost was booked without it.
CREATE FUNCTION north_star_internal.cost_marks(released uuid,c uuid,entity text,record uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_marks_of(released,c,jsonb_build_array(jsonb_build_object('movement','it','cost_entity',entity,'cost',record)))->'it' $$;

-- The day of the newest press on a record's cost: nothing is dated before it.
CREATE FUNCTION north_star_internal.cost_last_day(c uuid,entity text,record uuid) RETURNS date
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT max(d) FROM (SELECT max(w.accounting_date) AS d FROM platform.cost_waits w
      WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id,w.record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)
    UNION ALL SELECT max(a.accounting_date) FROM platform.stock_finishes f JOIN platform.stock_cost_additions a
      ON (a.tenant_id,a.environment_id,a.company_id)=(f.tenant_id,f.environment_id,f.company_id) AND f.addition_id IN (a.addition_id,a.undoes)
      WHERE (f.tenant_id,f.environment_id,f.company_id,f.order_entity_id,f.order_record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)) x $$;

-- The hours clocked on a record up to a day, each with the cost rate of its work and the choice in force on its own day.
CREATE FUNCTION north_star_internal.cost_hours_of(released uuid,c uuid,entity text,record uuid,day date)
RETURNS TABLE(entry uuid,seconds bigint,company uuid,rate numeric,currency text,way jsonb)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
  it AS MATERIALIZED (SELECT t,e,b.block,north_star_internal.labour_rate_facts(t,e,released,b.block,entity,record) AS facts FROM at
    CROSS JOIN LATERAL (SELECT north_star_internal.labour_rate_binding(t,e,released,entity)->>'blockId' AS block) b WHERE b.block IS NOT NULL)
  SELECT v.entry_id,v.seconds,v.company_id,r.rate,r.currency,north_star_internal.cost_way_on(c,entity,v.work_day) FROM it
    JOIN platform.time_entry_heads h ON (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(it.t,it.e,entity,record,it.block)
    JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
    LEFT JOIN LATERAL north_star_internal.labour_rate_for_hour(it.t,it.e,it.block,v.company_id,v.worker_entity_id,v.worker_record_id,v.work_day,
      it.facts||north_star_internal.labour_rate_said(it.t,it.e,v.entry_id),true) r ON true
    WHERE v.seconds>0 AND v.ended_at IS NOT NULL AND v.state<>'void' AND v.work_day<=day $$;

-- The account a line was last named with, up to a day: a line that is off now still says where it stood.
CREATE FUNCTION north_star_internal.cost_way_last(c uuid,entity text,line text,day date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT l FROM platform.cost_ways w CROSS JOIN LATERAL jsonb_array_elements(w.lines) l
    WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity)
      AND w.from_day<=day AND l->>'line'=line ORDER BY w.from_day DESC,w.version DESC LIMIT 1 $$;

-- What each line of a record comes to up to a day, what waits and what goods took. It only reads.
--   parts: a row for each account and mark; `open` is what stands there and what waits of it
--   lines: a row for each other line; `came` is exact until its end and rounded once
--   hours: what was counted and what was left out, in seconds
CREATE FUNCTION north_star_internal.cost_now(released uuid,finish text,c uuid,entity text,record uuid,made uuid[],until_day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  design jsonb:=north_star_internal.cost_lines_of(released,finish); way jsonb:=coalesce(north_star_internal.cost_way_on(c,entity,until_day),'{}'); one jsonb; own jsonb; which text;
  parts jsonb; waiting jsonb; later jsonb; taken jsonb; hours jsonb; currencies text[]; cur text; scale smallint:=0; unit numeric:=1; exact jsonb:='{}'; exactly numeric;
  rows jsonb:='[]'; took numeric; waits numeric; came numeric; spec jsonb; col text; typed numeric; hour_line text; BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('line',w.line_id,'account',w.account_id,'role',w.role_id,'members',w.members,'waiting',w.waiting_account_id,'currency',w.currency,
      'amount',w.amount,'code',a.account_code,'label',a.label) ORDER BY a.account_code COLLATE "C",w.account_id,w.members::text COLLATE "C"),'[]') INTO waiting
    FROM north_star_internal.cost_waiting(c,entity,record) w JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,w.waiting_account_id);
  SELECT coalesce(jsonb_agg(jsonb_build_object('line',k.line_id,'currency',k.currency,'amount',k.amount)),'[]') INTO taken FROM north_star_internal.cost_taken(c,entity,record) k;
  WITH named AS MATERIALIZED (SELECT l.* FROM north_star_internal.stock_finish_lines(c,entity,record,made) l),
  stands AS (SELECT n.account_id,n.role_id,n.code,n.label,n.members,n.currency,sum(n.counted) AS net FROM named n WHERE n.day<=until_day
      GROUP BY 1,2,3,4,5,6 HAVING count(*) FILTER (WHERE n.counted<>0)>0),
  kept AS (SELECT s.*,coalesce((SELECT sum((w->>'amount')::numeric) FROM jsonb_array_elements(waiting) w WHERE w->>'line'='parts' AND w->>'account'=s.account_id::text
      AND w->>'currency'=s.currency AND w->'members'=s.members),0) AS held FROM stands s)
  SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('account',k.account_id,'role',k.role_id,'code',k.code,'label',k.label,'members',k.members,'currency',k.currency,'waits',k.held,'open',k.net+k.held)
        ORDER BY k.code COLLATE "C",k.members::text COLLATE "C") FROM kept k WHERE k.net<>0 OR k.held<>0),'[]'),
      coalesce((SELECT jsonb_agg(jsonb_build_object('day',x.day,'currency',x.currency,'amount',x.amount::text) ORDER BY x.day,x.currency) FROM (SELECT n.day,n.currency,sum(n.counted) AS amount
        FROM named n WHERE n.day>until_day GROUP BY 1,2 HAVING sum(n.counted)<>0) x),'[]') INTO parts,later;
  SELECT array_agg(DISTINCT x ORDER BY x) INTO currencies FROM (SELECT p->>'currency' AS x FROM jsonb_array_elements(parts||waiting||taken) p) y;
  IF cardinality(currencies)>1 THEN RAISE EXCEPTION 'stockFinish.currencies: %',array_to_string(currencies,', '); END IF;
  cur:=currencies[1];
  SELECT d->>'line' INTO hour_line FROM jsonb_array_elements(design) d WHERE d->>'kind'='hours';
  IF cur IS NULL THEN SELECT min(h.currency) INTO cur FROM north_star_internal.cost_hours_of(released,c,entity,record,until_day) h WHERE h.company=c AND h.way ? hour_line; END IF;
  IF cur IS NULL THEN SELECT min(l.value->>'currency') INTO cur FROM jsonb_each(way) l; END IF;
  IF cur IS NOT NULL THEN SELECT minor_unit,power(10::numeric,minor_unit) INTO STRICT scale,unit FROM platform.ledger_currencies WHERE currency_code=cur; END IF;
  IF jsonb_path_exists(design,'$[*] ? (@.kind=="hours" || @.kind=="perHour")') THEN
    WITH h AS MATERIALIZED (SELECT * FROM north_star_internal.cost_hours_of(released,c,entity,record,until_day))
    SELECT jsonb_build_object('seconds',coalesce(sum(h.seconds) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.currency=cur),0),
        'missing',coalesce(sum(h.seconds) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.rate IS NULL),0),
        'otherCurrency',coalesce(sum(h.seconds) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.currency<>cur),0),
        'currencies',coalesce(jsonb_agg(DISTINCT h.currency) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.currency<>cur),'[]'),
        'otherCompany',coalesce(sum(h.seconds) FILTER (WHERE h.company IS DISTINCT FROM c),0),
        'entries',coalesce(jsonb_object_agg(h.entry,h.seconds) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.currency=cur),'{}'),
        'running',(SELECT count(*) FROM platform.time_entry_heads o WHERE (o.tenant_id,o.environment_id,o.entity_id,o.record_id,o.state)=(t,e,entity,record,'open')
          AND o.block_id=north_star_internal.labour_rate_binding(t,e,released,entity)->>'blockId')),
      jsonb_build_object(coalesce(hour_line,''),coalesce(sum(h.seconds*h.rate) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.currency=cur),0)*unit/3600)
        ||(SELECT coalesce(jsonb_object_agg(d->>'line',(SELECT coalesce(sum(x.seconds*(x.way#>>ARRAY[d->>'line','value'])::numeric),0)*unit/3600 FROM h x
          WHERE x.company=c AND x.way#>>ARRAY[d->>'line','currency']=cur)),'{}') FROM jsonb_array_elements(design) d WHERE d->>'kind'='perHour')
      INTO hours,exact FROM h; END IF;
  exact:=exact||jsonb_build_object('parts',(SELECT coalesce(sum((p->>'open')::numeric),0) FROM jsonb_array_elements(parts) p)
    +(SELECT coalesce(sum((k->>'amount')::numeric),0) FROM jsonb_array_elements(taken) k WHERE k->>'line'='parts'));
  FOR one IN SELECT d FROM jsonb_array_elements(design) WITH ORDINALITY x(d,n) WHERE d->>'kind'='field' ORDER BY n LOOP
    typed:=NULL; own:=way->(one->>'line');
    IF own IS NOT NULL THEN
      SELECT x.value INTO STRICT spec FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,released)->'entities') x WHERE x.value->>'entityId'=entity;
      SELECT x.value->>'physicalName' INTO STRICT col FROM jsonb_array_elements(spec->'columns') x WHERE x.value->>'canonicalFieldId'=one->>'fieldId';
      EXECUTE format('SELECT %I::numeric FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)',col,spec->>'physicalTableName')
        INTO typed USING t,e,c,record;
      IF typed<0 THEN RAISE EXCEPTION 'stockFinish.belowZero: %',one->>'label'; END IF;
      IF typed>0 AND own->>'currency' IS DISTINCT FROM cur THEN RAISE EXCEPTION 'stockFinish.currencies: %',cur||', '||(own->>'currency'); END IF; END IF;
    exact:=exact||jsonb_build_object(one->>'line',coalesce(typed,0)*unit); END LOOP;
  -- Last, for it reads the others; a percentage of a percentage is refused where it is designed.
  FOR one IN SELECT d FROM jsonb_array_elements(design) d WHERE d->>'kind'='percent' LOOP
    exact:=exact||jsonb_build_object(one->>'line',coalesce((way#>>ARRAY[one->>'line','value'])::numeric,0)/100
      *(SELECT coalesce(sum((exact->>o)::numeric),0) FROM jsonb_array_elements_text(one->'of') o)); END LOOP;
  FOR which,one IN SELECT x.id,(SELECT d FROM jsonb_array_elements(design) d WHERE d->>'line'=x.id) FROM (
      SELECT d->>'line' AS id,n FROM jsonb_array_elements(design) WITH ORDINALITY y(d,n) UNION ALL
      -- A line that left the design, and still has something waiting or in goods.
      SELECT DISTINCT p->>'line',1000 FROM jsonb_array_elements(waiting||taken) p WHERE p->>'line'<>'parts' AND NOT design @> jsonb_build_array(jsonb_build_object('line',p->>'line'))) x ORDER BY x.n,x.id LOOP
    exactly:=coalesce((exact->>which)::numeric,0); came:=round(exactly);
    SELECT coalesce(sum((k->>'amount')::numeric),0) INTO took FROM jsonb_array_elements(taken) k WHERE k->>'line'=which;
    SELECT coalesce(sum((w->>'amount')::numeric),0) INTO waits FROM jsonb_array_elements(waiting) w WHERE w->>'line'=which;
    own:=coalesce(way->which,north_star_internal.cost_way_last(c,entity,which,until_day));
    CONTINUE WHEN own IS NULL AND came=0 AND took=0 AND waits=0;
    rows:=rows||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('line',which,'kind',one->>'kind','label',coalesce(one->>'label',which),'used',way ? which,
      'account',own->>'account','waitsOn',way#>>ARRAY[which,'waits']))||jsonb_build_object('came',came,'took',took,'waits',waits,'open',greatest(came-took,0),'over',greatest(took-came,0))); END LOOP;
  RETURN jsonb_build_object('way',way,'currency',cur,'scale',scale,'parts',parts,'lines',rows,'waiting',waiting,'later',later,'hours',hours,'hourLine',hour_line,
    'took',(SELECT coalesce(sum((k->>'amount')::numeric),0) FROM jsonb_array_elements(taken) k)); END $$;

-- 0376's lines of a record's cost: what went to a waiting account, or came back from it, moved what stands on the account it left.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_lines(c uuid,entity text,record uuid,made uuid[])
RETURNS TABLE(entry_number bigint,source_type text,source_id uuid,day date,account_id uuid,role_id text,code text,label text,members jsonb,currency text,net numeric,counted numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH named AS (SELECT x.entry_id,x.entry_number,x.accounting_date AS day,x.source_type_id,x.record_id,x.reason_code,l.account_id,l.role_id,a.account_code,a.label,
      s.members,l.currency_code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
    FROM platform.ledger_dimension_sets s
    JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)=(s.tenant_id,s.environment_id,s.company_id,s.set_id)
    JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(l.tenant_id,l.environment_id,l.entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record::text))
      AND l.role_id=a.kind_role_id AND a.kind_role_id IN ('northstar.ledger:role.cost_of_sales','northstar.ledger:role.expense','northstar.ledger:role.other_expense')
      AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id))
    GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12)
  SELECT n.entry_number,n.source_type_id,n.record_id,n.day,n.account_id,n.role_id,n.account_code,n.label,n.members,n.currency_code,n.net,CASE
      WHEN n.source_type_id='northstar.stock:transaction' THEN coalesce((SELECT -sum(k.minor_delta) FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,k.currency)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.record_id,entity,record,n.currency_code)
            -- One slip can hold lines of several marks: each counts the goods of its own.
            AND coalesce(north_star_internal.stock_mark(c,m.movement_id),'[]')=coalesce(north_star_internal.ledger_dimension_split(n.members)->'dimensions','[]')
            AND m.effect IN ('issue','return') AND m.item_id<>ALL(made)),0)
      WHEN n.source_type_id='northstar.stock:costAddition' AND n.reason_code IN ('stock.costWaits','stock.costWaitsBack') THEN n.net
      WHEN d.addition_id IS NOT NULL THEN CASE WHEN d.split='gathered' OR n.role_id<>'northstar.ledger:role.cost_of_sales' OR NOT EXISTS (
          SELECT FROM platform.stock_cost_shares h WHERE (h.tenant_id,h.environment_id,h.company_id,h.addition_id)=(d.tenant_id,d.environment_id,d.company_id,d.addition_id)
            AND h.item_id=ANY(made)) THEN n.net ELSE 0 END
      WHEN n.role_id='northstar.ledger:role.cost_of_sales' AND EXISTS (SELECT FROM platform.stock_cost_additions b WHERE (b.tenant_id,b.environment_id,b.company_id,b.entry_id,b.split)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'bill')) THEN n.net-coalesce((SELECT sum((g->>'amount')::numeric)
          FROM platform.stock_cost_additions b JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id) CROSS JOIN LATERAL jsonb_array_elements(b.gone) g
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.entry_id,b.split)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'bill')
            AND h.item_id=ANY(made) AND (g->>'entity',g->>'record')=(entity,record::text)
            AND coalesce(g->'dimensions','[]')=coalesce(north_star_internal.ledger_dimension_split(n.members)->'dimensions','[]')),0)
      WHEN n.reason_code IN ('openItem.issue','openItem.void') AND EXISTS (SELECT FROM platform.ledger_lines p WHERE (p.tenant_id,p.environment_id,p.company_id,p.entry_id,p.role_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'northstar.ledger:role.payable')) THEN n.net
      ELSE 0 END
    FROM named n LEFT JOIN LATERAL (SELECT x.* FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id) AND x.split<>'bill' ORDER BY x.addition_id LIMIT 1) d ON true
$$;

-- 0288's guard: a cost that waits was not taken by goods, so it does not hold a bill. What goods took still does.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_held_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE f record; BEGIN
  FOR f IN SELECT x.order_entity_id,x.order_record_id,array_agg(DISTINCT i) AS made FROM platform.ledger_dimension_sets s
      CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      JOIN platform.stock_finishes x ON (x.tenant_id,x.environment_id,x.company_id,x.order_entity_id,x.order_record_id::text)=
        (s.tenant_id,s.environment_id,s.company_id,m->>'entityId',m->>'recordId')
      CROSS JOIN LATERAL north_star_internal.stock_cost_items(NEW.company_id,x.item_id) i
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.dimension_set_id)
        AND m->>'dimensionId'='costObject' AND x.addition_id IS NOT NULL AND north_star_internal.stock_cost_standing(NEW.company_id,x.addition_id) GROUP BY 1,2 LOOP
    CONTINUE WHEN EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(NEW.tenant_id,NEW.environment_id,NEW.entry_id)
      AND x.source_type_id='northstar.stock:transaction');
    IF EXISTS (SELECT FROM north_star_internal.stock_finish_held(NEW.company_id,f.order_entity_id,f.order_record_id,f.made) h
        WHERE (h.account_id,h.currency)=(NEW.account_id,NEW.currency_code) GROUP BY h.account_id HAVING sum(h.net)+coalesce((SELECT sum(w.amount)
          FROM north_star_internal.cost_waiting(NEW.company_id,f.order_entity_id,f.order_record_id) w WHERE (w.line_id,w.account_id,w.currency)=('parts',NEW.account_id,NEW.currency_code)),0)<0)
      -- An entry that counts nothing here took nothing from it.
      AND EXISTS (SELECT FROM north_star_internal.stock_finish_lines(NEW.company_id,f.order_entity_id,f.order_record_id,f.made) l
        JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_number)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,l.entry_number)
        WHERE x.entry_id=NEW.entry_id AND l.account_id=NEW.account_id AND l.counted<0) THEN
      RAISE EXCEPTION 'stockFinish.costInStock'; END IF; END LOOP;
  RETURN NULL; END $$;

-- The marks a cost line carries were read from the saved record by these very functions; the claim of the entry names them.
ALTER FUNCTION north_star_internal.ledger_mark_copied(uuid,text,jsonb,jsonb) RENAME TO ledger_mark_copied_before_cost_waits;
CREATE FUNCTION north_star_internal.ledger_mark_copied(company uuid,kind text,provenance jsonb,member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.ledger_mark_copied_before_cost_waits(company,kind,provenance,member)
    OR (kind='posting' AND provenance->>'sourceTypeId'='northstar.stock:costAddition' AND provenance->>'reasonCode' IN ('stock.finished','stock.finishUndone','stock.costWaits','stock.costWaitsBack')
      AND EXISTS (SELECT FROM platform.stock_cost_claims q WHERE (q.tenant_id,q.environment_id,q.company_id,q.claimed_xact)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),company,pg_current_xact_id()) AND q.taken_from->'marks' @> jsonb_build_array(member)))
$$;

-- Whether a record's cost goes by the choice of its company on a day: it has one, or something of the record waits.
CREATE FUNCTION north_star_internal.cost_by_choice(c uuid,entity text,record uuid,day date) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.cost_ways w WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity)
      AND w.from_day<=day) OR EXISTS (SELECT FROM north_star_internal.cost_waiting(c,entity,record)) $$;

-- The legs that take each line's share, and for each the line and the place it stood: from what waits first, then
-- from the account itself. `share` over `whole` of what is open; the last goods take the rest.
CREATE FUNCTION north_star_internal.cost_legs(released uuid,c uuid,entity text,record uuid,now_is jsonb,share numeric,whole numeric,OUT legs jsonb,OUT sources jsonb,OUT accounts jsonb,OUT marks jsonb,OUT amount numeric)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); one jsonb; w jsonb; part numeric; piece numeric; own jsonb; k record; more numeric; BEGIN
  legs:='[]'; sources:='[]'; accounts:='[]'; amount:=0; own:=north_star_internal.cost_marks(released,c,entity,record); marks:=coalesce(own,'[]');
  FOR one IN SELECT p||jsonb_build_object('line','parts') FROM jsonb_array_elements(now_is->'parts') WITH ORDINALITY x(p,n) ORDER BY n LOOP
    -- What waits is never more than this line may still give (T1); a correction goes back by the press first.
    more:=(one->>'waits')::numeric-greatest((one->>'open')::numeric,0);
    IF more>0 THEN RAISE EXCEPTION 'stockFinish.waitsMore: % % %',more,now_is->>'currency',now_is->>'scale'; END IF;
    part:=round((one->>'open')::numeric*share/whole); amount:=amount+part;
    accounts:=accounts||jsonb_build_array(jsonb_build_object('code',one->'code','label',one->'label','held',one->>'open','share',part::text)||north_star_internal.ledger_dimension_split(one->'members')-'costObject');
    FOR w IN SELECT x FROM jsonb_array_elements(now_is->'waiting') WITH ORDINALITY y(x,n) WHERE x->>'line'='parts' AND x->>'account'=one->>'account' AND x->'members'=one->'members' ORDER BY n LOOP
      piece:=least(greatest(part,0),(w->>'amount')::numeric); CONTINUE WHEN piece=0; part:=part-piece;
      legs:=legs||jsonb_build_array(jsonb_build_object('accountId',w->'waiting','roleId','northstar.ledger:role.other_current_asset','side','C','amount',piece::bigint));
      sources:=sources||jsonb_build_array(jsonb_build_object('line','parts','account',one->'account','role',one->'role','members',one->'members')); END LOOP;
    IF part<>0 THEN
      legs:=legs||jsonb_build_array(jsonb_build_object('accountId',one->'account','roleId',one->'role','side',CASE WHEN part>0 THEN 'C' ELSE 'D' END,'amount',abs(part)::bigint)
        ||north_star_internal.ledger_dimension_split(one->'members'));
      sources:=sources||jsonb_build_array(jsonb_build_object('line','parts')); END IF; END LOOP;
  FOR one IN SELECT l FROM jsonb_array_elements(now_is->'lines') WITH ORDINALITY x(l,n) ORDER BY n LOOP
    more:=(one->>'waits')::numeric-(one->>'open')::numeric;
    IF more>0 THEN RAISE EXCEPTION 'stockFinish.waitsMore: % % %',more,now_is->>'currency',now_is->>'scale'; END IF;
    part:=round((one->>'open')::numeric*share/whole); amount:=amount+part;
    CONTINUE WHEN (one->>'open')::numeric=0;
    SELECT a.account_code AS code,a.label,a.kind_role_id AS role INTO k FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,(one->>'account')::uuid);
    IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.noAccount: %',one->>'label'; END IF;
    accounts:=accounts||jsonb_build_array(jsonb_build_object('code',k.code,'label',k.label,'line',one->'label','held',one->>'open','share',part::text));
    FOR w IN SELECT x FROM jsonb_array_elements(now_is->'waiting') WITH ORDINALITY y(x,n) WHERE x->>'line'=one->>'line' ORDER BY n LOOP
      piece:=least(part,(w->>'amount')::numeric); CONTINUE WHEN piece=0; part:=part-piece;
      legs:=legs||jsonb_build_array(jsonb_build_object('accountId',w->'waiting','roleId','northstar.ledger:role.other_current_asset','side','C','amount',piece::bigint));
      sources:=sources||jsonb_build_array(jsonb_build_object('line',one->'line','account',w->'account','role',w->'role','members',w->'members')); END LOOP;
    IF part>0 THEN
      legs:=legs||jsonb_build_array(jsonb_build_object('accountId',one->'account','roleId',k.role,'side','C','amount',part::bigint)||CASE WHEN own IS NULL THEN '{}' ELSE jsonb_build_object('dimensions',own) END);
      sources:=sources||jsonb_build_array(jsonb_build_object('line',one->'line')); END IF; END LOOP; END $$;

-- What a person is told of the lines beside the amount: what is in it, and all that is left out, by the company's own words.
CREATE FUNCTION north_star_internal.cost_told(now_is jsonb,design jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('lines',(SELECT coalesce(jsonb_agg(jsonb_build_object('label',l->'label','kind',l->'kind','used',l->'used','came',l->>'came','took',l->>'took','waits',l->>'waits','over',l->>'over') ORDER BY n),'[]')
      FROM jsonb_array_elements(now_is->'lines') WITH ORDINALITY x(l,n)),
    'off',(SELECT coalesce(jsonb_agg(jsonb_build_object('label',d->'label','kind',d->'kind') ORDER BY n),'[]') FROM jsonb_array_elements(design) WITH ORDINALITY x(d,n) WHERE NOT now_is->'way' ? (d->>'line')),
    'hours',(now_is->'hours')-'entries','later',now_is->'later') $$;

-- 0348's plan stays what it was under a name of its own: for every company that chose nothing.
ALTER FUNCTION north_star_internal.stock_finish_plan(uuid,text,uuid,uuid,uuid,numeric,numeric,date) RENAME TO stock_finish_plan_of_parts;
CREATE FUNCTION north_star_internal.stock_finish_plan(released uuid,operation text,c uuid,record uuid,made uuid,quantity numeric,used numeric,day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=north_star_internal.inventory_stock_plan(t,e,released); route jsonb; ord record; books platform.ledger_companies; asset uuid;
  finished numeric; remaining numeric; divisor numeric; kinds uuid[]; missing integer; other jsonb; latest date; currencies text[]; held numeric; amount numeric; accounts jsonb; legs jsonb; scale smallint; plan jsonb; now_is jsonb; done record; newest date; BEGIN
  SELECT asset_account INTO asset FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  SELECT v INTO route FROM jsonb_array_elements(stock#>'{documentStock,operations}') v WHERE v->>'operationId'=operation AND v#>'{block,gathers}' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(stock,route,c,record);
  IF ord.item IS NULL THEN RAISE EXCEPTION 'stockFinish.itemMissing'; END IF;
  IF ord.item<>made THEN RAISE EXCEPTION 'stockFinish.otherItem'; END IF;
  IF coalesce(ord.planned,0)<=0 THEN RAISE EXCEPTION 'stockFinish.quantityMissing'; END IF;
  IF NOT north_star_internal.cost_by_choice(c,ord.entity,record,day) THEN
    RETURN north_star_internal.stock_finish_plan_of_parts(released,operation,c,record,made,quantity,used,day); END IF;
  kinds:=north_star_internal.stock_finish_kinds(c,ord.entity,record,ord.item); finished:=north_star_internal.stock_finished(c,ord.entity,record);
  remaining:=ord.planned-finished;
  IF remaining<=0 THEN RAISE EXCEPTION 'stockFinish.allDone: %',trim_scale(ord.planned); END IF;
  IF quantity>remaining THEN RAISE EXCEPTION 'stockFinish.tooMany: %',trim_scale(remaining); END IF;
  -- For how many the cost so far was: as the person says, or all that are still to finish.
  divisor:=coalesce(used,remaining);
  IF divisor<quantity OR divisor>remaining THEN RAISE EXCEPTION 'stockFinish.usedFor: % %',trim_scale(quantity),trim_scale(remaining); END IF;
  -- Parts taken for the order whose cost is not in the journal yet, or stands there without the order's name.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record)
        AND m.effect IN ('issue','return') AND m.item_id<>ALL(kinds) AND (o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.partsWait'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.role_id)=(t,e,c,coalesce(o.entry_id,r.entry_id),'northstar.ledger:role.cost_of_sales')
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record) AND m.effect='issue' AND m.item_id<>ALL(kinds)
        AND NOT EXISTS (SELECT FROM platform.ledger_dimension_sets d WHERE (d.tenant_id,d.environment_id,d.company_id,d.set_id)=(t,e,c,l.dimension_set_id)
          AND d.members @> '[{"dimensionId":"costObject"}]') AND coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'stockFinish.partsUnnamed'; END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY[made]) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
  -- Tax on a bill that names the record: whether it belongs in the cost is not decided here (owner, accountant).
  IF EXISTS (SELECT FROM north_star_internal.stock_finish_lines(c,ord.entity,record,kinds) l JOIN platform.document_tax_assessments x
      ON (x.tenant_id,x.environment_id,x.company_id,x.document_entity_id,x.record_id)=(t,e,c,l.source_type,l.source_id) WHERE x.tax_total<>0
        AND NOT (l.role_id='northstar.ledger:role.cost_of_sales' AND EXISTS (SELECT FROM platform.stock_cost_additions b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.source_entity_id,b.source_record_id,b.split)=(t,e,c,l.source_type,l.source_id,'bill')))
      GROUP BY l.source_type,l.source_id HAVING sum(l.counted)<>0) THEN RAISE EXCEPTION 'stockFinish.taxed'; END IF;
  newest:=north_star_internal.cost_last_day(c,ord.entity,record);
  IF day<newest THEN RAISE EXCEPTION 'stockFinish.beforePress: %',newest; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  now_is:=north_star_internal.cost_now(released,operation,c,ord.entity,record,kinds,day);
  IF (now_is#>>'{hours,missing}')::numeric>0 THEN RAISE EXCEPTION 'stockFinish.hoursWithoutRate: %',now_is#>>'{hours,missing}'; END IF;
  SELECT * INTO done FROM north_star_internal.cost_legs(released,c,ord.entity,record,now_is,quantity,divisor);
  amount:=done.amount; held:=(SELECT coalesce(sum((a->>'held')::numeric),0) FROM jsonb_array_elements(done.accounts) a);
  -- The last pieces may cost nothing where goods before them took it all; the first ones never do.
  IF amount<0 OR (held<=0 AND (now_is->>'took')::numeric=0) THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  legs:=CASE WHEN amount>0 THEN jsonb_build_array(jsonb_build_object('accountId',asset,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',amount::bigint))||done.legs ELSE '[]' END;
  missing:=north_star_internal.stock_finish_short(released,c,ord.entity,record);
  other:=north_star_internal.stock_finish_other(c,ord.entity,record,kinds);
  plan:=jsonb_build_object('act','finish','company',c,'entity',ord.entity,'record',record,'item',made,'quantity',trim_scale(quantity)::text,
    'planned',trim_scale(ord.planned)::text,'finished',trim_scale(finished)::text,'remaining',trim_scale(remaining)::text,'usedFor',trim_scale(divisor)::text,'short',missing,'other',other,
    'currency',now_is->'currency','scale',now_is->'scale','held',held::text,'amount',amount::text,'left',(held-amount)::text,'date',day,'accounts',done.accounts,'legs',legs,
    'sources',done.sources,'marks',done.marks,'told',north_star_internal.cost_told(now_is,north_star_internal.cost_lines_of(released,operation)),
    'counted',jsonb_build_object('line',now_is->'hourLine','entries',now_is#>'{hours,entries}'));
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0376's review: what the lines come to is told; where each cent stood is not.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_review(operation text,c uuid,released uuid,original uuid,document uuid,record uuid,made uuid,lines jsonb,at timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ DECLARE plan jsonb; BEGIN
  IF north_star_internal.inventory_valued_route(operation,c,released) IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,released,north_star_internal.stock_finish_of(released,operation)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  IF original IS NOT NULL THEN RETURN north_star_internal.stock_finish_undo_plan(c,original,lines,north_star_internal.ledger_business_day(c,at),NULL)-'entry'; END IF;
  plan:=north_star_internal.stock_finish_plan(released,operation,c,record,made,(SELECT sum((l->>'quantity')::numeric) FROM jsonb_array_elements(lines) l),north_star_internal.stock_finish_used(released,operation,c,document),
    north_star_internal.ledger_business_day(c,at))-'legs'-'sources'-'marks'-'counted';
  -- The names stand beside what the digest covers, never in it: they depend on who reads.
  IF jsonb_path_exists(plan,'$.accounts[*].dimensions') THEN plan:=jsonb_set(plan,'{accounts}',(SELECT jsonb_agg((a-'dimensions')||CASE WHEN a ? 'dimensions'
    THEN jsonb_build_object('for',north_star_internal.stock_mark_names(c,released,a->'dimensions')) ELSE '{}'::jsonb END ORDER BY n)
    FROM jsonb_array_elements(plan->'accounts') WITH ORDINALITY x(a,n))); END IF;
  -- What each line takes follows from the lines and the plan, and both are what the yes names.
  RETURN plan||jsonb_build_object('parts',(SELECT jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount::text) ORDER BY p.n)
    FROM north_star_internal.stock_finish_parts(lines,ARRAY(SELECT (x->>'share')::numeric FROM jsonb_array_elements(plan->'accounts') WITH ORDINALITY y(x,k) ORDER BY k)) p)); END $$;

-- Which hours a press counted, for the job's own figure; nothing where the type counts none.
CREATE FUNCTION north_star_internal.cost_hours_keep(c uuid,entity text,record uuid,press uuid,counted jsonb,plan jsonb,at timestamptz) RETURNS void
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.cost_hours(tenant_id,environment_id,company_id,press_id,entity_id,record_id,line_id,came_minor,hours,recorded_at)
    SELECT north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,press,entity,record,counted->>'line',(l->>'came')::bigint,counted->'entries',at
      FROM jsonb_array_elements(plan#>'{told,lines}') l WHERE l->>'kind'='hours' AND counted->>'line' IS NOT NULL AND counted->'entries'<>'{}' $$;

-- 0376's booking of a finish: each cent says its line and where it stood.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_book(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; m platform.inventory_movement_facts; goods numeric; plan jsonb; own jsonb; line record; place record;
  press uuid:=gen_random_uuid(); id uuid; entry uuid; at timestamptz; BEGIN
  -- Any of them: the document's own comparison let one item, made on one record at one moment, through.
  SELECT * INTO STRICT m FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id) ORDER BY x.movement_id LIMIT 1;
  SELECT CASE WHEN min(x.quantity_delta)>0 AND count(DISTINCT (x.item_id,x.cost_object_entity_id,x.cost_object_record_id,x.effective_at))=1 THEN sum(x.quantity_delta) END INTO goods
    FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id);
  IF goods IS NULL OR (SELECT y.disposition FROM platform.stock_accounting_outcomes y WHERE (y.tenant_id,y.environment_id,y.company_id,y.transaction_id)=
      (t,e,c,a.transaction_id)) IS DISTINCT FROM 'zeroValue' THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,a.operation_id) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_plan(a.release_id,a.operation_id,c,m.cost_object_record_id,m.item_id,goods,
    north_star_internal.stock_finish_used(a.release_id,a.operation_id,c,a.source_record_id),north_star_internal.ledger_business_day(c,m.effective_at));
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  -- What the record's accounts give, in the plan's order; the first leg is stock itself.
  own:=coalesce((SELECT jsonb_agg(l ORDER BY n) FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n) WHERE n>1),'[]');
  IF plan->>'amount'<>'0' THEN
    entry:=north_star_internal.stock_cost_journal(a.release_id,c,press,plan->>'currency',(plan->>'date')::date,plan->'legs',NULL,'stock.finished',
      jsonb_build_object('gathered',jsonb_build_object('dimensionId','costObject','entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id),'marks',coalesce(plan->'marks','[]')));
    PERFORM north_star_internal.cost_hours_keep(c,m.cost_object_entity_id,m.cost_object_record_id,press,plan->'counted',plan,at);
    SELECT p.effective_at,p.recorded_at INTO STRICT place FROM north_star_internal.stock_cost_place(c,m.item_id) p; END IF;
  FOR line IN SELECT p.id,p.amount,p.cells,x.movement_id,x.quantity_delta FROM platform.inventory_movement_facts x
      LEFT JOIN north_star_internal.stock_finish_parts(a.reviewed->'lines',ARRAY(SELECT CASE l->>'side' WHEN 'C' THEN 1 ELSE -1 END*(l->>'amount')::numeric
        FROM jsonb_array_elements(own) WITH ORDINALITY y(l,k) ORDER BY k)) p ON p.id=x.source_line_id::text
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id) ORDER BY p.n,x.movement_id LOOP
    id:=NULL;
    IF plan->>'amount'<>'0' THEN
      -- A line whose cents of several accounts cancel out, or are less than nothing, has no cost that can stand on it.
      IF line.amount IS NULL OR line.amount<0 OR (line.amount=0 AND 0<>ANY(line.cells)) THEN RAISE EXCEPTION 'stockFinish.noShare'; END IF;
      IF line.amount>0 THEN
        -- The first line's cost has the name the entry has.
        id:=coalesce(press,gen_random_uuid()); press:=NULL;
        INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,
            source_record_id,currency_code,minor_scale,amount_minor,split,goods_id,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
          VALUES(t,e,c,id,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
            line.amount::bigint,'gathered',line.movement_id,entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
        INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
          VALUES(t,e,c,id,line.movement_id,m.item_id,line.amount::bigint,line.amount::bigint,place.effective_at,greatest(at,place.recorded_at));
        INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor,line_id,origin_account_id,origin_role_id,origin_members)
          SELECT t,e,c,id,k,(l->>'accountId')::uuid,l->>'roleId',CASE WHEN l ?| ARRAY['costObject','dimensions'] THEN north_star_internal.ledger_dimension_join(l->'costObject',l->'dimensions') END,line.cells[k]::bigint,
              coalesce(plan#>>ARRAY['sources',(k-1)::text,'line'],'parts'),(plan#>>ARRAY['sources',(k-1)::text,'account'])::uuid,plan#>>ARRAY['sources',(k-1)::text,'role'],
              nullif(plan#>ARRAY['sources',(k-1)::text,'members'],'null')
            FROM jsonb_array_elements(own) WITH ORDINALITY x(l,k) WHERE line.cells[k]<>0; END IF; END IF;
    INSERT INTO platform.stock_finishes(tenant_id,environment_id,company_id,movement_id,transaction_id,order_entity_id,order_record_id,item_id,quantity,planned,addition_id,recorded_at)
      VALUES(t,e,c,line.movement_id,a.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,line.quantity_delta,(plan->>'planned')::numeric,id,at); END LOOP; END $$;

-- 0376's undo: the leg of stock is told by its kind of account; a waiting account has no mark either.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_unbook(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; plan jsonb; legs jsonb; place record; one record; press uuid:=gen_random_uuid(); id uuid; entry uuid; at timestamptz; BEGIN
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,north_star_internal.stock_finish_of(a.release_id,a.operation_id)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_undo_plan(c,(a.reviewed->>'originalTransaction')::uuid,
    (SELECT jsonb_agg(jsonb_build_object('movement',m.reversal_of_movement_id,'quantity',(-m.quantity_delta)::text)) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id)),
    north_star_internal.ledger_business_day(c,(a.reviewed->>'effectiveAt')::timestamptz),a.transaction_id);
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  IF plan->'additions'='[]' THEN RETURN; END IF;
  IF plan->>'whole' IS NOT NULL THEN
    -- The legs exactly as the writer mirrors them, for the claim's digest.
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
        'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
        CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,(plan->>'whole')::uuid);
  ELSE
    -- A part of the entry: stock gives exactly the cents these lines took, each account gets its own back.
    SELECT jsonb_build_array(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'side','C','amount',(plan->>'amount')::bigint)) INTO STRICT legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,(plan->>'entry')::uuid) AND l.role_id='northstar.ledger:role.inventory_asset';
    SELECT legs||jsonb_agg(jsonb_build_object('accountId',x.account_id,'roleId',x.role_id,'side',CASE WHEN x.minor>0 THEN 'D' ELSE 'C' END,'amount',abs(x.minor)::bigint)
        ||CASE WHEN x.members IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(x.members) END ORDER BY x.at) INTO legs FROM (
      SELECT s.account_id,s.role_id,s.members,sum(s.amount_minor) AS minor,min(s.position) AS at FROM platform.stock_finish_sources s
        JOIN jsonb_array_elements(plan->'additions') y ON y->>'addition'=s.addition_id::text
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) GROUP BY 1,2,3) x WHERE x.minor<>0; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  entry:=north_star_internal.stock_cost_journal(a.release_id,c,press,plan->>'currency',(plan->>'date')::date,legs,(plan->>'whole')::uuid,'stock.finishUndone',
    CASE WHEN plan->>'whole' IS NULL THEN jsonb_build_object('gathered',jsonb_build_object('dimensionId','costObject','entityId',plan->'entity','recordId',plan->'record'),
      'marks',(SELECT coalesce(jsonb_agg(DISTINCT d),'[]') FROM jsonb_array_elements(legs) l CROSS JOIN LATERAL jsonb_array_elements(coalesce(l->'dimensions','[]')) d)) END);
  -- The cost goes out before the goods do: a moment without goods and with a value locks the item for good. Its place
  -- is right before this undo's own goods, and after everything else of the item: a fact in that very millisecond counts too.
  SELECT m.item_id,m.effective_at,m.recorded_at-interval '1 millisecond' AS recorded_at INTO STRICT place FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id) ORDER BY m.effective_at,m.recorded_at LIMIT 1;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,place.item_id)
        AND m.transaction_id<>a.transaction_id AND (m.effective_at,m.recorded_at)>=(place.effective_at,place.recorded_at))
    OR EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(t,e,c,place.item_id)
        AND (s.effective_at,s.recorded_at)>=(place.effective_at,place.recorded_at)) THEN RAISE EXCEPTION 'stockFinish.undoMoment'; END IF;
  FOR one IN SELECT (y->>'addition')::uuid AS undoes,(y->>'movement')::uuid AS movement,(y->>'amount')::bigint AS amount FROM jsonb_array_elements(plan->'additions') WITH ORDINALITY x(y,n) ORDER BY n LOOP
    id:=coalesce(press,gen_random_uuid()); press:=NULL;
    INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,undoes,release_id,operation_id,source_entity_id,
        source_record_id,currency_code,minor_scale,amount_minor,split,goods_id,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      VALUES(t,e,c,id,one.undoes,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
        -one.amount,'gathered',one.movement,entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
    INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
      SELECT t,e,c,id,s.movement_id,s.item_id,-s.share_minor,-s.stocked_minor,place.effective_at,place.recorded_at
        FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,one.undoes);
    INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor,line_id,origin_account_id,origin_role_id,origin_members)
      SELECT t,e,c,id,s.position,s.account_id,s.role_id,s.members,-s.amount_minor,s.line_id,s.origin_account_id,s.origin_role_id,s.origin_members FROM platform.stock_finish_sources s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,one.undoes); END LOOP; END $$;

-- 0376's check: every account goods took from, a waiting one and a wage account too.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH ours AS (SELECT a.* FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND a.split='gathered'),
  sources AS (SELECT a.entry_id,s.account_id,sum(s.amount_minor) AS amount FROM ours a JOIN platform.stock_finish_sources s USING (tenant_id,environment_id,company_id,addition_id) GROUP BY 1,2),
  lines AS (SELECT l.entry_id,l.account_id,sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) AS amount FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND l.entry_id IN (SELECT entry_id FROM ours) AND l.role_id<>'northstar.ledger:role.inventory_asset' GROUP BY 1,2),
  apart AS (SELECT entry_id FROM sources s FULL JOIN lines l USING (entry_id,account_id) WHERE coalesce(s.amount,0)<>coalesce(l.amount,0)),
  wrong AS (SELECT a.currency_code AS code,(array_agg(h.movement_id ORDER BY h.movement_id))[1] AS movement
    FROM ours a JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id)
    WHERE a.entry_id IN (SELECT entry_id FROM apart) OR a.amount_minor IS DISTINCT FROM (SELECT sum(s.amount_minor) FROM platform.stock_finish_sources s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.addition_id)) GROUP BY 1)
  SELECT r.currency_code,r.fact_minor,r.asset_minor,r.held_minor,r.entitlement_minor,r.clearing_minor,coalesce(r.first_movement,w.movement),r.difference
    FROM north_star_internal.stock_books_reconcile_additions(c) r LEFT JOIN wrong w ON w.code=r.currency_code ORDER BY r.currency_code
$$;

-- What goods and waiting accounts hold of the hours a record was clocked, by the last press that counted them.
CREATE FUNCTION north_star_internal.cost_hours_booked(entity text,record uuid) RETURNS TABLE(entry uuid,waiting numeric,goods numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH last AS MATERIALIZED (SELECT DISTINCT ON (h.company_id) h.* FROM platform.cost_hours h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) ORDER BY h.company_id,h.sequence DESC),
  part AS (SELECT l.hours,greatest(l.came_minor,1)::numeric AS came,
      coalesce((SELECT sum(k.amount) FROM north_star_internal.cost_taken(l.company_id,entity,record) k WHERE k.line_id=l.line_id),0) AS took,
      coalesce((SELECT sum(w.amount) FROM north_star_internal.cost_waiting(l.company_id,entity,record) w WHERE w.line_id=l.line_id),0) AS waits FROM last l)
  SELECT x.key::uuid,x.value::numeric*least(p.waits/p.came,1-least(p.took/p.came,1)),x.value::numeric*least(p.took/p.came,1) FROM part p CROSS JOIN LATERAL jsonb_each_text(p.hours) x $$;

-- 0288's sentence on the record's page. By the company's choice it tells the lines, what waits and what is left out too.
CREATE OR REPLACE FUNCTION north_star_internal.stock_finish_standing(released uuid,entity text,record uuid,c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.inventory_stock_plan(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released);
  route jsonb; ord record; kinds uuid[]; now_is jsonb; today date; problem text; BEGIN
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v JOIN jsonb_array_elements(plan->'relations') r
    ON r->>'relationId'=v#>>'{block,roles,costObject}' WHERE v#>'{block,gathers}' IS NOT NULL AND r->>'targetEntityId'=entity ORDER BY v->>'operationId' LIMIT 1;
  IF NOT FOUND OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN RETURN NULL; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(plan,route,c,record);
  IF ord.item IS NULL OR ord.planned IS NULL THEN RETURN NULL; END IF;
  IF NOT north_star_internal.stock_cost_right(c,released) THEN RETURN jsonb_build_object('status','withheld'); END IF;
  kinds:=north_star_internal.stock_finish_kinds(c,entity,record,ord.item);
  today:=north_star_internal.ledger_business_day(c,clock_timestamp());
  IF north_star_internal.cost_by_choice(c,entity,record,today) THEN
    -- A record whose cost cannot be told says why, and its page opens all the same.
    <<told>> BEGIN now_is:=north_star_internal.cost_now(released,route->>'operationId',c,entity,record,kinds,today);
    EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'stockFinish.%' THEN RAISE; END IF; problem:=SQLERRM; END;
    RETURN jsonb_strip_nulls(jsonb_build_object('status','available','planned',trim_scale(ord.planned)::text,'finished',trim_scale(north_star_internal.stock_finished(c,entity,record))::text,
      'held',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',now_is->'currency','scale',now_is->'scale','amount',x.amount::text)),'[]') FROM (SELECT sum((p->>'open')::numeric) AS amount
        FROM jsonb_array_elements((now_is->'parts')||(now_is->'lines')) p) x WHERE x.amount<>0),
      'waits',(SELECT jsonb_agg(jsonb_build_object('on',y.on_account,'currency',now_is->'currency','scale',now_is->'scale','amount',y.amount::text) ORDER BY y.on_account) FROM (SELECT (w->>'code')||' '||(w->>'label') AS on_account,
        sum((w->>'amount')::numeric) AS amount FROM jsonb_array_elements(now_is->'waiting') w GROUP BY 1) y),'currency',now_is->'currency','scale',now_is->'scale',
      'told',CASE WHEN problem IS NULL THEN north_star_internal.cost_told(now_is,north_star_internal.cost_lines_of(released,route->>'operationId')) END,'problem',problem))
      ||jsonb_build_object('other',north_star_internal.stock_finish_other(c,entity,record,kinds)); END IF;
  RETURN jsonb_build_object('status','available','planned',trim_scale(ord.planned)::text,'finished',trim_scale(north_star_internal.stock_finished(c,entity,record))::text,
    'held',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'scale',minor_unit,'amount',amount::text) ORDER BY currency),'[]') FROM (
      SELECT h.currency,u.minor_unit,sum(h.net) AS amount FROM north_star_internal.stock_finish_held(c,entity,record,kinds) h
        JOIN platform.ledger_currencies u ON u.currency_code=h.currency GROUP BY 1,2 HAVING sum(h.net)<>0) x),
    'other',north_star_internal.stock_finish_other(c,entity,record,kinds)); END $$;


-- The operation a press names, and the record it is of. `wait` asks what the finish of that type asks; `choose` asks the
-- right that sets the company's stock accounts.
CREATE FUNCTION north_star_internal.cost_target(released uuid,operation text,record uuid,locking boolean,OUT act text,OUT entity text,OUT finish text,OUT company uuid,OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); op jsonb; head jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'operationId'=operation AND o->>'lifecycle'='active' AND o->>'confirmation'='humanRequired' AND o#>>'{gatheredCost,bindingVersion}'='gatheredCost/v1'
      AND o#>>'{effect,capability,targetId}'='northstar.ledger:capability.ledger_gathered_cost_'||(o#>>'{gatheredCost,act}');
  act:=op#>>'{gatheredCost,act}'; entity:=op#>>'{gatheredCost,entityId}'; finish:=op#>>'{gatheredCost,finish}';
  SELECT h INTO head FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target')->'entities') h
    WHERE h->>'entityId'=entity AND h ? 'legalEntity';
  IF op IS NULL OR head IS NULL OR record IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  EXECUTE format('SELECT legal_entity_id,%I FROM north_star_module.%I WHERE (tenant_id,environment_id,%I)=($1,$2,$3) AND %I IS NULL %s',head#>>'{optimisticRevision,column}',
    head->>'physicalTableName',head#>>'{recordIdentity,column}',head#>>'{archive,archivedAtColumn}',CASE WHEN locking THEN 'FOR SHARE' ELSE '' END) INTO company,revision USING t,e,record;
  IF company IS NULL OR NOT north_star_internal.ledger_may(company,op->>'permissionId',op#>>'{gatheredCost,resource}')
    OR NOT (CASE act WHEN 'wait' THEN north_star_internal.stock_finish_may(company,released,finish)
      ELSE north_star_internal.ledger_may(company,'northstar.ledger:permission.stock_setup','northstar.ledger:capability.books') END)
    OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;

-- What a press books: `put` brings what waits to what is still to go into goods, up to the day, either way; `back` takes
-- so much of it, or all, to where it came from. Nothing is added once nothing is left to finish.
CREATE FUNCTION north_star_internal.cost_wait_plan(released uuid,finish text,c uuid,entity text,record uuid,act text,day date,much numeric) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); stock jsonb:=north_star_internal.inventory_stock_plan(t,e,released);
  route jsonb; ord record; kinds uuid[]; left_to numeric; books platform.ledger_companies; now_is jsonb; own jsonb; one jsonb; w jsonb; goal numeric; move numeric; piece numeric; total numeric; role text;
  newest date; today date; moves jsonb:='[]'; legs jsonb; plan jsonb; m record; BEGIN
  IF act NOT IN ('put','back') OR day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT v INTO route FROM jsonb_array_elements(stock#>'{documentStock,operations}') v WHERE v->>'operationId'=finish AND v#>'{block,gathers}' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(stock,route,c,record);
  kinds:=coalesce(north_star_internal.stock_finish_kinds(c,entity,record,ord.item),'{}');
  left_to:=ord.planned-north_star_internal.stock_finished(c,entity,record);
  newest:=north_star_internal.cost_last_day(c,entity,record); today:=north_star_internal.ledger_business_day(c,clock_timestamp());
  IF day<newest THEN RAISE EXCEPTION 'stockFinish.beforePress: %',newest; END IF;
  IF day>today THEN RAISE EXCEPTION 'stockFinish.afterToday: %',today; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  now_is:=north_star_internal.cost_now(released,finish,c,entity,record,kinds,day);
  own:=north_star_internal.cost_marks(released,c,entity,record);
  IF act='back' THEN
    SELECT coalesce(sum((x->>'amount')::numeric),0) INTO total FROM jsonb_array_elements(now_is->'waiting') x;
    IF total=0 THEN RAISE EXCEPTION 'stockFinish.nothingWaits'; END IF;
    -- Typed in the currency; the books count its smallest part.
    much:=trim_scale(much*power(10::numeric,(now_is->>'scale')::int));
    IF much<=0 OR much<>trunc(much) THEN RAISE EXCEPTION 'stockFinish.amountInvalid'; END IF;
    IF much>total THEN RAISE EXCEPTION 'stockFinish.onlyWaits: % % %',total,now_is->>'currency',now_is->>'scale'; END IF;
    move:=coalesce(much,total);
    FOR w IN SELECT x FROM jsonb_array_elements(now_is->'waiting') WITH ORDINALITY y(x,n) ORDER BY n DESC LOOP
      piece:=least(move,(w->>'amount')::numeric); CONTINUE WHEN piece<=0; move:=move-piece;
      moves:=moves||jsonb_build_array(w||jsonb_build_object('move',-piece)); END LOOP;
  ELSE
    IF (now_is#>>'{hours,missing}')::numeric>0 THEN RAISE EXCEPTION 'stockFinish.hoursWithoutRate: %',now_is#>>'{hours,missing}'; END IF;
    IF EXISTS (SELECT FROM north_star_internal.stock_finish_lines(c,entity,record,kinds) l JOIN platform.document_tax_assessments x
        ON (x.tenant_id,x.environment_id,x.company_id,x.document_entity_id,x.record_id)=(t,e,c,l.source_type,l.source_id) WHERE x.tax_total<>0 AND now_is#>>'{way,parts,waits}' IS NOT NULL
          AND NOT (l.role_id='northstar.ledger:role.cost_of_sales' AND EXISTS (SELECT FROM platform.stock_cost_additions b
            WHERE (b.tenant_id,b.environment_id,b.company_id,b.source_entity_id,b.source_record_id,b.split)=(t,e,c,l.source_type,l.source_id,'bill')))
        GROUP BY l.source_type,l.source_id HAVING sum(l.counted)<>0) THEN RAISE EXCEPTION 'stockFinish.taxed'; END IF;
    FOR one IN SELECT x FROM (SELECT p||jsonb_build_object('line','parts','waitsOn',now_is#>'{way,parts,waits}') AS x,0 AS k,n FROM jsonb_array_elements(now_is->'parts') WITH ORDINALITY y(p,n)
        UNION ALL SELECT l,1,n FROM jsonb_array_elements(now_is->'lines') WITH ORDINALITY y(l,n)) z ORDER BY k,n LOOP
      goal:=CASE WHEN coalesce(left_to,1)<=0 THEN 0 WHEN one->>'waitsOn' IS NULL THEN least((one->>'waits')::numeric,greatest((one->>'open')::numeric,0)) ELSE greatest((one->>'open')::numeric,0) END;
      move:=goal-(one->>'waits')::numeric;
      IF move>0 THEN
        SELECT a.kind_role_id INTO role FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,(one->>'account')::uuid);
        IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.noAccount: %',one->>'label'; END IF;
        moves:=moves||jsonb_build_array(jsonb_build_object('line',one->'line','account',one->'account','role',role,'waiting',one->'waitsOn','move',move,
          'members',CASE WHEN one->>'line'='parts' THEN one->'members' ELSE own END));
      ELSE
        move:=-move;
        FOR w IN SELECT x FROM jsonb_array_elements(now_is->'waiting') WITH ORDINALITY y(x,n) WHERE x->>'line'=one->>'line'
            AND (one->>'line'<>'parts' OR (x->>'account'=one->>'account' AND x->'members'=one->'members')) ORDER BY n DESC LOOP
          piece:=least(move,(w->>'amount')::numeric); CONTINUE WHEN piece<=0; move:=move-piece;
          moves:=moves||jsonb_build_array(w||jsonb_build_object('move',-piece)); END LOOP; END IF; END LOOP; END IF;
  -- One leg on each waiting account, one for every account a cost left or goes back to.
  SELECT jsonb_agg(leg ORDER BY k,at) INTO legs FROM (
    SELECT 0 AS k,min(n) AS at,jsonb_build_object('accountId',x->'waiting','roleId','northstar.ledger:role.other_current_asset','side',CASE WHEN sum((x->>'move')::numeric)>0 THEN 'D' ELSE 'C' END,
        'amount',abs(sum((x->>'move')::numeric))::bigint) AS leg FROM jsonb_array_elements(moves) WITH ORDINALITY y(x,n) GROUP BY x->'waiting' HAVING sum((x->>'move')::numeric)<>0
    UNION ALL SELECT 1,min(n),jsonb_build_object('accountId',x->'account','roleId',x->'role','side',CASE WHEN sum((x->>'move')::numeric)>0 THEN 'C' ELSE 'D' END,'amount',abs(sum((x->>'move')::numeric))::bigint)
        ||CASE WHEN nullif(x->'members','null') IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(x->'members') END
      FROM jsonb_array_elements(moves) WITH ORDINALITY y(x,n) GROUP BY x->'account',x->'role',x->'members' HAVING sum((x->>'move')::numeric)<>0) z;
  plan:=jsonb_build_object('act',act,'company',c,'entity',entity,'record',record,'day',day,'currency',now_is->'currency','scale',now_is->'scale','moves',moves,'legs',coalesce(legs,'[]'),
    'total',(SELECT coalesce(sum((x->>'move')::numeric),0)::text FROM jsonb_array_elements(moves) x),'told',north_star_internal.cost_told(now_is,north_star_internal.cost_lines_of(released,finish)),
    'nothingLeft',coalesce(left_to,1)<=0,'counted',jsonb_build_object('line',now_is->'hourLine','entries',now_is#>'{hours,entries}'));
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

CREATE FUNCTION platform.cost_wait_review(released uuid,operation text,record uuid,act text,day date,much text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE at record; plan jsonb; BEGIN
  SELECT * INTO at FROM north_star_internal.cost_target(released,operation,record,false);
  IF at.act<>'wait' THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  plan:=north_star_internal.cost_wait_plan(released,at.finish,at.company,at.entity,record,act,day,much::numeric);
  -- The legs in words; a mark is named as this person may see it, beside what the digest covers.
  RETURN (plan-'moves'-'legs'-'counted'-'company'-'record'-'entity')||jsonb_build_object('revision',at.revision,'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',a.account_code,'label',a.label,
      'side',l->'side','amount',l->>'amount')||CASE WHEN l ? 'dimensions' THEN jsonb_build_object('for',north_star_internal.stock_mark_names(at.company,released,l->'dimensions')) ELSE '{}' END ORDER BY n),'[]')
    FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n) JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id::text)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),at.company,l->>'accountId'))); END $$;

-- The head of both presses, as 0261's: the person's yes, the live release and policy, the record, its version.
CREATE FUNCTION north_star_internal.cost_head(which text,grant_key uuid,released uuid,expected_fence bigint,operation text,request_key uuid,channel text,policy_version text,input jsonb,keys text[],
  OUT company uuid,OUT entity text,OUT finish text,OUT record uuid,OUT invocation uuid,OUT policy text,OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); at record; locked text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input-'recordId'-'expectedRevision'-'arguments'<>'{}'
     OR coalesce(input->>'recordId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number' OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object' OR (input->'arguments')-keys<>'{}'
     OR EXISTS (SELECT FROM jsonb_each(input->'arguments') a WHERE jsonb_typeof(a.value) NOT IN ('string','null')) THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  record:=(input->>'recordId')::uuid;
  invocation:=north_star_internal.ledger_consume_grant(grant_key,'northstar.ledger:capability.ledger_gathered_cost_'||which,released,expected_fence,operation,request_key,input,channel);
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked:=platform.lock_current_policy_epoch(t,e);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/'||locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO at FROM north_star_internal.cost_target(released,operation,record,true);
  IF at.act IS DISTINCT FROM which OR north_star_internal.ledger_company_live(at.company,true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF at.revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  company:=at.company; entity:=at.entity; finish:=at.finish; revision:=at.revision; policy:='northstar.current-policy/'||locked;
  -- Every bill, void, finish and press meets on this row; what follows is read after it.
  PERFORM FROM platform.ledger_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) FOR NO KEY UPDATE; END $$;

CREATE FUNCTION platform.cost_wait_apply(grant_key uuid,released uuid,expected_fence bigint,operation text,request_key uuid,channel text,policy_version text,input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); h record; plan jsonb; press uuid:=gen_random_uuid(); entry uuid; at timestamptz; BEGIN
  SELECT * INTO h FROM north_star_internal.cost_head('wait',grant_key,released,expected_fence,operation,request_key,channel,policy_version,input,ARRAY['act','day','much','digest']);
  plan:=north_star_internal.cost_wait_plan(released,h.finish,h.company,h.entity,h.record,input#>>'{arguments,act}',north_star_internal.ledger_civil_date(input#>>'{arguments,day}'),
    (input#>>'{arguments,much}')::numeric);
  IF plan->>'digest' IS DISTINCT FROM input#>>'{arguments,digest}' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  IF plan->'legs'='[]' THEN RAISE EXCEPTION 'stockFinish.nothingNew'; END IF;
  entry:=north_star_internal.stock_cost_journal(released,h.company,press,plan->>'currency',(plan->>'day')::date,plan->'legs',NULL,
    CASE WHEN (plan->>'total')::numeric>=0 THEN 'stock.costWaits' ELSE 'stock.costWaitsBack' END,
    jsonb_build_object('gathered',jsonb_build_object('dimensionId','costObject','entityId',h.entity,'recordId',h.record),
      'marks',(SELECT coalesce(jsonb_agg(DISTINCT d),'[]') FROM jsonb_array_elements(plan->'legs') l CROSS JOIN LATERAL jsonb_array_elements(coalesce(l->'dimensions','[]')) d)));
  at:=date_trunc('milliseconds',clock_timestamp());
  INSERT INTO platform.cost_waits(tenant_id,environment_id,company_id,press_id,position,entity_id,record_id,line_id,account_id,role_id,members,waiting_account_id,currency_code,amount_minor,
      entry_id,accounting_date,principal_id,invocation_id,recorded_at)
    SELECT t,e,h.company,press,n,h.entity,h.record,x->>'line',(x->>'account')::uuid,x->>'role',nullif(x->'members','null'),(x->>'waiting')::uuid,plan->>'currency',(x->>'move')::bigint,
        entry,(plan->>'day')::date,nullif(current_setting('north_star.principal_id',true),'')::uuid,h.invocation,at FROM jsonb_array_elements(plan->'moves') WITH ORDINALITY y(x,n);
  IF plan->>'act'='put' THEN PERFORM north_star_internal.cost_hours_keep(h.company,h.entity,h.record,press,plan->'counted',plan,at); END IF;
  RETURN jsonb_build_object('invocationId',h.invocation,'policyVersion',h.policy,'revision',h.revision,'changes',jsonb_build_array(
    jsonb_build_object('fact','costWaiting','old',NULL,'new',(plan->>'currency')||' '||(plan->>'total')))); END $$;

-- What a company chose, and what it can choose from: accounts are told only to who may choose.
CREATE FUNCTION platform.cost_ways_read(released uuid,operation text,record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); at record; today date; books platform.ledger_companies; BEGIN
  SELECT * INTO at FROM north_star_internal.cost_target(released,operation,record,false);
  today:=north_star_internal.ledger_business_day(at.company,clock_timestamp());
  SELECT * INTO books FROM platform.ledger_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,at.company);
  RETURN jsonb_build_object('company',at.company,'entity',at.entity,'finish',at.finish,'revision',at.revision,'today',today,'closedThrough',books.closed_through,
    'design',north_star_internal.cost_lines_of(released,at.finish),
    'ways',(SELECT coalesce(jsonb_agg(jsonb_build_object('from',w.from_day,'lines',(SELECT coalesce(jsonb_agg(l||jsonb_build_object('accountName',a.account_code||' '||a.label,'waitsName',b.account_code||' '||b.label)),'[]')
        FROM jsonb_array_elements(w.lines) l LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id::text)=(t,e,at.company,l->>'account')
          LEFT JOIN platform.ledger_accounts b ON (b.tenant_id,b.environment_id,b.company_id,b.account_id::text)=(t,e,at.company,l->>'waits'))) ORDER BY w.version DESC),'[]')
      FROM platform.cost_ways w WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id)=(t,e,at.company,at.entity)))
    ||CASE WHEN at.act='choose' THEN jsonb_build_object('accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.account_id,'code',a.account_code,'label',a.label,
        'waits',a.kind_role_id='northstar.ledger:role.other_current_asset') ORDER BY a.account_code COLLATE "C"),'[]') FROM platform.ledger_accounts a
        WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,at.company) AND north_star_internal.cost_account_fits(at.company,a.account_id,NULL)),
      'currencies',(SELECT jsonb_agg(k.currency_code ORDER BY k.currency_code) FROM platform.ledger_currencies k)) ELSE '{}' END; END $$;

-- An account a cost may leave (a cost account) or wait on (an other current asset): in use, no account of stock and none
-- between companies.
CREATE FUNCTION north_star_internal.cost_account_fits(c uuid,account uuid,waits boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,account)
    AND a.active AND a.kind_role_id=ANY(CASE WHEN waits IS NOT TRUE THEN ARRAY['northstar.ledger:role.expense','northstar.ledger:role.other_expense','northstar.ledger:role.cost_of_sales'] ELSE '{}' END
      ||CASE WHEN waits IS NOT FALSE THEN ARRAY['northstar.ledger:role.other_current_asset'] ELSE '{}' END)
    AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=(a.tenant_id,a.environment_id,a.company_id,a.account_id))
    AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id)=(a.tenant_id,a.environment_id,a.company_id)
      AND a.account_id IN (d.due_from_account_id,d.due_to_account_id))) $$;

CREATE FUNCTION platform.cost_ways_apply(grant_key uuid,released uuid,expected_fence bigint,operation text,request_key uuid,channel text,policy_version text,input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); h record; day date; given jsonb; one jsonb; design jsonb; lines jsonb:='[]'; own jsonb; last platform.cost_ways; books platform.ledger_companies; BEGIN
  SELECT * INTO h FROM north_star_internal.cost_head('choose',grant_key,released,expected_fence,operation,request_key,channel,policy_version,input,ARRAY['from','lines']);
  day:=north_star_internal.ledger_civil_date(input#>>'{arguments,from}');
  IF day IS NULL OR NOT pg_input_is_valid(input#>>'{arguments,lines}','jsonb') THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  given:=(input#>>'{arguments,lines}')::jsonb; design:=north_star_internal.cost_lines_of(released,h.finish);
  IF jsonb_typeof(given) IS DISTINCT FROM 'array' OR jsonb_array_length(given)>20 OR (SELECT count(DISTINCT l->>'line')<count(*) FROM jsonb_array_elements(given) l) THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,h.company);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  SELECT * INTO last FROM platform.cost_ways w WHERE (w.tenant_id,w.environment_id,w.company_id,w.entity_id)=(t,e,h.company,h.entity) ORDER BY w.version DESC LIMIT 1;
  IF day<last.from_day THEN RAISE EXCEPTION 'stockFinish.chosenFrom: %',last.from_day; END IF;
  FOR one IN SELECT l FROM jsonb_array_elements(given) l LOOP
    own:=CASE WHEN one->>'line'='parts' THEN '{"kind":"parts"}' ELSE (SELECT d FROM jsonb_array_elements(design) d WHERE d->>'line'=one->>'line') END;
    IF own IS NULL OR one-ARRAY['line','account','waits','value','currency']<>'{}' OR EXISTS (SELECT FROM jsonb_each(one) x WHERE jsonb_typeof(x.value)<>'string') THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    IF own->>'kind'='parts' AND (one ? 'account' OR one ? 'value') THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
    IF own->>'kind'<>'parts' AND NOT coalesce(north_star_internal.cost_account_fits(h.company,nullif(one->>'account','')::uuid,false),false) THEN RAISE EXCEPTION 'stockFinish.noAccount: %',own->>'label'; END IF;
    IF one ? 'waits' AND NOT coalesce(north_star_internal.cost_account_fits(h.company,(one->>'waits')::uuid,true),false) THEN RAISE EXCEPTION 'stockFinish.waitingAccount: %',coalesce(own->>'label','parts'); END IF;
    IF (own->>'kind' IN ('perHour','percent'))<>(one ? 'value') OR (own->>'kind' IN ('perHour','field'))<>(one ? 'currency') OR coalesce(one->>'value','0') !~ '^[0-9]{1,9}([.][0-9]{1,4})?$'
      OR (one ? 'currency' AND NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code=one->>'currency')) THEN RAISE EXCEPTION 'stockFinish.wayValue: %',coalesce(own->>'label','parts'); END IF;
    lines:=lines||jsonb_build_array(one); END LOOP;
  INSERT INTO platform.cost_ways VALUES(t,e,h.company,h.entity,coalesce(last.version,0)+1,day,lines,nullif(current_setting('north_star.principal_id',true),'')::uuid,h.invocation,clock_timestamp());
  RETURN jsonb_build_object('invocationId',h.invocation,'policyVersion',h.policy,'revision',h.revision,'changes',jsonb_build_array(
    jsonb_build_object('fact','costWays','old',last.from_day,'new',day::text||' '||lines::text))); END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_finish_plan_of_parts(uuid,text,uuid,uuid,uuid,numeric,numeric,date),
  north_star_internal.cost_lines_of(uuid,text),north_star_internal.cost_way_on(uuid,text,date),north_star_internal.cost_waiting(uuid,text,uuid),
  north_star_internal.cost_taken(uuid,text,uuid),north_star_internal.cost_marks(uuid,uuid,text,uuid),
  north_star_internal.cost_last_day(uuid,text,uuid),north_star_internal.cost_hours_of(uuid,uuid,text,uuid,date),
  north_star_internal.cost_way_last(uuid,text,text,date),north_star_internal.cost_now(uuid,text,uuid,text,uuid,uuid[],date),
  north_star_internal.ledger_mark_copied(uuid,text,jsonb,jsonb),north_star_internal.cost_by_choice(uuid,text,uuid,date),
  north_star_internal.cost_legs(uuid,uuid,text,uuid,jsonb,numeric,numeric),north_star_internal.cost_told(jsonb,jsonb),
  north_star_internal.stock_finish_plan(uuid,text,uuid,uuid,uuid,numeric,numeric,date),
  north_star_internal.cost_hours_keep(uuid,text,uuid,uuid,jsonb,jsonb,timestamptz),north_star_internal.cost_hours_booked(text,uuid),
  north_star_internal.cost_target(uuid,text,uuid,boolean),north_star_internal.cost_wait_plan(uuid,text,uuid,text,uuid,text,date,numeric),
  platform.cost_wait_review(uuid,text,uuid,text,date,text),north_star_internal.cost_head(text,uuid,uuid,bigint,text,uuid,text,text,jsonb,text[]),
  platform.cost_wait_apply(uuid,uuid,bigint,text,uuid,text,text,jsonb),platform.cost_ways_read(uuid,text,uuid),
  north_star_internal.cost_account_fits(uuid,uuid,boolean),platform.cost_ways_apply(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC;
-- The owner's yes of 28 December 2026: these names, for the program's own sign-in, and each asks the person's rights again.
GRANT EXECUTE ON FUNCTION platform.cost_ways_read(uuid,text,uuid),platform.cost_ways_apply(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.cost_wait_review(uuid,text,uuid,text,date,text),platform.cost_wait_apply(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;
