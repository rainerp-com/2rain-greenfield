-- ANSWERS-SIGNED-1: the verifier makes the whole text of a review again from the
-- stored rows before it records an approval, and what it refuses for good is told
-- to the person who said yes. No table right, no login, no role. Answering a new
-- version stays closed (0490).

-- What was counted from the company's records for the words of a review. The count
-- can be another one a minute later, so the words are compared with this one.
ALTER TABLE platform.release_activation_preparations ADD COLUMN reviewed_counted jsonb
  CHECK (reviewed_counted IS NULL OR (jsonb_typeof(reviewed_counted)='object' AND reviewed_diff IS NOT NULL));
COMMENT ON COLUMN platform.release_activation_preparations.reviewed_counted IS
  'ANSWERS-SIGNED-1: what was counted for the reviewed text. It decides nothing.';
INSERT INTO north_star_internal.erasing_columns(schema_name,table_name,column_name,answer)
  VALUES ('platform','release_activation_preparations','reviewed_counted','none');

-- The shipped version of ours that a design of the company stands on: back by the
-- activations that selected each release, as `upgrade_answers_new` walks (0490).
CREATE FUNCTION north_star_internal.release_shipped_version(t uuid,e uuid,design uuid)
RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE back(release,before,upgrade,depth) AS (
    SELECT design,NULL::bigint,NULL::uuid,0
    UNION ALL
    SELECT f.previous_release_id,f.fence,f.customization_upgrade_id,b.depth+1
      FROM back b
      JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(t,e,b.release)
      JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
      JOIN LATERAL (SELECT s.previous_release_id,s.fence,a.customization_upgrade_id
          FROM platform.release_activation_swap_receipts s
          JOIN platform.release_activation_verification_receipts c
            USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
          JOIN platform.release_approvals a USING (tenant_id,environment_id,approval_id)
          JOIN platform.tenant_releases earlier
            ON (earlier.tenant_id,earlier.environment_id,earlier.release_id)=(s.tenant_id,s.environment_id,s.previous_release_id)
         WHERE (s.tenant_id,s.environment_id,s.activated_release_id)=(t,e,b.release) AND c.status='SWAPPED_VERIFIED'
           AND earlier.app_package_revision_id=v.parent_revision_id AND (b.before IS NULL OR s.fence<b.before)
         ORDER BY s.fence DESC LIMIT 1) f ON true
     WHERE v.provenance='tenantAuthored' AND b.upgrade IS NULL
  )
  SELECT CASE WHEN b.upgrade IS NULL THEN b.release ELSE (SELECT u.base_release_id FROM platform.customization_upgrades u
      WHERE (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,b.upgrade)) END
    FROM back b ORDER BY b.depth DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.release_shipped_version(uuid,uuid,uuid) FROM PUBLIC;

-- The rows behind the text of one review, and nothing else of the company: the
-- saved change it is about, or the new version of ours with the changes it
-- carries. It takes the place of `staff_reviewed_change_assisted` (0279).
CREATE FUNCTION platform.staff_reviewed_rows(t uuid,e uuid,review uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p platform.release_activation_preparations; BEGIN
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    THEN RAISE EXCEPTION 'review.unavailable'; END IF;
  SELECT * INTO p FROM platform.release_activation_preparations o
    WHERE (o.tenant_id,o.environment_id,o.preparation_id)=(t,e,review) AND o.reviewed_diff IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'review.unavailable'; END IF;
  RETURN jsonb_build_object(
    'change',(SELECT jsonb_build_object('id',k.patch_id,'kind',k.patch_kind,'payload',convert_from(k.payload,'UTF8'),
        'digest',k.payload_digest,'helped',k.assistant_helped,
        'wasLive',EXISTS (SELECT FROM platform.release_activation_swap_receipts s
          JOIN platform.release_activation_verification_receipts c
            USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
         WHERE (s.tenant_id,s.environment_id,s.activated_release_id)=(t,e,p.target_release_id) AND c.status='SWAPPED_VERIFIED'))
      FROM platform.customization_patches k
     WHERE (k.tenant_id,k.environment_id,k.patch_id)=(t,e,p.staff_review_patch_id)),
    'upgrade',(SELECT jsonb_build_object('upgrade_id',u.upgrade_id,'source_release_id',u.source_release_id,
        'base_release_id',u.base_release_id,'candidate_release_id',u.candidate_release_id,
        'candidate_revision_id',u.candidate_revision_id,'payload',convert_from(u.payload,'UTF8'),
        'payload_digest',u.payload_digest,'compiler_acknowledgement',NULL,
        'shipped',north_star_internal.release_shipped_version(t,e,u.source_release_id),
        'changes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',k.patch_id,'kind',k.patch_kind,
            'payload',convert_from(k.payload,'UTF8'),'digest',k.payload_digest))
          FROM platform.customization_patches k WHERE (k.tenant_id,k.environment_id)=(t,e)
            AND convert_from(u.payload,'UTF8')::jsonb->'patchIds' ? k.patch_id::text),'[]'))
      FROM platform.customization_upgrades u
     WHERE p.staff_review_patch_id IS NULL
       AND (u.tenant_id,u.environment_id,u.source_release_id,u.candidate_release_id)
         =(t,e,p.expected_release_id,p.target_release_id))); END $$;
