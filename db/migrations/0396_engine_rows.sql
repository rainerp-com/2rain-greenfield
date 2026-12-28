-- SOURCES-MORE-1: clocked time, sent papers and approvals of a whole company at once, for a list, beside the
-- reads of one record that exist. Each asks the same right as that one, and that one reads through it, so
-- there is one way to read. Read only. No table, no permission, no role; only north_star_module_runtime, the role a list reads as, may run them.

-- time_entries_for_record as TIME-RULES-1 left it, for every record of a type or some of them.
CREATE FUNCTION north_star_internal.time_entries_read(r uuid,permission text,entity text,company uuid,records uuid[],since date)
RETURNS TABLE (entry_id uuid,revision integer,state text,is_day boolean,record_id uuid,principal_id uuid,person_name text,
  worker_entity_id text,worker_record_id uuid,work_day date,zone text,started_at timestamptz,ended_at timestamptz,seconds bigint,
  start_source text,end_source text,note text,cause text,recorded_at timestamptz,
  -- Until when it counts: a clock that still runs counts up to now.
  counted_to timestamptz,marks jsonb,
  -- TIME-RULES-1: its break, what was asked and said, who approved it; `{}` where there is nothing to tell.
  told jsonb)
LANGUAGE plpgsql STABLE ROWS 20000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off SET timezone='UTC' AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; limit_s bigint; BEGIN
  IF p IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  -- For a whole company an assistant and its person both hold the right (0285); one record is the gateway's to decide.
  IF records IS NULL AND platform.is_ai_employee(t,e,p) AND NOT EXISTS (SELECT FROM platform.ai_employee_issuances i
      WHERE (i.tenant_id,i.environment_id,i.issuance_id)=(t,e,nullif(current_setting('north_star.ai_issuance_id',true),'')::uuid)
        AND platform.ai_employee_may_act(i.issuance_id,i.human_id,company)
        AND north_star_internal.time_holds(t,e,i.human_id,company,permission,entity)) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  IF rules IS NULL THEN RAISE EXCEPTION 'timeClock.rulesUndeclared'; END IF;
  limit_s := (rules->>'flagOpenAfterHours')::bigint*3600; at_now := north_star_internal.time_now();
  RETURN QUERY SELECT v.entry_id,v.revision,v.state,h.is_day,h.record_id,v.principal_id,
      -- By its key, for each: joined, a table without statistics is crossed with every account.
      (SELECT a.display_name FROM platform.staff_accounts a
        WHERE (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.principal_id)),
      v.worker_entity_id,v.worker_record_id,v.work_day,c.time_zone,v.started_at,v.ended_at,v.seconds,
      v.start_source,v.end_source,v.note,v.cause,v.recorded_at,coalesce(v.ended_at,at_now),
      CASE WHEN v.state='open' AND extract(epoch FROM at_now-v.started_at)>limit_s THEN jsonb_build_array('Open too long')
        WHEN v.state='closed' AND v.end_source='clock' AND v.seconds>limit_s THEN
          jsonb_build_array(format('Closed after %s h %s min',v.seconds/3600,(v.seconds%3600)/60))
        ELSE '[]'::jsonb END || CASE v.cause WHEN 'correct' THEN '["Corrected"]'::jsonb WHEN 'add' THEN '["Added"]'::jsonb ELSE '[]'::jsonb END,
      -- Asked only of a time that can have something to tell: a list reads thousands that have not.
      CASE WHEN v.breaks<>'[]' OR v.break_seconds<>0 OR v.break_rule IS NOT NULL OR v.breaks_back
        OR EXISTS (SELECT FROM platform.time_entry_words w WHERE (w.tenant_id,w.environment_id,w.entry_id)=(v.tenant_id,v.environment_id,v.entry_id))
        OR EXISTS (SELECT FROM platform.time_approvals a
          WHERE (a.tenant_id,a.environment_id,a.principal_id,a.block_id,a.company_id)=(v.tenant_id,v.environment_id,v.principal_id,v.block_id,v.company_id)
            AND v.work_day BETWEEN a.from_day AND a.to_day)
        THEN north_star_internal.time_told(v.fact,at_now) ELSE '{}'::jsonb END
    -- Each by its whole key: without statistics the two tables would be crossed.
    FROM platform.time_entry_heads h
    CROSS JOIN LATERAL (SELECT r.*,r AS fact FROM platform.time_entry_revisions r
      WHERE (r.tenant_id,r.environment_id,r.entry_id,r.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision) OFFSET 0) v
    LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
    WHERE (h.tenant_id,h.environment_id,h.entity_id)=(t,e,entity) AND (records IS NULL OR h.record_id=ANY(records))
      AND h.company_id IS NOT DISTINCT FROM company AND h.state<>'void'
      -- A little more than was asked for, because a day may begin in the one before.
      AND (since IS NULL OR v.work_day >= since-3); END $$;

