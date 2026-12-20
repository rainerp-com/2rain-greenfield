# STAFF-DRAFTS-DESIGN-1 — design: signed-in staff drafting in production, for every Customize kind

Status: BUILT (design only)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/STAFF-DRAFTS-DESIGN-1` from `claude/fix-245` at `b8c587ad3`. Deliverable:
`docs/execution/designs/STAFF-DRAFTS-DESIGN-1.md` (245 lines). No runtime code, no migration, no
grant, no test changed.

## Today, missing, slice (file evidence; details in the design §1)
- Today: the patch row is already bound to the session in SQL (`0055:363-379`). The `customize`
  decision needs a separate approver (`0092:26`). The worker activates approved changes
  (`staff-main.ts:138-282`).
- Missing (1): `staff erp` is never given a draft writer (`staff-main.ts:339-374`), so the
  field, refund and role screens are not composed (`pilot-composition-root.ts:163-200`) and
  `/?customize` is not served (`:224-225`).
- Missing (2): the writer needs installer-level logins: scope repair via
  `provision_inventory_scope` and storage staging on the materializer. Runtime has neither
  (probe below).
- Missing (3): submit admits only 3 of 63 kinds (`customization-service.ts:3004, 3050, 3118`;
  `0195:66-75`).
- Missing (4): the AI drafter is demo-only (`composition-root.ts:233`).
- Slice (design): option B. Draft and preview run in `erp` on its existing runtime login. Submit
  becomes a session-bound request row, and the existing worker stages storage and inserts the
  preparation. One allow-list admits each kind family whose stored patch reproduces its
  candidate. The full Customize screen is served in pilot without approve or activate, and the
  AI drafter is on the same path.
- Follow-ups: the packets P1 to P5 in the design §4.

## Claims
1. In production no signed-in person can write a Customize draft of any kind. All 63 kinds are
   affected (design §1.4); the cause is composition plus login authority, not SQL authorization.
2. In pilot mode, `north_star_runtime` can EXECUTE `staff_propose_customization`,
   `customization_permission_roles()` and `pg_advisory_lock`, and can INSERT
   `tenant_releases`, `app_package_revisions`, `release_verification_evidence` and
   `release_activation_preparations`. It cannot INSERT `customization_patches`,
   `release_approvals` or `module_storage_generations`, cannot UPDATE
   `active_release_pointers`, and cannot EXECUTE `provision_inventory_scope` [probe].
3. The insert policy on `release_activation_preparations` checks only that *a* principal id is
   set, not that it belongs to the session (`0004:961-972`) [probe]. This finding predates this
   packet. Owner Q2 would remove it.
4. Option B adds no login and no process. Its only additions to what the internet-facing
   process can reach are two session-bound SECURITY DEFINER functions.

## Probe (throwaway, not committed)
PostgreSQL 16 in the sandbox. All 199 migrations were applied with `psql -1` per file. Then
`claim_staff_store_mode('pilot')` and `staff_configure_store_writers('pilot')` were run, then
`has_table_privilege` and `has_function_privilege` for each object in claim 2. The results are
as stated. The probe did not exercise a draft end to end on runtime alone; P1's stop condition
covers that.

## Gates
- Docs only: `docs/` is in `.prettierignore`. Typecheck, eslint, unit and PostgreSQL gates were
  not run: no code changed. `regen-shared --check` was not run: no test file was added.
- No expected-red control: this packet claims no runtime guarantee. Each control the build needs
  is named per packet in the design §3 and §4.
- NOT verified: that every draft step runs on runtime alone (only the privileges were checked);
  the latency of the worker pass; memory of `erp` with the release files loaded.

## Test it yourself
1. Read the design §1.3 and open the cited lines. `staff-main.ts` never passes
   `draftStaffPreview` to `createPilotApplication`. Search for it: only
   `test/helpers/staff-browser-fixture.ts` passes it.
2. Re-run the probe: start the sandbox PostgreSQL, apply `db/migrations/*.sql` in order, put the
   store in pilot mode, then run
   `SELECT has_function_privilege('north_star_runtime', p.oid, 'EXECUTE') FROM pg_proc p WHERE proname = 'provision_inventory_scope'`.
   It returns `f`.
3. Answer the six questions in the design §5. Each has a recommendation.

## Decisions (one line each)
- Recommended option B over ACCOUNTING-WIRING-1's R1 (option A): A gives a second process the
  installer login and handles web input next to it.
- Design kept to 245 lines, by putting the build plan in a table.
- Recommended adding the journey debt `fixtureComposesDraftWriter` before retiring it: today the
  fixture composes the writer and records no debt, so the scoreboard undercounts.
- The record line 3 uses the topic's `Status: BUILT (design only)` wording, as the brief asks.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"STAFF-DRAFTS-DESIGN-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"acac2c78f2cf34271ceda76d975f532d322bcc0d","changedPaths":["docs/execution/designs/STAFF-DRAFTS-DESIGN-1.md"],"symbols":[]}
```
