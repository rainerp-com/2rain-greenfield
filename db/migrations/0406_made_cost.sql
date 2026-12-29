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
-- * Hours are booked only at a rate that names no person (0406): the amount is open to who reads the books.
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
RETURNS TABLE(entry uuid,seconds bigint,company uuid,rate numeric,currency text,way jsonb,on_day date)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
  it AS MATERIALIZED (SELECT t,e,b.block,north_star_internal.labour_rate_facts(t,e,released,b.block,entity,record) AS facts FROM at
    CROSS JOIN LATERAL (SELECT north_star_internal.labour_rate_binding(t,e,released,entity)->>'blockId' AS block) b WHERE b.block IS NOT NULL)
  SELECT v.entry_id,v.seconds,v.company_id,r.rate,r.currency,north_star_internal.cost_way_on(c,entity,v.work_day),v.work_day FROM it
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
--   hours: what was counted and what was left out, in seconds; `older` has the hours, by day, whose own choice is an
--     amount an hour in another currency than the cost
CREATE FUNCTION north_star_internal.cost_now(released uuid,finish text,c uuid,entity text,record uuid,made uuid[],until_day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  design jsonb:=north_star_internal.cost_lines_of(released,finish); way jsonb:=coalesce(north_star_internal.cost_way_on(c,entity,until_day),'{}'); one jsonb; own jsonb; which text;
  parts jsonb; waiting jsonb; later jsonb; taken jsonb; hours jsonb; currencies text[]; cur text; scale smallint:=0; unit numeric:=1; exact jsonb:='{}'; exactly numeric;
  rows jsonb:='[]'; took numeric; waits numeric; came numeric; spec jsonb; col text; typed numeric; hour_line text; other text; older jsonb; BEGIN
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
      coalesce((SELECT jsonb_agg(jsonb_build_object('day',x.day,'currency',x.currency,'scale',(SELECT k.minor_unit FROM platform.ledger_currencies k WHERE k.currency_code=x.currency),'amount',x.amount::text) ORDER BY x.day,x.currency) FROM (SELECT n.day,n.currency,sum(n.counted) AS amount
        FROM named n WHERE n.day>until_day GROUP BY 1,2 HAVING sum(n.counted)<>0) x),'[]') INTO parts,later;
  SELECT array_agg(DISTINCT x ORDER BY x) INTO currencies FROM (SELECT p->>'currency' AS x FROM jsonb_array_elements(parts||waiting||taken) p) y;
  IF cardinality(currencies)>1 THEN RAISE EXCEPTION 'stockFinish.currencies: %',array_to_string(currencies,', '); END IF;
  cur:=currencies[1];
  SELECT d->>'line' INTO hour_line FROM jsonb_array_elements(design) d WHERE d->>'kind'='hours';
  IF cur IS NULL THEN SELECT min(h.currency) INTO cur FROM north_star_internal.cost_hours_of(released,c,entity,record,until_day) h WHERE h.company=c AND h.way ? hour_line; END IF;
  IF cur IS NULL THEN SELECT min(l.value->>'currency') INTO cur FROM jsonb_each(way) l; END IF;
  -- Nothing but an amount an hour of a choice that was in force on the day of the hours.
  IF cur IS NULL THEN SELECT min(l.value->>'currency') INTO cur FROM north_star_internal.cost_hours_of(released,c,entity,record,until_day) h CROSS JOIN LATERAL jsonb_each(h.way) l WHERE h.company=c; END IF;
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
          WHERE x.company=c AND x.way#>>ARRAY[d->>'line','currency']=cur)),'{}') FROM jsonb_array_elements(design) d WHERE d->>'kind'='perHour'),
      (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.day,o.label,o.line),'[]') FROM (SELECT d->>'line' AS line,d->>'label' AS label,x.on_day AS day,x.way#>>ARRAY[d->>'line','currency'] AS currency,sum(x.seconds) AS seconds
        FROM h x CROSS JOIN LATERAL jsonb_array_elements(design) d WHERE x.company=c AND d->>'kind'='perHour'
          AND (x.way#>>ARRAY[d->>'line','value'])::numeric>0 AND x.way#>>ARRAY[d->>'line','currency']<>cur GROUP BY 1,2,3,4) o)
      INTO hours,exact,older FROM h;
    hours:=hours||jsonb_build_object('older',(SELECT coalesce(jsonb_agg(o-'line' ORDER BY n),'[]') FROM jsonb_array_elements(older) WITH ORDINALITY y(o,n)));
    -- As an amount of the record: refused in another currency while the choice in force on this day has it. Under an
    -- older choice nobody can change it any more: those hours are left out and named, never dropped unsaid.
    SELECT min(way#>>ARRAY[o->>'line','currency']) INTO other FROM jsonb_array_elements(older) o WHERE way#>>ARRAY[o->>'line','currency']<>cur; END IF;
  IF other IS NOT NULL THEN RAISE EXCEPTION 'stockFinish.currencies: %',cur||', '||other; END IF;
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
    rows:=rows||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('line',which,'kind',one->>'kind','label',coalesce(one->>'label',own->>'label',which),'used',way ? which,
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

-- The plan before (0348, last stated by tax_in_cost.sql) stays what it was under a name of its own: for every company that chose nothing.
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
  RETURN plan||jsonb_build_object('parts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount::text) ORDER BY p.n)
      FROM north_star_internal.stock_finish_parts(lines,ARRAY(SELECT (x->>'share')::numeric FROM jsonb_array_elements(plan->'accounts') WITH ORDINALITY y(x,k) ORDER BY k)) p),
    -- Goods before these took it all: the last ones cost nothing.
    (SELECT jsonb_agg(jsonb_build_object('id',l->'id','amount','0') ORDER BY n) FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,n)))); END $$;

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
  newest date; today date; moves jsonb:='[]'; legs jsonb; plan jsonb; m record; problem text; BEGIN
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
  own:=north_star_internal.cost_marks(released,c,entity,record);
  IF act='put' THEN now_is:=north_star_internal.cost_now(released,finish,c,entity,record,kinds,day);
  ELSE
    -- What waits may always go back: by what waits alone. The other figures are told when they can be worked out.
    <<told>> BEGIN now_is:=north_star_internal.cost_now(released,finish,c,entity,record,kinds,day);
    EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'stockFinish.%' THEN RAISE; END IF; problem:=SQLERRM; now_is:='{}'; END;
    SELECT now_is||jsonb_build_object('currency',min(w.currency),'scale',(SELECT k.minor_unit FROM platform.ledger_currencies k WHERE k.currency_code=min(w.currency)),
        'waiting',coalesce(jsonb_agg(jsonb_build_object('line',w.line_id,'account',w.account_id,'role',w.role_id,'members',w.members,'waiting',w.waiting_account_id,'currency',w.currency,
          'amount',w.amount) ORDER BY a.account_code COLLATE "C",w.account_id,w.members::text COLLATE "C",w.line_id),'[]')) INTO now_is
      FROM north_star_internal.cost_waiting(c,entity,record) w JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,w.waiting_account_id); END IF;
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
    'total',(SELECT coalesce(sum((x->>'move')::numeric),0)::text FROM jsonb_array_elements(moves) x),'told',CASE WHEN problem IS NULL THEN north_star_internal.cost_told(now_is,north_star_internal.cost_lines_of(released,finish)) END,
    'problem',problem,'cancels',moves<>'[]' AND legs IS NULL,'nothingLeft',coalesce(left_to,1)<=0,'counted',jsonb_build_object('line',now_is->'hourLine','entries',now_is#>'{hours,entries}'));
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
    ||CASE WHEN at.act='choose' THEN jsonb_build_object(
      -- What stands on each waiting account, and what the records say waits there: a journal by hand is in no record.
      'standing',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',a.account_code||' '||a.label,'currency',y.currency_code,'scale',(SELECT k.minor_unit FROM platform.ledger_currencies k
            WHERE k.currency_code=y.currency_code),'records',y.records::text,'books',coalesce((SELECT sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FROM platform.ledger_lines l
            WHERE (l.tenant_id,l.environment_id,l.company_id,l.account_id,l.currency_code)=(t,e,at.company,y.account_id,y.currency_code)),0)::text) ORDER BY a.account_code COLLATE "C",y.currency_code),'[]')
          FROM (SELECT x.account_id,x.currency_code,sum(x.minor) AS records FROM (
              SELECT w.waiting_account_id AS account_id,w.currency_code,w.amount_minor AS minor FROM platform.cost_waits w WHERE (w.tenant_id,w.environment_id,w.company_id)=(t,e,at.company)
              UNION ALL SELECT g.account_id,n.currency_code,-g.amount_minor FROM platform.stock_finish_sources g JOIN platform.stock_cost_additions n USING (tenant_id,environment_id,company_id,addition_id)
                WHERE (g.tenant_id,g.environment_id,g.company_id)=(t,e,at.company) AND g.origin_account_id IS NOT NULL) x GROUP BY 1,2) y
            JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,at.company,y.account_id)),
      'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.account_id,'code',a.account_code,'label',a.label,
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
    -- Its name stays with the choice: a line that leaves the design is still called what it was.
    lines:=lines||jsonb_build_array(one||CASE WHEN own ? 'label' THEN jsonb_build_object('label',own->'label') ELSE '{}' END); END LOOP;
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

-- 0352 whole; a record is not archived, merged away or undone while a cost of it waits on an account. An asset that was
-- withdrawn, as by the exact way back into stock, no longer keeps its record from a merge.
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
  -- MADE-COST-1: what still waits on an account goes back, or into goods, by the page of this very record: whatever puts it away.
  IF EXISTS (SELECT FROM (SELECT DISTINCT w.company_id FROM platform.cost_waits w WHERE (w.tenant_id,w.environment_id,w.entity_id,w.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record)) w CROSS JOIN LATERAL north_star_internal.cost_waiting(w.company_id,entity,record))
    THEN RAISE EXCEPTION 'stockFinish.stillWaits'; END IF;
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
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL AND f.withdrawn_at IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;

