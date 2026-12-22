-- TIME-NOTES-1: the Time list's read also returns the note typed at clock out.
-- The body is 0133's, its only earlier definition (0161 and 0220 add other
-- functions), with one key more: 'note', from the same revision row as the
-- entry's times. Nothing else moved: the same permission in the same company,
-- the same record and company filter, the same marks, order and grants
-- (CREATE OR REPLACE keeps EXECUTE with the runtime only). So a note is read
-- by exactly the people who could already read that entry's time.
CREATE OR REPLACE FUNCTION platform.time_entries_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; limit_s bigint; BEGIN
  IF p IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  IF rules IS NULL THEN RAISE EXCEPTION 'timeClock.rulesUndeclared'; END IF;
  limit_s := (rules->>'flagOpenAfterHours')::bigint*3600; at_now := north_star_internal.time_now();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',v.entry_id,'revision',v.revision,'state',v.state,
      'principalId',v.principal_id,'personName',a.display_name,'workerEntityId',v.worker_entity_id,'workerRecordId',v.worker_record_id,
      'workDay',v.work_day,'zone',c.time_zone,'startedAt',v.started_at,'endedAt',v.ended_at,'seconds',v.seconds,
      'startSource',v.start_source,'endSource',v.end_source,'note',v.note,
      'marks',CASE WHEN v.state='open' AND extract(epoch FROM at_now-v.started_at)>limit_s THEN jsonb_build_array('Open too long')
        WHEN v.state='closed' AND v.end_source='clock' AND v.seconds>limit_s THEN
          jsonb_build_array(format('Closed after %s h %s min',v.seconds/3600,(v.seconds%3600)/60))
        ELSE '[]'::jsonb END)
      ORDER BY v.started_at,v.entry_id)
    FROM platform.time_entry_heads h
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.principal_id)
    LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
    WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,record)
      AND h.company_id IS NOT DISTINCT FROM company),'[]'::jsonb); END $$;

-- "My time": where the viewer's own latest entries are (41: forty and "there
-- are more"). Keys only, never a time or a note: each record's entries are
-- then read through its own Time list read, with every check that read makes.
-- 0133's body with one key more, 'recent'. It takes no new function, so no
-- new EXECUTE; the index keeps this every-page read at 41 index rows.
CREATE INDEX time_entry_heads_person_latest ON platform.time_entry_heads
  (tenant_id,environment_id,principal_id,started_at DESC,entry_id);
CREATE OR REPLACE FUNCTION platform.time_my_open_entries(r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  at_now := north_star_internal.time_now();
  RETURN jsonb_build_object(
    'name',(SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)),
    'flagOpenAfterHours',(rules->>'flagOpenAfterHours')::integer,
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'revision',h.revision,'entityId',h.entity_id,
        'recordId',h.record_id,'blockId',h.block_id,'companyId',h.company_id,'startedAt',h.started_at,'zone',c.time_zone,
        'stale',rules IS NOT NULL AND at_now-h.started_at > make_interval(hours=>(rules->>'flagOpenAfterHours')::integer))
        ORDER BY h.started_at,h.entry_id)
      FROM platform.time_entry_heads h
      JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
      LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
      WHERE (h.tenant_id,h.environment_id,h.principal_id,h.state)=(t,e,p,'open')),'[]'::jsonb),
    'recent',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',m.entry_id,'entityId',m.entity_id,
        'recordId',m.record_id,'companyId',m.company_id) ORDER BY m.started_at DESC,m.entry_id)
      FROM (SELECT o.entry_id,o.entity_id,o.record_id,o.company_id,o.started_at FROM platform.time_entry_heads o
        WHERE (o.tenant_id,o.environment_id,o.principal_id)=(t,e,p)
        ORDER BY o.started_at DESC,o.entry_id LIMIT 41) m),'[]'::jsonb)); END $$;
