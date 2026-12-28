-- BATCH-283 (notes 76 j, 83 a): which links can be sent again is ONE question for a page of them.
--
-- 0366 judged each of up to fifty links by itself, and each judgement read the live design, the
-- stored tables and the design the paper was made from again: twelve seconds for a page. Here they
-- are read once, cut to what the papers of the page name, and handed on. How a link is judged stays
-- the text it was: the functions that judge one link are repeated below from their own definitions,
-- and only the reading is replaced. Nobody may call the repeated ones, and `contact_links_ended`
-- keeps its callers: no new right is given.

-- What the links of a page share:
--  [1] whose page it is, [4] what roles read, and only where that says anything (nobody else asks for
--      them) [2] the live design and [3] the stored tables,
--  [5] what this person has of the papers of the type, by action,
--  [6] the live design and [7] the design the paper in hand was made from, both with only the lists and
--      the fields the papers of the page name, [8] the stored tables of the types they name,
--  [9] the move each kind of link asks for, [10] what a record of these types is called by,
--  [11] the rights this person has in the company and [12] over what all companies share.
-- Whatever is asked for anything else is read as before. The readings that hand on a design set no
-- search path, so that PostgreSQL folds them into the question of the judge, which sets its own.
CREATE FUNCTION platform.document_app_on_page(page jsonb[],t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text)=(page[1]->>'tenant',page[1]->>'environment') AND (release_key IS NULL OR release_key::text=page[1]->>'release')
      AND page[2] IS NOT NULL THEN page[2] ELSE platform.document_app(t,e,release_key) END
$$;
CREATE FUNCTION platform.document_storage_on_page(page jsonb[],t uuid,e uuid) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text)=(page[1]->>'tenant',page[1]->>'environment') AND page[3] IS NOT NULL THEN page[3] ELSE platform.document_storage(t,e) END
$$;
CREATE FUNCTION platform.document_app_cut_on_page(page jsonb[],t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text) IS DISTINCT FROM (page[1]->>'tenant',page[1]->>'environment') THEN platform.document_app(t,e,release_key)
    WHEN release_key IS NULL OR release_key::text=page[1]->>'release' THEN page[6]
    WHEN release_key::text=page[1]->>'issued' THEN page[7] ELSE platform.document_app(t,e,release_key) END
$$;
CREATE FUNCTION platform.document_storage_cut_on_page(page jsonb[],t uuid,e uuid) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text)=(page[1]->>'tenant',page[1]->>'environment') THEN page[8] ELSE platform.document_storage(t,e) END
$$;
CREATE FUNCTION platform.document_app_named_on_page(page jsonb[],t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text)=(page[1]->>'tenant',page[1]->>'environment') AND (release_key IS NULL OR release_key::text=page[1]->>'release')
    THEN page[10] ELSE platform.document_app(t,e,release_key) END
