-- SOLE-OWNER-APPROVAL-1 (ADR-0006 amendment; owner decision 2026-12-20, in the
-- owner's words: "Allow sole owner"). One exception to the maker check (0092
-- staff_release_target, fed by 0207 staff_release_terms), no wider:
--  1. The author may approve their own DESIGN (a `customize` decision on
--     Customize patches all authored by them, no platform upgrade) when, at
--     the moment of the decision, they hold this tenant's
--     owner seat AND no other active person could approve that design.
--     "Could approve" is the kind's registered authority function itself
--     (staff_check_kind_authority for `customize`), asked for every other
--     active account of the tenant and environment: an invited person who has
--     not enrolled, a suspended or removed one is not active and does not count.
--  2. staff_release_target answers it for the Decisions page (review), the
--     signing (issue) and the verifier (apply), which re-reads the terms in the
--     transaction that records the approval, after the shared release-approval
--     authority lock and the policy epoch (appointing, raising and removing an
--     approver take the lock exclusively and the epoch for update) and with
--     every other account row of the environment locked for share. A second
--     approver who appears between the review and the press refuses the press
--     ('decision requires a separate approver', detail 'another approver can
--     now decide'); one who appears after the press makes the decision
--     terminally not applied ('decision waits for another approver'), and the
--     design waits for them.
--  3. Once a second approver exists the old rule holds again by itself.
--  4. Nothing else loosens: platform releases and upgrades, appointing
--     approvers or owners, business approvals (X30), AI employees, workers and
--     API keys are untouched. An assistant draft counts as its author's.
--  6. Recorded for ever: the proof's terms carry `ownApproval` (reason, how many
--     approvers there were, who drafted it), and the release approval row
--     carries it in `staff_own_approval`, set only by the trigger below.

-- The people other than p who could approve this design now: accounts of
-- (t,e) that pass the registered `customize` authority for this target and
-- are active, or are re-enrolling a lost passkey (ruling 3, owner question 2,
-- safe default: a person in recovery still counts as the second person; the
-- owner's way forward is to remove them or to wait until they enrol again).
-- Invited people who never enrolled, and suspended or removed people, do not
-- count. Only the authority's own refusal ('decision authority refused')
-- means "cannot approve"; any other error is raised (review L2).
CREATE FUNCTION north_star_internal.staff_design_approver_rows(t uuid,e uuid,p uuid,target uuid)
RETURNS TABLE (principal_id uuid,display_name text,recovering boolean)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration platform.staff_decision_kinds; candidate record; BEGIN
  SELECT * INTO STRICT registration FROM platform.staff_decision_kinds k WHERE k.kind='customize';
  -- Every other account row, whatever its status, so an enrolment, suspension,
  -- recovery or reactivation in flight is waited for and then read as committed.
  PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(t,e)
    AND a.principal_id IS DISTINCT FROM p ORDER BY a.principal_id FOR SHARE;
  FOR candidate IN SELECT a.principal_id AS person,a.display_name AS name,a.status<>'active' AS in_recovery
      FROM platform.staff_accounts a
      WHERE (a.tenant_id,a.environment_id)=(t,e) AND a.principal_id IS DISTINCT FROM p
        AND (a.status='active' OR (a.status='pending' AND (
          EXISTS (SELECT FROM platform.staff_invitations i
            WHERE (i.tenant_id,i.environment_id,i.principal_id)=(t,e,a.principal_id)
              AND i.kind='recover' AND i.retired_at IS NULL)
          OR EXISTS (SELECT FROM platform.staff_credentials c
            WHERE (c.tenant_id,c.environment_id,c.principal_id)=(t,e,a.principal_id)))))
      ORDER BY a.principal_id LOOP BEGIN
      PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,candidate.person,NULL,'approve',
        CASE WHEN target IS NULL THEN '{}'::uuid[] ELSE ARRAY[target] END);
      principal_id := candidate.person; display_name := candidate.name; recovering := candidate.in_recovery;
      RETURN NEXT;
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM IS DISTINCT FROM 'decision authority refused' THEN RAISE; END IF; END; END LOOP;
  RETURN; END $$;

-- How many people other than p could approve this design now.
CREATE FUNCTION north_star_internal.staff_design_approvers(t uuid,e uuid,p uuid,target uuid)
RETURNS integer LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT count(*)::integer FROM north_star_internal.staff_design_approver_rows(t,e,p,target)
$$;

