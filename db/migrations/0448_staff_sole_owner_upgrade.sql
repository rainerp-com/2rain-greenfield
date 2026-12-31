-- UPGRADE-REPAIR-1 (owner decision 2026-12-30, in the owner's words: "Yes, allow
-- it"): somebody who runs a company alone may approve a new version of ours that
-- carries the company's own changes. It widens the one exception of 0209 and adds
-- no second one: the same seat, the same question (nobody else could approve it
-- now), asked at the same three places (review and signing, the verifier, the
-- approval row), recorded in the same column.
--
-- One thing differs from a design. A design is the owner's own only when every
-- change in it is theirs. An upgrade carries every change the company ever made,
-- also those of people who left. They were approved one by one and are live. So
-- their authors decide nothing here; what has to hold is that the replayed changes
-- are exactly those of the live design, by the approvals that put them there.
--
-- Whoever answered what a new version asked counts as its maker, as the author of
-- a design does. A platform release that is no company's upgrade stays as it was.
-- No table, column, role, permission or grant.

-- The changes behind release `live` in the order they are applied, each with the
-- SHA-256 its approval names (0390), by the activations that selected each release
-- (`readCustomizationLineage` reads the same). NULL where an approval is unclear or the way does not end at a release of
-- ours, for then nobody can say what is live.
CREATE FUNCTION north_star_internal.live_changes(t uuid,e uuid,live uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE back(release,changes,before,unclear,upgraded) AS (
    SELECT live,NULL::jsonb,NULL::bigint,false,false
    UNION ALL
    SELECT coalesce(u.base_release_id,f.previous_release_id),f.approved_changes,f.fence,
        f.customization_reconciliation_required OR f.approved_changes IS NULL,f.customization_upgrade_id IS NOT NULL
      FROM back b
      JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(t,e,b.release)
      JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
      JOIN LATERAL (SELECT s.previous_release_id,s.fence,a.customization_upgrade_id,a.customization_reconciliation_required,a.approved_changes
          FROM platform.release_activation_swap_receipts s
          JOIN platform.release_activation_verification_receipts c
            USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
          JOIN platform.release_approvals a USING (tenant_id,environment_id,approval_id)
          JOIN platform.tenant_releases source
            ON (source.tenant_id,source.environment_id,source.release_id)=(s.tenant_id,s.environment_id,s.previous_release_id)
         WHERE (s.tenant_id,s.environment_id,s.activated_release_id)=(t,e,b.release) AND c.status='SWAPPED_VERIFIED'
           AND source.app_package_revision_id=v.parent_revision_id AND (b.before IS NULL OR s.fence<b.before)
         ORDER BY s.fence DESC LIMIT 1) f ON true
      LEFT JOIN platform.customization_upgrades u ON (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,f.customization_upgrade_id)
     WHERE v.provenance='tenantAuthored' AND NOT b.unclear AND NOT b.upgraded
  ) CYCLE release SET again USING way
  SELECT CASE WHEN bool_or(b.unclear OR b.again) OR NOT bool_or(v.provenance='firstParty') THEN NULL
      ELSE (SELECT coalesce(jsonb_agg(jsonb_build_object('patch',one->'patch','digest',one->'digest') ORDER BY c.before,place),'[]')
        FROM back c,jsonb_array_elements(c.changes) WITH ORDINALITY listed(one,place)) END
    FROM back b JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(t,e,b.release)
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
$$;

-- Whether an upgrade replays the live design's changes, each byte for byte and in
-- their order, and nothing else: no other change stands behind its result, or it
-- would be in the terms that are signed. Written the closed way: anything but a
-- definite yes is a no.
CREATE FUNCTION north_star_internal.staff_upgrade_replays_live(t uuid,e uuid,upgrade uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_array_length(convert_from(u.payload,'UTF8')::jsonb->'patchIds')=jsonb_array_length(n.changes)
      AND n.changes=north_star_internal.approved_changes(t,e,u.candidate_release_id,u.upgrade_id,NULL)
      AND NOT EXISTS (SELECT FROM platform.customization_patches k
        WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(t,e,u.candidate_release_id))
    FROM platform.customization_upgrades u
    JOIN platform.active_release_pointers p ON (p.tenant_id,p.environment_id,p.release_id)=(u.tenant_id,u.environment_id,u.source_release_id)
    CROSS JOIN LATERAL (SELECT north_star_internal.live_changes(t,e,u.source_release_id) AS changes) n
   WHERE (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,upgrade)),false)
$$;

-- Whether p made this upgrade: gave the answers it carries, or wrote a change that
-- it replays.
CREATE FUNCTION north_star_internal.staff_upgrade_made_by(t uuid,e uuid,upgrade uuid,p uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT (convert_from(u.payload,'UTF8')::jsonb ? 'answers' AND u.authored_by::text=p::text)
      OR EXISTS (SELECT FROM jsonb_array_elements_text(convert_from(u.payload,'UTF8')::jsonb->'patchIds') replayed(id)
        JOIN platform.customization_patches k ON (k.tenant_id,k.environment_id)=(t,e) AND k.patch_id::text=replayed.id
       WHERE k.authored_by::text=p::text)
    FROM platform.customization_upgrades u WHERE (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,upgrade)),true)
