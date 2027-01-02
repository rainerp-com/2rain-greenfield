-- CHANGE-ACT (slice 3 of CHANGE-1): a request for a yes that waits, or a yes nobody
-- used, was given to an action as it was. Where a change of the design makes that
-- action ask for something else, or look at something else, it is taken back in the
-- same transaction, as 0480 does where the approval itself goes: by the change of
-- the design, never as decided and never as done by a person, on a step back too.
-- It stops nothing. The live design is compared with the next one: an older request
-- is still open only because every design since asked for the same.
--
-- Whoever asked reads what changed. That is worked out from the two stored designs
-- when it is read, and names fields and links by their IDs; the program says them.
--
-- No table, role or permission.

-- What a condition says, without the words it is told in and the reads that tell it:
-- another label is no other question.
CREATE FUNCTION north_star_internal.without_words(said jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RETURN CASE jsonb_typeof(said)
    WHEN 'object' THEN (SELECT coalesce(jsonb_object_agg(k,north_star_internal.without_words(v)),'{}') FROM jsonb_each(said) x(k,v)
      WHERE k<>ALL(ARRAY['label','fieldLabel','linesLabel','words','options','countedBy','readQueryId','readQueryIds',
        'remainingQueryId','customerReadQueryId','billReadQueryIds','heldReadQueryIds','nameFieldId','numberFieldId',
        'titleFieldId','customerNameFieldId']))
    WHEN 'array' THEN (SELECT coalesce(jsonb_agg(north_star_internal.without_words(v) ORDER BY n),'[]')
      FROM jsonb_array_elements(said) WITH ORDINALITY x(v,n))
    ELSE said END; END $$;

-- Of each action of release r that needs a yes: what it asks for, what of it has to
-- be filled in, and all that it looks at, its guard rules too.
CREATE FUNCTION north_star_internal.release_asks(t uuid,e uuid,r uuid)
RETURNS TABLE (part text,asks text[],must text[],looks text[]) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH docs AS MATERIALIZED (
    SELECT p.projection_family_id AS family,convert_from(b.canonical_bytes,'UTF8')::jsonb AS doc
      FROM platform.tenant_release_chunk_links c
      JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
      JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
     WHERE (c.tenant_id,c.environment_id,c.release_id)=(t,e,r)
       AND p.projection_family_id IN ('northstar.compiler:projection-family.operation-catalog','northstar.compiler:projection-family.formula-rule')
  ), acts AS MATERIALIZED (
    SELECT op->>'operationId' AS id,op->'effect' AS effect,
           coalesce(op#>'{effect,conditions}','[]')||coalesce(op#>'{issueConditions,conditions}','[]') AS conditions
      FROM docs CROSS JOIN LATERAL jsonb_array_elements(doc->'operations') op
     WHERE doc->>'kind'='operationCatalogPayload' AND op->>'lifecycle'='active' AND jsonb_typeof(op#>'{effect,approval}')='object'
  ), guards AS MATERIALIZED (
    SELECT bound.id,b->'rule'->>'ruleId' AS rule,b->>'irHash' AS says
      FROM docs CROSS JOIN LATERAL jsonb_array_elements(doc->'bindings') b
      CROSS JOIN LATERAL jsonb_array_elements_text(b#>'{rule,boundOperationIds}') bound(id)
     WHERE doc->>'kind'='formulaRulePayload' AND bound.id IN (SELECT id FROM acts)
  )
  SELECT a.id,
    ARRAY(SELECT DISTINCT x FROM (
        SELECT jsonb_array_elements_text(coalesce(a.effect->'argumentFieldIds',a.effect#>'{approval,argumentFieldIds}','[]')) AS x
        UNION ALL SELECT c->>'fieldId' FROM jsonb_array_elements(a.conditions) c WHERE c->'link' IS NOT NULL) o ORDER BY x),
    ARRAY(SELECT DISTINCT c->>'fieldId' FROM jsonb_array_elements(a.conditions) c
      WHERE c->>'kind'='textGiven' AND c->>'asked'='true' AND c->>'otherwise'='refuse' AND c->'askedWhen' IS NULL ORDER BY 1),
    ARRAY(SELECT DISTINCT x FROM (
        SELECT north_star_internal.without_words(c)::text AS x FROM jsonb_array_elements(a.conditions) c
          WHERE NOT (c->>'kind'='textGiven' AND c->>'asked' IS NOT DISTINCT FROM 'true' AND c->'askedWhen' IS NULL)
        UNION ALL SELECT g.rule||' '||g.says||' '||coalesce((SELECT north_star_internal.without_words(s->'askedWhen')::text
            FROM jsonb_array_elements(coalesce(a.effect->'guardsAsked','[]')) s WHERE s->>'ruleId'=g.rule),'')
          FROM guards g WHERE g.id=a.id) o ORDER BY x)
    FROM acts a
$$;

-- The actions of the live design that need a yes in the next one too, and ask for or
-- look at something else there. The designs are read only where a request for a yes
-- is open.
CREATE FUNCTION north_star_internal.asks_otherwise(t uuid,e uuid,live uuid,next uuid)
RETURNS TABLE (part text) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.record_move_approvals a WHERE (a.tenant_id,a.environment_id)=(t,e)
    AND a.approval_kind='move' AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL) THEN RETURN; END IF;
  RETURN QUERY SELECT w.part FROM north_star_internal.release_asks(t,e,live) w
    JOIN north_star_internal.release_asks(t,e,next) n ON n.part=w.part
   WHERE (w.asks,w.must,w.looks) IS DISTINCT FROM (n.asks,n.must,n.looks); END $$;

-- 0480, with one more statement: what is taken back because its action asks otherwise.
CREATE OR REPLACE FUNCTION north_star_internal.under_way_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stranded jsonb; asks text[]; at timestamptz := clock_timestamp(); BEGIN
  IF EXISTS (SELECT FROM platform.record_move_approvals a WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id)
    AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL) THEN
    asks := ARRAY(SELECT can.part FROM north_star_internal.release_ends(NEW.tenant_id,NEW.environment_id,NEW.release_id) can WHERE can.sort='approval');
    UPDATE platform.record_move_approvals a SET withdrawn_at=at,withdrawn_by_release=NEW.release_id
     WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id) AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL
       AND a.operation_id<>ALL(asks);
    asks := ARRAY(SELECT o.part FROM north_star_internal.asks_otherwise(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id) o);
    UPDATE platform.record_move_approvals a SET withdrawn_at=at,withdrawn_by_release=NEW.release_id
     WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id) AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL
       AND a.approval_kind='move' AND a.operation_id=ANY(asks); END IF;
  IF north_star_internal.release_goes_back(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id) THEN RETURN NULL; END IF;
  SELECT jsonb_agg(jsonb_build_object('sort',s.sort,'part',s.part,'many',s.many)) INTO stranded
    FROM north_star_internal.under_way_stranded(NEW.tenant_id,NEW.environment_id,OLD.release_id,ARRAY[NEW.release_id],false) s;
  IF stranded IS NOT NULL THEN RAISE EXCEPTION 'release.underWay' USING DETAIL=stranded::text; END IF;
  RETURN NULL; END $$;

-- 0480, for a page before a press: also how many requests, waiting or with a yes that nobody used, are for an action
-- that asks otherwise in the next design (`asks`). It stops nothing.
CREATE OR REPLACE FUNCTION platform.under_way_before(next uuid[])
RETURNS TABLE (release uuid,sort text,part text,many bigint,back boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p platform.active_release_pointers; BEGIN
  SELECT * INTO p FROM platform.active_release_pointers a
   WHERE (a.tenant_id,a.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id());
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT s.next,s.sort,s.part,s.many,north_star_internal.release_goes_back(p.tenant_id,p.environment_id,p.release_id,s.next)
    FROM north_star_internal.under_way_stranded(p.tenant_id,p.environment_id,p.release_id,next,true) s;
  RETURN QUERY SELECT n.id,'asks'::text,o.part,w.many,north_star_internal.release_goes_back(p.tenant_id,p.environment_id,p.release_id,n.id)
    FROM (SELECT DISTINCT u.id FROM unnest(next) u(id) WHERE u.id<>p.release_id) n
    CROSS JOIN LATERAL north_star_internal.asks_otherwise(p.tenant_id,p.environment_id,p.release_id,n.id) o
    CROSS JOIN LATERAL (SELECT count(*) AS many FROM platform.record_move_approvals a
      WHERE (a.tenant_id,a.environment_id,a.operation_id)=(p.tenant_id,p.environment_id,o.part) AND a.status IN ('PENDING','APPROVED')
        AND a.approval_kind='move' AND a.withdrawn_at IS NULL) w
   WHERE w.many>0 ORDER BY n.id,o.part; END $$;

-- 0480, to whoever asked: also what changed, where the action needs a yes still.
DROP FUNCTION north_star_internal.move_approvals_taken_back(text,uuid,uuid);
CREATE FUNCTION north_star_internal.move_approvals_taken_back(p_record_type text,p_record uuid,p_company uuid)
RETURNS TABLE (operation_id text,taken_back_at timestamptz,had_a_yes boolean,changed jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH of_record AS MATERIALIZED (SELECT a.* FROM platform.record_move_approvals a
     WHERE (a.tenant_id,a.environment_id,a.record_type,a.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),p_record_type,p_record) AND a.legal_entity_id IS NOT DISTINCT FROM p_company),
  told AS MATERIALIZED (SELECT DISTINCT ON (a.operation_id) a.tenant_id,a.environment_id,a.operation_id,a.withdrawn_at,a.release_id,a.withdrawn_by_release,
      EXISTS (SELECT FROM of_record y
        WHERE (y.operation_id,y.withdrawn_by_release,y.withdrawn_at,y.status)=(a.operation_id,a.withdrawn_by_release,a.withdrawn_at,'APPROVED')) AS yes
    FROM of_record a
   WHERE a.withdrawn_by_release IS NOT NULL AND a.withdrawn_at>statement_timestamp()-interval '30 days'
     AND a.requested_by=nullif(current_setting('north_star.principal_id',true),'')::uuid
     AND NOT EXISTS (SELECT FROM of_record later WHERE later.operation_id=a.operation_id AND later.requested_at>a.requested_at
         AND later.withdrawn_by_release IS NULL)
   ORDER BY a.operation_id,a.withdrawn_at DESC)
  SELECT a.operation_id,a.withdrawn_at,a.yes,
    (SELECT jsonb_build_object(
        'asks',to_jsonb(ARRAY(SELECT x FROM unnest(n.asks) x WHERE x<>ALL(w.asks))),
        'asksNoMore',to_jsonb(ARRAY(SELECT x FROM unnest(w.asks) x WHERE x<>ALL(n.asks))),
        'must',to_jsonb(ARRAY(SELECT x FROM unnest(n.must) x WHERE x<>ALL(w.must))),
        'mustNoMore',to_jsonb(ARRAY(SELECT x FROM unnest(w.must) x WHERE x<>ALL(n.must) AND x=ANY(n.asks))),
        'ended',cardinality(ARRAY(SELECT x FROM unnest(w.looks) x WHERE x<>ALL(n.looks))),
        'added',cardinality(ARRAY(SELECT x FROM unnest(n.looks) x WHERE x<>ALL(w.looks))))
       FROM north_star_internal.release_asks(a.tenant_id,a.environment_id,a.release_id) w
       JOIN north_star_internal.release_asks(a.tenant_id,a.environment_id,a.withdrawn_by_release) n ON n.part=w.part
      WHERE w.part=a.operation_id)
    FROM told a
$$;
REVOKE ALL ON FUNCTION north_star_internal.without_words(jsonb),north_star_internal.release_asks(uuid,uuid,uuid),
  north_star_internal.asks_otherwise(uuid,uuid,uuid,uuid),north_star_internal.move_approvals_taken_back(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approvals_taken_back(text,uuid,uuid) TO north_star_module_runtime;

-- 0419: a yes that was given before the application changed counts for nothing, whatever changed. The record said so only
-- where somebody was named to give it; it says so of every yes now. Changed in place; anything unexpected stops here.
DO $do$ DECLARE said text; was CONSTANT text := $a$OR s.status <> 'APPROVED' OR s.approver_role IS NULL THEN NULL
      WHEN (s.release, s.fence) IS DISTINCT FROM (p_release, p_fence) THEN 'release'
$a$; becomes CONSTANT text := $b$OR s.status <> 'APPROVED' THEN NULL
      WHEN (s.release, s.fence) IS DISTINCT FROM (p_release, p_fence) THEN 'release'
      WHEN s.approver_role IS NULL THEN NULL
$b$; BEGIN
  said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
    WHERE p.pronamespace='north_star_internal'::regnamespace AND p.proname='move_approval_answers'));
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'CHANGE-ACT: move_approval_answers is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, becomes); END $do$;

-- In the real sign-in what an action that is there asks for, and that it has to be
-- filled in, waits for a review of its own, as `asks` does (0347): alone, and inside a
-- set of changes. Changed in place as in 0477; anything unexpected stops here.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_member_closed_part', $a$      ('extendLifecycle','$.**.asks'),
$a$, $b$      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.asking'),
      ('extendLifecycle','$.**.mustFill'),
$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$a$, $b$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").** ? (exists(@.asking) || exists(@.mustFill))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'CHANGE-ACT: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