CREATE OR REPLACE FUNCTION platform.time_entries_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',v.entry_id,'revision',v.revision,'state',v.state,
      'principalId',v.principal_id,'personName',v.person_name,'workerEntityId',v.worker_entity_id,'workerRecordId',v.worker_record_id,
      'workDay',v.work_day,'zone',v.zone,'startedAt',v.started_at,'endedAt',v.ended_at,'seconds',v.seconds,
      'startSource',v.start_source,'endSource',v.end_source,'note',v.note,'marks',v.marks)
        || CASE WHEN v.cause IN ('correct','add') THEN jsonb_build_object('statedAt',v.recorded_at) ELSE '{}'::jsonb END || v.told
      ORDER BY v.started_at,v.entry_id),'[]'::jsonb)
    FROM north_star_internal.time_entries_read(r,permission,entity,company,ARRAY[record],NULL) v $$;

-- When these people were clocked in, on whatever it was and in whatever company, a whole day's clock left out:
-- only so that a sum which is not of everything can say so. It names no record and no company, and asks what
-- time_entries_read asks: the right to the time on each type (`kinds`: entity, permission) that the sum is of.
CREATE FUNCTION north_star_internal.time_spans_of(kinds jsonb,company uuid,people uuid[],since date)
RETURNS TABLE (entry_id uuid,principal_id uuid,work_day date,started_at timestamptz,counted_to timestamptz)
LANGUAGE plpgsql STABLE ROWS 20000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF p IS NULL OR company IS NULL OR coalesce(jsonb_array_length(kinds),0) = 0
    OR EXISTS (SELECT FROM jsonb_to_recordset(kinds) AS k(entity text,permission text)
      WHERE north_star_internal.time_holds(t,e,p,company,k.permission,k.entity) IS NOT TRUE
        OR (platform.is_ai_employee(t,e,p) AND NOT EXISTS (SELECT FROM platform.ai_employee_issuances i
          WHERE (i.tenant_id,i.environment_id,i.issuance_id)=(t,e,nullif(current_setting('north_star.ai_issuance_id',true),'')::uuid)
            AND platform.ai_employee_may_act(i.issuance_id,i.human_id,company)
            AND north_star_internal.time_holds(t,e,i.human_id,company,k.permission,k.entity))))
  THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  RETURN QUERY WITH at_now AS MATERIALIZED (SELECT north_star_internal.time_now() AS moment)
  SELECT h.entry_id,h.principal_id,v.work_day,h.started_at,coalesce(h.ended_at,at_now.moment)
    FROM at_now CROSS JOIN platform.time_entry_heads h
    CROSS JOIN LATERAL (SELECT r.* FROM platform.time_entry_revisions r
      WHERE (r.tenant_id,r.environment_id,r.entry_id,r.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision) OFFSET 0) v
    WHERE (h.tenant_id,h.environment_id)=(t,e)
      AND h.principal_id=ANY(people) AND h.state<>'void' AND NOT h.is_day AND v.work_day >= since-3; END $$;

-- 0243's open_item_sends_of, where `records` may be left out for every paper of the companies.
CREATE FUNCTION north_star_internal.open_item_sends_read(entity text,companies uuid[],records uuid[])
RETURNS TABLE (record_id uuid,send_no integer,sent_on text,way text,sent_to text,recorded_by text,recorded_on text,
  withdrawn_reason text,withdrawn_by text,withdrawn_on text,carried_in boolean)
