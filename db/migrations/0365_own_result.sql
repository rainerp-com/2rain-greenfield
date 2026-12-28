-- ONE-SHOP-ROLE-1: a role may read the result of its own shop, department or place,
-- and of no other. One new right, brought by a tick on a role (0301), off until the
-- company sets it: northstar.ledger:permission.own_result_read. It opens the three
-- questions below and nothing that was there before: the report of the whole company
-- (0327) and every other one still ask for the books.
--
-- Which one is theirs is never asked of the page. The company chose a link of its list
-- to a person ("Result by..."), and the record whose link names the signed-in person is
-- theirs, read again at every question. No answer holds an amount, a count, a name or a
-- number of anything else.

-- The one record of a kind that names this person:
--   null       no right, another release or policy, a company not in use, no such kind
--   own        its record and name
--   nobody     none in use names them
--   several    more than one does: none is shown, for one column is one column
--   decides    they may change the list, and could name themselves on any of them
CREATE FUNCTION north_star_internal.ledger_own_result(company uuid, released uuid, pinned_fence bigint, epoch text, wanted text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  kind jsonb; storage jsonb; link jsonb; list jsonb; person uuid; ids uuid[]; answer jsonb; BEGIN
  IF north_star_internal.ledger_may(company,'northstar.ledger:permission.own_result_read','northstar.ledger:capability.own_result') IS NOT TRUE
    OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,pinned_fence))
    OR epoch IS DISTINCT FROM 'northstar.current-policy/'||coalesce((SELECT policy_version::text FROM platform.current_policy_epochs
      WHERE (tenant_id,environment_id)=(t,e)),'0')
    OR north_star_internal.ledger_company_live(company,false) IS NULL THEN RETURN NULL; END IF;
  SELECT d INTO kind FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{ledgerDimensions,kinds}') d
    WHERE d->>'dimensionId'=wanted AND d ? 'label' AND d ? 'person';
  IF kind IS NULL THEN RETURN NULL; END IF;
  answer := jsonb_build_object('id',wanted,'label',kind->>'label');
  IF EXISTS (SELECT FROM jsonb_array_elements_text(kind#>'{person,writers}') w
      CROSS JOIN LATERAL (SELECT DISTINCT g.permission_id,g.resource_id FROM platform.current_policy_permission_grants g
        WHERE (g.tenant_id,g.environment_id,g.permission_id)=(t,e,w) AND g.revoked_at IS NULL) g
      WHERE north_star_internal.ledger_may(company,g.permission_id,g.resource_id)) THEN
    RETURN answer||'{"state":"decides"}'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT r INTO STRICT link FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=kind#>>'{person,relationId}' AND r->>'sourceEntityId'=kind->>'entityId';
  SELECT s INTO STRICT list FROM jsonb_array_elements(storage->'entities') s WHERE s->>'entityId'=kind->>'entityId';
  SELECT l.record_id INTO person FROM north_star_internal.staff_linked_record_read() l WHERE l.entity_id=link->>'targetEntityId';
  IF person IS NOT NULL THEN
    -- Two are enough to know that it is not one.
    EXECUTE format('SELECT array_agg(id) FROM (SELECT %I AS id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I IS NULL %s LIMIT 2) x',
      list#>>'{recordIdentity,column}',list->>'physicalTableName',link#>>'{relationColumn,physicalName}',list#>>'{archive,archivedAtColumn}',
      CASE WHEN (kind->>'shared')::boolean THEN '' ELSE format('AND %I=$4',list#>>'{legalEntity,column}') END) INTO ids USING t,e,person,company; END IF;
  IF ids IS NULL THEN RETURN answer||'{"state":"nobody"}'; END IF;
  IF cardinality(ids)>1 THEN RETURN answer||'{"state":"several"}'; END IF;
  RETURN answer||jsonb_build_object('state','own','record',ids[1],'name',coalesce(north_star_internal.stock_cost_texts(released,
    kind->>'entityId',kind#>>'{read,labelFieldId}',ids)->>(ids[1]::text),kind->>'label')); END $$;

-- The period of 0327: through a day, else today; since a day, else the start of its fiscal year.
CREATE FUNCTION north_star_internal.ledger_result_period(company uuid, INOUT since_day date, INOUT through_day date)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE cal record; BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)) THEN since_day := NULL; through_day := NULL; RETURN; END IF;
  through_day := coalesce(through_day,north_star_internal.ledger_business_day(company,statement_timestamp()));
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(),company,CASE WHEN isfinite(through_day) THEN through_day END);
  since_day := CASE WHEN cal.zone IS NOT NULL THEN coalesce(since_day,north_star_internal.ledger_fiscal_start(through_day,cal.fiscal_month)) END;
  IF since_day IS NULL OR NOT isfinite(since_day) OR since_day>through_day OR since_day<=date '0001-01-01' THEN since_day := NULL; through_day := NULL; END IF; END $$;

-- The income and cost lines that name one record, in a period. `goods`: what items cost
-- stands in it, by the door that booked it (0327) or by the account that holds nothing else.
CREATE FUNCTION north_star_internal.ledger_own_result_lines(company uuid, wanted text, own uuid, since_day date, through_day date)
RETURNS TABLE (entry_id uuid, line_number integer, day date, entry_kind text, account_id uuid, code text, label text, class text, currency_code text,
  side text, amount bigint, goods boolean, source_type_id text, record_id uuid, source_header_revision bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET plan_cache_mode = force_custom_plan AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  -- Written as 0327 is, and planned for this company and these days: the entries of the
  -- period first, then their lines, so that no wrong guess reads line by line.
  RETURN QUERY WITH sets AS MATERIALIZED (
    SELECT s.set_id FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'=wanted AND m->>'recordId'=own::text
  ), accounts AS MATERIALIZED (
    SELECT a.account_id,a.account_code AS code,a.label,a.kind_role_id,r.role_class AS class FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company)
  ), entries AS MATERIALIZED (
    SELECT y.entry_id,y.currency_code,y.accounting_date AS day,y.entry_kind,y.source_type_id,y.record_id,y.source_header_revision,
      coalesce(y.reason_code LIKE 'stock.%',false) OR coalesce(y.source_type_id LIKE 'northstar.stock:%',false) AS stock
      FROM platform.ledger_entries y WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND y.accounting_date BETWEEN since_day AND through_day
  ), lines AS MATERIALIZED (
    SELECT n.*,l.line_number,l.account_id,l.side,l.amount FROM entries n
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)=(t,e,n.entry_id,company,n.currency_code)
      WHERE CASE WHEN l.dimension_set_id IN (SELECT s.set_id FROM sets s) THEN true ELSE false END
  )
  SELECT l.entry_id,l.line_number,l.day,l.entry_kind,a.account_id,a.code,a.label,a.class,l.currency_code,l.side,l.amount,
      a.class='expense' AND (l.stock OR a.kind_role_id IN ('northstar.ledger:role.cost_of_sales','northstar.ledger:role.purchase_price_variance','northstar.ledger:role.stock_differences')),
      l.source_type_id,l.record_id,l.source_header_revision
    FROM lines l JOIN accounts a ON a.account_id=l.account_id; END $$;

-- Everything a person may open as their own: each company where they hold the right and
-- each kind there. Empty without the right, and then nothing else was read.
CREATE FUNCTION platform.ledger_own_results(released uuid, pinned_fence bigint, epoch text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH held AS MATERIALIZED (
    SELECT DISTINCT c.company_id FROM platform.current_policy_memberships m
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
      JOIN platform.ledger_companies c ON (c.tenant_id,c.environment_id)=(m.tenant_id,m.environment_id) AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c.company_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
          nullif(current_setting('north_star.principal_id',true),'')::uuid)
        AND m.revoked_at IS NULL AND g.revoked_at IS NULL AND g.permission_id='northstar.ledger:permission.own_result_read'
  ), found AS MATERIALIZED (
    -- Worked out once for each: read in place, it was asked again for every use below.
    SELECT h.company_id,north_star_internal.ledger_own_result(h.company_id,released,pinned_fence,epoch,k->>'dimensionId') AS one
      FROM held h CROSS JOIN LATERAL jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')#>'{ledgerDimensions,kinds}','[]')) k
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('company',company_id,'kind',one-'record') ORDER BY one->>'name',company_id,one->>'id'),'[]')
    FROM found WHERE one IS NOT NULL
$$;

-- The one column. An account whose amount holds what items cost has none for who may not
-- read that, and neither has the total of the costs: a part, or a rest, would tell it.
CREATE FUNCTION platform.ledger_own_result_page(company uuid, released uuid, pinned_fence bigint, epoch text, wanted text, through_day date, since_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET plan_cache_mode = force_custom_plan AS $$
DECLARE own jsonb := north_star_internal.ledger_own_result(company,released,pinned_fence,epoch,wanted); costs boolean; answer jsonb; BEGIN
  IF own IS NULL OR own->>'state'<>'own' THEN RETURN own; END IF;
  SELECT p.since_day,p.through_day INTO since_day,through_day FROM north_star_internal.ledger_result_period(company,since_day,through_day) p;
  IF since_day IS NULL THEN RETURN NULL; END IF;
  costs := coalesce(north_star_internal.stock_cost_right(company,released),false);
  WITH accounts AS (
    SELECT l.currency_code,u.minor_unit,l.class,l.account_id,l.code,l.label,bool_or(l.goods) AND NOT costs AS kept,
        sum(CASE WHEN (l.side='D')=(l.class='expense') THEN l.amount::numeric ELSE -l.amount::numeric END) AS amount
      FROM north_star_internal.ledger_own_result_lines(company,wanted,(own->>'record')::uuid,since_day,through_day) l
      JOIN platform.ledger_currencies u USING (currency_code) GROUP BY 1,2,3,4,5,6
  ), shown AS (SELECT * FROM accounts WHERE kept OR amount<>0)
  SELECT own-'record'||jsonb_build_object('from',since_day,'through',through_day,
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency_code,'minorUnit',minor_unit,'class',class,'account',account_id,'code',code,'label',label,
      'amount',CASE WHEN NOT kept THEN amount::text END) ORDER BY currency_code COLLATE "C",class DESC,code COLLATE "C",account_id) FROM shown),'[]')) INTO answer;
  RETURN answer; END $$;

