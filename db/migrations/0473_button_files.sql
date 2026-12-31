-- OUTSIDE-1-A6: a button that makes a record takes files along.
--
-- 1. document_versions.carried_from: the file it was linked from, for a file that a button took along.
--    A link and a version are one row there, and signatures, customer links and emails find a record by
--    its version; so the new record has a row of its own, over the same checked bytes (document_blobs).
--    Its history is its own: taken off or put back on one of the two, the other stays as it is.
-- 2. carry_record_files: called in the transaction of the press, after its records are made. It asks for
--    each file what opening it asks (document_fields, 'download') and what adding it there by hand asks
--    ('upload', the place, the room), and writes all links or none.
-- 3. press_touched: a file that came with the press itself is no reason not to take the press back.
-- 4. staff_member_closed_part and staff_part_waits: `files` waits for a review of its own, alone and in a
--    set. Changed in place, so what another change put into the two stays.
-- No table, right, role or login.
ALTER TABLE platform.document_versions
  ADD COLUMN carried_from uuid,
  ADD CONSTRAINT document_versions_carried_from FOREIGN KEY (tenant_id, environment_id, carried_from)
    REFERENCES platform.document_versions (tenant_id, environment_id, link_id),
  ADD CONSTRAINT document_versions_carried_whole CHECK (
    carried_from IS NULL OR (carried_from <> link_id AND field_id IS NOT NULL AND generated_source IS NULL));
-- One file is on one record once, however often a press is tried.
CREATE UNIQUE INDEX document_versions_carried_once ON platform.document_versions
  (tenant_id, environment_id, entity_id, record_id, carried_from) WHERE carried_from IS NOT NULL;

