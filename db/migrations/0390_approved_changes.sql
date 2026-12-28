-- WRITTEN-AT-APPLY-1: a change is proved once, when it is approved. From then
-- on the live, stored release is where the next change starts, and nothing
-- recorded is made again to prove it. So the approval itself keeps which
-- changes it approved, each with the SHA-256 of its bytes, in the order they
-- are applied: [{"patch": id, "digest": hex}]. A change altered later together
-- with its own digest, or put beside the approved one, is not in the list.
--
-- The database writes it, in the approval's own insert, whatever the caller
-- sent; the row can never be updated (0004). An empty list is never "do not
-- ask": the next save refuses a live change that its approval does not name.
CREATE FUNCTION north_star_internal.approved_changes(t uuid,e uuid,target uuid,upgrade uuid,preparation uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('patch',k.patch_id,'digest',encode(sha256(k.payload),'hex'))
      ORDER BY replayed.place, k.patch_id), '[]'::jsonb)
    FROM platform.customization_patches k
    LEFT JOIN (SELECT id, place FROM platform.customization_upgrades u,
        jsonb_array_elements_text(convert_from(u.payload,'UTF8')::jsonb->'patchIds') WITH ORDINALITY AS listed(id,place)
      WHERE (u.tenant_id,u.environment_id,u.upgrade_id)=(t,e,upgrade)) replayed ON replayed.id=k.patch_id::text
   WHERE (k.tenant_id,k.environment_id)=(t,e)
     AND CASE WHEN upgrade IS NULL THEN k.resulting_release_id=target
       -- Of two drafts that gave one release, the one the signed review names.
       AND k.patch_id=coalesce((SELECT p.staff_review_patch_id FROM platform.release_activation_preparations p
         WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(t,e,preparation)),k.patch_id)
       ELSE replayed.id IS NOT NULL END
$$;
REVOKE ALL ON FUNCTION north_star_internal.approved_changes(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC;

ALTER TABLE platform.release_approvals ADD COLUMN approved_changes jsonb;

-- What was approved before this migration, once. Where people signed, their
-- signed terms already hold each change and its digest: a row that is not what
-- they signed, or is gone, is not filled in; its approval waits for
-- reconciliation, as an unclear upgrade did in 0037.
ALTER TABLE platform.release_approvals DISABLE RULE release_approvals_reject_update;
WITH stood AS (
  SELECT a.approval_id, now.list,
    (SELECT item->'patches' FROM platform.staff_decision_proofs d, jsonb_array_elements(d.terms->'targets') item
      WHERE d.proof_id=a.staff_proof_id AND item->>'preparation'=a.preparation_id::text LIMIT 1) AS signed
    FROM platform.release_approvals a
    CROSS JOIN LATERAL (SELECT north_star_internal.approved_changes(
      a.tenant_id,a.environment_id,a.target_release_id,a.customization_upgrade_id,a.preparation_id) AS list) now),
judged AS (
  SELECT approval_id, list, coalesce(jsonb_typeof(signed),'null')='null' OR (
      SELECT coalesce(jsonb_object_agg(s->>'patch',s->>'digest'),'{}') FROM jsonb_array_elements(signed) s)
    = (SELECT coalesce(jsonb_object_agg(l->>'patch',l->>'digest'),'{}') FROM jsonb_array_elements(list) l) AS fits
    FROM stood)
UPDATE platform.release_approvals a SET
    approved_changes = CASE WHEN j.fits THEN j.list END,
    customization_reconciliation_required = a.customization_reconciliation_required OR NOT j.fits
  FROM judged j WHERE j.approval_id=a.approval_id;
ALTER TABLE platform.release_approvals ENABLE RULE release_approvals_reject_update;
ALTER TABLE platform.release_approvals ADD CONSTRAINT release_approvals_changes_kept
  CHECK (approved_changes IS NOT NULL OR customization_reconciliation_required);

-- The verifier's login writes approvals in a pilot and may not read changes.
CREATE FUNCTION north_star_internal.keep_approved_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  NEW.approved_changes := north_star_internal.approved_changes(
    NEW.tenant_id,NEW.environment_id,NEW.target_release_id,NEW.customization_upgrade_id,NEW.preparation_id);
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.keep_approved_changes() FROM PUBLIC;
CREATE TRIGGER zz_keep_approved_changes BEFORE INSERT ON platform.release_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.keep_approved_changes();

-- "Draft it again" must give a new draft. The same change drafted by newer
-- code can make another release, and so can the same platform upgrade: that is
-- another draft, and the one that can no longer be made is not handed back.
ALTER TABLE platform.customization_patches
  DROP CONSTRAINT customization_patches_one_per_draft,
  ADD CONSTRAINT customization_patches_one_per_draft
    UNIQUE (tenant_id, environment_id, parent_revision_id, payload_digest, resulting_release_id);
ALTER TABLE platform.customization_upgrades
  DROP CONSTRAINT customization_upgrades_one_per_pair,
  ADD CONSTRAINT customization_upgrades_one_per_pair
    UNIQUE (tenant_id, environment_id, source_release_id, base_release_id, candidate_release_id);
