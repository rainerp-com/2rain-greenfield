-- SIGNIN-YES-1 (X42 S1): a person's yes, or no, inside a workflow is a passkey
-- decision bound to the exact step shown, used once, and asked again when the
-- step runs. Nothing here is on: the table below is empty, no migration, starter
-- or release writes it, and while it is empty the kind refuses everything. No
-- login gets a new right, and workflow_decide_approval stays revoked (0207).

-- The one switch. Only the installer's own login can write it, naming the ruling.
CREATE TABLE north_star_internal.staff_workflow_decision_openings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ruling text NOT NULL CHECK (length(btrim(ruling)) BETWEEN 1 AND 500),
  PRIMARY KEY (tenant_id,environment_id)
);
ALTER TABLE north_star_internal.staff_workflow_decision_openings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON north_star_internal.staff_workflow_decision_openings FROM PUBLIC,north_star_runtime,
  north_star_workflow_worker,north_star_identity,north_star_activation_verifier;

CREATE FUNCTION north_star_internal.workflow_release_projection(t uuid,e uuid,release uuid,family text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb
    FROM platform.tenant_release_projection_links link
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
   WHERE (link.tenant_id,link.environment_id,link.release_id,link.projection_family_id)
     =(t,e,release,'northstar.compiler:projection-family.'||family)
$$;

-- May this person decide this exact step now? Asked at review, issue and
-- consumption beside the worklist, and again inside the step's own transaction.
-- Whoever may not read the record may not approve a change to it (BATCH-250A).
CREATE FUNCTION north_star_internal.staff_workflow_decider_holds(t uuid,e uuid,p uuid,release uuid,operation_id text,inputs jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE operation jsonb; target jsonb; package jsonb; read_permission text; scope record; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_workflow_decision_openings o WHERE (o.tenant_id,o.environment_id)=(t,e))
    OR north_star_internal.is_not_a_person(t,e,p) OR north_star_internal.staff_design_review_only(t,p)
    OR NOT EXISTS (SELECT FROM platform.staff_accounts a
      WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,p) AND a.status='active')
    OR (SELECT v.eligible FROM platform.release_approver_eligibility_events v WHERE v.tenant_id=t AND v.principal_id=p
      ORDER BY v.policy_version DESC LIMIT 1) IS DISTINCT FROM true
    THEN RETURN false; END IF;
  SELECT o INTO operation FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,release,'operation-catalog')->'operations') o
    WHERE o->>'operationId'=operation_id AND o->>'lifecycle'='active' AND o->>'tier'='o0';
  SELECT x INTO target FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,release,'storage-target')->'entities') x
    WHERE x->>'entityId'=operation#>>'{effect,entity,targetId}';
  SELECT convert_from(v.desired_state,'UTF8')::jsonb INTO package FROM platform.tenant_releases r
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,release);
  IF operation IS NULL OR target IS NULL OR package IS NULL THEN RETURN false; END IF;
  SELECT * INTO scope FROM platform.workflow_approval_target_scope(t,e,target,operation#>>'{effect,kind}',inputs);
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT q#>>'{permission,targetId}' INTO read_permission FROM jsonb_array_elements(package->'queries') q
    WHERE q->>'queryId'=operation->>'readBackQueryId';
  IF read_permission IS NULL THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p)
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
        AND g.permission_id='northstar.runtime:permission.semantic-operation-boundary'
        AND g.resource_id='northstar.runtime:gateway.semantic-operation')
    AND NOT EXISTS (SELECT FROM (VALUES (operation->>'permissionId',true),(read_permission,false)) needed(id,acts)
      WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        JOIN jsonb_array_elements(package->'permissions') permission
          ON permission->>'permissionId'=needed.id AND permission->>'lifecycle'='active'
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p)
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company_id)
          AND g.permission_id=needed.id AND g.resource_id=permission#>>'{resource,targetId}'
          AND NOT (needed.acts AND coalesce(operation->'excludedRoleKeys' ? r.role_key,false)))); END $$;

