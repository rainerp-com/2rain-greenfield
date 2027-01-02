-- PARTS-2. Count the same work at the owner's question and at the switch.
-- Each of these helpers runs only inside an existing, scoped database function.
-- No application login receives an execute grant.
-- Resolve the approved list once per review, before walking the companies.
CREATE FUNCTION north_star_internal.part_work_directory(t uuid,e uuid,released uuid,source text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE design jsonb; directory jsonb; entity text; list text; BEGIN
  IF source IS NULL OR source IN ('clock','out','held') THEN RETURN NULL; END IF;
  -- A source consisting of the records of one company list. Its records
  -- themselves are the work still open. A source needing a different reader
  -- fails the count. It never makes an ending disappear.
  IF strpos(source,':source.records_of_')=0 THEN RAISE EXCEPTION 'part.unknownSource'; END IF;
  list:=replace(source,':source.records_of_',':surface.');
  SELECT convert_from(v.desired_state,'UTF8')::jsonb INTO STRICT design FROM platform.tenant_releases r
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,released);
  SELECT q#>>'{sourceEntity,targetId}' INTO STRICT entity FROM jsonb_array_elements(design->'surfaces') f
    JOIN jsonb_array_elements(design->'queries') q ON q->>'queryId'=f#>>'{dataSource,targetId}'
    WHERE f->>'surfaceId'=list AND f->>'lifecycle' IS DISTINCT FROM 'retired' AND q->>'lifecycle' IS DISTINCT FROM 'retired'
      AND f->>'surfaceRole'='list' AND q ? 'legalEntityScope';
  SELECT x INTO STRICT directory FROM jsonb_array_elements(
    north_star_internal.booking_projection(t,e,released,'storageTargetPayload')->'entities') x
    WHERE x->>'entityId'=entity AND x#>>'{legalEntity,column}' IS NOT NULL;
  RETURN directory; END $$;

CREATE FUNCTION north_star_internal.part_work(t uuid,e uuid,directory jsonb,c uuid,source text,first_only boolean)
RETURNS TABLE(many bigint,few uuid[]) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp SET row_security=off AS $$ BEGIN
  IF source IS NULL THEN RETURN QUERY SELECT 0::bigint,'{}'::uuid[]; RETURN; END IF;
  -- The shared sorts of work already counted by CHANGE-1.
  IF source IN ('clock','out','held') THEN
    RETURN QUERY SELECT coalesce(sum(w.many),0)::bigint,'{}'::uuid[]
      FROM north_star_internal.under_way(t,e,c) w WHERE w.sort=source; RETURN; END IF;
  EXECUTE format('WITH open AS MATERIALIZED (
      SELECT %1$I AS id FROM north_star_module.%2$I
      WHERE (tenant_id,environment_id,%3$I)=($1,$2,$3) AND %4$I IS NULL LIMIT $4)
    SELECT count(*),ARRAY(SELECT id FROM open ORDER BY id LIMIT 3) FROM open',
    directory#>>'{recordIdentity,column}',directory->>'physicalTableName',
    directory#>>'{legalEntity,column}',directory#>>'{archive,archivedAtColumn}')
    INTO many,few USING t,e,c,CASE WHEN first_only THEN 1 ELSE NULL END;
  RETURN NEXT; END $$;

-- The page learns only whether to keep showing the part. Nobody's right to
-- read a list changes the answer. A source that cannot answer is left visible.
CREATE FUNCTION north_star_internal.part_still_open(t uuid,e uuid,c uuid,named text)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE source text; released uuid; found_work boolean; BEGIN
  SELECT x.open,x.release_id INTO STRICT source,released FROM north_star_internal.part_things_now(t,e) x WHERE x.part=named;
  IF source IS NULL THEN RETURN true; END IF;
  SELECT w.many>0 INTO STRICT found_work FROM north_star_internal.part_work(t,e,
    north_star_internal.part_work_directory(t,e,released,source),c,source,true) w;
  RETURN coalesce(found_work,true);
  EXCEPTION WHEN query_canceled OR OTHERS THEN RETURN true; END $$;

