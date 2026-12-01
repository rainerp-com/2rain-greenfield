-- The fake adapter is the only installed contract. Its account identity belongs
-- to one environment and company through every verification-key rotation.
CREATE ROLE north_star_card_verifier LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
CREATE ROLE north_star_card_settlement LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
GRANT USAGE ON SCHEMA platform TO north_star_card_verifier,north_star_card_settlement;
-- Persist civil deadlines against one database clock; fake evidence can advance
-- this private clock in a disposable database without sleeping across midnight.
CREATE FUNCTION north_star_internal.card_now() RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$;
-- Ledger-admitted currencies take their exponent directly from the posting catalog.
-- Other signed capture currencies are display-only. The numeric entries below
-- are from ISO 4217 List One (SIX, 2026-09-17), excluding those ledger rows.
-- A code absent from both, including an ISO entry with N.A. units, has no scale.
CREATE FUNCTION platform.card_currency_minor_unit(ccy text) RETURNS smallint
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT minor_unit FROM platform.ledger_currencies WHERE currency_code=ccy),
    CASE
      WHEN ccy IN ('BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'UYI', 'VND',
        'VUV', 'XAF', 'XOF', 'XPF') THEN 0
      WHEN ccy IN ('AED', 'AFN', 'ALL', 'AMD', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN', 'BAM', 'BBD', 'BDT', 'BMD',
        'BND', 'BOB', 'BOV', 'BRL', 'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CDF', 'CHE', 'CHF', 'CHW',
        'CNY', 'COP', 'COU', 'CRC', 'CUP', 'CVE', 'CZK', 'DKK', 'DOP', 'DZD', 'EGP', 'ERN', 'ETB',
        'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD', 'GTQ', 'GYD', 'HKD', 'HNL', 'HTG', 'HUF',
        'IDR', 'ILS', 'INR', 'IRR', 'JMD', 'KES', 'KGS', 'KHR', 'KPW', 'KYD', 'KZT', 'LAK', 'LBP',
        'LKR', 'LRD', 'LSL', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR', 'MVR',
        'MWK', 'MXN', 'MXV', 'MYR', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR', 'NZD', 'PAB', 'PEN',
        'PGK', 'PHP', 'PKR', 'PLN', 'QAR', 'RON', 'RSD', 'RUB', 'SAR', 'SBD', 'SCR', 'SDG', 'SEK',
        'SGD', 'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SVC', 'SYP', 'SZL', 'THB', 'TJS', 'TMT',
        'TOP', 'TRY', 'TTD', 'TWD', 'TZS', 'UAH', 'USN', 'UYU', 'UZS', 'VED', 'VES', 'WST', 'XAD',
        'XCD', 'XCG', 'YER', 'ZAR', 'ZMW', 'ZWG') THEN 2
      WHEN ccy IN ('BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND') THEN 3
      WHEN ccy IN ('CLF', 'UYW') THEN 4 ELSE NULL END::smallint)
$$;
CREATE FUNCTION north_star_internal.card_major_amount(ccy text, minor bigint) RETURNS numeric
LANGUAGE sql STABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT round(minor / (10::numeric ^ scale), scale) FROM platform.card_currency_minor_unit(ccy) scale
$$;