LANGUAGE sql STABLE ROWS 20000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  WITH carried AS MATERIALIZED (SELECT n.record_id FROM north_star_internal.open_items_not_waiting(entity,records) n
      JOIN platform.open_item_carry_ins c ON (c.tenant_id,c.environment_id,c.entity_id,c.record_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,n.record_id)
      WHERE n.why = 'carriedIn' AND c.company_id = ANY(companies)),
  sends AS MATERIALIZED (SELECT s.record_id,s.send_no,s.sent_on::text,s.way,s.sent_to,s.recorded_by_name,
      s.recorded_on || CASE WHEN s.own_day THEN '' ELSE ' (UTC)' END,
      w.reason,w.recorded_by_name AS withdrawn_by,w.recorded_on || CASE WHEN w.own_day THEN '' ELSE ' (UTC)' END
    FROM platform.open_item_sends s LEFT JOIN platform.open_item_send_withdrawals w
      USING (tenant_id,environment_id,entity_id,record_id,send_no)
    WHERE (s.tenant_id,s.environment_id,s.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND s.company_id = ANY(companies) AND (records IS NULL OR s.record_id = ANY(records)))
  SELECT s.*,s.record_id IN (SELECT c.record_id FROM carried c) FROM sends s
  UNION ALL
  SELECT c.record_id,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,true FROM carried c
    WHERE c.record_id NOT IN (SELECT s.record_id FROM sends s)
  ORDER BY 1,2 DESC $$;

CREATE OR REPLACE FUNCTION platform.open_item_sends_of(entity text,companies uuid[],records uuid[])
RETURNS TABLE (record_id uuid,send_no integer,sent_on text,way text,sent_to text,recorded_by text,recorded_on text,
  withdrawn_reason text,withdrawn_by text,withdrawn_on text,carried_in boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.open_item_sends_read(entity,companies,coalesce(records,'{}'::uuid[])) $$;

-- 0300's text with one line more: the same answers, and no longer slower with every request ever decided.
CREATE OR REPLACE FUNCTION north_star_internal.move_approval_worklist(p_bindings jsonb, p_record uuid, p_company uuid, p_release uuid, p_fence bigint)
RETURNS TABLE (
  approval_id uuid, approval_kind text, record_id uuid, record_type text, company_id uuid,
  operation_id text, staged_input jsonb, requested_by uuid,
  approval_status text, decided_by uuid, decision_reason text, target_id uuid,
  viewer_basis text, decided_as text, departures jsonb, approver_label text, deciders jsonb, blocked jsonb,
  requested_by_name text, decided_by_name text, lapsed text, only_to_say boolean, instead jsonb, gave_more boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.approval_id, a.approval_kind, a.record_id, a.record_type, a.legal_entity_id,
         a.operation_id, a.staged_input, a.requested_by,
         a.status, a.decided_by, a.decision_reason, a.target_id,
         viewer.basis, a.decided_as,
         (SELECT d.departures FROM platform.record_move_approval_decisions d
           WHERE (d.tenant_id, d.environment_id, d.approval_id) = (a.tenant_id, a.environment_id, a.approval_id)
             AND a.decided_as = 'sole-owner'
           ORDER BY d.recorded_at DESC, d.decision_id LIMIT 1),
         named.label, CASE WHEN w.wanted THEN can.names END, stuck.blocked,
         (SELECT s.display_name FROM platform.staff_accounts s
           WHERE (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, a.requested_by)),
         (SELECT s.display_name FROM platform.staff_accounts s
           WHERE (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, a.decided_by)),
         void.why, watch.owner AND stuck.blocked IS NOT NULL, other.instead,
         a.status IN ('APPROVED', 'CONSUMED') AND EXISTS (SELECT FROM platform.record_move_approvals o
           WHERE north_star_internal.move_approval_other_step(o, a)
             AND o.status IN ('APPROVED', 'CONSUMED') AND o.decided_by = a.decided_by)
    FROM platform.record_move_approvals AS a
    JOIN jsonb_to_recordset(p_bindings) AS binding(
      operation text, record_type text, permission text, resource text, excluded text[],
      requester_permission text, requester_resource text, requester_excluded text[],
      approver_role text, step integer, steps integer
    ) ON (a.operation_id, a.record_type, a.decider_permission_id, a.decider_resource_id)
       = (binding.operation, binding.record_type, binding.permission, binding.resource)
      -- Each step has its own approver; a design with fewer steps now keeps the last.
      AND binding.step = least(north_star_internal.move_approval_step(a), binding.steps)
    CROSS JOIN LATERAL (SELECT north_star_internal.move_approval_qualifies(
      nullif(current_setting('north_star.principal_id', true), '')::uuid, a, binding.excluded,
      binding.approver_role) AS basis) AS viewer
    CROSS JOIN LATERAL (SELECT CASE WHEN a.status IN ('PENDING', 'APPROVED') AND viewer.basis <> 'selfRefused' THEN
      north_star_internal.move_approval_instead(a, nullif(current_setting('north_star.principal_id', true), '')::uuid,
        binding.excluded, binding.approver_role) END AS instead) AS other
    CROSS JOIN LATERAL (SELECT CASE
      WHEN a.approval_kind <> 'move' OR a.status <> 'APPROVED' OR binding.approver_role IS NULL THEN NULL
      WHEN (a.release_id, a.pointer_fence) IS DISTINCT FROM (p_release, p_fence) THEN 'release'
      WHEN north_star_internal.move_approval_stands(a, binding.excluded, binding.approver_role) THEN NULL
      WHEN a.decided_as = 'sole-owner'
        AND north_star_internal.move_approval_holds(a.decided_by, a.decider_permission_id, a.decider_resource_id,
          a.legal_entity_id, binding.excluded)
        AND ((binding.approver_role <> '@owner' AND EXISTS (SELECT FROM north_star_internal.move_approval_other_people(a.decided_by, a.decider_permission_id,
          a.decider_resource_id, a.legal_entity_id, binding.excluded)))
          OR north_star_internal.move_approval_role_standing(a.decided_by, a.legal_entity_id, binding.approver_role)) THEN 'another'
      WHEN coalesce(north_star_internal.move_approval_qualifies(a.decided_by, a, binding.excluded,
        binding.approver_role), 'selfRefused') <> 'selfRefused' THEN 'step'
      ELSE 'decider' END AS why) AS void
    CROSS JOIN LATERAL (SELECT a.status = 'PENDING' AND binding.approver_role IS NOT NULL AND viewer.basis IS NULL
      AND a.requested_by IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true), '')::uuid
      AND platform.staff_has_role(a.tenant_id, a.environment_id,
        nullif(current_setting('north_star.principal_id', true), '')::uuid, 'staff-owner') AS owner) AS watch
    CROSS JOIN LATERAL (SELECT (a.status = 'PENDING' AND binding.approver_role IS NOT NULL
      AND (p_record IS NOT NULL OR viewer.basis = 'selfRefused' OR watch.owner))
      OR (p_record IS NOT NULL AND void.why IN ('another', 'decider', 'step')) AS wanted) AS w
    LEFT JOIN LATERAL (SELECT 'Owner' AS label WHERE w.wanted AND binding.approver_role = '@owner' UNION ALL SELECT c.label
        FROM north_star_internal.staff_role_catalog(a.tenant_id, a.environment_id) c
       WHERE w.wanted AND c.role_key = binding.approver_role LIMIT 1) AS named ON true
    CROSS JOIN LATERAL (
      SELECT coalesce(jsonb_agg(s.display_name ORDER BY s.display_name, s.principal_id)
               FILTER (WHERE s.principal_id IS NOT NULL AND mine.instead IS NULL), '[]'::jsonb) AS names,
             count(*) = 0 AS nobody
        FROM (SELECT DISTINCT m.principal_id FROM platform.current_policy_memberships m
               WHERE (m.tenant_id, m.environment_id) = (a.tenant_id, a.environment_id) AND m.revoked_at IS NULL) AS p
        LEFT JOIN platform.staff_accounts s
          ON (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, p.principal_id)
        CROSS JOIN LATERAL (SELECT CASE WHEN w.wanted THEN north_star_internal.move_approval_instead(
          a, p.principal_id, binding.excluded, binding.approver_role) END AS instead) AS mine
       WHERE w.wanted AND coalesce(north_star_internal.move_approval_qualifies(p.principal_id, a, binding.excluded,
               binding.approver_role), 'selfRefused') <> 'selfRefused'
         -- Whoever can give it once somebody else gave the other step is not nobody.
         AND (mine.instead IS NULL OR (mine.instead->>'step')::integer <> north_star_internal.move_approval_step(a))) AS can
    CROSS JOIN LATERAL (SELECT CASE WHEN w.wanted AND can.nobody THEN
      north_star_internal.move_approval_blocked(a, binding.approver_role) END AS blocked) AS stuck
   WHERE (a.tenant_id, a.environment_id) = (
           north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     -- Asked first, because it costs nothing: what was decided long ago is not worked out to be left out.
     AND (p_record IS NOT NULL OR a.status IN ('PENDING', 'APPROVED'))
     AND (CASE WHEN p_record IS NULL THEN
           (a.status = 'PENDING' OR (
             a.approval_kind = 'move' AND a.status = 'APPROVED'
             AND (a.release_id, a.pointer_fence) = (p_release, p_fence)
             AND viewer.basis IS DISTINCT FROM 'selfRefused'
             AND NOT north_star_internal.move_approval_stands(a, binding.excluded, binding.approver_role)
           ))
         ELSE a.record_id = p_record AND a.legal_entity_id IS NOT DISTINCT FROM p_company END)
     AND (viewer.basis IS NOT NULL OR (
           p_record IS NOT NULL AND a.requested_by = nullif(current_setting('north_star.principal_id', true), '')::uuid
           AND north_star_internal.move_approval_holds(
             a.requested_by, binding.requester_permission, binding.requester_resource,
             a.legal_entity_id, binding.requester_excluded
           )
         ) OR (
           p_record IS NOT NULL AND a.status <> 'PENDING' AND north_star_internal.move_approval_holds(
             nullif(current_setting('north_star.principal_id', true), '')::uuid,
             a.decider_permission_id, a.decider_resource_id, a.legal_entity_id, binding.excluded)
         ) OR (watch.owner AND stuck.blocked IS NOT NULL))
   ORDER BY a.requested_at, a.approval_id
$$;

-- 0300's worklist and the history of a record, for a company. `zone` NULL: what waits, as the worklist tells
-- this person, and what they asked for themselves. Else what was decided since that day there, by the branches
-- the history has for one record: to whoever may decide it, and to who asked while they still may ask.
CREATE FUNCTION north_star_internal.move_approval_rows(p_bindings jsonb,p_company uuid,p_release uuid,p_fence bigint,p_zone text,p_since date)
RETURNS TABLE (approval_id uuid,record_type text,record_id uuid,operation_id text,step integer,steps integer,
  standing text,mine boolean,can boolean,asked boolean,requested_by_name text,requested_at timestamptz,
  decided_by_name text,decided_at timestamptz,decision_reason text,image_digest text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  WITH me AS MATERIALIZED (SELECT nullif(current_setting('north_star.principal_id',true),'')::uuid AS id),
  bound AS MATERIALIZED (SELECT b.*,
      north_star_internal.move_approval_holds(me.id,b.permission,b.resource,p_company,b.excluded) AS decides,
      north_star_internal.move_approval_holds(me.id,b.requester_permission,b.requester_resource,p_company,b.requester_excluded) AS asks
    FROM me CROSS JOIN jsonb_to_recordset(p_bindings) AS b(
      operation text,record_type text,permission text,resource text,excluded text[],
      requester_permission text,requester_resource text,requester_excluded text[],
      approver_role text,step integer,steps integer)),
  waiting AS MATERIALIZED (SELECT w.approval_id,w.lapsed,
      coalesce(w.viewer_basis <> 'selfRefused' AND w.instead IS NULL,false) AS mine,
      -- Whoever had a part in another step may still say no to this one.
      coalesce(w.viewer_basis <> 'selfRefused' AND (w.instead IS NULL OR w.approval_status = 'PENDING'),false) AS can
    FROM north_star_internal.move_approval_worklist(
      CASE WHEN p_zone IS NULL THEN p_bindings ELSE '[]'::jsonb END,NULL,NULL,p_release,p_fence) w),
  -- Which ones, before anything is worked out for each: a long history costs a look at its day alone.
  few AS MATERIALIZED (SELECT w.approval_id FROM waiting w
    UNION SELECT a.approval_id FROM me CROSS JOIN platform.record_move_approvals a
      WHERE (a.tenant_id,a.environment_id)
          = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND a.legal_entity_id = p_company
        AND CASE WHEN p_zone IS NULL THEN a.status = 'PENDING' AND a.requested_by = me.id
          ELSE a.status <> 'PENDING' AND a.decided_at >= (p_since::timestamp AT TIME ZONE p_zone) END),
  found AS MATERIALIZED (SELECT a.approval_id,b.approver_role,b.excluded,b.step AS at_step,w.lapsed,
      coalesce(w.mine,false) AS mine,coalesce(w.can,false) AS can,a.requested_by = me.id AS asked
    FROM me CROSS JOIN few JOIN platform.record_move_approvals a ON (a.tenant_id,a.environment_id,a.approval_id)
      = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),few.approval_id)
    JOIN bound b ON (a.operation_id,a.record_type,a.decider_permission_id,a.decider_resource_id)
        = (b.operation,b.record_type,b.permission,b.resource)
      AND b.step = least(north_star_internal.move_approval_step(a),b.steps)
    LEFT JOIN waiting w ON w.approval_id = a.approval_id
    WHERE a.legal_entity_id = p_company
      AND (w.approval_id IS NOT NULL OR (a.requested_by = me.id AND b.asks) OR (a.status <> 'PENDING' AND b.decides)))
  SELECT a.approval_id,a.record_type,a.record_id,a.operation_id,
      CASE WHEN a.staged_input ? 'approvalStep' THEN f.at_step END,
      CASE WHEN a.staged_input ? 'approvalStep' THEN (a.staged_input#>>'{approvalStep,of}')::integer END,
      CASE WHEN f.lapsed IS NOT NULL OR (a.status = 'APPROVED' AND a.approval_kind = 'move' AND f.approver_role IS NOT NULL
        AND ((a.release_id,a.pointer_fence) IS DISTINCT FROM (p_release,p_fence)
          OR NOT north_star_internal.move_approval_stands(a,f.excluded,f.approver_role))) THEN 'LAPSED' ELSE a.status END,
      f.mine,f.can,f.asked,
      (SELECT s.display_name FROM platform.staff_accounts s
        WHERE (s.tenant_id,s.environment_id,s.principal_id) = (a.tenant_id,a.environment_id,a.requested_by)),
      a.requested_at,
      (SELECT s.display_name FROM platform.staff_accounts s
        WHERE (s.tenant_id,s.environment_id,s.principal_id) = (a.tenant_id,a.environment_id,a.decided_by)),
      a.decided_at,a.decision_reason,a.image_digest
    FROM found f JOIN platform.record_move_approvals a ON (a.tenant_id,a.environment_id,a.approval_id)
      = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),f.approval_id) $$;