-- moves: [{fromEntity, fromRecord, toEntity, toRecord, stop, places: [{fromField, fromKind, toField, toKind}]}].
-- Answers {carried, left: {closed, off, unchecked, refused, adding, place}, held, stopped, full}: how many went
-- and how many did not, never which; `held` counts of those only the ones that stop a press which stops.
-- `stopped` and `full` mean that nothing was written, and the press refuses.
-- A file that was taken off, or that the check refused, is told and never stops: nobody can put it right.
CREATE FUNCTION platform.carry_record_files(company uuid, moves jsonb, active_release uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE
  i record; storage jsonb; scope text := company::text; move record; file record;
  asked jsonb := '{}'::jsonb; opens jsonb; adds jsonb;
  there jsonb; why text; at_revision bigint; wanted jsonb := '[]'::jsonb; carried integer := 0;
  gone jsonb := '{"closed":0,"off":0,"unchecked":0,"refused":0,"adding":0,"place":0}'::jsonb;
  held jsonb := gone; may_open boolean; taken bigint; made uuid; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Files go along under READ COMMITTED' USING ERRCODE = '25001'; END IF;
  SELECT * INTO i FROM platform.document_identity();
  IF i.principal_id IS NULL OR company IS NULL OR jsonb_typeof(moves) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'This attachment or record is unavailable.' USING ERRCODE = 'D0404'; END IF;
  -- The locks of a publication, in its order (0136): live release, rights, documents. The records that
  -- are made are this transaction's own, and the pressed one is held by the press.
  PERFORM FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id) = (i.tenant_id,i.environment_id,active_release) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This attachment or record is unavailable.' USING ERRCODE = 'D0404'; END IF;
  PERFORM platform.lock_current_policy_epoch(i.tenant_id,i.environment_id);
  storage := platform.document_storage(i.tenant_id,i.environment_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('documents:' || i.tenant_id || ':' || i.environment_id, 0));
  FOR move IN SELECT x.*, x."fromEntity" AS from_entity, x."fromRecord" AS from_record, x."toEntity" AS to_entity,
      x."toRecord" AS to_record FROM jsonb_to_recordset(moves) AS x("fromEntity" text, "fromRecord" uuid,
      "toEntity" text, "toRecord" uuid, stop boolean, places jsonb) LOOP
    -- Both of this company; and files come only with the record they are for, in the very act that makes it.
    at_revision := platform.document_record_revision(i.tenant_id,i.environment_id,storage,move.to_entity,scope,move.to_record);
    IF at_revision IS NULL OR move.stop IS NULL
      OR platform.document_record_revision(i.tenant_id,i.environment_id,storage,move.from_entity,scope,move.from_record) IS NULL
      OR NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
        WHERE (o.tenant_id,o.environment_id,o.writer_xid,o.record_type,o.record_id,o.company_id,o.kind)
          = (i.tenant_id,i.environment_id,pg_current_xact_id(),move.to_entity,move.to_record,company,'created')) THEN
      RAISE EXCEPTION 'This attachment or record is unavailable.' USING ERRCODE = 'D0404'; END IF;
    -- Asked once for each record type: a press may have a hundred lines.
    IF NOT asked ? ('opens ' || move.from_entity) THEN
      asked := asked || jsonb_build_object('opens ' || move.from_entity,
        platform.document_fields(scope,move.from_entity,'download',active_release)); END IF;
    IF NOT asked ? ('adds ' || move.to_entity) THEN
      asked := asked || jsonb_build_object('adds ' || move.to_entity,
        platform.document_fields(scope,move.to_entity,'upload',active_release)); END IF;
    opens := nullif(asked->('opens ' || move.from_entity),'null'::jsonb);
    adds := nullif(asked->('adds ' || move.to_entity),'null'::jsonb);
    FOR file IN
      SELECT p.*, v.link_id, v.retention_class, b.content_type, b.byte_length, false AS waits,
          platform.document_link_off(i.tenant_id,i.environment_id,v.link_id) AS rests
        FROM jsonb_to_recordset(move.places) AS p("fromField" text, "fromKind" text, "toField" text, "toKind" text)
        JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.field_id)
          = (i.tenant_id,i.environment_id,scope,move.from_entity,move.from_record,p."fromField")
          AND v.category_id IS NOT DISTINCT FROM p."fromKind" AND v.generated_source IS NULL
        JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)
          = (v.tenant_id,v.environment_id,v.owner_scope,v.digest)
      UNION ALL
      -- Sent, and not on the record: not checked yet, or it did not pass. One that passed and was never put
      -- there is no file of the record; nor is one whose bytes stand there, or were put there after it was sent.
      SELECT p.*, NULL, NULL, NULL, NULL, true, s.scan_clean IS FALSE
        FROM jsonb_to_recordset(move.places) AS p("fromField" text, "fromKind" text, "toField" text, "toKind" text)
        JOIN platform.document_upload_staging s ON (s.tenant_id,s.environment_id,s.owner_scope,s.entity_id,s.record_id,s.field_id)
          = (i.tenant_id,i.environment_id,scope,move.from_entity,move.from_record,p."fromField")
          AND s.category_id IS NOT DISTINCT FROM p."fromKind" AND s.generated_source IS NULL
          AND s.stage_kind = 'attach' AND s.retired_at IS NULL AND s.expires_at > clock_timestamp()
        WHERE s.scan_clean IS NOT TRUE AND NOT EXISTS (SELECT FROM platform.document_versions v
          WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.field_id,v.digest)
              = (s.tenant_id,s.environment_id,s.owner_scope,s.entity_id,s.record_id,s.field_id,s.digest)
            AND v.category_id IS NOT DISTINCT FROM s.category_id
            AND (v.created_at > s.expires_at - interval '24 hours'
              OR NOT platform.document_link_off(v.tenant_id,v.environment_id,v.link_id)))
      ORDER BY link_id
    LOOP
      there := NULL;
      -- What read_document_version asks; of one that is only sent, no more is known than the right.
      may_open := opens IS NOT NULL AND (file.waits OR EXISTS (SELECT FROM platform.document_file_policy(opens,
          file."fromField",file."fromKind",file.content_type,file.byte_length) policy
        WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM file.retention_class));
      why := CASE
        WHEN NOT may_open THEN 'closed'
        WHEN file.waits THEN CASE WHEN file.rests THEN 'refused' ELSE 'unchecked' END
        WHEN file.rests THEN 'off'
        WHEN adds IS NULL THEN 'adding' END;
      IF why IS NULL THEN
        there := platform.document_file_policy(adds,file."toField",file."toKind",file.content_type,file.byte_length);
        IF there IS NULL THEN why := 'place'; END IF; END IF;
      IF why IS NULL THEN
        wanted := wanted || jsonb_build_object('link',file.link_id,'bytes',file.byte_length,'entity',move.to_entity,
          'record',move.to_record,'revision',at_revision,'field',file."toField",'kind',file."toKind",'policy',there);
      ELSE
        gone := jsonb_set(gone,ARRAY[why],to_jsonb((gone->>why)::integer + 1));
        IF move.stop AND NOT file.rests THEN
          held := jsonb_set(held,ARRAY[why],to_jsonb((held->>why)::integer + 1)); END IF; END IF; END LOOP; END LOOP;
  -- As for a file put there by hand: the room of the place, of the kind and of the whole store.
  IF EXISTS (SELECT FROM (SELECT count(*) OVER (PARTITION BY w->>'record', w->>'field') > (w#>>'{policy,fieldLimit}')::integer
        OR count(*) OVER (PARTITION BY w->>'record', w->>'field', w->>'kind') > (w#>>'{policy,categoryLimit}')::integer AS over
      FROM jsonb_array_elements(wanted) w) counted WHERE counted.over) THEN
    RETURN jsonb_build_object('carried',0,'left',gone,'held',held,'stopped',true,'full','place'); END IF;
  SELECT coalesce(sum((w->>'bytes')::bigint),0) INTO taken FROM jsonb_array_elements(wanted) w;
  IF taken > 0 AND (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id) = (i.tenant_id,i.environment_id))
    + (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id) = (i.tenant_id,i.environment_id) AND b.unversioned_reserve)
    + taken > 104857600 THEN
    RETURN jsonb_build_object('carried',0,'left',gone,'held',held,'stopped',true,'full','store'); END IF;
  IF EXISTS (SELECT FROM jsonb_each_text(held) h WHERE h.value <> '0') THEN
    RETURN jsonb_build_object('carried',0,'left',gone,'held',held,'stopped',true,'full',NULL); END IF;
  FOR file IN SELECT w, v FROM jsonb_array_elements(wanted) w JOIN platform.document_versions v
      ON (v.tenant_id,v.environment_id,v.link_id) = (i.tenant_id,i.environment_id,(w->>'link')::uuid) LOOP
    -- The check it passed goes with it: same bytes, same policy of the scanner.
    INSERT INTO platform.document_versions (tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,
      record_id,record_revision,field_id,category_id,retention_class,file_name,actor_id,release_id,scan_policy_version,carried_from)
      VALUES (i.tenant_id,i.environment_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),scope,(file.v).digest,
        file.w->>'entity',(file.w->>'record')::uuid,(file.w->>'revision')::bigint,file.w->>'field',file.w->>'kind',
        file.w#>>'{policy,retention}',(file.v).file_name,i.principal_id,active_release,(file.v).scan_policy_version,(file.v).link_id)
      RETURNING link_id INTO made;
    INSERT INTO platform.document_attachment_audit (tenant_id,environment_id,link_id,operation_id)
      VALUES (i.tenant_id,i.environment_id,made,replace(file.w->>'entity',':entity.',':operation.document_attach_'));
    carried := carried + 1; END LOOP;
  RETURN jsonb_build_object('carried',carried,'left',gone,'held',held,'stopped',false,'full',NULL); END $$;
