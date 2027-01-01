-- PARTS-1: how many records hold something else in a box than the one value it is put away with. A part of the design
-- (units, batches) goes only while every record holds the same in such a box, archived ones too, or 8 kg would read as
-- 8 pieces and nobody would see it. The switch to a release asks it on its own transaction, after the live pointer is
-- locked: a module write holds that pointer, so nothing is half done or lands unseen. As with 0086 and 0487, no login of
-- the switch reads module tables. It finds table and column in the release itself, and answers a number and the first few
-- record IDs for each box: never a value.
-- `asked`: [{"box": a field, a link or a record type, "holds": "other" | "this" | "any", "value": text or null}]
--   other: records that hold anything but `value` (null: nothing); this: those that hold it; any: all of the type.
-- Records that only the check of a release ever wrote are left out: each go-live puts archived test records with made-up
-- values into every table. Such a record is archived, and each of its change documents is by an identity that gave
-- evidence for a release here and is no person who signs in. One that anybody else ever touched counts.
CREATE FUNCTION north_star_internal.part_boxes_held(released uuid, asked jsonb)
RETURNS TABLE(box text, many bigint, few uuid[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
-- An owner that row security would filter errors here rather than answering "none".
SET row_security = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  storage jsonb; one jsonb; spec jsonb; col text; typ text; held text; checkers uuid[]; BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  storage := north_star_internal.booking_projection(t, e, released, 'storageTargetPayload');
  IF storage IS NULL OR jsonb_typeof(asked) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'module.invalidTableName'; END IF;
  SELECT coalesce(array_agg(DISTINCT v.created_by), '{}') INTO checkers FROM platform.release_verification_evidence v
    WHERE (v.tenant_id, v.environment_id) = (t, e) AND NOT EXISTS (SELECT FROM platform.staff_accounts a
      WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, v.created_by));
  FOR one IN SELECT value FROM jsonb_array_elements(asked) LOOP
    box := one->>'box'; col := NULL;
    IF one->>'holds' = 'any' THEN
      SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = box;
    ELSE
      SELECT s.value, c.value->>'physicalName' INTO spec, col FROM jsonb_array_elements(storage->'entities') s,
        jsonb_array_elements(s.value->'columns') c WHERE c.value->>'canonicalFieldId' = box;
      IF col IS NULL THEN
        SELECT s.value, r.value#>>'{relationColumn,physicalName}' INTO spec, col FROM jsonb_array_elements(storage->'relations') r
          JOIN jsonb_array_elements(storage->'entities') s ON s.value->>'entityId' = r.value->>'sourceEntityId'
          WHERE r.value->>'relationId' = box; END IF;
      -- Without its length: a cast to varchar(2) would cut "kg/m" down to "kg".
      SELECT format_type(a.atttypid, NULL) INTO typ FROM pg_attribute a
        WHERE a.attrelid = to_regclass(format('north_star_module.%I', spec->>'physicalTableName')) AND a.attname = col AND NOT a.attisdropped; END IF;
    -- Never an empty answer for a box that is not found.
    IF spec IS NULL OR one->>'holds' NOT IN ('other', 'this', 'any') OR one->>'holds' IS NULL
       OR (one->>'holds' <> 'any' AND (col IS NULL OR typ IS NULL)) THEN RAISE EXCEPTION 'module.invalidTableName'; END IF;
    held := CASE one->>'holds' WHEN 'any' THEN 'true'
      WHEN 'other' THEN format('r.%I IS DISTINCT FROM %L::%s', col, one->>'value', typ)
      ELSE format('r.%I IS NOT DISTINCT FROM %L::%s', col, one->>'value', typ) END;
    EXECUTE format('WITH held AS MATERIALIZED (SELECT r.%1$I AS id, r.%2$I IS NOT NULL AS gone FROM north_star_module.%3$I r
          WHERE r.tenant_id = $1 AND r.environment_id = $2 AND %4$s),
        real AS (SELECT h.id, h.gone FROM held h WHERE NOT (h.gone
          AND EXISTS (SELECT FROM platform.trust_business_change_documents d
            WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = ($1, $2, $3, h.id::text) AND d.revision = 1)
          AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents d
            WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = ($1, $2, $3, h.id::text)
              AND NOT (d.execution_principal_kind = ''HUMAN'' AND d.execution_principal_id = ANY($4)
                AND d.initiating_human_id IS NOT DISTINCT FROM d.execution_principal_id AND d.subject_principal_id IS NULL
                AND d.approving_human_id IS NULL AND d.delegation_id IS NULL))))
        SELECT count(*), coalesce((SELECT array_agg(f.id ORDER BY f.gone, f.id) FROM
          (SELECT x.id, x.gone FROM real x ORDER BY x.gone, x.id LIMIT 3) f), ''{}'') FROM real',
        spec#>>'{recordIdentity,column}', spec#>>'{archive,archivedAtColumn}', spec->>'physicalTableName', held)
      INTO many, few USING t, e, spec->>'entityId', checkers;
    RETURN NEXT; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.part_boxes_held(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.part_boxes_held(uuid, jsonb)
  TO north_star_runtime, north_star_activation_verifier;

-- Putting boxes away, and adding them again, stays closed in the real sign-in until the first part that has some is
-- reviewed, here as well as by the list of reviewed parts in the program. Extend staff_member_closed_part,
-- whatever its last text is (as in 0495), so that no line of a later one is lost. STAFF_PARTS_CLOSED holds the same.
DO $$ DECLARE said text; was constant text:='SELECT EXISTS (SELECT FROM (VALUES'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_member_closed_part(jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'PARTS-1: staff_member_closed_part is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,was||$b$
      -- PARTS-1: boxes and answers that go with a part, or are back with it.
      ('declareEnginePart','$.**.away'),
      ('declareEnginePart','$.**.back'),
      -- PARTS-2. Hold every part of the statement, even in a nested member.
      ('declareEnginePart','$.**.acts'),
      ('declareEnginePart','$.**.and'),
      ('declareEnginePart','$.**.answers'),
      ('declareEnginePart','$.**.finishes'),
      ('declareEnginePart','$.**.is'),
      ('declareEnginePart','$.**.open'),
      ('declareEnginePart','$.**.or'),
      ('declareEnginePart','$.**.pages'),
      ('declareEnginePart','$.**.question'),
      ('declareEnginePart','$.**.reads'),
      ('declareEnginePart','$.**.stops'),
      ('declareEnginePart','$.**.width'),
      ('declareEnginePart','$.**.width ? (@ == "company")'),
      ('declareEnginePart','$.**.width ? (@ == "design")'),
      ('declareEnginePart','$.**.width ? (@ == "item")'),$b$); END $$;
