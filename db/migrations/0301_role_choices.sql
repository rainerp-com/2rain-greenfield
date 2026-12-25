-- ROLE-CHOICES-1: what a company ticks on a role of its own (`choices`): whole
-- records of customers, items and locations, stock taken without seeing its
-- cost, files, and figures in reports. No table, and nothing granted to a
-- database role. A role without ticks keeps its grants, and so its version,
-- byte for byte. The owner's yes of 2026-12-24: each company decides for itself.

-- The tick that opens a record type every company shares; NULL: none does.
-- role-choices.ts holds the same list. Not granted, as everything below.
CREATE FUNCTION north_star_internal.staff_record_tick(entity text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE split_part(entity,':entity.',2)
    WHEN 'party' THEN 'customers' WHEN 'party_address' THEN 'customers' WHEN 'party_role' THEN 'customers'
    WHEN 'item' THEN 'items' WHEN 'item_alias' THEN 'items' WHEN 'location' THEN 'locations' END
$$;
-- Its grant, one for each type: a role holds a permission on one resource only.
CREATE FUNCTION north_star_internal.staff_record_mark(entity text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT 'northstar.roles:permission.sees_'||split_part(entity,':entity.',2)
    WHERE north_star_internal.staff_record_tick(entity) IS NOT NULL
$$;

-- The rights a report asks for beside the lists it reads: one for each field,
-- one for each released report, named total and list of what is owed.
CREATE FUNCTION north_star_internal.staff_report_grants(definition jsonb,reads text[],shown text[],everything boolean)
RETURNS TABLE (permission text,resource text) LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT replace(f->>'fieldId',':field.',':permission.custom_report_field_'),f->>'fieldId'
    FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
   WHERE f->>'lifecycle' IS DISTINCT FROM 'retired' AND (everything OR f->>'fieldId'=ANY(shown)
     OR (f #>> '{entity,targetId}'=ANY(reads) AND NOT (f #>> '{entity,targetId}' LIKE '%:entity.item'
       AND split_part(f->>'fieldId',':field.',2) IN ('item_standard_cost_cad','item_standard_cost_usd','item_standard_cost_eur'))))
  UNION
  SELECT replace(replace(one.id,':report.custom_',':query.custom_report_'),':measure.custom_',':query.custom_measure_'),one.id
    FROM jsonb_array_elements(coalesce(definition->'surfaces','[]')) s
    CROSS JOIN LATERAL (SELECT coalesce(s #>> '{report,reportId}',s #>> '{measure,measureId}') AS id,
      coalesce(s #>> '{report,body,source,entityId}',s #>> '{measure,body,source,entityId}') AS source) one
   WHERE s->>'lifecycle' IS DISTINCT FROM 'retired' AND one.id IS NOT NULL AND (everything OR one.source=ANY(reads))
  UNION
  SELECT replace(s->>'surfaceId',':surface.',':query.open_item_detail_'),s->>'surfaceId'
    FROM jsonb_array_elements(coalesce(definition->'surfaces','[]')) s
   WHERE s->>'lifecycle' IS DISTINCT FROM 'retired' AND jsonb_typeof(s->'openItemAccount')='object'
$$;

-- The grants the ticks of one role bring, from the live design and the reads
-- the SAME role names. `roleChoiceGrants` (role-choices.ts) is its twin.
CREATE FUNCTION north_star_internal.staff_choice_grants(definition jsonb,role jsonb) RETURNS jsonb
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
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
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

-- Who may write a role with ticks: the owner, or a person who holds within ONE
-- scope (everywhere, plus at most one company) every permission the role names
-- and every grant its ticks bring. True for a role without ticks.
CREATE FUNCTION north_star_internal.staff_choices_held(t uuid,e uuid,author uuid,definition jsonb,role jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT coalesce(role ? 'choices',false) OR coalesce(platform.staff_has_role(t,e,author,'staff-owner'),false) OR (definition IS NOT NULL AND EXISTS (
    SELECT FROM (SELECT NULL::uuid AS company UNION SELECT m.legal_entity_id FROM platform.current_policy_memberships m
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author) AND m.revoked_at IS NULL) scope
     WHERE NOT EXISTS (SELECT FROM (
         SELECT pair->>0 AS permission,pair->>1 AS resource FROM jsonb_array_elements(north_star_internal.staff_choice_grants(definition,role)) pair
         UNION ALL SELECT id,NULL FROM jsonb_array_elements_text(role->'applicationPermissions') id) need
       WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author) AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id=need.permission AND (need.resource IS NULL OR g.resource_id=need.resource)))))
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_record_tick(text),north_star_internal.staff_record_mark(text),north_star_internal.staff_report_grants(jsonb,text[],text[],boolean),
  north_star_internal.staff_choice_grants(jsonb,jsonb),north_star_internal.staff_choices_held(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC;

-- The draft step's question, asked by the runtime of the person's own rights.
CREATE FUNCTION platform.staff_role_choices_held(t uuid,e uuid,author uuid,role jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT (t,e,author) IS NOT DISTINCT FROM (nullif(current_setting('north_star.tenant_id',true),'')::uuid,
      nullif(current_setting('north_star.environment_id',true),'')::uuid,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND north_star_internal.staff_choices_held(t,e,author,
      (SELECT platform.document_app(t,e,p.release_id) FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e)),role)
$$;
REVOKE ALL ON FUNCTION platform.staff_role_choices_held(uuid,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_role_choices_held(uuid,uuid,uuid,jsonb) TO north_star_runtime;

-- Two lists of grants as one, each once, sorted as staff_selected_grants sorts.
CREATE FUNCTION north_star_internal.staff_grants_with(grants jsonb,more jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN more='[]'::jsonb THEN grants ELSE (SELECT jsonb_agg(pair ORDER BY (pair->>0) COLLATE "C",(pair->>1) COLLATE "C")
    FROM (SELECT value AS pair FROM jsonb_array_elements(grants) UNION SELECT value FROM jsonb_array_elements(more)) x) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_grants_with(jsonb,jsonb) FROM PUBLIC;

-- From 0240, with the ticks.
CREATE OR REPLACE FUNCTION north_star_internal.staff_role_catalog(t uuid,e uuid)
RETURNS TABLE (version uuid, role_key text, label text, grants jsonb, release_id uuid, fence bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH roles AS (
    SELECT role.value->>'roleKey' AS role_key, role.value->>'label' AS label, app.release_id, app.fence,
      -- SHARED-NAMES-1: a marked role carries the mark as one more pair, in the
      -- same order as the rest, so a narrowed version still lands on this one.
      north_star_internal.staff_grants_with(CASE WHEN role.value->'sharedNames'='true'::jsonb
          AND jsonb_typeof(role.value->'applicationPermissions')='array'
        THEN north_star_internal.staff_shared_names_grants(selected.grants)
        ELSE selected.grants END,
        -- ROLE-CHOICES-1: and what its ticks bring, in the same order.
        north_star_internal.staff_choice_grants(app.definition,role.value)) AS grants
    FROM north_star_internal.staff_verified_app(t,e) app
    CROSS JOIN LATERAL jsonb_array_elements(app.definition->'staffRoles') role
    CROSS JOIN LATERAL (SELECT north_star_internal.staff_selected_grants(app.definition,
      role.value->'applicationPermissions', role.value->'manageStaff'='true'::jsonb) AS grants) selected
  )
  SELECT substr(encode(sha256(convert_to(jsonb_build_array('staff-role/v1',role_key,label,grants)::text,'UTF8')),
    'hex'),1,32)::uuid AS version, role_key, label, grants, release_id, fence FROM roles
$$;

-- Who still holds an older version of a role than the live one, which has more:
-- nobody gains by a go-live alone, so the owner is told whom to give it to.
-- Asked by a signed-in person who may change roles, as staff_role_holder_losses.
CREATE FUNCTION platform.staff_role_waiting(t uuid,e uuid,handle bytea) RETURNS TABLE (role text,person text,company uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,false);
  IF NOT north_star_internal.staff_holds_customize_author(t,e,s.principal_id) THEN
    RAISE EXCEPTION 'STAFF_REVIEW_AUTHOR_REQUIRED'; END IF;
  RETURN QUERY SELECT DISTINCT live.label,a.display_name,m.legal_entity_id
    FROM north_star_internal.staff_role_catalog(t,e) live
    JOIN platform.current_policy_roles r ON (r.tenant_id,r.environment_id)=(t,e) AND r.staff_role_version AND r.revoked_at IS NULL
      AND r.role_key='staff-business:'||live.role_key||':'||r.role_id::text AND r.role_id<>live.version
    JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
    JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
   WHERE m.staff_company_assignment AND m.revoked_at IS NULL AND a.status='active'
     AND EXISTS (SELECT FROM jsonb_array_elements(live.grants) pair WHERE NOT EXISTS (
       SELECT FROM platform.current_policy_permission_grants g WHERE (g.tenant_id,g.environment_id,g.role_id)=(t,e,r.role_id)
         AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(pair->>0,pair->>1)))
   ORDER BY 1,2,3 LIMIT 200; END $$;
REVOKE ALL ON FUNCTION platform.staff_role_waiting(uuid,uuid,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_role_waiting(uuid,uuid,bytea) TO north_star_runtime;

-- From 0233, with the figures.
CREATE OR REPLACE FUNCTION north_star_internal.staff_owner_seat_sync(t uuid,e uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE added integer; BEGIN
  INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
    SELECT r.tenant_id,r.environment_id,r.role_id,pair->>0,pair->>1
      FROM platform.current_policy_roles r
      CROSS JOIN north_star_internal.staff_verified_app(t,e) app
      CROSS JOIN LATERAL jsonb_array_elements(
        coalesce(north_star_internal.staff_selected_grants(app.definition,
          (SELECT coalesce(jsonb_agg(permission->>'permissionId'),'[]'::jsonb)
             FROM jsonb_array_elements(coalesce(app.definition->'permissions','[]')) permission
            WHERE permission->>'lifecycle'='active'),false),'[]')
        || '[["northstar.runtime:permission.customize_author","northstar.runtime:customization.application"],
             ["northstar.ledger:permission.books_configure","northstar.ledger:capability.books"]]'::jsonb
        || north_star_internal.staff_owner_document_grants(app.definition)
        -- ROLE-CHOICES-1: the owner reads the figures of every report.
        || (SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource)),'[]'::jsonb)
              FROM north_star_internal.staff_report_grants(app.definition,'{}','{}',true))) pair
     WHERE (r.tenant_id,r.environment_id)=(t,e) AND r.role_key='staff-owner' AND r.revoked_at IS NULL
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added; END $$;

-- From 0293: ticks on a role wait for their own yes where people sign in.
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
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
-- One read a stock action asks for, held by the person in this company. The
-- list tick stands in for the read of a shared item, location or contact. For a
-- take from stock and its put back, and for nothing else, `takeStock` stands in
-- for the seven reads its cost is worked out from: the server works it out, and
-- what the person is shown says so instead of the amount.
CREATE FUNCTION north_star_internal.stock_read_held(c uuid,need jsonb,effect text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships member
    JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
      AND g.revoked_at IS NULL AND ((g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId')
        OR (need->>'permissionId' IS NOT NULL AND (g.permission_id,g.resource_id)=
          (north_star_internal.staff_record_mark(need->>'resourceId'),need->>'resourceId'))
        OR (effect IN ('issue','return') AND need->>'permissionId' IS NOT NULL
          AND split_part(need->>'resourceId',':entity.',2) IN ('inventory_movement','goods_receipt','goods_receipt_line',
            'vendor_bill','vendor_bill_line','purchase_order','purchase_order_line')
          AND (g.permission_id,g.resource_id)=('northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost'))))
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_read_held(uuid,jsonb,text) FROM PUBLIC;

-- `inventory_valued_route` stays what it was: who may READ a cost. The slip's
-- page, the value of stock, a merge and a finish ask it. This one, 0288's text
-- with the function above, is who may PRESS: it is asked by the calculation of a
-- take or a put back and by the kernel that books it, and shows nobody anything.
CREATE FUNCTION north_star_internal.inventory_press_route(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive')
     OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}' IN ('sendBack','takeBack')));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need
    WHERE NOT north_star_internal.stock_read_held(c,need,route#>>'{block,effect}')) THEN RETURN NULL; END IF;
  RETURN route; END $function$;

REVOKE ALL ON FUNCTION north_star_internal.inventory_press_route(text,uuid,uuid) FROM PUBLIC;

-- From 0299: the book a press is worked out from (0258, with the counts, corrections and adjustments of COUNT-BOOKS-1).
CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history_movements(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; enrolled boolean; BEGIN
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  IF enrolled AND NOT EXISTS (SELECT FROM platform.stock_document_routes
    WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)) THEN RETURN NULL; END IF;
  IF north_star_internal.inventory_press_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect='receive' THEN
      a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
      OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
      a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
      OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
      (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
       AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (
         SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
           ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
         WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
           AND m.movement_id=ANY(o.movement_ids)))) END) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('stockJournal',enrolled,'facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;

-- From 0261: for everybody who shows it, with the strict question.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT book||CASE WHEN added IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('additions',added) END
    FROM north_star_internal.inventory_book_history_movements(op,c,r) book CROSS JOIN LATERAL (
      SELECT CASE WHEN book IS NOT NULL THEN north_star_internal.stock_cost_facts(c) END) x(added)
    WHERE north_star_internal.inventory_valued_route(op,c,r) IS NOT NULL
$$;

-- For the calculation of a press alone (document-stock-cost-inputs.ts).
CREATE FUNCTION north_star_internal.inventory_press_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT book||CASE WHEN added IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('additions',added) END
    FROM north_star_internal.inventory_book_history_movements(op,c,r) book CROSS JOIN LATERAL (
      SELECT CASE WHEN book IS NOT NULL THEN north_star_internal.stock_cost_facts(c) END) x(added)
$$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_press_history(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_press_history(text,uuid,uuid) TO north_star_module_runtime;

-- Whether the person presses without the right to read the cost.
CREATE FUNCTION north_star_internal.stock_cost_unseen(op text,c uuid,r uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.inventory_valued_route(op,c,r) IS NULL
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_cost_unseen(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_cost_unseen(text,uuid,uuid) TO north_star_module_runtime;

-- From 0230 (why a press is refused), 0288 and 0258 (the kernel's own checks).
CREATE OR REPLACE FUNCTION north_star_internal.stock_action_not_enabled(op text,c uuid,r uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF north_star_internal.inventory_press_route(op,c,r) IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.stock_document_routes
      WHERE (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,r,op)); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_check_document(c uuid, g uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  -- A finish, or its undo, writes the journal from what the journal holds. The company's row is taken whole
  -- before the first movement: two that shared it first and wanted it whole later would wait for each other.
  IF EXISTS (SELECT FROM platform.inventory_document_grants a WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.reviewed ? 'gathered') THEN
    PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR NO KEY UPDATE; END IF;
  IF EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c)) AND NOT EXISTS (
    SELECT FROM platform.inventory_document_grants a JOIN platform.stock_document_routes r
      USING (tenant_id,environment_id,company_id,release_id,operation_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND a.consumed_at IS NULL AND a.reviewed @> '{"stockJournal":true}'
      AND a.reviewed ? 'costDigest'
      AND north_star_internal.inventory_press_route(a.operation_id,c,a.release_id) IS NOT NULL)
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,a.release_id)#>'{documentStock,operations}') v
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'custody' AND NOT a.reviewed ? 'stockJournal'
        AND v->>'operationId'=a.operation_id AND v#>>'{block,effect}'='transfer')
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'merge' AND a.reviewed ? 'costDigest' AND a.reviewed @> '{"stockJournal":true}')
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END $function$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document_v7(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=a.source_revision+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  asset_account uuid; counter_account uuid; part boolean:=a.reviewed ? 'partReturn'; incoming boolean:=coalesce(a.reviewed->>'effect'='receive',false); BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN
    IF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    RETURN; END IF;
  -- A unit's transfer moves no value: one neutral decision and no journal. Its pair
  -- was compared with the review and the stored rows by inventory_reviewed_movements.
  IF a.reviewed ? 'custody' THEN
    IF a.book_plan IS NOT NULL OR a.reviewed ? 'stockJournal'
      OR (SELECT count(*)=2 AND count(DISTINCT m.effect)=2 AND count(DISTINCT m.item_id)=1 AND sum(m.quantity_delta)=0
          AND bool_and(m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND m.basis_digest IS NULL
            AND m.operation_id=a.operation_id AND m.source_record_id=a.source_record_id)
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- As a legacy location transfer (0164): not before the company's books start.
    IF (SELECT bool_and(north_star_internal.ledger_business_day(c,m.effective_at)>=l.books_start)
        FROM platform.inventory_movement_facts m JOIN platform.ledger_companies l USING(tenant_id,environment_id,company_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
      VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,c,tx,'neutralTransfer');
    RETURN; END IF;
  IF a.reviewed ? 'merge' THEN
    PERFORM north_star_internal.stock_book_merge(a);
    RETURN; END IF;
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}'
      OR north_star_internal.inventory_press_route(a.operation_id,c,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,a.release_id,a.operation_id))
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  IF incoming THEN
    counter_account:=b.clearing_account;
  ELSE
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (m.disposition<>'complete' OR m.operation_id<>a.operation_id OR m.source_record_id<>a.source_record_id
          OR m.effect<>CASE WHEN incoming THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END
          OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE
          OR (SELECT count(*) FROM platform.inventory_cost_components k
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id))<>1))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  IF a.reviewed ? 'originalTransaction' THEN
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE
      (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,(a.reviewed->>'originalTransaction')::uuid);
    IF NOT FOUND OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    IF source.disposition='held' AND original IS NULL THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF part THEN
      -- Chosen lines at the cost they went out at: each part's exact share, and
      -- its cents by the one formula, were compared with the original by
      -- inventory_reviewed_movements. Here: one posted issue, in one currency.
      IF source.mirror_of IS NOT NULL OR source.returns_of IS NOT NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
            AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts issued
              WHERE (issued.tenant_id,issued.environment_id,issued.company_id,issued.movement_id)=(t,e,c,m.reversal_of_movement_id)
                AND issued.transaction_id=source.transaction_id AND issued.effect='issue' AND k.currency=cur
                AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)))
        THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
    -- The full movement bijection, original issue and opposite quantities
    -- were checked by inventory_reviewed_movements. Mirror each frozen cent.
    IF NOT part AND EXISTS (SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
          AND NOT EXISTS (SELECT FROM platform.inventory_cost_components v JOIN platform.inventory_movement_facts issued
              USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.reversal_of_movement_id,cur)
              AND issued.transaction_id=source.transaction_id AND issued.effect='issue'
              AND k.currency=v.currency AND k.minor_scale=v.minor_scale AND k.minor_delta=-v.minor_delta
              AND k.unit_cost=v.unit_cost AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
              AND k.value_delta=jsonb_build_object('n',(-(v.value_delta->>'n')::numeric)::text,'d',v.value_delta->>'d')))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
  ELSIF incoming THEN
    -- inventory_actual_receipt_matches has already reconciled the grant to
    -- the posted fields. Require the stored components in that one currency.
    cur:=a.reviewed#>>'{lines,0,currency}';
    IF cur IS NULL OR EXISTS (
      SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (k.currency<>cur OR k.minor_delta<0 OR m.quantity_delta<=0))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  ELSE
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx); END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,returns_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids);
    RETURN; END IF;
  -- A part goes back to the accounts its issue used, not to today's settings.
  asset_account:=b.asset_account;
  IF part THEN
    SELECT min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.inventory_asset')::uuid,
        min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.cost_of_sales')::uuid INTO asset_account,counter_account
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur);
    IF asset_account IS NULL OR counter_account IS NULL THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  -- A mirror can legally use a retired account in the general writer.
  -- Freeze both mappings in writer order before deciding whether to hold.
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset_account,counter_account) ORDER BY account_id FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL AND part THEN
    entry:=north_star_internal.stock_books_return_part(a.release_id,c,tx,cur,instant,original,'stock.shipmentPartReturn',revision);
  ELSIF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN incoming THEN 'stock.receipt' WHEN original IS NULL THEN 'stock.shipment' ELSE 'stock.shipmentMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,returns_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,
      CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids); END $$;

