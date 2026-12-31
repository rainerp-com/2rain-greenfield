-- PARTS-2, reads. Two questions of a request that is let in; neither writes anything.
--
-- WHO ASKS. The login of the pages, for the customer and person of its trusted request.
-- The login of outside programs (0469) only while a call of it is live, and then for the
-- company of that call alone; without one nothing is told, whatever the settings say.
CREATE FUNCTION north_star_internal.part_asker() RETURNS TABLE(t uuid,e uuid,who uuid,only_in uuid)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid,NULL::uuid WHERE session_user<>'north_star_program'
  UNION ALL SELECT s.tenant_id,s.environment_id,s.principal_id,s.company_id FROM north_star_internal.program_scope() s
    WHERE session_user='north_star_program'
$$;

-- What the parts consist of that are not of the whole customer, whole: whoever asked for
-- certain things alone (`parts_of`) and forgot one would show it. Read with a release.
CREATE FUNCTION platform.part_things_read() RETURNS TABLE(part text,label text,reads text[],pages text[],boxes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT n.part,n.label,n.reads,n.pages,ARRAY(SELECT coalesce(b->>'fieldId',b->>'relationId') FROM jsonb_array_elements(n.boxes) b)
    FROM north_star_internal.part_asker() a CROSS JOIN LATERAL north_star_internal.part_things_now(a.t,a.e) n
    WHERE n.width<>'design' ORDER BY n.part
$$;

-- The question of 0498 for a whole request, asked once when it is let
-- in: how these parts stand in every own company of the customer, and in which of them
-- this person has a role (NULL: a role that holds in every company). It takes no
-- company from its caller, so a page over five asks once as a page over one does. A
-- company that is not in the answer has none of them. `platform.part_state` alone says
-- what a state is. One row; none where nobody may ask.
CREATE FUNCTION platform.part_reads(parts text[]) RETURNS TABLE(stands jsonb,theirs uuid[],seen bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH a AS MATERIALIZED (SELECT * FROM north_star_internal.part_asker()),
    s AS (SELECT x.company,x.part,x.state,x.seen FROM platform.part_state(ARRAY(SELECT DISTINCT r.company_id FROM platform.part_rows r,a
      WHERE (r.tenant_id,r.environment_id)=(a.t,a.e) AND r.part=ANY(parts) AND r.thing_id IS NULL AND r.company_id=coalesce(a.only_in,r.company_id)),parts,NULL) x),
    m AS (SELECT DISTINCT h.legal_entity_id AS id FROM a JOIN platform.current_policy_memberships h
        ON (h.tenant_id,h.environment_id,h.principal_id)=(a.t,a.e,a.who) AND h.revoked_at IS NULL
      JOIN platform.current_policy_roles o ON (o.tenant_id,o.environment_id,o.role_id)=(h.tenant_id,h.environment_id,h.role_id) AND o.revoked_at IS NULL)
  SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('company',s.company,'part',s.part,'state',s.state) ORDER BY s.part,s.company)
      FROM s WHERE s.state<>'away'),'[]'),
    CASE WHEN NOT EXISTS (SELECT FROM m WHERE m.id IS NULL) THEN ARRAY(SELECT m.id FROM m ORDER BY 1) END,
    coalesce((SELECT max(s.seen) FROM s),0) FROM a
$$;
REVOKE ALL ON FUNCTION north_star_internal.part_asker(),platform.part_things_read(),platform.part_reads(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.part_things_read(),platform.part_reads(text[]) TO north_star_runtime,north_star_program;
