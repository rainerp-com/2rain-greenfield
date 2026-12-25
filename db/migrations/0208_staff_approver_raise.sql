-- OWNER-SEAT-3 (ADR-0081 amendment 2026-12-19, second entry). Four repairs to
-- OWNER-SEAT-2's `approver` decision, no new grant:
-- 1. Raising a design reviewer to full approver takes effect. Its consume
--    writes an eligibility event equal to the current one (eligible stays
--    true), which the approver policy trigger (0005) refused, so the decision
--    rolled back while the owner saw "Confirmed". The trigger now admits
--    exactly one same-value event: eligible=true over a design-review-only
--    eligibility, whose authority is this tenant's `approver appoint` proof
--    naming that person. Every other unchanged event is still refused. The
--    raise is its own event (its id is the proof's) and bumps the approver
--    policy version like any other. Lowering a full approver to design
--    reviewer stays refused before signing (`reviewer appoint` is not offered
--    while they are eligible: remove first).
-- 2. A `reviewer`/`approver` decision the verifier refuses is recorded as a
--    terminal receipt (`not-applied`, with the reason) instead of rolling back
--    and retrying until it expires; the decisions screen shows it.
-- 3. The `approver` kind lists the people who may be appointed (choices),
--    by name and Staff ID, searchable and paged, after every pending decision.
-- 4. The terms say the whole truth in plain words (scope, what it unlocks,
--    voided approvals, the all-companies role releases, upgrades and designs
--    need, what a one-company role still allows, when a removal applies).

CREATE FUNCTION north_star_internal.staff_approver_raise(t uuid,p uuid,authority uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.staff_design_review_only(t,p) AND EXISTS (
    SELECT FROM platform.staff_decision_proofs proof
     WHERE proof.proof_id=authority AND proof.tenant_id=t AND proof.decision_kind='approver'
       AND proof.outcome='appoint' AND proof.target_ids=ARRAY[p])
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_approver_raise(uuid,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION platform.assign_release_approver_policy_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$ DECLARE prior_eligibility boolean; next_version bigint; BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      'northstar.release-approval-authority:' || NEW.tenant_id::text,
      0
    )
  );
  SELECT epoch.approver_policy_version + 1
    INTO next_version
    FROM platform.release_activation_authority_epochs AS epoch
   WHERE epoch.tenant_id = NEW.tenant_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'release activation authority epoch is unavailable'
      USING ERRCODE = 'foreign_key_violation'; END IF;
  SELECT event.eligible
    INTO prior_eligibility
    FROM platform.release_approver_eligibility_events AS event
   WHERE event.tenant_id = NEW.tenant_id
     AND event.principal_id = NEW.principal_id
   ORDER BY event.policy_version DESC
   LIMIT 1;
  -- OWNER-SEAT-3: the one same-value event is the raise of a design reviewer
  -- to full approver by the owner's `approver appoint` decision.
  IF FOUND AND prior_eligibility IS NOT DISTINCT FROM NEW.eligible
     AND NOT (NEW.eligible AND north_star_internal.staff_approver_raise(
       NEW.tenant_id, NEW.principal_id, NEW.authority_event_id)) THEN
    RAISE EXCEPTION 'release approver eligibility event must change current eligibility'
      USING ERRCODE = 'check_violation'; END IF;
  NEW.policy_version := next_version;
  UPDATE platform.release_activation_authority_epochs
     SET approver_policy_version = next_version
   WHERE tenant_id = NEW.tenant_id;
  RETURN NEW; END $$;

-- Plain-language facts both owner-seat kinds state on the terms screen.
-- Review fix M1: the all-companies role is what release, upgrade and design
-- approvals need; a staff role for one company still lets a full approver sign
-- that company's workflow retry or cancel (company-scoped decisions accept a
-- membership of that company, 0156) and decide its workflow approval steps.
-- A removal states only what it does (no role sentence).
CREATE FUNCTION north_star_internal.staff_approver_scope_terms(t uuid,e uuid,target uuid,kind text,outcome text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object(
    'counts','This counts in every company and every environment (for example test and live) of this account, not only the one you are signed in to.',
    'voids','Naming or removing any approver or design reviewer voids every approval that is stored but not yet live, in every company and environment of this account; those changes must be approved again.')
  || CASE WHEN outcome<>'appoint' THEN '{}'::jsonb ELSE jsonb_build_object('needs',
    CASE WHEN kind='approver' THEN 'They approve releases, upgrades and designs' ELSE 'They approve designs' END
    || ' only while they hold a staff role for all companies; '
    || CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles role
        USING(tenant_id,environment_id,role_id) WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,target)
        AND m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND role.revoked_at IS NULL)
      THEN 'they hold one now.'
      ELSE 'they hold none now, so they cannot approve '
        || CASE WHEN kind='approver' THEN 'those' ELSE 'designs' END || ' until you give them one.' END
    || CASE WHEN kind='approver' THEN ' With a staff role for one company only, they can still retry or cancel that company''s workflows and decide its workflow approval steps (when they also hold that step''s permission).' ELSE '' END) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_approver_scope_terms(uuid,uuid,uuid,text,text) FROM PUBLIC;

