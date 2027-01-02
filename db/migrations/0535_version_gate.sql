-- PARTS-2-JOIN-1: a gate with one queue before the row of the live version (decided with the read of PRESS).
-- Everybody who writes SHARES that row, and PostgreSQL lets a newcomer share it past somebody who waits to have it
-- alone. So where people press without a pause, an ending and a go-live were never let in. Now whoever presses goes
-- through the gate first, and whoever wants the row alone takes the gate first: a lock of this kind has one queue, so
-- the newcomers stand behind him, and he waits only for those who are under way.
--
-- THE GATE ORDERS, IT NEVER PROTECTS. What keeps a late press out is the row, as before. Many functions share the row
-- past the gate, some of them before they lock goods or books, so somebody who holds goods and stood here for ever
-- could close a circle with one who holds the row and wants those goods. Therefore nobody who presses stands here
-- longer than 400 ms, less than the second after which PostgreSQL looks for a circle: then he goes on to the row, as
-- he did before there was a gate. Nobody is refused by it. No right, login or table is new.
CREATE FUNCTION north_star_internal.version_gate(t uuid,e uuid) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT hashtextextended('northstar.live-version:'||t::text||':'||e::text,0) $$;

-- Whoever presses. To the end of the transaction; asked again in it, it costs nothing.
CREATE FUNCTION north_star_internal.version_gate_pass(t uuid,e uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE gate bigint:=north_star_internal.version_gate(t,e); before text; BEGIN
  IF gate IS NULL OR pg_try_advisory_xact_lock_shared(gate) THEN RETURN; END IF;
  before:=current_setting('lock_timeout');
  PERFORM set_config('lock_timeout','400ms',true); BEGIN
    PERFORM pg_advisory_xact_lock_shared(gate);
  EXCEPTION WHEN lock_not_available THEN NULL; END;
  PERFORM set_config('lock_timeout',before,true); END $$;

-- Whoever wants the row alone, for the customer of his trusted request. Whether he had the gate within that time:
-- without it he may still have the row, as before.
CREATE FUNCTION north_star_internal.version_gate_alone(wait_ms integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE before text:=current_setting('lock_timeout'); had boolean:=true; BEGIN
  PERFORM set_config('lock_timeout',least(greatest(wait_ms,1),5000)::text||'ms',true); BEGIN
    PERFORM pg_advisory_xact_lock(north_star_internal.version_gate(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()));
  EXCEPTION WHEN lock_not_available THEN had:=false; END;
  PERFORM set_config('lock_timeout',before,true);
  RETURN had; END $$;

REVOKE ALL ON FUNCTION north_star_internal.version_gate(uuid,uuid),north_star_internal.version_gate_pass(uuid,uuid),
  north_star_internal.version_gate_alone(integer) FROM PUBLIC;
-- The two logins that make a release live (0302). Inside the database every caller is a function of its owner.
GRANT EXECUTE ON FUNCTION north_star_internal.version_gate_alone(integer) TO north_star_runtime,north_star_activation_verifier;

-- The fence of every save (0111), the door of a program (0469, 0514) and the question of a press (0514) go through it
-- before the row; an ending (0512) takes it first, and has two seconds for both together.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
    ('platform.hold_business_write_fence(uuid,uuid,bigint)','  PERFORM 1 FROM platform.active_release_pointers',
     '  PERFORM north_star_internal.version_gate_pass(t,e);'||chr(10)||'  PERFORM 1 FROM platform.active_release_pointers'),
    ('platform.program_act_open(text,uuid,uuid,uuid,bigint)','  PERFORM 1 FROM platform.active_release_pointers',
     '  PERFORM north_star_internal.version_gate_pass(c.tenant_id,c.environment_id);'||chr(10)||'  PERFORM 1 FROM platform.active_release_pointers'),
    ('north_star_internal.part_press(text[],uuid[],boolean)','    ELSE'||chr(10)||'      PERFORM FROM platform.active_release_pointers',
     '    ELSE'||chr(10)||'      PERFORM north_star_internal.version_gate_pass(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id());'||chr(10)||'      PERFORM FROM platform.active_release_pointers'),
    ('platform.part_alone()','  PERFORM set_config(''lock_timeout'',''2000ms'',true); BEGIN',
     '  PERFORM north_star_internal.version_gate_alone(1200);'||chr(10)||'  PERFORM set_config(''lock_timeout'',''800ms'',true); BEGIN')
  ) v(routine,was,becomes) LOOP
    said:=pg_get_functiondef(one.routine::regprocedure);
    IF length(said)-length(replace(said,one.was,''))<>length(one.was) THEN RAISE EXCEPTION 'version gate: % no longer says this here',one.routine; END IF;
    EXECUTE replace(said,one.was,one.becomes); END LOOP; END $$;