-- What stands behind one amount: one row for each entry, its lines of theirs added up.
-- Several lines of one entry are said as one sum, so that the wages of a month booked in
-- one journal tell no person's pay. No entry number and no line number: they count the
-- lines of others. `others`: the entry names another one too; not which, and not how much.
CREATE FUNCTION platform.ledger_own_result_entries(company uuid, released uuid, pinned_fence bigint, epoch text, wanted text, through_day date, since_day date,
  unit text, wanted_account uuid, after_day date, after_entry uuid, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET plan_cache_mode = force_custom_plan AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  own jsonb := north_star_internal.ledger_own_result(company,released,pinned_fence,epoch,wanted); storage jsonb; catalog jsonb; answer jsonb; BEGIN
  IF own IS NULL OR own->>'state'<>'own' THEN RETURN own; END IF;
  IF through_day IS NULL OR since_day IS NULL OR unit IS NULL OR wanted_account IS NULL OR page_size NOT BETWEEN 1 AND 50 THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog');
  WITH rows AS MATERIALIZED (
    SELECT l.entry_id,l.day,l.entry_kind,l.code,l.label,l.class,l.source_type_id,l.record_id,l.source_header_revision,bool_or(l.goods) AS goods,
        sum(CASE WHEN (l.side='D')=(l.class='expense') THEN l.amount::numeric ELSE -l.amount::numeric END) AS amount
      FROM north_star_internal.ledger_own_result_lines(company,wanted,(own->>'record')::uuid,since_day,through_day) l
      WHERE l.account_id=wanted_account AND l.currency_code=unit GROUP BY 1,2,3,4,5,6,7,8,9
  ), page AS (
    SELECT * FROM rows WHERE after_day IS NULL OR (day,entry_id)>(after_day,after_entry) ORDER BY day,entry_id LIMIT page_size+1
  ), held AS (SELECT code,label,class,bool_or(goods) AS goods,sum(amount) AS total FROM rows GROUP BY 1,2,3)
  SELECT own-'record'||CASE WHEN h.goods AND NOT coalesce(north_star_internal.stock_cost_right(company,released),false)
      THEN jsonb_build_object('code',h.code,'accountLabel',h.label,'costHidden',true)
    ELSE jsonb_build_object('code',h.code,'accountLabel',h.label,'class',h.class,'minorUnit',u.minor_unit,'total',h.total::text,
      'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('day',p.day,'entry',p.entry_id,'kind',p.entry_kind,'amount',p.amount::text,
          'others',EXISTS (SELECT FROM platform.ledger_lines o JOIN platform.ledger_dimension_sets s
              ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(o.tenant_id,o.environment_id,o.company_id,o.dimension_set_id)
            CROSS JOIN LATERAL jsonb_array_elements(s.members) m
            WHERE (o.tenant_id,o.environment_id,o.company_id,o.entry_id)=(t,e,company,p.entry_id)
              AND m->>'dimensionId'=wanted AND m->>'recordId'<>own->>'record'),
          'source',north_star_internal.ledger_visible_source(t,e,company,p.source_type_id,p.record_id,p.source_header_revision,storage,catalog))
          ORDER BY p.day,p.entry_id),'[]') FROM page p)) END
    INTO answer FROM held h CROSS JOIN platform.ledger_currencies u WHERE u.currency_code=unit;
  RETURN coalesce(answer,own-'record'||'{"rows":[]}'); END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_own_result(uuid,uuid,bigint,text,text),north_star_internal.ledger_result_period(uuid,date,date),
  north_star_internal.ledger_own_result_lines(uuid,text,uuid,date,date),platform.ledger_own_results(uuid,bigint,text),
  platform.ledger_own_result_page(uuid,uuid,bigint,text,text,date,date),
  platform.ledger_own_result_entries(uuid,uuid,bigint,text,text,date,date,text,uuid,date,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_own_results(uuid,bigint,text),platform.ledger_own_result_page(uuid,uuid,bigint,text,text,date,date),
  platform.ledger_own_result_entries(uuid,uuid,bigint,text,text,date,date,text,uuid,date,uuid,integer) TO north_star_runtime;

-- From 0301, with the new tick.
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
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT replace(read.id,':entity.',':permission.document_paper_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'makePapers'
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

-- From 0352, with one more name that waits for its own yes where people sign in.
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
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person'))) part(name,stands)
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
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