-- From 0288; only who may read is asked by the function above.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_return_basis(op text, c uuid, record uuid, return_record uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb; route jsonb; issue jsonb; basis jsonb; BEGIN
  SELECT north_star_internal.inventory_stock_plan(t,e,release_id) INTO plan FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=op
    AND v#>>'{block,effect}' IN ('return','sendBack','takeBack');
  SELECT v INTO issue FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE CASE route#>>'{block,effect}'
      WHEN 'sendBack' THEN v->>'operationId'=route#>>'{block,receiveOperation}' AND v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9')
      WHEN 'takeBack' THEN v->>'operationId'=route#>>'{block,sendBackOperation}' AND v#>>'{block,effect}'='sendBack'
      ELSE v->>'operationId'=route#>>'{block,issueOperation}' AND v#>>'{block,effect}'='issue' END;
  IF issue IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need
    WHERE NOT north_star_internal.stock_read_held(c,need,route#>>'{block,effect}')) THEN RETURN NULL; END IF;
  -- SUPPLIER-CREDIT-1: read as an issue's lines are: what the original moved, and
  -- how much of it is gone, both as positive amounts once negated by the reader.
  IF route#>>'{block,effect}' IN ('sendBack','takeBack') THEN
    RETURN (SELECT jsonb_agg(f||north_star_internal.inventory_back_position(t,e,c,f,route#>>'{block,header,entity}',return_record) ORDER BY n)
      FROM jsonb_array_elements(north_star_internal.inventory_back_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record))
        WITH ORDINALITY x(f,n)); END IF;
  basis:=north_star_internal.inventory_issue_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record);
  -- RETURN-PART-1: a return with its own lines reads what is back so far beside
  -- each movement. Its own posted quantity is stated apart, so a retry after a
  -- later return reads exactly what this return posted.
  IF route#>>'{block,bindingVersion}'='documentStock/v7' THEN
    RETURN (SELECT jsonb_agg(f||jsonb_build_object('returned_quantity',back.quantity,'own_quantity',(
        SELECT m.quantity_delta FROM platform.inventory_movement_facts m JOIN platform.inventory_document_grants own
          USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id,m.effect)=(t,e,c,(f->>'movement_id')::uuid,'return')
          AND own.consumed_at IS NOT NULL AND (own.source_entity_id,own.source_record_id)=(route#>>'{block,header,entity}',return_record))) ORDER BY n)
      FROM jsonb_array_elements(basis) WITH ORDINALITY x(f,n)
      CROSS JOIN LATERAL north_star_internal.stock_returned(t,e,c,(f->>'movement_id')::uuid,ARRAY['return']) back); END IF;
  -- The locked re-read authorizes replay of this return, and withholds a second
  -- return document. The unique source index also protects direct writes.
  IF EXISTS (SELECT FROM platform.inventory_document_grants prior WHERE
    (prior.tenant_id,prior.environment_id,prior.company_id)=(t,e,c) AND prior.consumed_at IS NOT NULL
    AND prior.reviewed ? 'originalTransaction' AND (prior.reviewed->>'originalTransaction')::uuid=(basis#>>'{0,transaction_id}')::uuid
    AND (prior.source_entity_id,prior.source_record_id) IS DISTINCT FROM (route#>>'{block,header,entity}',return_record))
    THEN RETURN NULL; END IF;
  RETURN basis; END $function$;

-- From 0277, with the author's rule for ticks.
CREATE OR REPLACE FUNCTION north_star_internal.staff_review_refusal(t uuid,e uuid,q platform.staff_customize_review_requests,
  receipt jsonb,preparation jsonb,storage boolean)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE k platform.customization_patches; live platform.active_release_pointers;
  rc platform.transition_preparation_receipts; pr platform.release_activation_preparations;
  refusal text; author uuid := q.principal_id; BEGIN
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,author)
    AND a.status='active';
  IF NOT FOUND THEN refusal := 'ACCOUNT_INACTIVE';
  ELSIF EXISTS (SELECT FROM platform.staff_sessions s WHERE s.family_id=q.session_family_id AND s.revoked_at IS NOT NULL)
    THEN refusal := 'SESSION_ENDED';
  ELSIF NOT north_star_internal.staff_holds_customize_author(t,e,author) THEN refusal := 'GRANT_LOST'; END IF;
  IF refusal IS NULL THEN
    SELECT * INTO STRICT k FROM platform.customization_patches c WHERE (c.tenant_id,c.environment_id,c.patch_id)=(t,e,q.patch_id);
    SELECT * INTO live FROM platform.active_release_pointers a WHERE a.tenant_id=t AND a.environment_id=e;
    rc := jsonb_populate_record(NULL::platform.transition_preparation_receipts,receipt);
    pr := jsonb_populate_record(NULL::platform.release_activation_preparations,preparation);
    IF k.authored_by IS DISTINCT FROM author OR k.resulting_release_id IS DISTINCT FROM q.candidate_release_id
      OR EXISTS (SELECT FROM platform.customization_patches o WHERE (o.tenant_id,o.environment_id,o.resulting_release_id)
        =(t,e,k.resulting_release_id) AND o.patch_id<>k.patch_id)
      OR EXISTS (SELECT FROM platform.customization_upgrades u WHERE (u.tenant_id,u.environment_id,u.candidate_release_id)
        =(t,e,k.resulting_release_id))
      OR live.pointer_id IS DISTINCT FROM q.expected_pointer_id OR live.release_id IS DISTINCT FROM q.expected_release_id
      OR live.fence IS DISTINCT FROM q.expected_fence OR k.resulting_release_id=live.release_id
      OR k.parent_revision_id IS DISTINCT FROM (SELECT r.app_package_revision_id FROM platform.tenant_releases r
        WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,live.release_id))
      OR north_star_internal.staff_review_candidate_offered(t,e,k.resulting_release_id,k.patch_id)
      THEN refusal := 'STALE';
    ELSIF receipt IS NOT NULL AND ((pr.tenant_id,pr.environment_id,rc.tenant_id,rc.environment_id) IS DISTINCT FROM (t,e,t,e)
      OR (pr.expected_pointer_id,pr.expected_release_id,pr.expected_fence,pr.target_release_id)
        IS DISTINCT FROM (live.pointer_id,live.release_id,live.fence,k.resulting_release_id)
      OR rc.target_release_id IS DISTINCT FROM k.resulting_release_id OR rc.source_release_id IS DISTINCT FROM live.release_id
      OR pr.transition_preparation_receipt_id IS DISTINCT FROM rc.receipt_id OR pr.reviewed_diff IS NULL
      OR pr.diff_binding_kind IS DISTINCT FROM 'RELEASE_DIFF'
      OR NOT EXISTS (SELECT FROM platform.staff_customize_review_requests o
        WHERE (o.tenant_id,o.environment_id,o.candidate_release_id)=(t,e,k.resulting_release_id) AND o.candidate_admitted)
      -- Review L1: the evidence the preparation names is the worker's own.
      OR encode(pr.verification_evidence_digest,'hex') IS DISTINCT FROM (SELECT w.result_set_digest
        FROM platform.staff_worker_evidence_witness w WHERE (w.tenant_id,w.environment_id,w.release_id)=(t,e,k.resulting_release_id))
      OR (rc.generation_id IS NULL) IS DISTINCT FROM (pr.transition_plan_digest IS NULL)
      OR (rc.generation_id IS NOT NULL AND (rc.generation_id IS DISTINCT FROM q.generation_id OR q.generation_released
        OR NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
          WHERE (g.tenant_id,g.environment_id,g.generation_id,g.preparation_id,g.target_release_id,g.source_release_id)
            =(t,e,rc.generation_id,pr.preparation_id,k.resulting_release_id,live.release_id)
            AND g.state='PREPARED' AND g.expires_at>clock_timestamp()))))
      THEN RAISE EXCEPTION 'STAFF_REVIEW_ROWS_MISMATCH';
    -- SIGNIN-KINDS-1: the kind is on the list, with storage or without. Asked
    -- before any storage is staged, and again when the review is inserted.
    ELSIF NOT north_star_internal.staff_change_admitted(t,e,k.channel,convert_from(k.payload,'UTF8')::jsonb)
      OR NOT north_star_internal.staff_set_approvals_told(convert_from(k.payload,'UTF8')::jsonb)
      THEN refusal := 'KIND_NOT_ADMITTED';
    ELSIF NOT north_star_internal.staff_approvals_kept(t,e,live.release_id,convert_from(k.payload,'UTF8')::jsonb,author)
      THEN refusal := 'OWNER_SEAT_REQUIRED';
    -- The 0195 delegation rule for a composed role, for the request's author.
    ELSIF k.patch_kind='saveStaffRole' AND NOT EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
          SELECT m.legal_entity_id FROM platform.current_policy_memberships m
           WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
             AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(
            convert_from(k.payload,'UTF8')::jsonb->'role'->'applicationPermissions') selected(permission_id)
          WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
            JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
            WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,author)
              AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
              AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
              AND g.permission_id=selected.permission_id
              -- SHARED-NAMES-1: the same rule staff_release_terms asks.
              AND (convert_from(k.payload,'UTF8')::jsonb->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb
                OR m.legal_entity_id IS NULL
                OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id)))))
      THEN refusal := 'ROLE_NOT_DELEGABLE';
    -- ROLE-CHOICES-1: and whoever ticks must hold what the ticks bring.
    ELSIF k.patch_kind='saveStaffRole' AND NOT north_star_internal.staff_choices_held(t,e,author,
        platform.document_app(t,e,k.resulting_release_id),convert_from(k.payload,'UTF8')::jsonb->'role')
      THEN refusal := 'ROLE_NOT_DELEGABLE';
    -- Storage is shared by every target of a live generation: one staged review at a time.
    -- Before staging (no rows yet) a storage change asks it of every plan.
    ELSIF (rc.generation_id IS NOT NULL OR (receipt IS NULL AND coalesce(storage,false))) AND EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.source_release_id)=(t,e,live.release_id)
          AND g.generation_id IS DISTINCT FROM rc.generation_id AND north_star_internal.staff_storage_plan_waits(g))
      THEN refusal := 'ANOTHER_REVIEW_PENDING'; END IF; END IF;
  RETURN refusal; END $$;