-- ============ 4. A piece of stock becomes own equipment, and goes back into stock ============
--
-- On every type whose record stands for a unit in stock (a type with a booking that moves stock; found by its design, never
-- named here). One movement of the stock itself, one entry and one row of the asset register, all or nothing:
--   become   Dr equipment, Cr stock, for what the books hold for one piece (the moving average, as every issue)
--   mirror   the exact opposite, when nothing was worn and no cost came to the item since; the asset is withdrawn
--   back     Dr stock for cost less wear, Dr accumulated depreciation, Cr equipment for the whole cost; the asset is closed
-- No profit, no cost of sales. The own equipment moves no stock when it is handed over: `own_equipment_stands` is the one answer.
--   Locks: the unit's booking resource, its record; the stock keys (the caller); release and policy; the item; the asset row; the
--   stock period; the books row. Then everything is worked out again and compared with what was read.
CREATE TABLE platform.own_equipment_moves (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, move_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('become','mirror','back')),
  entity_id text NOT NULL CHECK (btrim(entity_id)<>''), record_id uuid NOT NULL,
  item_id uuid NOT NULL, place_id uuid NOT NULL, unit text NOT NULL, own_number text,
  transaction_id uuid NOT NULL, line_id uuid NOT NULL,
  asset_id uuid NOT NULL, equipment_account_id uuid NOT NULL,
  -- What stock gives up or gets, and what was worn of it meanwhile. Together: what the equipment cost.
  currency_code text NOT NULL REFERENCES platform.ledger_currencies, amount_minor bigint NOT NULL CHECK (amount_minor>0),
  wear_minor bigint NOT NULL DEFAULT 0 CHECK (wear_minor>=0),
  -- What was said of it as equipment: the day it is ready, months, the value at the end, its name.
  terms jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(terms)='object'),
  undoes uuid, effective_at timestamptz NOT NULL CHECK (isfinite(effective_at)),
  principal_id uuid NOT NULL, written_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  PRIMARY KEY (tenant_id,environment_id,move_id),
  UNIQUE (tenant_id,environment_id,undoes), UNIQUE (tenant_id,environment_id,company_id,transaction_id),
  CHECK ((kind='become')=(undoes IS NULL)), CHECK (kind='back' OR wear_minor=0),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  FOREIGN KEY (tenant_id,environment_id,undoes) REFERENCES platform.own_equipment_moves(tenant_id,environment_id,move_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,equipment_account_id) REFERENCES platform.ledger_accounts(tenant_id,environment_id,company_id,account_id)
);
CREATE INDEX own_equipment_moves_of ON platform.own_equipment_moves(tenant_id,environment_id,entity_id,record_id);
CREATE INDEX own_equipment_moves_asset ON platform.own_equipment_moves(tenant_id,environment_id,asset_id);
ALTER TABLE platform.own_equipment_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.own_equipment_moves FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.own_equipment_moves FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.own_equipment_moves
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.own_equipment_moves
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- One asset for a record was for ever; a piece that came back can become equipment again (T5).
ALTER TABLE platform.fixed_assets DROP CONSTRAINT fixed_assets_tenant_id_environment_id_company_id_entity_id__key;
CREATE UNIQUE INDEX fixed_assets_record_stands_once ON platform.fixed_assets(tenant_id,environment_id,company_id,entity_id,record_id)
  WHERE withdrawn_at IS NULL AND disposed_on IS NULL;

-- THE one answer to "is it own equipment now": it became so, did not go back, and the register still holds it. Every place that
-- counts stock for a unit asks this and decides nothing itself.
CREATE FUNCTION north_star_internal.own_equipment_stands(entity text,record uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.own_equipment_moves m WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND m.kind='become'
    AND NOT EXISTS (SELECT FROM platform.own_equipment_moves b WHERE (b.tenant_id,b.environment_id,b.undoes)=(m.tenant_id,m.environment_id,m.move_id))
    AND NOT EXISTS (SELECT FROM platform.fixed_assets a WHERE (a.tenant_id,a.environment_id,a.company_id,a.asset_id)=(m.tenant_id,m.environment_id,m.company_id,m.asset_id)
      AND (a.withdrawn_at IS NOT NULL OR a.disposed_on IS NOT NULL)))
$$;

-- The legs of a move, from its stored row alone: what is written, and what the check of the stock books holds it to.
CREATE FUNCTION north_star_internal.own_equipment_legs(x platform.own_equipment_moves) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE x.kind WHEN 'become' THEN jsonb_build_array(
      jsonb_build_object('accountId',x.equipment_account_id,'roleId','northstar.ledger:role.fixed_asset','side','D','amount',x.amount_minor),
      jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset','side','C','amount',x.amount_minor))
    ELSE jsonb_build_array(
      jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',x.amount_minor),
      jsonb_build_object('accountId',x.equipment_account_id,'roleId','northstar.ledger:role.fixed_asset','side','C','amount',x.amount_minor+x.wear_minor))
      ||CASE WHEN x.wear_minor>0 THEN jsonb_build_array(jsonb_build_object('accountId',(SELECT a.accumulated_account_id FROM platform.fixed_assets a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.asset_id)=(x.tenant_id,x.environment_id,x.company_id,x.asset_id)),
        'roleId','northstar.ledger:role.accumulated_depreciation','side','D','amount',x.wear_minor)) ELSE '[]' END END
    FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(x.tenant_id,x.environment_id,x.company_id)
$$;

-- Whether a document of stock is such a move and its entry says exactly that, line by line; null for any other document.
CREATE FUNCTION north_star_internal.own_equipment_booked(c uuid,tx uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'side',l.side,'amount',l.amount) ORDER BY l.account_id)
        FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(x.tenant_id,x.environment_id,x.company_id,o.entry_id,x.currency_code))
      IS NOT DISTINCT FROM (SELECT jsonb_agg(g ORDER BY (g->>'accountId')::uuid) FROM jsonb_array_elements(north_star_internal.own_equipment_legs(x)) g)
      AND (o.currency_code,o.known_minor)=(x.currency_code,CASE WHEN x.kind='become' THEN -x.amount_minor ELSE x.amount_minor END)
    FROM platform.own_equipment_moves x LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,tx)
$$;

-- A record that stands for a unit: its company and version, the piece it stands for, and the right that moves its stock.
CREATE FUNCTION north_star_internal.own_equipment_unit(released uuid,entity text,record uuid,
  OUT company uuid,OUT revision bigint,OUT permission text,OUT resource uuid,OUT item uuid,OUT place uuid,OUT own text,OUT followed boolean,OUT base_unit text)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); plan jsonb:=north_star_internal.inventory_stock_plan(t,e,released);
  op jsonb; tab text; u record; found_item jsonb; BEGIN
  SELECT x INTO op FROM jsonb_array_elements(plan#>'{documentStock,operations}') x WHERE x#>>'{block,effect}'='transfer' AND x#>>'{block,header,entity}'=entity
    ORDER BY x->>'operationId' LIMIT 1;
  IF op IS NULL THEN RETURN; END IF;
  SELECT v->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(plan->'entities') v WHERE v->>'entityId'=entity;
  EXECUTE format('SELECT u.legal_entity_id,u.revision FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.record_id)=($1,$2,$3) AND u.archived_at IS NULL',tab)
    INTO company,revision USING t,e,record;
  IF company IS NULL THEN RETURN; END IF;
  SELECT o->>'permissionId' INTO permission FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=op->>'operationId' AND o->>'lifecycle'='active';
  SELECT d.resource_key INTO resource FROM platform.booking_resources d WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,entity,record);
  u:=north_star_internal.unit_place_now(t,e,released,company,op#>>'{block,roles,location}',record);
  item:=u.item; place:=u.place; own:=u.own; followed:=u.followed;
  SELECT v INTO found_item FROM jsonb_array_elements(plan->'entities') v WHERE v->>'entityId'=
    (SELECT x->>'targetEntityId' FROM jsonb_array_elements(plan->'relations') x WHERE x->>'relationId'=op#>>'{block,roles,item}');
  EXECUTE format('SELECT i.%I::text FROM north_star_module.%I i WHERE (i.tenant_id,i.environment_id,i.record_id)=($1,$2,$3) AND i.archived_at IS NULL',
      (SELECT k->>'physicalName' FROM jsonb_array_elements(found_item->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.item\_base\_unit'),found_item->>'physicalTableName')
    INTO base_unit USING t,e,item; END $$;

-- Who may: to post a stock document and to move stock on this very type; to see what stock costs; and the asset right of the
-- direction. A person, with the pinned release and today's policy.
CREATE FUNCTION north_star_internal.own_equipment_may(released uuid,fence bigint,epoch text,operation text,document text,entity text,c uuid,permission text,act text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(north_star_internal.stock_part_person(c) IS NOT NULL AND platform.ledger_report_access(c,released,fence,epoch)
    AND north_star_internal.stock_difference_permitted(released,operation,document,c) AND north_star_internal.ledger_may(c,permission,entity)
    AND north_star_internal.stock_cost_right(c,released)
    AND north_star_internal.ledger_may(c,'northstar.ledger:permission.'||CASE act WHEN 'become' THEN 'assets_configure' ELSE 'assets_dispose' END,'northstar.ledger:capability.fixed_assets'),false)
$$;

-- What a change does, worked out in full or refused by name. It writes nothing: one piece is valued on a trial row that is
-- taken back, by the function that values every issue.
CREATE FUNCTION north_star_internal.own_equipment_plan(released uuid,operation text,document text,m jsonb,instant timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); entity text:=m->>'entity'; record uuid:=(m->>'record')::uuid;
  act text:=m->>'act'; u record; c uuid; books platform.ledger_companies; day date; s platform.fixed_asset_account_settings; was platform.own_equipment_moves; a platform.fixed_assets;
  accounts jsonb; account uuid; ready date; life integer; residual bigint; cur text; digits smallint; minor bigint; wear bigint:=0; k integer; posted integer; later integer;
  tx uuid:=gen_random_uuid(); line uuid:=gen_random_uuid(); found text; pool record; kind text; answer jsonb; stock jsonb; goes_as uuid; BEGIN
  u:=north_star_internal.own_equipment_unit(released,entity,record); c:=u.company;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c)) THEN RAISE EXCEPTION 'ownEquipment.notInBooks'; END IF;
  SELECT * INTO was FROM platform.own_equipment_moves x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id,x.kind)=(t,e,entity,record,'become')
    AND NOT EXISTS (SELECT FROM platform.own_equipment_moves b WHERE (b.tenant_id,b.environment_id,b.undoes)=(t,e,x.move_id))
    ORDER BY x.effective_at DESC,x.move_id LIMIT 1;
  IF north_star_internal.own_equipment_stands(entity,record)<>(act='back') THEN RAISE EXCEPTION 'ownEquipment.%',CASE act WHEN 'back' THEN 'not' ELSE 'already' END; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=u.resource AND f.state='inUse') THEN RAISE EXCEPTION 'ownEquipment.out'; END IF;
  IF u.resource IS NOT NULL AND north_star_internal.booking_unit_lost(u.resource) THEN RAISE EXCEPTION 'ownEquipment.lost'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c);
  day:=north_star_internal.ledger_business_day(c,instant);
  IF books.books_start IS NULL OR day<books.books_start THEN RAISE EXCEPTION 'ownEquipment.beforeBooks'; END IF;
  IF day<=books.closed_through THEN RAISE EXCEPTION 'ownEquipment.closed: %',books.closed_through; END IF;
  s:=north_star_internal.fixed_asset_settings(c);
  IF s.version IS NULL THEN RAISE EXCEPTION 'fixedAsset.accountsNotSet'; END IF;
  IF act='become' THEN
    IF u.item IS NULL OR u.base_unit IS NULL THEN RAISE EXCEPTION 'ownEquipment.noItem'; END IF;
    IF u.place IS NULL THEN RAISE EXCEPTION 'ownEquipment.noPlace'; END IF;
    IF u.followed AND u.own='' THEN RAISE EXCEPTION 'ownEquipment.noNumber'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.account_id,'name',x.account_code||' '||x.label) ORDER BY x.account_code COLLATE "C"),'[]') INTO accounts FROM platform.ledger_accounts x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.kind_role_id)=(t,e,c,'northstar.ledger:role.fixed_asset') AND x.active;
    IF accounts='[]' THEN RAISE EXCEPTION 'ownEquipment.noAccount'; END IF;
    account:=(m->>'account')::uuid; ready:=north_star_internal.ledger_civil_date(m->>'ready');
    IF EXISTS (SELECT FROM platform.inventory_movement_facts z WHERE (z.tenant_id,z.environment_id,z.company_id,z.item_id)=(t,e,c,u.item)
        AND z.effective_at>greatest(instant,clock_timestamp())) THEN RAISE EXCEPTION 'ownEquipment.laterMoves'; END IF;
    <<work>> BEGIN
      INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,source_entity_id,source_record_id,
          source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,basis_digest,unvalued_quantity_delta)
        VALUES(t,e,c,gen_random_uuid(),tx,operation,document,tx,document,line,1,'adjustment','complete',u.item,u.place,u.base_unit,-1,instant,
          greatest(instant,date_trunc('milliseconds',clock_timestamp())),day,repeat('0',64),'{"n":"0","d":"1"}');
      cur:=north_star_internal.stock_ship_relief(t,e,c,tx);
      PERFORM north_star_internal.stock_require_append(t,e,c,tx);
      SELECT cur||' '||(-x.minor_delta)::text INTO found FROM platform.inventory_movement_facts f JOIN platform.inventory_cost_components x USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (f.tenant_id,f.environment_id,f.company_id,f.transaction_id)=(t,e,c,tx);
      RAISE EXCEPTION USING ERRCODE='P8402',MESSAGE='ownEquipment.tried',DETAIL=coalesce(found,'');
    EXCEPTION WHEN SQLSTATE 'P8402' THEN GET STACKED DIAGNOSTICS found=PG_EXCEPTION_DETAIL;
      WHEN raise_exception THEN
        IF SQLERRM NOT IN ('stockAccounting.costHoldRefused','stockAccounting.costOrder','stockAccounting.beforeFunding') THEN RAISE; END IF;
        RAISE EXCEPTION 'ownEquipment.unbooked'; END work;
    cur:=split_part(found,' ',1); minor:=nullif(split_part(found,' ',2),'')::bigint; kind:='become';
    IF coalesce(minor,0)<=0 THEN RAISE EXCEPTION 'ownEquipment.zero'; END IF;
    SELECT minor_unit INTO STRICT digits FROM platform.ledger_currencies WHERE currency_code=cur;
    answer:=jsonb_build_object('accounts',accounts);
    -- What is asked is checked when it is said; before that the form is offered with what is known.
    IF m ? 'months' THEN
      IF NOT accounts @> jsonb_build_array(jsonb_build_object('id',account)) THEN RAISE EXCEPTION 'ownEquipment.noAccount'; END IF;
      IF coalesce(m->>'months','') !~ '^[1-9][0-9]{0,3}$' OR (m->>'months')::integer>1200 THEN RAISE EXCEPTION 'ownEquipment.months'; END IF;
      life:=(m->>'months')::integer; residual:=north_star_internal.fixed_asset_minor(coalesce(nullif(m->>'residual',''),'0'),cur);
      IF residual<0 OR residual>=minor THEN RAISE EXCEPTION 'ownEquipment.residual'; END IF;
      IF ready IS NULL OR ready<day THEN RAISE EXCEPTION 'ownEquipment.ready: %',day; END IF;
      PERFORM north_star_internal.fixed_asset_in_service_open(c,ready::text); END IF;
    answer:=answer||jsonb_strip_nulls(jsonb_build_object('item',u.item,'place',u.place,'unit',u.base_unit,'number',CASE WHEN u.followed THEN u.own END,
      'account',account,'ready',ready,'months',life,'residual',residual::text,'month',CASE WHEN life IS NOT NULL THEN north_star_internal.fixed_asset_straight_line(minor-residual,life,1)::text END));
  ELSE
    SELECT * INTO STRICT a FROM platform.fixed_assets x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asset_id)=(t,e,c,was.asset_id);
    cur:=a.currency_code; k:=north_star_internal.fixed_asset_period_index(a.in_service,day);
    SELECT count(*) FILTER (WHERE d.period_index<k),count(*) FILTER (WHERE d.period_index>=k),coalesce(sum(d.amount),0) INTO posted,later,wear FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.asset_id)=(t,e,c,a.asset_id) AND d.reversed_at IS NULL;
    IF later>0 THEN RAISE EXCEPTION 'ownEquipment.wearAhead'; END IF;
    IF posted<>greatest(least(k-1,a.life_months),0) THEN RAISE EXCEPTION 'ownEquipment.wearDue: %',to_char(date_trunc('month',day)-interval '1 day','YYYY-MM'); END IF;
    minor:=a.cost-wear;
    IF minor<=0 THEN RAISE EXCEPTION 'ownEquipment.zero'; END IF;
    -- The piece comes in where its record says it is, and as the item that its own was merged into.
    IF u.place IS NULL THEN RAISE EXCEPTION 'ownEquipment.noPlace'; END IF;
    stock:=north_star_internal.inventory_stock_plan(t,e,released);
    goes_as:=coalesce(north_star_internal.inventory_merged_into(t,e,stock,(SELECT split_part(f->>'entityId',':',1)||':entity.item' FROM jsonb_array_elements(stock->'entities') f WHERE f ? 'factStorage'),was.item_id),was.item_id);
    -- Exactly what it was, or a real change back: it is kept elsewhere now, its item is another one, or a cost that came to these
    -- goods since took its share without this piece.
    kind:=CASE WHEN wear=0 AND u.place=was.place_id AND goes_as=was.item_id AND NOT EXISTS (SELECT FROM platform.stock_cost_shares h JOIN platform.stock_cost_additions g USING (tenant_id,environment_id,company_id,addition_id)
        WHERE (h.tenant_id,h.environment_id,h.company_id,h.item_id)=(t,e,c,was.item_id) AND g.recorded_at>=was.effective_at) THEN 'mirror' ELSE 'back' END;
    SELECT minor_unit INTO STRICT digits FROM platform.ledger_currencies WHERE currency_code=cur;
    account:=a.asset_account_id;
    SELECT * INTO pool FROM north_star_internal.stock_cost_pool(c,goes_as);
    answer:=jsonb_strip_nulls(jsonb_build_object('item',goes_as,'place',u.place,'unit',was.unit,'number',was.own_number,
      'account',account,'was',was.move_id,'asset',a.asset_id,'cost',a.cost::text,'assetNumber',(SELECT n.asset_number FROM platform.fixed_asset_numbers n
        WHERE (n.tenant_id,n.environment_id,n.company_id,n.asset_id)=(t,e,c,a.asset_id)),'pieces',trim_scale(pool.units+1)::text,'each',round((pool.minor+minor)/(pool.units+1))::text)); END IF;
  answer:=answer||jsonb_build_object('kind',kind,'company',c,'revision',u.revision,'day',day,'currency',cur,'scale',digits,'amount',minor::text,'wear',wear::text,
    'names',(SELECT jsonb_object_agg(x.account_id,x.account_code||' '||x.label) FROM platform.ledger_accounts x JOIN platform.stock_accounting_companies b USING (tenant_id,environment_id,company_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) AND x.account_id IN (b.asset_account,account,s.accumulated_account_id,a.accumulated_account_id)),
    'stock',(SELECT b.asset_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)),
    'accumulated',coalesce(a.accumulated_account_id,s.accumulated_account_id));
  RETURN answer||jsonb_build_object('digest',encode(sha256(convert_to((answer||jsonb_build_object('asked',m))::text,'UTF8')),'hex')); END $$;

