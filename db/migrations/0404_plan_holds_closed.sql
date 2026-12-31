-- ROUTES-3A (docs/execution/packets/ROUTES-3.md): an action can wait until a work plan at a place holds. In the real
-- sign-in that waits for a review of its own: alone by north_star_internal.staff_member_closed_part, and inside a set by
-- north_star_internal.staff_part_waits. BATCH-303: changed in place, so what another change put into the two stays;
-- anything unexpected stops here.
-- No role, permission, grant, table or function of its own.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_member_closed_part', $a$      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
$a$, $b$      -- ROUTES-3: an action that waits until a work plan at a place holds.
      ('guardMove','$.**.kind ? (@ == "planHolds")'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$a$, $b$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").**.kind ? (@ == "planHolds")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'ROUTES-3A: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
