-- PROGRAMS-APPS-SIGNED-1 (docs/execution/packets/PROGRAMS-APPS-SIGNED-1.md): the two processes of the door for
-- apps ask, before they listen, whether programs are open here (0499), and end with one sentence where they are
-- not. The function says two yes or no, of the store and of nobody in it. Neither login gains anything else.
GRANT EXECUTE ON FUNCTION platform.programs_here() TO north_star_door, north_star_program;
-- The half of the pages that reads lists may not enter that schema. It asks one yes or no here, so that the list of
-- connected apps says that it is not open.
CREATE FUNCTION north_star_internal.programs_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ SELECT north_star_internal.code_open('programs') $$;
REVOKE ALL ON FUNCTION north_star_internal.programs_open() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.programs_open() TO north_star_module_runtime;

-- 0499 asks the word when a call knocks and when it is taken. A call that was taken runs for up to 60 seconds, and
-- each of its transactions asks whether its key still counts: there the word is asked as well, so that it shuts
-- what runs, and what holds an open call past the application.
DO $$ DECLARE said text; was constant text := 'SELECT EXISTS (SELECT FROM platform.connection_keys k JOIN platform.connections c USING (connection_id)'; BEGIN
  said := pg_catalog.pg_get_functiondef('north_star_internal.connection_key_live(uuid,uuid)'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'programs: connection_key_live asks in another way'; END IF;
  EXECUTE replace(said, was, 'SELECT north_star_internal.code_open(''programs'') AND ' || substr(was, 8)); END $$;

-- What an app asked lapses for good when its keys end, never because the word is off meanwhile: the function that
-- writes that down asks the keys alone.
CREATE FUNCTION north_star_internal.connection_key_counts(connection uuid, key uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.connection_keys k JOIN platform.connections c USING (connection_id)
    WHERE (k.connection_id, k.key_id) = (connection, key) AND c.status = 'active'
      AND (k.ends_at IS NULL OR k.ends_at > clock_timestamp())) $$;
REVOKE ALL ON FUNCTION north_star_internal.connection_key_counts(uuid, uuid) FROM PUBLIC;
DO $$ DECLARE said text; was constant text := 'north_star_internal.connection_key_live('; BEGIN
  said := pg_catalog.pg_get_functiondef('north_star_internal.program_asks_off(uuid,uuid[])'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'programs: program_asks_off asks in another way'; END IF;
  EXECUTE replace(said, was, 'north_star_internal.connection_key_counts('); END $$;
