-- OPEN-ITEM-TARGET-LEGS-1 (contract: OPEN-ITEM-TARGET-CONTRACT-1, `openItem.issueApply/v2`).
-- A target type's own issue becomes one person-confirmed operation that issues
-- the target and applies one named, already posted source to it for the
-- target's whole positive total, in the same transaction. The migration names
-- no record type; every table and column comes from the released storage plan.
--
-- Changes, each the minimum; every v1 and ordinary binding reads as before:
-- 1. open_item_post_binding (0153): a v2 operation's issue leg resolves to its
--    nested `openItem.issue/v2` binding and its apply leg to its apply binding,
--    so the existing issue/v2 body posts the target unchanged and the 0155
--    apply arm of open_item_verify_post checks both ends posted.
-- 2. open_item_post_preview (0094): a v2 operation previews its nested issue,
--    so the confirmed postingDigest exists. One CASE; nothing else changes.
-- 3. open_item_consume_leg (0153): moved, body unchanged, to
--    north_star_internal.open_item_consume_leg_v1; the platform name resolves
--    the operation in the request's scope (refusing as v1 does when it cannot)
--    and dispatches on its binding version. A v2 leg is consumed only against
--    its lead's confirmed application, and holds the source as it stands then
--    (open_item_target_sources): lock position 0, before any item is locked or
--    written, read without a lock, so the lock order is unchanged.
-- 4. open_item_verify_legs (0153): moved, body unchanged, to
--    north_star_internal.open_item_verify_legs_v1; the old name runs it and then
--    the v2 check (open_item_verify_target), resolved against the grant's own
--    stored scope and refusing when that operation cannot be read. A v2 grant
--    commits only with the other leg; the target's posted entry, whose control
--    amount is the confirmed total; the one confirmed application of exactly
--    that total; and the held source moved by exactly that amount once, its
--    total unchanged, from the balance it held (for a carried-in source, its
--    outstanding, not its original gross).
-- 5. open_item_grant_receipt (0076): every identity check stays; only the
--    apply leg of a v2 invocation is matched to the change document of the
--    target its paired issue grant confirmed (the invocation's one document).
--    An unreadable operation leaves the 0076 rule, which can only refuse.
-- The deferred triggers (0076, 0083) and open_item_verify_post (0155) are
-- unchanged. No grant to a new role; the moved bodies lose their runtime grant.

-- 1. A combined operation's legs resolve as their own capabilities' bindings.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_binding(released uuid, operation text, capability text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; BEGIN
  SELECT CASE WHEN op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v1'
        AND op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v2' THEN op->'openItem'
      WHEN capability = 'northstar.openitem:capability.open_item_issue' THEN op#>'{openItem,issue}'
      WHEN capability = 'northstar.openitem:capability.open_item_apply' THEN op#>'{openItem,apply}' END
    INTO STRICT binding FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'operationId' = operation AND op->>'lifecycle' = 'active'
      AND (op#>>'{effect,capability,targetId}' = capability
        OR (op#>>'{openItem,bindingVersion}' IN ('openItem.issueApply/v1','openItem.issueApply/v2')
          AND capability = 'northstar.openitem:capability.open_item_apply'))
      AND op->>'confirmation' = 'humanRequired';
  IF binding IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  RETURN binding; END $$;

-- 2. The preview of a v2 operation is its nested issue's (0094 otherwise).
CREATE OR REPLACE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := CASE WHEN op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN op#>'{openItem,issue}'
    ELSE op->'openItem' END; tax := binding->'tax';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'),item_id,company);
  -- First use provisions the period and map together; an existing period never repairs a missing map.
  IF NOT EXISTS (SELECT FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company)) THEN
    PERFORM north_star_internal.ledger_provision_company(company); END IF;
  IF tax IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF (binding#>>'{item,scale}')::int <> minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',component,'scope','line','lineId',l->>'lineId','reason',l->>'reason')),'[]')
      INTO exemptions FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
      regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component<>'';
    SELECT north_star_internal.tax_compute_document(company,tax->>'direction',tax->>'effect',facts->>'currency',(facts->>'taxPoint')::date,
      (facts->>'day')::date,(binding#>>'{item,scale}')::int,
      (SELECT jsonb_agg(jsonb_build_object('lineId',l->>'lineId','code',l->>'code','base',l->>'base')) FROM jsonb_array_elements(facts->'lines') l),
      exemptions) INTO assessment;
    IF binding#>>'{item,direction}'='payable' THEN
      facts := facts || jsonb_build_object('allocations',north_star_internal.tax_allocate_input(assessment)->'parts'); END IF; END IF;
  RETURN north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]')); END $$;

-- The sorted keys of a JSON object; NULL for anything else.
CREATE FUNCTION north_star_internal.open_item_target_keys(value jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(value) = 'object' THEN
    ARRAY(SELECT k FROM jsonb_object_keys(value) k ORDER BY k COLLATE "C") END $$;

-- The v2 shape both legs must have, as one predicate: the lead (issue) names
-- its target and the confirmed application {applicationId, source,
-- sourceRevision}; the leg (apply) is that source at that revision with one
-- line applying that application to that target for a positive amount.
CREATE FUNCTION north_star_internal.open_item_target_shape(lead_input jsonb, leg_input jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH x AS (SELECT lead_input#>'{arguments,application}' AS app, leg_input#>'{arguments,lines,0}' AS line,
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'::text AS id_shape)
  SELECT coalesce(
    north_star_internal.open_item_target_keys(app) = ARRAY['applicationId','source','sourceRevision']
    AND jsonb_typeof(app->'applicationId') = 'string' AND app->>'applicationId' ~ id_shape
    AND jsonb_typeof(app->'source') = 'string' AND app->>'source' ~ id_shape
    AND jsonb_typeof(app->'sourceRevision') = 'number' AND app->>'sourceRevision' ~ '^[1-9][0-9]{0,17}$'
    AND lead_input->>'recordId' ~ id_shape AND lower(app->>'source') <> lower(lead_input->>'recordId')
    AND jsonb_typeof(leg_input->'recordId') = 'string' AND leg_input->>'recordId' = app->>'source'
    AND leg_input->'expectedRevision' = app->'sourceRevision'
    AND north_star_internal.open_item_target_keys(leg_input->'arguments') = ARRAY['lines']
    AND jsonb_typeof(leg_input#>'{arguments,lines}') = 'array' AND jsonb_array_length(leg_input#>'{arguments,lines}') = 1
    AND north_star_internal.open_item_target_keys(line) = ARRAY['amount','applicationId','target']
    AND line->'applicationId' = app->'applicationId' AND line->'target' = lead_input->'recordId'
    AND CASE WHEN line->>'amount' ~ '^[0-9]{1,30}(\.[0-9]{1,18})?$' THEN (line->>'amount')::numeric > 0 ELSE false END
    AND jsonb_typeof(line->'amount') IN ('string','number'), false) FROM x $$;

-- One release projection in an explicit scope (0079 reads the trusted scope):
-- the checks at commit read the grant's own stored scope. NULL when absent.
CREATE FUNCTION north_star_internal.open_item_target_projection(tenant uuid, environment uuid, released uuid, family text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb
  FROM platform.tenant_release_projection_links projection
  JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
  JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
    AND blob.artifact_kind = 'projectionChunk'
  WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = (tenant, environment, released)
    AND projection.projection_family_id = family
$$;

-- One operation of a release in an explicit scope; NULL when the release, its
-- catalog or the operation is absent. Callers refuse on NULL, never dispatch.
CREATE FUNCTION north_star_internal.open_item_target_operation(tenant uuid, environment uuid, released uuid, operation text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT o FROM jsonb_array_elements(north_star_internal.open_item_target_projection(tenant, environment, released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o
  WHERE o->>'operationId' = operation
$$;

-- One record as stored, with whether this transaction wrote it; NULL when it is
-- absent, archived or in another company.
CREATE FUNCTION north_star_internal.open_item_target_row(header jsonb, tenant uuid, environment uuid, company uuid, record uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE cells jsonb; BEGIN
  EXECUTE format('SELECT to_jsonb(h) || jsonb_build_object(''currentWrite'', h.xmin = pg_current_xact_id()::xid)
    FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.record_id,h.%I)=($1,$2,$3,$4) AND h.archived_at IS NULL',
    header->>'physicalTableName', header#>>'{legalEntity,column}') INTO cells USING tenant, environment, record, company;
  RETURN cells; END $$;

-- An item's live application lines across its whole ledger (every application
-- type naming it at that end): their sum, count and an ordered digest of
-- each type's prior live rows. Only the exact newly confirmed row is excluded
-- from that digest, never from the sum or count. Hash the full stored row so
-- a reallocation of an old line cannot hide behind unchanged totals.
CREATE FUNCTION north_star_internal.open_item_target_ledger(storage jsonb, ledger jsonb, tenant uuid, environment uuid,
  company uuid, record uuid, omit_type text, omit_id uuid, OUT amount numeric, OUT lines bigint, OUT allocation_hash bytea)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE l jsonb; entity jsonb; link text; part numeric; n bigint; fingerprint bytea; BEGIN
  amount := 0; lines := 0; allocation_hash := sha256(''::bytea);
  FOR l IN SELECT value FROM jsonb_array_elements(coalesce(ledger,'[]'::jsonb)) LOOP
    SELECT h INTO STRICT entity FROM jsonb_array_elements(storage->'entities') h
      WHERE h->>'entityId' = l->>'entityId' AND h ? 'legalEntity';
    SELECT r#>>'{relationColumn,physicalName}' INTO STRICT link FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = l->>'relationId' AND r->>'sourceEntityId' = l->>'entityId';
    EXECUTE format('SELECT coalesce(sum(a.%I::numeric),0), count(*),
      sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(to_jsonb(a)::text,''UTF8'')),''hex''),'''' ORDER BY a.record_id)
        FILTER (WHERE ($5::text,a.record_id) IS DISTINCT FROM ($6::text,$7::uuid)),''''),''UTF8''))
      FROM north_star_module.%I a
      WHERE (a.tenant_id,a.environment_id,a.%I,a.%I)=($1,$2,$3,$4) AND a.archived_at IS NULL',
      north_star_internal.ledger_bound_column(entity, l->>'amountFieldId'), entity->>'physicalTableName',
      entity#>>'{legalEntity,column}', link) INTO part, n, fingerprint USING tenant, environment, company, record,
        l->>'entityId', omit_type, omit_id;
    allocation_hash := sha256(allocation_hash || fingerprint);
    amount := amount + part; lines := lines + n; END LOOP; END $$;

-- The counterparty column of an item end (its own relation), as the executor reads it.
CREATE FUNCTION north_star_internal.open_item_target_party(storage jsonb, item jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
  WHERE r->>'relationId' = item->>'counterpartyRelationId' AND r->>'sourceEntityId' = item->>'entityId'
$$;

-- The source of a v2 apply leg as it stood when the leg was consumed (lock
-- position 0, before any write of this transaction), one row per leg grant.
-- Written only by open_item_consume_leg; no role reads or writes it directly;
-- it never changes. A table, because no existing record keeps the source's
-- before-image: the invocation's one change document is the target's.
CREATE TABLE platform.open_item_target_sources (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  grant_id uuid NOT NULL,
  consumed_xact xid8 NOT NULL,
  company_id uuid NOT NULL,
  entity_id text NOT NULL,
  record_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision >= 1),
  total numeric NOT NULL CHECK (total > 0),
  applied numeric NOT NULL CHECK (applied >= 0),
  balance numeric NOT NULL CHECK (balance > 0),
  state text NOT NULL,
  currency_code text NOT NULL,
  counterparty text NOT NULL,
  ledger_amount numeric NOT NULL,
  ledger_lines bigint NOT NULL,
  allocation_hash bytea NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, grant_id),
  FOREIGN KEY (tenant_id, environment_id, grant_id) REFERENCES platform.open_item_approval_grants (tenant_id, environment_id, grant_id)
);
ALTER TABLE platform.open_item_target_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_target_sources FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_target_sources FROM PUBLIC, north_star_runtime, north_star_module_runtime;
CREATE FUNCTION north_star_internal.open_item_target_source_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'openItemPost.targetSourceImmutable'; END $$;
CREATE TRIGGER open_item_target_sources_immutable BEFORE UPDATE OR DELETE ON platform.open_item_target_sources
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_target_source_immutable();
CREATE TRIGGER open_item_target_sources_no_truncate BEFORE TRUNCATE ON platform.open_item_target_sources
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_target_source_immutable();

-- Hold the source a v2 leg names, before anything moves it: posted (its issue
-- or carry-in) before this transaction and not void, live at the confirmed
-- revision, with an available balance that covers the confirmed amount. The
-- balance is what it still holds (a carried-in item's outstanding), never its
-- original gross. Read without a lock: the executor locks it later in its own
-- order, and the commit check requires exactly one write since this read.
CREATE FUNCTION north_star_internal.open_item_target_hold(g platform.open_item_approval_grants,
  lead platform.open_item_approval_grants, op jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE apply jsonb := op#>'{openItem,apply}'; app jsonb := lead.input#>'{arguments,application}';
  amount numeric := (g.input#>>'{arguments,lines,0,amount}')::numeric; source_id uuid := (app->>'source')::uuid;
  storage jsonb; header jsonb; cells jsonb; credit platform.open_item_post_dispositions; party text;
  total numeric; applied numeric; balance numeric; state text; held record; minor smallint; posted numeric;
  carried platform.open_item_carry_ins; application_table text; occupied boolean; BEGIN
  storage := north_star_internal.open_item_target_projection(g.tenant_id, g.environment_id, g.release_id,
    'northstar.compiler:projection-family.storage-target');
  IF storage IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  -- Reject any occupied identity, even archived or belonging to another company.
  SELECT h->>'physicalTableName' INTO STRICT application_table FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{application,entityId}' AND h ? 'legalEntity';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id)=($1,$2,$3))',
    application_table) INTO occupied USING g.tenant_id, g.environment_id, (app->>'applicationId')::uuid;
  IF occupied THEN RAISE EXCEPTION 'openItemPost.applicationAlreadyExists'; END IF;
  SELECT d.* INTO credit FROM platform.open_item_post_dispositions d
    JOIN platform.open_item_approval_grants a USING (tenant_id, environment_id, grant_id)
    WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (g.tenant_id, g.environment_id, apply#>>'{source,entityId}', source_id)
      AND d.reason_code IN ('openItem.issue','openItem.carryIn') AND d.entry_id IS NOT NULL AND d.not_posted IS NULL
      AND a.consumed_xact IS DISTINCT FROM pg_current_xact_id()
    ORDER BY d.reason_code LIMIT 1;
  IF NOT FOUND OR EXISTS (SELECT FROM platform.open_item_post_dispositions d
       WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) =
             (g.tenant_id, g.environment_id, apply#>>'{source,entityId}', source_id, 'openItem.void')) THEN
    RAISE EXCEPTION 'openItemPost.sourceUnavailable'; END IF;
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{source,entityId}' AND h ? 'legalEntity';
  cells := north_star_internal.open_item_target_row(header, g.tenant_id, g.environment_id, credit.company_id, source_id);
  party := cells->>north_star_internal.open_item_target_party(storage, apply->'source');
  total := (cells->>north_star_internal.ledger_bound_column(header, apply#>>'{source,totalFieldId}'))::numeric;
  applied := (cells->>north_star_internal.ledger_bound_column(header, apply#>>'{source,appliedFieldId}'))::numeric;
  balance := (cells->>north_star_internal.ledger_bound_column(header, apply#>>'{source,balanceFieldId}'))::numeric;
  state := cells->>north_star_internal.ledger_bound_column(header, apply#>>'{source,stateFieldId}');
  IF cells IS NULL OR (cells->>'currentWrite')::boolean IS NOT FALSE
     OR (cells->>'revision')::bigint IS DISTINCT FROM (app->>'sourceRevision')::bigint
     OR state IS NULL OR state NOT IN (apply#>>'{source,states,open}', apply#>>'{source,states,partiallySettled}')
     OR cells->>north_star_internal.ledger_bound_column(header, apply#>>'{source,currencyFieldId}') IS DISTINCT FROM credit.currency_code
     OR party IS NULL THEN
    RAISE EXCEPTION 'openItemPost.sourceChanged'; END IF;
  IF total IS NULL OR applied IS NULL OR balance IS NULL OR total <= 0 OR applied < 0 OR balance <= 0
     OR balance > total OR amount IS NULL OR amount > balance THEN
    RAISE EXCEPTION 'openItemPost.creditUnavailable'; END IF;
  -- The stored figures are not taken on their own word. Applied is the source's
  -- live ledger and balance is total less applied. An issued source's total is
  -- the control amount its own entry posted. A carried-in source's balance is at
  -- most the outstanding its carry-in entry posted (never its original gross);
  -- a created carry-in's total is exactly that outstanding.
  SELECT * INTO held FROM north_star_internal.open_item_target_ledger(storage, apply->'sourceLedger',
    g.tenant_id, g.environment_id, credit.company_id, source_id, NULL, NULL);
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = credit.currency_code;
  SELECT sum(l.amount) INTO posted FROM platform.ledger_lines l
    JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    WHERE (l.tenant_id, l.environment_id, l.entry_id) = (g.tenant_id, g.environment_id, credit.entry_id)
      AND (x.record_id, x.source_type_id) = (source_id, apply#>>'{source,entityId}')
      AND l.role_id = CASE apply#>>'{source,direction}' WHEN 'payable' THEN 'northstar.ledger:role.payable'
                                                       WHEN 'receivable' THEN 'northstar.ledger:role.receivable' END;
  IF minor IS NULL OR posted IS NULL OR held.amount IS DISTINCT FROM applied OR balance IS DISTINCT FROM total - applied THEN
    RAISE EXCEPTION 'openItemPost.creditUnavailable'; END IF;
  IF credit.reason_code = 'openItem.issue' THEN
    IF posted IS DISTINCT FROM total * power(10::numeric, minor) THEN
      RAISE EXCEPTION 'openItemPost.creditUnavailable'; END IF;
  ELSE
    SELECT * INTO carried FROM platform.open_item_carry_ins c
      WHERE (c.tenant_id, c.environment_id, c.entity_id, c.record_id) = (g.tenant_id, g.environment_id, apply#>>'{source,entityId}', source_id);
    IF NOT FOUND OR carried.released_at IS NOT NULL OR carried.entry_id IS DISTINCT FROM credit.entry_id
       OR (carried.company_id, carried.currency_code) IS DISTINCT FROM (credit.company_id, credit.currency_code)
       OR posted IS DISTINCT FROM carried.outstanding::numeric
       OR balance * power(10::numeric, minor) > carried.outstanding
       OR (carried.mode = 'create' AND total * power(10::numeric, minor) IS DISTINCT FROM carried.outstanding::numeric) THEN
      RAISE EXCEPTION 'openItemPost.creditUnavailable'; END IF; END IF;
  INSERT INTO platform.open_item_target_sources (tenant_id, environment_id, grant_id, consumed_xact, company_id,
      entity_id, record_id, revision, total, applied, balance, state, currency_code, counterparty, ledger_amount, ledger_lines, allocation_hash)
    VALUES (g.tenant_id, g.environment_id, g.grant_id, pg_current_xact_id(), credit.company_id, apply#>>'{source,entityId}',
      source_id, (cells->>'revision')::bigint, total, applied, balance, state, credit.currency_code, party, held.amount, held.lines, held.allocation_hash); END $$;

-- 3. The apply leg's consumption. The operation is resolved in the request's
-- scope first; when it cannot be read the leg refuses as v1 does. v1 (and any
-- other binding) then runs the 0153 body unchanged; a v2 leg is consumed only
-- as its lead's confirmed application, and holds its source.
ALTER FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) SET SCHEMA north_star_internal;
ALTER FUNCTION north_star_internal.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) RENAME TO open_item_consume_leg_v1;
REVOKE ALL ON FUNCTION north_star_internal.open_item_consume_leg_v1(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
CREATE FUNCTION platform.open_item_consume_leg(leg_key uuid, lead_key uuid, capability text, released uuid,
  expected_fence bigint, operation text, request_key uuid, input jsonb, channel text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; lead platform.open_item_approval_grants; op jsonb;
  tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id(); BEGIN
  op := north_star_internal.open_item_target_operation(tenant, environment, released, operation);
  IF op IS NULL THEN RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v2' THEN
    PERFORM north_star_internal.open_item_consume_leg_v1(leg_key,lead_key,capability,released,expected_fence,operation,
      request_key,input,channel);
    RETURN; END IF;
  SELECT * INTO lead FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, lead_key);
  IF NOT FOUND OR lead.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR lead.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR capability IS DISTINCT FROM 'northstar.openitem:capability.open_item_apply'
     OR (lead.release_id, lead.fence, lead.operation_id, lead.request_key, lead.channel)
        IS DISTINCT FROM (released, expected_fence, operation, request_key, channel)
     OR NOT north_star_internal.open_item_target_shape(lead.input, input) THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, leg_key) FOR UPDATE;
  IF NOT FOUND
     OR g.capability_id IS DISTINCT FROM capability
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
     OR (g.principal_id, g.human_id, g.release_id, g.fence, g.operation_id, g.request_key, g.channel)
        IS DISTINCT FROM (lead.principal_id, lead.human_id, released, expected_fence, operation, request_key, channel)
     OR g.input IS DISTINCT FROM input THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF g.consumed_at IS NOT NULL THEN RAISE EXCEPTION 'openItem.approvalSpent'; END IF;
  IF g.attested_at < clock_timestamp() - interval '15 minutes' THEN RAISE EXCEPTION 'openItem.approvalExpired'; END IF;
  PERFORM north_star_internal.open_item_target_hold(g, lead, op);
  UPDATE platform.open_item_approval_grants a
     SET consumed_at = clock_timestamp(), invocation_id = lead.invocation_id, consumed_xact = pg_current_xact_id()
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (g.tenant_id, g.environment_id, g.grant_id); END $$;
REVOKE ALL ON FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text) TO north_star_runtime;

-- 4. At commit, for either leg of a target issue (v2), resolved against the
-- grant's own stored scope (an issue or apply grant whose operation cannot be
-- read there refuses): exactly one issue grant and one apply grant of this
-- invocation, consumed together in this transaction; the target posted a real
-- entry under the issue grant whose control amount is the confirmed total;
-- the one confirmed live application is exactly that total; and the held
-- source moved by exactly that amount, once, its total unchanged.
CREATE FUNCTION north_star_internal.open_item_verify_target(g platform.open_item_approval_grants) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE op jsonb; item jsonb; apply jsonb; storage jsonb; app jsonb; line jsonb; n integer;
  issue platform.open_item_approval_grants; leg platform.open_item_approval_grants;
  issued platform.open_item_post_dispositions; held platform.open_item_target_sources;
  target_id uuid; source_id uuid; target_header jsonb; source_header jsonb; application jsonb;
  target_row jsonb; source_row jsonb; total numeric; amount numeric; balance numeric; posted numeric; minor smallint;
  target_ledger record; source_ledger record; live integer; BEGIN
  IF g.capability_id NOT IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_apply') THEN
    RETURN; END IF;
  op := north_star_internal.open_item_target_operation(g.tenant_id, g.environment_id, g.release_id, g.operation_id);
  IF op IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  IF op#>>'{openItem,bindingVersion}' IS DISTINCT FROM 'openItem.issueApply/v2' THEN RETURN; END IF;
  -- The two legs, each exactly once, consumed together in this transaction.
  SELECT count(*) INTO n FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id) = (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id);
  SELECT * INTO issue FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.capability_id) =
          (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id, 'northstar.openitem:capability.open_item_issue');
  SELECT * INTO leg FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.capability_id) =
          (g.tenant_id, g.environment_id, g.invocation_id, g.operation_id, 'northstar.openitem:capability.open_item_apply');
  IF n <> 2 OR issue.grant_id IS NULL OR leg.grant_id IS NULL
     OR issue.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR leg.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR (issue.principal_id, issue.human_id, issue.release_id, issue.fence, issue.request_key, issue.channel)
        IS DISTINCT FROM (leg.principal_id, leg.human_id, leg.release_id, leg.fence, leg.request_key, leg.channel)
     OR NOT north_star_internal.open_item_target_shape(issue.input, leg.input) THEN
    RAISE EXCEPTION 'openItemPost.targetLegMissing'; END IF;
  item := op#>'{openItem,issue,item}'; apply := op#>'{openItem,apply}';
  app := issue.input#>'{arguments,application}'; line := leg.input#>'{arguments,lines,0}';
  target_id := (issue.input->>'recordId')::uuid; source_id := (app->>'source')::uuid;
  amount := (line->>'amount')::numeric;
  IF op#>>'{openItem,issue,bindingVersion}' IS DISTINCT FROM 'openItem.issue/v2'
     OR apply->>'bindingVersion' IS DISTINCT FROM 'openItem.apply/v1'
     OR item->>'entityId' IS DISTINCT FROM apply#>>'{target,entityId}'
     OR apply#>>'{source,direction}' IS DISTINCT FROM apply#>>'{target,direction}' THEN
    RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  -- The source as the leg held it, before anything in this transaction moved it.
  SELECT * INTO held FROM platform.open_item_target_sources s
    WHERE (s.tenant_id, s.environment_id, s.grant_id) = (g.tenant_id, g.environment_id, leg.grant_id);
  IF NOT FOUND OR held.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR (held.entity_id, held.record_id) IS DISTINCT FROM (apply#>>'{source,entityId}', source_id)
     OR held.revision IS DISTINCT FROM (app->>'sourceRevision')::bigint THEN
    RAISE EXCEPTION 'openItemPost.sourceUnavailable'; END IF;
  -- The target posted a real entry under this issue grant, and is not void.
  SELECT * INTO issued FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.grant_id, d.entity_id, d.record_id, d.reason_code) =
          (g.tenant_id, g.environment_id, issue.grant_id, item->>'entityId', target_id, 'openItem.issue');
  IF NOT FOUND OR issued.entry_id IS NULL OR issued.not_posted IS NOT NULL
     OR EXISTS (SELECT FROM platform.open_item_post_dispositions d
       WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) =
             (g.tenant_id, g.environment_id, item->>'entityId', target_id, 'openItem.void')) THEN
    RAISE EXCEPTION 'openItemPost.targetNotPosted'; END IF;
  IF (held.company_id, held.currency_code) IS DISTINCT FROM (issued.company_id, issued.currency_code)
     OR EXISTS (SELECT FROM platform.open_item_post_dispositions d
       WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) =
             (g.tenant_id, g.environment_id, held.entity_id, source_id, 'openItem.void')) THEN
    RAISE EXCEPTION 'openItemPost.targetEndsDiffer'; END IF;
  storage := north_star_internal.open_item_target_projection(g.tenant_id, g.environment_id, g.release_id,
    'northstar.compiler:projection-family.storage-target');
  IF storage IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  SELECT h INTO STRICT target_header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{target,entityId}' AND h ? 'legalEntity';
  SELECT h INTO STRICT source_header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{source,entityId}' AND h ? 'legalEntity';
  SELECT h INTO STRICT application FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = apply#>>'{application,entityId}' AND h ? 'legalEntity';
  target_row := north_star_internal.open_item_target_row(target_header, g.tenant_id, g.environment_id, issued.company_id, target_id);
  source_row := north_star_internal.open_item_target_row(source_header, g.tenant_id, g.environment_id, issued.company_id, source_id);
  IF target_row IS NULL OR source_row IS NULL
     OR target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,currencyFieldId}')
        IS DISTINCT FROM issued.currency_code
     OR source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,currencyFieldId}')
        IS DISTINCT FROM held.currency_code
     OR target_row->>north_star_internal.open_item_target_party(storage, apply->'target') IS DISTINCT FROM held.counterparty
     OR source_row->>north_star_internal.open_item_target_party(storage, apply->'source') IS DISTINCT FROM held.counterparty THEN
    RAISE EXCEPTION 'openItemPost.targetEndsDiffer'; END IF;
  -- The confirmed total: the target's stored total is the control amount its
  -- issue posted under the confirmed posting digest, and the confirmed line
  -- applies exactly that.
  total := (target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,totalFieldId}'))::numeric;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = issued.currency_code;
  SELECT sum(l.amount) INTO posted FROM platform.ledger_lines l
    JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    WHERE (l.tenant_id, l.environment_id, l.entry_id) = (g.tenant_id, g.environment_id, issued.entry_id)
      AND (x.record_id, x.source_type_id, x.entry_kind) = (target_id, item->>'entityId', 'posting')
      AND l.role_id = CASE item->>'direction' WHEN 'payable' THEN 'northstar.ledger:role.payable'
                                              WHEN 'receivable' THEN 'northstar.ledger:role.receivable' END;
  IF total IS NULL OR total <= 0 OR minor IS NULL OR posted IS DISTINCT FROM total * power(10::numeric, minor)
     OR amount IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'openItemPost.targetApplicationMissing'; END IF;
  -- The one confirmed application, written live by this transaction, is the
  -- only live line on the target across its whole ledger.
  EXECUTE format('SELECT count(*) FROM north_star_module.%I a WHERE (a.tenant_id,a.environment_id,a.record_id,a.%I)=($1,$2,$3,$4)'
    ' AND a.archived_at IS NULL AND a.revision=1 AND a.xmin = pg_current_xact_id()::xid AND a.%I=$5 AND a.%I=$6 AND a.%I::numeric=$7',
    application->>'physicalTableName', application#>>'{legalEntity,column}',
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = apply#>>'{application,sourceRelationId}' AND r->>'sourceEntityId' = apply#>>'{application,entityId}'),
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = apply#>>'{application,targetRelationId}' AND r->>'sourceEntityId' = apply#>>'{application,entityId}'),
    north_star_internal.ledger_bound_column(application, apply#>>'{application,amountFieldId}'))
    INTO live USING g.tenant_id, g.environment_id, (app->>'applicationId')::uuid, issued.company_id, source_id, target_id, total;
  SELECT * INTO target_ledger FROM north_star_internal.open_item_target_ledger(storage, apply->'targetLedger',
    g.tenant_id, g.environment_id, issued.company_id, target_id, NULL, NULL);
  -- The governed writer records each creation. A prior or concurrently created
  -- identity cannot be repurposed by updating its endpoints in this transaction.
  IF NOT EXISTS (SELECT FROM platform.record_creation_occurrences c
      WHERE (c.tenant_id,c.environment_id,c.record_type,c.company_id,c.record_id,c.kind,c.writer_xid,c.action_id)
        = (g.tenant_id,g.environment_id,apply#>>'{application,entityId}',issued.company_id,(app->>'applicationId')::uuid,
           'created',pg_current_xact_id(),g.operation_id))
     OR EXISTS (SELECT FROM platform.record_creation_occurrences c
       WHERE (c.tenant_id,c.environment_id,c.record_type,c.record_id,c.kind)
         = (g.tenant_id,g.environment_id,apply#>>'{application,entityId}',(app->>'applicationId')::uuid,'created')
         AND c.writer_xid <> pg_current_xact_id()) THEN
    RAISE EXCEPTION 'openItemPost.targetApplicationMissing'; END IF;
  IF live IS DISTINCT FROM 1 OR target_ledger.lines IS DISTINCT FROM 1 OR target_ledger.amount IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'openItemPost.targetApplicationMissing'; END IF;
  -- The target: issued, then settled, by this transaction (expected + 2).
  IF (target_row->>'currentWrite')::boolean IS NOT TRUE
     OR (target_row->>'revision')::bigint IS DISTINCT FROM (issue.input->>'expectedRevision')::bigint + 2
     OR (target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,appliedFieldId}'))::numeric IS DISTINCT FROM total
     OR (target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,balanceFieldId}'))::numeric IS DISTINCT FROM 0
     OR target_row->>north_star_internal.ledger_bound_column(target_header, apply#>>'{target,stateFieldId}')
        IS DISTINCT FROM apply#>>'{target,states,settled}' THEN
    RAISE EXCEPTION 'openItemPost.targetBalanceMismatch'; END IF;
  -- The source: one write since it was held, its total unchanged, applied up
  -- and balance down by exactly the amount, which the held balance covered;
  -- its whole ledger gained exactly that one line.
  SELECT * INTO source_ledger FROM north_star_internal.open_item_target_ledger(storage, apply->'sourceLedger',
    g.tenant_id, g.environment_id, issued.company_id, source_id, apply#>>'{application,entityId}', (app->>'applicationId')::uuid);
  balance := held.balance - amount;
  IF (source_row->>'currentWrite')::boolean IS NOT TRUE
     OR (source_row->>'revision')::bigint IS DISTINCT FROM held.revision + 1
     OR amount > held.balance
     OR (source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,totalFieldId}'))::numeric IS DISTINCT FROM held.total
     OR (source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,appliedFieldId}'))::numeric
        IS DISTINCT FROM held.applied + amount
     OR (source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,balanceFieldId}'))::numeric IS DISTINCT FROM balance
     OR source_row->>north_star_internal.ledger_bound_column(source_header, apply#>>'{source,stateFieldId}')
        IS DISTINCT FROM (CASE WHEN balance = 0 THEN apply#>>'{source,states,settled}' ELSE apply#>>'{source,states,partiallySettled}' END)
     OR source_ledger.allocation_hash IS DISTINCT FROM held.allocation_hash
     OR source_ledger.amount IS DISTINCT FROM held.ledger_amount + amount OR source_ledger.lines IS DISTINCT FROM held.ledger_lines + 1 THEN
    RAISE EXCEPTION 'openItemPost.targetBalanceMismatch'; END IF; END $$;

-- The 0153 check keeps its body under its own name; the old name runs it, then
-- the v2 check. open_item_verify_post (0155) calls the old name.
ALTER FUNCTION north_star_internal.open_item_verify_legs(platform.open_item_approval_grants) RENAME TO open_item_verify_legs_v1;
CREATE FUNCTION north_star_internal.open_item_verify_legs(g platform.open_item_approval_grants) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.open_item_verify_legs_v1(g);
  PERFORM north_star_internal.open_item_verify_target(g); END $$;

-- 5. The receipt (0076), every check as it was. Only the apply leg of a v2
-- invocation is matched to the change document of the target that its one
-- paired issue grant (same invocation, operation, release, principal, person,
-- channel, request and transaction) confirmed: the invocation records one
-- document, the issued target's. When the operation cannot be read the 0076
-- rule applies unchanged, which can only refuse such a leg.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_grant_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE confirmed text := NEW.input->>'recordId'; BEGIN
  IF NEW.invocation_id IS NOT NULL AND NEW.capability_id = 'northstar.openitem:capability.open_item_apply'
     AND north_star_internal.open_item_target_operation(NEW.tenant_id, NEW.environment_id, NEW.release_id, NEW.operation_id)
       #>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN
    SELECT CASE WHEN count(*) = 1 THEN min(a.input->>'recordId') END INTO confirmed
      FROM platform.open_item_approval_grants a
      WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.release_id, a.principal_id, a.human_id,
             a.channel, a.request_key, a.consumed_xact, a.capability_id) =
            (NEW.tenant_id, NEW.environment_id, NEW.invocation_id, NEW.operation_id, NEW.release_id, NEW.principal_id,
             NEW.human_id, NEW.channel, NEW.request_key, NEW.consumed_xact, 'northstar.openitem:capability.open_item_issue'); END IF;
  IF NEW.invocation_id IS NOT NULL AND NOT EXISTS (SELECT FROM platform.trust_action_invocations i
      JOIN platform.trust_business_change_documents d
        ON (d.tenant_id, d.environment_id, d.change_document_id, d.invocation_id) =
           (i.tenant_id, i.environment_id, i.change_document_id, i.invocation_id)
      WHERE (i.tenant_id, i.environment_id, i.invocation_id) = (NEW.tenant_id, NEW.environment_id, NEW.invocation_id)
        AND i.action_id = NEW.operation_id
        AND i.execution_principal_id = NEW.principal_id
        AND i.release_id = NEW.release_id AND i.outcome = 'SUCCEEDED'
        AND i.channel = NEW.channel
        AND NEW.human_id = coalesce(i.approving_human_id,
              CASE WHEN i.execution_principal_kind = 'HUMAN' THEN i.execution_principal_id END)
        AND d.record_id = confirmed) THEN
    RAISE EXCEPTION 'openItem.receiptUnverified'; END IF;
  RETURN NULL; END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_legs_v1(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_legs(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_target(platform.open_item_approval_grants) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_keys(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_shape(jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_projection(uuid,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_operation(uuid,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_row(jsonb,uuid,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_ledger(jsonb,jsonb,uuid,uuid,uuid,uuid,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_party(jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_hold(platform.open_item_approval_grants,platform.open_item_approval_grants,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_target_source_immutable() FROM PUBLIC;