CREATE TABLE platform.card_merchants (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  installation uuid NOT NULL DEFAULT gen_random_uuid(), merchant uuid NOT NULL DEFAULT gen_random_uuid(),
  enabled_by uuid REFERENCES platform.staff_decision_receipts(proof_id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,environment_id,company_id,installation), UNIQUE(installation), UNIQUE(merchant),
  UNIQUE(tenant_id,environment_id,company_id),
  FOREIGN KEY(tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE TABLE platform.card_collections (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  installation uuid NOT NULL, occurrence uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_key uuid NOT NULL,
  actor uuid NOT NULL, release_id uuid NOT NULL, fence bigint NOT NULL, apply_operation text NOT NULL,
  binding jsonb NOT NULL, invoice uuid NOT NULL, invoice_revision bigint NOT NULL,
  receipt_table name NOT NULL, recovery_xact xid8,
  receipt uuid NOT NULL DEFAULT gen_random_uuid(), receipt_revision bigint NOT NULL DEFAULT 1,
  party uuid NOT NULL, currency text NOT NULL CHECK(currency='CAD'), minor bigint NOT NULL CHECK(minor BETWEEN 1 AND 99999999),
  posting_day date NOT NULL, posting_digest text NOT NULL CHECK(posting_digest ~ '^[a-f0-9]{64}$'),
  proof uuid UNIQUE REFERENCES platform.staff_decision_receipts(proof_id),
  outbox_id uuid, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT north_star_internal.card_now()+interval '23 hours',
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','confirmed','sending','awaiting','review','booked','expired')),
  recovery_inbox uuid, original_actor uuid, original_revision bigint, decision_deadline timestamptz,
  first_send timestamptz, generation integer NOT NULL DEFAULT 0, lease_until timestamptz, session_id uuid, payment_id uuid,
  reason text,
  UNIQUE(tenant_id,environment_id,company_id,client_key), UNIQUE(tenant_id,environment_id,company_id,receipt_table,receipt),
  UNIQUE(tenant_id,environment_id,company_id,installation,occurrence),
  FOREIGN KEY(tenant_id,environment_id,company_id,installation) REFERENCES platform.card_merchants,
  FOREIGN KEY(tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases,
  FOREIGN KEY(tenant_id,environment_id,outbox_id) REFERENCES platform.trust_outbox
);
CREATE UNIQUE INDEX card_unresolved_invoice ON platform.card_collections
  (tenant_id,environment_id,company_id,(binding#>>'{target,entityId}'),invoice) WHERE status NOT IN ('booked','expired');
CREATE INDEX card_due_work ON platform.card_collections(installation,status,lease_until);
CREATE TABLE platform.card_delivery_attempts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, installation uuid NOT NULL,
  occurrence uuid NOT NULL, generation integer NOT NULL, started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  adapter text NOT NULL DEFAULT 'fake-hosted/v1',
  PRIMARY KEY(occurrence,generation),
  FOREIGN KEY(tenant_id,environment_id,company_id,installation,occurrence)
    REFERENCES platform.card_collections(tenant_id,environment_id,company_id,installation,occurrence)
);
CREATE TABLE platform.card_inbox (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, installation uuid NOT NULL,
  inbox_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL, digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
  key_version text NOT NULL CHECK(length(key_version) BETWEEN 1 AND 64), merchant uuid NOT NULL,
  occurrence_ref uuid NOT NULL, session_id uuid NOT NULL, payment_id uuid NOT NULL,
  minor bigint NOT NULL CHECK(minor BETWEEN 1 AND 99999999), currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  captured_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(tenant_id,environment_id,company_id,installation,event_id,digest),
  UNIQUE(tenant_id,environment_id,company_id,installation,inbox_id),
  FOREIGN KEY(tenant_id,environment_id,company_id,installation) REFERENCES platform.card_merchants
);
ALTER TABLE platform.card_collections ADD FOREIGN KEY(tenant_id,environment_id,company_id,installation,recovery_inbox)
  REFERENCES platform.card_inbox(tenant_id,environment_id,company_id,installation,inbox_id);
CREATE TABLE platform.card_reviews (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, installation uuid NOT NULL,
  inbox_id uuid NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(inbox_id,reason),
  FOREIGN KEY(tenant_id,environment_id,company_id,installation,inbox_id)
    REFERENCES platform.card_inbox(tenant_id,environment_id,company_id,installation,inbox_id)
);
CREATE INDEX card_company_reviews ON platform.card_reviews(tenant_id,environment_id,company_id,created_at);
CREATE TABLE platform.card_settlements (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, installation uuid NOT NULL,
  occurrence uuid PRIMARY KEY, inbox_id uuid UNIQUE NOT NULL, merchant uuid NOT NULL, payment_id uuid NOT NULL,
  receipt uuid NOT NULL, application uuid NOT NULL, invocation_id uuid NOT NULL, receipt_table name NOT NULL,
  UNIQUE(merchant,payment_id), UNIQUE(tenant_id,environment_id,company_id,receipt_table,receipt),
  FOREIGN KEY(tenant_id,environment_id,company_id,installation,occurrence)
    REFERENCES platform.card_collections(tenant_id,environment_id,company_id,installation,occurrence),
  FOREIGN KEY(tenant_id,environment_id,company_id,installation,inbox_id)
    REFERENCES platform.card_inbox(tenant_id,environment_id,company_id,installation,inbox_id),
  FOREIGN KEY(tenant_id,environment_id,invocation_id) REFERENCES platform.trust_action_invocations DEFERRABLE INITIALLY DEFERRED
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['card_merchants','card_collections','card_delivery_attempts','card_inbox','card_reviews','card_settlements'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_workflow_worker,north_star_card_settlement,north_star_card_verifier',tab);
    IF tab NOT IN ('card_merchants','card_collections') THEN
      EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
        FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change()',tab); END IF; END LOOP; END $$;

-- Exact released physical names. Callers cannot pass column or relation names.
CREATE FUNCTION north_star_internal.card_layout(released uuid, b jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  result jsonb := '{}'; part text; item jsonb; entity jsonb; fields jsonb; refs jsonb; BEGIN
  FOREACH part IN ARRAY ARRAY['source','target','application'] LOOP
    item := b->part;
    SELECT h INTO STRICT entity FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
    SELECT jsonb_object_agg(col->>'canonicalFieldId', col->>'physicalName') INTO fields FROM jsonb_array_elements(entity->'columns') col;
    SELECT jsonb_object_agg(rel->>'relationId',rel#>>'{relationColumn,physicalName}') INTO refs FROM jsonb_array_elements(storage->'relations') rel
      WHERE rel->>'sourceEntityId'=item->>'entityId';
    result := result || jsonb_build_object(part, jsonb_build_object('table',entity->>'physicalTableName',
      'columns',(SELECT jsonb_object_agg(k,coalesce(fields->>v,refs->>v)) FROM jsonb_each_text(item) d(k,v)
        WHERE fields ? v OR refs ? v),
      'day',fields->>(item#>>'{posting,documentDateFieldId}'))); END LOOP;
  RETURN result; END $$;

CREATE FUNCTION north_star_internal.card_item(layout jsonb, rec uuid, company uuid, lock_row boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE cells jsonb; BEGIN
  EXECUTE format('SELECT to_jsonb(r) FROM north_star_module.%I r WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)
    AND archived_at IS NULL %s',layout->>'table',CASE WHEN lock_row THEN 'FOR NO KEY UPDATE' ELSE '' END) INTO cells
    USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,rec;
  IF cells IS NULL THEN RAISE EXCEPTION 'card.recordUnavailable'; END IF;
  RETURN jsonb_build_object('revision',cells->'revision','date',cells->(layout->>'day')) ||
    (SELECT jsonb_object_agg(k,cells->v) FROM jsonb_each_text(layout->'columns') d(k,v)); END $$;

CREATE FUNCTION north_star_internal.card_authorized(t uuid,e uuid,p uuid,c uuid,permission text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (t,e)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND c IS NOT NULL AND EXISTS(
    SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING(tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
    AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c)
    AND (g.permission_id,g.resource_id)=(permission,'northstar.runtime:connector.hosted_card'))
$$;

CREATE FUNCTION north_star_internal.card_readable(t uuid,e uuid,c uuid,b jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb := platform.document_app(t,e); read_id text; q jsonb; BEGIN
  IF NOT platform.document_granted(c::text,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RETURN false; END IF;
  FOREACH read_id IN ARRAY ARRAY[b#>>'{cardCollection,invoiceRead}',b#>>'{cardCollection,receiptRead}'] LOOP
    SELECT entry INTO q FROM jsonb_array_elements(app->'queries') entry WHERE entry->>'queryId'=read_id AND entry->>'queryType'='get';
    IF q IS NULL OR q#>>'{legalEntityScope,cardinality}' IS DISTINCT FROM 'exactlyOne' OR NOT platform.document_record_query_granted(app,q,c::text) THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;

CREATE FUNCTION north_star_internal.card_may_operate(t uuid,e uuid,c uuid,ids text[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM unnest(ids) required WHERE NOT EXISTS(
    SELECT FROM platform.document_app(t,e) app,jsonb_array_elements(app->'operations') op,jsonb_array_elements(app->'permissions') perm
    WHERE op->>'operationId'=required AND op->>'lifecycle'='active' AND perm->>'permissionId'=op#>>'{permission,targetId}'
      AND perm->>'lifecycle'='active' AND north_star_internal.ledger_may(c,perm->>'permissionId',perm#>>'{resource,targetId}')))
$$;

CREATE FUNCTION platform.card_propose_merchant(c uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); id uuid; BEGIN
  IF NOT north_star_internal.card_authorized(t,e,north_star_internal.address_principal(),c,'northstar.runtime:permission.card_merchant_enable')
    OR north_star_internal.ledger_company_live(c,false) IS NULL THEN RAISE EXCEPTION 'card.unavailable'; END IF;
  INSERT INTO platform.card_merchants(tenant_id,environment_id,company_id) VALUES(t,e,c)
    ON CONFLICT(tenant_id,environment_id,company_id) DO NOTHING;
  SELECT installation INTO STRICT id FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  RETURN id; END $$;

CREATE FUNCTION north_star_internal.card_check_terms(col platform.card_collections) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE b jsonb; l jsonb; src jsonb; dst jsonb; preview jsonb; posted boolean; BEGIN
  PERFORM 1 FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=
    (col.tenant_id,col.environment_id,col.release_id,col.fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'card.releaseChanged'; END IF;
  PERFORM platform.lock_current_policy_epoch(col.tenant_id,col.environment_id);
  IF north_star_internal.ledger_company_live(col.company_id,true) IS NULL OR NOT north_star_internal.card_may_operate(
    col.tenant_id,col.environment_id,col.company_id,ARRAY[col.apply_operation,col.binding#>>'{cardCollection,receiptIssue}'])
    THEN RAISE EXCEPTION 'card.authorityChanged'; END IF;
  IF NOT north_star_internal.card_authorized(col.tenant_id,col.environment_id,col.actor,col.company_id,'northstar.runtime:permission.card_collect') OR
    NOT north_star_internal.card_readable(col.tenant_id,col.environment_id,col.company_id,col.binding) THEN RAISE EXCEPTION 'card.authorityChanged'; END IF;
  PERFORM FROM platform.card_merchants m WHERE (m.tenant_id,m.environment_id,m.company_id,m.installation)=
    (col.tenant_id,col.environment_id,col.company_id,col.installation) AND m.enabled_by IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'card.merchantUnavailable'; END IF;
  b := north_star_internal.open_item_post_binding(col.release_id,col.apply_operation,'northstar.openitem:capability.open_item_apply');
  IF b IS DISTINCT FROM col.binding OR NOT (b ? 'cardCollection') THEN RAISE EXCEPTION 'card.releaseChanged'; END IF;
  l := north_star_internal.card_layout(col.release_id,b);
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem:counterparty:'||col.tenant_id||':'||col.environment_id||':'||col.company_id||':'||col.party,0));
  IF col.receipt < col.invoice THEN src := north_star_internal.card_item(l->'source',col.receipt,col.company_id); END IF;
  dst := north_star_internal.card_item(l->'target',col.invoice,col.company_id);
  IF src IS NULL THEN src := north_star_internal.card_item(l->'source',col.receipt,col.company_id); END IF;
  IF (src->>'revision')::bigint IS DISTINCT FROM col.receipt_revision OR (dst->>'revision')::bigint IS DISTINCT FROM col.invoice_revision
    THEN RAISE EXCEPTION 'card.revisionChanged'; END IF;
  IF src->>'stateFieldId' IS DISTINCT FROM b#>>'{source,states,draft}' OR
    (dst->>'stateFieldId' IN (b#>>'{target,states,open}',b#>>'{target,states,partiallySettled}')) IS NOT TRUE OR
    (src->>'amountFieldId')::numeric IS DISTINCT FROM north_star_internal.card_major_amount(col.currency,col.minor) OR
    (dst->>'balanceFieldId')::numeric IS DISTINCT FROM north_star_internal.card_major_amount(col.currency,col.minor) OR
    src->>'currencyFieldId' IS DISTINCT FROM col.currency OR dst->>'currencyFieldId' IS DISTINCT FROM col.currency OR
    src->>'counterpartyRelationId' IS DISTINCT FROM col.party::text OR dst->>'counterpartyRelationId' IS DISTINCT FROM col.party::text OR
    (src->>'date')::date IS DISTINCT FROM col.posting_day THEN RAISE EXCEPTION 'card.debtChanged'; END IF;
  preview := platform.open_item_issue_posting_review(col.release_id,b#>>'{cardCollection,receiptIssue}',col.receipt,col.company_id);
  SELECT d.entry_id IS NOT NULL INTO STRICT posted FROM platform.open_item_post_dispositions d WHERE
    (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code)=(col.tenant_id,col.environment_id,col.company_id,b#>>'{target,entityId}',col.invoice,'openItem.issue');
  IF posted IS DISTINCT FROM (preview->>'disposition'='posted') THEN RAISE EXCEPTION 'card.incompatibleBooks'; END IF;
  IF preview->>'postingDigest' IS DISTINCT FROM col.posting_digest THEN RAISE EXCEPTION 'card.postingChanged'; END IF;
  RETURN preview; END $$;

-- Only this bridge writes trust for a consumed staff decision or verified
-- completion. The external client key never becomes the trust request key.
CREATE FUNCTION north_star_internal.card_evidence(col platform.card_collections, action text, key uuid, invocation uuid,
  principal uuid, kind text, approved uuid, record_type text, rec uuid, rev bigint, details jsonb) RETURNS uuid
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE change_id uuid:=gen_random_uuid(); event_id uuid:=gen_random_uuid(); outbox uuid:=gen_random_uuid();
  root text; at_time timestamptz:=clock_timestamp(); channel text:=CASE WHEN kind='HUMAN' THEN 'UI' ELSE 'SYSTEM' END;
  payload jsonb; changes jsonb; event_type text:='northstar.openitem:event.hosted_collection'; BEGIN
  SELECT content_hash INTO STRICT root FROM platform.tenant_releases WHERE (tenant_id,environment_id,release_id)=(col.tenant_id,col.environment_id,col.release_id);
  SELECT jsonb_object_agg(k,jsonb_build_object('classification','INTERNAL','representation','VALUE','value',v)) INTO payload FROM jsonb_each(details) s(k,v);
  changes:=jsonb_build_array(jsonb_build_object('fieldId','northstar.openitem:field.collection','classification','INTERNAL',
    'oldState',jsonb_build_object('state','ABSENT'),'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',details)));
  INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,channel,outcome,
    correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,approving_human_id,
    policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,metadata,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES(col.tenant_id,col.environment_id,invocation,'northstar.action-invocation/v1',key,action,channel,'SUCCEEDED',col.occurrence,col.release_id,root,
      kind,principal,approved,'northstar.policy-decision-evidence/v1','ALLOW',platform.lock_current_policy_epoch(col.tenant_id,col.environment_id),
      'northstar.hosted-collection/v1',payload,payload,change_id,event_id,outbox,at_time);
  INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,
    correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
    approving_human_id,domain_event_id,outbox_id,recorded_at)
    VALUES(col.tenant_id,col.environment_id,change_id,'northstar.business-change-document/v1',invocation,key,action,col.occurrence,col.release_id,root,
      record_type,rec,rev,changes,kind,principal,approved,event_id,outbox,at_time);
  INSERT INTO platform.trust_domain_events(tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES(col.tenant_id,col.environment_id,event_id,'northstar.trust-domain-event/v1',invocation,change_id,key,action,col.occurrence,col.release_id,root,
      event_type,'northstar.hosted-collection/v1',payload,outbox,at_time);
  INSERT INTO platform.trust_outbox(tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES(col.tenant_id,col.environment_id,outbox,'northstar.trust-outbox/v1',invocation,change_id,event_id,key,action,col.occurrence,col.release_id,root,
      event_type,'northstar.hosted-collection/v1','card/'||action||'/'||key,at_time);
  INSERT INTO platform.semantic_operation_receipts(tenant_id,environment_id,principal_id,release_id,release_content_hash,action_id,idempotency_key,
    input_digest,mutation_result,invocation_id,correlation_id,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES(col.tenant_id,col.environment_id,principal,col.release_id,root,action,key,encode(sha256(convert_to(details::text,'UTF8')),'hex'),details,
      invocation,col.occurrence,change_id,event_id,outbox,at_time);
  RETURN outbox; END $$;

CREATE FUNCTION platform.card_prepare(c uuid, operation text, target uuid, rev bigint, client_request uuid,
  admitted_pointer uuid, admitted_release uuid, admitted_fence bigint) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); p uuid:=north_star_internal.address_principal();
  col platform.card_collections; b jsonb; l jsonb; src jsonb; dst jsonb; terms jsonb; amount numeric; scale smallint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF NOT north_star_internal.card_authorized(t,e,p,c,'northstar.runtime:permission.card_collect') THEN RAISE EXCEPTION 'card.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('card-request/'||t||'/'||e||'/'||c||'/'||client_request,0));
  SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,client_key)=(t,e,c,client_request);
  IF FOUND THEN
    IF (coalesce(col.original_actor,col.actor),col.invoice,coalesce(col.original_revision,col.invoice_revision),col.apply_operation) IS DISTINCT FROM (p,target,rev,operation)
      OR NOT north_star_internal.card_readable(t,e,c,col.binding) THEN RAISE EXCEPTION 'card.requestConflict'; END IF;
    l:=north_star_internal.card_layout(col.release_id,col.binding);
    PERFORM north_star_internal.card_item(l->'target',col.invoice,c);
    PERFORM north_star_internal.card_item(l->'source',col.receipt,c);
    RETURN col.occurrence; END IF;
  IF NOT platform.hold_business_write_fence(admitted_pointer,admitted_release,admitted_fence)
    THEN RAISE EXCEPTION 'MODULE_WRITE_RELEASE_MOVED'; END IF;
  col.release_id:=admitted_release; col.fence:=admitted_fence;
  PERFORM platform.lock_current_policy_epoch(t,e);
  b:=north_star_internal.open_item_post_binding(col.release_id,operation,'northstar.openitem:capability.open_item_apply');
  IF b#>>'{cardCollection,version}' IS DISTINCT FROM 'hostedCollection/v1' OR NOT north_star_internal.card_readable(t,e,c,b)
    THEN RAISE EXCEPTION 'card.unavailable'; END IF;
  SELECT installation INTO STRICT col.installation FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND enabled_by IS NOT NULL FOR SHARE;
  l:=north_star_internal.card_layout(col.release_id,b);
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    l#>>'{target,columns,counterpartyRelationId}',l#>>'{target,table}') INTO STRICT col.party USING t,e,c,target;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem:counterparty:'||t||':'||e||':'||c||':'||col.party,0));
  dst:=north_star_internal.card_item(l->'target',target,c);
  IF (dst->>'counterpartyRelationId')::uuid IS DISTINCT FROM col.party THEN RAISE EXCEPTION 'card.debtChanged'; END IF;
  amount:=(dst->>'balanceFieldId')::numeric;
  scale:=platform.card_currency_minor_unit(dst->>'currencyFieldId');
  IF dst->>'currencyFieldId' IS DISTINCT FROM 'CAD' OR (amount * (10::numeric ^ scale) BETWEEN 1 AND 99999999 AND trunc(amount,scale)=amount) IS NOT TRUE
    OR (dst->>'revision')::bigint IS DISTINCT FROM rev THEN RAISE EXCEPTION 'card.debtChanged'; END IF;
  UPDATE platform.card_collections SET status='expired' WHERE (tenant_id,environment_id,company_id,binding#>>'{target,entityId}',invoice)=
    (t,e,c,b#>>'{target,entityId}',target) AND status='draft' AND first_send IS NULL AND recovery_inbox IS NULL AND expires_at<=north_star_internal.card_now();
  IF EXISTS (SELECT FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,binding#>>'{target,entityId}',invoice)=
    (t,e,c,b#>>'{target,entityId}',target) AND status NOT IN ('expired','booked')) THEN RAISE EXCEPTION 'card.collectionPending'; END IF;
  col.receipt:=gen_random_uuid(); col.posting_day:=north_star_internal.ledger_business_day(c,north_star_internal.card_now());
  src:=l->'source';
  EXECUTE format('INSERT INTO north_star_module.%I (tenant_id,environment_id,legal_entity_id,record_id,revision,%I,%I,%I,%I,%I)
    VALUES($1,$2,$3,$4,1,$5,$6,$7,$8,$9)',src->>'table',src#>>'{columns,counterpartyRelationId}',src#>>'{columns,amountFieldId}',
    src#>>'{columns,currencyFieldId}',src#>>'{columns,stateFieldId}',src->>'day')
    USING t,e,c,col.receipt,(dst->>'counterpartyRelationId')::uuid,amount,'CAD',b#>>'{source,states,draft}',col.posting_day;
  terms:=platform.open_item_post_preview(col.release_id,b#>>'{cardCollection,receiptIssue}',col.receipt,c);
  INSERT INTO platform.card_collections(tenant_id,environment_id,company_id,installation,client_key,actor,release_id,fence,apply_operation,binding,
    invoice,invoice_revision,receipt,receipt_table,party,currency,minor,posting_day,posting_digest)
    VALUES(t,e,c,col.installation,client_request,p,col.release_id,col.fence,operation,b,target,rev,col.receipt,l#>>'{source,table}',(dst->>'counterpartyRelationId')::uuid,
      'CAD',north_star_internal.ledger_minor_units(amount,scale),col.posting_day,terms->>'postingDigest') RETURNING * INTO col;
  PERFORM north_star_internal.card_check_terms(col);
  PERFORM set_config('north_star.creation_action','northstar.openitem:operation.prepare_collection',true);
  PERFORM set_config('north_star.request_id',col.occurrence::text,true);
  PERFORM north_star_internal.record_creations(l#>>'{source,table}','record_id',b#>>'{source,entityId}',c,ARRAY[col.receipt]);
  PERFORM north_star_internal.card_evidence(col,'northstar.openitem:operation.prepare_collection',col.occurrence,gen_random_uuid(),p,'HUMAN',
    NULL,b#>>'{source,entityId}',col.receipt,col.receipt_revision,jsonb_build_object('invoice',target,'receipt',col.receipt,'grossMinor',col.minor,'currency',col.currency));
  RETURN col.occurrence; END $$;

CREATE FUNCTION north_star_internal.card_staff_authority(t uuid,e uuid,p uuid,c uuid,kind text,answer text,ids uuid[]) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; prior text:=current_setting('north_star.principal_id',true); allowed boolean; BEGIN
  PERFORM set_config('north_star.principal_id',p::text,true);
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF kind='cardMerchant' THEN allowed:=north_star_internal.card_authorized(t,e,p,c,'northstar.runtime:permission.card_merchant_enable');
  ELSE
    SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,occurrence,actor)=(t,e,c,ids[1],p);
    allowed:=FOUND AND north_star_internal.card_authorized(t,e,p,c,'northstar.runtime:permission.card_collect')
      AND north_star_internal.card_readable(t,e,c,col.binding); END IF;
  PERFORM set_config('north_star.principal_id',coalesce(prior,''),true);
  RETURN allowed; END $$;
CREATE FUNCTION north_star_internal.card_staff_terms(t uuid,e uuid,p uuid,c uuid,kind text,answer text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; m platform.card_merchants; preview jsonb; prior text:=current_setting('north_star.principal_id',true); BEGIN
  IF kind='cardMerchant' THEN
    SELECT * INTO m FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id,installation)=(t,e,c,target) AND enabled_by IS NULL FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('label','Enable fake hosted checkout','merchant',m.merchant,'installation',target,'channel','payLink','mode','fake'); END IF;
  SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,occurrence,actor)=(t,e,c,target,p)
    AND status='draft' FOR UPDATE;
  IF NOT FOUND OR north_star_internal.card_now()>=coalesce(col.decision_deadline,col.expires_at) THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.principal_id',p::text,true);
  preview:=north_star_internal.card_check_terms(col);
  PERFORM set_config('north_star.principal_id',coalesce(prior,''),true);
  SELECT * INTO STRICT m FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id,installation)=(t,e,c,col.installation);
  RETURN jsonb_build_object('label','Collect '||col.currency||' '||north_star_internal.card_major_amount(col.currency,col.minor)::text,'occurrence',target,
    'merchant',m.merchant,'installation',m.installation,'channel','payLink','party',col.party,'release',col.release_id,'fence',col.fence,
    'invoice',col.invoice,'invoiceRevision',col.invoice_revision,'receipt',col.receipt,'receiptRevision',col.receipt_revision,
    'binding',col.binding->'application','targetType',col.binding#>>'{target,entityId}','receiptType',col.binding#>>'{source,entityId}',
    'verifiedCapture',col.recovery_inbox,'postingDate',col.posting_day,'currency',col.currency,'grossMinor',col.minor,'expires',col.expires_at,'posting',preview); END $$;
CREATE FUNCTION north_star_internal.card_consume(proof platform.staff_decision_proofs,facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; outbox uuid; BEGIN
  IF proof.decision_kind='cardMerchant' THEN
    UPDATE platform.card_merchants SET enabled_by=proof.proof_id WHERE (tenant_id,environment_id,company_id,installation)=
      (proof.tenant_id,proof.environment_id,proof.company_id,proof.target_ids[1]) AND enabled_by IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'card.merchantChanged'; END IF;
  ELSE
    SELECT * INTO STRICT col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,occurrence,actor,status)=
      (proof.tenant_id,proof.environment_id,proof.company_id,proof.target_ids[1],proof.principal_id,'draft') FOR UPDATE;
    outbox:=north_star_internal.card_evidence(col,'northstar.openitem:operation.confirm_collection',proof.proof_id,gen_random_uuid(),col.actor,'HUMAN',
      col.actor,col.binding#>>'{source,entityId}',col.receipt,col.receipt_revision,jsonb_build_object('decision',proof.proof_id,'occurrence',col.occurrence));
    UPDATE platform.card_collections SET proof=proof.proof_id,outbox_id=outbox,status=CASE WHEN col.recovery_inbox IS NULL THEN 'confirmed' ELSE 'awaiting' END WHERE occurrence=col.occurrence; END IF;
  RETURN 'complete'; END $$;
CREATE FUNCTION north_star_internal.card_merchant_choices(t uuid,e uuid) RETURNS TABLE(id uuid,company uuid,created_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT installation,company_id,created_at FROM platform.card_merchants WHERE (tenant_id,environment_id)=(t,e) AND enabled_by IS NULL ORDER BY created_at DESC LIMIT 64
$$;
CREATE FUNCTION north_star_internal.card_collection_choices(t uuid,e uuid) RETURNS TABLE(id uuid,company uuid,created_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT occurrence,company_id,created_at FROM platform.card_collections WHERE (tenant_id,environment_id)=(t,e) AND status='draft' ORDER BY created_at DESC LIMIT 64
$$;
INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,max_targets,authority_function,label,terms_reader,consume_function,choices_reader)
  VALUES('cardMerchant','{enable}','required',1,'card_staff_authority','Enable hosted card collection','card_staff_terms','card_consume','card_merchant_choices'),
    ('cardCollection','{collect}','required',1,'card_staff_authority','Confirm hosted payment','card_staff_terms','card_consume','card_collection_choices');

CREATE FUNCTION platform.card_claim(t uuid,e uuid,c uuid,installation_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; m platform.card_merchants; observed timestamptz:=north_star_internal.card_now(); BEGIN
  IF (t,e) IS DISTINCT FROM (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) THEN RAISE EXCEPTION 'card.scope'; END IF;
  SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,installation)=(t,e,c,installation_id)
    AND (status='confirmed' OR (status='sending' AND lease_until<=observed)) AND proof IS NOT NULL AND outbox_id IS NOT NULL
    ORDER BY created_at,occurrence LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.principal_id',col.actor::text,true);
  <<guarded>> BEGIN
    IF observed>=col.expires_at OR observed>=col.first_send+interval '23 hours' THEN RAISE EXCEPTION 'card.uncertainDelivery'; END IF;
    PERFORM north_star_internal.card_check_terms(col);
  EXCEPTION WHEN raise_exception OR no_data_found THEN
    UPDATE platform.card_collections SET status='review',reason=CASE WHEN SQLERRM LIKE 'card.%' THEN SQLERRM ELSE 'card.termsChanged' END
      WHERE occurrence=col.occurrence;
    RETURN NULL; END;
  SELECT * INTO STRICT m FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id,installation)=(t,e,c,installation_id);
  UPDATE platform.card_collections SET generation=generation+1,first_send=coalesce(first_send,date_trunc('milliseconds',observed)),lease_until=observed+interval '1 minute',
    status='sending' WHERE occurrence=col.occurrence RETURNING * INTO col;
  INSERT INTO platform.card_delivery_attempts(tenant_id,environment_id,company_id,installation,occurrence,generation) VALUES(t,e,c,installation_id,col.occurrence,col.generation);
  RETURN jsonb_build_object('occurrence',col.occurrence,'providerKey',col.occurrence,'generation',col.generation,'merchant',m.merchant,'minor',col.minor,'currency',col.currency,'expires',floor(extract(epoch FROM col.expires_at)*1000)::bigint); END $$;
CREATE FUNCTION platform.card_sent(c uuid, installation_id uuid, id uuid, attempt integer, session_ref uuid, payment_ref uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; BEGIN
  SELECT * INTO STRICT col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,installation,occurrence,generation)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,installation_id,id,attempt) FOR UPDATE;
  IF col.session_id IS NOT NULL AND (col.session_id,col.payment_id) IS DISTINCT FROM (session_ref,payment_ref)
    THEN RAISE EXCEPTION 'card.providerReferenceChanged'; END IF;
  UPDATE platform.card_collections SET session_id=session_ref,payment_id=payment_ref,status=CASE WHEN status='sending' THEN 'awaiting' ELSE status END
    WHERE occurrence=id AND first_send IS NOT NULL; END $$;

CREATE FUNCTION north_star_internal.card_capture_amount(col platform.card_collections,gross bigint,ccy text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN col.minor IS DISTINCT FROM gross THEN 'card.amountMismatch'
             WHEN col.currency IS DISTINCT FROM ccy THEN 'card.currencyMismatch' END
$$;
-- Beyond the retry bound the installation may locate the original session.
-- Reconciliation has no path to claim or create another checkout.
CREATE FUNCTION platform.card_original(c uuid,installation_id uuid,id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('occurrence',col.occurrence,'providerKey',col.occurrence,'merchant',m.merchant,'minor',col.minor,'currency',col.currency,'expires',floor(extract(epoch FROM col.expires_at)*1000)::bigint)
    FROM platform.card_collections col JOIN platform.card_merchants m USING(tenant_id,environment_id,company_id,installation)
    WHERE (col.tenant_id,col.environment_id,col.company_id,col.installation,col.occurrence,col.status,col.reason)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,installation_id,id,'review','card.uncertainDelivery')
$$;
CREATE FUNCTION platform.card_reconciled(c uuid,installation_id uuid,id uuid,found_session uuid,found_payment uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE noted uuid; BEGIN
  UPDATE platform.card_collections SET session_id=found_session,payment_id=found_payment,reason='card.sessionKnown'
    WHERE (tenant_id,environment_id,company_id,installation,occurrence,status,reason)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,installation_id,id,'review','card.uncertainDelivery')
      AND (session_id IS NULL OR (session_id,payment_id)=(found_session,found_payment)) RETURNING occurrence INTO noted;
  RETURN noted IS NOT NULL; END $$;
CREATE FUNCTION platform.card_attest(installation_id uuid,merchant_id uuid,event_key uuid,payload_digest text,verifier_version text,
  occurrence_key uuid,session_ref uuid,payment_ref uuid,gross bigint,ccy text,capture_time timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m platform.card_merchants; id uuid; col platform.card_collections; why text; BEGIN
  SELECT * INTO STRICT m FROM platform.card_merchants WHERE installation=installation_id AND merchant=merchant_id AND enabled_by IS NOT NULL;
  PERFORM pg_advisory_xact_lock(hashtextextended('card-event/'||installation_id||'/'||event_key,0));
  SELECT inbox_id INTO id FROM platform.card_inbox WHERE installation=installation_id AND event_id=event_key AND digest=payload_digest;
  IF FOUND THEN RETURN id; END IF;
  IF EXISTS(SELECT FROM platform.card_inbox WHERE installation=installation_id AND event_id=event_key) THEN why:='card.eventChanged'; END IF;
  INSERT INTO platform.card_inbox(tenant_id,environment_id,company_id,installation,event_id,digest,key_version,merchant,occurrence_ref,
    session_id,payment_id,minor,currency,captured_at) VALUES(m.tenant_id,m.environment_id,m.company_id,installation_id,event_key,payload_digest,
    verifier_version,merchant_id,occurrence_key,session_ref,payment_ref,gross,ccy,capture_time) RETURNING inbox_id INTO id;
  SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,installation,occurrence)=
    (m.tenant_id,m.environment_id,m.company_id,installation_id,occurrence_key) FOR UPDATE;
  IF NOT FOUND OR col.first_send IS NULL THEN why:=coalesce(why,'card.uncorrelated');
  ELSIF col.session_id IS NOT NULL AND (col.session_id,col.payment_id) IS DISTINCT FROM (session_ref,payment_ref) THEN why:=coalesce(why,'card.differentPayment');
  ELSE why:=coalesce(why,north_star_internal.card_capture_amount(col,gross,ccy)); END IF;
  IF why IS NOT NULL THEN
    INSERT INTO platform.card_reviews(tenant_id,environment_id,company_id,installation,inbox_id,reason) VALUES(m.tenant_id,m.environment_id,m.company_id,installation_id,id,why);
    UPDATE platform.card_collections SET status='review',reason=why WHERE occurrence=col.occurrence AND status<>'booked';
  ELSE
    UPDATE platform.card_collections SET session_id=session_ref,payment_id=payment_ref WHERE occurrence=col.occurrence AND session_id IS NULL; END IF;
  RETURN id; END $$;

CREATE FUNCTION north_star_internal.card_funding(t uuid,e uuid,c uuid,physical name,id uuid) RETURNS SETOF platform.card_collections
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT col.* FROM platform.card_collections col WHERE (col.tenant_id,col.environment_id,col.company_id,col.receipt_table,col.receipt)=(t,e,c,physical,id)
$$;
-- A normal open-item approval cannot issue this draft, including after a
-- rollback. Only a settlement inserted in this transaction supplies funding.
CREATE FUNCTION north_star_internal.card_funding_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; physical name; company uuid; item_type text; id uuid:=(NEW.input->>'recordId')::uuid; BEGIN
  IF NEW.capability_id NOT IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_void') THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT FROM platform.card_collections f WHERE
    (f.tenant_id,f.environment_id,f.receipt)=(NEW.tenant_id,NEW.environment_id,id)) THEN RETURN NEW; END IF;
  item_type:=north_star_internal.open_item_post_binding(NEW.release_id,NEW.operation_id,NEW.capability_id)#>>'{item,entityId}';
  SELECT h->>'physicalTableName' INTO STRICT physical FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(NEW.release_id,'northstar.compiler:projection-family.storage-target')->'entities') h
    WHERE h->>'entityId'=item_type;
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',physical)
    INTO STRICT company USING NEW.tenant_id,NEW.environment_id,id;
  SELECT * INTO col FROM north_star_internal.card_funding(NEW.tenant_id,NEW.environment_id,company,physical,id);
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF NEW.capability_id='northstar.openitem:capability.open_item_void' OR NOT EXISTS(SELECT FROM platform.card_settlements s WHERE
    s.occurrence=col.occurrence AND s.invocation_id=NEW.invocation_id AND s.xmin=pg_current_xact_id()::xid) THEN RAISE EXCEPTION 'card.protectedReceipt'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER card_funding_guard BEFORE UPDATE ON platform.open_item_approval_grants FOR EACH ROW EXECUTE FUNCTION north_star_internal.card_funding_guard();

CREATE FUNCTION north_star_internal.card_apply_capture(col platform.card_collections,ev platform.card_inbox,app_id uuid,apply_inv uuid,before_target jsonb,number text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE b jsonb:=col.binding; l jsonb:=north_star_internal.card_layout(col.release_id,b); app_cols jsonb:=l#>'{application,columns}';
  apply_grant uuid:=gen_random_uuid(); amount numeric:=north_star_internal.card_major_amount(col.currency,col.minor); service uuid:=north_star_internal.address_principal(); stored record; src jsonb; dst jsonb; BEGIN
  INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,release_id,fence,operation_id,request_key,input,channel)
    VALUES(col.tenant_id,col.environment_id,apply_grant,'northstar.openitem:capability.open_item_apply',service,col.actor,col.release_id,col.fence,col.apply_operation,
      ev.inbox_id,jsonb_build_object('recordId',col.receipt,'expectedRevision',col.receipt_revision+1,'arguments',
        jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('applicationId',app_id,'target',col.invoice,'amount',amount::text)))),'SYSTEM');
  UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=apply_inv,consumed_xact=pg_current_xact_id() WHERE grant_id=apply_grant;
  PERFORM set_config('north_star.creation_action',col.apply_operation,true);
  EXECUTE format('INSERT INTO north_star_module.%I(tenant_id,environment_id,legal_entity_id,record_id,revision,%I,%I,%I)
    VALUES($1,$2,$3,$4,1,$5,$6,$7) RETURNING %I AS source,%I AS target,%I AS amount',
    l#>>'{application,table}',app_cols->>'sourceRelationId',app_cols->>'targetRelationId',app_cols->>'amountFieldId',
    app_cols->>'sourceRelationId',app_cols->>'targetRelationId',app_cols->>'amountFieldId') INTO STRICT stored
    USING col.tenant_id,col.environment_id,col.company_id,app_id,col.receipt,col.invoice,amount;
  IF (stored.source,stored.target,stored.amount) IS DISTINCT FROM (col.receipt,col.invoice,amount) THEN RAISE EXCEPTION 'card.applicationMismatch'; END IF;
  PERFORM north_star_internal.record_creations(l#>>'{application,table}','record_id',b#>>'{application,entityId}',col.company_id,ARRAY[app_id]);
  FOR stored IN SELECT * FROM (VALUES ('source',col.receipt,b#>>'{source,states,open}'),('target',col.invoice,before_target->>'stateFieldId')) v(part,id,prior) LOOP
    EXECUTE format('UPDATE north_star_module.%I SET %I=%I+$5,%I=%I-$5,%I=$6,revision=revision+1
      WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)',l->stored.part->>'table',
      l->stored.part->'columns'->>'appliedFieldId',l->stored.part->'columns'->>'appliedFieldId',l->stored.part->'columns'->>'balanceFieldId',
      l->stored.part->'columns'->>'balanceFieldId',l->stored.part->'columns'->>'stateFieldId')
      USING col.tenant_id,col.environment_id,col.company_id,stored.id,amount,b->stored.part->'states'->>'settled';
    PERFORM north_star_internal.record_transitions(l->stored.part->>'table','record_id',l->stored.part->'columns'->>'stateFieldId',b->stored.part->>'entityId',
      col.company_id,stored.id,stored.prior,b->stored.part->'states'->>'settled'); END LOOP;
  src:=north_star_internal.card_item(l->'source',col.receipt,col.company_id);
  dst:=north_star_internal.card_item(l->'target',col.invoice,col.company_id);
  IF (src->>'balanceFieldId')::numeric IS DISTINCT FROM 0 OR (dst->>'balanceFieldId')::numeric IS DISTINCT FROM 0
    OR (src->>'appliedFieldId')::numeric IS DISTINCT FROM amount OR (dst->>'appliedFieldId')::numeric IS DISTINCT FROM (before_target->>'appliedFieldId')::numeric+amount
    OR src->>'numberFieldId' IS DISTINCT FROM number THEN RAISE EXCEPTION 'card.balanceMismatch'; END IF;
  PERFORM north_star_internal.card_evidence(col,col.apply_operation,ev.inbox_id,apply_inv,service,'SERVICE',col.actor,b#>>'{source,entityId}',col.receipt,
    col.receipt_revision+2,jsonb_build_object('decision',col.proof,'capture',ev.inbox_id,'application',app_id,'target',col.invoice,'minor',col.minor,
      'invoiceBalanceBefore',before_target->>'balanceFieldId','invoiceBalanceAfter',dst->>'balanceFieldId','receiptBalanceAfter',src->>'balanceFieldId'));
  RETURN; END $$;

-- Issue and Apply each seal their own transition occurrences under the same
-- transaction. The receipt must still be open when its issue journal is made.
CREATE FUNCTION north_star_internal.card_book(col platform.card_collections,ev platform.card_inbox) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE b jsonb:=col.binding; l jsonb; source_cols jsonb;
  amount numeric:=north_star_internal.card_major_amount(col.currency,col.minor); issue_action text:=b#>>'{cardCollection,receiptIssue}'; app_id uuid:=gen_random_uuid();
  issue_grant uuid:=gen_random_uuid(); issue_inv uuid:=gen_random_uuid(); apply_inv uuid:=gen_random_uuid(); service uuid:='00000000-0000-4000-8000-000000000001';
  issue_input jsonb; number text; before_target jsonb; BEGIN
  PERFORM set_config('north_star.principal_id',col.actor::text,true);
  IF col.proof IS NULL OR NOT EXISTS(SELECT FROM platform.staff_decision_receipts d JOIN platform.staff_decision_proofs p USING(proof_id) WHERE
      (d.tenant_id,d.environment_id,d.proof_id,p.company_id,p.principal_id,p.decision_kind,p.target_ids)=
      (col.tenant_id,col.environment_id,col.proof,col.company_id,col.actor,'cardCollection',ARRAY[col.occurrence]))
    THEN RAISE EXCEPTION 'card.unconfirmed'; END IF;
  IF (ev.tenant_id,ev.environment_id,ev.company_id,ev.installation,ev.occurrence_ref,ev.session_id,ev.payment_id)
    IS DISTINCT FROM (col.tenant_id,col.environment_id,col.company_id,col.installation,col.occurrence,col.session_id,col.payment_id)
    OR north_star_internal.card_capture_amount(col,ev.minor,ev.currency) IS NOT NULL
    THEN RAISE EXCEPTION 'card.captureMismatch'; END IF;
  IF ev.captured_at<col.first_send OR (ev.captured_at>=col.expires_at AND col.recovery_inbox IS DISTINCT FROM ev.inbox_id) THEN RAISE EXCEPTION 'card.captureExpired'; END IF;
  IF north_star_internal.ledger_business_day(col.company_id,ev.captured_at) IS DISTINCT FROM col.posting_day THEN RAISE EXCEPTION 'card.postingDayChanged'; END IF;
  PERFORM north_star_internal.card_check_terms(col);
  l:=north_star_internal.card_layout(col.release_id,b); source_cols:=l#>'{source,columns}';
  before_target:=north_star_internal.card_item(l->'target',col.invoice,col.company_id);
  INSERT INTO platform.card_settlements VALUES(col.tenant_id,col.environment_id,col.company_id,col.installation,col.occurrence,ev.inbox_id,ev.merchant,
    ev.payment_id,col.receipt,app_id,issue_inv,col.receipt_table);
  PERFORM set_config('north_star.principal_id',service::text,true);
  issue_input:=jsonb_build_object('recordId',col.receipt,'expectedRevision',col.receipt_revision,'arguments',jsonb_build_object('total',amount::text,'postingDigest',col.posting_digest));
  INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,release_id,fence,operation_id,request_key,input,channel)
    VALUES(col.tenant_id,col.environment_id,issue_grant,'northstar.openitem:capability.open_item_issue',service,col.actor,col.release_id,col.fence,issue_action,ev.inbox_id,issue_input,'SYSTEM');
  UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=issue_inv,consumed_xact=pg_current_xact_id() WHERE grant_id=issue_grant;
  number:=platform.open_item_allocate_number(issue_grant,col.company_id,col.receipt,b#>>'{source,number,sequenceId}',b#>>'{source,number,prefix}',
    (b#>>'{source,number,minimumDigits}')::int,(b#>>'{source,number,start}')::bigint);
  PERFORM set_config('north_star.creation_action',issue_action,true); PERFORM set_config('north_star.request_id',ev.inbox_id::text,true);
  EXECUTE format('UPDATE north_star_module.%I SET %I=$5,%I=$6,%I=$6,%I=0,%I=$6,%I=$7,revision=revision+1
    WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)',l#>>'{source,table}',source_cols->>'numberFieldId',
    source_cols->>'subtotalFieldId',source_cols->>'totalFieldId',source_cols->>'appliedFieldId',source_cols->>'balanceFieldId',source_cols->>'stateFieldId')
    USING col.tenant_id,col.environment_id,col.company_id,col.receipt,number,amount,b#>>'{source,states,open}';
  PERFORM platform.open_item_post(issue_grant,col.release_id,issue_action,col.receipt);
  PERFORM north_star_internal.record_transitions(l#>>'{source,table}','record_id',source_cols->>'stateFieldId',b#>>'{source,entityId}',col.company_id,col.receipt,
    b#>>'{source,states,draft}',b#>>'{source,states,open}');
  PERFORM north_star_internal.card_evidence(col,issue_action,ev.inbox_id,issue_inv,service,'SERVICE',col.actor,b#>>'{source,entityId}',col.receipt,
    col.receipt_revision+1,jsonb_build_object('number',number,'decision',col.proof,'capture',ev.inbox_id,'minor',col.minor));
  PERFORM north_star_internal.card_apply_capture(col,ev,app_id,apply_inv,before_target,number);
  UPDATE platform.card_collections SET status='booked',reason=NULL WHERE occurrence=col.occurrence; END $$;

CREATE FUNCTION platform.card_complete(id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev platform.card_inbox; col platform.card_collections; why text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO STRICT ev FROM platform.card_inbox WHERE inbox_id=id;
  PERFORM set_config('north_star.tenant_id',ev.tenant_id::text,true); PERFORM set_config('north_star.environment_id',ev.environment_id::text,true);
  SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,installation,occurrence)=
    (ev.tenant_id,ev.environment_id,ev.company_id,ev.installation,ev.occurrence_ref) FOR UPDATE;
  IF NOT FOUND OR col.status='draft' OR
    (col.recovery_inbox IS DISTINCT FROM id AND EXISTS(SELECT FROM platform.card_reviews WHERE inbox_id=id)) THEN RETURN 'review'; END IF;
  IF EXISTS(SELECT FROM platform.card_settlements WHERE (occurrence,merchant,payment_id)=(col.occurrence,ev.merchant,ev.payment_id)) THEN RETURN 'booked'; END IF;
  IF col.recovery_inbox IS NOT NULL AND col.recovery_inbox<>id THEN RETURN 'review'; END IF;
  IF col.status IN ('review','booked') THEN RAISE EXCEPTION 'card.needsReview'; END IF;
  -- open_item_post authenticates the updated header's xmin. Booking must run
  -- in the outer transaction, including the receipt grant, number and journal.
  PERFORM north_star_internal.card_book(col,ev);
  RETURN 'booked'; END $$;

CREATE FUNCTION platform.card_hold(id uuid,why text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev platform.card_inbox; col platform.card_collections; BEGIN
  IF why !~ '^card\.[A-Za-z]{1,48}$' THEN RAISE EXCEPTION 'card.invalidReason'; END IF;
  SELECT * INTO STRICT ev FROM platform.card_inbox WHERE inbox_id=id;
  SELECT * INTO col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,installation,occurrence)=
    (ev.tenant_id,ev.environment_id,ev.company_id,ev.installation,ev.occurrence_ref) FOR UPDATE;
  IF EXISTS(SELECT FROM platform.card_settlements s WHERE (s.occurrence,s.merchant,s.payment_id)=(col.occurrence,ev.merchant,ev.payment_id))
    THEN RETURN 'booked'; END IF;
  IF col.status='draft' OR (col.recovery_inbox IS NOT NULL AND col.recovery_inbox<>id) THEN RETURN 'review'; END IF;
  INSERT INTO platform.card_reviews VALUES(ev.tenant_id,ev.environment_id,ev.company_id,ev.installation,id,why,clock_timestamp()) ON CONFLICT DO NOTHING;
  UPDATE platform.card_collections SET status='review',reason=why WHERE occurrence=col.occurrence AND status<>'booked';
  RETURN 'review'; END $$;

CREATE FUNCTION north_star_internal.card_record_live(released uuid,b jsonb,part text,c uuid,id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE physical name; visible boolean; BEGIN
  physical:=north_star_internal.card_layout(released,b)->part->>'table';
  EXECUTE format('SELECT EXISTS(SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) AND archived_at IS NULL)',physical)
    INTO visible USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,id;
  RETURN visible; END $$;
CREATE FUNCTION north_star_internal.card_can_reveal(col platform.card_collections) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE dst jsonb; BEGIN
  IF NOT EXISTS(SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=
    (col.tenant_id,col.environment_id,col.release_id,col.fence)) OR
    NOT north_star_internal.card_may_operate(col.tenant_id,col.environment_id,col.company_id,ARRAY[col.apply_operation,col.binding#>>'{cardCollection,receiptIssue}'])
    OR north_star_internal.ledger_company_live(col.company_id,false) IS NULL THEN RETURN false; END IF;
  dst:=north_star_internal.card_item(north_star_internal.card_layout(col.release_id,col.binding)->'target',col.invoice,col.company_id,false);
  RETURN (dst->>'revision')::bigint=col.invoice_revision AND (dst->>'balanceFieldId')::numeric=north_star_internal.card_major_amount(col.currency,col.minor) AND
    dst->>'currencyFieldId'=col.currency AND (dst->>'counterpartyRelationId')::uuid=col.party AND
    dst->>'stateFieldId' IN (col.binding#>>'{target,states,open}',col.binding#>>'{target,states,partiallySettled}');
EXCEPTION WHEN no_data_found OR raise_exception THEN RETURN false; END $$;
CREATE FUNCTION platform.card_status(c uuid, target uuid, target_type text) RETURNS TABLE(occurrence uuid,status text,reason text,minor bigint,currency text,
  receipt uuid,application uuid,checkout_session uuid,merchant uuid,number text,applied boolean,journal uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT col.occurrence,CASE WHEN col.status='awaiting' AND paid.present THEN 'captured' ELSE col.status END,col.reason,col.minor,col.currency,s.receipt,s.application,
    CASE WHEN col.status='awaiting' AND NOT paid.present AND col.actor=north_star_internal.address_principal() AND north_star_internal.card_now()<col.expires_at AND north_star_internal.card_can_reveal(col) THEN col.session_id END,m.merchant,
    n.number,CASE WHEN s.application IS NOT NULL THEN north_star_internal.card_record_live(col.release_id,col.binding,'application',c,s.application) END,d.entry_id
    FROM platform.card_collections col JOIN platform.card_merchants m USING(tenant_id,environment_id,company_id,installation)
    CROSS JOIN LATERAL (SELECT EXISTS(SELECT FROM platform.card_inbox ev
      WHERE (ev.installation,ev.occurrence_ref,ev.merchant,ev.session_id,ev.payment_id,ev.minor,ev.currency)=
        (col.installation,col.occurrence,m.merchant,col.session_id,col.payment_id,col.minor,col.currency)) AS present) paid
    LEFT JOIN platform.card_settlements s USING(tenant_id,environment_id,company_id,installation,occurrence)
    LEFT JOIN platform.open_item_issued_numbers n ON (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id)=
      (col.tenant_id,col.environment_id,col.company_id,s.receipt,s.invocation_id)
    LEFT JOIN platform.open_item_post_dispositions d ON (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code)=
      (col.tenant_id,col.environment_id,col.company_id,col.binding#>>'{source,entityId}',s.receipt,'openItem.issue')
    WHERE (col.tenant_id,col.environment_id,col.company_id,col.invoice)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,target)
    AND col.binding#>>'{target,entityId}'=target_type AND col.status<>'expired'
    AND NOT (col.status='draft' AND col.first_send IS NULL AND col.recovery_inbox IS NULL AND col.expires_at<=north_star_internal.card_now())
    AND north_star_internal.card_authorized(col.tenant_id,col.environment_id,north_star_internal.address_principal(),c,'northstar.runtime:permission.card_collect')
    AND north_star_internal.card_readable(col.tenant_id,col.environment_id,c,col.binding)
    AND north_star_internal.card_record_live(col.release_id,col.binding,'target',col.company_id,col.invoice)
    AND north_star_internal.card_record_live(col.release_id,col.binding,'source',col.company_id,col.receipt)
    ORDER BY col.created_at DESC LIMIT 32
$$;
CREATE FUNCTION platform.card_review_queue(c uuid) RETURNS TABLE(reference uuid,inbox uuid,reason text,minor bigint,currency text,scale smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH allowed AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e
   WHERE north_star_internal.card_authorized(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     north_star_internal.address_principal(),c,'northstar.runtime:permission.card_collect'))
 SELECT col.occurrence,NULL::uuid,coalesce(col.reason,'card.retryPending'),col.minor,col.currency,platform.card_currency_minor_unit(col.currency) FROM platform.card_collections col,allowed
   WHERE (col.tenant_id,col.environment_id,col.company_id)=(allowed.t,allowed.e,c)
     AND (col.status='review' OR (col.status='sending' AND col.lease_until<=clock_timestamp())) AND north_star_internal.card_readable(allowed.t,allowed.e,c,col.binding)
 UNION ALL
 SELECT ev.occurrence_ref,ev.inbox_id,coalesce(r.reason,'card.capturePending'),ev.minor,ev.currency,platform.card_currency_minor_unit(ev.currency) FROM platform.card_inbox ev
   JOIN allowed ON (ev.tenant_id,ev.environment_id,ev.company_id)=(allowed.t,allowed.e,c)
   LEFT JOIN platform.card_collections col ON (ev.tenant_id,ev.environment_id,ev.company_id,ev.installation,ev.occurrence_ref)=
     (col.tenant_id,col.environment_id,col.company_id,col.installation,col.occurrence)
   LEFT JOIN platform.card_reviews r ON r.inbox_id=ev.inbox_id
   WHERE (col.occurrence IS NULL OR north_star_internal.card_readable(allowed.t,allowed.e,c,col.binding))
     AND (r.reason IN ('card.eventChanged','card.differentPayment','card.uncorrelated','card.amountMismatch','card.currencyMismatch') OR
       NOT EXISTS(SELECT FROM platform.card_settlements s WHERE (s.occurrence,s.merchant,s.payment_id)=(ev.occurrence_ref,ev.merchant,ev.payment_id)))
 ORDER BY 1,2,3
$$;

-- Re-review changes only the local accounting decision. The original proof,
-- provider intent, capture and review reasons survive. No new checkout is sent.
CREATE FUNCTION platform.card_recover(c uuid,id uuid,admitted_pointer uuid,admitted_release uuid,admitted_fence bigint) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); actor uuid:=north_star_internal.address_principal();
  col platform.card_collections; ev platform.card_inbox; b jsonb; l jsonb; dst jsonb; src jsonb; reviewed jsonb; day date; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF NOT north_star_internal.card_authorized(t,e,actor,c,'northstar.runtime:permission.card_collect') THEN RAISE EXCEPTION 'card.unavailable'; END IF;
  SELECT * INTO STRICT ev FROM platform.card_inbox WHERE (tenant_id,environment_id,company_id,inbox_id)=(t,e,c,id);
  -- The collection row serializes this inbox request with other recoveries,
  -- decisions and settlement. An expired review still needs a new decision.
  SELECT * INTO STRICT col FROM platform.card_collections WHERE (tenant_id,environment_id,company_id,installation,occurrence)=
    (t,e,c,ev.installation,ev.occurrence_ref) FOR UPDATE;
  IF col.recovery_inbox=id AND col.actor=actor AND (col.status IN ('awaiting','booked') OR
      (col.status='draft' AND col.decision_deadline>north_star_internal.card_now())) THEN
    IF NOT north_star_internal.card_readable(t,e,c,col.binding) THEN RAISE EXCEPTION 'card.unavailable'; END IF;
    l:=north_star_internal.card_layout(col.release_id,col.binding);
    PERFORM north_star_internal.card_item(l->'target',col.invoice,c,false);
    PERFORM north_star_internal.card_item(l->'source',col.receipt,c,false);
    RETURN col.occurrence; END IF;
  IF (col.status='review' OR (col.status='draft' AND col.recovery_inbox=id
    AND col.decision_deadline<=north_star_internal.card_now())) IS NOT TRUE THEN RAISE no_data_found; END IF;
  IF (ev.session_id,ev.payment_id) IS DISTINCT FROM (col.session_id,col.payment_id) OR north_star_internal.card_capture_amount(col,ev.minor,ev.currency) IS NOT NULL OR
    ev.captured_at<col.first_send OR EXISTS(SELECT FROM platform.card_reviews r JOIN platform.card_inbox i USING(inbox_id)
      WHERE i.installation=ev.installation AND i.event_id=ev.event_id AND r.reason IN ('card.eventChanged','card.differentPayment','card.uncorrelated','card.amountMismatch','card.currencyMismatch'))
    THEN RAISE EXCEPTION 'card.captureMismatch'; END IF;
  IF NOT platform.hold_business_write_fence(admitted_pointer,admitted_release,admitted_fence)
    THEN RAISE EXCEPTION 'MODULE_WRITE_RELEASE_MOVED'; END IF;
  col.release_id:=admitted_release; col.fence:=admitted_fence;
  b:=north_star_internal.open_item_post_binding(col.release_id,col.apply_operation,'northstar.openitem:capability.open_item_apply');
  IF b IS DISTINCT FROM col.binding OR NOT north_star_internal.card_readable(t,e,c,b) THEN RAISE EXCEPTION 'card.releaseChanged'; END IF;
  l:=north_star_internal.card_layout(col.release_id,b);
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.openitem:counterparty:'||t||':'||e||':'||c||':'||col.party,0));
  IF col.receipt<col.invoice THEN src:=north_star_internal.card_item(l->'source',col.receipt,c); END IF;
  dst:=north_star_internal.card_item(l->'target',col.invoice,c);
  IF src IS NULL THEN src:=north_star_internal.card_item(l->'source',col.receipt,c); END IF;
  day:=north_star_internal.ledger_business_day(c,ev.captured_at);
  IF day IS DISTINCT FROM (src->>'date')::date THEN
    UPDATE platform.card_collections SET recovery_xact=pg_current_xact_id() WHERE occurrence=col.occurrence;
    EXECUTE format('UPDATE north_star_module.%I SET %I=$5,revision=revision+1 WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)',
      l#>>'{source,table}',l#>>'{source,day}') USING t,e,c,col.receipt,day; END IF;
  src:=north_star_internal.card_item(l->'source',col.receipt,c);
  reviewed:=platform.open_item_post_preview(col.release_id,b#>>'{cardCollection,receiptIssue}',col.receipt,c);
  UPDATE platform.card_collections SET original_actor=coalesce(original_actor,card_collections.actor),
    original_revision=coalesce(original_revision,invoice_revision),actor=north_star_internal.address_principal(),
    release_id=col.release_id,fence=col.fence,invoice_revision=(dst->>'revision')::bigint,receipt_revision=(src->>'revision')::bigint,
    recovery_inbox=id,decision_deadline=north_star_internal.card_now()+interval '15 minutes',posting_day=day,posting_digest=reviewed->>'postingDigest',
    proof=NULL,status='draft',reason=NULL WHERE occurrence=col.occurrence RETURNING * INTO col;
  PERFORM north_star_internal.card_check_terms(col);
  RETURN col.occurrence; END $$;

-- Authorize the record action under the live company and actual invoice
-- disposition. The later preparation also previews the specific receipt.
CREATE FUNCTION platform.card_options(c uuid, operation text, target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); actor uuid:=north_star_internal.address_principal();
  enabled boolean; compatible boolean; due boolean; collect boolean; manage boolean; b jsonb; l jsonb; r uuid; BEGIN
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e);
  b:=north_star_internal.open_item_post_binding(r,operation,'northstar.openitem:capability.open_item_apply');
  IF NOT coalesce(b ? 'cardCollection',false) OR NOT north_star_internal.card_readable(t,e,c,b) THEN RETURN '{}'; END IF;
  collect:=north_star_internal.card_authorized(t,e,actor,c,'northstar.runtime:permission.card_collect');
  manage:=north_star_internal.card_authorized(t,e,actor,c,'northstar.runtime:permission.card_merchant_enable');
  SELECT EXISTS(SELECT FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND enabled_by IS NOT NULL) INTO enabled;
  SELECT (d.entry_id IS NOT NULL)=(books.books_start IS NOT NULL) INTO compatible FROM platform.open_item_post_dispositions d
    JOIN platform.ledger_companies books USING(tenant_id,environment_id,company_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code)=(t,e,c,b#>>'{target,entityId}',target,'openItem.issue');
  l:=north_star_internal.card_layout(r,b)->'target';
  EXECUTE format('SELECT %I IN ($5,$6) AND %I=$7 AND %I*(10::numeric ^ platform.card_currency_minor_unit($7)) BETWEEN 1 AND 99999999 FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    l#>>'{columns,stateFieldId}',l#>>'{columns,currencyFieldId}',l#>>'{columns,balanceFieldId}',l->>'table') INTO due
    USING t,e,c,target,b#>>'{target,states,open}',b#>>'{target,states,partiallySettled}','CAD';
  RETURN jsonb_build_object('prepare',enabled AND collect AND coalesce(compatible AND due,false)
    AND north_star_internal.card_may_operate(t,e,c,ARRAY[operation,b#>>'{cardCollection,receiptIssue}']),'merchant',manage AND NOT enabled,'queue',collect); END $$;

-- A conditional draft keeps its storage guard when the serving pointer rolls
-- back to its roles-only parent. Only participating credit tables acquire it.
CREATE TABLE north_star_internal.card_guard_registry (table_name name PRIMARY KEY);
REVOKE ALL ON north_star_internal.card_guard_registry FROM PUBLIC;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON north_star_internal.card_guard_registry
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
CREATE FUNCTION north_star_internal.card_guard_tables() RETURNS SETOF name
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT table_name FROM north_star_internal.card_guard_registry ORDER BY table_name
$$;
CREATE FUNCTION north_star_internal.card_guard_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE col platform.card_collections; BEGIN
  SELECT * INTO col FROM north_star_internal.card_funding(OLD.tenant_id,OLD.environment_id,OLD.legal_entity_id,TG_TABLE_NAME,OLD.record_id);
  IF NOT FOUND THEN IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.tenant_id,OLD.environment_id,OLD.legal_entity_id,OLD.record_id,OLD.archived_at)
    IS NOT DISTINCT FROM (NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id,NEW.record_id,NEW.archived_at) AND (
    col.recovery_xact=pg_current_xact_id() OR EXISTS(SELECT FROM platform.card_settlements s
      WHERE s.occurrence=col.occurrence AND s.xmin=pg_current_xact_id()::xid)
    OR (col.status='booked' AND (to_jsonb(NEW)->>(north_star_internal.card_layout(col.release_id,col.binding)#>>'{source,columns,stateFieldId}'))
      IN (col.binding#>>'{source,states,open}',col.binding#>>'{source,states,partiallySettled}',col.binding#>>'{source,states,settled}') AND EXISTS(SELECT FROM platform.open_item_approval_grants g WHERE
      (g.tenant_id,g.environment_id,g.consumed_xact,g.input->>'recordId')=(col.tenant_id,col.environment_id,pg_current_xact_id(),col.receipt::text)
      AND g.capability_id IN ('northstar.openitem:capability.open_item_unapply','northstar.openitem:capability.open_item_apply'))))
    THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'card.protectedReceipt'; END $$;

CREATE FUNCTION north_star_internal.card_install_guards() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b jsonb; predecessor uuid; physical name; enrolled name; prior jsonb; BEGIN
  IF NOT coalesce(jsonb_array_length(platform.document_app(NEW.tenant_id,NEW.environment_id,NEW.activated_release_id)->'cardCollections')>0,false)
    THEN RETURN NEW; END IF;
  SELECT previous_release_id INTO STRICT predecessor FROM platform.release_activation_swap_receipts
    WHERE (tenant_id,environment_id,activation_attempt_id,pointer_id,fence,activated_release_id)=
    (NEW.tenant_id,NEW.environment_id,NEW.activation_attempt_id,NEW.pointer_id,NEW.fence,NEW.activated_release_id);
  FOR b IN SELECT op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(NEW.activated_release_id,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->'openItem' ? 'cardCollection' LOOP
    prior:=north_star_internal.open_item_post_binding(predecessor,b->>'operationId','northstar.openitem:capability.open_item_apply');
    IF ((b->'openItem')-'cardCollection') IS DISTINCT FROM (prior-'cardCollection') THEN RAISE EXCEPTION 'card.rolesParentRequired'; END IF;
    physical:=north_star_internal.card_layout(NEW.activated_release_id,b->'openItem')#>>'{source,table}';
    INSERT INTO north_star_internal.card_guard_registry VALUES(physical) ON CONFLICT DO NOTHING RETURNING table_name INTO enrolled;
    IF enrolled IS NOT NULL THEN
      EXECUTE format('CREATE TRIGGER card_funded_receipt BEFORE DELETE OR UPDATE ON north_star_module.%I
        FOR EACH ROW EXECUTE FUNCTION north_star_internal.card_guard_row()',physical); END IF; END LOOP;
  RETURN NEW; END $$;
CREATE TRIGGER card_install_guards AFTER INSERT ON platform.release_activation_verification_receipts
  FOR EACH ROW WHEN (NEW.status='SWAPPED_VERIFIED') EXECUTE FUNCTION north_star_internal.card_install_guards();

-- An ERP restore may erase a whole occurrence but cannot erase the fake merchant's ledger.
CREATE FUNCTION platform.card_ledger_current(c uuid, installation_id uuid, accepted uuid[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM unnest(accepted) prior WHERE NOT EXISTS (SELECT FROM platform.card_collections col
    WHERE (col.tenant_id,col.environment_id,col.company_id,col.installation,col.occurrence)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,installation_id,prior) AND col.first_send IS NOT NULL))
$$;
CREATE FUNCTION platform.card_registered(t uuid,e uuid,c uuid,inst uuid,m uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.card_merchants WHERE (tenant_id,environment_id,company_id,installation,merchant)=(t,e,c,inst,m) AND enabled_by IS NOT NULL)
$$;

-- Only the verifier may attest, and only the settlement service may redeem.
DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('platform','north_star_internal') AND left(p.proname,5)='card_' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION north_star_internal.card_guard_tables() TO north_star_module_materializer,north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.card_recover(uuid,uuid,uuid,uuid,bigint),platform.card_options(uuid,text,uuid),platform.card_propose_merchant(uuid),platform.card_prepare(uuid,text,uuid,bigint,uuid,uuid,uuid,bigint),platform.card_status(uuid,uuid,text),
  platform.card_review_queue(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.card_ledger_current(uuid,uuid,uuid[]),platform.card_original(uuid,uuid,uuid),platform.card_reconciled(uuid,uuid,uuid,uuid,uuid),platform.card_claim(uuid,uuid,uuid,uuid),platform.card_sent(uuid,uuid,uuid,integer,uuid,uuid) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION platform.card_currency_minor_unit(text),platform.card_registered(uuid,uuid,uuid,uuid,uuid),platform.card_attest(uuid,uuid,uuid,text,text,uuid,uuid,uuid,bigint,text,timestamptz) TO north_star_card_verifier;
REVOKE EXECUTE ON FUNCTION platform.card_attest(uuid,uuid,uuid,text,text,uuid,uuid,uuid,bigint,text,timestamptz) FROM north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.card_complete(uuid),platform.card_hold(uuid,text) TO north_star_card_settlement;

-- The worker may resume after the inbox commit but before settlement.
CREATE FUNCTION platform.card_complete_next(installation_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE id uuid; BEGIN
  SELECT ev.inbox_id INTO id FROM platform.card_inbox ev JOIN platform.card_collections current_col ON
      (current_col.installation,current_col.occurrence)=(ev.installation,ev.occurrence_ref)
    WHERE ev.installation=installation_id AND current_col.status<>'draft'
      AND (current_col.recovery_inbox IS NULL OR current_col.recovery_inbox=ev.inbox_id)
    AND (NOT EXISTS(SELECT FROM platform.card_reviews r WHERE r.inbox_id=ev.inbox_id) OR EXISTS(
      SELECT FROM platform.card_collections col WHERE col.recovery_inbox=ev.inbox_id AND col.status='awaiting'))
    AND NOT EXISTS(SELECT FROM platform.card_settlements s WHERE (s.installation,s.merchant,s.payment_id,s.occurrence)=
      (ev.installation,ev.merchant,ev.payment_id,ev.occurrence_ref))
    ORDER BY ev.received_at,ev.inbox_id LIMIT 1 FOR UPDATE OF ev SKIP LOCKED;
  IF id IS NULL THEN RETURN NULL; END IF;
  RETURN id; END $$;
REVOKE ALL ON FUNCTION platform.card_complete_next(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.card_complete_next(uuid) TO north_star_card_settlement;