REVOKE ALL ON FUNCTION platform.carry_record_files(uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.carry_record_files(uuid,jsonb,uuid) TO north_star_runtime;

DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('platform', 'press_touched', $a$        ON (v.tenant_id, v.environment_id, v.entity_id, v.record_id) = (t, e, a.entity, a.id)
$a$, $b$        ON (v.tenant_id, v.environment_id, v.entity_id, v.record_id) = (t, e, a.entity, a.id)
       -- OUTSIDE-1-A6: but for one that came with the record, while nobody took it off or put it back.
       AND (v.carried_from IS NULL OR EXISTS (SELECT FROM platform.document_link_events x
         WHERE (x.tenant_id, x.environment_id, x.link_id) = (t, e, v.link_id)))
$b$),
      ('north_star_internal', 'staff_member_closed_part', $a$      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
$a$, $b$      -- OUTSIDE-1-A6: files that go along.
      ('declareDocumentGeneration','$.**.files'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "files")'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime)$a$, $b$    -- OUTSIDE-1-A6: nor files that go along.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.files) || @.kind == "files")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime)$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'OUTSIDE-1-A6: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;

-- BATCH-303, with 0464 (IN-FILES-1): a file handed in by a person starts a workflow. One that a button takes along was
-- handed in before, where it came from, and starts nothing here.
CREATE OR REPLACE FUNCTION north_star_internal.file_by_person(v platform.document_versions) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v.generated_source IS NULL AND v.carried_from IS NULL AND NOT north_star_internal.is_not_a_person(v.tenant_id,v.environment_id,v.actor_id)
    AND EXISTS (SELECT FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.actor_id)) $$;
