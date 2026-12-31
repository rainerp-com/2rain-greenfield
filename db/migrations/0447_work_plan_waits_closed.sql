-- SHOP-PLAN-3: what a work plan says of waiting for several others, for time to pass and for a place to stand stays
-- closed in the real sign-in until its own review, also where work plans themselves are opened: alone, and inside a
-- set. Both functions are changed in the text that stands in the database; another text stops here.
-- STAFF_PARTS_CLOSED and `onNoForm` in staff-review-kinds.ts hold the same. And one index. No table, role, right or grant.
DO $$ DECLARE said text; was constant text:='      -- BANK-MATCH-1: an action that waits until the bank shows the money of its record.'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_member_closed_part(jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'SHOP-PLAN-3: staff_member_closed_part is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,$b$      -- SHOP-PLAN-3: work that waits for several others, for time to pass, and for a place to stand.
      ('addWorkPlan','$.**.afterRows'),
      ('addWorkPlan','$.**.intoRelationId'),
      ('addWorkPlan','$.**.passing'),
      ('addWorkPlan','$.**.stands'),
$b$||was); END $$;

DO $$ DECLARE said text; was constant text:='    -- LINK-DAYS-1: a customer link that stays open for days.'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_part_waits(uuid,uuid,jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'SHOP-PLAN-3: staff_part_waits is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,$b$    -- SHOP-PLAN-3: nor work that waits for several others, for time to pass, or for a place to stand.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addWorkPlan").**
      ? (exists(@.afterRows) || exists(@.intoRelationId) || exists(@.passing) || exists(@.stands))')
$b$||was); END $$;

-- Done work that still stands in a place: only the changes of the last hours are looked at, however old the rest is.
CREATE INDEX trust_business_change_documents_recent_idx
  ON platform.trust_business_change_documents (tenant_id, environment_id, record_type, recorded_at);
