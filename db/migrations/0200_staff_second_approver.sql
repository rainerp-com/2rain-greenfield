-- OWNER-SEAT-2 (ADR-0081 amendment 2026-12-19; owner ruling delegated to the
-- orchestrator). The owner may NAME a second full approver for their company:
-- a signed-in (active) person of the same tenant and environment, appointed
-- or removed by the owner with a fresh passkey decision of kind `approver`.
-- It reuses OWNER-SEAT-1's `reviewer` authority, terms reader and consume
-- step. The consume writes a release approver eligibility event whose id is
-- the decision's proof (the audit row for appoint and remove, beside the
-- proof itself); `staff_design_review_only` (0192) marks only `reviewer`
-- proofs, so an `approver` eligibility is full: platform releases, upgrades
-- to a new platform release, designs and workflow retry. The maker check
-- (0092 staff_release_target, fed by 0163 staff_release_terms) is unchanged:
-- nobody approves a change they made or a replayed patch they authored, and
-- an AI draft's maker is its requester.

CREATE OR REPLACE FUNCTION north_star_internal.staff_reviewer_authority(t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF kind NOT IN ('reviewer','approver') OR answer NOT IN ('appoint','remove') OR cardinality(ids)<>1 OR p=ids[1]
    OR company IS NOT NULL THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('northstar.release-approval-authority:'||t::text,0));
  PERFORM 1 FROM platform.current_policy_epochs WHERE tenant_id=t AND environment_id=e FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=p)
    OR platform.is_ai_employee(t,e,p) THEN RETURN false; END IF;
  RETURN platform.staff_has_role(t,e,p,'staff-owner'); END $$;

-- `reviewer` terms are unchanged. `approver`: appoint is offered unless the
-- person already holds full eligibility (a design reviewer may be raised to
-- a full approver); remove is offered while they hold any.
CREATE OR REPLACE FUNCTION north_star_internal.staff_reviewer_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE staff_name text; current_eligible boolean; BEGIN
  IF target=p THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  SELECT display_name INTO staff_name FROM platform.staff_accounts
    WHERE (tenant_id,environment_id,principal_id)=(t,e,target) AND (status='active' OR outcome='remove');
  IF NOT FOUND OR platform.is_ai_employee(t,e,target)
    OR EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=target)
    THEN RETURN NULL; END IF;
  current_eligible := coalesce((SELECT eligible FROM platform.release_approver_eligibility_events
    WHERE tenant_id=t AND principal_id=target ORDER BY policy_version DESC LIMIT 1),false);
  IF kind='approver' THEN
    IF (outcome='appoint' AND current_eligible AND NOT north_star_internal.staff_design_review_only(t,target))
      OR (outcome='remove' AND NOT current_eligible) THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('staff',target,'name',staff_name,'approver',outcome='appoint',
      'unlocks','approve a platform release, an upgrade to a new platform release, a customization (design) or a workflow retry or cancel, each only when another person made it: never a change they drafted, asked an AI to draft, or authored a patch of');
  END IF;
  IF current_eligible = (outcome='appoint') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('staff',target,'name',staff_name,'reviewer',outcome='appoint',
    'unlocks','approve a customization (design) another person drafted; never a platform release, never an upgrade to a new platform release, never a workflow retry or cancel'); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_consume_reviewer(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE subject uuid:=proof.target_ids[1]; BEGIN
  IF proof.outcome NOT IN ('appoint','remove') OR subject=proof.principal_id
    OR proof.decision_kind NOT IN ('reviewer','approver')
    OR (facts#>>'{targets,0,staff}')::uuid IS DISTINCT FROM subject
    OR (facts#>>ARRAY['targets','0',proof.decision_kind])::boolean IS DISTINCT FROM (proof.outcome='appoint')
    THEN RAISE EXCEPTION 'decision target unavailable'; END IF;
  -- The event's id is the proof's: staff_design_review_only reads it back.
  PERFORM platform.set_release_approver_eligibility(proof.tenant_id,subject,proof.outcome='appoint',
    proof.principal_id,proof.proof_id);
  RETURN 'complete'; END $$;

INSERT INTO platform.staff_decision_kinds
  (kind,outcomes,company_mode,max_targets,authority_function,label,display_order,terms_reader,consume_function)
VALUES ('approver','{appoint,remove}','none',1,'staff_reviewer_authority','Name second approver',7,
  'staff_reviewer_target','staff_consume_reviewer');
