-- OUTSIDE-1-A4 (docs/execution/packets/OUTSIDE-1-A4.md): words a person agrees to at an action wait in the
-- real sign-in for a review of their own (`kind=wordsAgreed` of `guardMove`): alone
-- (staff_member_closed_part) and inside a set of changes, whatever is opened there (staff_part_waits).
-- Each function is its last text with that one line more; anything else stops here. Nothing else is needed:
-- a yes is an entry of the change document the action writes anyway (0006), which nothing can change.
-- No table, function, role, right or grant.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('staff_member_closed_part', $a$
    ) closed(kind,part) WHERE$a$, $b$,
      -- OUTSIDE-1-A4: words a person agrees to.
      ('guardMove','$.**.kind ? (@ == "wordsAgreed")')
    ) closed(kind,part) WHERE$b$),
      ('staff_part_waits', $a$
    -- LINK-DAYS-1: a customer link that stays open for days.$a$, $b$
    -- OUTSIDE-1-A4: nor words a person agrees to.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "wordsAgreed")')
    -- LINK-DAYS-1: a customer link that stays open for days.$b$)) AS t(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace='north_star_internal'::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'OUTSIDE-1-A4: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $$;
