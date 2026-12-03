-- A settings-only carry has no tenant-authored patches. It still uses the
-- same immutable, approved customization upgrade and exact pointer swap.
ALTER TABLE platform.customization_upgrades DROP CONSTRAINT customization_upgrades_binding;
ALTER TABLE platform.customization_upgrades ADD CONSTRAINT customization_upgrades_binding CHECK ((
  octet_length(payload) BETWEEN 2 AND 65536
  AND payload_digest = encode(sha256(payload), 'hex')
  AND convert_from(payload, 'UTF8')::jsonb ->> 'version' = 'northstar.customization-upgrade/v1'
  AND convert_from(payload, 'UTF8')::jsonb ->> 'sourceReleaseId' = source_release_id::text
  AND convert_from(payload, 'UTF8')::jsonb ->> 'baseReleaseId' = base_release_id::text
  AND convert_from(payload, 'UTF8')::jsonb ->> 'candidateReleaseId' = candidate_release_id::text
  AND convert_from(payload, 'UTF8')::jsonb ->> 'candidateRevisionId' = candidate_revision_id::text
  AND jsonb_typeof(convert_from(payload, 'UTF8')::jsonb -> 'patchIds') = 'array'
  AND (jsonb_array_length(convert_from(payload, 'UTF8')::jsonb -> 'patchIds') > 0
    OR jsonb_typeof(convert_from(payload, 'UTF8')::jsonb -> 'legacyApprovalRequired') = 'boolean')
  AND source_release_id <> candidate_release_id
  AND base_release_id <> candidate_release_id
) IS TRUE);

-- Legacy settings writes and their receipts commit in the same transaction.
-- The receipt takes the release-scope lock before commit, including when an
-- older binary executes the operation. A refusal rolls back the settings
-- write, with no changes to the managed module catalog.
CREATE FUNCTION north_star_internal.freeze_legacy_approval_switch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  -- Verification writes receipts for a candidate before its pointer swap.
  -- Only the live source and an already frozen source can race the capture.
  IF NOT EXISTS (
    SELECT FROM platform.active_release_pointers AS p
     WHERE (p.tenant_id, p.environment_id, p.release_id) =
           (NEW.tenant_id, NEW.environment_id, NEW.release_id)
  ) AND NOT EXISTS (
    SELECT FROM platform.customization_upgrades AS u
     WHERE (u.tenant_id, u.environment_id, u.source_release_id) =
           (NEW.tenant_id, NEW.environment_id, NEW.release_id)
       AND convert_from(u.payload, 'UTF8')::jsonb ? 'legacyApprovalRequired'
  ) THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'northstar.release-scope:' || NEW.tenant_id::text || ':' || NEW.environment_id::text, 0));
  IF EXISTS (
    SELECT FROM platform.customization_upgrades AS u
     WHERE (u.tenant_id, u.environment_id) = (NEW.tenant_id, NEW.environment_id)
       AND u.source_release_id = NEW.release_id
       AND convert_from(u.payload, 'UTF8')::jsonb ? 'legacyApprovalRequired'
  ) THEN
    RAISE EXCEPTION 'The purchase order approval setting is frozen for the platform upgrade. After activation, change approval in Customize.' USING ERRCODE = 'X3001'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.freeze_legacy_approval_switch() FROM PUBLIC;
CREATE TRIGGER freeze_legacy_approval_switch
  BEFORE INSERT ON platform.semantic_operation_receipts
  FOR EACH ROW WHEN (NEW.action_id IN (
    'northstar.app:operation.purchasing_settings_create',
    'northstar.app:operation.purchasing_settings_update',
    'northstar.app:operation.purchasing_settings_archive',
    'northstar.app:operation.purchasing_settings_restore'
  ))
  EXECUTE FUNCTION north_star_internal.freeze_legacy_approval_switch();
