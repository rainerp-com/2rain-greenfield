-- STOCK-REASON-1: two more acts of engines have a name of their own that the installer opens in the real sign-in, each by
-- itself (`staff open-kinds addStock`, with the ruling): "Add" and "Take off" (STOCK-ADD-1). Decided by the desk on 31
-- December 2026. Nothing opens by this migration, and every other act stays closed. STAFF_ACTS_OPENABLE in
-- staff-review-kinds.ts is the twin. 0500's text with two names more; CREATE OR REPLACE keeps the grants. No table, role,
-- right or grant.
CREATE OR REPLACE FUNCTION north_star_internal.staff_act_opened(opened text[],member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(member->>'kind'='addPopupActionRevision' AND member#>>'{target,kind}'='engineAction'
    AND member#>>'{target,action}'=ANY(ARRAY['setCalendar','fitIn','bookNewTimes','planDay','addStock','takeOffStock']) AND member#>>'{target,action}'=ANY(opened)
    AND NOT north_star_internal.staff_member_closed_part(jsonb_set(member,'{target,kind}','"openedAct"')), false) $$;
