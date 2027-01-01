-- STANDING-YES-1, slice 5: what a program would like to do by itself, said by whoever made it. A workflow says it in the
-- design, an app by a call of its own. It allows nothing and nothing here is asked when an act is judged: an owner reads
-- it beside the form in which they choose their own numbers, and signs, or does not.
CREATE TABLE platform.program_wishes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid PRIMARY KEY,
  -- Empty: it took back what it said.
  wishes jsonb NOT NULL CHECK (CASE WHEN jsonb_typeof(wishes)='array' THEN jsonb_array_length(wishes)<=32 AND octet_length(wishes::text)<=65536 ELSE false END),
  said_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id,environment_id,company_id,connection_id) REFERENCES platform.connection_programs
);
ALTER TABLE platform.program_wishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.program_wishes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.program_wishes FROM PUBLIC,north_star_runtime,north_star_door,north_star_program;
SELECT north_star_internal.erasing_answer('program_wishes',NULL,false,'a setting of the company or of the installation','','','','wishes');
SELECT north_star_internal.program_guard_tables();
-- The login that answers programs writes no table (0469). Beside a question to a person it may now write this one, as
-- that: in the one call that asks. It is taken as it stands, and one place in it is exchanged.
DO $$ DECLARE said text := pg_catalog.pg_get_functiondef('north_star_internal.program_never_writes()'::regprocedure); was text := 'TG_RELID = ''platform.workflow_proposals''::regclass AND EXISTS'; BEGIN
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN RAISE EXCEPTION 'standing yes: the guard of the login of programs no longer asks what is exchanged here'; END IF;
  EXECUTE replace(said,was,'TG_RELID = ANY (ARRAY[''platform.workflow_proposals'',''platform.program_wishes'']::regclass[]) AND EXISTS'); END $$;

-- Whether an app may say what it would like here at all: with programs, and only where one may act alone.
CREATE FUNCTION north_star_internal.standing_wishes_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.code_open('programs') AND north_star_internal.code_open('aloneRecords') $$;
-- What the app that is calling would like: all of it each time, so a wish that it does not say again is gone. Only of
-- acts that its role lets it ask for; whether one can be signed for at all the form of the owner says.
CREATE FUNCTION platform.program_wishes_say(wished jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; live uuid; BEGIN
  -- The word that shuts the programs of a company (0507) shuts this door of theirs as well.
  IF NOT north_star_internal.code_open('programs') THEN RAISE EXCEPTION 'programs.closed' USING ERRCODE = '42501'; END IF;
  c := north_star_internal.program_asking();
  IF NOT north_star_internal.standing_wishes_open() THEN RETURN false; END IF;
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(c.tenant_id,c.environment_id) FOR SHARE;
  IF EXISTS (SELECT FROM jsonb_array_elements(wished) x WHERE north_star_internal.program_act_line(c,live,x->>'act') IS NULL) THEN RETURN false; END IF;
  INSERT INTO platform.program_wishes AS w (tenant_id,environment_id,company_id,connection_id,wishes) VALUES (c.tenant_id,c.environment_id,c.company_id,c.connection_id,wished)
    ON CONFLICT (connection_id) DO UPDATE SET wishes=excluded.wishes,said_at=clock_timestamp() WHERE w.wishes IS DISTINCT FROM excluded.wishes;
  RETURN true; END $$;

-- Who may ask for what, and now also what each would like, for the form of an owner.
DROP FUNCTION platform.standing_yes_askers(uuid);
CREATE FUNCTION platform.standing_yes_askers(c uuid) RETURNS TABLE (asker text, name text, acts text[], wishes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH drawn AS MATERIALIZED (SELECT north_star_internal.standing_design(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AS design)
  SELECT 'workflow:'||d.workflow_id,north_star_internal.standing_program_called(p.tenant_id,p.environment_id,c,'workflow:'||d.workflow_id),ARRAY(SELECT jsonb_array_elements_text(d.grants->'proposes')),
      coalesce((SELECT w->'wishes' FROM drawn, north_star_internal.standing_rows(drawn.design,'workflows') w WHERE w->>'workflowId'=d.workflow_id),'[]')
    FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
   WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND jsonb_typeof(d.grants->'proposes')='array' AND north_star_internal.code_open('programs')
     AND north_star_internal.standing_is_owner(p.tenant_id,p.environment_id,north_star_internal.address_principal()) AND north_star_internal.schedule_member(c)
  UNION ALL
  SELECT 'app:'||k.connection_id::text,north_star_internal.standing_name_beside(x.name),ARRAY(SELECT o->>'operationId' FROM jsonb_array_elements(north_star_internal.workflow_release_projection(p.tenant_id,p.environment_id,p.release_id,'operation-catalog')->'operations') o
        WHERE o->>'lifecycle'='active' AND north_star_internal.program_act_line(k,p.release_id,o->>'operationId') IS NOT NULL),coalesce((SELECT w.wishes FROM platform.program_wishes w WHERE w.connection_id=k.connection_id),'[]')
    FROM platform.active_release_pointers p JOIN platform.connections k USING (tenant_id,environment_id) JOIN platform.connection_programs x USING (connection_id)
   WHERE (p.tenant_id,p.environment_id,k.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND k.status='active' AND north_star_internal.code_open('programs')
     AND north_star_internal.standing_is_owner(p.tenant_id,p.environment_id,north_star_internal.address_principal()) AND north_star_internal.schedule_member(c)
$$;

-- How an app's own questions stand (0469), and now also which of them were done at once: under a yes that stood when it
-- asked, and not one that waited and went with what waits already. Not whose
-- yes, not its numbers, and of one that waits not why.
DROP FUNCTION platform.program_asks(uuid);
CREATE FUNCTION platform.program_asks(only_ask uuid) RETURNS TABLE (ask uuid, act text, stands text, record uuid, asked_at timestamptz, until_at timestamptz, at_once boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT q.proposal_id, q.act, CASE WHEN now.why IS NOT NULL THEN 'lapsed' ELSE q.status END, CASE WHEN q.status = 'done' AND q.made_type = q.record_type THEN q.made_id END, q.proposed_at, to_timestamp(q.until_at / 1000.0),
      q.status = 'done' AND EXISTS (SELECT FROM platform.standing_yes_asks k JOIN platform.standing_authorities a USING (tenant_id, environment_id, authority_id)
        WHERE (k.tenant_id, k.environment_id, k.proposal_id, k.state) = (q.tenant_id, q.environment_id, q.proposal_id, 'done') AND a.granted_at <= q.proposed_at)
    FROM north_star_internal.program_scope() s JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.company_id, c.service_principal) = (s.tenant_id, s.environment_id, s.company_id, s.principal_id)
    JOIN platform.workflow_proposals q ON q.connection_id = c.connection_id
    LEFT JOIN north_star_internal.program_asks_stand(s.tenant_id, s.environment_id, NULL, c.connection_id, only_ask) now ON now.ask = q.proposal_id
   WHERE only_ask IS NULL OR q.proposal_id = only_ask ORDER BY q.proposed_at DESC, q.proposal_id LIMIT 200
$$;
REVOKE ALL ON FUNCTION north_star_internal.standing_wishes_open(),platform.program_wishes_say(jsonb),platform.standing_yes_askers(uuid),platform.program_asks(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.program_wishes_say(jsonb),platform.program_asks(uuid) TO north_star_program;
GRANT EXECUTE ON FUNCTION platform.standing_yes_askers(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.standing_wishes_open() TO north_star_module_runtime;
