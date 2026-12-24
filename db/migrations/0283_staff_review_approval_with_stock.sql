-- PAIRS-FIX-1: an approval on a record that takes stock leaves one question
-- open: in which stages Take works. The form writes both answers as one change
-- set, so both go live or neither does, and staff review admits that set as it
-- admits the approval alone (0235). Nothing here grants anything; it decides
-- which designs a reviewer is shown.
--
-- 0235's list with one entry more, in its exact shape: the approval of a move
-- put ON, then the stages of the SAME record type in which Take works and those
-- allowed before the approval. Naming who approves and taking an approval off
-- need the owner seat (0235), which is asked of a lone approval only, so a set
-- that does either is refused here. Anything else, NULL included, is false.
CREATE OR REPLACE FUNCTION north_star_internal.staff_reviewable_without_storage(change jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE change->>'kind'
    WHEN 'saveStaffRole' THEN true
    WHEN 'requireApproval' THEN jsonb_typeof(change->'action')='string'
      AND change - ARRAY['kind','entity','action','required','approver','requesterMayDecide'] = '{}'::jsonb
    WHEN 'changeSet' THEN change - ARRAY['kind','patches'] = '{}'::jsonb
      AND jsonb_typeof(change->'patches')='array' AND jsonb_array_length(change->'patches')=2
      AND change#>>'{patches,0,kind}'='requireApproval'
      AND jsonb_typeof(change#>'{patches,0,action}')='string'
      AND (change#>'{patches,0}') - ARRAY['kind','entity','action','requesterMayDecide'] = '{}'::jsonb
      AND change#>>'{patches,1,kind}'='extendLifecycle'
      AND change#>>'{patches,1,entity}'=change#>>'{patches,0,entity}'
      AND change#>'{patches,1,states}'='[]'::jsonb AND change#>'{patches,1,transitions}'='[]'::jsonb
      AND (change#>'{patches,1}') - ARRAY['kind','entity','states','transitions','stock'] = '{}'::jsonb
      AND jsonb_typeof(change#>'{patches,1,stock,takeIn}')='array'
      AND (change#>'{patches,1,stock}') - ARRAY['lines','takeIn','beforeApproval'] = '{}'::jsonb
    ELSE false END, false)
$$;

-- BATCH-267: 0277's wall with one clause more. The set above is what a ready
-- form writes, in its exact shape, so it is admitted as the other ready forms
-- are; `extendLifecycle` stays closed in every other set. 0277's owner seat
-- (staff_approvals_kept) is asked of this set too: where the record type has
-- an approval already, only the owner may send it.
CREATE OR REPLACE FUNCTION north_star_internal.staff_change_admitted(t uuid,e uuid,channel text,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(channel IN ('visualBuilder','conversationalAi') AND CASE
    WHEN change->>'kind'='changeSet' THEN jsonb_typeof(change->'patches')='array'
      AND jsonb_array_length(change->'patches')>0
      AND (NOT EXISTS (SELECT FROM jsonb_array_elements(change->'patches') member
          WHERE NOT north_star_internal.staff_form_set_member(member))
        OR north_star_internal.staff_change_opened(t,e,change)
        OR north_star_internal.staff_reviewable_without_storage(change))
    WHEN change->>'kind' IN ('saveStaffRole','requireApproval') THEN true
    WHEN change->>'kind'='addField' AND channel='visualBuilder' THEN true
    ELSE north_star_internal.staff_member_opened(north_star_internal.staff_open_change_kinds(t,e),change) END, false)
$$;