-- Review fix M2: a removal takes effect when the staff worker applies it.
CREATE FUNCTION north_star_internal.staff_approver_removal_terms()
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT 'Removal takes effect when the staff worker next applies decisions (every 30 seconds by default), not at the moment you confirm; until then they can still approve. From then on they approve nothing that needs this standing, and approvals they stored that are not yet live can no longer go live. If the removal cannot be applied, Find receipt says why.'::text
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_approver_removal_terms() FROM PUBLIC;

-- Terms of both kinds. `approver appoint` is offered to anyone not already a
-- full approver (a design reviewer is raised); `remove` while they hold any
-- eligibility. `reviewer` is offered only to someone not eligible at all: a
-- full approver is never lowered (remove first). The label is the choices
-- list's line: the name, the Staff ID the owner saw when inviting them (two
-- people may share a name, review fix 5) and what they are now.
CREATE OR REPLACE FUNCTION north_star_internal.staff_reviewer_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE staff_name text; current_eligible boolean; design_only boolean; standing text; BEGIN
  IF target=p THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  SELECT display_name INTO staff_name FROM platform.staff_accounts
    WHERE (tenant_id,environment_id,principal_id)=(t,e,target) AND (status='active' OR outcome='remove');
  IF NOT FOUND OR platform.is_ai_employee(t,e,target)
    OR EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=target)
    THEN RETURN NULL; END IF;
  current_eligible := coalesce((SELECT eligible FROM platform.release_approver_eligibility_events
    WHERE tenant_id=t AND principal_id=target ORDER BY policy_version DESC LIMIT 1),false);
  design_only := current_eligible AND north_star_internal.staff_design_review_only(t,target);
  standing := CASE WHEN NOT current_eligible THEN 'no approval role'
    WHEN design_only THEN 'design reviewer' ELSE 'full approver' END;
  IF kind='approver' THEN
    IF (outcome='appoint' AND current_eligible AND NOT design_only)
      OR (outcome='remove' AND NOT current_eligible) THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('staff',target,'name',staff_name,'staffId',target,'now',standing,
      'label',left(staff_name,80)||' · Staff ID '||target||' · now '||standing,
      'approver',outcome='appoint',
      'unlocks',CASE WHEN outcome='appoint' THEN 'approve a platform release, an upgrade to a new platform release, a customization (design), a workflow approval step (when they also hold that step''s permission) and a workflow retry or cancel, each only when another person made it: never a change they drafted, asked an AI to draft, or authored a patch of'
        ELSE north_star_internal.staff_approver_removal_terms() END)
      || north_star_internal.staff_approver_scope_terms(t,e,target,kind,outcome); END IF;
  IF current_eligible = (outcome='appoint') THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('staff',target,'name',staff_name,'reviewer',outcome='appoint',
    'unlocks',CASE WHEN outcome='appoint' THEN 'approve a customization (design) another person drafted; never a platform release, never an upgrade to a new platform release, never a workflow retry or cancel'
      ELSE north_star_internal.staff_approver_removal_terms() END)
    || north_star_internal.staff_approver_scope_terms(t,e,target,kind,outcome); END $$;