$$;

-- 0209's terms reader with the exception widened to an upgrade. Everything else
-- is its body.
CREATE OR REPLACE FUNCTION north_star_internal.staff_release_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb; granted jsonb; upgrade uuid; BEGIN
  item := north_star_internal.staff_release_terms(t,e,target,kind);
  upgrade := (item->>'upgrade')::uuid;
  IF item->>'maker'=p::text OR EXISTS (SELECT FROM platform.customization_upgrades u
    WHERE (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,upgrade) AND convert_from(u.payload,'UTF8')::jsonb ? 'answers'
      AND u.authored_by::text=p::text)
    OR EXISTS (SELECT FROM jsonb_array_elements(NULLIF(item->'patches','null')) patch
    WHERE patch->>'author'=p::text) THEN
    IF kind='customize' AND company IS NULL
      AND jsonb_typeof(item->'patches')='array' AND jsonb_array_length(item->'patches')>0
      AND (CASE WHEN upgrade IS NULL
        THEN NOT EXISTS (SELECT FROM jsonb_array_elements(item->'patches') patch WHERE patch->>'author' IS DISTINCT FROM p::text)
        ELSE north_star_internal.staff_upgrade_replays_live(t,e,upgrade) END)
    THEN
      granted := north_star_internal.staff_sole_owner(t,e,p,target);
      IF granted IS NOT NULL THEN
        RETURN item || jsonb_build_object('ownApproval', granted || CASE WHEN upgrade IS NOT NULL THEN jsonb_build_object(
          'draftedBy','platform',
          -- A design reviewer approves no new version (0192), so one may be here.
          'sentence','You are the only person who can approve a new version, so you are approving this one yourself. '
            ||'Nobody else has checked it with your own changes. To have a second person check new versions, name a second approver.')
          ELSE jsonb_build_object(
          'draftedBy', CASE WHEN EXISTS (SELECT FROM platform.customization_patches k
              WHERE (k.tenant_id,k.environment_id)=(t,e) AND k.channel='conversationalAi'
                AND k.patch_id::text IN (SELECT patch->>'patch' FROM jsonb_array_elements(item->'patches') patch))
            THEN 'assistant' ELSE 'author' END,
          'sentence','You are the only person who can approve changes, so you are approving your own change. '
            ||'Nobody else has checked it. To have a second person check changes, name a reviewer.') END); END IF;
      IF platform.staff_has_role(t,e,p,'staff-owner')
        AND north_star_internal.staff_design_approvers(t,e,p,target) > 0 THEN
        RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='another approver can now decide',
          HINT=CASE WHEN upgrade IS NOT NULL AND NOT EXISTS (SELECT FROM north_star_internal.staff_design_approver_rows(t,e,p,target) other
              WHERE NOT north_star_internal.staff_upgrade_made_by(t,e,upgrade,other.principal_id))
            THEN 'nobody here may approve this new version. It carries the changes of your company, and everybody who can approve made one of them. '
              ||'Name another second approver, who made none.'
            ELSE coalesce(CASE WHEN upgrade IS NULL THEN north_star_internal.staff_recovery_sentence(t,e,p,target)
              ELSE replace(north_star_internal.staff_recovery_sentence(t,e,p,target),
                'you cannot approve your own change','you cannot approve this new version yourself') END,'') END; END IF; END IF;
    RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  RETURN item; END $$;

