-- ROLE-SHARED-2: the wall of 0378 for contacts, made general: any record type
-- all companies share, what a tick may write of it read from one list, the type
-- and what is done to it read from the release by the operation itself. For
-- contacts the list is 0378's, unchanged; nothing opens a door it kept shut, and
-- the tick is still offered nowhere. No table; EXECUTE on one function changes
-- hands, and one that only reads joins it (what the form asks before it is drawn).
DROP FUNCTION platform.role_party_press(uuid,text,uuid,uuid,text[],text);
DROP FUNCTION north_star_internal.party_of_one_company(uuid,uuid);
DROP FUNCTION north_star_internal.party_email_fields();

-- What a tick may write, and nothing else: by shared type, adding or
-- correcting, each field, and of a choice the options. `within`: the link by
-- which such a record is a part of another listed one. The owner's yes of 26
-- December 2026 names customers and suppliers. The kind of a worker can be
-- linked to a sign-in and a salesperson earns: neither is an option here.
-- `CONTACT_PRESS_LIST` says the same to the gateway; a test compares the two.
CREATE FUNCTION north_star_internal.role_press_list() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object(
    'party',jsonb_build_object(
      'create','{"party_number":true,"party_name":true,"party_contact_summary":true}'::jsonb,
      'update','{"party_name":true,"party_contact_summary":true}'::jsonb),
    'party_role',jsonb_build_object('within','party_role_party',
      'create','{"party_role_kind":["customer","supplier"],"party_role_status":["active"]}'::jsonb),
    'party_address',jsonb_build_object('within','party_address_party','create',a.fields,'update',a.fields))
  FROM (SELECT '{"party_address_label":true,"party_address_recipient":true,"party_address_street":true,"party_address_city":true,
    "party_address_region":true,"party_address_postal_code":true,"party_address_country":true}'::jsonb AS fields) a $$;

-- A shared record with all that is a part of it: its types and its ids.
CREATE FUNCTION north_star_internal.shared_family(root text,record uuid,OUT types text[],OUT ids uuid[])
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb:=north_star_internal.ledger_release_storage(); one record; more uuid[]; seen integer:=0; BEGIN
  types:=ARRAY[root]; ids:=ARRAY[record];
  WHILE seen<cardinality(types) LOOP seen:=seen+1;
    FOR one IN SELECT n->>'entityId' AS type,n->>'physicalTableName' AS tab,r#>>'{relationColumn,physicalName}' AS col
        FROM jsonb_array_elements(storage->'relations') r JOIN jsonb_array_elements(storage->'entities') n ON n->>'entityId'=r->>'sourceEntityId'
       WHERE r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=types[seen] AND n->>'entityId'<>ALL(types) ORDER BY 1 LOOP
      EXECUTE format('SELECT array_agg(record_id) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=ANY($3)',one.tab,one.col)
        INTO more USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),ids;
      types:=types||one.type; ids:=ids||coalesce(more,'{}'); END LOOP; END LOOP; END $$;

