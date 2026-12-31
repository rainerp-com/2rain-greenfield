-- PARTS-2, reads. Two questions; neither writes anything.
--
-- What the parts consist of that are not of the whole customer, whole: whoever asked for
-- certain things alone (`parts_of`) and forgot one would show it. Read with a release.
CREATE FUNCTION platform.part_things_read() RETURNS TABLE(part text,label text,reads text[],pages text[],boxes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT n.part,n.label,n.reads,n.pages,ARRAY(SELECT coalesce(b->>'fieldId',b->>'relationId') FROM jsonb_array_elements(n.boxes) b)
    FROM north_star_internal.part_things_now(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) n
    WHERE n.width<>'design' ORDER BY n.part
$$;

-- The question of 0498 for a whole request, asked once when it is let
-- in: how these parts stand in every own company of the customer, and in which of them
-- this person has a role (NULL: a role that holds in every company). It takes no
-- company from its caller, so a page over five asks once as a page over one does. A
-- company that is not in the answer has none of them. `platform.part_state` alone says
-- what a state is.
CREATE FUNCTION platform.part_reads(parts text[]) RETURNS TABLE(stands jsonb,theirs uuid[],seen bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,
      nullif(current_setting('north_star.principal_id',true),'')::uuid AS who),
    s AS (SELECT x.company,x.part,x.state,x.seen FROM platform.part_state(ARRAY(SELECT DISTINCT r.company_id FROM platform.part_rows r,scope
      WHERE (r.tenant_id,r.environment_id)=(scope.t,scope.e) AND r.part=ANY(parts) AND r.thing_id IS NULL),parts,NULL) x),
    m AS (SELECT DISTINCT h.legal_entity_id AS id FROM scope JOIN platform.current_policy_memberships h
        ON (h.tenant_id,h.environment_id,h.principal_id)=(scope.t,scope.e,scope.who) AND h.revoked_at IS NULL
      JOIN platform.current_policy_roles o ON (o.tenant_id,o.environment_id,o.role_id)=(h.tenant_id,h.environment_id,h.role_id) AND o.revoked_at IS NULL)
  SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('company',s.company,'part',s.part,'state',s.state) ORDER BY s.part,s.company)
      FROM s WHERE s.state<>'away'),'[]'),
    CASE WHEN NOT EXISTS (SELECT FROM m WHERE m.id IS NULL) THEN ARRAY(SELECT m.id FROM m ORDER BY 1) END,
    coalesce((SELECT max(s.seen) FROM s),0)
$$;
REVOKE ALL ON FUNCTION platform.part_things_read(),platform.part_reads(text[]) FROM PUBLIC;
-- An outside program comes in by a login of its own, and reads as the pages do.
GRANT EXECUTE ON FUNCTION platform.part_things_read(),platform.part_reads(text[]) TO north_star_runtime,north_star_program;
