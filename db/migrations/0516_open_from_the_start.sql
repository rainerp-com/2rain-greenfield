-- OPEN-MORE-1: some kinds of change are open in the real sign-in for everybody who may change the application, from the
-- first day and with nobody typing a word, until the installer closes them (`staff close-kinds`), and again when he opens
-- them anew. Decided by the desk on 31 December 2026 (agreement-desk-decides-openings), by the owner's word of that day.
-- STAFF_KINDS_OPEN_FROM_START in staff-review-kinds.ts is the twin. 0416's text with the lines of `from_start` more;
-- CREATE OR REPLACE keeps the grants. No table, role, right or grant; the parts that stay closed in any kind stay closed.
CREATE OR REPLACE FUNCTION north_star_internal.staff_open_change_kinds(t uuid,e uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH latest AS (SELECT DISTINCT ON (a.change_kind) a.change_kind,a.opened
      FROM north_star_internal.staff_change_admissions a WHERE (a.tenant_id,a.environment_id)=(t,e)
      ORDER BY a.change_kind,a.admission_no DESC),
  from_start(change_kind) AS (SELECT unnest(ARRAY[
      -- Other names of any record, and words that mean the same.
      'declareOtherNames',
      -- A link that may be changed on a saved record, by whoever may edit it.
      'declareLinkLater',
      -- "Changes" on the page of a record: who changed what, and when.
      'declareChangeHistory',
      -- Trees of records.
      'declareRecordTree'
    ])),
  opened AS (SELECT l.change_kind FROM latest l WHERE l.opened UNION SELECT s.change_kind FROM from_start s
      WHERE NOT EXISTS (SELECT FROM latest l WHERE l.change_kind=s.change_kind)),
  -- What the three buttons for trips stand on: open while one of their words is, and by no word of its own.
  with_trips(change_kind) AS (SELECT unnest(ARRAY['declareBookableResource','declareBookingSet','declareBookingSlot','declarePlacePlan'])
      WHERE EXISTS (SELECT FROM opened o WHERE o.change_kind IN ('fitIn','bookNewTimes','planDay'))),
  every AS (SELECT o.change_kind FROM opened o WHERE o.change_kind<>'stockRelease'
      UNION SELECT w.change_kind FROM with_trips w UNION ALL SELECT 'stockRelease'
      WHERE EXISTS (SELECT FROM opened o WHERE o.change_kind='stockHold') OR EXISTS (SELECT FROM platform.stock_holds h
        WHERE (h.tenant_id,h.environment_id)=(t,e) AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)))
  SELECT coalesce(array_agg(k.change_kind ORDER BY k.change_kind COLLATE "C"),'{}') FROM every k
$$;

-- A tree of records on a page is open with the tree itself, while every other part of a page stays closed. The first change
-- of a page writes down what stood on it by itself (`arrangeParts`); then other parts go along, and the program says which
-- may (`isTreeOnPage`) and, with the design at hand, that all of them did (`treesOnlyAdded`). 0277's text as 0479 left it, with the last conditions more; the list of closed parts keeps its rows.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_opened(opened text[],member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(member->>'kind'=ANY(opened)
    AND NOT north_star_internal.staff_kind_never_opened(member->>'kind')
    AND NOT north_star_internal.staff_member_closed_part(member), false)
    OR north_star_internal.staff_act_opened(opened,member)
    OR coalesce(member->>'kind'='addLayoutRevision' AND 'declareRecordTree'=ANY(opened)
      AND jsonb_path_exists(member,'$.edits[*] ? (@.kind == "placePart").part.entries[*].source ? (@ starts with "northstar.tree:source.")')
      AND NOT jsonb_path_exists(member,'$.edits[*] ? (!(@.kind == "arrangeParts" || @.kind == "placePart" || @.kind == "move"))')
      AND (jsonb_path_exists(member,'$.edits[*] ? (@.kind == "arrangeParts")')
        OR NOT jsonb_path_exists(member,'$.edits[*] ? (@.kind != "placePart")')
          AND NOT jsonb_path_exists(member,'$.edits[*].part.entries[*].source ? (!(@ starts with "northstar.tree:source."))'))
      -- No ID placed twice: the second one would take the place of the first.
      AND NOT EXISTS (SELECT FROM jsonb_path_query(member,'$.edits[*] ? (@.kind == "placePart").id') i GROUP BY i HAVING count(*)>1), false)
    -- A view with a total from below, where views and trees are open; never what the books hold as cost.
    OR coalesce(member->>'kind'='saveListView' AND ARRAY['saveListView','declareRecordTree'] <@ opened
      AND jsonb_path_exists(member,'$.written.columns[0]') AND (member->'written') - ARRAY['columns','page'] = '{}'::jsonb
      AND NOT EXISTS (SELECT FROM jsonb_path_query(member,'$.written.columns[*]') c
        WHERE (c->>'columnId' LIKE 'northstar.under:figure.%' AND c->>'columnId' !~ '(?<![.]of)[.]cost([.]|$)') IS NOT TRUE)
      AND NOT north_star_internal.staff_member_closed_part(member - 'written'), false)
    -- A set of bookings with its times and its links, where one of the words for trips was given.
    OR coalesce(member->>'kind'='declareBookingSet' AND member->>'kind'=ANY(opened) AND opened && ARRAY['fitIn','bookNewTimes','planDay']
      AND NOT north_star_internal.staff_member_closed_part(member #- '{choices,times}' #- '{choices,links}'), false)
$$;