REVOKE ALL ON FUNCTION platform.staff_reviewed_rows(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_reviewed_rows(uuid,uuid,uuid) TO north_star_activation_verifier;
DROP FUNCTION platform.staff_reviewed_change_assisted(uuid,uuid,uuid);

-- A yes to a release that the verifier refuses for good ends here, with its
-- reason: it is asked no more, and the person reads that it was not recorded. It
-- can only say no: a yes that has its receipt keeps it.
CREATE FUNCTION platform.staff_refuse_approval(t uuid,e uuid,evidence uuid,request uuid,why text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE proof platform.staff_decision_proofs; BEGIN
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    OR (why IN ('reviewed text differs','approval refused')) IS NOT TRUE
    THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  SELECT * INTO proof FROM platform.staff_decision_proofs p WHERE (p.tenant_id,p.environment_id,p.proof_id)=(t,e,evidence);
  IF NOT FOUND OR proof.decision_kind NOT IN ('release','customize') THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  -- The session row serializes with `staff_apply_decision`.
  PERFORM FROM platform.staff_sessions s WHERE s.family_id=proof.family_id FOR UPDATE;
  IF EXISTS (SELECT FROM platform.staff_decision_receipts d WHERE d.proof_id=evidence)
    OR (platform.staff_observed_time()<proof.expires_at) IS NOT TRUE THEN RETURN false; END IF;
  INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at,refusal,refusal_reason)
    VALUES(t,e,evidence,request,platform.staff_observed_time(),'not-applied',why);
  RETURN true; END $$;
REVOKE ALL ON FUNCTION platform.staff_refuse_approval(uuid,uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_refuse_approval(uuid,uuid,uuid,uuid,text) TO north_star_activation_verifier;

-- 0223's question, whole, with one thing more: a storage plan that went live waits
-- for nothing. It was asked of the plans made from the live design alone, and after
-- a step back that is the one that was taken back: no change with storage could be
-- put up for a review until something else had gone live.
CREATE OR REPLACE FUNCTION north_star_internal.staff_storage_plan_waits(g north_star_internal.module_storage_generations)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN g.state='PREPARED' THEN g.expires_at>clock_timestamp()
    ELSE g.state IN ('IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
      AND NOT EXISTS (SELECT FROM platform.release_approvals a
        JOIN platform.release_activation_swap_receipts s USING (tenant_id,environment_id,activation_attempt_id)
        JOIN platform.release_activation_verification_receipts c
          USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
       WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
         AND s.activated_release_id=g.target_release_id AND c.status='SWAPPED_VERIFIED')
      AND NOT EXISTS (SELECT FROM platform.release_activation_preparations p
        WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
          AND north_star_internal.staff_upgrade_plan_preparation(p)
          AND NOT EXISTS (SELECT FROM platform.release_approvals a
            WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)
              AND (north_star_internal.staff_attempt_may_have_switched(a)
                OR (a.expires_at>clock_timestamp()
                  AND NOT EXISTS (SELECT FROM platform.release_activation_attempt_outcomes o
                    WHERE (o.tenant_id,o.environment_id,o.activation_attempt_id)=(a.tenant_id,a.environment_id,a.activation_attempt_id)
                      AND (o.terminal OR o.workflow_disposition='CONSUMED')))))) END
$$;