CREATE FUNCTION platform.own_equipment_review(released uuid,pinned_fence bigint,epoch text,operation text,document text,m jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE u record; BEGIN
  -- What this person's own press did already, and nothing else of it.
  IF m ? 'did' THEN RETURN (SELECT jsonb_build_object('kind',x.kind) FROM platform.own_equipment_moves x WHERE (x.tenant_id,x.environment_id,x.move_id,x.entity_id,x.record_id,x.principal_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),(m->>'did')::uuid,m->>'entity',(m->>'record')::uuid,nullif(current_setting('north_star.principal_id',true),'')::uuid)); END IF;
  u:=north_star_internal.own_equipment_unit(released,m->>'entity',(m->>'record')::uuid);
  IF u.company IS NULL OR coalesce(m->>'act','') NOT IN ('become','back') OR NOT north_star_internal.own_equipment_may(released,pinned_fence,epoch,operation,document,m->>'entity',u.company,u.permission,m->>'act')
    THEN RAISE EXCEPTION 'ownEquipment.unavailable'; END IF;
  -- Only whether the act is there for this person and this record: nothing is worked out.
  IF m ? 'there' THEN RETURN jsonb_build_object('company',u.company,'stands',north_star_internal.own_equipment_stands(m->>'entity',(m->>'record')::uuid)); END IF;
  RETURN north_star_internal.own_equipment_plan(released,operation,document,m,date_trunc('milliseconds',clock_timestamp())); END $$;

-- The yes, under one name and in one transaction, in the order of its steps:
--   hold     the unit's booking resource and its record, the release and the policy; tells the moment, and a press that was done
--   begin    with the stock keys held and the draft made: every other lock, the plan again, the row
--   finish   called by the posting of that very document: its facts, its cents, its entry, the register's row
CREATE FUNCTION platform.own_equipment_apply(step text,released uuid,pinned_fence bigint,epoch text,operation text,document text,m jsonb,move uuid,line uuid,seen text,instant timestamptz,
  grant_key uuid,invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  u record; plan jsonb; storage jsonb; tab text; x platform.own_equipment_moves; BEGIN
  IF step='finish' THEN RETURN north_star_internal.own_equipment_book(move,grant_key,invocation); END IF;
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,pinned_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  u:=north_star_internal.own_equipment_unit(released,m->>'entity',(m->>'record')::uuid);
  IF u.company IS NULL OR coalesce(m->>'act','') NOT IN ('become','back') THEN RAISE EXCEPTION 'ownEquipment.unavailable'; END IF;
  IF step='hold' THEN
    PERFORM FROM platform.booking_resources d WHERE d.resource_key=u.resource FOR UPDATE;
    SELECT v->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=m->>'entity';
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) FOR SHARE',tab) USING t,e,(m->>'record')::uuid; END IF;
  IF epoch IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e) THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  IF NOT north_star_internal.own_equipment_may(released,pinned_fence,epoch,operation,document,m->>'entity',u.company,u.permission,m->>'act')
    OR north_star_internal.ledger_company_live(u.company,true) IS NULL THEN RAISE EXCEPTION 'ownEquipment.unavailable'; END IF;
  IF step='hold' THEN
    SELECT * INTO x FROM platform.own_equipment_moves v WHERE (v.tenant_id,v.environment_id,v.move_id)=(t,e,move);
    IF FOUND AND (x.principal_id,x.entity_id,x.record_id,x.kind='become') IS DISTINCT FROM (who,m->>'entity',(m->>'record')::uuid,m->>'act'='become') THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
    RETURN jsonb_build_object('at',to_char(date_trunc('milliseconds',clock_timestamp()) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'replayed',x.move_id IS NOT NULL); END IF;
  IF step IS DISTINCT FROM 'begin' OR instant IS NULL OR instant>clock_timestamp() OR instant<date_trunc('milliseconds',transaction_timestamp()) THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  SELECT i->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') f
    JOIN jsonb_array_elements(storage->'entities') i ON i->>'entityId'=split_part(f->>'entityId',':',1)||':entity.item' WHERE f ? 'factStorage';
  EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) FOR NO KEY UPDATE',tab) USING t,e,u.item;
  PERFORM FROM platform.fixed_assets a WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,u.company) AND a.asset_id IN (SELECT v.asset_id FROM platform.own_equipment_moves v
    WHERE (v.tenant_id,v.environment_id,v.entity_id,v.record_id)=(t,e,m->>'entity',(m->>'record')::uuid)) ORDER BY a.asset_id FOR UPDATE;
  SELECT p->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') p WHERE p ? 'periodLock';
  EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND archived_at IS NULL FOR NO KEY UPDATE) held',tab)
    USING t,e,u.company;
  PERFORM FROM platform.ledger_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,u.company) FOR NO KEY UPDATE;
  plan:=north_star_internal.own_equipment_plan(released,operation,document,m,instant);
  IF seen IS DISTINCT FROM plan->>'digest' OR (m->>'act'='become' AND NOT m ? 'months') THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  INSERT INTO platform.own_equipment_moves(tenant_id,environment_id,company_id,move_id,kind,entity_id,record_id,item_id,place_id,unit,own_number,transaction_id,line_id,asset_id,equipment_account_id,
      currency_code,amount_minor,wear_minor,terms,undoes,effective_at,principal_id)
    VALUES(t,e,u.company,move,plan->>'kind',m->>'entity',(m->>'record')::uuid,(plan->>'item')::uuid,(plan->>'place')::uuid,plan->>'unit',plan->>'number',move,line,
      coalesce((plan->>'asset')::uuid,gen_random_uuid()),(plan->>'account')::uuid,plan->>'currency',(plan->>'amount')::bigint,(plan->>'wear')::bigint,m-'entity'-'record'-'act',(plan->>'was')::uuid,instant,who);
  RETURN plan||jsonb_build_object('takesBack',(SELECT f.movement_id FROM platform.own_equipment_moves w JOIN platform.inventory_movement_facts f
      ON (f.tenant_id,f.environment_id,f.company_id,f.transaction_id)=(w.tenant_id,w.environment_id,w.company_id,w.transaction_id)
    WHERE (w.tenant_id,w.environment_id,w.move_id)=(t,e,(plan->>'was')::uuid) AND plan->>'kind'='mirror')); END $$;

