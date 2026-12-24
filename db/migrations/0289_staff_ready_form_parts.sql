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

-- The stock parts that stand on a ready form. The wall admits the forms' shapes
-- without the list, but the owner opens money, stock and bookings one by one, so
-- each waits for its own row, written by `staff open-kinds` with a ruling:
--   finishedGoods  "What it makes goes into stock" (MAKE-STOCK-1); it brings the
--                  document that takes the goods out again
--   goodsBack      "Goods can go back to the supplier" (SUPPLIER-CREDIT-1)
--   approvalStock  an approval with the stages where Take works (PAIRS-FIX-1)
-- The worker asks the same (partWaits).
CREATE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged. No name opens them inside a set.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop))')
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_part_waits(uuid,uuid,jsonb) FROM PUBLIC;

-- 0277's wall with two clauses more. PAIRS-FIX-1 (0287): the approval of a move
-- with the stages where Take works is what a ready form writes, in its exact
-- shape, so it is admitted once `approvalStock` is open; `extendLifecycle` stays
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
