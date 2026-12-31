-- PARTS-2 PRESS (docs/execution/packets/PARTS-2-PRESS.md): a press asks for its part in
-- the transaction that writes. Whoever begins or ends a part of a company takes the row
-- of the live version alone and changes it (0498); whoever writes shares that row FIRST
-- and only then reads, so one of the two waits for the other, whichever came first.
-- Two questions and one refusal; no table, no login, no role, no permission.

-- Which parts these acts are of, and how they stand. For several companies (goods that
-- go from one to another) the part has to be there in each. `companies` NULL: what is
-- changed belongs to no company, so any one counts in which this person has a role.
-- `jit` off: the planner guesses thousands of rows of a function where there are one or
-- two, and compiling the question took 400 ms where asking it takes one.
CREATE FUNCTION north_star_internal.part_acts(acts text[],companies uuid[])
RETURNS TABLE(act text,part text,label text,finishes boolean,state text)
LANGUAGE sql STABLE SECURITY DEFINER ROWS 1 SET search_path=pg_catalog,pg_temp SET jit=off AS $$
  WITH found AS MATERIALIZED (SELECT p.thing,p.part,p.label,p.finishes FROM platform.parts_of(acts) p WHERE p.sort='act'),
    named AS (SELECT ARRAY(SELECT DISTINCT f.part FROM found f) AS parts),
    places AS (SELECT CASE WHEN companies IS NOT NULL THEN companies ELSE ARRAY(SELECT DISTINCT r.company_id
        FROM platform.part_rows r JOIN platform.current_policy_memberships m USING (tenant_id,environment_id)
        JOIN platform.current_policy_roles o USING (tenant_id,environment_id,role_id)
        WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND r.part=ANY(n.parts) AND r.thing_id IS NULL AND m.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
          AND m.revoked_at IS NULL AND o.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=r.company_id)) END AS ids FROM named n),
    stands AS (SELECT s.part,CASE WHEN companies IS NOT NULL
        THEN CASE WHEN bool_and(s.state='there') THEN 'there' WHEN bool_and(s.state IN ('there','ending')) THEN 'ending' ELSE 'away' END
        ELSE CASE WHEN bool_or(s.state='there') THEN 'there' WHEN bool_or(s.state='ending') THEN 'ending' ELSE 'away' END END AS state
      FROM named n,places p,LATERAL platform.part_state(p.ids,n.parts,NULL) s GROUP BY s.part)
  -- Nobody answered for it: away, never "there".
  SELECT f.thing,f.part,f.label,f.finishes,coalesce(s.state,'away') FROM found f LEFT JOIN stands s ON s.part=f.part ORDER BY f.thing,f.part
$$;

-- The same for whoever writes. An act of no part takes no lock. `at_end`: asked once
-- more before the transaction commits. It then holds rows that somebody who shares the
-- version already may want, and behind an ending that waits for him it would stand in a
-- circle: so it does not wait. Where the row is shared already, that costs nothing. And a
-- transaction that wrote nothing has nothing to ask.
CREATE FUNCTION north_star_internal.part_press(acts text[],companies uuid[],at_end boolean)
RETURNS TABLE(act text,part text,label text,finishes boolean,state text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER ROWS 1 SET search_path=pg_catalog,pg_temp SET jit=off AS $$
#variable_conflict use_column
DECLARE own boolean:=current_setting('transaction_read_only')='off'; BEGIN
  IF at_end AND pg_current_xact_id_if_assigned() IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.parts_of(acts) p WHERE p.sort='act') THEN RETURN; END IF;
  IF own THEN
    IF at_end THEN
      PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) FOR SHARE NOWAIT;
    ELSE
      PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) FOR SHARE; END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'part.notLive'; END IF; END IF;
  -- A statement of its own, so at READ COMMITTED it reads what stood when the lock was had.
  RETURN QUERY SELECT a.act,a.part,a.label,a.finishes,a.state FROM north_star_internal.part_acts(acts,companies) a; END $$;

-- For a writer in the database: refused, or nothing.
CREATE FUNCTION north_star_internal.part_required(acts text[],companies uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE one record; BEGIN
  FOR one IN SELECT * FROM north_star_internal.part_press(acts,companies,false) LOOP
    IF one.state='there' OR one.state='ending' AND one.finishes THEN CONTINUE; END IF;
    IF one.state='ending' THEN RAISE EXCEPTION 'part.ending' USING ERRCODE='42501',DETAIL=one.label; END IF;
    RAISE EXCEPTION 'part.away' USING ERRCODE='42501',DETAIL=one.label; END LOOP; END $$;

-- 0469: a company's own program. Its process is not believed, so the database asks, for
-- the company of the program, before the act is opened. All it writes (`program_act_write`)
-- it writes inside this act and this transaction, which holds the row from here on.
CREATE OR REPLACE FUNCTION platform.program_act_open(operation text, act_key uuid, pointer uuid, release uuid, at_fence bigint)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'pg_temp' AS $$
DECLARE c platform.connections; own jsonb; today integer; BEGIN
  c := north_star_internal.program_call(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
    nullif(current_setting('north_star.program_call', true), ''), nullif(current_setting('north_star.program_request', true), ''), true);
  IF c.connection_id IS NULL THEN RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.pointer_id, p.release_id, p.fence)
    = (c.tenant_id, c.environment_id, pointer, release, at_fence) FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  own := north_star_internal.program_act_line(c, release, operation);
  IF own->>'stand' IS DISTINCT FROM 'does' THEN RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF;
  PERFORM north_star_internal.part_required(ARRAY[operation], ARRAY[c.company_id]);
  -- Counted under the lock of the day's row, so two at once never pass the number together;
  -- an act that is undone is not counted.
  INSERT INTO platform.connection_act_days AS d (tenant_id, environment_id, company_id, connection_id, day) VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, north_star_internal.program_day(c))
    ON CONFLICT (connection_id, day) DO UPDATE SET done = d.done + 1 RETURNING d.done INTO today;
  IF today > (north_star_internal.program_last_yes(c.connection_id)).a_day THEN RAISE EXCEPTION 'program.tooManyToday' USING ERRCODE = '54000'; END IF;
  INSERT INTO platform.connection_acts AS x (tenant_id, environment_id, company_id, connection_id, call_hash, operation, record_type, makes, act_key, line, release_id)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, sha256(convert_to(current_setting('north_star.program_call'), 'UTF8')), operation, own->>'entityId', (own->>'makes')::boolean, act_key, own, release);
  RETURN true; END $$;

REVOKE ALL ON FUNCTION north_star_internal.part_acts(text[],uuid[]),north_star_internal.part_press(text[],uuid[],boolean),
  north_star_internal.part_required(text[],uuid[]) FROM PUBLIC;
-- Asked by the pages and engines, by the module role (which sees no other schema) and by
-- the login of a program.
GRANT EXECUTE ON FUNCTION north_star_internal.part_acts(text[],uuid[]),north_star_internal.part_press(text[],uuid[],boolean)
  TO north_star_runtime,north_star_module_runtime,north_star_program;
