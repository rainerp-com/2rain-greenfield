-- OWNER-ACTIVATION-2: an independently approved staff change that the staff
-- worker stopped trying to make live after repeated non-transient refusals,
-- with the last reason, so the owner sees it on the Customize screen and the
-- worker never rediscovers it. One row per attempt, append-only. The worker
-- records it on the activation verifier login; the signed-in ERP (runtime
-- login) only reads it. Nothing here makes anything live or grants authority.
CREATE TABLE platform.staff_activation_give_ups (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  activation_attempt_id uuid NOT NULL,
  failures integer NOT NULL CHECK (failures > 0),
  reason text NOT NULL CHECK (btrim(reason) <> '' AND length(reason) <= 2000),
  recorded_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, activation_attempt_id),
  FOREIGN KEY (tenant_id, environment_id, activation_attempt_id)
    REFERENCES platform.release_activation_attempts (tenant_id, environment_id, activation_attempt_id)
);

ALTER TABLE platform.staff_activation_give_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.staff_activation_give_ups FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_staff_activation_give_ups ON platform.staff_activation_give_ups USING (
  tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
  AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid);
REVOKE ALL ON platform.staff_activation_give_ups FROM PUBLIC;
GRANT SELECT, INSERT ON platform.staff_activation_give_ups TO north_star_activation_verifier;
GRANT SELECT ON platform.staff_activation_give_ups TO north_star_runtime;

-- Only an attempt whose own approval came from a staff passkey decision, and
-- that never verified, can be given up; a give-up is history.
CREATE FUNCTION north_star_internal.staff_activation_give_up_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'staffActivation.giveUpImmutable'; END IF;
  IF NOT EXISTS (
      SELECT FROM platform.release_approvals a
       WHERE (a.tenant_id, a.environment_id, a.activation_attempt_id) =
             (NEW.tenant_id, NEW.environment_id, NEW.activation_attempt_id)
         AND a.staff_proof_id IS NOT NULL)
     OR EXISTS (
      SELECT FROM platform.release_activation_verification_receipts r
       WHERE r.activation_attempt_id = NEW.activation_attempt_id
         AND r.status = 'SWAPPED_VERIFIED') THEN
    RAISE EXCEPTION 'staffActivation.giveUpNotStaffAttempt'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_activation_give_up_guard() FROM PUBLIC;
CREATE TRIGGER staff_activation_give_up_guard BEFORE INSERT ON platform.staff_activation_give_ups
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_activation_give_up_guard();
CREATE TRIGGER staff_activation_give_up_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.staff_activation_give_ups
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.staff_activation_give_up_guard();
