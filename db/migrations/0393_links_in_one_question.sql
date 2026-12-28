-- BATCH-283 (note 76 j): which links can be sent again is ONE question for a page of them.
--
-- 0366 judged each of up to fifty links by itself, and each judgement read the live design, the
-- stored tables and the design the paper was made from again: twelve seconds for a page. Here they
-- are read once and handed on. How a link is judged stays the text it was: the functions that judge
-- one link are repeated below from their own definitions, and only the reading is replaced. Nobody
-- may call the repeated ones, and `contact_links_ended` keeps its callers: no new right is given.

-- What the links of a page share. [1] whose page it is, [2] the live design, [3] the stored tables,
-- [4] what roles read, [5] what this person has of the papers of the type, by action, [6] the design
-- the paper in hand was made from, [7] the rights this person has in the company and [8] over what all
-- companies share, as `document_granted` finds them. Whatever is asked for anything else is read as
-- before. The first three set no search path, so that PostgreSQL folds them into the question of the
-- judge that calls them, which sets its own; a call of its own for each took a third of the time.
CREATE FUNCTION platform.document_app_on_page(page jsonb[],t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text) IS DISTINCT FROM (page[1]->>'tenant',page[1]->>'environment') THEN platform.document_app(t,e,release_key)
    WHEN release_key IS NULL OR release_key::text=page[1]->>'release' THEN page[2]
    WHEN release_key::text=page[1]->>'issued' THEN page[6] ELSE platform.document_app(t,e,release_key) END
$$;
CREATE FUNCTION platform.document_storage_on_page(page jsonb[],t uuid,e uuid) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (t::text,e::text)=(page[1]->>'tenant',page[1]->>'environment') THEN page[3] ELSE platform.document_storage(t,e) END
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
    WHEN scope=page[1]->>'company' THEN page[7] ? (permission || ' ' || resource)
    WHEN scope='shared' THEN page[8] ? (permission || ' ' || resource) ELSE platform.document_granted(scope,permission,resource) END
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
REVOKE ALL ON FUNCTION platform.document_app_on_page(jsonb[],uuid,uuid,uuid),platform.document_storage_on_page(jsonb[],uuid,uuid),
  platform.document_fields_on_page(jsonb[],text,text,text,uuid),platform.document_granted_on_page(jsonb[],text,text,text),
  platform.document_grants_of_page(text) FROM PUBLIC;

-- The functions that judge one link, word for word, over a page that was read before. Each comes
-- after the ones it calls.
DO $$ DECLARE judges text[]:=ARRAY['document_record_query_granted','document_source_allowed',
    'document_names_right','document_names_allowed','document_module_paper_allowed','document_module_generated_allowed',
    'document_generated_allowed','document_paper_whole','document_paper_by_tick','paper_sender','contact_by_role','record_kept_from_roles',
    'paper_kept_from_roles','contact_sent_as_before','contact_version_allowed','contact_version_stands','contact_record_caption','contact_command_authority'];
  judge text; one text; said text; made regprocedure; BEGIN
  FOREACH judge IN ARRAY judges LOOP
    -- One of this name, or the subquery fails: then nothing here is known to be the same.
    said:=pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname=judge));
    said:=replace(said,'platform.live_role_reads()','(page[4])');
    FOREACH one IN ARRAY judges || ARRAY['document_app','document_storage','document_fields','document_granted'] LOOP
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
DECLARE p platform.active_release_pointers; g platform.contact_grants; a platform.contact_accounts; link jsonb; zone text; page jsonb[];
  issued uuid; stands text; called jsonb:='{}'; whose text; observed timestamptz:=platform.staff_observed_time(); BEGIN
  SELECT x.* INTO p FROM platform.document_identity() i JOIN platform.active_release_pointers x USING(tenant_id,environment_id);
  IF NOT EXISTS(SELECT FROM platform.contact_grants_ended(co,entity,observed)) THEN RETURN; END IF;
  page:=ARRAY[jsonb_build_object('tenant',p.tenant_id,'environment',p.environment_id,'company',co,'entity',entity,'release',p.release_id),
    platform.document_app(p.tenant_id,p.environment_id,p.release_id),platform.document_storage(p.tenant_id,p.environment_id),
    platform.live_role_reads(),jsonb_build_object('view',platform.document_fields(co::text,entity,'view'),
      'download',platform.document_fields(co::text,entity,'download'),'paper',platform.document_fields(co::text,entity,'paper')),NULL,platform.document_grants_of_page(co::text),
    platform.document_grants_of_page('shared')];
  FOR g IN SELECT x.* FROM platform.contact_grants_ended(co,entity,observed) x
    WHERE (after IS NULL OR (x.issued_at,x.grant_id)<(SELECT y.issued_at,y.grant_id FROM platform.contact_grants y
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.entity_id,y.grant_id)=(p.tenant_id,p.environment_id,co,entity,after)))
      AND coalesce((SELECT can_issue FROM platform.contact_command_authority_on_page(page,co,entity,x.record_id)),false)
    ORDER BY x.issued_at DESC,x.grant_id DESC LIMIT 50 LOOP
    grant_id:=g.grant_id; record_id:=NULL; record_label:=NULL; recipient:=NULL; definition_id:=NULL; label:=NULL; version_id:=NULL; lapsed:=NULL; again:=NULL;
    stands:=NULL;
    SELECT value INTO link FROM jsonb_array_elements(page[2]->'customerLinks')
      WHERE value->>'definitionId'=g.definition_id AND value->>'entityId'=entity;
    IF link IS NOT NULL THEN
      zone:=platform.contact_zone(g);
      IF link #>> '{purpose,kind}'='decide' AND NOT platform.contact_grant_answers(g,observed) THEN
        lapsed:=platform.contact_day(g.answers_until,zone);
        again:=platform.contact_day(observed+make_interval(hours=>(link->>'maximumLifetimeHours')::int),zone); END IF;
      -- The papers of a page were mostly made from one design: it is read when it changes.
      SELECT v.release_id INTO issued FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
        (g.tenant_id,g.environment_id,co::text,entity,g.record_id,g.version_id);
      IF issued<>p.release_id AND issued::text IS DISTINCT FROM page[1]->>'issued' THEN
        page[6]:=platform.document_app(p.tenant_id,p.environment_id,issued); page[1]:=page[1] || jsonb_build_object('issued',issued); END IF;
      g.release_id:=p.release_id;
      stands:=CASE WHEN link #>> '{purpose,kind}'='decide' THEN platform.contact_version_stands_on_page(page,g) ELSE 'waiting' END;
      -- Sent again, a paper needs every line it shows: asked as contact_staff_terms asks it.
      g.grant_id:=NULL;
      IF stands='waiting' AND platform.contact_version_allowed_on_page(page,g,link) IS NOT TRUE THEN stands:='changed'; END IF; END IF;
    IF stands IS NOT NULL THEN
      SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.account_id);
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