-- From 0277, with the same rule and the holders' count.
CREATE OR REPLACE FUNCTION north_star_internal.staff_release_terms(t uuid,e uuid,target uuid,kind text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('preparation',p.preparation_id,'candidate',r.release_id,'root',r.content_hash,
    'maker',r.created_by,'source',a.release_id,'pointer',a.pointer_id,'fence',a.fence::text,
    'verification',v.verification_evidence_id,'verificationDigest',v.result_set_digest,
    'transition',p.transition_preparation_receipt_id,'diffDigest',encode(p.canonical_diff_digest,'hex'),
    'renderedDiffDigest',encode(p.rendered_diff_evidence_digest,'hex'),'diff',p.reviewed_diff,
    'workflowDefinitions',(SELECT jsonb_object_agg(d.workflow_id, jsonb_build_object('digest',we.binding_digest,
      'eventType',d.event_type,'unattendedOperations',we.unattended_operations)) FROM platform.workflow_verification_evidence we
      JOIN platform.workflow_definitions d ON (d.tenant_id,d.environment_id,d.release_id,d.workflow_id) =
        (we.tenant_id,we.environment_id,we.verified_release_id,we.workflow_id) AND we.binding_digest=platform.workflow_definition_digest(d)
      WHERE (we.tenant_id,we.environment_id,we.verification_evidence_id,we.verified_release_id,we.verified_release_root) =
        (r.tenant_id,r.environment_id,r.verification_evidence_id,r.release_id,r.content_hash)),
    'patches',x.terms,'upgrade',u.upgrade_id,'base',u.base_release_id,'upgradePatchIds',convert_from(u.payload,'UTF8')::jsonb->'patchIds')
    -- Ruling 2: a composed role's reviewer is told how many people who hold
    -- the role now lose what it removes when it goes live, counted now. The
    -- count is part of the reviewed terms, so a changed count needs a new review.
    || CASE WHEN x.terms->0->'change'->>'kind'='saveStaffRole' THEN jsonb_build_object('roleHolders',
      (SELECT CASE count(DISTINCT m.principal_id) WHEN 0 THEN 'Nobody who holds this role now loses anything when this goes live.'
          WHEN 1 THEN '1 person who holds this role now loses what this change removes when it goes live.'
          ELSE count(DISTINCT m.principal_id)::text||' people who hold this role now lose what this change removes when it goes live.' END
         FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id)=(t,e) AND m.staff_company_assignment AND m.revoked_at IS NULL
          AND r.staff_role_version AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND r.role_key='staff-business:'||(x.terms->0->'change'->'role'->>'roleKey')||':'||r.role_id::text
          AND (g.permission_id NOT LIKE 'northstar.runtime:%'
            -- SHARED-NAMES-1: whoever loses the shared names is counted too.
            OR (g.permission_id='northstar.runtime:permission.shared_names_read'
              AND x.terms->0->'change'->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb))
          AND NOT (x.terms->0->'change'->'role'->'applicationPermissions' ? g.permission_id)
          -- ROLE-CHOICES-1: nor what a tick that stays still brings. Its own
          -- SELECT, so it is worked out once and not for every right held.
          AND NOT (SELECT north_star_internal.staff_choice_grants(platform.document_app(t,e,p.target_release_id),
              x.terms->0->'change'->'role')) @> jsonb_build_array(jsonb_build_array(g.permission_id,g.resource_id))))
      ELSE '{}'::jsonb END
  FROM platform.release_activation_preparations p
  JOIN platform.active_release_pointers a ON (a.tenant_id,a.environment_id,a.pointer_id,a.fence)
    =(p.tenant_id,p.environment_id,p.expected_pointer_id,p.expected_fence) AND a.release_id IS NOT DISTINCT FROM p.expected_release_id
  JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id,r.content_hash,r.verification_evidence_id)
    =(p.tenant_id,p.environment_id,p.target_release_id,encode(p.target_manifest_root,'hex'),p.verification_evidence_id)
  JOIN platform.release_verification_evidence v ON (v.tenant_id,v.environment_id,v.verification_evidence_id,v.release_root,v.result_set_digest)
    =(r.tenant_id,r.environment_id,r.verification_evidence_id,r.content_hash,encode(p.verification_evidence_digest,'hex'))
  LEFT JOIN platform.customization_upgrades u ON (u.tenant_id,u.environment_id,u.source_release_id,u.candidate_release_id)
    =(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id)
  CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('patch',k.patch_id,'digest',k.payload_digest,
    'change',convert_from(k.payload,'UTF8')::jsonb,'base',k.base_release_root,'parent',k.parent_revision_id,'author',k.authored_by)
    ORDER BY k.patch_id) AS terms FROM platform.customization_patches k
    WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
      OR ((k.tenant_id,k.environment_id)=(u.tenant_id,u.environment_id) AND
        convert_from(u.payload,'UTF8')::jsonb->'patchIds' ? k.patch_id::text)) x
  WHERE p.tenant_id=t AND p.environment_id=e AND p.preparation_id=target AND p.reviewed_diff IS NOT NULL
    -- Only this new submission path is single-patch. Preserve historical
    -- release decisions and the existing multi-patch upgrade contract.
    AND (p.staff_review_patch_id IS NULL OR (
      u.upgrade_id IS NULL
      AND jsonb_array_length(x.terms)=1
      AND x.terms->0->>'patch'=p.staff_review_patch_id::text
      AND NOT EXISTS (SELECT FROM platform.release_approvals approved
        WHERE (approved.tenant_id,approved.environment_id,approved.preparation_id)=(t,e,target))
      AND (EXISTS (SELECT FROM north_star_internal.module_storage_generations g
        WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target)
          AND g.state='PREPARED' AND g.expires_at>clock_timestamp())
        -- ROLE-PUBLISH-SIGNED-1: a listed change whose release has no storage
        -- transition has no generation to keep fresh. Its preparation names no
        -- plan, no generation was ever staged for it, and it stays reviewable
        -- within the same window as a prepared generation. No unlisted patch
        -- kind is admitted without prepared storage.
        -- SIGNIN-KINDS-1: or a change whose every kind this customer opened.
        OR ((north_star_internal.staff_reviewable_without_storage(x.terms->0->'change')
            OR north_star_internal.staff_change_opened(t,e,x.terms->0->'change'))
          AND p.transition_plan_digest IS NULL
          AND NOT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
            WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(t,e,target))
          AND p.created_at > clock_timestamp() - interval '23 hours'))
      -- SIGNIN-KINDS-1: the kind is on the list, with storage or without,
      -- and no change gets round a live approval without the owner seat. Asked
      -- at review, at signing and when applied, as everything here is.
      AND (SELECT north_star_internal.staff_change_admitted(t,e,k.channel,x.terms->0->'change')
        FROM platform.customization_patches k
        WHERE (k.tenant_id,k.environment_id,k.patch_id)=(t,e,p.staff_review_patch_id))
      AND north_star_internal.staff_set_approvals_told(x.terms->0->'change')
      AND north_star_internal.staff_approvals_kept(t,e,a.release_id,x.terms->0->'change',(x.terms->0->>'author')::uuid)
      -- APPROVAL-FORM-2: the approval of a move is shown only in its exact
      -- shape, with storage or without. Taking it off, or naming who approves,
      -- can give people more to do, so its author must hold the owner seat now:
      -- asked at review, at signing and when applied (this function is all three).
      AND (x.terms->0->'change'->>'kind' IS DISTINCT FROM 'requireApproval'
        OR (north_star_internal.staff_reviewable_without_storage(x.terms->0->'change')
          AND ((x.terms->0->'change'->'required' IS DISTINCT FROM 'false'::jsonb
              AND NOT (x.terms->0->'change' ? 'approver'))
            OR platform.staff_has_role(t,e,(x.terms->0->>'author')::uuid,'staff-owner'))))
      -- A composed role's author must still hold every permission it names,
      -- all within one scope (ruling D3, same-company rule): environment-wide
      -- grants plus those of at most one company the author is a member of.
      -- ROLE-CHOICES-1: and hold what the role's ticks bring.
      AND (x.terms->0->'change'->'role'->'choices' IS NULL
        OR north_star_internal.staff_choices_held(t,e,(x.terms->0->>'author')::uuid,
          platform.document_app(t,e,r.release_id),x.terms->0->'change'->'role'))
      AND (x.terms->0->'change'->>'kind' IS DISTINCT FROM 'saveStaffRole'
        OR EXISTS (SELECT FROM (SELECT NULL::uuid AS company UNION
            SELECT m.legal_entity_id FROM platform.current_policy_memberships m
             WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(x.terms->0->>'author')::uuid)
               AND m.legal_entity_id IS NOT NULL AND m.revoked_at IS NULL) scope
          WHERE NOT EXISTS (SELECT FROM jsonb_array_elements_text(x.terms->0->'change'->'role'->'applicationPermissions') selected(permission_id)
            WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(x.terms->0->>'author')::uuid)
                AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company)
                AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
                AND g.permission_id=selected.permission_id
                -- SHARED-NAMES-1: a role that sees shared names is written only
                -- by a person who may read everywhere what it names, or who
                -- holds it in a role that sees those names too.
                AND (x.terms->0->'change'->'role'->'sharedNames' IS DISTINCT FROM 'true'::jsonb
                  OR m.legal_entity_id IS NULL
                  OR north_star_internal.staff_role_sees_shared_names(t,e,r.role_id))))))))
    -- STAFF-DRAFTS-1: a review its author withdrew is never offered again.
    AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests w
      WHERE (w.tenant_id,w.environment_id,w.preparation_id)=(t,e,target) AND w.status='WITHDRAWN')
    -- STAFF-APPROVAL-MERGE-1 (review N7): nor one whose request lapsed
    -- undecided (it may be sent again, which prepares a new review).
    AND NOT EXISTS (SELECT FROM platform.staff_customize_review_requests l
      WHERE (l.tenant_id,l.environment_id,l.preparation_id)=(t,e,target) AND l.status IN ('PREPARED','EXPIRED')
        AND north_star_internal.staff_review_request_spent(l))
    -- LABOUR-COST-1 (owner ruling 3): only a person who holds a permission
    -- may author the change that stops giving it by name only. Every author
    -- of a patch that removes a mark must hold, through an active membership,
    -- role and grant of their own, every permission that is given by name
    -- only in the live release and is held by every full role in the
    -- candidate (exactly what the change opens). The approver needs none.
    AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(coalesce(x.terms,'[]'::jsonb)) k
       CROSS JOIN LATERAL (
         SELECT DISTINCT opened.value->>'permissionId' AS permission_id
           FROM jsonb_array_elements(coalesce(platform.document_app(t,e,r.release_id)->'permissions','[]')) opened
           JOIN jsonb_array_elements(coalesce(platform.document_app(t,e,a.release_id)->'permissions','[]')) was
             ON was.value->>'permissionId'=opened.value->>'permissionId' AND was.value->'byNameOnly'='true'::jsonb
          WHERE opened.value->>'lifecycle'='active' AND opened.value->'byNameOnly' IS DISTINCT FROM 'true'::jsonb) o
       WHERE EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN k->'change'->>'kind'='changeSet'
           THEN coalesce(k->'change'->'patches','[]'::jsonb) ELSE jsonb_build_array(k->'change') END) member
         WHERE member->>'kind'='declarePermissionByName' AND member->>'mark'='all')
         AND NOT EXISTS (SELECT FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles held_role USING (tenant_id,environment_id,role_id)
           JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,(k->>'author')::uuid)
            AND m.revoked_at IS NULL AND held_role.revoked_at IS NULL AND g.revoked_at IS NULL
            AND g.permission_id=o.permission_id))
    AND ((kind='customize')=(x.terms IS NOT NULL OR u.upgrade_id IS NOT NULL))