$$;
CREATE FUNCTION platform.document_fields_on_page(page jsonb[],scope text,entity text,action text,active_release uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (scope,entity)=(page[1]->>'company',page[1]->>'entity') AND page[5] ? action
      AND (active_release IS NULL OR active_release::text=page[1]->>'release')
    THEN nullif(page[5]->action,'null'::jsonb) ELSE platform.document_fields(scope,entity,action,active_release) END
$$;
CREATE FUNCTION platform.document_granted_on_page(page jsonb[],scope text,permission text,resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN permission IS NULL OR resource IS NULL THEN platform.document_granted(scope,permission,resource)
    WHEN scope=page[1]->>'company' THEN page[11] ? (permission || ' ' || resource)
    WHEN scope='shared' THEN page[12] ? (permission || ' ' || resource) ELSE platform.document_granted(scope,permission,resource) END
$$;
-- The design handed in is a cut one, so what the page does not hold is asked of the whole.
CREATE FUNCTION platform.contact_decision_edge_on_page(page jsonb[],app jsonb,entity text,operation text)
RETURNS TABLE(state_field text,from_state text,to_state text) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT x->>'state_field',x->>'from_state',x->>'to_state' FROM jsonb_array_elements(page[9]->operation) x WHERE entity=page[1]->>'entity'
  UNION ALL SELECT x.* FROM platform.contact_decision_edge(platform.document_app((page[1]->>'tenant')::uuid,(page[1]->>'environment')::uuid,
    (page[1]->>'release')::uuid),entity,operation) x
    WHERE (entity=page[1]->>'entity' AND page[9] ? operation) IS NOT TRUE
$$;
-- 0048's question, asked for every right at once. No ID of a right or of what it is for has a space.
CREATE FUNCTION platform.document_grants_of_page(scope text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(g.permission_id || ' ' || g.resource_id,true),'{}'::jsonb) FROM platform.document_identity() i
    JOIN platform.current_policy_memberships m USING(tenant_id,environment_id,principal_id)
    JOIN platform.current_policy_roles r USING(tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
    WHERE m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id::text=scope)
$$;

-- A design, or the stored tables, with only what is found by one of these IDs. The judges below find a
-- list, a field and a stored table by its ID and by nothing else; what is cut away altogether they do
-- not name, or this migration stops.
CREATE FUNCTION platform.contact_design_cut(design jsonb,ids text[]) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT design-ARRAY['surfaces','operations','queries','fields'] || jsonb_build_object(
    'queries',coalesce((SELECT jsonb_agg(q ORDER BY n) FROM jsonb_array_elements(design->'queries') WITH ORDINALITY x(q,n) WHERE q->>'queryId'=ANY(ids)),'[]'),
    'fields',coalesce((SELECT jsonb_agg(f ORDER BY n) FROM jsonb_array_elements(design->'fields') WITH ORDINALITY x(f,n) WHERE f->>'fieldId'=ANY(ids)),'[]'))
$$;
CREATE FUNCTION platform.contact_storage_cut(storage jsonb,ids text[]) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT storage-ARRAY['physicalMapping','entities'] || jsonb_build_object('entities',coalesce((SELECT jsonb_agg(t ORDER BY n)
    FROM jsonb_array_elements(storage->'entities') WITH ORDINALITY x(t,n) WHERE t->>'entityId'=ANY(ids || ARRAY(
      SELECT unnest(ARRAY[r->>'sourceEntityId',r->>'targetEntityId']) FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=ANY(ids)))),'[]'))
$$;
-- What a record is called by (0116) is asked of the lists over its type, of the record pages over those,
-- and of the fields it stores.
CREATE FUNCTION platform.contact_names_cut(design jsonb,storage jsonb,types text[]) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH lists AS MATERIALIZED (SELECT q,n FROM jsonb_array_elements(design->'queries') WITH ORDINALITY x(q,n) WHERE q #>> '{sourceEntity,targetId}'=ANY(types))
  SELECT jsonb_build_object('permissions',design->'permissions','queries',coalesce((SELECT jsonb_agg(q ORDER BY n) FROM lists),'[]'),
    'surfaces',coalesce((SELECT jsonb_agg(s ORDER BY n) FROM jsonb_array_elements(design->'surfaces') WITH ORDINALITY x(s,n)
      WHERE s->>'surfaceRole'='record' AND s #>> '{dataSource,targetId}' IN (SELECT q->>'queryId' FROM lists)),'[]'),
    'fields',coalesce((SELECT jsonb_agg(f ORDER BY n) FROM jsonb_array_elements(design->'fields') WITH ORDINALITY x(f,n)
      WHERE f->>'fieldId' IN (SELECT c->>'canonicalFieldId' FROM jsonb_array_elements(storage->'entities') t,jsonb_array_elements(t->'columns') c
        WHERE t->>'entityId'=ANY(types))),'[]'))
$$;
REVOKE ALL ON FUNCTION platform.document_app_on_page(jsonb[],uuid,uuid,uuid),platform.document_storage_on_page(jsonb[],uuid,uuid),
  platform.document_app_cut_on_page(jsonb[],uuid,uuid,uuid),platform.document_storage_cut_on_page(jsonb[],uuid,uuid),
  platform.document_app_named_on_page(jsonb[],uuid,uuid,uuid),platform.document_fields_on_page(jsonb[],text,text,text,uuid),
  platform.document_granted_on_page(jsonb[],text,text,text),platform.contact_decision_edge_on_page(jsonb[],jsonb,text,text),
  platform.document_grants_of_page(text),platform.contact_design_cut(jsonb,text[]),platform.contact_storage_cut(jsonb,text[]),
  platform.contact_names_cut(jsonb,jsonb,text[]) FROM PUBLIC;

-- The functions that judge one link, word for word, over a page that was read before. Each comes
-- after the ones it calls. `cut`: those that read the cut design, and what they hand it to.
DO $$ DECLARE judges text[]:=ARRAY['document_record_query_granted','document_source_allowed','document_names_right','document_names_allowed',
    'document_module_paper_allowed','document_module_generated_allowed','document_generated_allowed','document_paper_whole','document_paper_by_tick',
    'paper_sender','contact_by_role','record_kept_from_roles','paper_kept_from_roles','contact_sent_as_before','contact_version_allowed',
    'contact_version_stands','contact_record_caption','contact_command_authority'];
  cut text[]:=ARRAY['document_source_allowed','document_names_right','document_names_allowed','document_module_paper_allowed',
    'contact_version_stands','contact_command_authority'];
  judge text; one text; said text; made regprocedure; BEGIN
  FOREACH judge IN ARRAY judges LOOP
    -- One of this name, or the subquery fails: then nothing here is known to be the same.
    said:=pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname=judge));
    IF judge=ANY(cut) AND said ~ '''(surfaces|operations|physicalMapping)''' THEN
      RAISE EXCEPTION '% reads what the page cuts away',judge; END IF;
    said:=replace(said,'platform.live_role_reads()','(page[4])');
    IF judge=ANY(cut) OR judge='contact_record_caption' THEN
      said:=replace(replace(said,'platform.document_storage(','platform.document_storage_cut_on_page(page,'),'platform.document_app(',
        CASE judge WHEN 'contact_record_caption' THEN 'platform.document_app_named_on_page(page,' ELSE 'platform.document_app_cut_on_page(page,' END); END IF;
    FOREACH one IN ARRAY judges || ARRAY['document_app','document_storage','document_fields','document_granted','contact_decision_edge'] LOOP
      said:=replace(said,'platform.'||one||'(','platform.'||one||'_on_page(page,'); END LOOP;
    said:=replace(said,'FUNCTION platform.'||judge||'_on_page(page,','FUNCTION platform.'||judge||'_on_page(page jsonb[], ');
    EXECUTE said;
    SELECT p.oid::regprocedure INTO STRICT made FROM pg_catalog.pg_proc p
      WHERE p.pronamespace='platform'::regnamespace AND p.proname=judge||'_on_page';
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',made); END LOOP; END $$;

-- 0366's page of ended links, with the same rows in the same order.
CREATE OR REPLACE FUNCTION platform.contact_links_ended(co uuid,entity text,after uuid)
RETURNS TABLE(grant_id uuid,record_id uuid,record_label text,recipient text,definition_id text,label text,version_id uuid,lapsed text,again text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p platform.active_release_pointers; g platform.contact_grants; a platform.contact_accounts; v platform.document_versions;
  link jsonb; zone text; design jsonb; tables jsonb; made jsonb; page jsonb[]; ids text[]; types text[]; named text[]; whose text; called jsonb:='{}'; stands text;
  observed timestamptz:=platform.staff_observed_time(); BEGIN
  SELECT x.* INTO p FROM platform.document_identity() i JOIN platform.active_release_pointers x USING(tenant_id,environment_id);
  IF NOT EXISTS(SELECT FROM platform.contact_grants_ended(co,entity,observed)) THEN RETURN; END IF;
  design:=platform.document_app(p.tenant_id,p.environment_id,p.release_id); tables:=platform.document_storage(p.tenant_id,p.environment_id);
  page:=ARRAY[jsonb_build_object('tenant',p.tenant_id,'environment',p.environment_id,'company',co,'entity',entity,'release',p.release_id),
    NULL,NULL,platform.live_role_reads(),jsonb_build_object('view',platform.document_fields(co::text,entity,'view'),
      'download',platform.document_fields(co::text,entity,'download')),
    NULL,NULL,NULL,NULL,NULL,platform.document_grants_of_page(co::text),platform.document_grants_of_page('shared')];
  IF page[4]<>'[]' THEN page[2]:=design; page[3]:=tables; END IF;
  -- Only who sends by the tick (0379) is asked for the papers of the tick.
  IF page[11] ? (replace(entity,':entity.',':permission.document_send_') || ' ' || entity) THEN
    page[5]:=page[5] || jsonb_build_object('paper',platform.document_fields(co::text,entity,'paper')); END IF;
  ids:=ARRAY[entity]; types:=ids;
  page[6]:=platform.contact_design_cut(design,ids); page[8]:=platform.contact_storage_cut(tables,ids);
  page[9]:=(SELECT coalesce(jsonb_object_agg(o,coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM platform.contact_decision_edge(design,entity,o) x),'[]')),'{}')
    FROM (SELECT DISTINCT l #>> '{purpose,approveOperationId}' AS o FROM jsonb_array_elements(design->'customerLinks') l
      WHERE l->>'entityId'=entity AND l #>> '{purpose,approveOperationId}' IS NOT NULL) moves);
  page[10]:=platform.contact_names_cut(design,tables,types);
  FOR g IN SELECT x.* FROM platform.contact_grants_ended(co,entity,observed) x
    WHERE (after IS NULL OR (x.issued_at,x.grant_id)<(SELECT y.issued_at,y.grant_id FROM platform.contact_grants y
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.entity_id,y.grant_id)=(p.tenant_id,p.environment_id,co,entity,after)))
      AND coalesce((SELECT can_issue FROM platform.contact_command_authority_on_page(page,co,entity,x.record_id)),false)
    ORDER BY x.issued_at DESC,x.grant_id DESC LIMIT 50 LOOP
    grant_id:=g.grant_id; record_id:=NULL; record_label:=NULL; recipient:=NULL; definition_id:=NULL; label:=NULL; version_id:=NULL; lapsed:=NULL; again:=NULL;
    stands:=NULL;
    SELECT value INTO link FROM jsonb_array_elements(design->'customerLinks')
      WHERE value->>'definitionId'=g.definition_id AND value->>'entityId'=entity;
    IF link IS NOT NULL THEN
      zone:=platform.contact_zone(g);
      IF link #>> '{purpose,kind}'='decide' AND NOT platform.contact_grant_answers(g,observed) THEN
        lapsed:=platform.contact_day(g.answers_until,zone);
        again:=platform.contact_day(observed+make_interval(hours=>(link->>'maximumLifetimeHours')::int),zone); END IF;
      SELECT x.* INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.version_id)=
        (g.tenant_id,g.environment_id,co::text,entity,g.record_id,g.version_id);
      SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.account_id);
      -- Every ID a paper names, wherever it stands in it. Mostly the papers of a page name the same and
      -- were made from one design: what is cut out for them is cut out again only when one names more.
      named:=ARRAY(SELECT DISTINCT x #>> '{}' FROM jsonb_path_query(coalesce(v.generated_source,'{}'),'$.** ? (@.type()=="string")') x
        WHERE x #>> '{}' ~ '^[a-z][a-z0-9.]*:[a-z]' UNION SELECT a.contact_type WHERE a.contact_type IS NOT NULL);
      IF NOT named<@ids THEN
        ids:=ids || named; page[6]:=platform.contact_design_cut(design,ids); page[8]:=platform.contact_storage_cut(tables,ids);
        page[7]:=platform.contact_design_cut(made,ids); END IF;
      IF v.release_id<>p.release_id AND v.release_id::text IS DISTINCT FROM page[1]->>'issued' THEN
        made:=platform.document_app(p.tenant_id,p.environment_id,v.release_id);
        page[7]:=platform.contact_design_cut(made,ids); page[1]:=page[1] || jsonb_build_object('issued',v.release_id); END IF;
      g.release_id:=p.release_id;
      stands:=CASE WHEN link #>> '{purpose,kind}'='decide' THEN platform.contact_version_stands_on_page(page,g) ELSE 'waiting' END;
      -- Sent again, a paper needs every line it shows: asked as contact_staff_terms asks it.
      g.grant_id:=NULL;
      IF stands='waiting' AND platform.contact_version_allowed_on_page(page,g,link) IS NOT TRUE THEN stands:='changed'; END IF; END IF;
    IF stands IS NOT NULL THEN
      IF NOT a.contact_type=ANY(types) THEN types:=types || a.contact_type; page[10]:=platform.contact_names_cut(design,tables,types); END IF;
      record_id:=g.record_id; definition_id:=g.definition_id; label:=link->>'label';
      record_label:=coalesce(platform.contact_record_caption_on_page(page,g.tenant_id,g.environment_id,co,entity,g.record_id,p.release_id),g.record_id::text);
      -- Who gets several of them is called by one name, read once.
      whose:=a.contact_type || ' ' || a.contact_id;
      IF NOT called ? whose THEN called:=called || jsonb_build_object(whose,
        coalesce(platform.contact_record_caption_on_page(page,g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text)); END IF;
      recipient:=called->>whose;
      version_id:=CASE stands WHEN 'waiting' THEN g.version_id END;
    ELSE lapsed:=NULL; again:=NULL; END IF;
    RETURN NEXT; END LOOP; END $$;
