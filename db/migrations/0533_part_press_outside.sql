-- PARTS-2 (docs/execution/packets/PARTS-2-JOIN-1.md, found by the reader of PRESS): a customer who answers a
-- paper by a link moves the record by the ordinary act of its type. So that answer is asked for its part too:
-- in a company that has not got it, or where it is ending and the act would begin something, the answer is
-- refused as any other that holds no more, and names no part to somebody outside. 0514's question, behind the
-- row of the live version, which this writer shares already before the record. Its login has no trusted
-- request, so the customer of the link is said for the question alone. No right, login or table is new.
-- Whether a part keeps this act from being done there. True as well where nobody can say.
CREATE FUNCTION north_star_internal.part_shut_outside(t uuid,e uuid,c uuid,operation text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE was_t text:=coalesce(current_setting('north_star.tenant_id',true),''); was_e text:=coalesce(current_setting('north_star.environment_id',true),''); shut boolean; BEGIN
  IF operation IS NULL THEN RETURN false; END IF;
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true);
  SELECT coalesce(bool_or(NOT coalesce(a.state='there' OR a.state='ending' AND a.finishes,false)),false) INTO shut
    FROM north_star_internal.part_press(ARRAY[operation],ARRAY[c],false) a;
  PERFORM set_config('north_star.tenant_id',was_t,true),set_config('north_star.environment_id',was_e,true);
  RETURN shut; END $$;
REVOKE ALL ON FUNCTION north_star_internal.part_shut_outside(uuid,uuid,uuid,text) FROM PUBLIC;
DO $$ DECLARE said text:=pg_get_functiondef('platform.contact_decide(uuid,uuid,bytea,uuid,uuid,uuid,text,text,bytea)'::regprocedure);
  was text:='  state_column:=(SELECT c->>''physicalName'''; BEGIN
  IF length(said)-length(replace(said,was,''))<>length(was) THEN RAISE EXCEPTION 'part press: the answer of a customer no longer reads its stage here'; END IF;
  EXECUTE replace(said,was,'  IF north_star_internal.part_shut_outside(t,e,g.company_id,operation) THEN
    PERFORM platform.contact_grant_event(g,''refuse'',g.account_id,s.authentication_id);
    RETURN; END IF;
'||was); END $$;
