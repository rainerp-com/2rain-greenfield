-- PROGRAMS-APPS-SIGNED-1 (docs/execution/packets/PROGRAMS-APPS-SIGNED-1.md): the two processes of the door for
-- apps ask, before they listen, whether programs are open here (0499), and end with one sentence where they are
-- not. The function says two yes or no, of the store and of nobody in it. Neither login gains anything else. The
-- reading half of the pages asks it too, so that the list of connected apps says that it is not open here.
GRANT EXECUTE ON FUNCTION platform.programs_here() TO north_star_door, north_star_program, north_star_module_runtime;

-- 0499 asks the word when a call knocks and when it is taken. A call that was taken runs for up to 60 seconds, and
-- each of its transactions asks whether its key still counts: there the word is asked as well, so that it shuts
-- what runs, and what holds an open call past the application.
DO $$ DECLARE said text; was constant text := 'SELECT EXISTS (SELECT FROM platform.connection_keys k JOIN platform.connections c USING (connection_id)'; BEGIN
  said := pg_catalog.pg_get_functiondef('north_star_internal.connection_key_live(uuid,uuid)'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'programs: connection_key_live asks in another way'; END IF;
  EXECUTE replace(said, was, 'SELECT north_star_internal.code_open(''programs'') AND ' || substr(was, 8)); END $$;
