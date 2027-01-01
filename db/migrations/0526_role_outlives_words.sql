-- ROLE-OUTLIVES-2 (docs/execution/packets/ROLE-OUTLIVES-2.md): what the read of 0512 asked beside it.
--
--   1. Two owners at one moment. Whoever chooses for a workflow read what was signed last, and only then dropped
--      what waits; while another owner's choice was just being signed, the older one was read, and the new choice
--      said of itself what was true of that. Read after the drop, which waits for whoever is signing.
--   2. The page that takes a role away says what comes after: of a workflow that is put back later, and of another
--      one that has the ID now.
-- It gives nothing and opens nothing. Two functions of 0510 as 0512 left them, each in one place.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('platform.workflow_role_put(uuid,text,uuid)', $was$  last := north_star_internal.workflow_role_signed(t, e, company, workflow);
$was$, ''),
    ('platform.workflow_role_put(uuid,text,uuid)', $was$  GET DIAGNOSTICS waited = ROW_COUNT;
$was$, $now$  GET DIAGNOSTICS waited = ROW_COUNT;
  last := north_star_internal.workflow_role_signed(t, e, company, workflow);
$now$),
    ('north_star_internal.workflow_role_terms(uuid,uuid,uuid,uuid)', $was$Nothing works with it, and this takes it away.'
$was$, $now$Nothing works with it, and this takes it away.'
          || CASE WHEN (north_star_internal.workflow_with_role(t, e, y.workflow_id)).workflow_id IS NULL THEN ''
            ELSE ' The workflow that has its ID now stands still until then; after it, that one does the steps that need no role.' END
$now$),
    ('north_star_internal.workflow_role_terms(uuid,uuid,uuid,uuid)', $was$and what that run asked for can no longer be answered.' END,$was$,
      $now$and what that run asked for can no longer be answered. Taken off the design and put back later, it is like one that never had a role: it does the steps that need none.' END,$now$)
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'role outlives: % no longer says what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;
