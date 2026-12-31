-- STANDING-YES-1, slice 1: a workflow may prepare acts of engines too (`northstar.steps:act.…`,
-- STEP_CATALOG `workflowMayPrepare`), for a person who does them by their own press. Nothing here
-- lets anybody do more: no table, login, right or function is new. Two functions of 0394 learn at one
-- place each that such an act is no operation of the design.
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- The receipt of such an act stands under the name of the operation it runs, and under a key made
    -- from that of the press where the engine makes several. The transaction holds nothing but this one
    -- press, so any receipt of whoever said yes is its own. Without one it is still no yes.
    ('north_star_internal.workflow_proposal_done()',
      'IF p.status = ''done'' OR (NEW.action_id <> p.act AND NEW.idempotency_key <> p.proposal_id) THEN',
      'IF p.status = ''done'' OR (NEW.action_id <> p.act AND NEW.idempotency_key <> p.proposal_id AND p.act NOT LIKE ''northstar.steps:act.%'') THEN'),
    -- Whose right it takes stands in the catalogue of the application and not in the release, so
    -- nothing is said of whether somebody has it.
    ('platform.workflow_unanswerable(uuid)',
      'IF NOT north_star_internal.workflow_somebody_may(t,e,needed,one.company_id) THEN',
      'IF one.act NOT LIKE ''northstar.steps:act.%'' AND NOT north_star_internal.workflow_somebody_may(t,e,needed,one.company_id) THEN')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'prepared acts: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;