-- Whether a shared record is this company's alone, so that a change of it shows
-- nowhere else. It is when no other company uses it, and this company does: a
-- record of its own names it, or a press of its own added it. One that nobody
-- uses yet may be meant for anybody. Used means: a record of a company, or one
-- that no company owns, names it or a part of it by a link or by its stored id,
-- in the archive too; an engine keeps something of it for a company; a sign-in
-- is linked to it; somebody pressed for it by a tick. The tables of the engines
-- below are every one that names a record; a test reads the schema for more.
CREATE FUNCTION north_star_internal.shared_of_one_company(root text,record uuid,company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  storage jsonb:=north_star_internal.ledger_release_storage(); own text[]; ids uuid[]; one record;
  elsewhere boolean; ours boolean:=false; here boolean; BEGIN
  SELECT f.types,f.ids INTO own,ids FROM north_star_internal.shared_family(root,record) f;
  -- Every column that can hold a record's id, as `namingColumns` of the merge.
  FOR one IN SELECT n->>'physicalTableName' AS tab,n ? 'legalEntity' AS owned,string_agg(CASE WHEN c.uuid
        THEN format('%I=ANY($3)',c.col) ELSE format('%I::text=ANY($4)',c.col) END,' OR ') AS names
      FROM jsonb_array_elements(storage->'entities') n CROSS JOIN LATERAL (
        SELECT x->>'physicalName' AS col,x->>'postgresqlType'='uuid' AS uuid FROM jsonb_array_elements(n->'columns') x
         WHERE x#>>'{fieldContract,fieldKind}'='textFieldType'
           AND coalesce(substring(x->>'postgresqlType' FROM '^varchar\((\d+)\)$')::integer,36)>=36
        UNION SELECT r#>>'{relationColumn,physicalName}',r#>>'{relationColumn,postgresqlType}'='uuid' FROM jsonb_array_elements(storage->'relations') r
         WHERE r->>'sourceEntityId'=n->>'entityId' AND r->>'targetEntityId'=ANY(own)) c
     WHERE n->>'entityId'=root OR n->>'entityId'<>ALL(own) GROUP BY n->>'entityId',n->>'physicalTableName',n ? 'legalEntity' LOOP
    EXECUTE format('SELECT coalesce(bool_or(%1$s),false),coalesce(bool_or(NOT (%1$s)),false) FROM north_star_module.%2$I
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id<>ALL($3) AND $5 IS NOT NULL AND (%3$s)',
        CASE WHEN one.owned THEN 'legal_entity_id IS DISTINCT FROM $5' ELSE 'true' END,one.tab,one.names)
      INTO elsewhere,here USING t,e,ids,ids::text[],company;
    IF elsewhere THEN RETURN false; END IF;
    ours:=ours OR here; END LOOP;
  IF EXISTS (SELECT FROM (
        SELECT a.company_id AS c FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_id)=(t,e,record)
        UNION ALL SELECT s.company_id FROM platform.signature_outcomes s WHERE (s.tenant_id,s.environment_id,s.contact_id)=(t,e,record)
        UNION ALL SELECT k.company_id FROM platform.connection_links k WHERE (k.tenant_id,k.environment_id,k.record_id)=(t,e,record)
        UNION ALL SELECT b.company_id FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=(t,e,record::text)
        UNION ALL SELECT x.company_id FROM platform.tax_customer_proofs x WHERE (x.tenant_id,x.environment_id,x.customer_id)=(t,e,record)
        UNION ALL SELECT s.company_id FROM platform.customer_statement_captures s WHERE (s.tenant_id,s.environment_id,s.party_id)=(t,e,record)
        UNION ALL SELECT m.company_id FROM platform.document_emails m WHERE (m.tenant_id,m.environment_id)=(t,e) AND record IN (m.counterparty_id,m.record_id)
        UNION ALL SELECT l.company_id FROM platform.communication_record_links l WHERE (l.tenant_id,l.environment_id,l.record_id)=(t,e,record)
        UNION ALL SELECT r.company_id FROM platform.ledger_recognition_schedule r WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.counterparty_id::text=record::text
        UNION ALL SELECT o.legal_entity_id FROM platform.open_item_supplied_lines o WHERE (o.tenant_id,o.environment_id)=(t,e) AND o.counterparty_id::text=record::text
        UNION ALL SELECT h.legal_entity_id FROM platform.custody_positions h WHERE (h.tenant_id,h.environment_id)=(t,e) AND h.holder_id::text=record::text
        UNION ALL SELECT r.company_id FROM platform.labour_rate_lines r WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.worker_record_id::text=record::text
        -- BATCH-286: what another company's workflow asks a person to do with it.
        UNION ALL SELECT w.company_id FROM platform.workflow_proposals w WHERE (w.tenant_id,w.environment_id,w.record_id)=(t,e,record)
        UNION ALL SELECT i.company_id FROM platform.intercompany_parties i WHERE (i.tenant_id,i.environment_id,i.party_record_id)=(t,e,record)
        UNION ALL SELECT l.company_id FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.counterparty_party_id)=(t,e,record)) used
      WHERE used.c IS DISTINCT FROM company)
    OR EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.record_id)=(t,e,record) AND l.unlinked_at IS NULL)
    THEN RETURN false; END IF;
  SELECT coalesce(bool_or(i.policy_inputs#>>'{legalEntityId,value}'<>company::text),false),
      coalesce(bool_or(i.policy_inputs#>>'{legalEntityId,value}'=company::text AND d.action_id IN (
        SELECT o->>'operationId' FROM jsonb_array_elements(platform.document_app(t,e)->'operations') o
         WHERE o#>>'{effect,kind}'='createRecordEffect' AND o#>>'{effect,entity,targetId}'=root)),false)
    INTO elsewhere,here FROM platform.trust_business_change_documents d JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    WHERE (d.tenant_id,d.environment_id,d.record_id,d.record_type)=(t,e,record::text,root)
      AND i.policy_inputs#>>'{legalEntityId,representation}'='VALUE';
  RETURN NOT elsewhere AND (ours OR here); END $$;

-- The record that one of a listed type is a part of, by the link the list names:
-- its type, that link, and of a part that stands there the record itself.
CREATE FUNCTION north_star_internal.shared_parent(type text,within text,part uuid,OUT root text,OUT link text,OUT owner uuid)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb:=north_star_internal.ledger_release_storage(); r jsonb; tab text; BEGIN
  SELECT x INTO r FROM jsonb_array_elements(storage->'relations') x WHERE x->>'sourceEntityId'=type AND x->>'ownership'='parentScopedChild'
    AND split_part(x->>'relationId',':relation.',2)=within;
  root:=r->>'targetEntityId'; link:=r->>'relationId';
  IF part IS NULL OR root IS NULL THEN RETURN; END IF;
  SELECT n->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') n WHERE n->>'entityId'=type;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',r#>>'{relationColumn,physicalName}',tab)
    INTO owner USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),part; END $$;

-- The second lock, over the list: what a design means by a field is refused
-- even where somebody lists the field. How much a customer may owe, terms, tax
-- and who earns by it; a cost; and on a record that stands there, the address
-- its emails go to: who may send papers could else first change where they go.
CREATE FUNCTION north_star_internal.role_press_never(design jsonb,adds boolean) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT id),'{}') FROM (
    SELECT c->>'limitFieldId' AS id FROM jsonb_array_elements(coalesce(design->'stateMachines','[]')) m,
        jsonb_array_elements(coalesce(m->'transitions','[]')) x,jsonb_array_elements(coalesce(x->'conditions','[]')) c WHERE c->>'kind'='creditLimit'
    UNION ALL SELECT f->>'fieldId' FROM jsonb_array_elements(coalesce(design->'fields','[]')) f
      WHERE split_part(f->>'fieldId',':field.',2) IN ('party_credit_limit','party_credit_hold','party_default_currency','party_payment_terms',
        'party_default_tax_code_id','party_default_salesperson_party_id') OR f->>'fieldId' LIKE '%:field.item\_standard\_cost\_%'
    -- A number the system gives out, and what a paper is taxed by.
    UNION ALL SELECT f->>'fieldId' FROM jsonb_array_elements(coalesce(design->'fields','[]')) f WHERE f ? 'numbering'
    UNION ALL SELECT x#>>'{}' FROM jsonb_array_elements(coalesce(design->'documentTaxes','[]')) d,
        jsonb_each(d||coalesce(d->'rules','{}')) y(k,x) WHERE jsonb_typeof(x)='string' AND x#>>'{}' LIKE '%:field.%'
    UNION ALL SELECT m->>'addressFieldId' FROM jsonb_array_elements(coalesce(design->'documentEmails','[]')) m WHERE NOT adds) never WHERE id IS NOT NULL $$;

-- The same tick for one operation: in a role that the release does not keep from
-- it ("Restrict an action for a role"). A tick adds to a role and lifts nothing
-- it was refused. `operation`: its id, or its own name; `design`: the live
-- release, where the caller has it already.
CREATE FUNCTION north_star_internal.role_press_held(tick text,company uuid,operation text,design jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.role_press_held(tick,company) AND EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
         nullif(current_setting('north_star.principal_id',true),'')::uuid) AND m.legal_entity_id=company
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND g.permission_id='northstar.roles:permission.'||CASE tick WHEN 'addParties' THEN 'adds_parties' WHEN 'prepareMonth' THEN 'prepares_month' END
       AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(coalesce(design,platform.document_app(m.tenant_id,m.environment_id))->'operationRoleNarrowings','[]')) x
          WHERE x->>'roleKey'=r.role_key AND NOT x ? 'own' AND operation IN (x->>'operationId',split_part(x->>'operationId',':operation.',2)))) $$;

