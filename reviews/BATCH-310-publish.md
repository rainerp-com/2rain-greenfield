Verdict: ACCEPT
6da2a60ae98702d084dd73b08ae718fe9907917d

Interaction read of PUBLISH-CLEAN-1 with ADOPT-JOIN-1, RULE-ACCOUNT-1 and BATCH-309 in the 310 join. Independent Git read. No tests run here.

## No must on this interaction

0522 gives each live environment at most one trial in its own tenant. The original pointer trigger now runs only for a real environment. The new guard bars insertion for a trial. The existing exact-swap trigger also bars moving a pointer to a trial by update. As a result, 0523's rule switch on pointer activation does not activate a rule in the trial. The reader's missing-pointer case in `release-verification-service.ts` near 1920 is limited to a trial. Neither payment destination selection nor the older-paper consent path gains a live pointer there.

The trial context keeps the tenant and principal. The installer synchronizes the checker's roles, company memberships and rights, including revocations. A company's proof either names itself or a proof from its own trial with the same release root and result digest. The trial row does not enter the workflow, calendar-sharing or sign-in lookups. Preserve the packet's caveat about rechecking the booking guard if verification begins making bookings.

## For the owner

Trial records belong to a separate environment. A failure could otherwise expose samples or count a trial as a live result. No new table, login, role, business permission or user choice.

* The column `platform.environments.trial_of` pairs the environments. `platform.release_verification_evidence` binds the matching result. Only the installer can call `platform.trial_environment`. It sets up the trial and copies the checker's current access in `current_policy_roles`, `current_policy_memberships` and `current_policy_permission_grants`.
* Four guards call `north_star_internal.trial_place_kept` on environments, release pointers and proofs. The existing trigger calling `platform.create_active_release_pointer_for_environment` skips trials.
* Existing `platform.workflow_environment_ids`, `business_calendar_standing` and `staff_realm_configured` leave trials out. No new public call.
