-- BATCH-267: what the joined pieces add to the wall of 0277. No grant, right or
-- table changes; the list stays empty after this migration.

-- From 0277, with one kind more. Taking a company's own rule off is as closed as
-- putting one in (COMPANY-RULES-1): only the installer does either.
CREATE OR REPLACE FUNCTION north_star_internal.staff_kind_never_opened(kind text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (kind=ANY(ARRAY['changeSet','saveStaffRole','saveWorkflow','saveLogicBlock','removeCompanyRule',
    'addPostingRule','endPostingRule','declareOpenItemPosting','declareDocumentTax',
    'declareCustomerLink','amendSignatureConsent','retireSignatureSlot',
    'narrowPermission','unNarrowPermission','declarePermissionByName'])) IS NOT FALSE
$$;

-- MAKE-STOCK-1: "What it makes goes into stock" stands on the form "Add to a
-- record type", whose shapes the wall admits without the list. The owner opens
-- money, stock and bookings one by one, so this part waits for its own row,
-- `finishedGoods`, written by `staff open-kinds` with a ruling. The worker asks
-- the same (partWaits).
CREATE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (jsonb_path_exists(change,'$.**.gathers') OR jsonb_path_exists(change,'$.**.ownLine'))
    AND 'finishedGoods'<>ALL(north_star_internal.staff_open_change_kinds(t,e))
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_part_waits(uuid,uuid,jsonb) FROM PUBLIC;

-- 0277's wall with two clauses more. PAIRS-FIX-1 (0283): the approval of a move
-- with the stages where Take works is what a ready form writes, in its exact
-- shape, so it is admitted as the other ready forms are; `extendLifecycle` stays
-- closed in every other set, and the owner seat (staff_approvals_kept) is asked
-- of this set too. And a part that waits closes the whole change. Asked at
-- review, at signing and when applied, as everything here is.
CREATE OR REPLACE FUNCTION north_star_internal.staff_change_admitted(t uuid,e uuid,channel text,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(channel IN ('visualBuilder','conversationalAi')
    AND NOT north_star_internal.staff_part_waits(t,e,change) AND CASE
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
