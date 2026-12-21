-- LABOUR-COST-2 (part 2 of LABOUR-COST-1): pay rates and labour cost on a
-- record that has clocked time. Provisional number (integration renumbers).
--
-- - Rates live in their own dated, append-only lines for a person (the worker
--   record their sign-in is linked to, as on the time entry), per time block
--   and company. They are not a field on the person or on any record. A
--   correction is a new line: the line in force on a work day is the one with
--   the latest effective date on or before it, and among lines of that date
--   the one appended last (its append sequence, never a clock). A line
--   effective later never changes an older entry.
-- - Each ended, non-void entry (head revision) is valued at the rate in force
--   on its work day: seconds x rate / 3600, summed exactly per currency and
--   rounded once to the currency's own decimals (platform.ledger_currencies).
--   An entry with no rate is counted and named, never valued at zero, and a
--   clock still running is counted, never left out in silence. The valued amount is computed per read and never
--   written anywhere.
-- - All or nothing per record: the read answers figures only when the viewer
--   (and, for an AI employee, the person it acts for) holds the block's rate
--   read permission in the company of EVERY entry on the record; otherwise it
--   answers {"status":"withheld"} with no number in it.
-- - The rate read and the add permission come from the compiled release (the
--   Add a pay rate operation's binding), never from a request, and the
--   compiler admits them only when both are given by name only (0216), so no
--   role with all permissions holds them.
-- - The rate list (labour_rates_for_record) answers the lines of the record's
--   company through the same gate, labour_rates_readable, and NULL otherwise.
--   No role is granted the table itself.

CREATE TABLE platform.labour_rate_lines (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, line_id uuid NOT NULL,
  block_id text NOT NULL, entity_id text NOT NULL, company_id uuid NOT NULL,
  worker_entity_id text NOT NULL, worker_record_id uuid NOT NULL,
  effective_from date NOT NULL,
  rate numeric(16,4) NOT NULL CHECK (rate >= 0),
  currency text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  recorded_at timestamptz NOT NULL, recorded_by uuid NOT NULL,
  release_id uuid NOT NULL, request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  -- The order lines were appended in; the writer appends under the person's lock.
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (tenant_id,environment_id,line_id),
  FOREIGN KEY (tenant_id,environment_id,recorded_by) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX labour_rate_lines_in_force ON platform.labour_rate_lines
  (tenant_id,environment_id,block_id,company_id,worker_entity_id,worker_record_id,effective_from,sequence);
ALTER TABLE platform.labour_rate_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.labour_rate_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_labour_rate_lines ON platform.labour_rate_lines USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.labour_rate_lines FROM PUBLIC;
-- Append-only: a line is never rewritten or removed.
CREATE TRIGGER labour_rate_lines_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.labour_rate_lines
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();

-- The rate in force for one person on one day (the valuation's one rule).
CREATE FUNCTION north_star_internal.labour_rate_in_force(
  t uuid,e uuid,block text,company uuid,worker_entity text,worker_record uuid,day date
) RETURNS TABLE(line_id uuid, rate numeric, currency text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.line_id,l.rate,l.currency FROM platform.labour_rate_lines l
   WHERE (l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id,l.worker_record_id)
       = (t,e,block,company,worker_entity,worker_record)
     AND l.effective_from <= day
   ORDER BY l.effective_from DESC, l.sequence DESC LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_in_force(uuid,uuid,text,uuid,text,uuid,date) FROM PUBLIC;

-- Whether the viewer may read rates in a company: the person, and for an AI
-- employee also the human it acts for (time_seconds_for_records' rule).
CREATE FUNCTION north_star_internal.labour_rates_readable(
  t uuid,e uuid,p uuid,company uuid,permission text,entity text
) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT company IS NOT NULL AND north_star_internal.time_holds(t,e,p,company,permission,entity)
    AND (NOT platform.is_ai_employee(t,e,p) OR EXISTS (
      SELECT FROM platform.ai_employee_issuances i
       WHERE (i.tenant_id,i.environment_id,i.issuance_id) =
         (t,e,nullif(current_setting('north_star.ai_issuance_id',true),'')::uuid)
         AND platform.ai_employee_may_act(i.issuance_id,i.human_id,company)
         AND north_star_internal.time_holds(t,e,i.human_id,company,permission,entity))) $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rates_readable(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC;

-- The active Add a pay rate of a record type in the pinned release: its block,
-- its rate read permission and its person type. Never from a request.
CREATE FUNCTION north_star_internal.labour_rate_binding(t uuid,e uuid,r uuid,entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT value->'timeClock' FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'lifecycle'='active' AND value->'effect'->'capability'->>'targetId'='northstar.time:capability.entries'
      AND value->'timeClock'->>'bindingVersion'='time.entry/v1' AND value->'timeClock'->>'operation'='setRate'
      AND value->'timeClock'->>'entityId'=entity LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_binding(uuid,uuid,uuid,text) FROM PUBLIC;

-- The labour of one record. The block and its rate read permission are read
-- from the pinned release's Add a pay rate, never from a request: NULL when
-- the record type has none. It never raises for a viewer, so a page never
-- fails on it.
CREATE FUNCTION north_star_internal.labour_cost_for_record(
  r uuid, entity text, record uuid, company uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; withheld jsonb := '{"status":"withheld"}';
  binding jsonb; permission text; block text; BEGIN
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
  RETURN (
    WITH counted AS (
      SELECT v.entry_id, v.seconds, v.company_id, rate.rate, rate.currency
        FROM platform.time_entry_heads h
        JOIN platform.time_entry_revisions v
          ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
        LEFT JOIN LATERAL north_star_internal.labour_rate_in_force(
          t,e,block,v.company_id,v.worker_entity_id,v.worker_record_id,v.work_day) rate ON true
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
REVOKE ALL ON FUNCTION north_star_internal.labour_cost_for_record(uuid,text,uuid,uuid) FROM PUBLIC;
-- Read inside the record read, as ledger_record_pl is (module runtime role).
GRANT EXECUTE ON FUNCTION north_star_internal.labour_cost_for_record(uuid,text,uuid,uuid) TO north_star_module_runtime;

-- The rate list a holder opens on a record page: every line of the record's
-- company and block. NULL (the page shows nothing) when the type has no pay
-- rates, the record is not there, or the viewer may not read the record or
-- may not read rates in its company: the gate labour itself goes through. The
-- company is read from the record, never from a request. The person is named
-- by their linked sign-in; NULL when there never was one (the page then reads
-- the name under the viewer's own permissions).
CREATE FUNCTION platform.labour_rates_for_record(r uuid, entity text, record uuid) RETURNS jsonb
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
      'rate',to_char(l.rate,'FM999999999990.00##'),'currency',l.currency,'addedBy',a.display_name,
      'state',CASE WHEN l.sequence < last_of_day.sequence THEN 'corrected' WHEN l.effective_from > today THEN 'later'
        WHEN l.line_id = now_in_force.line_id THEN 'inForce' ELSE 'earlier' END)
      ORDER BY named.display_name,l.worker_record_id,l.effective_from DESC,l.sequence DESC)
    FROM platform.labour_rate_lines l
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(l.tenant_id,l.environment_id,l.recorded_by)
    CROSS JOIN LATERAL (SELECT max(s.sequence) AS sequence FROM platform.labour_rate_lines s
      WHERE (s.tenant_id,s.environment_id,s.block_id,s.company_id,s.worker_entity_id,s.worker_record_id,s.effective_from)
          = (l.tenant_id,l.environment_id,l.block_id,l.company_id,l.worker_entity_id,l.worker_record_id,l.effective_from)) last_of_day
    LEFT JOIN LATERAL north_star_internal.labour_rate_in_force(
      t,e,l.block_id,l.company_id,l.worker_entity_id,l.worker_record_id,today) now_in_force ON true
    LEFT JOIN LATERAL (SELECT s.display_name FROM platform.staff_record_links k
      JOIN platform.staff_accounts s USING (tenant_id,environment_id,principal_id)
      WHERE (k.tenant_id,k.environment_id,k.entity_id,k.record_id)=(t,e,l.worker_entity_id,l.worker_record_id)
      ORDER BY k.link_id DESC LIMIT 1) named ON true
    WHERE (l.tenant_id,l.environment_id,l.block_id)=(t,e,binding->>'blockId')
      AND l.company_id = company),'[]'::jsonb); END $$;
REVOKE ALL ON FUNCTION platform.labour_rates_for_record(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.labour_rates_for_record(uuid,text,uuid) TO north_star_runtime;

-- The trust rows and receipt of one added line (time_evidence's shape). The
-- event and change document name the line and its date only, never the rate.
CREATE FUNCTION north_star_internal.labour_rate_evidence(
  t uuid,e uuid,r uuid,actor jsonb,action text,key uuid,input jsonb,receipt uuid,
  line uuid,at_time timestamptz,event_payload jsonb,result jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE release_hash text; principal uuid := (actor->'executionPrincipal'->>'principalId')::uuid;
  change_id uuid := gen_random_uuid(); event_id uuid := gen_random_uuid(); outbox_id uuid := gen_random_uuid();
  classified jsonb; receipt_result jsonb; BEGIN
  SELECT content_hash INTO STRICT release_hash FROM platform.tenant_releases WHERE (tenant_id,environment_id,release_id)=(t,e,r);
  SELECT jsonb_object_agg(k,jsonb_build_object('classification','INTERNAL','representation','VALUE','value',v))
    INTO classified FROM jsonb_each(event_payload) fields(k,v);
  INSERT INTO platform.trust_action_invocations
    (tenant_id,environment_id,invocation_id,invocation_version,causation_id,request_id,action_id,channel,outcome,correlation_id,release_id,
     release_content_hash,execution_principal_kind,execution_principal_id,subject_principal_kind,subject_principal_id,
     initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,
     delegated_to_principal_kind,delegated_to_principal_id,policy_evidence_version,policy_decision,
     policy_version,policy_evaluator_version,policy_inputs,metadata,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES (t,e,receipt,'northstar.action-invocation/v1',(actor->>'cause')::uuid,(actor->>'requestId')::uuid,action,actor->>'channel','SUCCEEDED',key,r,
     release_hash,actor->'executionPrincipal'->>'kind',principal,actor->'subject'->>'kind',(actor->'subject'->>'principalId')::uuid,
     (actor->>'initiatingHumanId')::uuid,(actor->>'approvingHumanId')::uuid,(actor->'delegation'->>'delegationId')::uuid,
     actor->'delegation'->'delegatingPrincipal'->>'kind',(actor->'delegation'->'delegatingPrincipal'->>'principalId')::uuid,
     actor->'delegation'->'delegatedTo'->>'kind',(actor->'delegation'->'delegatedTo'->>'principalId')::uuid,
     'northstar.policy-decision-evidence/v1','ALLOW',actor->>'policyVersion','northstar.time/v1','{}','{}',change_id,event_id,outbox_id,at_time);
  INSERT INTO platform.trust_business_change_documents
    (tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,correlation_id,
     release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
     subject_principal_kind,subject_principal_id,initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,
     delegating_principal_id,delegated_to_principal_kind,delegated_to_principal_id,domain_event_id,outbox_id,recorded_at)
    SELECT t,e,change_id,'northstar.business-change-document/v1',receipt,i.request_id,action,key,r,release_hash,
     'northstar.time:entity.rate_line',line,1,
     jsonb_build_array(jsonb_build_object('fieldId','northstar.time:field.effective_from',
       'oldState',jsonb_build_object('state','ABSENT'),'classification','INTERNAL',
       'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',event_payload->'effectiveFrom'))),
     i.execution_principal_kind,i.execution_principal_id,i.subject_principal_kind,
     i.subject_principal_id,i.initiating_human_id,i.approving_human_id,i.delegation_id,i.delegating_principal_kind,
     i.delegating_principal_id,i.delegated_to_principal_kind,i.delegated_to_principal_id,i.domain_event_id,i.outbox_id,at_time
      FROM platform.trust_action_invocations i WHERE i.tenant_id=t AND i.environment_id=e AND i.invocation_id=receipt;
  INSERT INTO platform.trust_domain_events
    (tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES (t,e,event_id,'northstar.trust-domain-event/v1',receipt,change_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'time.rateLineAdded','time.rateLineAdded/v1',classified,outbox_id,at_time);
  INSERT INTO platform.trust_outbox
    (tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES (t,e,outbox_id,'northstar.trust-outbox/v1',receipt,change_id,event_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'time.rateLineAdded','time.rateLineAdded/v1','time/rate/'||key,at_time);
  receipt_result := result || jsonb_build_object('invocationId',receipt,'changeDocumentId',change_id,'domainEventId',event_id,'outboxId',outbox_id);
  -- The request key's receipts keep a digest of the input WITHOUT the rate (a
  -- digest of few possible rates could be worked back); the writer compares a
  -- retry's rate with the stored line.
  INSERT INTO platform.time_receipts VALUES (t,e,key,principal,action,
    jsonb_build_object('digest',encode(sha256(convert_to((input-'rate')::text,'UTF8')),'hex')),r,receipt,receipt_result);
  INSERT INTO platform.semantic_operation_receipts
    (tenant_id,environment_id,principal_id,release_id,release_content_hash,action_id,idempotency_key,input_digest,mutation_result,
     invocation_id,correlation_id,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES (t,e,principal,r,release_hash,action,key,encode(sha256(convert_to((input-'rate')::text,'UTF8')),'hex'),receipt_result,
      receipt,key,change_id,event_id,outbox_id,at_time);
  RETURN receipt_result; END $$;
REVOKE ALL ON FUNCTION north_star_internal.labour_rate_evidence(uuid,uuid,uuid,jsonb,text,uuid,jsonb,uuid,uuid,timestamptz,jsonb,jsonb) FROM PUBLIC;

-- THE rate writer: time_apply's order (principal and request, the release
-- pointer at the fence, the operation from the pinned catalog, the closed
-- input, the request-key lock, the record's company, the policy epoch and the
-- permissions, then the receipt lookup, then the line).
CREATE FUNCTION platform.labour_rate_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; storage jsonb; spec jsonb; worker_spec jsonb; record_key uuid; company uuid; present boolean;
  worker_present boolean; prior platform.time_receipts; at_now timestamptz; line uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid(); day date; amount numeric; BEGIN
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
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(ARRAY['recordId','workerRecordId','effectiveFrom','rate','currency']))
      OR jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string'
      OR jsonb_typeof(input->'workerRecordId') IS DISTINCT FROM 'string'
      THEN RAISE EXCEPTION 'timeClock.rateRefused'; END IF;
    -- Each mistyped value is refused under its own code, never echoed.
    IF coalesce(input->>'effectiveFrom','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'timeClock.rateDateRefused'; END IF;
    BEGIN day := (input->>'effectiveFrom')::date;
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'timeClock.rateDateRefused'; END;
    IF coalesce(input->>'rate','') !~ '^[0-9]{1,12}([.][0-9]{1,4})?$' THEN RAISE EXCEPTION 'timeClock.rateAmountRefused'; END IF;
    amount := (input->>'rate')::numeric;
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
    EXECUTE format('SELECT true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      worker_spec->>'physicalTableName') INTO worker_present USING t,e,(input->>'workerRecordId')::uuid;
    IF worker_present IS DISTINCT FROM true THEN RAISE EXCEPTION 'timeClock.ratePersonUnknown'; END IF;
    -- One person's lines are appended one at a time, so the append sequence is
    -- the order they were accepted in, whatever the host clock did.
    PERFORM pg_advisory_xact_lock(hashtextextended('labour-rate:'||t::text||e::text||(binding->>'blockId')||company::text
      ||(binding->>'workerEntityId')||(input->>'workerRecordId')::uuid::text,0));
    at_now := date_trunc('microseconds',north_star_internal.time_now());
    INSERT INTO platform.labour_rate_lines VALUES (t,e,line,binding->>'blockId',binding->>'entityId',company,
      binding->>'workerEntityId',(input->>'workerRecordId')::uuid,day,amount,input->>'currency',at_now,principal,r,key,receipt);
    RETURN north_star_internal.labour_rate_evidence(t,e,r,actor,action,key,input,receipt,line,at_now,
      jsonb_build_object('operation','setRate','lineId',line,'effectiveFrom',input->>'effectiveFrom'),
      jsonb_build_object('lineId',line,'effectiveFrom',input->>'effectiveFrom'));
  EXCEPTION
    WHEN raise_exception THEN IF SQLERRM LIKE 'timeClock.%' THEN
      IF SQLERRM = 'timeClock.historyImmutable' THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation OR datetime_field_overflow OR numeric_value_out_of_range
  THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION platform.labour_rate_apply(uuid,bigint,text,uuid,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.labour_rate_apply(uuid,bigint,text,uuid,jsonb,jsonb) TO north_star_runtime;