-- The people the owner may name: active staff of this tenant and environment
-- who are not an automation, an AI employee or already a full approver; the
-- terms reader also drops the owner (separate approver). Review fix 4: people
-- are listed by name after every pending decision (an ordering key older than
-- any real one) and never take a pending decision's place in the list
-- (staff_review_choices below). The identity server pages them (at most 52
-- here, 50 shown, so it can say when more match) and searches them by name
-- through two transaction settings it sets itself; they only narrow the list,
-- every listed person is still checked by the terms reader.
CREATE FUNCTION north_star_internal.staff_approver_choices(t uuid,e uuid)
RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH people AS (
    SELECT a.principal_id,a.display_name FROM platform.staff_accounts a
     WHERE a.tenant_id=t AND a.environment_id=e AND a.status='active'
       AND NOT platform.is_ai_employee(t,e,a.principal_id)
       AND NOT EXISTS (SELECT FROM platform.workflow_definitions w WHERE w.tenant_id=t AND w.automation_principal_id=a.principal_id)
       AND NOT (coalesce((SELECT v.eligible FROM platform.release_approver_eligibility_events v
             WHERE v.tenant_id=t AND v.principal_id=a.principal_id ORDER BY v.policy_version DESC LIMIT 1),false)
           AND NOT north_star_internal.staff_design_review_only(t,a.principal_id))
       AND strpos(lower(a.display_name),lower(coalesce(current_setting('north_star.staff_people_search',true),'')))>0
       AND (nullif(current_setting('north_star.staff_people_after',true),'') IS NULL
         OR (a.display_name,a.principal_id) > (SELECT b.display_name,b.principal_id FROM platform.staff_accounts b
              WHERE (b.tenant_id,b.environment_id)=(t,e)
                AND b.principal_id=nullif(current_setting('north_star.staff_people_after',true),'')::uuid)))
  SELECT principal_id,NULL::uuid,
         timestamptz 'epoch'-(row_number() OVER (ORDER BY display_name,principal_id))*interval '1 second'
    FROM people ORDER BY display_name,principal_id LIMIT 52
$$;
REVOKE ALL ON FUNCTION north_star_internal.staff_approver_choices(uuid,uuid) FROM PUBLIC;
UPDATE platform.staff_decision_kinds SET choices_reader='staff_approver_choices' WHERE kind='approver';

