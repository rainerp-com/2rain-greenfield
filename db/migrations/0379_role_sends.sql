-- ROLE-SEND-1: one more tick on a role, `sendPapers`: it may send customers the
-- papers it can open. The owner's yes of 2026-12-26, off until the company ticks
-- it. It is one right for each record type the same role reads, and beside it the
-- person needs ROLE-PDF-1's right to open such papers. It gives the email of a
-- paper to the address on the customer's record, a link to read or to sign, and
-- the withdrawal of such a link; nothing else that a customer link can ask for,
-- no statement, and no passkey of a customer.
--
-- What a company keeps from a role (READ-SCOPE-1) is asked here, in the
-- functions that send, of every sender, whatever the page asked before.

-- 0353's grants of the ticks, with the one for sending (`roleChoiceGrants` is the twin).
CREATE OR REPLACE FUNCTION north_star_internal.staff_choice_grants(definition jsonb,role jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH ticks AS (
    SELECT coalesce(role->'choices','[]'::jsonb) AS t
     WHERE jsonb_typeof(role->'applicationPermissions')='array' AND jsonb_typeof(role->'choices')='array'
  ), active AS (
    SELECT n->>'entityId' AS id FROM jsonb_array_elements(coalesce(definition->'entities','[]')) n
     WHERE n->>'lifecycle' IS DISTINCT FROM 'retired'
  ), read AS (
    SELECT DISTINCT p #>> '{resource,targetId}' AS id FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
      JOIN active ON active.id=p #>> '{resource,targetId}'
     WHERE p->>'action'='read' AND p->>'lifecycle' IS DISTINCT FROM 'retired'
       AND role->'applicationPermissions' ? (p->>'permissionId')
  ), opened AS (
    SELECT id,north_star_internal.staff_record_mark(id) AS mark FROM active CROSS JOIN ticks
     WHERE t ? north_star_internal.staff_record_tick(id)
  ), pairs(permission,resource) AS (
    SELECT mark,id FROM opened
    UNION SELECT 'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost' FROM ticks WHERE t ? 'takeStock'
    UNION SELECT 'northstar.ledger:permission.own_result_read','northstar.ledger:capability.own_result' FROM ticks WHERE t ? 'ownResult'
    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.
    UNION SELECT 'northstar.roles:permission.adds_parties','northstar.roles:scope.adds_parties' FROM ticks WHERE t ? 'addParties' AND t ? 'customers'
    UNION SELECT 'northstar.roles:permission.prepares_month','northstar.roles:scope.prepares_month' FROM ticks WHERE t ? 'prepareMonth'
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT replace(read.id,':entity.',':permission.document_paper_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'makePapers'
    UNION SELECT replace(read.id,':entity.',':permission.document_send_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'sendPapers'
    UNION SELECT g.permission,g.resource FROM ticks CROSS JOIN LATERAL north_star_internal.staff_report_grants(definition,
        ARRAY(SELECT id FROM read UNION SELECT id FROM opened),
        ARRAY(SELECT split_part(id,':entity.',1)||':field.'||field FROM opened CROSS JOIN unnest(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']) field
          WHERE field LIKE split_part(id,':entity.',2)||'\_%'),false) g WHERE t ? 'reportFigures'
      -- Of a type opened by a tick alone, only the fields the tick shows.
      AND (g.resource NOT LIKE '%:field.%' OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
          JOIN read ON read.id=f #>> '{entity,targetId}' WHERE f->>'fieldId'=g.resource)
        OR split_part(g.resource,':field.',2)=ANY(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C"),'[]'::jsonb) FROM pairs
$$;

-- 0353's list of the parts that wait for a yes of their own where people sign in.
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
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person')),
      -- ROLE-SHARED-1: each of the two waits for a yes of its own beside it.
      ('rolePartiesAdd',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "addParties")')),
      ('roleMonthPrepare',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "prepareMonth")')),
      -- ROLE-SEND-1: and so does sending them, also where papers are open.
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")'))) part(name,stands)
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
        || @.kind == "ready" || @.kind == "takeBack" || @.kind == "condition"
        || @.kind == "moveLines" || @.kind == "rules")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.orWith')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BILL-ACCOUNT-1: nor lines that say which account they go to.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").lineAccounts')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;

-- What the live release keeps from which role (`compiledRoleReads`).
CREATE FUNCTION platform.live_role_reads() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT north_star_internal.booking_projection(i.tenant_id,i.environment_id,p.release_id,'queryCatalogPayload')->'roleReads'
    FROM platform.document_identity() i JOIN platform.active_release_pointers p USING(tenant_id,environment_id)),'[]'::jsonb)
$$;

-- The live roles by which this person reads records of a type in one company, by
-- the company's own keys. NULL: the design does not say which right reads one
-- (`recordReadQuery`), and then the answer is the stricter one.
CREATE FUNCTION platform.roles_that_read(app jsonb,type text,co text) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH named AS (
    SELECT DISTINCT o #>> '{readBack,targetId}' AS id FROM jsonb_array_elements(coalesce(app->'operations','[]')) o
      WHERE o->>'lifecycle' IS DISTINCT FROM 'retired' AND o #>> '{effect,kind}'='createRecordEffect'
        AND o #>> '{effect,entity,targetId}'=type
  ), plain AS (
    SELECT q #>> '{permission,targetId}' AS permission FROM jsonb_array_elements(coalesce(app->'queries','[]')) q
      WHERE q->>'queryType'='get' AND q->>'lifecycle' IS DISTINCT FROM 'retired' AND NOT q ? 'readModel'
        AND q #>> '{sourceEntity,targetId}'=type
        AND (NOT EXISTS(SELECT FROM named) OR q->>'queryId' IN (SELECT id FROM named))
  )
  SELECT ARRAY(SELECT DISTINCT coalesce(substring(r.role_key FROM '^staff-business:([a-z][a-z0-9-]*):[0-9a-f-]{36}$'),r.role_key)
      FROM platform.document_identity() i
      JOIN platform.current_policy_memberships m USING(tenant_id,environment_id,principal_id)
      JOIN platform.current_policy_roles r USING(tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
      JOIN plain ON plain.permission=g.permission_id
      WHERE m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
        AND g.resource_id=type AND (m.legal_entity_id IS NULL OR m.legal_entity_id::text=co))
    WHERE (SELECT count(*) FROM plain)=1 AND (SELECT count(*) FROM named)<=1
$$;

-- Whether this person sees only their own records of a type in one company: each
-- of their roles that reads it is kept to them. Not known: yes.
CREATE FUNCTION platform.only_own_records(reads jsonb,held text[],type text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object')
    AND NOT EXISTS(SELECT FROM unnest(held) k WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v
      WHERE v->>'entityId'=type AND v->>'roleKey'=k AND jsonb_typeof(v->'own')='object'))
$$;

-- Whether one record is somebody else's for this person (`ownRecordsFor`).
CREATE FUNCTION platform.record_kept_from_roles(co text,type text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; reads jsonb:=platform.live_role_reads(); held text[]; storage jsonb; plan jsonb; rel jsonb; stored uuid; BEGIN
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object') THEN RETURN false; END IF;
  SELECT * INTO i FROM platform.document_identity();
  held:=platform.roles_that_read(platform.document_app(i.tenant_id,i.environment_id),type,co);
  IF NOT platform.only_own_records(reads,held,type) THEN RETURN false; END IF;
  storage:=platform.document_storage(i.tenant_id,i.environment_id);
  FOR plan IN SELECT DISTINCT v->'own' FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object'
    AND (coalesce(cardinality(held),0)=0 OR v->>'roleKey'=ANY(held)) LOOP
    rel:=(SELECT x FROM jsonb_array_elements(storage->'relations') x WHERE x->>'relationId'=plan->>'relationId' AND x->>'sourceEntityId'=type);
    -- A line is asked through its record, never by itself.
    IF rel IS NULL OR plan ? 'parentRelationId' THEN RETURN true; END IF;
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',rel #>> '{relationColumn,physicalName}',
      (SELECT x->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId'=type))
      INTO stored USING i.tenant_id,i.environment_id,record_key;
    IF stored IS NULL OR stored IS DISTINCT FROM (SELECT l.record_id FROM north_star_internal.staff_linked_record_read() l
      WHERE l.entity_id=rel->>'targetEntityId') THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- Whether a paper shows this person something their roles do not: a hidden field
-- or figure, or a record that is not theirs (`keptFromRoles` and `mayOpen` of the
-- document gateway ask the same before a paper opens).
CREATE FUNCTION platform.paper_kept_from_roles(source jsonb,co text,entity text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; reads jsonb:=platform.live_role_reads(); app jsonb; parts jsonb; part jsonb; held text[]; printed text[]; type text; BEGIN
  IF reads='[]'::jsonb THEN RETURN false; END IF;
  IF source IS NULL OR platform.record_kept_from_roles(co,entity,record_key) THEN RETURN true; END IF;
  SELECT * INTO i FROM platform.document_identity();
  app:=platform.document_app(i.tenant_id,i.environment_id);
  parts:=(source->'queries') || coalesce(source->'linkedNames','[]');
  printed:=ARRAY(SELECT f->>'fieldId' FROM jsonb_array_elements(parts) q,jsonb_array_elements(q->'fields') f
    UNION SELECT x FROM jsonb_array_elements(parts) q,jsonb_array_elements_text(coalesce(q->'worked','[]') || coalesce(q->'compare','[]')) x);
  FOR type IN SELECT DISTINCT v->>'entityId' FROM jsonb_array_elements(reads) v,jsonb_array_elements_text(v->'hiddenFieldIds') f WHERE f=ANY(printed) LOOP
    held:=platform.roles_that_read(app,type,co);
    -- A role that shows a field only on its own records does not lift it for one that reads them all.
    IF EXISTS(SELECT FROM (SELECT DISTINCT f FROM jsonb_array_elements(reads) v,jsonb_array_elements_text(v->'hiddenFieldIds') f
        WHERE v->>'entityId'=type AND f=ANY(printed)) hidden
      WHERE NOT EXISTS(SELECT FROM unnest(held) k
        LEFT JOIN LATERAL (SELECT v #>> '{own,relationId}' AS relation FROM jsonb_array_elements(reads) v
          WHERE v->>'entityId'=type AND v->>'roleKey'=k) mine ON true
        WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND v->'hiddenFieldIds' ? hidden.f
          AND (v->>'roleKey'=k OR (mine.relation IS NOT NULL AND v #>> '{own,relationId}' IS DISTINCT FROM mine.relation))))) THEN RETURN true; END IF; END LOOP;
  FOR part IN SELECT q FROM jsonb_array_elements(parts) WITH ORDINALITY x(q,n) WHERE n>1 LOOP
    type:=part->>'entityId';
    IF part ? 'recordIds' THEN
      IF EXISTS(SELECT FROM jsonb_array_elements_text(part->'recordIds') one WHERE platform.record_kept_from_roles(co,type,one::uuid)) THEN RETURN true; END IF;
    -- The lines of a record that is theirs are theirs; those of a type kept by a link of its own are not.
    ELSIF EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object'
        AND (part ? 'path' OR NOT v->'own' ? 'parentRelationId'))
      AND platform.only_own_records(reads,platform.roles_that_read(app,type,co),type) THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- Whether this person may send papers of a type by the tick, in one company. The
-- paper itself is asked of `document_paper_by_tick` (0353), each time.
CREATE FUNCTION platform.paper_sender(co text,entity text,active_release uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.document_granted(co,replace(entity,':entity.',':permission.document_send_'),entity)
    AND platform.document_fields(co,entity,'paper',active_release) IS NOT NULL
$$;
-- Of the customer links, the tick sends those to read and to sign.
CREATE FUNCTION platform.contact_by_role(co text,entity text,link jsonb,active_release uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(link->>'entityId'=entity AND link #>> '{purpose,kind}' IN ('view','sign'),false) AND platform.paper_sender(co,entity,active_release)
$$;

-- The name of a contact as this person may see it: by the read of it (0116), by
-- the tick for customers, or by the mark for shared names. NULL: not shown.
CREATE FUNCTION platform.contact_name_shown(t uuid,e uuid,co uuid,contact_type text,contact_id uuid,release_key uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE target jsonb; caption text; BEGIN
  IF platform.record_kept_from_roles(co::text,contact_type,contact_id) THEN RETURN NULL; END IF;
  caption:=platform.contact_record_caption(t,e,co,contact_type,contact_id,release_key);
  IF caption IS NOT NULL OR split_part(contact_type,':entity.',2)<>'party' THEN RETURN caption; END IF;
  IF NOT platform.document_granted(co::text,north_star_internal.staff_record_mark(contact_type),contact_type)
    AND NOT EXISTS(SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING(tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants mark USING(tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(SELECT i.principal_id FROM platform.document_identity() i))
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND mark.revoked_at IS NULL AND g.revoked_at IS NULL
        AND (m.legal_entity_id IS NULL OR m.legal_entity_id=co)
        AND (mark.permission_id,mark.resource_id)=('northstar.runtime:permission.shared_names_read','northstar.runtime:scope.shared-names')
        AND (g.permission_id,g.resource_id)=(replace(contact_type,':entity.',':permission.')||'_read',contact_type)) THEN RETURN NULL; END IF;
  SELECT value INTO target FROM jsonb_array_elements(platform.document_storage(t,e)->'entities')
    WHERE value->>'entityId'=contact_type AND value->>'lifecycle'='active' AND NOT value ? 'legalEntity';
  IF target IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT left(%I,160) FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL',
    (SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c WHERE split_part(c->>'canonicalFieldId',':field.',2)='party_name'),
    target->>'physicalTableName') INTO caption USING t,e,contact_id;
  RETURN caption; END $$;
REVOKE ALL ON FUNCTION platform.live_role_reads(),platform.roles_that_read(jsonb,text,text),platform.only_own_records(jsonb,text[],text),
  platform.record_kept_from_roles(text,text,uuid),platform.paper_kept_from_roles(jsonb,text,text,uuid),platform.paper_sender(text,text,uuid),
  platform.contact_by_role(text,text,jsonb,uuid),platform.contact_name_shown(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;

-- What only the application knows of a paper: an agreed price, or one that tells
-- what an item costs, is kept back by a person's own reads and not by a role
-- (`fieldsWithheldFrom`). So the document gateway asks all of it (`mayOpen`)
-- before a paper opens by the tick, and notes here that it did open: for this
-- person, under this release and these rights. Nothing is sent by the tick
-- without a note that still stands. Any change of rights or design ends it.
CREATE TABLE platform.paper_openings (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, principal_id uuid NOT NULL, version_id uuid NOT NULL,
  release_id uuid NOT NULL, fence bigint NOT NULL, policy_version bigint NOT NULL,
  noted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,principal_id,version_id),
  FOREIGN KEY (tenant_id,environment_id,version_id) REFERENCES platform.document_versions (tenant_id,environment_id,version_id)
);
ALTER TABLE platform.paper_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.paper_openings FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_paper_openings ON platform.paper_openings USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.paper_openings FROM PUBLIC;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.paper_openings
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
-- The rights a question is asked under, read before it is asked.
CREATE FUNCTION platform.paper_opening_rights() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.policy_version FROM platform.document_identity() i JOIN platform.current_policy_epochs x USING(tenant_id,environment_id)
$$;
-- Written by the document gateway alone, of its own person, once it was answered yes.
CREATE FUNCTION platform.paper_opening_note(co uuid,entity text,record_key uuid,version uuid,released uuid,held bigint,rights bigint) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.paper_openings AS x (tenant_id,environment_id,principal_id,version_id,release_id,fence,policy_version)
    SELECT i.tenant_id,i.environment_id,i.principal_id,v.version_id,released,held,rights
      FROM platform.document_identity() i JOIN platform.document_versions v USING(tenant_id,environment_id)
      WHERE (v.owner_scope,v.entity_id,v.record_id,v.version_id)=(co::text,entity,record_key,version) AND platform.paper_sender(co::text,entity)
    ON CONFLICT (tenant_id,environment_id,principal_id,version_id) DO UPDATE
      SET release_id=excluded.release_id,fence=excluded.fence,policy_version=excluded.policy_version,noted_at=excluded.noted_at
$$;
CREATE FUNCTION platform.paper_opening_stands(version uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_identity() i
    JOIN platform.paper_openings x USING(tenant_id,environment_id,principal_id)
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id,release_id,fence)
    JOIN platform.current_policy_epochs e USING(tenant_id,environment_id,policy_version)
    JOIN platform.document_versions v USING(tenant_id,environment_id,version_id)
    WHERE x.version_id=version AND x.noted_at>clock_timestamp()-interval '1 hour'
      -- A paper signed since no longer opens by the tick alone.
      AND EXISTS(SELECT FROM platform.document_paper_shown(v.owner_scope,v.entity_id,v.record_id,version)))
$$;
REVOKE ALL ON FUNCTION platform.paper_opening_rights(),platform.paper_opening_note(uuid,text,uuid,uuid,uuid,bigint,bigint),
  platform.paper_opening_stands(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.paper_opening_rights(),platform.paper_opening_note(uuid,text,uuid,uuid,uuid,bigint,bigint) TO north_star_runtime;

-- 0130's recipient, for who may issue links as before or sends by the tick.
CREATE OR REPLACE FUNCTION platform.contact_recipient(t uuid,e uuid,co uuid,definition text,record_key uuid,actor uuid)
RETURNS TABLE(entity text,contact_type text,contact_id uuid,link jsonb,release_id uuid,fence bigint)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb; target jsonb; recipient jsonb; rel jsonb; BEGIN
  SELECT p.release_id,p.fence INTO release_id,fence FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,release_id)->'customerLinks')
    WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}' IN ('view','decide','submitFiles','sign');
  entity:=link->>'entityId';
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
    set_config('north_star.principal_id',actor::text,true);
  IF link IS NULL OR NOT EXISTS(SELECT FROM platform.staff_accounts a WHERE
    (a.tenant_id,a.environment_id,a.principal_id)=(t,e,actor) AND a.status='active' FOR SHARE)
    OR NOT ((platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
        AND platform.document_fields(co::text,entity,'view',release_id) IS NOT NULL)
      OR platform.contact_by_role(co::text,entity,link,release_id))
    OR platform.record_kept_from_roles(co::text,entity,record_key) THEN RETURN; END IF;
  storage:=platform.document_storage(t,e);
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  SELECT value INTO rel FROM jsonb_array_elements(storage->'relations') WHERE value->>'relationId'=link->>'contactRelationId'
    AND value->>'sourceEntityId'=entity AND value->>'ownership'='reference';
  contact_type:=rel->>'targetEntityId';
  SELECT value INTO recipient FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=contact_type
    AND value->>'lifecycle'='active' AND value->>'storageClass'='dedicatedTable';
  IF target IS NULL OR recipient IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
    AND %I=$3 AND %I=$4 AND %I IS NULL FOR SHARE',rel #>> '{relationColumn,physicalName}',target->>'physicalTableName',
    target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}',target #>> '{archive,archivedAtColumn}')
    INTO contact_id USING t,e,co,record_key;
  IF contact_id IS NULL OR platform.document_record_revision(t,e,storage,contact_type,
    CASE WHEN recipient ? 'legalEntity' THEN co::text ELSE 'shared' END,contact_id,NULL,NULL,true) IS NULL THEN RETURN; END IF;
  RETURN NEXT; END $$;

-- The rights that sent a paper by a link before the tick, of 0349's check: files,
-- the whole paper with its company, and each printed field for a customer. A link
-- that is read for days is asked as READ-LINK-90-1 asks it (0366): its paper as sent.
CREATE FUNCTION platform.contact_sent_as_before(g platform.contact_grants) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_versions v WHERE
    (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id)
    AND platform.document_granted(g.company_id::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
    AND platform.document_fields(g.company_id::text,g.entity_id,'download',g.release_id) IS NOT NULL
    AND platform.document_generated_allowed(platform.contact_frozen_source(g,v.generated_source),v.release_id,g.company_id::text,g.entity_id,g.record_id,false)
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') ||
      coalesce(v.generated_source->'linkedNames','[]') || jsonb_build_array(v.generated_source->'companyBrandSource')) q,jsonb_array_elements(q->'fields') f
      WHERE NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(f->>'fieldId'),f->>'fieldId'))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(coalesce(v.generated_source #> '{queries,0,worked}','[]')) figure
      WHERE NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(figure),figure)))
$$;
REVOKE ALL ON FUNCTION platform.contact_sent_as_before(platform.contact_grants) FROM PUBLIC;

-- 0349's check of what a customer's link shows, of the person who sends it: at
-- the press, and whenever the customer opens it.
CREATE OR REPLACE FUNCTION platform.contact_version_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_versions v WHERE
    (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
    AND (v.scan_policy_version<>'northstar.document-scanner.local-demo/v1' OR
      NOT EXISTS(SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot'))
    AND v.generated_source IS NOT NULL AND v.generated_source->>'templateId'=link #>> '{purpose,templateId}'
    -- A paper with parts left out is for use inside the company.
    AND NOT v.generated_source ? 'leftOut'
    AND v.generated_source->>'revisionId'=link #>> '{purpose,revisionId}'
    -- Made for the one this record named before: his figures, and his name.
    AND NOT platform.contact_paper_ended(v)
    AND link #> '{purpose,includeCompanyName}'='true'::jsonb
    AND NOT platform.paper_kept_from_roles(v.generated_source,g.company_id::text,g.entity_id,g.record_id)
    -- ROLE-SEND-1: by the tick, the paper is asked as it is opened by it.
    AND (platform.contact_sent_as_before(g) OR (platform.contact_by_role(g.company_id::text,g.entity_id,link,g.release_id)
      AND platform.document_paper_by_tick(platform.contact_frozen_source(g,v.generated_source),v.release_id,g.company_id::text,g.entity_id,g.record_id,false)))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') || coalesce(v.generated_source->'linkedNames','[]')) q,
      jsonb_array_elements(q->'fields') f WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? (f->>'fieldId')))
    -- A figure the record works out is disclosed as a printed field is.
    AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(coalesce(v.generated_source #> '{queries,0,worked}','[]')) figure
      WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? figure)))
$$;

-- Whether this person sends this version by the tick alone, so that the document
-- gateway has to ask whether it opens for them.
CREATE FUNCTION platform.contact_paper_asks(co uuid,entity text,record_key uuid,version uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; BEGIN
  SELECT i.tenant_id,i.environment_id INTO g.tenant_id,g.environment_id FROM platform.document_identity() i;
  g.company_id:=co; g.entity_id:=entity; g.record_id:=record_key; g.version_id:=version;
  RETURN platform.contact_sent_as_before(g) IS NOT TRUE; END $$;
REVOKE ALL ON FUNCTION platform.contact_paper_asks(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_paper_asks(uuid,text,uuid,uuid) TO north_star_runtime;

-- 0130's terms of a link, its replacement and its withdrawal.
CREATE OR REPLACE FUNCTION platform.contact_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,
  record_key uuid,version_key uuid,action text,prior uuid,epoch uuid,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; binding record; a platform.contact_accounts; g platform.contact_grants; previous platform.contact_grants; replay platform.contact_grants;
  observed timestamptz; caption_release uuid; publication platform.document_versions; request jsonb; earlier jsonb; by_role boolean; shown_as text; BEGIN
  observed:=platform.staff_observed_time();
  SELECT s.principal_id INTO actor FROM platform.staff_sessions s JOIN platform.staff_accounts acc
    USING(tenant_id,environment_id,principal_id) WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,staff)
    AND acc.status='active' AND s.revoked_at IS NULL AND observed>=s.last_activity
    AND observed<least(s.absolute_deadline,s.last_activity+interval '30 minutes')
    AND (acc.decisions_after IS NULL OR observed>=acc.decisions_after) FOR SHARE OF s,acc;
  IF actor IS NULL OR NOT EXISTS(SELECT FROM platform.contact_realms r
    WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE) THEN RETURN NULL; END IF;
  IF action NOT IN ('enroll-start','recover','issue','reissue','revoke') THEN RETURN NULL; END IF;
  -- A sign invitation is issued only by Request signature, which points the obligation.
  IF action='issue' AND EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e)->'customerLinks') l
    WHERE l->>'definitionId'=definition AND l #>> '{purpose,kind}'='sign') THEN RETURN NULL; END IF;
  -- A confirmed issue uses its review ID as the immutable grant ID.
  PERFORM pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  SELECT * INTO replay FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF FOUND AND (action NOT IN ('issue','reissue') OR
    (replay.tenant_id,replay.environment_id,replay.company_id,replay.issuer_id,replay.record_id,replay.definition_id,
     replay.version_id,replay.predecessor,replay.restore_generation) IS DISTINCT FROM
    (t,e,co,actor,record_key,definition,version_key,prior,epoch)) THEN RETURN NULL; END IF;
  IF prior IS NOT NULL THEN
    SELECT * INTO previous FROM platform.contact_grants x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,
      x.record_id,x.definition_id)=(t,e,co,prior,record_key,definition);
    IF NOT FOUND OR action NOT IN ('revoke','reissue') THEN RETURN NULL; END IF;
    IF action='reissue' THEN
      PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,previous.issuer_id) FOR SHARE; END IF;
    SELECT * INTO STRICT a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
      (t,e,co,previous.account_id) FOR UPDATE;
    SELECT * INTO previous FROM platform.contact_grants WHERE grant_id=prior FOR NO KEY UPDATE;
    IF previous.revoked_at IS NOT NULL AND replay.grant_id IS NULL THEN RETURN NULL; END IF;
    IF action='reissue' AND replay.grant_id IS NULL AND NOT platform.signature_reissue_allowed(prior,version_key) THEN RETURN NULL; END IF;
    IF action='revoke' THEN
      PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
        set_config('north_star.principal_id',actor::text,true);
      SELECT release_id INTO caption_release FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
      PERFORM FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
      -- ROLE-SEND-1: or a link this role may send, of a paper it opens itself.
      by_role:=EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e,caption_release)->'customerLinks') l
        JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
          (t,e,co::text,previous.entity_id,record_key,previous.version_id)
        WHERE l->>'definitionId'=definition AND platform.contact_by_role(co::text,previous.entity_id,l)
          AND platform.document_paper_by_tick(platform.contact_frozen_source(previous,v.generated_source),v.release_id,co::text,previous.entity_id,record_key,false)
          AND NOT platform.paper_kept_from_roles(v.generated_source,co::text,previous.entity_id,record_key));
      IF NOT (by_role OR (platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
          AND platform.document_fields(co::text,previous.entity_id,'view') IS NOT NULL))
        OR platform.record_kept_from_roles(co::text,previous.entity_id,record_key)
        OR platform.document_record_revision(t,e,platform.document_storage(t,e),previous.entity_id,co::text,record_key,NULL,NULL,true) IS NULL
        THEN RETURN NULL; END IF;
      IF previous.version_id IS NOT NULL THEN
        SELECT * INTO STRICT publication FROM platform.document_versions v WHERE
          (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
          (t,e,co::text,previous.entity_id,record_key,previous.version_id); END IF;
      RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'entity',previous.entity_id,'definition',definition,
        'record',record_key,'recordLabel',platform.contact_record_caption(t,e,co,previous.entity_id,record_key,caption_release),
        'recipient',a.contact_id,'recipientLabel',platform.contact_name_shown(t,e,co,a.contact_type,a.contact_id,caption_release),
        'account',a.account_id,'version',previous.version_id,'file',
        CASE WHEN previous.version_id IS NULL THEN NULL
          WHEN by_role OR platform.document_generated_allowed(publication.generated_source,publication.release_id,co::text,previous.entity_id,record_key,false)
          THEN publication.file_name ELSE previous.version_id::text END,'predecessor',prior,'restore',epoch,
        'expires',extract(epoch FROM previous.expires_at)); END IF;
  ELSIF action IN ('revoke','reissue') THEN RETURN NULL; END IF;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,co,definition,record_key,actor);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.contact_accounts x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.contact_type,x.contact_id)=(t,e,co,binding.contact_type,binding.contact_id) FOR UPDATE;
  IF action='enroll-start' AND a.account_id IS NOT NULL OR action<>'enroll-start' AND a.account_id IS NULL THEN RETURN NULL; END IF;
  IF action IN ('enroll-start','recover') AND NOT platform.document_granted(co::text,
    'northstar.contacts:permission.enroll','northstar.contacts:resource.links') THEN RETURN NULL; END IF;
  IF action IN ('issue','reissue') THEN
    IF NOT EXISTS(SELECT FROM platform.contact_credentials k WHERE k.restore_generation=epoch AND (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)=
      (t,e,co,a.account_id,a.generation)) THEN RETURN NULL; END IF;
    IF replay.grant_id IS NOT NULL THEN
      IF (platform.contact_live_grant(request_key,epoch,a.account_id)).grant_id IS NULL THEN RETURN NULL; END IF;
    ELSIF action='reissue' AND (platform.contact_live_grant(prior,epoch,a.account_id)).grant_id IS NULL THEN RETURN NULL; END IF;
    -- Checking the original issuer may have installed its authority in the transaction.
    PERFORM set_config('north_star.principal_id',actor::text,true);
    g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
    g.release_id:=binding.release_id;
    IF binding.link #>> '{purpose,kind}'='submitFiles' THEN
      IF version_key IS NOT NULL OR NOT platform.contact_upload_allowed(g,binding.link) THEN RETURN NULL; END IF;
      request:=binding.link #> '{purpose,categoryIds}';
    ELSE
      SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
        (t,e,co::text,binding.entity,record_key,version_key);
      IF NOT FOUND THEN RETURN NULL; END IF;
      g.version_id:=version_key; g.digest:=publication.digest;
      -- ROLE-SEND-1: by the tick, only what the gateway just found to open for this person.
      IF NOT platform.contact_version_allowed(g,binding.link)
        OR NOT (platform.contact_sent_as_before(g) OR platform.paper_opening_stands(version_key)) THEN RETURN NULL; END IF;
      -- Other papers of this record that the same person can still read once this one is sent.
      SELECT jsonb_agg(jsonb_build_object('sent',platform.contact_day(x.issued_at,platform.contact_zone(x)),
        'until',platform.contact_day(x.expires_at,platform.contact_zone(x))) ORDER BY x.issued_at,x.grant_id) INTO earlier FROM platform.contact_grants x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id,x.entity_id,x.record_id)=(t,e,co,a.account_id,binding.entity,record_key)
          AND x.readable_days IS NOT NULL AND x.version_id<>version_key AND x.grant_id<>request_key AND x.grant_id IS DISTINCT FROM prior
          AND x.revoked_at IS NULL AND x.expires_at>observed AND (x.release_id,x.fence)=(binding.release_id,binding.fence); END IF; END IF;
  shown_as:=platform.contact_name_shown(t,e,co,binding.contact_type,binding.contact_id,binding.release_id);
  -- ROLE-SEND-1: who sends by the tick reads to whom it goes, or does not send.
  IF shown_as IS NULL AND NOT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,
    'recipient',binding.contact_id,'recipientLabel',shown_as,
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,'generation',a.generation,'label',binding.link->>'label',
    'definition',definition,'entity',binding.entity,'record',record_key,'version',publication.version_id,'file',publication.file_name,
    'digest',publication.digest,'release',binding.release_id,'fence',binding.fence,'predecessor',prior,
    'hours',coalesce((binding.link->>'readableDays')::integer*24,(binding.link->>'maximumLifetimeHours')::integer),'restore',epoch)
    || CASE WHEN binding.link ? 'readableDays' AND binding.link #>> '{purpose,kind}'='decide'
      THEN jsonb_build_object('answerHours',(binding.link->>'maximumLifetimeHours')::integer) ELSE '{}'::jsonb END
    || CASE WHEN earlier IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('earlier',earlier) END
    || CASE WHEN request IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('request',request) END; END $$;

