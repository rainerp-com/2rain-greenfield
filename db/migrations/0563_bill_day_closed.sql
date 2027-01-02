-- PICK-1 (docs/execution/packets/PICK-1.md): a bill that has the day on which it is made.
--
-- Nothing of a company changes here, and the press needs no function of its own: it asks `billing_draft_day`, as the drafts
-- that are prepared by themselves do. In the real sign-in the choice waits for a review of its own, as the other choices of
-- a billing button do: alone, and inside a set of changes. Changed in place as in 0561; anything unexpected stops here.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_member_closed_part', $a$      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
$a$, $b$      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "dated")'),
$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**.making')$a$, $b$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**.making')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").** ? (@.kind == "dated")')$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'PICK-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
