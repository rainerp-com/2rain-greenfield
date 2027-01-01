-- CHANGE-VALUE-RIGHTS-1. Ending a stored calculation lets people enter
-- a value across the design. The same author needs the owner seat and
-- the global rights of every surviving create and update operation.
-- Keep all other needs of a mixed change in the very same author check.
DO $migration$ DECLARE
  x record; body text; routine text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- The fourth element means all companies. The existing third one is
    -- for shared names, which cannot turn a company grant into this right.
    (1,'north_star_internal.staff_live_holds(uuid,uuid,uuid,jsonb)',
      $old$           AND (need->2 IS DISTINCT FROM 'true'::jsonb OR h.company IS NULL$old$,
      $new$           AND (need->3 IS DISTINCT FROM 'true'::jsonb OR h.company IS NULL)
           AND (need->2 IS DISTINCT FROM 'true'::jsonb OR h.company IS NULL$new$),
    (2,'north_star_internal.staff_live_needs(uuid,uuid,uuid,jsonb,jsonb)',
      $old$  previous_all AS ($old$,
      $new$  ended_calculations AS MATERIALIZED (
    SELECT DISTINCT f#>>'{entity,targetId}' AS entity, d->>'entityId' AS previous_entity
      FROM jsonb_array_elements(prior->'derivedDecimals') d
      JOIN jsonb_array_elements(later->'fields') f
        ON f->>'fieldId'=d->>'fieldId'
       AND f->>'lifecycle' IS DISTINCT FROM 'retired'
      JOIN jsonb_array_elements(later->'entities') ent
        ON ent->>'entityId'=f#>>'{entity,targetId}' AND ent->>'lifecycle' IS DISTINCT FROM 'retired'
      LEFT JOIN jsonb_array_elements(later->'derivedDecimals') kept ON kept->>'fieldId'=d->>'fieldId'
     WHERE kept IS NULL),
  value_writers AS (
    -- If either kind is missing, or any permission is no longer active on
    -- the same resource, the null ID fails the normal grants check.
    SELECT p.id, ended.entity FROM ended_calculations ended
      CROSS JOIN (VALUES ('createRecordEffect'),('updateRecordEffect')) k(kind)
      LEFT JOIN jsonb_array_elements(later->'operations') op
        ON op#>>'{effect,entity,targetId}'=ended.entity AND op#>>'{effect,kind}'=k.kind
       AND op->>'lifecycle' IS DISTINCT FROM 'retired'
      LEFT JOIN active p ON p.id=op#>>'{permission,targetId}' AND p.resource=ended.entity
       AND ended.previous_entity=ended.entity),
  previous_all AS ($new$),
    (3,'north_star_internal.staff_live_needs(uuid,uuid,uuid,jsonb,jsonb)',
      $old$    UNION SELECT tick FROM wider w CROSS JOIN LATERAL jsonb_array_elements(w.ticks) tick)$old$,
      $new$    UNION SELECT tick FROM wider w CROSS JOIN LATERAL jsonb_array_elements(w.ticks) tick
    UNION SELECT jsonb_build_array(id,entity,false,true) FROM value_writers)$new$),
    (4,'north_star_internal.staff_live_needs(uuid,uuid,uuid,jsonb,jsonb)',
      $old$       OR EXISTS (SELECT FROM outside) OR EXISTS (SELECT FROM wider WHERE owners))$old$,
      $new$       OR EXISTS (SELECT FROM ended_calculations)
       OR EXISTS (SELECT FROM outside) OR EXISTS (SELECT FROM wider WHERE owners))$new$)
  ) v(n,routine,was,becomes) ORDER BY n LOOP
    IF routine IS DISTINCT FROM x.routine THEN
      IF body IS NOT NULL THEN EXECUTE body; END IF;
      routine := x.routine;
      body := pg_catalog.pg_get_functiondef(routine::regprocedure); END IF;
    IF length(body)-length(replace(body,x.was,'')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'CHANGE-VALUE-RIGHTS-1: predecessor % changed', x.n; END IF;
    body := replace(body,x.was,x.becomes); END LOOP;
  EXECUTE body; END $migration$;