-- 0138's request for a signature.
CREATE OR REPLACE FUNCTION platform.signature_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,record_key uuid,
  version_key uuid,action text,prior uuid,epoch uuid,request_key uuid,reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; actor_name text; observed timestamptz; peek record; binding record; a platform.contact_accounts;
  replay platform.contact_grants; publication platform.document_versions; o platform.signature_obligations; g platform.contact_grants;
  original platform.signature_outcomes; app jsonb; slot jsonb; link jsonb; release uuid; body jsonb; shown_as text; BEGIN
  observed:=platform.staff_observed_time();
  SELECT s.principal_id,acc.display_name INTO actor,actor_name FROM platform.staff_sessions s JOIN platform.staff_accounts acc
    USING(tenant_id,environment_id,principal_id) WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,staff)
    AND acc.status='active' AND s.revoked_at IS NULL AND observed>=s.last_activity
    AND observed<least(s.absolute_deadline,s.last_activity+interval '30 minutes')
    AND (acc.decisions_after IS NULL OR observed>=acc.decisions_after) FOR SHARE OF s,acc;
  IF actor IS NULL OR action NOT IN ('request-signature','void-signature') OR NOT EXISTS(SELECT FROM platform.contact_realms r
    WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  IF action='void-signature' THEN
    IF prior IS NULL OR reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500 THEN RETURN NULL; END IF;
    SELECT * INTO original FROM platform.signature_outcomes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.outcome_id)=(t,e,co,prior);
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id;
    IF original.outcome_id IS NULL OR o.record_id<>record_key OR o.definition_id<>definition THEN RETURN NULL; END IF;
    SELECT p.release_id INTO release FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
    PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
    SELECT * INTO publication FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.version_id)=(t,e,original.version_id);
    IF platform.signature_lock_record(t,e,co,o.entity_id,o.record_id,publication.generated_source) IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id FOR UPDATE;
    PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
      set_config('north_star.principal_id',actor::text,true);
    -- Only the current, unvoided signature of a complete obligation can be voided.
    IF original.kind<>'signed' OR o.status<>'complete' OR original.pointer_revision<>o.pointer_revision
      OR EXISTS(SELECT FROM platform.signature_outcomes x WHERE x.voids=original.outcome_id)
      OR NOT platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments')
      OR NOT platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      THEN RETURN NULL; END IF;
    body:=(convert_from(original.receipt,'UTF8')::jsonb - ARRAY['receiptId','occurredAt']) || jsonb_build_object('kind','voided',
      'signer',jsonb_build_object('kind','staff','principalId',actor::text,'displayName',actor_name,'roleId',NULL,'roleLabel',NULL,
        'capacityLabel',NULL,'onBehalfOf',NULL),'capture',NULL,'authentication',NULL,'issuedVia',NULL,'reason',btrim(reason),
      'voids',jsonb_build_object('receiptId',original.outcome_id::text,'receiptSha256',original.receipt_sha256));
    RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'definition',definition,'record',record_key,
      'outcome',original.outcome_id,'pointer',o.pointer_revision,'release',release,'restore',epoch,'receipt',body); END IF;
  -- Request signature: the recipient is learned without locks, then the
  -- account, release, policy, lines, company, header and obligation are locked
  -- in that order and the recipient is checked again under them.
  SELECT * INTO replay FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF prior IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO peek FROM platform.signature_recipient_peek(t,e,co,definition,record_key);
  IF peek.contact_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.contact_accounts x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.contact_type,x.contact_id)=(t,e,co,peek.contact_type,peek.contact_id) FOR UPDATE;
  IF a.account_id IS NULL OR NOT EXISTS(SELECT FROM platform.contact_credentials k WHERE k.restore_generation=epoch
    AND (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)=(t,e,co,a.account_id,a.generation)) THEN RETURN NULL; END IF;
  SELECT p.release_id INTO release FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  app:=platform.document_app(t,e,release);
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks') WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}'='sign';
  slot:=platform.signature_slot(app,link #>> '{purpose,fieldId}');
  SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
    (t,e,co::text,link->>'entityId',record_key,version_key);
  -- S2 [A4]: a retired slot takes no new request, whatever its links say.
  IF slot IS NULL OR slot->>'lifecycle' IS NOT NULL OR publication.version_id IS NULL
    OR slot #>> '{source,templateId}' IS DISTINCT FROM link #>> '{purpose,templateId}'
    OR platform.signature_lock_record(t,e,co,link->>'entityId',record_key,publication.generated_source) IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entity_id,x.record_id,x.field_id)=
    (t,e,co,link->>'entityId',record_key,link #>> '{purpose,fieldId}') FOR UPDATE;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,co,definition,record_key,actor);
  IF NOT FOUND OR (binding.contact_type,binding.contact_id,binding.release_id) IS DISTINCT FROM (peek.contact_type,peek.contact_id,release)
    -- A complete obligation needs a void first.
    OR (o.obligation_id IS NOT NULL AND o.status NOT IN ('open','voided'))
    OR NOT (platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      OR platform.contact_by_role(co::text,link->>'entityId',link,release)) THEN RETURN NULL; END IF;
  IF replay.grant_id IS NOT NULL AND (replay.tenant_id,replay.environment_id,replay.company_id,replay.issuer_id,replay.record_id,
    replay.definition_id,replay.version_id,replay.restore_generation,replay.obligation_id) IS DISTINCT FROM (t,e,co,actor,record_key,definition,version_key,epoch,o.obligation_id)
    THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.principal_id',actor::text,true);
  g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
  g.version_id:=version_key; g.digest:=publication.digest; g.release_id:=binding.release_id;
  -- ROLE-SEND-1: by the tick, only what the gateway just found to open for this person.
  IF NOT platform.contact_version_allowed(g,binding.link)
    OR NOT (platform.contact_sent_as_before(g) OR platform.paper_opening_stands(version_key)) THEN RETURN NULL; END IF;
  -- S2 C12 [K6]: the slot's (consentId, revision) was stored earlier with other words.
  IF EXISTS(SELECT FROM platform.consent_text_revisions x WHERE (x.tenant_id,x.environment_id,x.consent_id,x.revision)=
    (t,e,slot #>> '{consent,consentId}',(slot #>> '{consent,revision}')::integer)
    AND platform.signature_json(x.canonical_bytes) IS DISTINCT FROM slot->'consent') THEN
    RETURN jsonb_build_object('refusal','consent-revision-taken','revision',(slot #>> '{consent,revision}')::integer,
      'title',slot #>> '{consent,title}'); END IF;
  shown_as:=platform.contact_name_shown(t,e,co,binding.contact_type,binding.contact_id,binding.release_id);
  -- ROLE-SEND-1: who sends by the tick reads to whom it goes, or does not send.
  IF shown_as IS NULL AND NOT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,'recipient',binding.contact_id,
    'recipientLabel',shown_as,
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,
    'generation',a.generation,'label',binding.link->>'label','definition',definition,'entity',binding.entity,'record',record_key,
    'version',publication.version_id,'file',publication.file_name,'digest',publication.digest,'release',binding.release_id,
    'fence',binding.fence,'hours',(binding.link->>'maximumLifetimeHours')::integer,'restore',epoch,
    'field',link #>> '{purpose,fieldId}','consent',slot->'consent','pointer',coalesce(o.pointer_revision,0)); END $$;

-- 0116's buttons for links: never on a record that is somebody else's.
CREATE OR REPLACE FUNCTION platform.contact_command_authority(co uuid,entity text,record_key uuid)
RETURNS TABLE(can_issue boolean,can_enroll boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links'),
    platform.document_granted(co::text,'northstar.contacts:permission.enroll','northstar.contacts:resource.links')
    FROM platform.document_identity() i WHERE platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
      AND NOT platform.record_kept_from_roles(co::text,entity,record_key)
$$;

-- Whether this person may send this link of this record, as before or by the tick.
CREATE FUNCTION platform.contact_may_send(co uuid,entity text,record_key uuid,definition text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT can_issue FROM platform.contact_command_authority(co,entity,record_key)),false)
    OR EXISTS(SELECT FROM platform.document_identity() i,jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') l
      WHERE l->>'definitionId'=definition AND platform.contact_by_role(co::text,entity,l)
        AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
        AND NOT platform.record_kept_from_roles(co::text,entity,record_key))
$$;
REVOKE ALL ON FUNCTION platform.contact_may_send(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_may_send(uuid,text,uuid,text) TO north_star_runtime;

-- 0324's papers that can be sent by a link.
CREATE OR REPLACE FUNCTION platform.contact_publications(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(version_id uuid,file_name text,issued_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.version_id,v.file_name,v.created_at FROM platform.document_identity() i
    JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
    WHERE d->>'definitionId'=definition AND d->>'entityId'=entity
      AND (v.owner_scope,v.record_id,v.entity_id)=(co::text,record_key,entity)
      AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
      AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'
      AND NOT v.generated_source ? 'leftOut'
      AND NOT platform.contact_paper_ended(v)
      AND ((platform.document_fields(co::text,entity,'download') IS NOT NULL
        AND platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
        AND platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false))
        OR (platform.contact_by_role(co::text,entity,d)
          AND platform.document_paper_by_tick(v.generated_source,v.release_id,co::text,entity,record_key,false)))
      AND NOT platform.paper_kept_from_roles(v.generated_source,co::text,entity,record_key)
    ORDER BY v.created_at DESC,v.version_id LIMIT 20
$$;

-- 0324's reason why a newer one is not offered.
CREATE OR REPLACE FUNCTION platform.contact_left_out(co uuid,entity text,record_key uuid,definition text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT v.generated_source ? 'leftOut' FROM platform.document_identity() i
    JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
    WHERE d->>'definitionId'=definition AND d->>'entityId'=entity
      AND (v.owner_scope,v.record_id,v.entity_id)=(co::text,record_key,entity)
      AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
      AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'
      AND platform.contact_may_send(co,entity,record_key,definition)
    ORDER BY v.created_at DESC,v.version_id LIMIT 1),false)
$$;

-- 0128's open links of a record, which can be withdrawn.
CREATE OR REPLACE FUNCTION platform.contact_outstanding_grants(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(id uuid,recipient text,publication text,version uuid,standing text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.grant_id,coalesce(platform.contact_name_shown(g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text),
    CASE WHEN g.version_id IS NULL THEN 'File request'
      WHEN opens.by_role OR platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
      THEN v.file_name ELSE g.version_id::text END,g.version_id,
    CASE WHEN g.readable_days IS NOT NULL THEN 'sent on '||platform.contact_day(g.issued_at,platform.contact_zone(g))||
      CASE WHEN g.answers_until IS NOT NULL AND platform.contact_grant_answers(g,platform.staff_observed_time()) AND NOT platform.contact_grant_answered(g)
        THEN ', can be answered until '||platform.contact_moment(g.answers_until,platform.contact_zone(g)) ELSE ', only to read' END||
      ', can be read until '||platform.contact_moment(g.expires_at,platform.contact_zone(g)) END FROM platform.document_identity() i
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    JOIN platform.contact_grants g USING(tenant_id,environment_id,release_id,fence)
    JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
    JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation)
    LEFT JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.version_id)=(g.tenant_id,g.environment_id,co::text,g.version_id)
    -- By the tick: the links of papers this person opens, and no others.
    CROSS JOIN LATERAL (SELECT coalesce(platform.paper_sender(co::text,entity)
      AND platform.document_paper_by_tick(platform.contact_frozen_source(g,v.generated_source),v.release_id,co::text,entity,record_key,false)
      AND NOT platform.paper_kept_from_roles(v.generated_source,co::text,entity,record_key),false) AS by_role OFFSET 0) opens
    WHERE (g.company_id,g.entity_id,g.record_id,g.definition_id)=(co,entity,record_key,definition)
      AND (g.version_id IS NULL OR v.version_id IS NOT NULL)
      AND g.revoked_at IS NULL AND g.expires_at>platform.staff_observed_time()
      AND ((SELECT can_issue FROM platform.contact_command_authority(co,entity,record_key))
        OR (opens.by_role AND platform.contact_may_send(co,entity,record_key,definition)))
    ORDER BY g.issued_at,g.grant_id
$$;

-- 0116's history of a record's links, with whom each was for, and for who sends by
-- the tick.
DROP FUNCTION platform.contact_record_activity(uuid,text,uuid);
CREATE FUNCTION platform.contact_record_activity(co uuid,entity text,record_key uuid)
RETURNS TABLE(event_id uuid,event_type text,actor_id uuid,grant_id uuid,version_id uuid,occurred_at timestamptz,definition_id text,actor_label text,recipient_label text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT ev.event_id,ev.event_type,ev.actor_id,ev.grant_id,ev.version_id,ev.occurred_at,ev.definition_id,
    coalesce(staff.display_name,platform.contact_record_caption(ev.tenant_id,ev.environment_id,co,ca.contact_type,ca.contact_id,p.release_id)),
    (SELECT platform.contact_name_shown(ev.tenant_id,ev.environment_id,co,whom.contact_type,whom.contact_id,p.release_id) FROM platform.contact_accounts whom
      WHERE (whom.tenant_id,whom.environment_id,whom.company_id,whom.account_id)=(ev.tenant_id,ev.environment_id,ev.company_id,ev.account_id))
    FROM platform.document_identity() i
    JOIN platform.contact_access_events ev USING(tenant_id,environment_id)
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    LEFT JOIN platform.staff_accounts staff ON (staff.tenant_id,staff.environment_id,staff.principal_id)=(ev.tenant_id,ev.environment_id,ev.actor_id)
    LEFT JOIN platform.contact_accounts ca ON (ca.tenant_id,ca.environment_id,ca.company_id,ca.account_id)=(ev.tenant_id,ev.environment_id,ev.company_id,ev.actor_id)
    WHERE (ev.company_id,ev.entity_id,ev.record_id)=(co,entity,record_key)
      AND (platform.document_fields(co::text,entity,'view') IS NOT NULL OR platform.paper_sender(co::text,entity)) AND platform.document_record_revision(i.tenant_id,
        i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
    ORDER BY ev.occurred_at DESC,ev.event_id LIMIT 50
$$;
REVOKE ALL ON FUNCTION platform.contact_record_activity(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_record_activity(uuid,text,uuid) TO north_star_runtime;

-- 0130's parties of a receipt: the company by the name its papers print, where
-- the link was sent by the tick, which reads no company.
CREATE OR REPLACE FUNCTION platform.signature_parties(t uuid,e uuid,co uuid,entity text,record_key uuid,release uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE master text; app jsonb:=platform.document_app(t,e,release); caption text; BEGIN
  SELECT value->>'entityId' INTO master FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') WHERE value ? 'legalEntityMaster';
  caption:=platform.contact_record_caption(t,e,co,entity,record_key,release);
  RETURN jsonb_build_object(
    'company',jsonb_build_object('id',co::text,'legalName',coalesce(platform.contact_record_caption(t,e,co,master,co,release),
      (SELECT p.name FROM platform.document_paper_company(co::text,entity) p),co::text)),
    'record',jsonb_build_object('entityId',entity,'recordId',record_key::text,'displayId',coalesce(caption,record_key::text),
      'label',coalesce((SELECT value->>'label' FROM jsonb_array_elements(app->'entities') WHERE value->>'entityId'=entity),entity))); END $$;

-- 0237's receipt, with the signer's name as the sender of the link sees it.
CREATE OR REPLACE FUNCTION platform.signature_sign_body(g platform.contact_grants,o platform.signature_obligations,c platform.signature_challenges,
  cer platform.contact_ceremonies,capture text,occurred text,outcome uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb:=platform.document_app(g.tenant_id,g.environment_id,g.release_id); link jsonb; slot jsonb; signer jsonb;
  v platform.document_versions; blob_length integer; served timestamptz; root text; a platform.contact_accounts; caption text; key bytea; parties jsonb; BEGIN
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  slot:=platform.signature_slot(app,o.field_id);
  SELECT value INTO signer FROM jsonb_array_elements(slot->'signers') WHERE (value->>'position')::int=c.position;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.version_id)=(g.tenant_id,g.environment_id,o.version_id);
  SELECT b.byte_length INTO blob_length FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,o.digest);
  SELECT x.occurred_at INTO served FROM platform.contact_access_events x WHERE x.event_id=c.disclose_event_id;
  SELECT r.content_hash INTO root FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=(g.tenant_id,g.environment_id,g.release_id);
  SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(g.tenant_id,g.environment_id,g.company_id,g.account_id);
  SELECT k.public_key INTO key FROM platform.contact_credentials k WHERE k.credential_id=cer.credential_id;
  caption:=coalesce(platform.contact_name_shown(g.tenant_id,g.environment_id,g.company_id,a.contact_type,a.contact_id,g.release_id),a.contact_id::text);
  IF slot IS NULL OR signer IS NULL OR v.version_id IS NULL OR blob_length IS NULL OR served IS NULL OR key IS NULL THEN RETURN NULL; END IF;
  parties:=platform.signature_parties(g.tenant_id,g.environment_id,g.company_id,g.entity_id,g.record_id,g.release_id);
  IF NOT platform.signature_title_disclosed(app,link) THEN
    parties:=jsonb_set(parties,'{record,displayId}',to_jsonb(g.record_id::text)); END IF;
  RETURN parties || jsonb_build_object(
    'schema','northstar.signature-receipt/v1','receiptId',outcome::text,'kind','signed','occurredAt',occurred,
    'slot',jsonb_build_object('fieldId',o.field_id,'label',slot->>'label','position',c.position,'pointerRevision',o.pointer_revision),
    'document',jsonb_build_object('versionId',o.version_id::text,'sha256',o.digest,'byteLength',blob_length,'fileName',v.file_name,
      'templateId',v.generated_source->>'templateId','templateRevisionId',v.generated_source->>'revisionId','releaseRoot',root,
      'servedAt',platform.signature_time_text(served)),
    'consent',(slot->'consent')||jsonb_build_object('sha256',o.consent_digest),
    'signer',jsonb_build_object('kind','contact','principalId',a.account_id::text,'displayName',caption,'roleId',signer->>'roleId',
      'roleLabel',signer->>'label','capacityLabel',signer->>'capacityLabel','onBehalfOf',caption),
    'capture',jsonb_build_object('kind','typedName','value',capture,'sha256',encode(sha256(convert_to(capture,'UTF8')),'hex')),
    'authentication',jsonb_build_object('method','webauthn-passkey','userVerified',true,'credentialId',cer.credential_id,
      'credentialPublicKey',platform.signature_b64u(key),'intent',convert_from(c.intent,'UTF8'),
      'authenticatorData',platform.signature_b64u(cer.authenticator_data),'clientDataJSON',platform.signature_b64u(cer.client_data_json),
      'signature',platform.signature_b64u(cer.assertion_signature)),
    'issuedVia',jsonb_build_object('grantId',g.grant_id::text,'definitionId',g.definition_id),
    'reason',NULL,'voids',NULL); END $$;

-- 0130's signature: that the record still stands as it was sent is asked by the
-- right the link was sent by. contact_live_grant above asked whose it is.
CREATE OR REPLACE FUNCTION platform.contact_sign(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  retry_key uuid,challenge bytea,receipt bytea,auth uuid)
RETURNS TABLE(outcome uuid,receipt_sha256 text,occurred_at text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; c platform.signature_challenges;
  cer platform.contact_ceremonies; v platform.document_versions; done platform.signature_outcomes; request bytea; observed timestamptz;
  proposed jsonb; occurred timestamptz; outcome_key uuid; slot jsonb; stored_consent jsonb; event uuid; invocation uuid; a platform.contact_accounts;
  credential platform.contact_credentials; BEGIN
  IF retry_key IS NULL OR challenge IS NULL OR octet_length(challenge)<>32 OR receipt IS NULL OR auth IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('contact-sign:'||t::text||':'||e::text||':'||retry_key::text,0));
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  request:=sha256(convert_to(jsonb_build_array(s.grant_id,s.authentication_id,encode(challenge,'hex'),auth)::text,'UTF8'));
  SELECT * INTO done FROM platform.signature_outcomes x WHERE (x.tenant_id,x.environment_id,x.request_key)=(t,e,retry_key);
  IF FOUND THEN
    -- An exact retry returns the stored receipt after live scope and the fence.
    g:=platform.contact_live_grant(s.grant_id,epoch);
    observed:=platform.staff_observed_time();
    IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at
      OR done.grant_id<>s.grant_id OR done.request_digest<>request THEN RETURN; END IF;
    RETURN QUERY SELECT done.outcome_id,done.receipt_sha256,platform.signature_time_text(done.occurred_at); RETURN; END IF;
  -- Lock order: issuer, account, grant, release, policy, lines, company, header, obligation, challenge, ceremony.
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
  PERFORM FROM platform.staff_accounts x WHERE (x.tenant_id,x.environment_id,x.principal_id)=(g.tenant_id,g.environment_id,g.issuer_id) FOR SHARE;
  PERFORM FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
    (g.tenant_id,g.environment_id,g.company_id,g.account_id) FOR UPDATE;
  PERFORM FROM platform.contact_grants x WHERE x.grant_id=g.grant_id FOR NO KEY UPDATE;
  PERFORM FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.version_id,x.digest)=
    (t,e,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest);
  IF v.version_id IS NULL OR g.obligation_id IS NULL
    OR platform.signature_lock_record(t,e,g.company_id,g.entity_id,g.record_id,v.generated_source) IS NULL THEN RETURN; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id FOR UPDATE;
  SELECT * INTO c FROM platform.signature_challenges x WHERE x.challenge_digest=challenge FOR UPDATE;
  SELECT * INTO cer FROM platform.contact_ceremonies x WHERE x.authentication_id=auth FOR UPDATE;
  g:=platform.contact_live_grant(s.grant_id,epoch); -- every grant term again, under the held locks
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN
    SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  slot:=platform.signature_slot(platform.document_app(t,e,g.release_id),o.field_id);
  SELECT convert_from(x.canonical_bytes,'UTF8')::jsonb INTO stored_consent FROM platform.consent_text_revisions x
    WHERE (x.tenant_id,x.environment_id,x.consent_digest)=(t,e,o.consent_digest);
  SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,g.company_id,g.account_id);
  SELECT * INTO credential FROM platform.contact_credentials x WHERE x.credential_id=cer.credential_id;
  proposed:=platform.signature_json(receipt);
  occurred:=platform.signature_time_parse(proposed->>'occurredAt');
  outcome_key:=CASE WHEN proposed->>'receiptId' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN (proposed->>'receiptId')::uuid END;
  IF (platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true)
      OR (platform.paper_sender(g.company_id::text,g.entity_id)
        AND platform.document_paper_by_tick(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true))) IS DISTINCT FROM true -- R6: the record's terms still match
    OR NOT platform.signature_grant_current(g) -- R2: the pointer, again under the obligation lock
    OR (c.version_id,c.digest,c.consent_digest) IS DISTINCT FROM (o.version_id,o.digest,o.consent_digest) -- R3: the exact version
    OR stored_consent IS DISTINCT FROM slot->'consent' OR slot IS NULL
    OR NOT EXISTS(SELECT FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(t,e,g.company_id::text,o.digest))
    OR c.consumed_at IS NOT NULL OR observed<c.issued_at OR observed>=c.expires_at OR c.outcome<>'sign'
    OR (c.handle_digest,c.grant_id,c.obligation_id) IS DISTINCT FROM (handle,g.grant_id,o.obligation_id)
    OR cer.purpose IS DISTINCT FROM 'sign' OR cer.challenge IS DISTINCT FROM platform.signature_b64u(challenge)
    OR cer.verified_at IS NULL -- R5: only a verified assertion signs
    OR cer.answered_at IS NULL OR cer.answered_at<observed-interval '5 minutes' OR cer.consumed_at IS NOT NULL
    OR cer.credential_id IS DISTINCT FROM s.credential_id OR cer.account_id IS DISTINCT FROM g.account_id OR cer.grant_id IS DISTINCT FROM g.grant_id
    OR credential.generation IS DISTINCT FROM a.generation OR credential.restore_generation IS DISTINCT FROM epoch
    OR o.status<>'open'
    -- The contact login proposes the time from the database clock; stored only within the bound.
    OR occurred IS NULL OR occurred<cer.answered_at OR occurred>observed OR occurred<observed-interval '5 seconds'
    OR outcome_key IS NULL OR proposed->'capture'->>'value' IS NULL
    OR encode(sha256(convert_to(proposed->'capture'->>'value','UTF8')),'hex')<>c.capture_digest
    OR proposed IS DISTINCT FROM platform.signature_sign_body(g,o,c,cer,proposed->'capture'->>'value',proposed->>'occurredAt',outcome_key) THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  UPDATE platform.signature_challenges x SET consumed_at=observed WHERE x.challenge_digest=c.challenge_digest;
  UPDATE platform.contact_ceremonies x SET consumed_at=observed WHERE x.authentication_id=cer.authentication_id;
  event:=platform.contact_grant_event(g,'sign',g.account_id,s.authentication_id);
  invocation:=platform.signature_trust_receipt(t,e,g.company_id,g.release_id,g.account_id,retry_key,
    'northstar.documents:operation.sign',g.entity_id,g.record_id,o.field_id,'open','complete',outcome_key,observed);
  INSERT INTO platform.signature_outcomes(tenant_id,environment_id,company_id,outcome_id,obligation_id,pointer_revision,position,kind,
    signer_account_id,contact_type,contact_id,display_name,role_id,role_label,capacity_label,on_behalf_of,version_id,digest,consent_digest,
    capture,capture_digest,authentication_id,intent,authenticator_data,client_data_json,assertion_signature,credential_id,credential_public_key,
    served_at,disclose_event_id,grant_id,request_key,request_digest,release_id,fence,occurred_at,receipt,receipt_sha256,event_id,invocation_id)
    SELECT t,e,g.company_id,outcome_key,o.obligation_id,o.pointer_revision,c.position,'signed',g.account_id,a.contact_type,a.contact_id,
      proposed #>> '{signer,displayName}',proposed #>> '{signer,roleId}',proposed #>> '{signer,roleLabel}',proposed #>> '{signer,capacityLabel}',
      proposed #>> '{signer,onBehalfOf}',o.version_id,o.digest,o.consent_digest,proposed->'capture',c.capture_digest,cer.authentication_id,c.intent,
      cer.authenticator_data,cer.client_data_json,cer.assertion_signature,cer.credential_id,credential.public_key,ev.occurred_at,c.disclose_event_id,
      g.grant_id,retry_key,request,g.release_id,g.fence,occurred,receipt,encode(sha256(receipt),'hex'),event,invocation
      FROM platform.contact_access_events ev WHERE ev.event_id=c.disclose_event_id;
  -- One signer in 4a-1: the obligation is complete once its position signed.
  UPDATE platform.signature_obligations SET status='complete' WHERE obligation_id=o.obligation_id;
  RETURN QUERY SELECT outcome_key,encode(sha256(receipt),'hex'),proposed->>'occurredAt'; END $$;

-- 0371's page of a signature, by the same check as the signature itself (BATCH-281):
-- what a role sent by the tick is open, and changed once the record is another.
CREATE OR REPLACE FUNCTION platform.contact_signature_context(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; observed timestamptz;
  link jsonb; slot jsonb; signer jsonb; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN NULL; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR g.obligation_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  slot:=platform.signature_slot(platform.document_app(t,e,g.release_id),o.field_id);
  SELECT value INTO signer FROM jsonb_array_elements(slot->'signers') WHERE value->>'position'=link #>> '{purpose,position}';
  RETURN jsonb_build_object('grantId',g.grant_id::text,'obligationId',o.obligation_id::text,'pointerRevision',o.pointer_revision,
    'position',(link #>> '{purpose,position}')::int,'versionId',o.version_id::text,'pdfSha256',o.digest,'consentDigest',o.consent_digest,
    'status',CASE WHEN o.status='open' AND NOT EXISTS(SELECT FROM platform.document_versions v
      WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
        (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
        AND (platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true)
          OR (platform.paper_sender(g.company_id::text,g.entity_id)
            AND platform.document_paper_by_tick(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true))))
      THEN 'changed' ELSE o.status END,'consent',slot->'consent','slotLabel',slot->>'label','signerLabel',signer->>'label',
    'capacityLabel',signer->>'capacityLabel'); END $$;

-- The email of a paper by the tick is an action of its own, `<action>.send_paper`,
-- so the history says by which right it went. This one reads both endings, and
-- every step of an email asks it: what 0284's entry says of the action, and which
-- right is asked. By the tick that is the one for papers of this very type, and
-- there is none for a statement. NULL: no email of this release.
CREATE FUNCTION north_star_internal.document_email_stored(t uuid,e uuid,released uuid,operation text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE target jsonb; by_role boolean := operation LIKE '%.send\_paper'; BEGIN
  IF NOT coalesce(by_role OR operation LIKE '%.send\_email',false) THEN RETURN NULL; END IF;
  target := north_star_internal.document_email_target(t,e,released,regexp_replace(operation,'\.send_(email|paper)$',''));
  IF NOT by_role THEN RETURN target; END IF;
  IF target->'email' ? 'statementSurfaceId' THEN RETURN NULL; END IF;
  RETURN target || jsonb_build_object('byRole',true,'permission',replace(target->'email'->>'entityId',':entity.',':permission.document_send_'),
    'resource',target->'email'->>'entityId','excluded','[]'::jsonb); END $$;
REVOKE ALL ON FUNCTION north_star_internal.document_email_stored(uuid,uuid,uuid,text) FROM PUBLIC;
-- Whether who said yes was not shown the address it goes to:
ALTER TABLE platform.document_emails ADD COLUMN to_not_shown boolean NOT NULL DEFAULT false;

-- 0284's writer, for that action too, and asking what the person's roles hide.
CREATE OR REPLACE FUNCTION platform.document_email_apply(grant_key uuid,record uuid,said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; args jsonb; statement boolean; entity text; target jsonb; email jsonb; doc record; party record;
  version platform.document_versions; sent_before integer; company_day date; person text; message uuid := gen_random_uuid(); by_role boolean; goes_to text := said->>'to'; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  by_role := coalesce(g.operation_id LIKE '%.send\_paper',false);
  IF g.grant_id IS NULL OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_email'
     OR NOT (g.operation_id LIKE '%.send\_email' OR by_role)
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF g.channel <> 'UI' OR g.principal_id <> g.human_id
     OR EXISTS (SELECT FROM platform.ai_employee_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.principal_id)) THEN
    RAISE EXCEPTION 'openItem.emailPerson'; END IF;
  args := g.input->'arguments';
  -- ROLE-SEND-1: five a person in 15 minutes, as a person's links (`completion`),
  -- counted here because this yes passes no passkey of its own everywhere.
  IF by_role THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('emails:'||t||':'||e||':'||g.human_id,0));
    IF (SELECT count(*) FROM platform.document_emails m WHERE (m.tenant_id,m.environment_id,m.approved_by)=(t,e,g.human_id)
        AND m.approved_at > clock_timestamp() - interval '15 minutes') >= 5 THEN
      RAISE EXCEPTION 'openItem.emailLimit'; END IF; END IF;
  target := north_star_internal.document_email_stored(t,e,g.release_id,g.operation_id);
  IF target IS NULL THEN RAISE EXCEPTION 'openItem.emailNotOffered'; END IF;
  email := target->'email';
  entity := email->>'entityId';
  statement := email ? 'statementSurfaceId';
  SELECT * INTO doc FROM north_star_internal.document_email_document(t,e,target,record);
  IF doc.company IS NULL OR doc.archived THEN RAISE EXCEPTION 'openItem.recordMissing'; END IF;
  -- Who may issue this document, in this document's company, may send it.
  IF NOT north_star_internal.time_holds(t,e,g.principal_id,doc.company,target->>'permission',target->>'resource',target->'excluded') THEN
    RAISE EXCEPTION 'openItem.emailNotPermitted'; END IF;
  IF doc.revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'openItem.recordChanged'; END IF;
  IF NOT email->'stateIds' ? coalesce(doc.state,'') THEN RAISE EXCEPTION 'openItem.emailStage'; END IF;
  IF NOT (north_star_internal.is_email_address(goes_to) OR (by_role AND goes_to IS NULL))
     OR NOT north_star_internal.is_plain_text(said->>'subject') OR char_length(said->>'subject') > 200
     OR NOT north_star_internal.is_plain_text(replace(said->>'words',E'\n',' ')) OR char_length(said->>'words') > 5000
     OR args->>'saidDigest' IS DISTINCT FROM encode(sha256(convert_to(
       coalesce(goes_to,'') || E'\n' || (said->>'subject') || E'\n' || (said->>'words'),'UTF8')),'hex') THEN
    RAISE EXCEPTION 'openItem.emailInput'; END IF;
  SELECT * INTO party FROM north_star_internal.document_email_customer(t,e,target,doc.customer,doc.company);
  IF NOT party.found THEN RAISE EXCEPTION 'openItem.emailCustomer'; END IF;
  -- By the tick it goes to the customer's own address and to no typed one. Who
  -- may not see that address said so on the page: it is taken from the record.
  IF by_role THEN
    IF args->>'toFieldId' IS NULL THEN RAISE EXCEPTION 'openItem.emailTyped'; END IF;
    IF NOT north_star_internal.is_email_address(party.address) THEN RAISE EXCEPTION 'openItem.emailNoAddress'; END IF;
    -- Unseen, it is held to the customer's record as it stood when the page was read.
    IF goes_to IS NULL AND (args->>'customerRevision') IS DISTINCT FROM platform.document_record_revision(t,e,platform.document_storage(t,e),
        email->>'counterpartyEntityId',CASE WHEN target->'party'->>'company' IS NULL THEN 'shared' ELSE doc.company::text END,doc.customer)::text THEN
      RAISE EXCEPTION 'openItem.emailCustomerChanged'; END IF;
    goes_to := coalesce(goes_to,party.address); END IF;
  -- An address said to be the customer's is the customer's, now.
  IF args->>'toFieldId' IS NOT NULL AND (args->>'toFieldId' IS DISTINCT FROM email->>'addressFieldId'
     OR party.address IS DISTINCT FROM goes_to) THEN RAISE EXCEPTION 'openItem.emailAddressChanged'; END IF;
  -- The file is this document's own PDF, made under this release from exactly
  -- this header, these lines and this company as they stand now: a line that
  -- changed moves no revision of the header, so its rows are compared too.
  SELECT * INTO version FROM platform.document_versions v
    WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,(args->>'versionId')::uuid)
      AND (v.owner_scope,v.entity_id,v.record_id,v.record_revision,v.digest)=(doc.company::text,entity,record,doc.revision,args->>'digest')
      AND (statement OR (v.release_id = g.release_id AND v.generated_source->>'templateId' = email->>'templateId'));
  IF NOT FOUND THEN RAISE EXCEPTION 'openItem.emailFile'; END IF;
  -- What this person's roles do not show them is not theirs to send, whoever
  -- made the paper and whatever address was typed.
  IF NOT statement AND platform.paper_kept_from_roles(version.generated_source,doc.company::text,entity,record) THEN
    RAISE EXCEPTION 'openItem.emailPaperNotShown'; END IF;
  IF by_role AND NOT platform.paper_opening_stands(version.version_id) THEN RAISE EXCEPTION 'openItem.emailRightsChanged'; END IF;
  IF (CASE WHEN by_role THEN platform.document_paper_by_tick(version.generated_source,version.release_id,doc.company::text,entity,record,true)
      ELSE platform.document_generated_allowed(version.generated_source,version.release_id,doc.company::text,entity,record,NOT statement) END)
     IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItem.emailFile'; END IF;
  IF EXISTS (SELECT FROM platform.document_emails m JOIN platform.document_email_queue q USING (tenant_id,environment_id,message_id)
      WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record) AND q.due_at < 'infinity') THEN RAISE EXCEPTION 'openItem.emailWaiting'; END IF;
  SELECT count(*) INTO sent_before FROM platform.document_emails m
    WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record);
  -- How many there were and what became of them: one that waited for its
  -- passkey when the page was read may have gone since.
  IF sent_before IS DISTINCT FROM (args->>'earlier')::integer
     OR north_star_internal.document_emails_gone(t,e,entity,record) IS DISTINCT FROM (args->>'earlierGone')::integer
     OR (SELECT x.send_no FROM north_star_internal.document_standing_send(t,e,entity,record) x) IS DISTINCT FROM (args->>'standingSend')::integer THEN
    RAISE EXCEPTION 'openItem.emailEarlier'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,doc.company);
  -- One that may have gone is never sent again as a reminder.
  IF jsonb_typeof(args->'reminder') = 'object' AND EXISTS (SELECT FROM platform.document_emails m
      WHERE (m.tenant_id,m.environment_id,m.entity_id,m.record_id)=(t,e,entity,record)
        AND m.reminder_days >= (args->'reminder'->>'days')::integer
        AND north_star_internal.document_email_state(t,e,m.message_id) = 'unknown') THEN
    RAISE EXCEPTION 'openItem.emailReminderUnknown'; END IF;
  -- A reminder is due, for a document still unpaid by exactly the amount the
  -- person read, and not one that was already sent for this day or a later one.
  IF jsonb_typeof(args->'reminder') = 'object' AND (
       NOT coalesce(email->'reminders'->'days' @> (args->'reminder'->'days'),false)
       OR NOT email->'reminders'->'stateIds' ? doc.state
       OR (doc.due + (args->'reminder'->>'days')::integer <= coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date)) IS NOT TRUE
       OR doc.owed IS DISTINCT FROM (args->>'owed')::numeric OR doc.owed <= 0
       OR north_star_internal.document_reminded(t,e,entity,record) >= (args->'reminder'->>'days')::integer) THEN
    RAISE EXCEPTION 'openItem.emailReminder'; END IF;
  -- Any email that says what is still to pay says the amount of now, and an
  -- app whose starting words name it always says which amount was read.
  IF doc.owed IS DISTINCT FROM (args->>'owed')::numeric
     AND (args->>'owed' IS NOT NULL OR strpos(concat(email->>'subject',email->>'words'),'{owed}') > 0) THEN
    RAISE EXCEPTION 'openItem.emailAmount'; END IF;
  INSERT INTO platform.document_emails (tenant_id,environment_id,message_id,entity_id,record_id,email_no,company_id,operation_id,
      record_revision,counterparty_entity_id,counterparty_id,to_address,to_field_id,subject,words,version_id,digest,file_name,sender,earlier_gone,marks_sent,reminder_days,owed,
      principal_id,approved_by,approved_by_name,approved_on,own_day,invocation_id,to_not_shown)
    VALUES (t,e,message,entity,record,sent_before+1,doc.company,g.operation_id,
      doc.revision,email->>'counterpartyEntityId',doc.customer,goes_to,args->>'toFieldId',said->>'subject',said->>'words',
      version.version_id,version.digest,version.file_name,args->>'sender',(args->>'earlierGone')::integer,(email->>'issued')::boolean AND NOT statement,
      (args->'reminder'->>'days')::integer,(args->>'owed')::numeric,
      g.principal_id,g.human_id,person,coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id,said->>'to' IS NULL);
  -- Signed first, where people sign in (document_email_consume).
  IF NOT north_star_internal.email_needs_signature() THEN
    INSERT INTO platform.document_email_queue VALUES (t,e,message,clock_timestamp()); END IF;
  RETURN jsonb_build_object('messageId',message,'emailNo',sent_before+1,'revision',doc.revision,
    'versionId',version.version_id); END $$;

-- 0284's words for the passkey.
CREATE OR REPLACE FUNCTION north_star_internal.document_email_terms(t uuid,e uuid,p uuid,company uuid,kind text,answer text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; whom text; before text := coalesce(current_setting('north_star.principal_id',true),''); BEGIN
  SELECT * INTO m FROM platform.document_emails x
    WHERE (x.tenant_id,x.environment_id,x.message_id,x.company_id,x.approved_by)=(t,e,target,company,p) FOR UPDATE;
  IF NOT FOUND OR NOT north_star_internal.document_email_signable(m) THEN RETURN NULL; END IF;
  whom := m.to_address;
  -- ROLE-SEND-1: who was not shown the address is not told it here either.
  IF m.to_not_shown THEN
    PERFORM set_config('north_star.principal_id',p::text,true);
    whom := concat_ws(', ',(SELECT platform.contact_name_shown(t,e,company,m.counterparty_entity_id,m.counterparty_id,a.release_id)
      FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e)),'the email address on the customer’s record, which you may not see');
    PERFORM set_config('north_star.principal_id',before,true); END IF;
  RETURN jsonb_build_object('label','Send '||m.file_name||' to '||whom,'to',whom,'subject',m.subject,'words',m.words,
    'file',m.file_name,'fileDigest',m.digest,'email',m.message_id,'document',m.record_id,'mailService',m.sender); END $$;

-- 0284's question who may sign it, its use of the passkey and the answer of the
-- sender, for both endings.
CREATE OR REPLACE FUNCTION north_star_internal.document_email_authority(t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; live uuid; target jsonb; BEGIN
  SELECT * INTO m FROM platform.document_emails x
    WHERE (x.tenant_id,x.environment_id,x.message_id,x.company_id,x.approved_by)=(t,e,ids[1],company,p);
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT a.release_id INTO live FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e);
  target := north_star_internal.document_email_stored(t,e,live,m.operation_id);
  RETURN target IS NOT NULL
    AND north_star_internal.time_holds(t,e,p,company,target->>'permission',target->>'resource',target->'excluded'); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.document_email_consume(proof platform.staff_decision_proofs,facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; live uuid; BEGIN
  IF proof.outcome IS DISTINCT FROM 'send' THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  -- Behind the document's lock, as a new yes is: either the new one sees that
  -- this one waits for the worker, or this one sees that it was replaced.
  SELECT * INTO STRICT m FROM platform.document_emails x
    WHERE (x.tenant_id,x.environment_id,x.message_id)=(proof.tenant_id,proof.environment_id,proof.target_ids[1]);
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(m.tenant_id,m.environment_id);
  PERFORM FROM north_star_internal.document_email_document(m.tenant_id,m.environment_id,
    north_star_internal.document_email_stored(m.tenant_id,m.environment_id,live,m.operation_id),m.record_id);
  IF NOT north_star_internal.document_email_signable(m) THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  INSERT INTO platform.document_email_signatures (tenant_id,environment_id,message_id,proof_id)
    VALUES (proof.tenant_id,proof.environment_id,proof.target_ids[1],proof.proof_id);
  INSERT INTO platform.document_email_queue VALUES (proof.tenant_id,proof.environment_id,proof.target_ids[1],clock_timestamp());
  RETURN 'complete'; END $$;

CREATE OR REPLACE FUNCTION platform.document_email_answer(message uuid,holder uuid,answered text,why text,service_reference text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  m platform.document_emails; last_event platform.document_email_events; live uuid; target jsonb; last_no integer; today date; company_day date; BEGIN
  IF answered IS NULL OR answered NOT IN ('sent','notSent') THEN RAISE EXCEPTION 'email.answer'; END IF;
  PERFORM FROM platform.document_email_queue q WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message) FOR UPDATE;
  SELECT * INTO m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,message) FOR UPDATE;
  IF NOT EXISTS (SELECT FROM platform.document_email_events v
      WHERE (v.tenant_id,v.environment_id,v.message_id,v.event_no,v.ticket)=(t,e,message,1,holder)) THEN RETURN false; END IF;
  SELECT * INTO last_event FROM platform.document_email_events v
    WHERE (v.tenant_id,v.environment_id,v.message_id)=(t,e,message) ORDER BY v.event_no DESC LIMIT 1;
  IF last_event.state NOT IN ('handing','unknown') THEN RETURN false; END IF;
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,reason,reference)
    VALUES (t,e,message,last_event.event_no+1,answered,why,service_reference);
  UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,message);
  IF answered <> 'sent' OR NOT m.marks_sent THEN RETURN true; END IF;
  -- Behind the same lock as "Mark as sent", where the live release still has
  -- the type; without it nobody can mark it either.
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  target := north_star_internal.document_email_stored(t,e,live,m.operation_id);
  IF target IS NOT NULL THEN
    PERFORM FROM north_star_internal.document_email_document(t,e,target,m.record_id); END IF;
  IF (SELECT x.send_no FROM north_star_internal.document_standing_send(t,e,m.entity_id,m.record_id) x) > 0 THEN RETURN true; END IF;
  SELECT max(s.send_no) INTO last_no FROM platform.open_item_sends s
    WHERE (s.tenant_id,s.environment_id,s.entity_id,s.record_id)=(t,e,m.entity_id,m.record_id);
  company_day := north_star_internal.open_item_send_today(t,e,m.company_id);
  today := coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date);
  INSERT INTO platform.open_item_sends
    (tenant_id,environment_id,entity_id,record_id,send_no,company_id,sent_on,way,sent_to,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    VALUES (t,e,m.entity_id,m.record_id,coalesce(last_no,0)+1,m.company_id,today,
      'email',m.to_address,m.approved_by,m.approved_by_name,today,company_day IS NOT NULL,m.invocation_id);
  RETURN true; END $$;

-- 0284's hand-over: the same is asked again before it leaves.
CREATE OR REPLACE FUNCTION north_star_internal.document_email_hand_over(t uuid,e uuid,due uuid,with_sender text,answer_seconds integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE m platform.document_emails; live uuid; target jsonb; doc record; party record; standing record; blob platform.document_blobs;
  why text; holder uuid := gen_random_uuid(); before text := coalesce(current_setting('north_star.principal_id',true),''); BEGIN
  SELECT * INTO STRICT m FROM platform.document_emails x WHERE (x.tenant_id,x.environment_id,x.message_id)=(t,e,due) FOR UPDATE;
  IF EXISTS (SELECT FROM platform.document_email_events v
      WHERE (v.tenant_id,v.environment_id,v.message_id,v.event_no)=(t,e,due,1)) THEN
    INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,reason)
      VALUES (t,e,due,2,'unknown','interrupted');
    UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
    RETURN jsonb_build_object('messageId',due,'state','unknown','reason','interrupted'); END IF;
  -- The release that is live now, held until this commit: a rollback waits.
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  target := north_star_internal.document_email_stored(t,e,live,m.operation_id);
  IF north_star_internal.email_needs_signature() AND NOT EXISTS (SELECT FROM platform.document_email_signatures s
      WHERE (s.tenant_id,s.environment_id,s.message_id)=(t,e,due)) THEN why := 'notSigned';
  ELSIF with_sender IS DISTINCT FROM m.sender THEN why := 'senderChanged';
  ELSIF target IS NULL THEN why := 'notOffered';
  ELSE
    SELECT * INTO doc FROM north_star_internal.document_email_document(t,e,target,m.record_id);
    SELECT * INTO party FROM north_star_internal.document_email_customer(t,e,target,doc.customer,m.company_id);
    SELECT * INTO standing FROM north_star_internal.document_standing_send(t,e,m.entity_id,m.record_id);
    SELECT * INTO blob FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(t,e,m.company_id::text,m.digest);
    why := CASE
      WHEN doc.company IS DISTINCT FROM m.company_id OR doc.archived THEN 'documentArchived'
      WHEN doc.state = 'replaced' THEN 'statementReplaced'
      -- Words that name what is still to pay are untrue once it was paid,
      -- credited or part paid, in a reminder and in any other email.
      WHEN m.owed IS NOT NULL AND doc.owed IS DISTINCT FROM m.owed THEN 'amountChanged'
      WHEN NOT target->'email'->'stateIds' ? coalesce(doc.state,'') THEN 'documentStage'
      -- An earlier one went after this page was read, or may have gone.
      WHEN north_star_internal.document_emails_gone(t,e,m.entity_id,m.record_id) > m.earlier_gone THEN 'earlierWent'
      -- Somebody recorded that it went another way after this yes.
      WHEN standing.recorded_at > m.approved_at THEN 'markedSent'
      WHEN NOT (target->'email'->>'issued')::boolean AND doc.revision <> m.record_revision THEN 'documentChanged'
      WHEN doc.customer IS DISTINCT FROM m.counterparty_id OR NOT party.found THEN 'customerChanged'
      WHEN m.to_field_id IS NOT NULL AND (target->'email'->>'addressFieldId' IS DISTINCT FROM m.to_field_id
        OR party.address IS DISTINCT FROM m.to_address) THEN 'addressChanged'
      WHEN NOT north_star_internal.time_holds(t,e,m.principal_id,m.company_id,target->>'permission',target->>'resource',target->'excluded') THEN 'notPermitted'
      WHEN blob.digest IS NULL THEN 'fileMissing' END;
    -- A type without an Issue can still change, line by line: its file is
    -- compared with every row it was made from, as the person who said yes.
    IF why IS NULL AND NOT (target->'email' ? 'statementSurfaceId') THEN
      PERFORM set_config('north_star.principal_id',m.principal_id::text,true);
      -- ROLE-SEND-1: what the person's roles hide by now, and by the tick the
      -- right to open this very paper.
      IF (SELECT platform.paper_kept_from_roles(v.generated_source,m.company_id::text,m.entity_id,m.record_id)
            OR (target ? 'byRole' AND NOT platform.document_paper_by_tick(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,false))
          FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,m.version_id)) IS DISTINCT FROM false THEN
        why := 'notPermitted'; END IF;
      PERFORM set_config('north_star.principal_id',before,true); END IF;
    IF why IS NULL AND NOT (target->'email'->>'issued')::boolean THEN
      PERFORM set_config('north_star.principal_id',m.principal_id::text,true);
      IF (SELECT CASE WHEN target ? 'byRole' THEN platform.document_paper_by_tick(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,true)
            ELSE platform.document_generated_allowed(v.generated_source,v.release_id,m.company_id::text,m.entity_id,m.record_id,true) END
          FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.version_id)=(t,e,m.version_id)) IS DISTINCT FROM true THEN
        why := 'documentChanged'; END IF;
      PERFORM set_config('north_star.principal_id',before,true); END IF; END IF;
  IF why IS NOT NULL THEN
    INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,reason)
      VALUES (t,e,due,1,'stopped',why);
    UPDATE platform.document_email_queue q SET due_at = 'infinity' WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
    RETURN jsonb_build_object('messageId',due,'state','stopped','reason',why); END IF;
  INSERT INTO platform.document_email_events (tenant_id,environment_id,message_id,event_no,state,answer_by,ticket)
    VALUES (t,e,due,1,'handing',clock_timestamp() + make_interval(secs => answer_seconds),holder);
  UPDATE platform.document_email_queue q SET due_at = clock_timestamp() + make_interval(secs => answer_seconds)
    WHERE (q.tenant_id,q.environment_id,q.message_id)=(t,e,due);
  RETURN jsonb_build_object('messageId',due,'state','handing','ticket',holder,'companyId',m.company_id,'to',m.to_address,'subject',m.subject,
    'words',m.words,'fileName',m.file_name,'contentType',blob.content_type,'digest',m.digest,
    'bytes',translate(encode(blob.bytes,'base64'),E'\n','')); END $$;