-- The company directory includes an archived company too. It might be restored.
-- Change numbers keep a stop and restart from looking like an unchanged part.
CREATE FUNCTION north_star_internal.part_company_review(t uuid,e uuid,released uuid,named text,source text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE master jsonb; directory jsonb; company record; detail jsonb:='[]'; number bigint; ids uuid[]; stored text; changed bigint; was_design boolean; was_away boolean; BEGIN
  SELECT x INTO STRICT master FROM jsonb_array_elements(
    north_star_internal.booking_projection(t,e,released,'storageTargetPayload')->'entities') x WHERE x ? 'legalEntityMaster';
  -- While the whole design applies, a previous company row may still be
  -- stored. Show what is visible now, but predict the switch from that row
  -- and the prior release exactly as part_go_live does.
  SELECT NOT EXISTS (SELECT FROM north_star_internal.part_things_now(t,e) x WHERE x.part=named AND x.width<>'design') INTO was_design;
  SELECT EXISTS (SELECT FROM jsonb_array_elements(coalesce(convert_from(v.desired_state,'UTF8')::jsonb->'partsAway','[]')) b
      WHERE b->>'partId'=named) INTO STRICT was_away FROM platform.tenant_releases r
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,released);
  directory:=north_star_internal.part_work_directory(t,e,released,source);
  FOR company IN EXECUTE format('SELECT record_id AS id,%1$I::text AS name,archived_at IS NULL AND %2$I=$3 AS active
      FROM north_star_module.%3$I WHERE (tenant_id,environment_id)=($1,$2) ORDER BY record_id',
      master#>>'{legalEntityMaster,fieldColumns,name}',master#>>'{legalEntityMaster,fieldColumns,status}',master->>'physicalTableName')
      USING t,e,master#>>'{legalEntityMaster,activeStatusValue}' LOOP
    SELECT r.state,r.change_no INTO stored,changed FROM platform.part_rows r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=(t,e,company.id,named) AND r.thing_id IS NULL
      ORDER BY r.change_no DESC LIMIT 1;
    SELECT w.many,w.few INTO STRICT number,ids FROM north_star_internal.part_work(t,e,directory,company.id,source,false) w;
    detail:=detail||jsonb_build_array(jsonb_build_object('company',company.id,'label',company.name,
      'active',company.active,'state',CASE WHEN NOT was_design THEN stored WHEN NOT was_away THEN 'begun' END,
      'ifChosen',CASE WHEN stored='begun' THEN 'begun' ELSE 'chosen' END,
      'ifOmitted',CASE WHEN stored IS NOT NULL OR was_design AND NOT was_away THEN 'ending' ELSE 'away' END,
      'seen',changed,'many',number,'few',ids)); END LOOP;
  RETURN jsonb_build_object('companies',detail,'review',
    encode(sha256(convert_to(jsonb_build_array(named,source,detail)::text,'UTF8')),'hex')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.part_work_directory(uuid,uuid,uuid,text),
  north_star_internal.part_work(uuid,uuid,jsonb,uuid,text,boolean),
  north_star_internal.part_still_open(uuid,uuid,uuid,text),
  north_star_internal.part_company_review(uuid,uuid,uuid,text,text) FROM PUBLIC;

-- Keep all earlier checks, including the check of who really approved each member.
-- Replace a clause only where the earlier body has exactly one occurrence of it.
DO $$ DECLARE said text; was constant text:=$old$'state',s.state)$old$; BEGIN
  said:=pg_catalog.pg_get_functiondef('platform.part_reads(text[])'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'part_reads changed'; END IF;
  EXECUTE replace(said,was,$new$'state',s.state)||CASE WHEN s.state='ending' THEN
        jsonb_build_object('open',north_star_internal.part_still_open(a.t,a.e,s.company,s.part)) ELSE '{}'::jsonb END$new$); END $$;

DO $$ DECLARE said text; was constant text:=$old$box := one->>'box'; col := NULL;$old$; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.part_boxes_held(uuid,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'part.denied'; END IF;
  EXECUTE replace(said,was,$new$
    IF one->>'holds'='partInCompanies' THEN
      IF NOT north_star_internal.part_owner() OR NOT EXISTS (SELECT FROM platform.active_release_pointers a
        WHERE (a.tenant_id,a.environment_id,a.release_id)=(t,e,released)) THEN
        RAISE EXCEPTION 'part.denied' USING ERRCODE='42501'; END IF;
      box:=north_star_internal.part_company_review(t,e,released,one->>'box',one->>'source')::text;
      many:=0; few:='{}'; RETURN NEXT; CONTINUE; END IF;
    $new$||was); END $$;

DO $$ DECLARE said text; was constant text:=$old$WITH now AS (SELECT c.id,(SELECT r.state$old$; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.part_go_live()'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'part.companyUnknown'; END IF;
  EXECUTE replace(said,was,$new$
      IF (SELECT count(*) FROM jsonb_array_elements(named))<>(SELECT count(DISTINCT (x->>'company')::uuid) FROM jsonb_array_elements(named) x)
        THEN RAISE EXCEPTION 'part.companyUnknown'; END IF;
      IF (SELECT m#>>'{writes,companyReview}' FROM jsonb_array_elements(members) WITH ORDINALITY x(m,place)
          WHERE m->>'part'=one.part ORDER BY place DESC LIMIT 1) IS DISTINCT FROM
        (north_star_internal.part_company_review(t,e,went.previous_release_id,one.part,wide->one.part->>'open')->>'review')
        THEN RAISE EXCEPTION 'part.reviewChanged'; END IF;
      $new$||was); END $$;

DO $$ DECLARE said text; was constant text:='SELECT EXISTS (SELECT FROM (VALUES'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_member_closed_part(jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'staff_member_closed_part changed'; END IF;
  EXECUTE replace(said,was,was||$new$
      ('declareEnginePart','$.**.companies'),
      ('declareEnginePart','$.**.companyReview'),$new$); END $$;

-- A program can call the writer without going through the form. The signed
-- list never offers these fields to a program. Add only the automatic values
-- for this particular create, after checking their presence and exact value.
-- The part and release locks of program_act_open are still held here.
CREATE FUNCTION north_star_internal.program_company_fills(a platform.connection_acts, given jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE answer jsonb:='[]'; entry record; BEGIN
  FOR entry IN
    WITH boxes AS MATERIALIZED (
      SELECT x.part,coalesce(b->>'fieldId',b->>'relationId') AS id,b,
        coalesce(s.state='there' OR (s.state='ending' AND (NOT a.makes OR a.operation=ANY(x.finishes))),false) AS here
        FROM north_star_internal.part_things_now(a.tenant_id,a.environment_id) x
        CROSS JOIN LATERAL jsonb_array_elements(x.boxes) b
        LEFT JOIN LATERAL platform.part_state(ARRAY[a.company_id],ARRAY[x.part],NULL) s ON s.company=a.company_id AND s.part=x.part
        WHERE x.width<>'design' AND b->>'entityId'=a.record_type)
    SELECT DISTINCT x.id,x.b->'fill' AS fill FROM boxes x
      WHERE NOT x.here AND (NOT x.b ? 'or' OR EXISTS (
        SELECT FROM boxes y WHERE y.id=x.id AND y.part=x.b->>'or' AND NOT y.here))
  LOOP
    IF a.makes AND entry.fill IS NOT NULL THEN
      IF entry.fill->>'kind' IS DISTINCT FROM 'fixed' OR entry.fill->>'value' IS NULL OR
        given->entry.id IS DISTINCT FROM entry.fill->'value'
        THEN RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE='42501'; END IF;
      answer:=answer||jsonb_build_array(entry.id);
    ELSIF given ? entry.id THEN RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE='42501'; END IF; END LOOP;
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION north_star_internal.program_company_fills(platform.connection_acts,jsonb) FROM PUBLIC;

-- The extension is local to this call, never part of the connection's grant.
-- Both the old check and the column check in the loop must still pass.
DO $$ DECLARE said text; was constant text:=$old$FOR id, v IN SELECT * FROM jsonb_each_text(given) LOOP$old$; BEGIN
  said:=pg_catalog.pg_get_functiondef('platform.program_act_write(uuid,bigint,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'program_act_write changed'; END IF;
  EXECUTE replace(said,was,$new$a.line:=a.line||jsonb_build_object('fills',
    coalesce(a.line->'fills','[]')||north_star_internal.program_company_fills(a,given));
  $new$||was); END $$;
