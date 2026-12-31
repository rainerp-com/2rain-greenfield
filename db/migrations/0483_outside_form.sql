-- OUTSIDE-1-C6, "Ask outside": what an owner signs with a passkey holds the forms of the pages too. A form goes
-- out, as a view does, only as it was signed, while a page that goes out shows it; one that differs in anything it
-- asks, or in what the action it names asks, waits for a new yes, and the pages stay as they are. The owner reads
-- each form whole before the yes, in the words the worker's note holds.
-- Changed in place, so what another change put into the two functions stays; anything unexpected stops here.
-- No table, function, role, right or grant. Nothing can be sent by it: no function takes what a form asks.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      (1, 'outside_sorted', $a$        WHEN 'lines' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', NULL)
$a$, $b$        WHEN 'lines' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', NULL)
        WHEN 'form' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', NULL)
$b$),
      (2, 'outside_sorted', $a$'picture','linked','lines') THEN 'later'$a$, $b$'picture','linked','lines','asks','form') THEN 'later'$b$),
      (3, 'outside_sorted', $a$IN ('view','field','linked','lines') AND p.kept_in IS NULL$a$, $b$IN ('view','field','linked','lines','form') AND p.kept_in IS NULL$b$),
      (4, 'outside_sorted', $a$OR o.now->>'kind' = 'view' AND NOT EXISTS$a$, $b$OR o.now->>'kind' IN ('view','form') AND NOT EXISTS$b$),
      (5, 'outside_decision_terms', $a$SELECT jsonb_build_object('label', CASE d.audience$a$, $b$SELECT coalesce((SELECT jsonb_build_object('whatPeopleCanSend', string_agg(f.v->>'says', '; ' ORDER BY f.key))
        FROM i f WHERE f.v->>'kind' = 'form' HAVING count(*) > 0), '{}') || jsonb_build_object('label', CASE d.audience$b$))
      AS t(turn, routine, was, becomes) ORDER BY turn LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace='north_star_internal'::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'OUTSIDE-1-C6: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