-- The two doors of the other tick that write, from 0378, asked by operation too.
CREATE OR REPLACE FUNCTION north_star_internal.bank_apply_head(grant_key uuid, capability text, permission text, released uuid,
  expected_fence bigint, operation text, request_key uuid, channel text, policy_version text, input jsonb, keys text[],
  OUT company uuid, OUT invocation uuid, OUT locked text)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE stored bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object'
     OR (input->'arguments') - keys <> '{}' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, capability, released, expected_fence, operation,
    request_key, input, channel);
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id());
  IF NOT north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.bank')
     -- ROLE-SHARED-1: the tick opens these two steps and no other.
     AND NOT (capability IN ('northstar.ledger:capability.bank_statement', 'northstar.ledger:capability.bank_match')
       AND north_star_internal.role_press_held('prepareMonth', company, operation, NULL))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  stored := north_star_internal.ledger_company_live(company, true);
  IF stored IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF; END $$;
CREATE OR REPLACE FUNCTION north_star_internal.ledger_month_access(company uuid,released uuid,expected_fence bigint,OUT policy_epoch text,OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE tenant uuid:=north_star_internal.trusted_tenant_id(); environment uuid:=north_star_internal.trusted_environment_id(); BEGIN
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(tenant,environment,released,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  policy_epoch:=platform.lock_current_policy_epoch(tenant,environment);
  IF NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.recognition_run','northstar.ledger:capability.books')
     AND NOT north_star_internal.role_press_held('prepareMonth',company,'bookkeeping_recognition_run',NULL) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  revision:=north_star_internal.ledger_company_live(company,true);
  IF revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;

-- The door itself: one write of a shared record under the tick, in the
-- transaction that writes it, handed over whole. The type and what is done to
-- it are the release's to say, not the caller's. The gateway refuses the same
-- before. A part of a record that stands there is a correction of that record.
CREATE FUNCTION platform.role_shared_press(company uuid,operation text,record uuid,vals jsonb,links jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  design jsonb; storage jsonb; listed jsonb; may jsonb; type text; adds boolean; owner uuid; root text; link text; tab text; ids uuid[]; never text[]; BEGIN
  PERFORM platform.lock_current_policy_epoch(t,e);
  design:=platform.document_app(t,e);
  IF NOT north_star_internal.role_press_held('addParties',company,operation,design) THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  SELECT o#>>'{effect,entity,targetId}',o#>>'{effect,kind}'='createRecordEffect' INTO type,adds FROM jsonb_array_elements(design->'operations') o
   WHERE o->>'operationId'=operation AND o#>>'{effect,kind}' IN ('createRecordEffect','updateRecordEffect');
  listed:=north_star_internal.role_press_list()->split_part(type,':entity.',2);
  may:=listed->CASE WHEN adds THEN 'create' ELSE 'update' END;
  IF may IS NULL OR record IS NULL OR jsonb_typeof(vals) IS DISTINCT FROM 'object' OR jsonb_typeof(links) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'rolePress.denied'; END IF;
  IF EXISTS (SELECT FROM jsonb_object_keys(vals) f WHERE NOT may ? split_part(f,':field.',2))
     OR EXISTS (SELECT FROM jsonb_object_keys(links) l WHERE NOT adds OR split_part(l,':relation.',2) IS DISTINCT FROM listed->>'within') THEN
    RAISE EXCEPTION 'rolePress.field'; END IF;
  IF EXISTS (SELECT FROM jsonb_each(may) m LEFT JOIN jsonb_each_text(vals) v ON split_part(v.key,':field.',2)=m.key
      WHERE jsonb_typeof(m.value)='array' AND (adds OR v.key IS NOT NULL) AND NOT m.value ? coalesce(split_part(v.value,':option.',2),'')) THEN
    RAISE EXCEPTION 'rolePress.kind'; END IF;
  never:=north_star_internal.role_press_never(design,adds);
  IF vals ?| never THEN
    IF NOT vals ?| north_star_internal.role_press_never(design,true) THEN RAISE EXCEPTION 'rolePress.email'; END IF;
    RAISE EXCEPTION 'rolePress.field'; END IF;
  -- A record a sign-in could be linked to is not theirs to make, by this record
  -- or by a part of it: unless what is written says it is not such a one.
  IF adds AND EXISTS (SELECT FROM jsonb_array_elements(design->'entities') n LEFT JOIN LATERAL (
        SELECT r#>>'{sourceEntity,targetId}' AS part FROM jsonb_array_elements(design->'relations') r
         WHERE r->>'relationId'=n#>>'{accountLinkTarget,eligibility,relationId}') p ON true
      WHERE n ? 'accountLinkTarget' AND coalesce(p.part,n->>'entityId')=type AND NOT EXISTS (
        SELECT FROM jsonb_array_elements(coalesce(n#>'{accountLinkTarget,eligibility,filters}','[]')) f
         WHERE vals->>(f->>'fieldId') IS DISTINCT FROM f->>'value' AND vals ? (f->>'fieldId'))) THEN RAISE EXCEPTION 'rolePress.kind'; END IF;
  storage:=north_star_internal.ledger_release_storage();
  root:=type; owner:=record;
  -- Up to the record it is a part of.
  IF listed ? 'within' THEN
    SELECT p.root,p.link,p.owner INTO root,link,owner FROM north_star_internal.shared_parent(type,listed->>'within',CASE WHEN NOT adds THEN record END) p;
    IF adds THEN owner:=(links->>link)::uuid; END IF;
    IF owner IS NULL OR NOT north_star_internal.role_press_list() ? split_part(root,':entity.',2) THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  ELSIF adds THEN RETURN; END IF;
  -- The lock on which a merge meets every writer that stores an id as text
  -- (record-merge-lock.ts): another company's first record that names this one,
  -- or a part of it, is either seen here or waits for this change.
  SELECT f.ids INTO ids FROM north_star_internal.shared_family(root,owner) f;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.record.merge:'||t::text||':'||e::text||':'||named.id,0))
    FROM (SELECT x::text AS id FROM unnest(ids) x ORDER BY x::text) named;
  SELECT n->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') n WHERE n->>'entityId'=root;
  -- And the row, for whoever names it by a link. Held until the write commits.
  EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL FOR NO KEY UPDATE',tab)
    INTO owner USING t,e,owner;
  IF owner IS NULL THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  IF NOT north_star_internal.shared_of_one_company(root,owner,company) THEN RAISE EXCEPTION 'rolePress.usedElsewhere'; END IF; END $$;

-- What a page asks before anybody types, for the same press: in which of these
-- companies this person may press it by the tick, and which fields the second
-- lock takes off the list. With a record: only where it is that company's
-- alone. It reads, allows nothing, and the press above asks all of it again.
CREATE FUNCTION platform.role_shared_offer(companies uuid[],operation text,record uuid,OUT offered uuid[],OUT never text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE design jsonb:=platform.document_app(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id());
  type text; adds boolean; listed jsonb; root text; owner uuid:=record; BEGIN
  offered:='{}'; never:='{}';
  SELECT o#>>'{effect,entity,targetId}',o#>>'{effect,kind}'='createRecordEffect' INTO type,adds FROM jsonb_array_elements(design->'operations') o
   WHERE o->>'operationId'=operation AND o#>>'{effect,kind}' IN ('createRecordEffect','updateRecordEffect');
  listed:=north_star_internal.role_press_list()->split_part(type,':entity.',2);
  IF type IS NULL OR NOT coalesce(listed ? (ARRAY['update','create'])[1+adds::integer],false) THEN RETURN; END IF;
  SELECT coalesce(array_agg(c ORDER BY c),'{}') INTO offered FROM unnest(companies) c WHERE north_star_internal.role_press_held('addParties',c,operation,design);
  IF cardinality(offered)=0 THEN RETURN; END IF;
  never:=north_star_internal.role_press_never(design,adds); root:=type;
  IF adds OR record IS NULL THEN RETURN; END IF;
  IF listed ? 'within' THEN
    SELECT p.root,p.owner INTO root,owner FROM north_star_internal.shared_parent(type,listed->>'within',record) p; END IF;
  SELECT coalesce(array_agg(c ORDER BY c),'{}') INTO offered FROM unnest(offered) c
   WHERE owner IS NOT NULL AND north_star_internal.shared_of_one_company(root,owner,c); END $$;

REVOKE ALL ON FUNCTION north_star_internal.role_press_list(),north_star_internal.shared_family(text,uuid),
  north_star_internal.shared_of_one_company(text,uuid,uuid),north_star_internal.shared_parent(text,text,uuid),
  north_star_internal.role_press_never(jsonb,boolean),north_star_internal.role_press_held(text,uuid,text,jsonb),
  platform.role_shared_press(uuid,text,uuid,jsonb,jsonb),
  platform.role_shared_offer(uuid[],text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.role_shared_press(uuid,text,uuid,jsonb,jsonb),platform.role_shared_offer(uuid[],text,uuid) TO north_star_runtime;