-- Review fix 4: the 64-row worklist holds pending decisions only; the people
-- the owner may name follow it, by name, in their own page. Otherwise as 0092.
CREATE OR REPLACE FUNCTION platform.staff_review_choices(t uuid,e uuid,identity_key bytea)
RETURNS TABLE (kind text,target uuid,company uuid,label text) LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; choice record; facts jsonb; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  FOR choice IN
    WITH c AS (SELECT * FROM north_star_internal.staff_decision_candidates(t,e))
    SELECT x.* FROM (
      (SELECT c.* FROM c WHERE c.kind<>'approver' ORDER BY c.created_at DESC,c.id,c.kind LIMIT 64)
      UNION ALL
      (SELECT c.* FROM c WHERE c.kind='approver' ORDER BY c.created_at DESC,c.id LIMIT 52)) x
    ORDER BY x.kind='approver',x.created_at DESC,x.id,x.kind
  LOOP BEGIN
    facts := north_star_internal.staff_decision_terms(t,e,s.principal_id,choice.company,choice.kind,ARRAY[choice.id],choice.answer);
    kind := choice.kind; target := choice.id; company := choice.company;
    label := left(coalesce(facts #>> '{targets,0,label}',facts #>> '{targets,0,diff}',facts #>> '{targets,0,workflow}'),160);
    RETURN NEXT;
  EXCEPTION WHEN raise_exception THEN NULL; END; END LOOP; END $$;

-- A refused owner-seat decision is terminal and says why.
ALTER TABLE platform.staff_decision_receipts
  DROP CONSTRAINT staff_decision_receipts_refusal_check,
  ADD CONSTRAINT staff_decision_receipts_refusal_check
    CHECK (refusal IN ('review-required','role-ceiling-changed','not-applied')),
  ADD COLUMN refusal_reason text,
  ADD CONSTRAINT staff_decision_receipts_refusal_reason_check
    CHECK ((refusal_reason IS NOT NULL) = (refusal IS NOT DISTINCT FROM 'not-applied')
      AND length(refusal_reason) <= 200);

CREATE OR REPLACE FUNCTION platform.staff_apply_decision(t uuid,e uuid,company uuid,kind text,evidence uuid,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE proof platform.staff_decision_proofs; s platform.staff_sessions; identity_key bytea; facts jsonb; observed timestamptz; registration platform.staff_decision_kinds; verifier_action text; receipt jsonb; refusal_reason text; not_applied text; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'staff decision consumption requires READ COMMITTED'; END IF;
  SELECT * INTO STRICT proof FROM platform.staff_decision_proofs WHERE proof_id=evidence;
  IF (proof.tenant_id,proof.environment_id,proof.company_id) IS DISTINCT FROM (t,e,company)
    OR t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    THEN RAISE EXCEPTION 'decision proof scope changed'; END IF;
  registration := north_star_internal.staff_decision_registration(proof.decision_kind,proof.outcome,company,cardinality(proof.target_ids));
  IF registration.kind IS DISTINCT FROM kind THEN RAISE EXCEPTION 'decision proof scope changed'; END IF;
  SELECT identity_digest INTO identity_key FROM platform.staff_sessions WHERE family_id=proof.family_id;
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  IF s.principal_id IS DISTINCT FROM proof.principal_id OR sha256(s.identity_digest) IS DISTINCT FROM proof.session_generation
    THEN RAISE EXCEPTION 'decision session changed'; END IF;
  -- The session row lock serializes consumers and revocation. A committed
  -- decision can return its receipt after the target ceases to be pending.
  SELECT jsonb_build_object('receipt',jsonb_build_object(
    'reference',d.proof_id,'request',d.request_id,'decidedAt',d.decided_at,'attempts',coalesce((
      SELECT jsonb_agg(a.activation_attempt_id ORDER BY array_position(proof.target_ids,a.preparation_id))
      FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.staff_proof_id)=(t,e,evidence)
    ),'[]'::jsonb)) || jsonb_strip_nulls(jsonb_build_object('refusal',d.refusal,'reason',d.refusal_reason))) INTO receipt
  FROM platform.staff_decision_receipts d
  WHERE (d.tenant_id,d.environment_id,d.proof_id)=(t,e,evidence) AND d.xmin<>pg_current_xact_id()::xid;
  IF FOUND THEN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,proof.principal_id,company,proof.outcome,proof.target_ids);
    RETURN receipt; END IF; BEGIN
    facts := north_star_internal.staff_decision_terms(t,e,proof.principal_id,proof.company_id,proof.decision_kind,proof.target_ids,proof.outcome);
  EXCEPTION
    WHEN SQLSTATE 'PZ001' THEN
      IF kind<>'grant' THEN RAISE; END IF;
      refusal_reason := 'role-ceiling-changed';
    WHEN raise_exception THEN
      -- OWNER-SEAT-3: an owner-seat decision refused at the verifier is terminal.
      IF kind IN ('reviewer','approver') THEN not_applied := SQLERRM;
      ELSIF kind NOT IN ('grant','revoke') OR SQLERRM<>'decision target unavailable' THEN RAISE; END IF; END;
  -- The session serializes the proof. Read the clock after policy, pointer and
  -- target locks, and use that instant for both the receipt and membership.
  observed := platform.staff_observed_time();
  IF observed IS NULL OR observed<proof.authenticated_at OR observed>=proof.expires_at THEN RAISE EXCEPTION 'decision proof expired'; END IF;
  IF not_applied IS NULL AND kind IN ('reviewer','approver')
    AND sha256(convert_to(facts::text,'UTF8')) IS DISTINCT FROM proof.decision_digest THEN
    not_applied := 'reviewed decision changed'; END IF;
  IF not_applied IS NULL AND kind IN ('reviewer','approver') THEN BEGIN
      INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at)
        VALUES(t,e,evidence,request,observed);
      EXECUTE format('SELECT north_star_internal.%I($1,$2)',registration.consume_function)
        INTO verifier_action USING proof,facts;
      RETURN facts || jsonb_build_object('verifierAction',verifier_action);
    EXCEPTION WHEN raise_exception OR check_violation THEN not_applied := SQLERRM; END; END IF;
  IF not_applied IS NOT NULL THEN
    not_applied := left(not_applied,200);
    INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at,refusal,refusal_reason)
      VALUES(t,e,evidence,request,observed,'not-applied',not_applied);
    RETURN jsonb_build_object('receipt',jsonb_build_object('attempts','[]'::jsonb,'refusal','not-applied','reason',not_applied)); END IF;
  IF refusal_reason IS NOT NULL OR sha256(convert_to(facts::text,'UTF8')) IS DISTINCT FROM proof.decision_digest THEN
    IF kind NOT IN ('grant','revoke') THEN RAISE EXCEPTION 'reviewed decision changed'; END IF;
    refusal_reason := coalesce(refusal_reason,'review-required');
    INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at,refusal)
      VALUES(t,e,evidence,request,observed,refusal_reason);
    RETURN jsonb_build_object('receipt',jsonb_build_object('attempts','[]'::jsonb,'refusal',refusal_reason)); END IF;
  INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at)
    VALUES(t,e,evidence,request,observed);
  EXECUTE format('SELECT north_star_internal.%I($1,$2)',registration.consume_function)
    INTO verifier_action USING proof,facts;
  RETURN facts || jsonb_build_object('verifierAction',verifier_action); END $$;