-- Whether this person decides, or asks for, any of these in the company: whoever does neither is told nothing.
CREATE FUNCTION north_star_internal.move_approval_told(p_bindings jsonb,p_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  SELECT EXISTS (SELECT FROM jsonb_to_recordset(p_bindings) AS b(permission text,resource text,excluded text[],
      requester_permission text,requester_resource text,requester_excluded text[],approver_role text)
    CROSS JOIN (SELECT nullif(current_setting('north_star.principal_id',true),'')::uuid AS id) me
    WHERE north_star_internal.move_approval_named(me.id,b.permission,b.resource,p_company,b.excluded,b.approver_role)
      OR north_star_internal.move_approval_holds(me.id,b.requester_permission,b.requester_resource,p_company,b.requester_excluded)) $$;

REVOKE ALL ON FUNCTION north_star_internal.time_entries_read(uuid,text,text,uuid,uuid[],date) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.time_spans_of(jsonb,uuid,uuid[],date) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_sends_read(text,uuid[],uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_rows(jsonb,uuid,uuid,bigint,text,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.time_entries_read(uuid,text,text,uuid,uuid[],date) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.time_spans_of(jsonb,uuid,uuid[],date) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.open_item_sends_read(text,uuid[],uuid[]) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_rows(jsonb,uuid,uuid,bigint,text,date) TO north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_told(jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_told(jsonb,uuid) TO north_star_module_runtime;

-- 0070's worklist of the automations, for a list: the same function decides who is told of a waiting plan and
-- may answer it; here it only gets its automation, its action, its record and its moment, and no typed value.
CREATE FUNCTION north_star_internal.workflow_approval_rows(p_company uuid)
RETURNS TABLE (run_id uuid,cursor integer,workflow_id text,operation_id text,record_id uuid,since timestamptz,version text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  SELECT w.run_id,w.cursor,r.workflow_id,plan.value#>>'{request,operationId}',
      CASE WHEN plan.value#>>'{request,input,recordId}' ~ '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
        THEN (plan.value#>>'{request,input,recordId}')::uuid END,
      r.created_at,w.cursor || ':' || w.fence || ':' || w.plan_digest
    FROM platform.workflow_approval_worklist() w
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)
      = (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),w.run_id)
    CROSS JOIN LATERAL (SELECT convert_from(w.plan,'UTF8')::jsonb AS value) plan
    WHERE w.company_id = p_company $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_approval_rows(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.workflow_approval_rows(uuid) TO north_star_module_runtime;

-- What this person answered to a plan themselves: said when an answer was lost, so that nobody answers twice.
CREATE FUNCTION north_star_internal.workflow_plan_answered(p_run uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off AS $$
  SELECT a.status FROM platform.workflow_pending_approvals a
    WHERE (a.tenant_id,a.environment_id,a.run_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),p_run)
      AND a.decided_by = nullif(current_setting('north_star.principal_id',true),'')::uuid AND a.status IN ('APPROVED','DECLINED')
    ORDER BY a.decided_at DESC NULLS LAST LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_plan_answered(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.workflow_plan_answered(uuid) TO north_star_module_runtime;
