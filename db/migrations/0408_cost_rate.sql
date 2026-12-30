-- COST-RATE-1: what an hour costs, by any field of the hour.
--
-- 0406 lets a rate name up to three things: a choice or a link of the record an hour ran on. Here:
-- 1. any other field too, and a field of a record one link away ("relation/field" where a line says what it is for);
-- 2. two rates that would be equally close are refused where the second is added, whatever days they start on:
--    a day decides only between rates for the same thing;
-- 3. an hour that is in the books keeps the rate it was put there with, for the next press and on the job's page.
-- No table, right, role or grant is new. The functions a login may call keep their names, arguments and checks:
-- platform.labour_rate_apply refuses more; platform.labour_rates_for_record tells less; labour_cost_for_record is
-- the same figure. Which line counts is still 0406's labour_rate_for_hour alone, asked in one place.

-- The one written form of a value, where a rate is kept and where a record is read: 2 and 2.00 are one number,
-- blanks at the ends of a text and capitals say nothing.
CREATE FUNCTION north_star_internal.labour_rate_text(value jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE jsonb_typeof(value) WHEN 'number' THEN trim_scale((value#>>'{}')::numeric)::text ELSE nullif(lower(btrim(value#>>'{}',E' \t\r\n')),'') END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_text(jsonb) FROM PUBLIC;

-- 0406's answers of a clock, in that form.
CREATE OR REPLACE FUNCTION north_star_internal.labour_rate_said(t uuid,e uuid,entry uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(w.about,jsonb_build_array(north_star_internal.labour_rate_text(to_jsonb(w.value)))),'{}')
    FROM (SELECT DISTINCT ON (x.about) x.about,x.value
      FROM platform.time_entry_words x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(t,e,entry) ORDER BY x.about,x.seq DESC) w
    WHERE w.value IS NOT NULL $$;

-- The type a link leads to, the link of a record one link away too; NULL for a field.
CREATE FUNCTION north_star_internal.labour_rate_leads(storage jsonb,entity text,about text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH near AS (SELECT CASE WHEN position('/' IN about)=0 THEN entity ELSE (SELECT x.value->>'targetEntityId' FROM jsonb_array_elements(storage->'relations') x
      WHERE (x.value->>'relationId',x.value->>'sourceEntityId')=(split_part(about,'/',1),entity)) END AS entity)
  SELECT x.value->>'targetEntityId' FROM near JOIN jsonb_array_elements(storage->'relations') x
    ON (x.value->>'relationId',x.value->>'sourceEntityId')=(regexp_replace(about,'^.*/',''),near.entity) $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_leads(jsonb,text,text) FROM PUBLIC;

-- What one record says of one of its own fields or links, now.
CREATE FUNCTION north_star_internal.labour_rate_reads(t uuid,e uuid,storage jsonb,entity text,record uuid,own text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE spec jsonb; col text; said jsonb; BEGIN
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity;
  SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(spec->'columns') WHERE value->>'canonicalFieldId'=own;
  IF col IS NULL THEN SELECT value#>>'{relationColumn,physicalName}' INTO col FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'relationId'=own AND value->>'sourceEntityId'=entity; END IF;
  IF col IS NULL OR record IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT to_jsonb(%I) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
    col,spec->>'physicalTableName') INTO said USING t,e,record;
  RETURN north_star_internal.labour_rate_text(said); END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_reads(uuid,uuid,jsonb,text,uuid,text) FROM PUBLIC;

-- 0406's facts: what the record, or the one it links to, says of everything a rate of this block names, of the
-- companies its hours are of.
CREATE OR REPLACE FUNCTION north_star_internal.labour_rate_facts(t uuid,e uuid,r uuid,block text,entity text,record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE storage jsonb; facts jsonb := '{}'; about text; link text; other text; said text; BEGIN
  FOR about IN SELECT DISTINCT k FROM platform.labour_rate_lines l CROSS JOIN LATERAL jsonb_object_keys(l.matches) k
      WHERE (l.tenant_id,l.environment_id,l.block_id)=(t,e,block) AND l.company_id IN (SELECT h.company_id FROM platform.time_entry_heads h
        WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(t,e,entity,record,block)) ORDER BY k LOOP
    storage := coalesce(storage,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'));
    IF position('/' IN about)=0 THEN said := north_star_internal.labour_rate_reads(t,e,storage,entity,record,about);
    ELSE link := split_part(about,'/',1);
      said := north_star_internal.labour_rate_reads(t,e,storage,north_star_internal.labour_rate_leads(storage,entity,link),
        north_star_internal.labour_rate_reads(t,e,storage,entity,record,link)::uuid,split_part(about,'/',2)); END IF;
    CONTINUE WHEN said IS NULL;
    other := north_star_internal.labour_rate_leads(storage,entity,about);
    facts := facts||jsonb_build_object(about,CASE WHEN other IS NULL THEN jsonb_build_array(said)
      ELSE north_star_internal.labour_rate_names(t,e,other,said) END); END LOOP;
  RETURN facts; END $$;

-- What a rate is for, as it is kept; NULL when it may not be: a choice the field has, a value its column can hold
-- without rounding, or a record that is there, of this company where its type is kept for each company.
CREATE FUNCTION north_star_internal.labour_rate_value(t uuid,e uuid,storage jsonb,company uuid,entity text,field jsonb,said text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind text := field->>'kind'; home text := entity; spec jsonb; form text; there boolean; kept jsonb; BEGIN
  IF field ? 'through' THEN home := north_star_internal.labour_rate_leads(storage,entity,field->>'through'); END IF;
  IF kind='choice' THEN RETURN (SELECT said WHERE EXISTS (SELECT FROM jsonb_array_elements(field->'options') o WHERE o.value->>'id'=said)); END IF;
  IF kind='link' THEN
    IF NOT pg_input_is_valid(said,'uuid') THEN RETURN NULL; END IF;
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=north_star_internal.labour_rate_leads(storage,home,field->>'fieldId') AND value->>'lifecycle'='active';
    IF spec IS NULL THEN RETURN NULL; END IF;
    EXECUTE format('SELECT true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL',
      spec->>'physicalTableName')||CASE WHEN spec ? 'legalEntity' THEN ' AND legal_entity_id=$4' ELSE ' AND $4 IS NOT NULL' END
      INTO there USING t,e,said::uuid,company;
    RETURN CASE WHEN there THEN said::uuid::text END; END IF;
  SELECT y.value->>'postgresqlType' INTO form FROM jsonb_array_elements(storage->'entities') x CROSS JOIN LATERAL jsonb_array_elements(x.value->'columns') y
    WHERE x.value->>'entityId'=home AND y.value->>'canonicalFieldId'=field->>'fieldId';
  -- No word a column would read in its own way ("tomorrow", "1e3"), and none it would cut or round.
  IF form IS NULL OR form !~ '^(boolean|date|text|varchar[(][0-9]+[)]|numeric([(][0-9]+,[0-9]+[)])?)$' 
    OR said !~ (CASE kind WHEN 'tick' THEN '^(true|false)$' WHEN 'day' THEN '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      WHEN 'number' THEN '^-?[0-9]{1,30}([.][0-9]{1,18})?$' WHEN 'text' THEN '.' ELSE '^$' END) THEN RETURN NULL; END IF;
  -- Asked anew each time: pg_input_is_valid keeps the type of its first call where it is asked for a variable one.
  EXECUTE format('SELECT CASE WHEN pg_input_is_valid($1,%L) THEN to_jsonb($1::%s) END',form,form) INTO kept USING said;
  IF kept IS NULL THEN RETURN NULL; END IF;
  IF kind='number' AND (kept#>>'{}')::numeric<>said::numeric THEN RETURN NULL; END IF;
  RETURN north_star_internal.labour_rate_text(kept); END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_value(uuid,uuid,jsonb,uuid,text,jsonb,text) FROM PUBLIC;
DROP FUNCTION north_star_internal.labour_rate_about(uuid,uuid,jsonb,uuid,text,jsonb,text);

-- What a rate is for, as this reader may be told it: a value one link away only to who may read records of that type,
-- the person an AI employee acts for too. What is no longer offered is told to nobody.
CREATE FUNCTION north_star_internal.labour_rate_shown(t uuid,e uuid,p uuid,company uuid,storage jsonb,binding jsonb,says jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(m.key,CASE WHEN position('/' IN m.key)=0 OR EXISTS (SELECT FROM jsonb_array_elements(binding->'by') b
      WHERE (b.value->>'through')||'/'||(b.value->>'fieldId')=m.key AND north_star_internal.labour_rates_readable(t,e,p,company,b.value->>'readPermission',
        north_star_internal.labour_rate_leads(storage,binding->>'entityId',b.value->>'through'))) THEN m.value END),'{}') FROM jsonb_each(says) m $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_shown(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb) FROM PUBLIC;

-- The rate a new one would be as close as: it names the same person or none too, says as many things and other ones,
-- and one hour could be both, whatever days the two start on: a later day decides only between rates for the same
-- thing, else a raise of one would quietly win. Not when a third one that says more of what the two say together has
-- begun by the later of their days: that one counts for every such hour. A person's own rate is no such third for two
-- that are nobody's. `closer`: whether a rate of this type can say more than either of the two.
CREATE FUNCTION north_star_internal.labour_rate_tied(
  t uuid,e uuid,storage jsonb,binding jsonb,company uuid,person uuid,day date,says jsonb,named boolean
) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE l platform.labour_rate_lines; many integer := (SELECT count(*) FROM jsonb_object_keys(says)); BEGIN
  FOR l IN SELECT x.* FROM platform.labour_rate_lines x
      WHERE (x.tenant_id,x.environment_id,x.block_id,x.company_id,x.worker_entity_id)=(t,e,binding->>'blockId',company,binding->>'workerEntityId')
        AND x.worker_record_id IS NOT DISTINCT FROM person AND x.matches<>says AND (SELECT count(*) FROM jsonb_object_keys(x.matches))=many
      ORDER BY x.effective_from DESC,x.sequence DESC LOOP
    -- One thing with two values is never one hour, unless the two records were merged into one.
    CONTINUE WHEN EXISTS (SELECT FROM jsonb_each_text(l.matches) o JOIN jsonb_each_text(says) n ON n.key=o.key AND n.value<>o.value
      CROSS JOIN LATERAL (SELECT north_star_internal.labour_rate_leads(storage,binding->>'entityId',o.key) AS other) w
      WHERE w.other IS NULL OR NOT (north_star_internal.labour_rate_names(t,e,w.other,o.value) ? n.value
        OR north_star_internal.labour_rate_names(t,e,w.other,n.value) ? o.value));
    CONTINUE WHEN EXISTS (SELECT FROM platform.labour_rate_lines c
      WHERE (c.tenant_id,c.environment_id,c.block_id,c.company_id,c.worker_entity_id)=(l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id)
        AND c.effective_from<=greatest(l.effective_from,day)
        AND (c.worker_record_id IS NULL OR c.worker_record_id=person) AND (NOT c.names_person OR l.names_person OR named)
        AND l.matches||says @> c.matches AND (SELECT count(*) FROM jsonb_object_keys(c.matches))>many);
    RETURN jsonb_build_object('from',l.effective_from,'matches',l.matches,'closer',(SELECT count(*)>many FROM jsonb_object_keys(l.matches||says) k
      JOIN jsonb_array_elements(binding->'by') b ON coalesce((b.value->>'through')||'/','')||(b.value->>'fieldId')=k)); END LOOP;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_tied(uuid,uuid,jsonb,jsonb,uuid,uuid,date,jsonb,boolean) FROM PUBLIC;

-- 0406's writer: any field, a linked record's only for who may read those records, and never two that are equally close.
CREATE OR REPLACE FUNCTION platform.labour_rate_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; storage jsonb; spec jsonb; worker_spec jsonb; record_key uuid; company uuid; present boolean;
  worker_present boolean; prior platform.time_receipts; at_now timestamptz; line uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid(); day date; amount numeric; person uuid; matches jsonb := '{}'; named boolean; one record;
  about text; tied jsonb; BEGIN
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
    FOR one IN SELECT coalesce((b.value->>'through')||'/','')||(b.value->>'fieldId') AS id,btrim(coalesce(a.value#>>'{}','')) AS said,jsonb_typeof(a.value) AS form,b.value AS field
        FROM jsonb_each(input) a LEFT JOIN jsonb_array_elements(binding->'by') b ON 'about:'||coalesce((b.value->>'through')||'/','')||(b.value->>'fieldId')=a.key
        WHERE a.key LIKE 'about:%' ORDER BY a.key LOOP
      CONTINUE WHEN one.said='' AND one.field IS NOT NULL;
      IF one.field IS NULL OR one.form<>'string' THEN RAISE EXCEPTION 'timeClock.rateAboutUnknown'; END IF;
      -- About a linked record: only for who may read records of its type.
      IF one.field ? 'through' AND NOT north_star_internal.time_holds(t,e,principal,company,one.field->>'readPermission',
          north_star_internal.labour_rate_leads(storage,binding->>'entityId',one.field->>'through')) THEN RAISE EXCEPTION 'timeClock.rateAboutUnread'; END IF;
      about := north_star_internal.labour_rate_value(t,e,storage,company,binding->>'entityId',one.field,one.said);
      IF about IS NULL THEN RAISE EXCEPTION 'timeClock.rateAboutUnknown'; END IF;
      matches := matches||jsonb_build_object(one.id,about);
      named := named OR coalesce((one.field->>'person')::boolean,false); END LOOP;
    -- One person's lines are appended one at a time, so the append sequence is
    -- the order they were accepted in, whatever the host clock did.
    PERFORM pg_advisory_xact_lock(hashtextextended('labour-rate:'||t::text||e::text||(binding->>'blockId')||company::text
      ||(binding->>'workerEntityId')||coalesce(person::text,'work'),0));
    -- Two that are equally close name the same person or both none, so that lock keeps them one after the other.
    tied := north_star_internal.labour_rate_tied(t,e,storage,binding,company,person,day,matches,named);
    IF tied IS NOT NULL THEN RETURN jsonb_build_object('refused','timeClock.rateTied','tied',tied
      ||jsonb_build_object('matches',north_star_internal.labour_rate_shown(t,e,principal,company,storage,binding,tied->'matches'))); END IF;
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

-- The rate each hour was put in the books with, by its entry: [rate, currency]. Presses made before kept none.
ALTER TABLE platform.cost_hours ADD COLUMN rates jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(rates)='object');

-- What each ended hour of a record costs, in the one place both the job's own figure and the books ask.
CREATE FUNCTION north_star_internal.labour_hours_rated(released uuid,of_entity text,of_record uuid,of_work boolean)
RETURNS TABLE(entry uuid,seconds bigint,company uuid,on_day date,rate numeric,currency text,own boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
  it AS MATERIALIZED (SELECT t,e,b.block,north_star_internal.labour_rate_facts(t,e,released,b.block,of_entity,of_record) AS facts FROM at
    CROSS JOIN LATERAL (SELECT north_star_internal.labour_rate_binding(t,e,released,of_entity)->>'blockId' AS block) b WHERE b.block IS NOT NULL),
  -- What stands in the books keeps the rate and the currency it was put there with, whatever was changed since.
  kept AS MATERIALIZED (SELECT b.entry,(k.rates->(b.entry::text)->>0)::numeric AS rate,k.rates->(b.entry::text)->>1 AS currency
    FROM north_star_internal.cost_hours_booked(of_entity,of_record) b JOIN (SELECT DISTINCT ON (x.company_id) x.rates FROM platform.cost_hours x JOIN at ON (x.tenant_id,x.environment_id)=(at.t,at.e)
      WHERE (x.entity_id,x.record_id)=(of_entity,of_record) ORDER BY x.company_id,x.sequence DESC) k ON k.rates ? b.entry::text WHERE b.waiting+b.goods>0),
  hours AS MATERIALIZED (SELECT v.entry_id,v.seconds,v.company_id,v.worker_entity_id,v.worker_record_id,v.work_day,north_star_internal.labour_rate_said(it.t,it.e,v.entry_id) AS said FROM it
    JOIN platform.time_entry_heads h ON (h.tenant_id,h.environment_id,h.entity_id,h.record_id,h.block_id)=(it.t,it.e,of_entity,of_record,it.block)
    JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
    WHERE v.seconds IS NOT NULL AND v.ended_at IS NOT NULL AND v.state<>'void'),
  -- Hours that say the same are asked once.
  asked AS MATERIALIZED (SELECT a.*,r.rate,r.currency,(SELECT l.names_person FROM platform.labour_rate_lines l WHERE (l.tenant_id,l.environment_id,l.line_id)=(it.t,it.e,r.line_id)) AS own
    FROM it CROSS JOIN (SELECT DISTINCT o.company_id,o.worker_entity_id,o.worker_record_id,o.work_day,o.said FROM hours o) a
    CROSS JOIN LATERAL north_star_internal.labour_rate_for_hour(it.t,it.e,it.block,a.company_id,a.worker_entity_id,a.worker_record_id,a.work_day,it.facts||a.said,of_work) r)
  SELECT o.entry_id,o.seconds,o.company_id,o.work_day,coalesce(k.rate,a.rate),coalesce(k.currency,a.currency),k.entry IS NULL AND coalesce(a.own,false) FROM hours o
    LEFT JOIN kept k ON k.entry=o.entry_id
    LEFT JOIN asked a ON (a.company_id,a.worker_entity_id,a.worker_record_id,a.work_day,a.said)=(o.company_id,o.worker_entity_id,o.worker_record_id,o.work_day,o.said) $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_hours_rated(uuid,text,uuid,boolean) FROM PUBLIC;

-- 0406's cost of a record's hours, from there.
CREATE OR REPLACE FUNCTION north_star_internal.labour_cost_for_record(
  r uuid, entity text, record uuid, company uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; withheld jsonb := '{"status":"withheld"}';
  binding jsonb; permission text; block text; booked jsonb; BEGIN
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
  -- MADE-COST-1: hours that wait on an account or are in goods are a cost there; here they are named, in hours alone.
  SELECT jsonb_object_agg(b.entry,b.waiting+b.goods)||jsonb_build_object('waiting',sum(b.waiting),'goods',sum(b.goods)) INTO booked
    FROM north_star_internal.cost_hours_booked(entity,record) b;
  RETURN (
    WITH counted AS (
      SELECT h.entry, greatest(h.seconds-coalesce((booked->>h.entry::text)::numeric,0),0) AS seconds, h.rate, h.currency, h.own
        FROM north_star_internal.labour_hours_rated(r,entity,record,false) h),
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
      -- Where rates are for work too: how many entries count at a person's own rate, which what is made never takes.
      || (SELECT CASE WHEN binding ? 'by' AND count(*)>0 THEN jsonb_build_object('own',count(*)) ELSE '{}' END FROM counted WHERE own AND (booked IS NULL OR seconds > 0))
      || CASE WHEN booked IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('booked',jsonb_build_object('waiting',round((booked->>'waiting')::numeric),'goods',round((booked->>'goods')::numeric))) END); END $$;

-- 0406's hours for the books, from there.
CREATE OR REPLACE FUNCTION north_star_internal.cost_hours_of(released uuid,c uuid,entity text,record uuid,day date)
RETURNS TABLE(entry uuid,seconds bigint,company uuid,rate numeric,currency text,way jsonb,on_day date)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT h.entry,h.seconds,h.company,h.rate,h.currency,north_star_internal.cost_way_on(c,entity,h.on_day),h.on_day
    -- For the books: never a rate that tells what a person costs.
    FROM north_star_internal.labour_hours_rated(released,entity,record,true) h WHERE h.seconds>0 AND h.on_day<=day $$;

-- 0406's list: a value of a linked record only to who may read it.
CREATE OR REPLACE FUNCTION platform.labour_rates_for_record(r uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  binding jsonb; storage jsonb; storage_table text; company uuid; at_now timestamptz; today date; BEGIN
  IF p IS NULL OR r IS NULL OR entity IS NULL OR record IS NULL THEN RETURN NULL; END IF;
  binding := north_star_internal.labour_rate_binding(t,e,r,entity);
  IF binding IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT value->>'physicalTableName' INTO storage_table
    FROM jsonb_array_elements(storage->'entities')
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
      ||CASE WHEN l.matches<>'{}' THEN jsonb_build_object('matches',north_star_internal.labour_rate_shown(t,e,p,company,storage,binding,l.matches)) ELSE '{}' END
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

-- 0406's figures, unchanged but for this: beside the seconds of each hour it counted, the rate it counted
-- them at (told to nobody: cost_told leaves the entries out), and a word where a press of before kept none.
CREATE OR REPLACE FUNCTION north_star_internal.cost_now(released uuid,finish text,c uuid,entity text,record uuid,made uuid[],until_day date) RETURNS jsonb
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
        'entries',coalesce(jsonb_object_agg(h.entry,jsonb_build_array(h.seconds,trim_scale(h.rate),h.currency)) FILTER (WHERE h.company=c AND h.way ? hour_line AND h.currency=cur),'{}'),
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
    -- A press of before kept no rate: its hours count at today's.
    IF EXISTS (SELECT FROM (SELECT x.rates,x.hours FROM platform.cost_hours x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entity_id,x.record_id)=(t,e,c,entity,record)
        ORDER BY x.sequence DESC LIMIT 1) k WHERE k.rates='{}' AND k.hours<>'{}') AND EXISTS (SELECT FROM north_star_internal.cost_hours_booked(entity,record) b WHERE b.waiting+b.goods>0)
      THEN hours:=hours||'{"unkept":true}'; END IF;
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

-- 0406's note of what a press counted, with the rates.
CREATE OR REPLACE FUNCTION north_star_internal.cost_hours_keep(c uuid,entity text,record uuid,press uuid,counted jsonb,plan jsonb,at timestamptz) RETURNS void
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.cost_hours(tenant_id,environment_id,company_id,press_id,entity_id,record_id,line_id,came_minor,hours,rates,recorded_at)
    SELECT north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,press,entity,record,counted->>'line',(l->>'came')::bigint,
        (SELECT jsonb_object_agg(x.key,x.value->0) FROM jsonb_each(counted->'entries') x),(SELECT jsonb_object_agg(x.key,x.value-0) FROM jsonb_each(counted->'entries') x),at
      FROM jsonb_array_elements(plan#>'{told,lines}') l WHERE l->>'kind'='hours' AND counted->>'line' IS NOT NULL AND counted->'entries'<>'{}' $$;