-- The posting of the one document books itself: its facts, its cents and its entry; then the register. What leaves must be worth
-- exactly the cents of the row; what comes back takes them as its cost.
CREATE FUNCTION north_star_internal.own_equipment_book(move uuid,g uuid,inv uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  a platform.inventory_legacy_grants; x platform.own_equipment_moves; was platform.own_equipment_moves; ent jsonb; cols jsonb; header_table text; image jsonb; c uuid; live boolean; u record;
  capability text:=current_setting('north_star.creation_action',true); row_image jsonb; line jsonb; n integer:=0; digits smallint; whole numeric; day date; sign integer; shared numeric;
  source platform.stock_accounting_outcomes; legs jsonb; prov jsonb; entry uuid; ids uuid[]; number integer; s platform.fixed_asset_account_settings; at_line integer; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=(t,e,g,who) AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT * INTO x FROM platform.own_equipment_moves v WHERE (v.tenant_id,v.environment_id,v.move_id)=(t,e,move) AND v.written_xact=pg_current_xact_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  image:=a.reviewed; c:=a.company_id; sign:=CASE WHEN x.kind='become' THEN -1 ELSE 1 END; u:=north_star_internal.own_equipment_unit(a.release_id,x.entity_id,x.record_id);
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e) OR image->>'effect' IS DISTINCT FROM 'adjustment'
    OR (image->>'transaction')::uuid IS DISTINCT FROM x.transaction_id OR (image->>'ownEquipment')::uuid IS DISTINCT FROM move OR c IS DISTINCT FROM x.company_id
    OR (image->>'effectiveAt')::timestamptz IS DISTINCT FROM x.effective_at
    OR NOT north_star_internal.own_equipment_may(a.release_id,a.fence,image->>'policyVersion',a.operation_id,image->>'entity',x.entity_id,c,u.permission,CASE WHEN sign<0 THEN 'become' ELSE 'back' END)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id AND op#>>'{effect,capability,targetId}'=capability)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v ? 'factStorage';
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v->>'entityId'=image->>'entity';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5) AND archived_at IS NULL)',header_table)
    INTO live USING t,e,c,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  cols:=ent#>'{factStorage,fieldColumns}';
  SELECT * INTO was FROM platform.own_equipment_moves v WHERE (v.tenant_id,v.environment_id,v.move_id)=(t,e,x.undoes);
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,c,x.transaction_id,ent->>'physicalTableName',capability,g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND %I=$4',
      ent->>'physicalTableName',image->>'transactionColumn') USING t,e,c,x.transaction_id LOOP
    line:=image->'lines'->(row_image->>(cols->>'sourceLine'));
    IF line IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,row_image->>(cols->>'postingRole'),
       row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),(row_image->>(cols->>'quantityDelta'))::numeric,
       (row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',line->>'unit',(line->>'quantity')::numeric,
       x.effective_at,line->>'transactionLine',line->>'reversal')
      OR (line->>'item',line->>'unit',line->>'location',(line->>'quantity')::numeric,line->>'record',(line->>'reversal') IS NOT NULL) IS DISTINCT FROM
        (x.item_id::text,x.unit,x.place_id::text,sign::numeric,x.line_id::text,x.kind='mirror')
      OR (x.kind='mirror' AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts f WHERE (f.tenant_id,f.environment_id,f.company_id,f.transaction_id,f.movement_id)=
        (t,e,c,was.transaction_id,(line->>'reversal')::uuid))) THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,unvalued_quantity_delta)
    VALUES(t,e,c,(row_image->>'record_id')::uuid,x.transaction_id,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,'adjustment','complete',x.item_id,x.place_id,
      line->>'unit',(line->>'quantity')::numeric,x.effective_at,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex'),'{"n":"0","d":"1"}'::jsonb);
    n:=n+1; END LOOP;
  IF n<>1 OR (SELECT count(*) FROM jsonb_object_keys(image->'lines'))<>1 THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT minor_unit INTO STRICT digits FROM platform.ledger_currencies WHERE currency_code=x.currency_code; whole:=('1'||repeat('0',digits))::numeric;
  IF x.kind='become' THEN
    IF north_star_internal.stock_ship_relief(t,e,c,x.transaction_id) IS DISTINCT FROM x.currency_code THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  ELSIF x.kind='mirror' THEN
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),
        k.unit_cost,jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,x.transaction_id);
    SELECT * INTO STRICT source FROM platform.stock_accounting_outcomes o WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,was.transaction_id);
  ELSE
    shared:=gcd(x.amount_minor::numeric,whole);
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,x.currency_code,digits,x.amount_minor,north_star_internal.stock_rational_of(1),
          jsonb_build_object('n',div(x.amount_minor,shared)::text,'d',div(whole,shared)::text),north_star_internal.stock_rational_of(x.amount_minor/whole)
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,x.transaction_id); END IF;
  IF (SELECT k.currency||' '||k.minor_delta::bigint FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,x.transaction_id)) IS DISTINCT FROM x.currency_code||' '||sign*x.amount_minor THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,x.transaction_id);
  SELECT array_agg(m.movement_id) INTO ids FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,x.transaction_id);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,x.transaction_id);
  day:=north_star_internal.ledger_business_day(c,x.effective_at); legs:=north_star_internal.own_equipment_legs(x);
  -- The register lets go of the cost before its entry is taken back.
  IF x.kind='mirror' THEN
    UPDATE platform.fixed_assets SET withdrawn_at=clock_timestamp(),withdrawn_by=who,withdrawal_invocation_id=inv
      WHERE (tenant_id,environment_id,company_id,asset_id)=(t,e,c,x.asset_id) AND withdrawn_at IS NULL AND disposed_on IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount)
        ORDER BY l.line_number) INTO legs FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,source.entry_id,x.currency_code); END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',x.transaction_id,'sourceHeaderRevision',(image->>'revision')::bigint+1,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE x.kind WHEN 'become' THEN 'stock.ownUse' WHEN 'mirror' THEN 'stock.ownUseMirror' ELSE 'stock.fromOwnUse' END);
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,x.transaction_id,a.release_id,source.entry_id,north_star_internal.ledger_entry_digest(c,'posting',x.currency_code,day,legs,prov));
  entry:=north_star_internal.ledger_write_entry(a.release_id,c,'posting',jsonb_build_object('instant',to_char(x.effective_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    x.currency_code,CASE WHEN source.entry_id IS NULL THEN legs END,prov,source.entry_id);
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,entry_id,mirror_of,movement_ids)
    VALUES(t,e,c,x.transaction_id,'posted',x.currency_code,sign*x.amount_minor,entry,source.transaction_id,ids);
  IF x.kind='become' THEN
    s:=north_star_internal.fixed_asset_settings(c);
    SELECT l.line_number INTO STRICT at_line FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.side)=(t,e,c,entry,'D');
    PERFORM platform.fixed_asset_register(c,x.asset_id,jsonb_build_object('entityId',x.entity_id,'recordId',x.record_id::text,'sourceEntryId',entry,'sourceLineNumber',at_line,
      'residual',north_star_internal.fixed_asset_minor(coalesce(nullif(x.terms->>'residual',''),'0'),x.currency_code)::text,'inService',x.terms->>'ready','lifeMonths',(x.terms->>'months')::integer,
      'method','straightLine','accumulatedAccountId',s.accumulated_account_id,'expenseAccountId',s.expense_account_id,'disposalAccountId',s.disposal_account_id));
    PERFORM pg_advisory_xact_lock(hashtextextended('northstar.fixedAsset.number:'||c::text,0));
    SELECT coalesce(max(f.asset_number),0)+1 INTO number FROM platform.fixed_asset_numbers f WHERE (f.tenant_id,f.environment_id,f.company_id)=(t,e,c);
    INSERT INTO platform.fixed_asset_numbers(tenant_id,environment_id,company_id,asset_number,asset_id,description,invocation_id)
      VALUES(t,e,c,number,x.asset_id,left(coalesce(nullif(btrim(x.terms->>'name'),''),x.own_number,'From stock'),200),inv);
  ELSIF x.kind='back' THEN
    -- Back in the shop at what it still stands for: nothing was received for it and nothing gained.
    UPDATE platform.fixed_assets SET disposed_on=day,disposal_entry_id=entry,disposal_proceeds=0,disposal_proceeds_account_id=NULL,disposal_gain=0,disposed_by=who
      WHERE (tenant_id,environment_id,company_id,asset_id)=(t,e,c,x.asset_id) AND withdrawn_at IS NULL AND disposed_on IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'ownEquipment.changed'; END IF; END IF;
  RETURN jsonb_build_object('entry',entry); END $$;

-- At commit, whatever wrote the row: the stock moved, the entry says exactly the row, and the register agrees. Half is none.
CREATE FUNCTION north_star_internal.own_equipment_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF north_star_internal.own_equipment_booked(NEW.company_id,NEW.transaction_id) IS NOT TRUE OR NOT EXISTS (SELECT FROM platform.fixed_assets a JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id)
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.asset_id,a.entity_id,a.record_id,a.asset_account_id,a.cost)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.asset_id,NEW.entity_id,NEW.record_id,NEW.equipment_account_id,NEW.amount_minor+NEW.wear_minor)
      AND CASE NEW.kind WHEN 'become' THEN a.source_entry_id=o.entry_id AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL WHEN 'mirror' THEN a.withdrawn_at IS NOT NULL
        ELSE a.disposal_entry_id=o.entry_id END) THEN RAISE EXCEPTION 'ownEquipment.half'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER own_equipment_whole AFTER INSERT ON platform.own_equipment_moves
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.own_equipment_whole();


