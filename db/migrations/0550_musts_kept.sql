-- CHANGE-MUST: a box or a link that records in use may lack becomes one that every record has only when no record lacks
-- it, of any company, archived ones too. The switch to the release that says so asks it on its own transaction, after
-- the live pointer is locked, with the table locked against every write, and the switch is refused with the number if
-- there is one. No login of the switch reads module tables: it is given the table and the columns of the release, and
-- answers a number for each. A step back, to a release that was live here before the live one ever was, is never refused.
-- No table, role or permission.
--
-- Not counted: the records with which a go-live tries a design, and which it leaves archived. Nobody ever saw one or can
-- fill it in, and one that was made before a box was there would keep that box from ever being a full must. One is
-- known by what was written of it, never by a name or an age: it is archived, and everything that was ever written of it
-- was written under a release that had not been live yet. No person can write under such a release: a write holds the
-- live pointer, and takes its release from it. What cannot be told apart is counted.
-- `asked`: [{"id": .., "type": .., "table": .., "column": ..}]
CREATE FUNCTION north_star_internal.only_tried(t uuid, e uuid, type text, record uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) > 0 AND NOT coalesce(bool_or(
      EXISTS (SELECT FROM platform.release_activation_swap_receipts s
        WHERE (s.tenant_id, s.environment_id, s.activated_release_id) = (t, e, d.release_id) AND s.recorded_at <= d.recorded_at)
      -- The first design of all was live without a switch.
      OR NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
        WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.recorded_at <= d.recorded_at)
      OR (EXISTS (SELECT FROM platform.release_activation_swap_receipts s
          WHERE (s.tenant_id, s.environment_id, s.previous_release_id) = (t, e, d.release_id))
        AND NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
          WHERE (s.tenant_id, s.environment_id, s.activated_release_id) = (t, e, d.release_id)))), false)
    FROM platform.trust_business_change_documents d
   WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, type, record::text)
$$;
REVOKE ALL ON FUNCTION north_star_internal.only_tried(uuid, uuid, text, uuid) FROM PUBLIC;

CREATE FUNCTION north_star_internal.musts_lacking(live uuid, next uuid, asked jsonb)
RETURNS TABLE (id text, many bigint, archived bigint) LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
-- An owner that row security would filter errors here rather than answering "no record lacks it".
SET row_security = off SET jit = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid; one jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  IF jsonb_typeof(asked) IS DISTINCT FROM 'array' OR jsonb_array_length(asked) = 0 THEN
    RAISE EXCEPTION 'module.invalidMusts'; END IF;
  IF north_star_internal.release_goes_back(t, e, live, next) THEN RETURN; END IF;
  -- One order for all, so that two switches never wait for each other.
  FOR one IN SELECT DISTINCT jsonb_build_object('table', a->>'table') FROM jsonb_array_elements(asked) a ORDER BY 1 LOOP
    EXECUTE format('LOCK TABLE north_star_module.%I IN SHARE MODE', one->>'table'); END LOOP;
  FOR one IN SELECT value FROM jsonb_array_elements(asked) LOOP
    id := one->>'id';
    EXECUTE format('SELECT count(*), count(x.archived_at) FROM north_star_module.%I x WHERE (x.tenant_id, x.environment_id) = ($1, $2)
        AND (x.%I IS NULL OR x.%2$I::text !~ ''[^[:space:]]'')
        AND (x.archived_at IS NULL OR NOT north_star_internal.only_tried($1, $2, $3, x.record_id))',
      one->>'table', one->>'column') INTO many, archived USING t, e, one->>'type';
    IF many > 0 THEN RETURN NEXT; END IF; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.musts_lacking(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.musts_lacking(uuid, uuid, jsonb)
  TO north_star_runtime, north_star_activation_verifier;

-- What people call a box or a link in the live design, for the refusal of an engine that wrote a record without it.
CREATE FUNCTION north_star_internal.must_label(asked text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT one->>'label' FROM platform.active_release_pointers p
    JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
    JOIN platform.app_package_revisions v ON (v.tenant_id, v.revision_id) = (r.tenant_id, r.app_package_revision_id)
    CROSS JOIN LATERAL jsonb_array_elements(convert_from(v.desired_state, 'UTF8')::jsonb->'fields') one
   WHERE (p.tenant_id, p.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND one->>'fieldId' = asked LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.must_label(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.must_label(text) TO north_star_module_runtime, north_star_runtime;

-- In the real sign-in a box or a link that becomes a must with older records behind it waits for a review of its own:
-- alone by staff_member_closed_part, and inside a set by staff_part_waits. The kinds that make a box or a link are open
-- there, so it is this part of them that is closed. Changed in place, as 0474 did; anything unexpected stops here.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_member_closed_part', $a$      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
$a$, $b$      -- CHANGE-MUST: a box or a link of records in use that becomes a must.
      ('addRecordType','$.**.olderRecords'),
      ('addLineTable','$.**.olderRecords'),
      ('addField','$.**.olderRecords'),
      ('addLink','$.**.olderRecords'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$a$, $b$    -- CHANGE-MUST: nor a box or a link of records in use that becomes a must.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRecordType" || @.kind == "addLineTable" || @.kind == "addField" || @.kind == "addLink").**.olderRecords')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$b$),
      -- READ-CHANGE-MUST: a kind that needs no yes of its own was let through alone before anybody asked what is in it. It is
      -- asked of every such kind, not of this part: what is closed is closed alone as well as in a set.
      ('north_star_internal', 'staff_change_admitted', $a$    WHEN change->>'kind' IN ('saveStaffRole','requireApproval') THEN true
    WHEN change->>'kind'='addField' AND channel='visualBuilder' THEN true
$a$, $b$    WHEN change->>'kind' IN ('saveStaffRole','requireApproval') OR (change->>'kind'='addField' AND channel='visualBuilder')
      THEN NOT north_star_internal.staff_member_closed_part(change)
$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'CHANGE-MUST: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
