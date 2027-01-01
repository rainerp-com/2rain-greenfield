-- OWNER-WHEN-STUCK-1 (owner decision 2026-12-31, in the owner's words: "Owner, when
-- stuck. The owner may approve, but only if nobody without own changes can."). The
-- one exception of 0209 and 0481, widened once more and only for a new version of
-- ours: "nobody else could approve it" becomes "nobody else could approve it who
-- made no part of it". It is asked where it was asked: the review and the signing,
-- the verifier, the approval row. For a design everything stays (`staff_sole_owner`).
--
-- Whoever cannot be told to have made a part counts as somebody who can approve,
-- and the owner waits. `staff_upgrade_made_by` answers TRUE where it cannot tell:
-- right for keeping a maker away, wrong here, where a maker is what opens.
-- No table, column, role, permission or grant.

-- Whether p made this upgrade, or NULL where that cannot be told. The two below read
-- it, each on its closed side.
CREATE FUNCTION north_star_internal.staff_upgrade_maker(t uuid,e uuid,upgrade uuid,p uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (convert_from(u.payload,'UTF8')::jsonb ? 'answers' AND u.authored_by::text=p::text)
      OR EXISTS (SELECT FROM jsonb_array_elements_text(convert_from(u.payload,'UTF8')::jsonb->'patchIds') replayed(id)
        JOIN platform.customization_patches k ON (k.tenant_id,k.environment_id)=(t,e) AND k.patch_id::text=replayed.id
       WHERE k.authored_by::text=p::text)
    FROM platform.customization_upgrades u WHERE (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,upgrade)
$$;
-- 0481's question, with its answer: may p be somebody who made it?
CREATE OR REPLACE FUNCTION north_star_internal.staff_upgrade_made_by(t uuid,e uuid,upgrade uuid,p uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(north_star_internal.staff_upgrade_maker(t,e,upgrade,p),true)
$$;

-- The people other than p who could approve this upgrade now, a person in recovery
-- counted, and whether each made a part of it for certain.
CREATE FUNCTION north_star_internal.staff_upgrade_approver_rows(t uuid,e uuid,p uuid,target uuid,upgrade uuid)
RETURNS TABLE (principal_id uuid,display_name text,recovering boolean,made boolean)
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT other.principal_id,other.display_name,other.recovering,
      coalesce(north_star_internal.staff_upgrade_maker(t,e,upgrade,other.principal_id),false)
    FROM north_star_internal.staff_design_approver_rows(t,e,p,target) other
$$;

-- The one answer to "may p approve what they made now". For a design it is
-- `staff_sole_owner`, and for an upgrade too where p is alone. Else, for an upgrade
-- only: p has the owner's seat and the right to approve it, is a person, and
-- everybody else who could approve it made a part of it. Those are named.
CREATE FUNCTION north_star_internal.staff_owner_decides(t uuid,e uuid,p uuid,target uuid,upgrade uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE granted jsonb; registration platform.staff_decision_kinds; others integer; waits integer; makers jsonb; BEGIN
  granted := north_star_internal.staff_sole_owner(t,e,p,target);
  IF granted IS NOT NULL OR upgrade IS NULL OR t IS NULL OR e IS NULL OR p IS NULL OR target IS NULL THEN RETURN granted; END IF;
  SELECT * INTO STRICT registration FROM platform.staff_decision_kinds WHERE kind='customize'; BEGIN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,p,NULL,'approve',ARRAY[target]);
  EXCEPTION WHEN raise_exception THEN RETURN NULL; END;
  IF (platform.staff_has_role(t,e,p,'staff-owner') AND NOT north_star_internal.is_not_a_person(t,e,p)) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT count(*),count(*) FILTER (WHERE o.made IS NOT TRUE),
      jsonb_agg(jsonb_build_object('person',o.principal_id,'name',o.display_name) ORDER BY o.principal_id)
    INTO others,waits,makers FROM north_star_internal.staff_upgrade_approver_rows(t,e,p,target,upgrade) o;
  IF (others > 0 AND waits = 0) IS NOT TRUE THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('reason','owner-when-stuck','approvers',others+1,'makers',makers,
    'departures',north_star_internal.staff_approver_departures(t,e,p)); END $$;

-- 0481's terms reader. New: the question above for an upgrade, its sentence, and
-- what somebody reads who made a part of it and may not approve it.
CREATE OR REPLACE FUNCTION north_star_internal.staff_release_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb; granted jsonb; upgrade uuid; waiting text; BEGIN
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
      granted := north_star_internal.staff_owner_decides(t,e,p,target,upgrade);
      IF granted IS NOT NULL THEN
        RETURN item || jsonb_build_object('ownApproval', granted || CASE WHEN upgrade IS NOT NULL THEN jsonb_build_object(
          'draftedBy','platform',
          -- A design reviewer approves no new version (0192), so one may be here.
          'sentence',CASE granted->>'reason' WHEN 'owner-when-stuck'
            THEN 'Everybody who can approve a new version has made changes that this one carries, so you are approving it yourself, as the owner. '
              ||'Nobody who made none of them has checked it. To have somebody else check, name a second approver who has made no changes.'
            ELSE 'You are the only person who can approve a new version, so you are approving this one yourself. '
              ||'Nobody else has checked it with your own changes. To have a second person check new versions, name a second approver.' END)
          ELSE jsonb_build_object(
          'draftedBy', CASE WHEN EXISTS (SELECT FROM platform.customization_patches k
              WHERE (k.tenant_id,k.environment_id)=(t,e) AND k.channel='conversationalAi'
                AND k.patch_id::text IN (SELECT patch->>'patch' FROM jsonb_array_elements(item->'patches') patch))
            THEN 'assistant' ELSE 'author' END,
          'sentence','You are the only person who can approve changes, so you are approving your own change. '
            ||'Nobody else has checked it. To have a second person check changes, name a reviewer.') END); END IF;
      IF platform.staff_has_role(t,e,p,'staff-owner')
        AND north_star_internal.staff_design_approvers(t,e,p,target) > 0 THEN
        -- Who is re-enrolling is said only of those the owner waits for.
        IF upgrade IS NOT NULL THEN
          SELECT CASE WHEN bool_and(o.recovering) THEN string_agg(o.display_name,', ' ORDER BY o.display_name)
              ||CASE WHEN count(*)=1 THEN ' is' ELSE ' are' END
              ||' re-enrolling a lost passkey and still counts as a person who can approve changes, so you cannot approve this new version yourself. '
              ||'Wait until they have enrolled again and they can approve it, or remove them as an approver on Decisions.' END
            INTO waiting FROM north_star_internal.staff_upgrade_approver_rows(t,e,p,target,upgrade) o WHERE NOT o.made;
        ELSE waiting := north_star_internal.staff_recovery_sentence(t,e,p,target); END IF;
        RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='another approver can now decide',HINT=coalesce(waiting,''); END IF;
      -- Another approver who made a part of it: the owner can, or nobody here.
      IF upgrade IS NOT NULL AND NOT platform.staff_has_role(t,e,p,'staff-owner') THEN
        IF EXISTS (SELECT FROM north_star_internal.staff_upgrade_approver_rows(t,e,p,target,upgrade) o
            WHERE NOT o.recovering AND platform.staff_has_role(t,e,o.principal_id,'staff-owner')
              AND north_star_internal.staff_owner_decides(t,e,o.principal_id,target,upgrade) IS NOT NULL) THEN
          RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='the owner can decide',
            -- An owner who made none approves it as anybody does, and nobody says they did.
            HINT='you made one of the changes that this new version carries'||CASE WHEN EXISTS (
                SELECT FROM north_star_internal.staff_upgrade_approver_rows(t,e,p,target,upgrade) o WHERE NOT o.made)
              THEN '. ' ELSE ', and so did everybody else who can approve. ' END||'The owner can approve it now.'; END IF;
        IF north_star_internal.staff_upgrade_maker(t,e,upgrade,p) AND NOT EXISTS (
            SELECT FROM north_star_internal.staff_upgrade_approver_rows(t,e,p,target,upgrade) o
             WHERE NOT o.made OR platform.staff_has_role(t,e,o.principal_id,'staff-owner')) THEN
          RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='nobody can decide',
            HINT='nobody here may approve this new version. It carries the changes of your company, and everybody who can approve made one of them. '
              ||'Name another second approver, who made none.'; END IF; END IF; END IF;
    RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  RETURN item; END $$;

-- 0481's trigger body. New: the same question, and the reason that was signed has to
-- be the one that holds now; any other word is refused. The record keeps who else
-- could approve and had made a part.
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
  IF granted IS NULL OR jsonb_typeof(granted)<>'object'
    OR (granted->>'reason' IN ('sole-owner','owner-when-stuck')) IS NOT TRUE
    OR (NEW.customization_upgrade_id IS NOT NULL
      AND NOT north_star_internal.staff_upgrade_replays_live(NEW.tenant_id,NEW.environment_id,NEW.customization_upgrade_id))
    OR north_star_internal.staff_owner_decides(NEW.tenant_id,NEW.environment_id,NEW.approving_human_id,NEW.preparation_id,NEW.customization_upgrade_id)
      ->>'reason' IS DISTINCT FROM granted->>'reason'
    THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  NEW.staff_own_approval := jsonb_build_object('reason',granted->>'reason','approvers',(granted->>'approvers')::integer,
    'draftedBy',granted->>'draftedBy','departures',coalesce(granted->'departures','[]'::jsonb),
    'author',NEW.approving_human_id,'proof',NEW.staff_proof_id)
    || CASE WHEN granted ? 'makers' THEN jsonb_build_object('makers',granted->'makers') ELSE '{}'::jsonb END;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_upgrade_maker(uuid,uuid,uuid,uuid),
  north_star_internal.staff_upgrade_approver_rows(uuid,uuid,uuid,uuid,uuid),
  north_star_internal.staff_owner_decides(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC;