-- 0209's trigger body, for an upgrade too: the row asks again whether the approver
-- made it, whether it replays the live design and nothing else, and whether nobody
-- else could approve it.
CREATE OR REPLACE FUNCTION north_star_internal.staff_own_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE granted jsonb; maker uuid; BEGIN
  NEW.staff_own_approval := NULL;
  IF NEW.staff_proof_id IS NULL THEN RETURN NEW; END IF;
  SELECT r.created_by INTO maker FROM platform.tenant_releases r
   WHERE (r.tenant_id,r.environment_id,r.release_id)=(NEW.tenant_id,NEW.environment_id,NEW.target_release_id);
  IF NEW.approving_human_id IS DISTINCT FROM NEW.initiating_human_id AND NEW.approving_human_id IS DISTINCT FROM maker
    AND NOT EXISTS (SELECT FROM platform.customization_patches k
      WHERE (k.tenant_id,k.environment_id,k.resulting_release_id)=(NEW.tenant_id,NEW.environment_id,NEW.target_release_id)
        AND k.authored_by::text=NEW.approving_human_id::text)
    AND (NEW.customization_upgrade_id IS NULL OR NOT north_star_internal.staff_upgrade_made_by(
      NEW.tenant_id,NEW.environment_id,NEW.customization_upgrade_id,NEW.approving_human_id)) THEN RETURN NEW; END IF;
  SELECT item->'ownApproval' INTO granted FROM platform.staff_decision_proofs proof
    CROSS JOIN LATERAL jsonb_array_elements(proof.terms->'targets') item
   WHERE proof.proof_id=NEW.staff_proof_id AND (proof.tenant_id,proof.environment_id)=(NEW.tenant_id,NEW.environment_id)
     AND proof.decision_kind='customize' AND proof.outcome='approve' AND proof.company_id IS NULL
     AND proof.principal_id=NEW.approving_human_id AND item->>'preparation'=NEW.preparation_id::text
     AND item->>'upgrade' IS NOT DISTINCT FROM NEW.customization_upgrade_id::text;
  IF granted IS NULL OR jsonb_typeof(granted)<>'object' OR granted->>'reason' IS DISTINCT FROM 'sole-owner'
    OR (NEW.customization_upgrade_id IS NOT NULL
      AND NOT north_star_internal.staff_upgrade_replays_live(NEW.tenant_id,NEW.environment_id,NEW.customization_upgrade_id))
    OR north_star_internal.staff_sole_owner(NEW.tenant_id,NEW.environment_id,NEW.approving_human_id,NEW.preparation_id) IS NULL
    THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  NEW.staff_own_approval := jsonb_build_object('reason',granted->>'reason','approvers',(granted->>'approvers')::integer,
    'draftedBy',granted->>'draftedBy','departures',coalesce(granted->'departures','[]'::jsonb),
    'author',NEW.approving_human_id,'proof',NEW.staff_proof_id);
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.live_changes(uuid,uuid,uuid),
  north_star_internal.staff_upgrade_replays_live(uuid,uuid,uuid),
  north_star_internal.staff_upgrade_made_by(uuid,uuid,uuid,uuid) FROM PUBLIC;
