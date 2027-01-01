-- RECORD-TREE-6: what is a role's own passes down a tree of records, where a company chose it.
-- For the owner, all that is new here. One part of a change stays closed in the real sign-in, alone and inside a set
-- (staff_member_closed_part, one line more in the text that is there). Two functions that only the ones below may ask: own_rule
-- (which records a choice makes own, so that two roles are compared by all of it) and record_own_by_tree (whether one
-- record names the person, or stands under one that does). The two questions of 0379 are stated again with them, and
-- their copies for a page of ended links (0393) are made from the new texts. No table, login, role, right or grant.
-- One line more in staff_member_closed_part, whatever its last text is, so that no line of a later one is lost.
DO $$ DECLARE said text; was constant text:='SELECT EXISTS (SELECT FROM (VALUES'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_member_closed_part(jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'RECORD-TREE-6: staff_member_closed_part is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,was||$b$
      -- RECORD-TREE-6: what is a role's own passes down a tree of records.
      ('declareRoleReads','$.**.ownUnder'),$b$); END $$;

-- Which records a role's choice makes a person's own: the link, the tree and that role's own links above. NULL: the
-- role reads them all. The same as `ownRule` (role-reads.ts); the type of a line's record stands in the tree.
CREATE FUNCTION platform.own_rule(own jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(own)='object' THEN jsonb_build_array(own->'relationId',own->'tree') END
$$;

-- Whether a record is the person's by a tree: it, or one it stands under, names them by the role's own link on that
-- type. The same as `ownRecordsPredicate` answers for a list, asked upwards here. Every step is held to the tenant,
-- the environment and, between two records of a company, that company; it ends at 20 levels. Two companies can hold a
-- record under one ID: then both must be theirs, as in `isOwnRecord`. No such record, or no such tree: not theirs.
CREATE FUNCTION platform.record_own_by_tree(t uuid,e uuid,storage jsonb,tree jsonb,type text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE one record; steps text; named text; entity jsonb; mine boolean; BEGIN
  SELECT x INTO entity FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId'=type;
  IF entity IS NULL THEN RETURN false; END IF;
  FOR one IN SELECT l->>'from' AS below,l->>'to' AS above,f->>'physicalTableName' AS stored,f #>> '{recordIdentity,column}' AS id,
      f #>> '{legalEntity,column}' AS company,a #>> '{legalEntity,column}' AS company_above,r #>> '{relationColumn,physicalName}' AS link
      FROM jsonb_array_elements(tree->'links') l
      LEFT JOIN jsonb_array_elements(storage->'entities') f ON f->>'entityId'=l->>'from'
      LEFT JOIN jsonb_array_elements(storage->'entities') a ON a->>'entityId'=l->>'to'
      LEFT JOIN jsonb_array_elements(storage->'relations') r ON r->>'relationId'=l->>'relationId' AND r->>'sourceEntityId'=l->>'from' LOOP
    IF one.stored IS NULL OR one.link IS NULL THEN RETURN false; END IF;
    steps:=concat_ws(' UNION ALL ',steps,format('SELECT %L::text AS type,c.%I AS id,%s AS company FROM north_star_module.%I c
      WHERE w.type=%L AND c.%I=w.id AND c.%I IS NOT NULL AND c.tenant_id=$1 AND c.environment_id=$2%s',one.above,one.link,
      CASE WHEN one.company IS NULL OR one.company_above IS NULL THEN 'NULL::uuid' ELSE 'w.company' END,one.stored,one.below,one.id,one.link,
      CASE WHEN one.company IS NULL THEN '' ELSE format(' AND c.%I=w.company',one.company) END)); END LOOP;
  FOR one IN SELECT o->>'entityId' AS type,f->>'physicalTableName' AS stored,f #>> '{recordIdentity,column}' AS id,
      f #>> '{legalEntity,column}' AS company,r #>> '{relationColumn,physicalName}' AS link,r->>'targetEntityId' AS person
      FROM jsonb_array_elements(tree->'own') o
      LEFT JOIN jsonb_array_elements(storage->'entities') f ON f->>'entityId'=o->>'entityId'
      LEFT JOIN jsonb_array_elements(storage->'relations') r ON r->>'relationId'=o->>'relationId' AND r->>'sourceEntityId'=o->>'entityId' LOOP
    IF one.stored IS NULL OR one.link IS NULL THEN RETURN false; END IF;
    named:=concat_ws(' OR ',named,format('(w.type=%L AND EXISTS(SELECT FROM north_star_module.%I c WHERE c.%I=w.id AND c.tenant_id=$1 AND c.environment_id=$2%s
      AND c.%I=(SELECT l.record_id FROM north_star_internal.staff_linked_record_read() l WHERE l.entity_id=%L)))',one.type,one.stored,one.id,
      CASE WHEN one.company IS NULL THEN '' ELSE format(' AND c.%I=w.company',one.company) END,one.link,one.person)); END LOOP;
  IF steps IS NULL OR named IS NULL THEN RETURN false; END IF;
  EXECUTE format('WITH RECURSIVE w(root,type,id,company,d) AS (
      SELECT %1$s,%2$L::text,c.%3$I,%1$s,0 FROM north_star_module.%4$I c WHERE c.tenant_id=$1 AND c.environment_id=$2 AND c.%3$I=$3
      UNION ALL SELECT w.root,n.type,n.id,n.company,w.d+1 FROM w CROSS JOIN LATERAL (%5$s) n WHERE w.d<20)
    SELECT bool_and(theirs) FROM (SELECT bool_or(%6$s) AS theirs FROM w GROUP BY w.root) every_company',
    CASE WHEN entity #>> '{legalEntity,column}' IS NULL THEN 'NULL::uuid' ELSE format('c.%I',entity #>> '{legalEntity,column}') END,
    type,entity #>> '{recordIdentity,column}',entity->>'physicalTableName',steps,named) INTO mine USING t,e,record_key;
  RETURN coalesce(mine,false); END $$;
