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
      'declareChangeHistory'
    ])),
  opened AS (SELECT l.change_kind FROM latest l WHERE l.opened UNION SELECT s.change_kind FROM from_start s
      WHERE NOT EXISTS (SELECT FROM latest l WHERE l.change_kind=s.change_kind)),
  every AS (SELECT o.change_kind FROM opened o WHERE o.change_kind<>'stockRelease' UNION ALL SELECT 'stockRelease'
      WHERE EXISTS (SELECT FROM opened o WHERE o.change_kind='stockHold') OR EXISTS (SELECT FROM platform.stock_holds h
        WHERE (h.tenant_id,h.environment_id)=(t,e) AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)))
  SELECT coalesce(array_agg(k.change_kind ORDER BY k.change_kind COLLATE "C"),'{}') FROM every k
$$;
