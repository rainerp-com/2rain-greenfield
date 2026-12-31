/**
 * ROAD-SIGNED-1: whether a change that was approved is live now. That it went live
 * once is not enough: one step back can have taken it away, and it can have gone live
 * again after that. `patch` is a column or a parameter; the tenant and environment are
 * named the same way.
 */
export const changeStandsSql = (
  tenant: string,
  environment: string,
  patch: string,
): string => `EXISTS (
  SELECT FROM platform.release_activation_preparations AS prep
    JOIN platform.release_approvals AS approval USING (tenant_id, environment_id, preparation_id)
    JOIN platform.release_activation_swap_receipts AS gone USING (tenant_id, environment_id, activation_attempt_id)
    JOIN platform.release_activation_verification_receipts AS receipt
      ON receipt.activation_attempt_id = approval.activation_attempt_id
     AND receipt.status = 'SWAPPED_VERIFIED'
   WHERE prep.tenant_id = ${tenant} AND prep.environment_id = ${environment}
     AND prep.staff_review_patch_id = ${patch}
     AND NOT EXISTS (
       SELECT FROM platform.release_activation_swap_receipts AS back
         JOIN platform.release_activation_verification_receipts AS verified
           ON verified.activation_attempt_id = back.activation_attempt_id
          AND verified.status = 'SWAPPED_VERIFIED'
        WHERE back.tenant_id = gone.tenant_id AND back.environment_id = gone.environment_id
          AND back.fence > gone.fence
          AND back.previous_release_id = gone.activated_release_id
          AND back.activated_release_id = gone.previous_release_id))`;

/** What its author reads of a change that was live and is not any more. */
export const CHANGE_TAKEN_BACK =
  'It was live, and one step back took it away. What was typed under it is kept, and is there again when it is sent and approved once more.';