-- 0212 whole; the one stock entry that may be the cost of an asset is a piece that became own equipment.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid, entry uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.ledger_entries; BEGIN
  SELECT * INTO x FROM platform.ledger_entries l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, entry);
  IF NOT FOUND OR x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL
     OR coalesce(x.reason_code, '') IN ('openItem.void','openItem.carryInVoid')
     OR (coalesce(x.reason_code, '') LIKE 'stock.%'
       -- The one stock entry that is a cost of equipment: a piece that became it, and that very entry.
       AND NOT (x.reason_code='stock.ownUse' AND EXISTS (SELECT FROM platform.own_equipment_moves w JOIN platform.stock_accounting_outcomes o
         USING (tenant_id,environment_id,company_id,transaction_id) WHERE (w.tenant_id,w.environment_id,w.company_id,w.kind,o.entry_id)=(t,e,company,'become',entry))))
     OR north_star_internal.posting_rule_entry_undone(x)
     OR north_star_internal.intercompany_entry_undone(x)
     OR coalesce(x.rule_id, '') IN ('northstar.ledger:rule.fixed_asset_depreciation',
       'northstar.ledger:rule.fixed_asset_depreciation_reversal','northstar.ledger:rule.fixed_asset_disposal') THEN
    RETURN false; END IF;
  IF EXISTS (SELECT FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.reverses_entry_id) = (t, e, company, entry)) THEN
    RETURN false; END IF;
  IF coalesce(x.reason_code, '') IN ('openItem.issue','openItem.carryIn') AND EXISTS (SELECT FROM platform.ledger_entries m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.source_type_id, m.record_id) = (t, e, company, x.source_type_id, x.record_id)
        AND m.reason_code IN ('openItem.void','openItem.carryInVoid')) THEN
    RETURN false; END IF;
  RETURN true; END $$;

-- 0344 whole; a record has one asset that stands at a time, no longer one for ever.
CREATE OR REPLACE FUNCTION platform.fixed_asset_register(company uuid, asset uuid, terms jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; src record; prior platform.fixed_assets; residual bigint; life integer; in_service date; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  who := north_star_internal.fixed_asset_require(company, 'assets_configure');
  IF asset IS NULL OR jsonb_typeof(terms) IS DISTINCT FROM 'object' OR terms - ARRAY['entityId','recordId',
      'sourceEntryId','sourceLineNumber','residual','inService','lifeMonths','method','accumulatedAccountId',
      'expenseAccountId','disposalAccountId'] <> '{}'
     OR jsonb_typeof(terms->'residual') IS DISTINCT FROM 'string' OR terms->>'residual' !~ '^(0|[1-9][0-9]{0,17})$'
     OR jsonb_typeof(terms->'lifeMonths') IS DISTINCT FROM 'number'
     OR coalesce(terms->>'method', '') <> 'straightLine'
     OR jsonb_typeof(terms->'entityId') IS DISTINCT FROM 'string' OR jsonb_typeof(terms->'recordId') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  residual := (terms->>'residual')::bigint;
  life := (terms->>'lifeMonths')::integer;
  in_service := north_star_internal.ledger_civil_date(terms->>'inService');
  IF life IS NULL OR life < 1 OR life > 1200 OR in_service IS NULL THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  -- An exact repeat of a registration returns it; anything else is refused.
  SELECT * INTO prior FROM platform.fixed_assets
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset);
  IF FOUND THEN
    IF (prior.entity_id, prior.record_id, prior.source_entry_id, prior.source_line_number, prior.residual,
        prior.in_service, prior.life_months, prior.accumulated_account_id, prior.expense_account_id, prior.disposal_account_id)
       IS DISTINCT FROM (terms->>'entityId', (terms->>'recordId')::uuid, (terms->>'sourceEntryId')::uuid,
        (terms->>'sourceLineNumber')::integer, residual, in_service, life, (terms->>'accumulatedAccountId')::uuid,
        (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid) THEN
      RAISE EXCEPTION 'fixedAsset.alreadyRegistered'; END IF;
    RETURN jsonb_build_object('assetId', asset, 'cost', prior.cost::text, 'replayed', true); END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.entity_id, x.record_id)
      = (t, e, company, terms->>'entityId', (terms->>'recordId')::uuid) AND x.withdrawn_at IS NULL AND x.disposed_on IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.recordRegistered'; END IF;
  -- The cost line: posted, in this company, a debit on an active fixed-asset
  -- account, in an entry that still stands (never mirrored, never a mirror).
  PERFORM north_star_internal.fixed_asset_source_lock((terms->>'sourceEntryId')::uuid);
  SELECT l.account_id, l.amount, l.side, l.currency_code, x.accounting_date INTO src
    FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id)
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number)
      = (t, e, company, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer);
  IF NOT FOUND OR src.side <> 'D' OR NOT north_star_internal.fixed_asset_entry_stands(company, (terms->>'sourceEntryId')::uuid) THEN
    RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
  PERFORM north_star_internal.fixed_asset_cost_stays(company, (terms->>'sourceEntryId')::uuid);
  IF EXISTS (SELECT FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.source_entry_id, x.source_line_number)
      = (t, e, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer) AND x.withdrawn_at IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.costLineRegistered'; END IF;
  -- Depreciation never starts before the cost is in the books.
  IF in_service < src.accounting_date THEN RAISE EXCEPTION 'fixedAsset.inServiceBeforeCost'; END IF;
  PERFORM north_star_internal.fixed_asset_account(company, src.account_id, ARRAY['northstar.ledger:role.fixed_asset'], NULL);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'accumulatedAccountId')::uuid,
    ARRAY['northstar.ledger:role.accumulated_depreciation'], NULL);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'expenseAccountId')::uuid, NULL, ARRAY['expense']);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'disposalAccountId')::uuid, NULL, ARRAY['income','expense']);
  IF residual >= src.amount THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  INSERT INTO platform.fixed_assets (tenant_id, environment_id, company_id, asset_id, entity_id, record_id, currency_code,
      cost, residual, in_service, life_months, method, asset_account_id, accumulated_account_id, expense_account_id,
      disposal_account_id, source_entry_id, source_line_number, registered_by, registered_at)
    VALUES (t, e, company, asset, terms->>'entityId', (terms->>'recordId')::uuid, src.currency_code, src.amount, residual,
      in_service, life, 'straightLine', src.account_id, (terms->>'accumulatedAccountId')::uuid,
      (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid, (terms->>'sourceEntryId')::uuid,
      (terms->>'sourceLineNumber')::integer, who, clock_timestamp());
  RETURN jsonb_build_object('assetId', asset, 'cost', src.amount::text, 'replayed', false); END $$;

-- 0206 whole; an asset made from stock is not withdrawn in the register.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_withdrawable(a platform.fixed_assets) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF a.asset_id IS NULL THEN RAISE EXCEPTION 'fixedAsset.unavailable'; END IF;
  IF a.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
  IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
  -- Its cost came out of stock: only the way back puts it there again.
  IF EXISTS (SELECT FROM platform.own_equipment_moves w WHERE (w.tenant_id,w.environment_id,w.company_id,w.asset_id)=(a.tenant_id,a.environment_id,a.company_id,a.asset_id)) THEN
    RAISE EXCEPTION 'fixedAsset.fromStock'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (a.tenant_id, a.environment_id, a.company_id, a.asset_id)
        AND d.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.depreciationLive'; END IF; END $$;

-- 0347 whole; own equipment leaves without a movement of stock.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE same boolean:=(NEW.after_fact->>'resource_key') IS NOT DISTINCT FROM (NEW.before_fact->>'resource_key');
  was boolean:=(NEW.before_fact->>'state') IS NOT DISTINCT FROM 'inUse'; now_out boolean:=(NEW.after_fact->>'state') IS NOT DISTINCT FROM 'inUse';
  link text; key text; fixed boolean:=north_star_internal.booking_stock_corrected(NEW); lost text:=north_star_internal.booking_loss_event(NEW);
  stands jsonb; BEGIN
  -- LOST-UNIT-1B: nothing comes back, or what had left does. As many pieces must leave the place it
  -- stands at, or come back to it, as this transaction says are lost or found there; and of an item
  -- followed by number, under the very number that left: another of its kind is another one.
  IF lost IS NOT NULL THEN
    stands:=north_star_internal.booking_stock_stands(NEW.tenant_id,NEW.environment_id,NEW.booking_id,(NEW.after_fact->>'resource_key')::uuid);
    IF stands IS NOT NULL AND (SELECT coalesce(sum(CASE lost WHEN 'lost' THEN -m.quantity_delta ELSE m.quantity_delta END),0) FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.item_id::text,m.location_id::text)=(NEW.tenant_id,NEW.environment_id,stands->>'itemId',stands->>'locationId')
          AND m.effect=CASE lost WHEN 'lost' THEN 'issue' ELSE 'return' END AND age(m.xmin)<=0
          AND (stands->>'trackingNumber' IS NULL OR EXISTS (SELECT FROM platform.inventory_document_grants a CROSS JOIN LATERAL jsonb_array_elements(a.reviewed->'lines') line
            WHERE (a.tenant_id,a.environment_id,a.transaction_id)=(m.tenant_id,m.environment_id,m.transaction_id) AND line->>'itemId'=m.item_id::text
              AND north_star_internal.stock_number_key(line->>'trackingNumber')=north_star_internal.stock_number_key(stands->>'trackingNumber'))))
      <(SELECT count(*) FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id)=(NEW.tenant_id,NEW.environment_id) AND age(h.xmin)<=0
          AND north_star_internal.booking_loss_event(h)=lost AND north_star_internal.booking_stock_stands(h.tenant_id,h.environment_id,h.booking_id,(h.after_fact->>'resource_key')::uuid)=stands)
      THEN RAISE EXCEPTION 'booking.lossStockRequired'; END IF;
    RETURN NULL; END IF;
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
  -- Own equipment is in no stock: there is none to hand over.
  IF now_out AND link IS NOT NULL AND EXISTS (SELECT FROM platform.booking_resources d WHERE d.resource_key=(NEW.after_fact->>'resource_key')::uuid
      AND north_star_internal.own_equipment_stands(d.entity_id,d.record_id)) THEN RETURN NULL; END IF;
  IF now_out AND link IS NOT NULL AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
    AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
      (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'out')
    AND north_star_internal.booking_stock_matches(a,NEW,'out')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
  RETURN NULL; END $$;