-- The step a run waits on, as the person sees it and signs it. The worklist
-- proves the plan against its journal, source, release and definition.
CREATE FUNCTION north_star_internal.staff_workflow_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE caller text := coalesce(current_setting('north_star.principal_id',true),''); waiting record; plan jsonb; facts jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_workflow_decision_openings o WHERE (o.tenant_id,o.environment_id)=(t,e))
    THEN RETURN NULL; END IF;
  PERFORM 1 FROM platform.workflow_runs WHERE tenant_id=t AND environment_id=e AND run_id=target FOR UPDATE;
  PERFORM set_config('north_star.principal_id',p::text,true);
  SELECT * INTO waiting FROM platform.workflow_approval_worklist(target) w ORDER BY w.cursor LIMIT 1;
  PERFORM set_config('north_star.principal_id',caller,true);
  IF waiting.run_id IS NULL THEN RETURN NULL; END IF;
  plan := convert_from(waiting.plan,'UTF8')::jsonb;
  IF plan->>'companyId' IS DISTINCT FROM company::text OR NOT north_star_internal.staff_workflow_decider_holds(
      t,e,p,(plan->>'releaseId')::uuid,plan#>>'{request,operationId}',plan#>'{request,input}') THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('label',plan#>>'{request,summary}','action',
      CASE operation#>>'{effect,kind}' WHEN 'createRecordEffect' THEN 'Create ' WHEN 'updateRecordEffect' THEN 'Change '
        WHEN 'archiveRecordEffect' THEN 'Archive ' WHEN 'restoreRecordEffect' THEN 'Restore ' ELSE 'Move ' END
        ||coalesce((SELECT x->>'label' FROM jsonb_array_elements(package->'entities') x
          WHERE x->>'entityId'=operation#>>'{effect,entity,targetId}'),operation->>'operationId'),
      'figures',(SELECT coalesce(jsonb_agg(jsonb_build_object('label',coalesce(f->>'label',v.key),'value',v.value)
          ORDER BY (f->>'orderKey')::numeric,v.key),'[]'::jsonb)
        FROM jsonb_each(CASE WHEN jsonb_typeof(plan#>'{request,input,values}')='object' THEN plan#>'{request,input,values}' ELSE '{}' END) v
        LEFT JOIN jsonb_array_elements(package->'fields') f ON f->>'fieldId'=v.key),
      'operation',plan#>>'{request,operationId}','input',plan#>'{request,input}','workflow',run.workflow_id,'run',run.run_id,
      'instance',run.instance_id,'occurrence',source.event_id,'record',source.trigger_record_id,'cursor',waiting.cursor,
      'company',company,'release',run.release_id,'root',run.release_root,'pointer',run.pointer_id,
      'fence',run.execution_fence::text,'planDigest',waiting.plan_digest)
    INTO facts
    FROM platform.workflow_runs run JOIN platform.workflow_instances source USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.tenant_releases release USING (tenant_id,environment_id,release_id)
    JOIN platform.app_package_revisions revision ON (revision.tenant_id,revision.revision_id)=(release.tenant_id,release.app_package_revision_id)
    CROSS JOIN LATERAL (SELECT convert_from(revision.desired_state,'UTF8')::jsonb AS package) body
    CROSS JOIN LATERAL (SELECT o AS operation FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,run.release_id,'operation-catalog')->'operations') o
      WHERE o->>'operationId'=plan#>>'{request,operationId}') step
    WHERE (run.tenant_id,run.environment_id,run.run_id)=(t,e,target);
  RETURN facts; END $$;

-- The old door, opened only from here and only for a consumed proof.
CREATE FUNCTION north_star_internal.staff_consume_workflow(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE step jsonb := facts#>'{targets,0}'; BEGIN
  IF proof.outcome IS NULL OR proof.outcome NOT IN ('approve','decline') THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  PERFORM set_config('north_star.principal_id',proof.principal_id::text,true);
  IF NOT platform.workflow_decide_approval((step->>'run')::uuid,(step->>'cursor')::integer,(step->>'fence')::bigint,
      step->>'planDigest',CASE proof.outcome WHEN 'approve' THEN 'APPROVED' ELSE 'DECLINED' END)
    THEN RAISE EXCEPTION 'reviewed workflow step is unavailable'; END IF;
  RETURN 'complete'; END $$;

CREATE FUNCTION north_star_internal.staff_workflow_choices(t uuid,e uuid)
RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.run_id,i.legal_entity_id,r.created_at FROM north_star_internal.staff_workflow_decision_openings o
    JOIN platform.workflow_runs r USING (tenant_id,environment_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.workflow_pending_approvals a ON (a.tenant_id,a.environment_id,a.run_id,a.fence)
      =(r.tenant_id,r.environment_id,r.run_id,r.execution_fence) AND a.status='PENDING'
   WHERE (o.tenant_id,o.environment_id)=(t,e) AND r.status='WAITING'
   ORDER BY r.created_at DESC,r.run_id LIMIT 64
$$;

INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,max_targets,authority_function,label,display_order,
  terms_reader,consume_function,choices_reader)
VALUES ('workflow','{approve,decline}','required',1,'staff_platform_approver_authority','Decide a workflow step',8,
  'staff_workflow_target','staff_consume_workflow','staff_workflow_choices');

-- In a signed-in store a decided step names the proof consumed in the same
-- transaction, whoever writes it, and is never decided again.
ALTER TABLE platform.workflow_pending_approvals ADD COLUMN staff_proof_id uuid UNIQUE REFERENCES platform.staff_decision_proofs;
CREATE FUNCTION north_star_internal.staff_bind_workflow_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  NEW.staff_proof_id := NULL;
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.status<>'PENDING' OR (NEW.tenant_id,NEW.environment_id,NEW.run_id,NEW.cursor,NEW.fence,NEW.plan,NEW.plan_digest)
      IS DISTINCT FROM (OLD.tenant_id,OLD.environment_id,OLD.run_id,OLD.cursor,OLD.fence,OLD.plan,OLD.plan_digest))
    THEN RAISE EXCEPTION 'a decided workflow step never changes'; END IF;
  IF NEW.status IN ('PENDING','STALE') AND NEW.decided_by IS NULL THEN RETURN NEW; END IF;
  SELECT proof.proof_id INTO NEW.staff_proof_id FROM platform.staff_decision_proofs proof
    JOIN platform.staff_decision_receipts receipt USING (tenant_id,environment_id,proof_id)
    CROSS JOIN LATERAL jsonb_array_elements(proof.terms->'targets') item
   WHERE (proof.tenant_id,proof.environment_id)=(NEW.tenant_id,NEW.environment_id) AND proof.decision_kind='workflow'
     AND receipt.xmin=pg_current_xact_id()::xid AND receipt.refusal IS NULL AND receipt.request_id=NEW.decision_request_id
     AND proof.principal_id=NEW.decided_by
     AND NEW.status=CASE proof.outcome WHEN 'approve' THEN 'APPROVED' WHEN 'decline' THEN 'DECLINED' END
     AND proof.company_id::text=convert_from(NEW.plan,'UTF8')::jsonb->>'companyId'
     AND (item->>'run',item->>'cursor',item->>'fence',item->>'planDigest')
       =(NEW.run_id::text,NEW.cursor::text,NEW.fence::text,NEW.plan_digest);
  IF NEW.staff_proof_id IS NULL THEN RAISE EXCEPTION 'workflow decision requires its current staff proof'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER zz_staff_bind_workflow_decision BEFORE INSERT OR UPDATE ON platform.workflow_pending_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_bind_workflow_decision();

-- Does the step about to run still stand on a person's yes? Once a run has asked
-- about an operation, that operation runs only on a signed approval of these
-- exact figures, at the live fence, that no earlier step used, from a person who
-- may still decide it. A run that never asked keeps the unattended rules.
CREATE FUNCTION north_star_internal.staff_workflow_step_stands(t uuid,e uuid,run uuid,release uuid,fence bigint,effect uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH step AS (
    SELECT x.cursor,convert_from(j.canonical_bytes,'UTF8')::jsonb AS call FROM platform.workflow_effect_outbox x
      JOIN platform.workflow_journal j ON (j.tenant_id,j.environment_id,j.run_id,j.cursor,j.journal_id)
        =(x.tenant_id,x.environment_id,x.run_id,x.cursor,x.request_journal_id) AND j.kind='REQUEST'
     WHERE (x.tenant_id,x.environment_id,x.run_id,x.idempotency_key)=(t,e,run,effect)
  ), asked AS (
    SELECT a.*,convert_from(a.plan,'UTF8')::jsonb AS body FROM platform.workflow_pending_approvals a CROSS JOIN step
     WHERE (a.tenant_id,a.environment_id,a.run_id)=(t,e,run) AND a.cursor<step.cursor
       AND convert_from(a.plan,'UTF8')::jsonb#>>'{request,operationId}'=step.call->>'id'
  )
  SELECT EXISTS (SELECT FROM step) AND (NOT EXISTS (SELECT FROM asked) OR EXISTS (
    SELECT FROM asked CROSS JOIN step
      JOIN platform.staff_decision_proofs proof ON (proof.tenant_id,proof.environment_id,proof.proof_id,proof.principal_id)
        =(asked.tenant_id,asked.environment_id,asked.staff_proof_id,asked.decided_by)
     WHERE asked.status='APPROVED' AND asked.fence=staff_workflow_step_stands.fence
       AND proof.decision_kind='workflow' AND proof.outcome='approve' AND proof.company_id::text=asked.body->>'companyId'
       AND asked.body#>'{request,input}'=step.call->'input'
       AND NOT EXISTS (SELECT FROM platform.workflow_journal used WHERE (used.tenant_id,used.environment_id,used.run_id)=(t,e,run)
         AND used.kind='REQUEST' AND used.cursor>asked.cursor AND used.cursor<step.cursor
         AND convert_from(used.canonical_bytes,'UTF8')::jsonb-'kind'=step.call-'kind')
       AND north_star_internal.staff_workflow_decider_holds(t,e,proof.principal_id,release,step.call->>'id',step.call->'input')))
$$;

-- 0054's text, and in a signed-in store the question above. It is the last thing
-- asked before the write, in the write's transaction, under the policy lock.
CREATE OR REPLACE FUNCTION platform.workflow_lock_runnable_effect(
  requested_run uuid, requested_pointer uuid, requested_release uuid,
  requested_fence bigint, requested_effect uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$ BEGIN
  PERFORM 1
    FROM platform.workflow_runs AS r
    JOIN platform.workflow_effect_outbox AS e USING (tenant_id, environment_id, run_id)
    JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.initial_fence)
    JOIN platform.workflow_activation_watermarks AS active
      ON (active.tenant_id, active.environment_id, active.pointer_id, active.fence, active.release_id, active.release_root) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.execution_fence, r.release_id, r.release_root)
   WHERE r.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND r.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND d.automation_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND r.run_id = requested_run AND r.pointer_id = requested_pointer AND r.release_id = requested_release
     AND r.execution_fence = requested_fence AND r.status = 'RUNNABLE'
     AND (r.execution_fence = r.initial_fence OR EXISTS (
       SELECT 1 FROM platform.workflow_retry_decisions AS retry
        WHERE (retry.tenant_id, retry.environment_id, retry.run_id, retry.fence) =
              (r.tenant_id, r.environment_id, r.run_id, r.execution_fence)
     ))
     AND e.idempotency_key = requested_effect
     AND w.verified_approval_binding AND active.verified_approval_binding
     AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
     AND active.definition_bindings->d.workflow_id->>'digest' = w.definition_bindings->d.workflow_id->>'digest'
   FOR UPDATE OF r;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    AND NOT north_star_internal.staff_workflow_step_stands(nullif(current_setting('north_star.tenant_id',true),'')::uuid,
      nullif(current_setting('north_star.environment_id',true),'')::uuid,requested_run,requested_release,requested_fence,requested_effect)
    THEN RAISE EXCEPTION 'workflow approval no longer stands' USING ERRCODE='PZ002'; END IF;
  RETURN true; END
$$;

REVOKE ALL ON FUNCTION north_star_internal.workflow_release_projection(uuid,uuid,uuid,text),
  north_star_internal.staff_workflow_decider_holds(uuid,uuid,uuid,uuid,text,jsonb),
  north_star_internal.staff_workflow_target(uuid,uuid,uuid,uuid,text,text,uuid),
  north_star_internal.staff_consume_workflow(platform.staff_decision_proofs,jsonb),
  north_star_internal.staff_workflow_choices(uuid,uuid),north_star_internal.staff_bind_workflow_decision(),
  north_star_internal.staff_workflow_step_stands(uuid,uuid,uuid,uuid,bigint,uuid) FROM PUBLIC;