CREATE OR REPLACE FUNCTION platform.staff_read_decision_receipt(t uuid,e uuid,identity_key bytea,evidence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; p platform.staff_decision_proofs; d platform.staff_decision_receipts; registration platform.staff_decision_kinds; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  SELECT * INTO STRICT p FROM platform.staff_decision_proofs WHERE proof_id=evidence AND
    (tenant_id,environment_id,principal_id)=(t,e,s.principal_id);
  registration := north_star_internal.staff_decision_registration(p.decision_kind,p.outcome,p.company_id,cardinality(p.target_ids));
  SELECT * INTO d FROM platform.staff_decision_receipts WHERE proof_id=evidence;
  -- OWNER-SEAT-3: the owner reads why their own decision was not applied even
  -- when the refusal was that they lost the authority to make it.
  IF d.refusal IS DISTINCT FROM 'not-applied' THEN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,s.principal_id,p.company_id,p.outcome,p.target_ids); END IF;
  -- The grantor may still read the terminal ceiling refusal for their own proof.
  IF p.decision_kind='grant' AND EXISTS (
    SELECT FROM north_star_internal.staff_role_catalog(t,e) role
    WHERE role.version=p.target_ids[2]
      AND NOT north_star_internal.staff_membership_within_ceiling(t,e,s.principal_id,p.company_id,role.grants)
  ) AND d.refusal IS DISTINCT FROM 'role-ceiling-changed' THEN
    RAISE EXCEPTION 'decision authority refused'; END IF;
  RETURN jsonb_build_object('decision',p.decision_kind,'reference',p.proof_id,'company',p.company_id,'method',p.method,'assurance',p.assurance,
    'authenticatedAt',p.authenticated_at,'decidedAt',CASE WHEN d.refusal IS NULL THEN d.decided_at END,'expired',coalesce(platform.staff_observed_time()>=p.expires_at,true),'request',d.request_id,'attempts',coalesce((
      SELECT jsonb_agg(a.activation_attempt_id ORDER BY array_position(p.target_ids,a.preparation_id))
        FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.staff_proof_id)=(t,e,evidence)),'[]'::jsonb))
    || jsonb_strip_nulls(jsonb_build_object('refusal',d.refusal,'reason',d.refusal_reason)); END $$;