-- 0347 whole; nor is any piece on the shelf kept for it.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_booked(t uuid,e uuid,r uuid,c uuid,at_item uuid,at_place uuid)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; decision timestamptz:=north_star_internal.booking_now(); BEGIN
  RETURN QUERY SELECT o.entity_id,o.record_id,o.item,o.place,true FROM (SELECT DISTINCT ON (d.resource_key) d.entity_id,d.record_id,
      (a.reviewed#>>'{lines,0,itemId}')::uuid AS item,(a.reviewed#>>'{lines,0,toLocationId}')::uuid AS place
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (f.tenant_id,f.environment_id,f.booking_id::text,'out')
      -- Not one an exchange brought back. Written out, not a call for each unit: a
      -- slip of many lines asks this for every unit that is out.
      AND NOT EXISTS (SELECT FROM platform.inventory_document_grants b WHERE b.consumed_at IS NOT NULL AND b.reviewed ? 'custody'
        AND (b.tenant_id,b.environment_id,b.reviewed#>>'{custody,bookingId}',b.reviewed#>>'{custody,phase}',coalesce(b.reviewed#>>'{custody,leg}',''))=
          (a.tenant_id,a.environment_id,f.booking_id::text,'back',coalesce(a.reviewed#>>'{custody,leg}','')))
    WHERE (f.tenant_id,f.environment_id,f.state,d.company_id)=(t,e,'inUse',c)) o
    WHERE at_item IS NULL OR (o.item,o.place)=(at_item,at_place);
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') LOOP
    RETURN QUERY EXECUTE format('SELECT $5,u.record_id,u.%1$I,u.%2$I,false FROM north_star_module.%3$I u
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$5,u.record_id)
        WHERE (u.tenant_id,u.environment_id,u.legal_entity_id)=($1,$2,$3) AND u.archived_at IS NULL
          AND ($6 IS NULL OR (u.%1$I,u.%2$I)=($6,$7))
          AND EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND (f.state=''inUse''
            OR (f.state=''confirmed'' AND upper(f.occupied_interval)>$4) OR (f.state=''hold'' AND f.deadline>$4)))
          AND NOT EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.inventory_document_grants a
            ON a.consumed_at IS NOT NULL AND a.reviewed ? ''custody''
              AND (a.tenant_id,a.environment_id,a.reviewed#>>''{custody,bookingId}'',a.reviewed#>>''{custody,phase}'')=
                (f.tenant_id,f.environment_id,f.booking_id::text,''out'')
            WHERE f.resource_key=d.resource_key AND f.state=''inUse'')
          -- One that is lost stands nowhere, whoever booked it for later.
          AND NOT north_star_internal.booking_unit_lost(d.resource_key)
          AND NOT north_star_internal.own_equipment_stands($5,u.record_id)',link->>'item',link->>'place',link->>'tab')
      USING t,e,c,decision,link->>'entity',at_item,at_place; END LOOP; END $$;

-- 0347 whole; the counts of a place leave out own equipment.
CREATE OR REPLACE FUNCTION north_star_internal.unit_place_counts(t uuid,e uuid,r uuid,c uuid,of_item uuid,own text)
RETURNS TABLE(place uuid,pieces numeric,units bigint,goes_out boolean,moves bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE fact record; link jsonb; away uuid[]; parts text[]; BEGIN
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts') LIMIT 1;
  SELECT coalesce(array_agg(b.record_id),'{}') INTO away FROM north_star_internal.booking_stock_booked(t,e,r,c,NULL,NULL) b WHERE b.is_out;
  parts:=ARRAY[format('SELECT m.%I::uuid AS place,m.%I::numeric AS piece,0 AS unit,false AS outs,1 AS moved FROM north_star_module.%I m
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I)=($1,$2,$3,$4) AND m.archived_at IS NULL %s',
    fact.cols->>'locationId',fact.cols->>'quantityDelta',fact.tab,fact.cols->>'itemId',
    CASE WHEN own IS NOT NULL THEN format('AND m.%I=$5',fact.cols->>'trackingNumber') END)];
  FOR link IN SELECT DISTINCT ON (x->>'tab',x->>'item',x->>'place') x FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') x LOOP
    parts:=parts||format('SELECT u.%1$I,0,1,false,0 FROM north_star_module.%2$I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%3$I)=($1,$2,$3,$4)
      AND u.archived_at IS NULL AND u.record_id<>ALL($6)
      AND NOT EXISTS (SELECT FROM platform.booking_resources d WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,%4$L,u.record_id)
        AND north_star_internal.booking_unit_lost(d.resource_key)) AND NOT north_star_internal.own_equipment_stands(%5$L,u.record_id) %6$s',link->>'place',link->>'tab',link->>'item',link->>'entity',link->>'entity',
      CASE WHEN own IS NULL THEN '' WHEN link->'numbers'='[]' THEN 'AND false'
        ELSE format('AND north_star_internal.stock_number_key(u.%I::text)=$5',link#>>'{numbers,0}') END); END LOOP;
  parts:=parts||format('SELECT h.location_id,0,1,false,0 FROM north_star_internal.%s h WHERE h.is_out AND h.item_id=$4',
    CASE WHEN own IS NULL THEN 'booking_stock_held($1,$2,$7,$3,NULL,NULL)' ELSE 'booking_stock_numbers($1,$2,$7,$3,NULL,NULL,$5)' END);
  FOR link IN SELECT DISTINCT jsonb_build_object('tab',ent->>'physicalTableName','item',i#>>'{relationColumn,physicalName}','out',o#>>'{relationColumn,physicalName}')
      FROM (SELECT north_star_internal.inventory_stock_plan(t,e,r) AS doc) plan, jsonb_array_elements(plan.doc#>'{documentStock,operations}') op,
        jsonb_array_elements(plan.doc->'entities') ent,jsonb_array_elements(plan.doc->'relations') i,jsonb_array_elements(plan.doc->'relations') o
      WHERE op#>>'{block,effect}'='transfer' AND ent->>'entityId'=op#>>'{block,header,entity}'
        AND i->>'relationId'=op#>>'{block,roles,item}' AND o->>'relationId'=op#>>'{block,roles,outLocation}' LOOP
    parts:=parts||format('SELECT DISTINCT u.%I,0::numeric,0,true,0 FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I)=($1,$2,$3,$4)
      AND u.archived_at IS NULL',link->>'out',link->>'tab',link->>'item'); END LOOP;
  RETURN QUERY EXECUTE 'SELECT x.place,sum(x.piece),sum(x.unit),bool_or(x.outs),sum(x.moved) FROM ('||array_to_string(parts,' UNION ALL ')||') x(place,piece,unit,outs,moved)
    WHERE x.place IS NOT NULL GROUP BY 1' USING t,e,c,of_item,own,away,r; END $$;

-- 0346 whole; own equipment has no piece that could rest at its place: that changes by itself. While it is out or booked it
-- stays, as before.
CREATE OR REPLACE FUNCTION north_star_internal.unit_place_rests(place_link text,c uuid,of_unit uuid,goes uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; u record; here record; there record; live record; BEGIN
  SELECT p.release_id INTO STRICT r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  u:=north_star_internal.unit_place_now(t,e,r,c,place_link,of_unit);
  IF u.entity IS NULL THEN RETURN NULL; END IF;
  IF goes=u.out_place THEN RETURN 'ownOut'; END IF;
  -- An empty place has nothing resting on it; the new one is asked all the same.
  IF u.place IS NOT NULL THEN
    SELECT bool_or(f.state='inUse') AS away,bool_or(f.state='confirmed' AND upper(f.occupied_interval)>north_star_internal.booking_now()
        OR f.state='hold' AND f.deadline>north_star_internal.booking_now()) AS booked INTO live
      FROM platform.booking_resources d JOIN platform.booking_commitments f ON f.resource_key=d.resource_key
      WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(t,e,u.entity,of_unit);
    IF live.away THEN RETURN 'out'; END IF;
    IF live.booked THEN RETURN 'booked'; END IF; END IF;
  IF north_star_internal.own_equipment_stands(u.entity,of_unit) THEN RETURN NULL; END IF;
  IF u.item IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,NULL) s WHERE s.moves>0) THEN RETURN NULL; END IF;
  IF u.own='' THEN RETURN 'number'; END IF;
  SELECT s.pieces,s.units INTO here FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,u.own) s WHERE s.place=u.place;
  SELECT s.pieces,s.units INTO there FROM north_star_internal.unit_place_counts(t,e,r,c,u.item,u.own) s WHERE s.place=goes;
  -- This unit is one of those that name the old place: with fewer pieces than units, one has left.
  IF u.place IS NOT NULL AND here.pieces>=here.units THEN RETURN 'stockHere'; END IF;
  IF goes IS NOT NULL AND coalesce(there.pieces,0)<coalesce(there.units,0)+1 THEN RETURN 'stockNotThere'; END IF;
  RETURN NULL; END $$;

-- 0352 whole; own equipment needs none of the pieces that lie there, and takes none from the others (T3).
CREATE OR REPLACE FUNCTION north_star_internal.booking_kind_unstocked(t uuid,e uuid,keys uuid[],stopped uuid[],coming uuid[],at_item uuid,at_place uuid,back numeric,numbers jsonb)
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
            AND NOT coalesce(north_star_internal.booking_unit_lost(d.resource_key),false)
            AND NOT north_star_internal.own_equipment_stands($9,u.record_id)),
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

-- 0299 whole; a piece that left stock for own use is not gone (T3).
CREATE OR REPLACE FUNCTION north_star_internal.stock_units_gone(t uuid,e uuid,r uuid,resource text,ids uuid[]) RETURNS uuid[]
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; moves record; found_units uuid[]; gone uuid[]:='{}'; BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies x WHERE (x.tenant_id,x.environment_id)=(t,e)) THEN RETURN gone; END IF;
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links')
      WHERE value->>'entity'=resource AND value->'numbers'<>'[]' LOOP
    FOR moves IN SELECT key AS tab,value AS cols FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts') WHERE value->>'trackingNumber' IS NOT NULL LOOP
      EXECUTE format('SELECT array_agg(x.record_id) FROM (SELECT u.record_id FROM north_star_module.%1$I u
          CROSS JOIN LATERAL (SELECT DISTINCT north_star_internal.stock_number_key(typed) FROM unnest(ARRAY[%3$s]) typed) k(number)
          JOIN north_star_module.%4$I m ON (m.tenant_id,m.environment_id,m.legal_entity_id,m.%5$I::text,m.%6$I)=
            (u.tenant_id,u.environment_id,u.legal_entity_id,u.%2$I::text,k.number) AND m.archived_at IS NULL
          LEFT JOIN platform.inventory_movement_facts f ON (f.tenant_id,f.environment_id,f.company_id,f.movement_id)=
            (m.tenant_id,m.environment_id,m.legal_entity_id,m.record_id) AND f.disposition=''complete''
              AND f.effect IN (''count'',''correction'',''adjustment'') AND f.quantity_delta<0
              AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts b WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=
                (f.tenant_id,f.environment_id,f.company_id,f.movement_id))
          WHERE (u.tenant_id,u.environment_id)=($1,$2) AND u.record_id=ANY($3) AND k.number<>'''' AND NOT north_star_internal.own_equipment_stands($4,u.record_id)
          GROUP BY u.record_id HAVING sum(m.%7$I)<=0 AND count(f.movement_id)>0) x',
        link->>'tab',link->>'item',(SELECT string_agg(format('u.%I::text',name),',') FROM jsonb_array_elements_text(link->'numbers') name),
        moves.tab,moves.cols->>'itemId',moves.cols->>'trackingNumber',moves.cols->>'quantityDelta') INTO found_units USING t,e,ids,resource;
      gone:=gone||coalesce(found_units,'{}'); END LOOP; END LOOP;
  RETURN gone; END $$;

-- The check as TAX-IN-COST-1 states it, whole (its clause for the rounding of the last goods stands here too); and a piece
-- that became equipment, or came back, is held to its own row: its cost and its wear.
-- Nothing is compiled for it: from about a hundred returns on that took eight seconds, for a tenth of a second of work.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile_movements(c uuid)
 RETURNS TABLE(currency_code text, fact_minor bigint, asset_minor bigint, held_minor bigint, entitlement_minor bigint, clearing_minor bigint, first_movement uuid, difference bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET jit TO 'off'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,o.returns_of,m.movement_id,
      m.effect='receive' AND m.reversal_of_movement_id IS NULL AS actual_receipt,m.quantity_delta,m.item_id,m.base_unit_id,m.source_record_id,m.source_entity_id,
      CASE WHEN m.effect='receive' AND m.reversal_of_movement_id IS NULL THEN
        o.mirror_of IS NOT NULL OR m.movement_id<>ALL(o.movement_ids) OR k.currency IS DISTINCT FROM o.currency_code OR NOT EXISTS (
          SELECT FROM platform.inventory_document_grants a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,m.transaction_id)
            AND north_star_internal.stock_receipt_line_matches(a,m)
            AND north_star_internal.inventory_cost_matches(a,m))
        ELSE false END AS changed_cost,
      CASE WHEN m.effect IN ('issue','return') THEN 'shipment' WHEN m.effect='receive' THEN 'receipt' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN (SELECT y.* FROM platform.stock_accounting_outcomes y WHERE y.currency_code IS NOT NULL) o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  -- Mirrors copy the original ledger ordering, even when their own line
  -- identifiers sort differently. Zero-value lines never have journal pairs.
  issued AS (SELECT f.movement_id,f.entry,f.minor,
      2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.effect='shipment' AND f.reverses IS NULL AND f.minor<>0),
  -- COUNT-BOOKS-1: two lines for each difference, the debit first.
  differences AS (SELECT f.movement_id,f.entry,f.minor,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS credit_line
    FROM facts f WHERE f.effect IN ('count','correction','adjustment') AND f.reverses IS NULL AND f.minor<>0),
  -- RETURN-PART-1: a part return has its own lines, in its own order.
  parts AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.returns_of IS NOT NULL AND f.minor<>0),
  -- What came back of one issued movement is worth its share of the issue's cents.
  unshared AS (SELECT i.movement_id FROM facts i JOIN facts back ON back.reverses=i.movement_id AND back.code=i.code
    WHERE i.effect='shipment' AND i.reverses IS NULL GROUP BY i.movement_id,i.minor,i.quantity_delta
    HAVING bool_or(back.returns_of IS NOT NULL) AND sum(back.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(-i.minor,-i.quantity_delta,0,sum(back.quantity_delta))),
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  -- A held component contributes to both the fact and the held amount.
  -- Compare against the independent decision even before a journal exists.
  document_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn','count','correction','adjustment') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
      OR f.actual_receipt GROUP BY f.transaction_id,f.entry,f.code),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- SUPPLIER-CREDIT-1: goods sent back out of a receipt have their own journal,
  -- in their own order. Their settlement names them.
  sent AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS clearing_line
    FROM facts f JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id WHERE f.minor<>0),
  -- What is gone of one receipt line never passes its cents, and is all of them
  -- once every unit is gone. TAX-IN-COST-1: or the return that took the last of the item took
  -- what stock held, off by rounding only; the rule of that return itself says so.
  unshared_receipts AS (SELECT coalesce(o.reverses,o.movement_id) AS receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts o ON o.movement_id=f.reverses JOIN facts r ON r.movement_id=coalesce(o.reverses,o.movement_id)
    CROSS JOIN LATERAL (SELECT r.minor+north_star_internal.bill_price_on(c,r.movement_id) AS minor) worth
    GROUP BY 1,worth.minor,r.quantity_delta HAVING CASE WHEN -sum(f.minor) NOT BETWEEN 0 AND worth.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-worth.minor)
      THEN sum(f.quantity_delta)<>-r.quantity_delta OR NOT north_star_internal.stock_return_rounded(c,coalesce(o.reverses,o.movement_id),sum(f.minor)+worth.minor) ELSE false END),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (NOT f.actual_receipt OR (r.quantity=f.quantity_delta
          AND (r.transaction_id,r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id)=
            (f.transaction_id,f.source_entity_id,f.source_record_id,f.source_line_id,f.item_id,f.base_unit_id)))
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.changed_cost OR (f.effect='shipment' AND f.minor IS NULL)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.returns_of IS NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM issued i CROSS JOIN platform.stock_accounting_companies b
      JOIN platform.stock_cost_of_sales_accounts s USING(tenant_id,environment_id,company_id)
      JOIN platform.stock_books_claims claim USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines a USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines x USING(tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND i.movement_id=coalesce(f.reverses,f.movement_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN i.entry END
        AND i.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.entry_id,a.currency_code,a.line_number,a.account_id,a.amount)=(f.entry,f.code,i.asset_line,b.asset_account,abs(f.minor))
        AND a.role_id='northstar.ledger:role.inventory_asset' AND a.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND (x.line_number,x.account_id,x.amount)=(i.asset_line-1,s.cost_account,abs(f.minor))
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    -- A booked part: debit stock, credit cost of sales, on the accounts and the
    -- record of the line it puts back, for its own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.returns_of IS NOT NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM parts p JOIN issued i ON i.movement_id=f.reverses
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NULL
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line-1)
      JOIN platform.ledger_lines oa ON (oa.tenant_id,oa.environment_id,oa.company_id,oa.entry_id,oa.currency_code,oa.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line)
      JOIN platform.ledger_lines ox ON (ox.tenant_id,ox.environment_id,ox.company_id,ox.entry_id,ox.currency_code,ox.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line-1)
      WHERE p.movement_id=f.movement_id AND (a.side,a.amount,x.side,x.amount)=('D',f.minor,'C',f.minor)
        AND (a.account_id,a.role_id,x.account_id,x.role_id)=(oa.account_id,oa.role_id,ox.account_id,ox.role_id)
        AND x.dimension_set_id IS NOT DISTINCT FROM ox.dimension_set_id)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect IN ('count','correction','adjustment') AND north_star_internal.own_equipment_booked(c,f.transaction_id) IS NOT TRUE AND (f.minor IS NULL OR (f.minor<>0 AND NOT EXISTS (
      SELECT FROM differences o JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL AND NOT north_star_internal.stock_opening_booked(c,f.transaction_id) THEN o.entry END
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 1 ELSE 0 END)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 0 ELSE 1 END)
      WHERE o.movement_id=coalesce(f.reverses,f.movement_id) AND o.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END,abs(f.minor))
        AND NOT EXISTS (SELECT FROM north_star_internal.stock_company_move_counter(c,f.transaction_id) z WHERE z.account<>x.account_id)
        AND (x.role_id,x.side,x.amount)=(coalesce((SELECT z.role FROM north_star_internal.stock_company_move_counter(c,f.transaction_id) z),
          CASE WHEN north_star_internal.stock_opening_booked(c,f.transaction_id)
          THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END),CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f JOIN unshared u ON u.movement_id=f.movement_id
    UNION ALL
    -- Goods sent back, or in again: the stock account against the clearing
    -- account their receipt was booked on, for their own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id JOIN facts o ON o.movement_id=f.reverses
    WHERE f.minor IS NOT NULL AND (EXISTS (SELECT FROM unshared_receipts u WHERE u.receipt_movement=coalesce(o.reverses,o.movement_id))
      OR s.clearing_minor IS DISTINCT FROM -f.minor OR s.quantity IS DISTINCT FROM -f.quantity_delta
      OR (f.minor<>0 AND NOT EXISTS (
        SELECT FROM sent p JOIN platform.stock_clearing_entitlements r
          ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(o.reverses,o.movement_id))
        JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
        JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line-1)
        JOIN platform.ledger_lines g ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.currency_code,g.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line)
        WHERE p.movement_id=f.movement_id AND s.receipt_movement=f.reverses AND s.account_id=r.clearing_account_id
          AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor<0 THEN 'C' ELSE 'D' END,abs(f.minor))
          AND (g.account_id,g.side,g.amount)=(r.clearing_account_id,CASE WHEN f.minor<0 THEN 'D' ELSE 'C' END,abs(f.minor)))))),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN document_totals z ON z.transaction_id=f.transaction_id
    WHERE (z.damaged OR (z.entry IS NOT NULL AND north_star_internal.own_equipment_booked(c,f.transaction_id) IS NOT TRUE AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,z.entry,z.code))))
      AND NOT EXISTS (SELECT FROM wrong w JOIN facts related ON related.movement_id=w.movement_id
        WHERE related.transaction_id=f.transaction_id)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM problems w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $function$;

REVOKE ALL ON FUNCTION north_star_internal.own_equipment_stands(text,uuid),north_star_internal.own_equipment_legs(platform.own_equipment_moves),north_star_internal.own_equipment_booked(uuid,uuid),
  north_star_internal.own_equipment_unit(uuid,text,uuid),north_star_internal.own_equipment_may(uuid,bigint,text,text,text,text,uuid,text,text),
  north_star_internal.own_equipment_plan(uuid,text,text,jsonb,timestamptz),platform.own_equipment_review(uuid,bigint,text,text,text,jsonb),
  platform.own_equipment_apply(text,uuid,bigint,text,text,text,jsonb,uuid,uuid,text,timestamptz,uuid,uuid),north_star_internal.own_equipment_book(uuid,uuid,uuid),
  north_star_internal.own_equipment_whole() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.own_equipment_review(uuid,bigint,text,text,text,jsonb),
  platform.own_equipment_apply(text,uuid,bigint,text,text,text,jsonb,uuid,uuid,text,timestamptz,uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.own_equipment_stands(text,uuid) TO north_star_module_runtime;

-- BATCH-288, with CASH-BASIS-1: 0404's text whole, and what waits here before it goes into goods. When goods count when
-- they are paid for it is left out, and so is a finish that takes it; when they count when sold or used it is "Costs
-- moved into stock", as a finish is. A piece that becomes own equipment leaves the goods on its day and comes back
-- into them, by the lines of its entry on the stock account; what stands on the equipment account is no cost.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_cash_parts(company uuid, released uuid, asked text, papers uuid[], since_day date, through_day date)
RETURNS TABLE (entry uuid, line text, base integer, place bigint, way text, what text, booked boolean, issues boolean, day date, currency text,
  type text, record uuid, account uuid, role text, members jsonb, amount numeric, owed numeric, moved_on date, moved_back date)
LANGUAGE sql STABLE ROWS 200000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
  WITH scope AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  -- The papers that hold money for later: a deposit of a customer, money paid ahead to a supplier.
  held AS MATERIALIZED (SELECT DISTINCT i->>'entityId' AS type
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op CROSS JOIN LATERAL (SELECT op#>'{openItem,issue,item}' AS i) x
    WHERE op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' AND jsonb_array_length(i#>'{posting,counterRole,allowedRoleIds}') = 1
      AND (i#>>'{posting,counterRole,allowedRoleIds,0}' = 'northstar.ledger:role.other_current_liability'
        OR ((i->>'direction', i->>'side') = ('payable', 'debit') AND NOT i ? 'lines' AND i#>>'{posting,counterRole,allowedRoleIds,0}' IN
          ('northstar.ledger:role.supplier_prepayments', 'northstar.ledger:role.prepaid_expense', 'northstar.ledger:role.other_current_asset')))),
  clearing AS MATERIALIZED (SELECT s.clearing_account AS id FROM platform.stock_accounting_companies s, scope
    WHERE (s.tenant_id, s.environment_id, s.company_id) = (scope.t, scope.e, company)),
  -- A line that waits to be spread over months counts, once it is paid, on the account its plan names: the one of the
  -- bill line, else the one its first month went to, else the one its months would go to today. Where that is not one
  -- account, only the kind is told.
  plans AS MATERIALIZED (SELECT DISTINCT ON (s.entity_id, s.record_id, s.deferred_account_id, s.line_id) s.entity_id AS type, s.record_id AS record,
      s.deferred_account_id AS waits, s.line_id, s.line_total_minor AS amount, s.marks, s.role_id AS role,
      coalesce(s.account_id, (SELECT p.revenue_account_id FROM platform.ledger_recognition_schedule z
          JOIN platform.ledger_recognition_postings p USING (tenant_id, environment_id, company_id, schedule_id)
          WHERE (z.tenant_id, z.environment_id, z.company_id, z.entity_id, z.record_id, z.line_id) = (scope.t, scope.e, company, s.entity_id, s.record_id, s.line_id)
          ORDER BY z.period_index, p.sequence LIMIT 1),
        -- The account its months will go to, as ledger_recognition_account (0294) finds it, which would refuse.
        (SELECT b.account_id FROM platform.ledger_account_bindings b WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) =
          (scope.t, scope.e, company, s.role_id) AND b.qualifier IS NULL AND coalesce(b.currency_code, s.currency_code) = s.currency_code
          ORDER BY b.currency_code NULLS LAST LIMIT 1),
        (SELECT min(a.account_id::text)::uuid FROM platform.ledger_accounts a
          WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (scope.t, scope.e, company, s.role_id) AND a.active HAVING count(*) = 1)) AS account
    FROM platform.ledger_recognition_schedule s, scope WHERE (s.tenant_id, s.environment_id, s.company_id) = (scope.t, scope.e, company)
    ORDER BY 1, 2, 3, 4),
  -- Where goods count when they are sold or used, a part of a bill that went into the cost of goods is a purchase.
  added AS MATERIALIZED (SELECT a.addition_id, a.source_entry_id AS entry, a.source_line_number AS line, a.amount_minor AS amount, a.accounting_date AS moved_on,
      (SELECT u.accounting_date FROM platform.stock_cost_additions u
        WHERE (u.tenant_id, u.environment_id, u.company_id, u.undoes) = (a.tenant_id, a.environment_id, a.company_id, a.addition_id) LIMIT 1) AS moved_back
    FROM platform.stock_cost_additions a, scope WHERE asked = 'sold' AND (a.tenant_id, a.environment_id, a.company_id) = (scope.t, scope.e, company)
      AND a.undoes IS NULL AND a.split IN ('value', 'quantity', 'typed')),
  wanted AS MATERIALIZED (SELECT x.* FROM scope JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (scope.t, scope.e, company)
      WHERE x.accounting_date BETWEEN since_day AND through_day
    UNION ALL SELECT x.* FROM scope JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (scope.t, scope.e, company)
      JOIN (SELECT DISTINCT unnest(papers) AS id) p ON p.id = x.record_id WHERE x.accounting_date < since_day AND x.accounting_date <= through_day),
  lines AS MATERIALIZED (SELECT x.entry_id, coalesce(x.reason_code, '') AS reason, x.accounting_date, x.currency_code, x.source_type_id, x.record_id, l.line_number,
      l.account_id, a.kind_role_id, split_part(a.kind_role_id, ':role.', 2) AS kind, r.role_class IN ('income', 'expense') AS profit, r.role_class, l.dimension_set_id,
      CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END::numeric AS amount, l.account_id = (SELECT id FROM clearing) IS TRUE AS clears
    FROM wanted x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
    JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
    JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id),
  -- What an entry holds beside a line: said of each of its lines at once, so that no line looks for its entry again.
  whole AS MATERIALIZED (SELECT l.*, bool_or(l.kind IN ('cash', 'undeposited_funds')) OVER one AS money,
      sum(-l.amount) FILTER (WHERE l.kind IN ('cash', 'undeposited_funds')) OVER one AS cash,
      sum(l.amount) FILTER (WHERE l.kind IN ('receivable', 'payable')) OVER one AS owed,
      bool_or(l.kind = 'inventory_asset' OR l.clears) OVER one AS on_stock,
      bool_or(NOT l.profit AND l.kind <> 'inventory_asset' AND NOT l.clears) OVER one AS others,
      -- Where the lines that wait are exactly the opposite of the profit lines beside them, all of it counts later.
      -- Where they are not, each line counts by itself, so that nothing counts never, or twice.
      bool_or(l.waits) OVER one AND sum(l.amount) FILTER (WHERE l.profit OR l.waits) OVER one = 0 AS even,
      bool_or(l.kind = 'opening_balance') OVER one AS before
    -- What waits for its money: costs owed, income of later months and prepaid costs; and where goods count when they
    -- are paid for, stock and the account goods wait on. Another debt is no such place: what is written against it
    -- counts on the day it is written, once, and paying it is no cost.
    FROM (SELECT l.*, CASE WHEN l.clears OR l.kind = 'inventory_asset' THEN asked = 'paid'
        ELSE l.kind IN ('accrued_liability', 'deferred_revenue', 'prepaid_expense') END AS waits FROM lines l) l
    WINDOW one AS (PARTITION BY l.entry_id)),
  -- A bill line that is spread shares its account with lines that are not: what the plans leave of it is a line too.
  spread AS (SELECT m.type, m.record, m.waits, m.line_id, m.amount, m.marks, m.role, m.account, NULL::numeric AS besides FROM plans m
    UNION ALL SELECT m.type, m.record, m.waits, NULL, NULL, NULL, NULL, NULL, sum(m.amount) FROM plans m GROUP BY 1, 2, 3),
  split AS (SELECT l.*, l.line_number || coalesce('/' || m.line_id, '') || coalesce('/' || c.part, '') AS part,
      m.line_id IS NOT NULL AS spread, coalesce(m.role, l.kind_role_id) AS role, CASE WHEN m.line_id IS NULL THEN l.account_id ELSE m.account END AS counts_on, m.marks,
      coalesce(c.amount, m.amount, abs(l.amount) - coalesce(m.besides, 0)) * sign(l.amount) AS worth, c.moved_on, c.moved_back,
      l.reason IN ('openItem.issue', 'openItem.carryIn', 'openItem.void', 'openItem.carryInVoid') AND l.owed IS NOT NULL AS paper,
      l.reason IN ('openItem.issue', 'openItem.carryIn') AS issues,
      -- Goods: the accounts of stock and of what it cost, whatever entry holds them; all the stock engine posts; and
      -- an entry by hand between the stock account and a cost.
      l.clears OR l.kind IN ('inventory_asset', 'cost_of_sales', 'purchase_price_variance', 'stock_differences') OR l.reason LIKE 'stock.%'
        OR (l.profit AND l.on_stock AND NOT l.others) AS stock
    FROM whole l
    LEFT JOIN spread m ON (m.type, m.record, m.waits) = (l.source_type_id, l.record_id, l.account_id) AND l.reason IN ('openItem.issue', 'openItem.void')
    LEFT JOIN LATERAL (SELECT a.addition_id::text AS part, a.amount, a.moved_on, a.moved_back FROM added a WHERE (a.entry, a.line) = (l.entry_id, l.line_number)
      UNION ALL SELECT '0', abs(l.amount) - sum(a.amount), NULL, NULL FROM added a WHERE (a.entry, a.line) = (l.entry_id, l.line_number) HAVING count(*) > 0) c ON true
    WHERE l.kind NOT IN ('cash', 'undeposited_funds') AND NOT (l.kind IN ('receivable', 'payable') AND NOT l.money)
      AND abs(l.amount) IS DISTINCT FROM m.besides),
  -- What a bill says a price difference cost is a cost of its own day where goods count when sold or used, as in
  -- the books; what is paid for it later is then no cost. Both stand here.
  twice AS (SELECT s.*, x.again FROM split s CROSS JOIN LATERAL (VALUES (false), (true)) x(again)
    WHERE NOT x.again OR (asked = 'sold' AND s.paper AND s.stock AND s.profit)),
  named AS (SELECT s.*, CASE
      WHEN s.kind IN ('receivable', 'payable') THEN 'unmatched'
      WHEN s.kind = 'opening_balance' THEN 'before'
      WHEN s.kind IN ('tax_payable', 'tax_recoverable') THEN 'tax'
      WHEN s.paper AND EXISTS (SELECT FROM held WHERE held.type = s.source_type_id) OR s.kind IN ('customer_deposits', 'supplier_prepayments') THEN 'held'
      WHEN s.stock THEN CASE WHEN asked = 'paid' OR (s.profit AND (s.again OR NOT s.paper)) THEN 'goods' ELSE 'stock' END
      WHEN s.spread THEN CASE WHEN north_star_internal.ledger_recognition_is_cost(s.role) THEN 'cost' ELSE 'income' END
      WHEN s.role_class = 'income' THEN 'income' WHEN s.role_class = 'expense' THEN 'cost'
      WHEN s.kind = 'accrued_liability' THEN 'earlier' WHEN s.kind IN ('prepaid_expense', 'deferred_revenue') THEN 'ahead'
      ELSE 'apart' END AS what FROM twice s),
  -- What money without a paper was for: known where its other lines stand on one side, or are all of one sort.
  sorts AS (SELECT n.*, CASE WHEN n.what IN ('income', 'cost', 'goods', 'earlier', 'ahead') THEN 'profit' ELSE n.what END AS sort FROM named n),
  told AS (SELECT n.*, n.money AND n.owed IS NULL AND n.reason <> 'fixedAsset.disposal' AND min(n.worth) OVER one < 0 AND max(n.worth) OVER one > 0
      AND min(n.sort) OVER one <> max(n.sort) OVER one AS mixed FROM sorts n WINDOW one AS (PARTITION BY n.entry_id))
  SELECT n.entry_id, n.part || CASE WHEN n.again THEN '+' ELSE '' END, n.line_number,
    row_number() OVER (PARTITION BY n.entry_id, n.again ORDER BY n.line_number, n.part), CASE
      WHEN n.again THEN 'books'
      WHEN n.reason LIKE 'recognition.%' THEN 'left'
      -- A fixed asset that is sold: the money is for the asset, and what is won or lost on it is written without money.
      WHEN n.money AND n.reason = 'fixedAsset.disposal' THEN CASE WHEN n.kind = 'fixed_asset' THEN 'day' WHEN n.profit THEN 'books' ELSE 'left' END
      WHEN n.money AND n.what = 'unmatched' THEN 'owed'
      WHEN n.money THEN CASE WHEN n.mixed THEN 'mixed' ELSE 'day' END
      WHEN n.paper THEN 'paper'
      -- When sold or used, the part of a bill that went into goods is taken off that bill's own line instead.
      WHEN asked = 'sold' AND n.reason IN ('stock.costAdded', 'stock.costUndone') AND n.kind NOT IN ('cost_of_sales', 'purchase_price_variance', 'stock_differences') THEN 'left'
      -- MADE-COST-1: hours and the like that wait as an asset, or go into goods with the parts, or come back: the wage
      -- counts when it is paid, wherever its cost stands in the books by then.
      WHEN asked = 'paid' AND n.reason IN ('stock.costWaits', 'stock.costWaitsBack', 'stock.finished', 'stock.finishUndone') THEN 'left'
      -- Goods that count when they are paid for: what the books say of them later is left out.
      WHEN n.even AND n.stock AND asked = 'paid' THEN 'left'
      -- What was there before these books was paid before them.
      WHEN n.profit OR (n.waits AND NOT n.even AND NOT n.before) THEN 'books' ELSE 'left' END,
    CASE WHEN n.reason LIKE 'recognition.%' OR n.paper OR (n.money AND n.reason <> 'fixedAsset.disposal') OR NOT n.profit THEN n.what
      -- What finished goods took over from costs of the record they were made on: it counted there, and counts again
      -- with the goods when they are sold.
      WHEN asked = 'sold' AND n.reason IN ('stock.finished', 'stock.finishUndone', 'stock.costWaits', 'stock.costWaitsBack') AND n.kind NOT IN ('cost_of_sales', 'purchase_price_variance', 'stock_differences') THEN 'moved'
      WHEN n.stock AND (asked = 'paid' OR NOT n.even) THEN n.what WHEN n.even THEN 'by_hand' ELSE 'hand' END,
    n.profit AND NOT n.again, n.issues, n.accounting_date, n.currency_code, n.source_type_id, n.record_id, n.counts_on, n.role,
    coalesce(n.marks, d.members), CASE WHEN n.money AND n.reason = 'fixedAsset.disposal' AND n.kind = 'fixed_asset' THEN n.cash ELSE n.worth END, n.owed, n.moved_on, n.moved_back
  FROM told n CROSS JOIN scope LEFT JOIN platform.ledger_dimension_sets d ON (d.tenant_id, d.environment_id, d.company_id, d.set_id) = (scope.t, scope.e, company, n.dimension_set_id)
$$;