$$;

-- Whether the person may read, in this company, every record type a paper was
-- made from, as the design it was made with names them (that design is kept with
-- the paper, so a later change of the design closes no old paper). The company's
-- own name is one of them. A file that people added was made from nothing.
CREATE FUNCTION north_star_internal.document_sources_held(t uuid,e uuid,source jsonb,issued uuid,co uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT source IS NULL OR coalesce((
    SELECT count(*)>0 AND bool_and(EXISTS (
        SELECT FROM jsonb_array_elements(app->'queries') q JOIN jsonb_array_elements(app->'permissions') p
          ON p->>'permissionId'=q #>> '{permission,targetId}'
         WHERE q->>'queryId'=one->>'queryId'
           AND platform.document_granted(CASE WHEN one->>'companyId' IS NULL THEN 'shared' ELSE co::text END,
             p->>'permissionId',p #>> '{resource,targetId}')))
      FROM (SELECT platform.document_app(t,e,issued) AS app OFFSET 0) made
      CROSS JOIN jsonb_array_elements(coalesce(source->'queries','[]'::jsonb)
        || CASE WHEN jsonb_typeof(source->'companyBrandSource')='object' THEN jsonb_build_array(source->'companyBrandSource') ELSE '[]'::jsonb END) one),false)
$$;
REVOKE ALL ON FUNCTION north_star_internal.document_sources_held(uuid,uuid,jsonb,uuid,uuid) FROM PUBLIC;

-- From 0130: the bundle holds the paper itself, so it is given only to who may
-- read all it was made from, as an ordinary download is.
CREATE OR REPLACE FUNCTION platform.signature_staff_bundle(co uuid,outcome uuid)
RETURNS TABLE(receipt bytea,receipt_sha256 text,seals jsonb,document bytea,file_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.receipt,x.receipt_sha256,platform.signature_outcome_seals(x.outcome_id),b.bytes,v.file_name
    FROM platform.document_identity() i
    JOIN platform.signature_outcomes x USING(tenant_id,environment_id)
    JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(x.tenant_id,x.environment_id,x.owner_scope,x.digest)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.version_id)=(x.tenant_id,x.environment_id,x.version_id)
    JOIN platform.signature_obligations o ON o.obligation_id=x.obligation_id
    WHERE x.company_id=co AND x.outcome_id=outcome
      AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      AND platform.document_granted(co::text,'northstar.documents:permission.download','northstar.documents:resource.attachments')
      AND platform.document_fields(co::text,o.entity_id,'view') IS NOT NULL
      AND north_star_internal.document_sources_held(i.tenant_id,i.environment_id,v.generated_source,v.release_id,co)
$$;

-- From 0232: nor is anybody else told here the paper's name, or who signed it.
-- That a link was signed, and when, stands with the record's customer links.
CREATE OR REPLACE FUNCTION platform.signature_record_lines(co uuid,entity text,record_key uuid)
RETURNS TABLE(field_id text,definition_id text,status text,pointer_revision bigint,version_id uuid,file_name text,changed_since boolean,
  outcomes jsonb,can_download boolean,can_void boolean,consent_digest text,consent_revision integer,release_id uuid,fence bigint,
  invitation_live boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT o.field_id,o.definition_id,o.status,o.pointer_revision,o.version_id,v.file_name,
    NOT coalesce(platform.document_generated_allowed(
      platform.signature_source_past_moves(o.tenant_id,o.environment_id,v.generated_source,co::text,entity,record_key),v.release_id,co::text,entity,record_key,true),false),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('outcomeId',x.outcome_id,'kind',x.kind,'displayName',x.display_name,
      'occurredAt',platform.signature_time_text(x.occurred_at),'pointerRevision',x.pointer_revision,'versionId',x.version_id,
      'receiptSha256',x.receipt_sha256,'receipt',platform.signature_b64u(x.receipt),'voids',x.voids,'reason',x.reason,
      'seals',platform.signature_outcome_seals(x.outcome_id)) ORDER BY x.occurred_at,x.outcome_id),'[]')
      FROM platform.signature_outcomes x WHERE x.obligation_id=o.obligation_id
        -- An earlier signature stands on the paper it was given for.
        AND (x.version_id=o.version_id OR EXISTS(SELECT FROM platform.document_versions w
          WHERE (w.tenant_id,w.environment_id,w.version_id)=(x.tenant_id,x.environment_id,x.version_id)
            AND north_star_internal.document_sources_held(w.tenant_id,w.environment_id,w.generated_source,w.release_id,co)))),
    platform.document_granted(co::text,'northstar.documents:permission.download','northstar.documents:resource.attachments'),
    platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments'),
    o.consent_digest,c.revision,o.release_id,o.fence,
    coalesce(EXISTS(SELECT FROM platform.active_release_pointers p
      JOIN platform.contact_grants g ON g.grant_id=platform.signature_live_grant(o,clock.at)
      JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.account_id)
      JOIN platform.signature_recipient_peek(o.tenant_id,o.environment_id,o.company_id,o.definition_id,o.record_id) r
        ON (r.contact_type,r.contact_id)=(a.contact_type,a.contact_id)
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(o.tenant_id,o.environment_id,o.release_id,o.fence)),false)
    FROM platform.document_identity() i
    CROSS JOIN (SELECT platform.staff_observed_time() AS at) clock
    JOIN platform.signature_obligations o USING(tenant_id,environment_id)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.version_id)=(o.tenant_id,o.environment_id,o.version_id)
    JOIN platform.consent_text_revisions c ON (c.tenant_id,c.environment_id,c.consent_digest)=(o.tenant_id,o.environment_id,o.consent_digest)
    WHERE (o.company_id,o.entity_id,o.record_id)=(co,entity,record_key)
      AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      AND platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND north_star_internal.document_sources_held(i.tenant_id,i.environment_id,v.generated_source,v.release_id,co)
      AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
    ORDER BY o.field_id
$$;
