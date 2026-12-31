-- UPGRADE-REPAIR-1: answering a newer version of ours stays closed in the real
-- sign-in until its own yes. The server refuses it; here the row itself does, so
-- that no other way in opens it, and the approval asks again: a version can have
-- been answered before the company had staff accounts. One later migration takes
-- these two triggers off. What the sign-in is asked for is whether this company
-- has staff accounts. Answers that are live already are no new ones: every later
-- version carries them, and without that none could be prepared any more.

-- Whether these answers hold one that the design `source` does not have. What it
-- has stands in the upgrade behind it, by the activations that selected each
-- release (`live_changes` walks the same way). What is no list of answers is
-- refused by reading it.
CREATE FUNCTION north_star_internal.upgrade_answers_new(t uuid,e uuid,source uuid,answers jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE back(release,before,upgrade) AS (
    SELECT source,NULL::bigint,NULL::uuid
    UNION ALL
    SELECT f.previous_release_id,f.fence,f.customization_upgrade_id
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
  SELECT EXISTS (SELECT FROM jsonb_array_elements(answers) given(one)
    WHERE NOT EXISTS (SELECT FROM back b
      JOIN platform.customization_upgrades u ON (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,b.upgrade)
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(convert_from(u.payload,'UTF8')::jsonb->'answers','[]')) stands(live)
     WHERE stands.live=given.one))
$$;

CREATE FUNCTION north_star_internal.upgrade_answers_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE u platform.customization_upgrades; BEGIN
  IF TG_TABLE_NAME='customization_upgrades' THEN u := NEW;
  ELSE SELECT * INTO u FROM platform.customization_upgrades o
    WHERE (o.tenant_id,o.environment_id,o.upgrade_id)=(NEW.tenant_id,NEW.environment_id,NEW.customization_upgrade_id); END IF;
  IF convert_from(u.payload,'UTF8')::jsonb ? 'answers'
    AND EXISTS (SELECT FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id))
    AND north_star_internal.upgrade_answers_new(u.tenant_id,u.environment_id,u.source_release_id,convert_from(u.payload,'UTF8')::jsonb->'answers') THEN
    RAISE EXCEPTION 'upgrade.answersClosed' USING DETAIL='Answering a new version is not open here yet.'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.upgrade_answers_new(uuid,uuid,uuid,jsonb),
  north_star_internal.upgrade_answers_closed() FROM PUBLIC;
CREATE TRIGGER upgrade_answers_closed BEFORE INSERT ON platform.customization_upgrades
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.upgrade_answers_closed();
CREATE TRIGGER upgrade_answers_closed BEFORE INSERT ON platform.release_approvals
  FOR EACH ROW WHEN (NEW.customization_upgrade_id IS NOT NULL)
  EXECUTE FUNCTION north_star_internal.upgrade_answers_closed();