REVOKE ALL ON FUNCTION platform.own_rule(jsonb),platform.record_own_by_tree(uuid,uuid,jsonb,jsonb,text,uuid) FROM PUBLIC;

-- Whether one record is somebody else's for this person (`ownRecordsFor`): 0379's text, and a choice with a tree.
CREATE OR REPLACE FUNCTION platform.record_kept_from_roles(co text,type text,record_key uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; reads jsonb:=platform.live_role_reads(); held text[]; storage jsonb; plan jsonb; rel jsonb; stored uuid; BEGIN
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object') THEN RETURN false; END IF;
  SELECT * INTO i FROM platform.document_identity();
  held:=platform.roles_that_read(platform.document_app(i.tenant_id,i.environment_id),type,co);
  IF NOT platform.only_own_records(reads,held,type) THEN RETURN false; END IF;
  storage:=platform.document_storage(i.tenant_id,i.environment_id);
  FOR plan IN SELECT DISTINCT v->'own' FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object'
    AND (coalesce(cardinality(held),0)=0 OR v->>'roleKey'=ANY(held)) LOOP
    -- RECORD-TREE-6: by the tree, with the role's own links above. A line is asked through its record here too.
    IF jsonb_typeof(plan->'tree')='object' THEN
      IF plan ? 'parentRelationId' OR NOT platform.record_own_by_tree(i.tenant_id,i.environment_id,storage,plan->'tree',type,record_key) THEN RETURN true; END IF;
      CONTINUE; END IF;
    rel:=(SELECT x FROM jsonb_array_elements(storage->'relations') x WHERE x->>'relationId'=plan->>'relationId' AND x->>'sourceEntityId'=type);
    -- A line is asked through its record, never by itself.
    IF rel IS NULL OR plan ? 'parentRelationId' THEN RETURN true; END IF;
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',rel #>> '{relationColumn,physicalName}',
      (SELECT x->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId'=type))
      INTO stored USING i.tenant_id,i.environment_id,record_key;
    IF stored IS NULL OR stored IS DISTINCT FROM (SELECT l.record_id FROM north_star_internal.staff_linked_record_read() l
      WHERE l.entity_id=rel->>'targetEntityId') THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- Whether a paper shows this person something their roles do not: 0379's text, with roles compared by the whole rule.
CREATE OR REPLACE FUNCTION platform.paper_kept_from_roles(source jsonb,co text,entity text,record_key uuid) RETURNS boolean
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
        LEFT JOIN LATERAL (SELECT platform.own_rule(v->'own') AS rule FROM jsonb_array_elements(reads) v
          WHERE v->>'entityId'=type AND v->>'roleKey'=k) mine ON true
        WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND v->'hiddenFieldIds' ? hidden.f
          AND (v->>'roleKey'=k OR (mine.rule IS NOT NULL AND platform.own_rule(v->'own') IS DISTINCT FROM mine.rule))))) THEN RETURN true; END IF; END LOOP;
  FOR part IN SELECT q FROM jsonb_array_elements(parts) WITH ORDINALITY x(q,n) WHERE n>1 LOOP
    type:=part->>'entityId';
    IF part ? 'recordIds' THEN
      IF EXISTS(SELECT FROM jsonb_array_elements_text(part->'recordIds') one WHERE platform.record_kept_from_roles(co,type,one::uuid)) THEN RETURN true; END IF;
    -- The lines of a record that is theirs are theirs; those of a type kept by a link of its own are not.
    ELSIF EXISTS(SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=type AND jsonb_typeof(v->'own')='object'
        AND (part ? 'path' OR NOT v->'own' ? 'parentRelationId'))
      AND platform.only_own_records(reads,platform.roles_that_read(app,type,co),type) THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;

-- The copies for a page of ended links (0393), made again from the two texts above in the same way.
DO $$ DECLARE judge text; one text; said text; asked text[]:=ARRAY['record_kept_from_roles','paper_kept_from_roles','document_app','document_storage']; BEGIN
  FOREACH judge IN ARRAY ARRAY['record_kept_from_roles','paper_kept_from_roles'] LOOP
    said:=replace(pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname=judge)),
      'platform.live_role_reads()','(page[4])');
    FOREACH one IN ARRAY asked LOOP
      said:=replace(said,'platform.'||one||'(','platform.'||one||'_on_page(page,'); END LOOP;
    said:=replace(said,'FUNCTION platform.'||judge||'_on_page(page,','FUNCTION platform.'||judge||'_on_page(page jsonb[], ');
    EXECUTE said; END LOOP; END $$;
