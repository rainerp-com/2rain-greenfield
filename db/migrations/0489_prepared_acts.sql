-- STANDING-YES-1, slice 1: a workflow may prepare acts of engines too (`northstar.steps:act.…`,
-- STEP_CATALOG `workflowMayPrepare`), for a person who does them by their own press, and acts of the design that bill, book or move
-- stock. Nothing here lets anybody do more: no table, login or right is new. Two functions are, of the
-- inside alone; three of 0394 and one of the program door are changed at one place or two.

-- What this packet lets the code of a company do is closed in a signed-in store, each part by a word of
-- its own. A word is opened here alone, by a migration, once the owner has said so. A word that is not
-- named is closed.
CREATE FUNCTION north_star_internal.code_open(word text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE word
    WHEN 'preparesMore' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    ELSE false END
$$;
REVOKE ALL ON FUNCTION north_star_internal.code_open(text) FROM PUBLIC;

-- Whether a prepared act is one of those: of an engine, or one that is neither a change, a move nor a
-- button that makes a record. What cannot be found counts as one.
CREATE FUNCTION north_star_internal.workflow_prepares_more(t uuid, e uuid, act text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; capability text; kind text; BEGIN
  IF act LIKE 'northstar.steps:act.%' THEN RETURN true; END IF;
  SELECT p.release_id INTO r FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  SELECT o#>>'{effect,kind}', o#>>'{effect,capability,targetId}' INTO kind, capability
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') o
    WHERE o->>'operationId' = act;
  IF kind IS NULL THEN RETURN true; END IF;
  IF kind <> 'registeredCapabilityEffect' THEN RETURN false; END IF;
  RETURN capability IS DISTINCT FROM 'northstar.docgen:capability.generate' OR NOT EXISTS (
    SELECT FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(r,
      'northstar.compiler:projection-family.surface-manifest')->'documentGenerations','[]')) g
     WHERE g->>'operationId' = act AND g#>>'{target,kind}' = 'create'); END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_prepares_more(uuid,uuid,text) FROM PUBLIC;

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
      'IF one.act NOT LIKE ''northstar.steps:act.%'' AND NOT north_star_internal.workflow_somebody_may(t,e,needed,one.company_id) THEN'),
    ('platform.workflow_take_proposal(uuid,text)',
      'IF answer <> ''taken'' THEN RETURN NEXT; RETURN; END IF;',
      'IF answer = ''taken'' AND NOT north_star_internal.code_open(''preparesMore'') AND north_star_internal.workflow_prepares_more(t,e,
      (SELECT p.act FROM platform.workflow_proposals p WHERE (p.tenant_id,p.environment_id,p.proposal_id)=(t,e,proposal))) THEN answer := ''closed''; END IF;
  IF answer <> ''taken'' THEN RETURN NEXT; RETURN; END IF;'),
    -- Nor is one put on a list that the last press would then call closed.
    ('platform.workflow_open_proposal(uuid,integer,uuid,text,jsonb)',
      'OR NOT pg_input_is_valid(coalesce(request #>> ''{input,recordId}'',''-''),''uuid'') THEN RETURN false; END IF;',
      'OR NOT pg_input_is_valid(coalesce(request #>> ''{input,recordId}'',''-''),''uuid'')
     OR (NOT north_star_internal.code_open(''preparesMore'') AND north_star_internal.workflow_prepares_more(t,e,request->>''act'')) THEN RETURN false; END IF;'),
    ('platform.program_ask_open(text,uuid,uuid,bigint,jsonb,jsonb,text)',
      'IF north_star_internal.program_act_line(c, live, operation) IS NULL THEN',
      'IF north_star_internal.program_act_line(c, live, operation) IS NULL
    OR (NOT north_star_internal.code_open(''preparesMore'') AND north_star_internal.workflow_prepares_more(c.tenant_id, c.environment_id, operation)) THEN'),
    -- A slip is asked for on the record whose lines it takes, as the application says (`actedElsewhere`).
    ('platform.program_ask_open(text,uuid,uuid,bigint,jsonb,jsonb,text)',
      'type := coalesce(o #>> ''{effect,entity,targetId}'', ', 'type := coalesce(o #>> ''{effect,entity,targetId}'', o #>> ''{lineStock,host,entity}'', ')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'prepared acts: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;