-- Ruling 4 (review M1, owner question 1): no wait and no new block, but the
-- own approval names, event by event, every person who could approve and
-- stopped counting in the last 30 days: removed as approver or as design
-- reviewer (the eligibility event; its id is the removal decision's proof),
-- deactivated or
-- sent to recovery (the sign-in audit), with who did it and when. Revoking a
-- company role cannot remove an all-companies membership (company required),
-- so it is not a way. THE ONE PLACE: if the business owner asks for a waiting
-- time, it is one constant here and one line in staff_sole_owner:
--   OR EXISTS (SELECT FROM jsonb_array_elements(departures) d
--     WHERE (d->>'at')::timestamptz > clock_timestamp() - <wait>)
CREATE FUNCTION north_star_internal.staff_departure_window() RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT interval '30 days' $$;
CREATE FUNCTION north_star_internal.staff_approver_departures(t uuid,e uuid,p uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH since AS (SELECT clock_timestamp() - north_star_internal.staff_departure_window() AS at),
  gone AS (
    SELECT x.principal_id AS person,x.changed_by AS actor,x.changed_at AS at,
      CASE proof.decision_kind WHEN 'approver' THEN 'removed as approver'
        WHEN 'reviewer' THEN 'removed as design reviewer' ELSE 'approver eligibility removed' END AS how
      FROM platform.release_approver_eligibility_events x CROSS JOIN since
      LEFT JOIN platform.staff_decision_proofs proof ON proof.proof_id=x.authority_event_id AND proof.tenant_id=t
     WHERE x.tenant_id=t AND NOT x.eligible AND x.changed_at>=since.at AND x.principal_id IS DISTINCT FROM p
       AND coalesce((SELECT y.eligible FROM platform.release_approver_eligibility_events y
         WHERE y.tenant_id=t AND y.principal_id=x.principal_id AND y.policy_version<x.policy_version
         ORDER BY y.policy_version DESC LIMIT 1),false)
       AND EXISTS (SELECT FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,x.principal_id))
    UNION ALL
    SELECT au.subject_id,au.actor_id,au.occurred_at,
      CASE au.event_type WHEN 'deactivate' THEN 'deactivated' ELSE 'sent to recovery' END
      FROM platform.staff_authentication_audit au CROSS JOIN since
     WHERE (au.tenant_id,au.environment_id)=(t,e) AND au.event_type IN ('deactivate','recover')
       AND au.occurred_at>=since.at AND au.subject_id IS DISTINCT FROM p
       AND coalesce((SELECT y.eligible FROM platform.release_approver_eligibility_events y
         WHERE y.tenant_id=t AND y.principal_id=au.subject_id AND y.changed_at<=au.occurred_at
         ORDER BY y.policy_version DESC LIMIT 1),false))
  SELECT coalesce(jsonb_agg(jsonb_build_object('person',l.person,'name',who.display_name,'how',l.how,
      'by',l.actor,'byName',actor.display_name,
      'at',to_char(l.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')) ORDER BY l.at DESC,l.person,l.how),'[]'::jsonb)
    FROM gone l
    LEFT JOIN platform.staff_accounts who ON (who.tenant_id,who.environment_id,who.principal_id)=(t,e,l.person)
    LEFT JOIN platform.staff_accounts actor ON (actor.tenant_id,actor.environment_id,actor.principal_id)=(t,e,l.actor)
$$;

-- The one answer to "may p approve their own design now": NULL, or the reason,
-- the number of people who could approve it (p alone) and the departures
-- above. p must pass the same authority first (which takes the shared
-- authority lock and the policy epoch before anything is counted), hold this
-- tenant's owner seat, be a person (never an AI employee or a workflow's
-- automation principal) and be the only one who could approve it. Written the
-- closed way (review L1): anything but a definite yes refuses.
CREATE FUNCTION north_star_internal.staff_sole_owner(t uuid,e uuid,p uuid,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration platform.staff_decision_kinds; BEGIN
  IF t IS NULL OR e IS NULL OR p IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO STRICT registration FROM platform.staff_decision_kinds WHERE kind='customize'; BEGIN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,p,NULL,'approve',
      CASE WHEN target IS NULL THEN '{}'::uuid[] ELSE ARRAY[target] END);
  EXCEPTION WHEN raise_exception THEN RETURN NULL; END;
  IF (platform.staff_has_role(t,e,p,'staff-owner') AND NOT platform.is_ai_employee(t,e,p)
    AND NOT EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=p)
    AND north_star_internal.staff_design_approvers(t,e,p,target) = 0) IS NOT TRUE THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('reason','sole-owner','approvers',1,
    'departures',north_star_internal.staff_approver_departures(t,e,p)); END $$;

-- Ruling 3: when everyone who keeps the owner from approving their own
-- design is re-enrolling a lost passkey, the sentence that says so and what
-- the owner can do; NULL otherwise.
CREATE FUNCTION north_star_internal.staff_recovery_sentence(t uuid,e uuid,p uuid,target uuid)
RETURNS text LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN bool_and(recovering) THEN string_agg(display_name,', ' ORDER BY display_name)
    ||CASE WHEN count(*)=1 THEN ' is' ELSE ' are' END
    ||' re-enrolling a lost passkey and still counts as a person who can approve changes, so you cannot approve your own change. '
    ||'Wait until they have enrolled again and they can approve it, or remove them as an approver on Decisions.' END
    FROM north_star_internal.staff_design_approver_rows(t,e,p,target)
$$;

-- 0092's terms reader with the one exception. Everything else is unchanged:
-- a platform release, an upgrade (patches replayed onto a new platform base),
-- a release someone else made or a patch someone else authored is refused to
-- its maker or author exactly as before.
CREATE OR REPLACE FUNCTION north_star_internal.staff_release_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb; granted jsonb; BEGIN
  item := north_star_internal.staff_release_terms(t,e,target,kind);
  IF item->>'maker'=p::text OR EXISTS (SELECT FROM jsonb_array_elements(NULLIF(item->'patches','null')) patch
    WHERE patch->>'author'=p::text) THEN
    IF kind='customize' AND company IS NULL AND item->>'upgrade' IS NULL
      AND jsonb_typeof(item->'patches')='array' AND jsonb_array_length(item->'patches')>0
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(item->'patches') patch WHERE patch->>'author' IS DISTINCT FROM p::text)
    THEN
      granted := north_star_internal.staff_sole_owner(t,e,p,target);
      IF granted IS NOT NULL THEN
        RETURN item || jsonb_build_object('ownApproval', granted || jsonb_build_object(
          'draftedBy', CASE WHEN EXISTS (SELECT FROM platform.customization_patches k
              WHERE (k.tenant_id,k.environment_id)=(t,e) AND k.channel='conversationalAi'
                AND k.patch_id::text IN (SELECT patch->>'patch' FROM jsonb_array_elements(item->'patches') patch))
            THEN 'assistant' ELSE 'author' END,
          'sentence','You are the only person who can approve changes, so you are approving your own change. '
            ||'Nobody else has checked it. To have a second person check changes, name a reviewer.')); END IF;
      IF platform.staff_has_role(t,e,p,'staff-owner')
        AND north_star_internal.staff_design_approvers(t,e,p,target) > 0 THEN
        RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='another approver can now decide',
          HINT=coalesce(north_star_internal.staff_recovery_sentence(t,e,p,target),''); END IF; END IF;
    RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  RETURN item; END $$;

-- The release history: set only here, never by a caller (the runtime holds
-- table-level INSERT; this trigger overwrites whatever it sends).
ALTER TABLE platform.release_approvals ADD COLUMN staff_own_approval jsonb;

-- Runs after zz_staff_bind_approval has bound (or cleared) staff_proof_id. A
-- staff approval by the release's maker, the attempt's initiator or an author
-- of a patch the release carries is stored only when the bound proof's terms
-- for this preparation carry `ownApproval` and the sole-owner answer, asked
-- again here, still holds; any other such row is refused. Rows without a
-- staff proof keep the publishing service's own maker check.
CREATE FUNCTION north_star_internal.staff_own_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE granted jsonb; maker uuid; BEGIN
  NEW.staff_own_approval := NULL;
  IF NEW.staff_proof_id IS NULL THEN RETURN NEW; END IF;
  SELECT r.created_by INTO maker FROM platform.tenant_releases r
   WHERE (r.tenant_id,r.environment_id,r.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.target_release_id);
  IF NEW.approving_human_id IS DISTINCT FROM NEW.initiating_human_id AND NEW.approving_human_id IS DISTINCT FROM maker
    AND NOT EXISTS (SELECT FROM platform.customization_patches k
      WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(NEW.tenant_id,NEW.environment_id,NEW.target_release_id)
        AND k.authored_by::text=NEW.approving_human_id::text) THEN RETURN NEW; END IF;
  SELECT item->'ownApproval' INTO granted FROM platform.staff_decision_proofs proof
    CROSS JOIN LATERAL jsonb_array_elements(proof.terms->'targets') item
   WHERE proof.proof_id=NEW.staff_proof_id AND (proof.tenant_id,proof.environment_id)=(NEW.tenant_id,NEW.environment_id)
     AND proof.decision_kind='customize' AND proof.outcome='approve' AND proof.company_id IS NULL
     AND proof.principal_id=NEW.approving_human_id AND item->>'preparation'=NEW.preparation_id::text
     AND NEW.customization_upgrade_id IS NULL;
  IF granted IS NULL OR jsonb_typeof(granted)<>'object' OR granted->>'reason' IS DISTINCT FROM 'sole-owner'
    OR north_star_internal.staff_sole_owner(NEW.tenant_id,NEW.environment_id,NEW.approving_human_id,NEW.preparation_id) IS NULL
    THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  NEW.staff_own_approval := jsonb_build_object('reason',granted->>'reason','approvers',(granted->>'approvers')::integer,
    'draftedBy',granted->>'draftedBy','departures',coalesce(granted->'departures','[]'::jsonb),
    'author',NEW.approving_human_id,'proof',NEW.staff_proof_id);
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_design_approvers(uuid,uuid,uuid,uuid),
  north_star_internal.staff_design_approver_rows(uuid,uuid,uuid,uuid),
  north_star_internal.staff_departure_window(),
  north_star_internal.staff_approver_departures(uuid,uuid,uuid),
  north_star_internal.staff_recovery_sentence(uuid,uuid,uuid,uuid),
  north_star_internal.staff_sole_owner(uuid,uuid,uuid,uuid),
  north_star_internal.staff_own_approval() FROM PUBLIC;
CREATE TRIGGER zzz_staff_own_approval BEFORE INSERT ON platform.release_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_own_approval();

-- 0208's verifier body. One change: a `customize` decision whose signed terms
-- carried `ownApproval` and that the verifier now refuses (a second approver
-- appeared, the seat was lost) is recorded as terminally not applied, with
-- the reason, instead of being retried until it expires.
CREATE OR REPLACE FUNCTION platform.staff_apply_decision(t uuid,e uuid,company uuid,kind text,evidence uuid,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE proof platform.staff_decision_proofs; s platform.staff_sessions; identity_key bytea; facts jsonb; observed timestamptz; registration platform.staff_decision_kinds; verifier_action text; receipt jsonb; refusal_reason text; not_applied text; refused_detail text; BEGIN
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
      -- SOLE-OWNER-APPROVAL-1: so is an own approval the verifier now refuses.
      IF kind IN ('reviewer','approver') THEN not_applied := SQLERRM;
      ELSIF kind='customize' AND EXISTS (
          SELECT FROM jsonb_array_elements(proof.terms->'targets') signed WHERE signed ? 'ownApproval') THEN
        GET STACKED DIAGNOSTICS refused_detail = PG_EXCEPTION_DETAIL;
        not_applied := CASE WHEN refused_detail='another approver can now decide'
          THEN 'decision waits for another approver' ELSE SQLERRM END;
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

-- 0207's status read, answering rule 7 with the same function: whether
-- another person could approve this request's design now, whether its author
-- may approve it themself, whether it was approved as their own, and (ruling
-- 3) the sentence when only people re-enrolling keep the owner from it. The
-- return type grows by three columns, so the function is re-created with its
-- 0207 grant, unchanged. Everything else is 0207's body.
DROP FUNCTION platform.staff_review_request_status(uuid,uuid,bytea,uuid);
CREATE FUNCTION platform.staff_review_request_status(t uuid,e uuid,handle bytea,requested uuid)
RETURNS TABLE (status text,refusal_code text,requested_at timestamptz,reviewer_available boolean,refusal_detail text,
  self_approvable boolean,own_approved boolean,recovery_sentence text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; BEGIN
  s := north_star_internal.staff_review_session(t,e,handle,false);
  RETURN QUERY SELECT
    -- Review M2: not picked up in 15 minutes reads as such, worker or not.
    CASE WHEN north_star_internal.staff_review_request_unattended(r) THEN 'UNATTENDED'
      WHEN r.status='PREPARED' AND EXISTS (SELECT FROM platform.release_approvals a
        WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,r.preparation_id)) THEN 'APPROVED'
      WHEN r.status='PREPARED' AND NOT north_star_internal.staff_review_request_open(r) THEN 'EXPIRED'
      ELSE r.status END,
    r.refusal_code,r.requested_at,
    -- Ruling 7: another active person who could decide this design now.
    north_star_internal.staff_design_approvers(t,e,s.principal_id,r.preparation_id) > 0,
    r.refusal_detail,
    north_star_internal.staff_sole_owner(t,e,s.principal_id,r.preparation_id) IS NOT NULL,
    -- The release history: this request's design was approved as the sole
    -- owner's own (the approval row's record, rule 6).
    EXISTS (SELECT FROM platform.release_approvals a
      WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(t,e,r.preparation_id) AND a.staff_own_approval IS NOT NULL),
    -- Ruling 3: the owner is kept from approving it only by people re-enrolling.
    CASE WHEN platform.staff_has_role(t,e,s.principal_id,'staff-owner')
      THEN north_star_internal.staff_recovery_sentence(t,e,s.principal_id,r.preparation_id) END
  FROM platform.staff_customize_review_requests r
  WHERE (r.tenant_id,r.environment_id,r.patch_id,r.principal_id)=(t,e,requested,s.principal_id)
  ORDER BY r.requested_at DESC,r.request_id LIMIT 1; END $$;
REVOKE ALL ON FUNCTION platform.staff_review_request_status(uuid,uuid,bytea,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_review_request_status(uuid,uuid,bytea,uuid) TO north_star_runtime;
