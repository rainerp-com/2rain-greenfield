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
  t uuid,e uuid,block text,company uuid,worker_entity text,worker_record uuid,day date,facts jsonb
) RETURNS TABLE(line_id uuid,rate numeric,currency text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.line_id,l.rate,l.currency FROM platform.labour_rate_lines l
   WHERE (l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id)=(t,e,block,company,worker_entity)
     AND (l.worker_record_id IS NULL OR l.worker_record_id=worker_record) AND l.effective_from<=day
     AND NOT EXISTS (SELECT FROM jsonb_each_text(l.matches) m WHERE NOT coalesce(facts->m.key,'[]') ? m.value)
   ORDER BY (SELECT count(*) FROM jsonb_object_keys(l.matches)) DESC,(l.worker_record_id IS NOT NULL) DESC,l.effective_from DESC,l.sequence DESC LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_for_hour(uuid,uuid,text,uuid,text,uuid,date,jsonb) FROM PUBLIC;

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
  binding jsonb; permission text; block text; facts jsonb; BEGIN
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
  RETURN (
    WITH counted AS (
      SELECT v.entry_id, v.seconds, v.company_id, rate.rate, rate.currency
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
       WHERE c.rate IS NOT NULL GROUP BY c.currency,k.minor_unit)
    SELECT jsonb_build_object('status','shown',
      'entries',(SELECT count(*) FROM counted),
      'missing',(SELECT count(*) FROM counted WHERE rate IS NULL),
      'running',(SELECT count(*) FROM platform.time_entry_heads h
         WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(t,e,entity,record,block) AND h.state='open'),
      'totals',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,
          'amount',amount::text,'entries',entries) ORDER BY currency) FROM totals),'[]'::jsonb))); END $$;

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
