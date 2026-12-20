FIX LANE HARDEN-1. Continue branch packet/HARDEN-1 from its current tip (git fetch origin; git switch packet/HARDEN-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/HARDEN-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final):
 1. FIRST merge origin/claude/batch-246b (its newest tip) into your branch and resolve the overlaps the review lists by hand: one fixed failure sentence and the redacted detail survive, and the batch's recordWait write inside the pass gets the same treatment as the give-up write (a failure is reported and never stops the pass), with a test.
 2. B1 and B2 as the review says. Run the whole test/architecture/expected-red-live-target.test.ts on the final tree and put the counts in the record. B2: spawn the real command in a test and read what the operator reads.
 3. M1: the refusal covers every privileged database setting (installer, materializer, verifier, worker logins, PGPASSWORD and the like) beside an internet-facing service, from one list that fails closed for a new *_DATABASE_URL name; if a service really needs one, name it explicitly.
 4. M2: keep the publisher refusal now and narrow the control's claim to what is enforced. 'staff activate' gets the same refusal in TypeScript if it is a few lines. The database rule is a separate packet after STAFF-APPROVAL-MERGE-1: list it as UPGRADE-AUTHOR-RULE.
 5. scanner may not share an account with the worker. The worker log keeps paths and identifier names; fix the redaction of PGPASSWORD= and *_password=, and keep a redacted stack.
 6. Lows: the Customize notice names the change that failed; add the ledger row if the ledger convention asks for one.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE 3cb347154

Independent Critical read of origin/packet/HARDEN-1 at 3cb347154 (`git diff c47003ed9..3cb347154`, 23 files),
against POST-MERGE-PR1.md and the packet record. Read-only in ~/2rain-fix242: `git fetch`, then
`git show/diff/log/grep/merge-tree` pinned to SHAs. No test, pnpm or hosted run. Two things beyond plain
reads: `git merge-tree --write-tree` leaves unreferenced objects in that clone (no ref, index or file
changed), and one outside lookup of the public npm registry entry for minimatch 11.0.10 (no project data sent).

Two things block, both small. The rest of the packet does what it says: the fixed failure sentence, the
give-up write, the upgrade-author clause, the linear trims and the lockfile are correct as written.

## Blocking

### B1. The architecture gate is red at this SHA: a new GRANT control is not pinned
- Where: `test/evidence/HARDEN-1.expected-red.json` entry `runtime-writes-give-up` (its `original` is the
  `GRANT SELECT ... TO north_star_runtime;` statement of 0190); `test/architecture/expected-red-live-target.test.ts:811`
  (`CLASSIFIED = 1266`), `:819-843` (`PINNED_UNCLASSIFIED`, unchanged, 26 names), `:858-868` (the three asserts).
- Evidence, counted from git objects: migration-targeted control entries are 1290 at c47003ed9 and 1293 at
  3cb347154. Base: 1264 + 26 = 1290, holds. Head: 1266 + 26 = 1292, not 1293. The analyser has no GRANT
  branch (`:598` is the only privilege pattern, REVOKE; the file header `:33-36` says GRANT entries are
  unclassified and "a new unclassified entry fails until a reviewer adds it"). So the policy and trigger-function
  controls are the +2, and `runtime-writes-give-up` lands in `unclassified`, which `:859-861` compares to the
  pinned list, and `:868` compares the total.
- Scenario: `every migration-targeted expected-red control mutates the live definition` fails in CI on this
  branch and on any train that carries it. The record's gate list ran `regen-shared --check` (which only
  recomputes the number) and never the architecture suite, so the lane did not see it.
- The lane's own history agrees: `CLASSIFIED` is 1264 at dcaaa3a1c (the commit that added the three
  controls) and 1266 after d9717a48b "regenerate classification". The regenerator runs the same analyser
  (`:806-808`), so the analyser itself classified 2 of the 3 new entries: 27 unclassified against 26 pinned.
- Why it blocks although it is neither a production defect nor a false control: this SHA cannot go green,
  and the record says "gates green in lane" without having run this gate. The control itself is genuine.
- Smallest fix: add `'runtime-writes-give-up', // GRANT (0190 give-ups: runtime reads, never writes)` to
  `PINNED_UNCLASSIFIED` in sorted position (after `ledger-put-execute`) and update the tally in the comment
  above the list. Hand check for the pin, done here: no later migration touches the table or re-grants on it
  (only 0191 follows; POST-MERGE-PR1 part A confirmed it does not mention the table).
- I could not run the test (brief); this is from counting git objects, not from a run.

### B2. The supervisor's refusal never tells the operator why; the operations text and "Test it yourself" step 1 are false
- Where: `apps/api/src/staff-main.ts:30-35` calls `superviseStaffServices()`; the throw from
  `assertSeparateWorkerAccount` (`apps/api/src/staff-services.ts:66-78`) lands in `staff-main.ts:485-490`,
  `main().catch(() => ...)`, which discards the error and prints only
  "Staff service setup refused. Check the configured realm, database role and protected files."
- What is false: `docs/operations/staff-signin.md:52` "refuses at start, with a plain message"; the record's
  "Test it yourself" 1 ("refuses at once with a sentence naming the risk and the two ways out"); claim 1's
  "(any other value accepts nothing and says so)". The sentence exists only when the function is called
  directly, which is all `test/unit/staff-services.test.ts:107-113` does.
- Scenario: an operator whose service environment still holds the worker's logins (the shape the previous
  doc described) runs the documented `staff services`. It exits 1 with a line that points at the realm,
  the database role and files, none of which is the cause. Nothing names `STAFF_SERVICES`, the worker
  logins or `STAFF_SERVICES_SHARED_ACCOUNT`. The refusal itself is safe; the person cannot act on it.
- Smallest fix: make the refusal a named error class in `staff-services.ts` and print its message in
  `main().catch` (the message holds setting names only, never values: `:60-62`, `:69`). batch-246b already
  changes the same catch to print one named refusal (`CompiledReleaseRefusal`), so use the same shape to
  keep the merge simple. Add one test that spawns `staff-main.ts services` with
  `STAFF_SERVICES=identity,erp,worker` and reads the sentence from stderr (no database needed: the
  `services` branch runs before any setting is read).

## Medium (not blocking)

### M1. The check covers five setting names; the installer login beside an internet-facing service is still unnoticed
- Where: `staff-services.ts:60-62` (`held` = the worker's five `*_DATABASE_URL` names only), `:106-107`
  (children are denied every other `*DATABASE_URL` and `PG*`, which is the name filter the packet itself
  says "is not isolation").
- Scenario: the account's environment file also holds `STAFF_INSTALLER_DATABASE_URL` (needed by
  `staff bootstrap`, `recover-owner`, `contact-provision`: `staff-main.ts:70, 280`) or `PGPASSWORD`/`PGUSER`
  for the installer. `STAFF_SERVICES=identity,erp` starts with no refusal; a file-read bug in the ERP
  process reads `/proc/<supervisor pid>/environ` and has the installer login. Same reach as the finding
  this packet closes, different name.
- Smallest fix: `held` = every key the child filter would withhold from all listed services (any
  `*DATABASE_URL` not owned by a listed service, and `PGPASSWORD`, `PGUSER`, `PGPASSFILE`, `PGSERVICE*`),
  one more `assert.throws` in the unit test, one sentence in the doc.
- Cannot be detected by the supervisor at all, doc only: `staff worker` and `staff erp` started directly
  (two units, one account), or two supervisors under one account. The doc's "different account" covers it.
- `scanner` is not counted as exposed (`:39-43`; `scanner,worker` is asserted allowed at
  `test/unit/staff-services.test.ts:103-105`). It parses uploaded documents. Owner ruling 2.

### M2. An upgrade approved by its own author still goes live through `staff activate <attempt-id>`
- Where: `apps/api/src/staff-decisions.ts:215-255` (`activateDecisionAttempt`: lineage check, then the kernel
  on the verifier login; no approver comparison), reached from `staff-main.ts:118-136`. The new refusal is
  only in `customization-service.ts:3253-3286`, the worker's path.
- Scenario: `STAFF_WORKER_UPGRADES=hold` (the documented setting that leaves upgrades for
  `staff activate`), or an operator who runs `staff activate` after seeing the worker's refusal. The
  database rule (`0092:25`, terms `0163:9-34`) compares the approver with the release's maker and the
  listed changes' authors, not the upgrade's `authored_by`, so the approval exists and the operator command
  switches it. The kernel has no such comparison either: `release-activation-service.ts` never mentions
  `authored_by`, and the only approver rule in the migrations on this path is approver <> executing
  principal (`0007:570`, `0033:307`). An operator's hand is needed, so not a blocker.
- The control's claim text ("never goes live when its approver is the upgrade's own author") is wider than
  what is enforced; the record's "Not verified" does name the database rule as a follow-up.
- Smallest fix: the follow-up migration the record names (add the upgrade's author to
  `staff_release_terms` and compare it in `staff_release_target`), which closes both paths and stops the
  dead approval being created. Until then narrow the claim to "through the staff worker".

## Low

L1. The Customize notice does not say which change. `packages/postgres-provider/src/staff-field-preview.ts:143-156`
returns `reason, failures` only; POST-MERGE L1 asked for "a fixed sentence plus the attempt id". With the
fixed sentence, two give-ups look identical and the owner has nothing to quote to the operator. Fix: return
and show the attempt id (already a column) or the change's name.

L2. The worker log, now the only place the detail lives, loses what an operator needs. `staff-decisions.ts:536-562`
drops every quoted value and logs no stack. A missing release file logs "ENOENT: no such file or directory,
open <value> code=ENOENT"; a code bug logs "Cannot read properties of undefined (reading <value>)" with no
location. Paths and identifiers in the operator's own log are not secrets. Fix: add the error name and the
first two stack frames (file:line only), and keep path-like quoted values.

L3. Redaction gaps (log only). `:542` requires a word boundary before the keyword, so `PGPASSWORD=...`,
`db_password=...`, `api_key: ...` pass through (`_` and letters are word characters). An address with no
scheme (`user:pass@host:5432/db`) passes `:540`. `WAITING` reasons are logged raw by design
(`:575-579`, written at `staff-main.ts:196-206`): they can hold a host or login name
(`getaddrinfo ENOTFOUND <host>`, `password authentication failed for user "<login>"`). Never stored, never
shown to a person. Fix: drop the leading `\b` on `:542`.

L4. A give-up write that fails for a lasting reason is reported every pass in the log and never on Customize
(`:390-401`). That is the right trade against stopping the pass; say it in the doc line about
`STAFF_ACTIVATION_FAILED`.

L5. `docs/execution/ledger.md` has no HARDEN-1 row, and row 655 still reads "The deployment starts the staff
worker" while the default no longer does. Record sync at integration.

## Answers to the seven questions

1. Supervisor. Refusal logic is right for what it checks (`staff-services.ts:52-79`): worker beside
   identity/erp/contact in any order; any of those while one of the worker's five names is set (an empty
   value counts as set, the safe side); only the exact acceptance value passes. Not covered: M1. Default
   change: nothing else starts `staff services` (searched the tree: only `staff-main.ts:30`, the doc, and
   tests that set `STAFF_SERVICES=worker`, `test/postgres/staff-owner-activation-recovery.test.ts:116`), no
   image, compose file or unit; the unit test for the default was changed to match, correctly. Operations
   text: true except "with a plain message" (B2) and its silence on the installer login (M1). The
   `/proc/<pid>/environ` statement is true for one account on stock Linux.
2. Failure text. No route shows or stores raw exception text any more. `FAILED` from an exception is the
   fixed sentence (`:583-587`); the two in-code `FAILED` reasons are fixed strings (`:420-425`);
   `GIVE_UP_NOT_RECORDED` is fixed. `REFUSED` keeps `code: message`, raised only as
   `CustomizationServiceRefusal` or `ModuleStorageMaterializationError`, which are sentences written for
   people (the one wrapper, `customization-service.ts:3430-3434`, prefixes report labels to another such
   sentence). I looked for a refusal built from a caught error's text on the go-live path and found none:
   every `error.message` in `customization-service.ts` is either on a drafting path that answers the
   author's own screen (`:818, 1694, 1764-1768, 1821, 2305, 2410-2415, 2588`) or re-wraps a named refusal
   (`:4823`); `module-storage-materializer.ts` passes no caught message into `failure()` (`:7092-7097`;
   its one `error.message` use, `:7088`, is a test, not a copy); `previewReportIndexes` returns composed
   sentences (`report-index-build.ts:31-68`). I did not read every literal refusal sentence for embedded
   data values. Decision results carry no error text (`staff-decisions.ts:648-650`). The top-level catch
   prints a fixed line. Redaction: L2, L3. Enough to act on: L1.
3. Give-up write. Cannot loop a pass or throw out of it: the catch pushes a result and continues, the count
   stays, the next pass retries only the write (`:387-401`). It does not give up on anything new: counting
   is unchanged and `WAITING` still never counts (`:429-432`). The stored reason can no longer be blank
   (`:434`, `:470`). Lasting write failure: L4.
4. Upgrade author. Reuse is traced correctly: `draftUpgrade` takes an existing release for the root from
   `ensurePersistedRelease` (`composed-application-runtime.ts:1834-1876`, keeps that row's `created_by`) and
   records `authored_by = context.principalId` (`customization-service.ts:1114`); approver, maker and author
   are all principal ids (`staff-decisions.ts:188-190`), so the comparison is like with like. The SQL is
   right: with no upgrade the new term is false, never null (`:3255-3257`). The owner is not left without an
   explanation on the worker path: the refusal is counted, given up after five passes, and shown as
   "CUSTOMIZE_NOT_APPROVED: this change was approved by its own author" (`:3283-3286`). Dead approval and the
   operator path: M2. The forged journey proves the publisher clause and that nothing swapped; it forges the
   rows with triggers off, so it does not prove the reuse path is reachable or the notice the owner sees.
5. Equivalence. Exact for every string. `/0+$/u` and `withoutTrailing(text,'0')` both remove the maximal
   trailing run. `/^_+|_+$/gu` removes the maximal leading run, then the maximal trailing run of what is
   left; an all-underscore string gives '' both ways; empty gives ''. `0` and `_` are single code units, so
   surrogates and combining marks are untouched either way. Trim still happens before `.slice(0, 40)` /
   `.slice(0, 60)` in both callers, so stored unit ids and slugs are unchanged
   (`logical-field.ts:116-122`, `presentation-revision.ts:170-174`). Guide tour: `[^>]*` under `u` matches
   anything but `>` including newlines and lone surrogates, so the regex match is the first `<body` and the
   first `>` after it; if the first `<body` has no later `>`, no later one has either
   (`guide-tour.ts:131-134`).
6. Lockfile. Four hunks, all minimatch; override range only raised; `allowBuilds` and other overrides
   untouched. The integrity string for 11.0.10 matches the public registry, engines `20 || >=22` too.
   Cookies: `__Host-` names, `Path=/; Secure; HttpOnly; SameSite=Lax`, no Domain
   (`staff-protocol.ts:108-116`, names at `staff-erp-transport.ts:22-24`, `staff-identity-http.ts:30-31`,
   `contact-http.ts:44-45`): agreed, false positive. `evidence.yml`: no `actions/cache` step and no
   `cache:` input on any `setup-node`, and it uses no local composite action (the one that caches,
   `.github/actions/install-chromium`, is not referenced there); `contents: read`; every job gated on a label or on
   `workflow_dispatch`: agreed.
7. Controls. Five of six are genuine and admitted. Each mutation removes the thing claimed and the named
   assert reds for that reason (the GRANT mutation reds because the denial message changes to the trigger's;
   the upgrade mutation reds because the refusal sentence is gone). The sixth is genuine but not admitted:
   B1. No test was weakened: the changed assertions in the recovery journey follow the new fixed sentence
   and add a "raw text never on the page" check.

## Merge hazards

Trial merges (`git merge-tree`): batch-246b, STAFF-DRAFTS-1 and OWNER-SEAT-3 each conflict with HARDEN-1 in
`staff-decisions.ts`, `staff-signin.md`, `staff-services.test.ts`, the recovery journey,
`expected-red-live-target.test.ts`, `package.json` and `reachability-producers.ts`. The two packet branches
carry batch-246b's worker changes (their `staff-decisions.ts` differs from 246b's by about 20 lines).
- `describeRefusal` is rewritten on both sides. 246b returns `{reason: <raw message>, owner: INTERNAL_FAILURE}`
  and stores `failed.owner ?? failed.reason`. Keep one fixed sentence, keep HARDEN-1's `detail`, and do not
  let 246b's raw `reason` back into the logged result unredacted. Tests on each side assert a different
  sentence.
- 246b adds `recordWait` (a new write to `staff_activation_waits`) inside the loop with no catch: a failing
  wait write throws out of the pass, the fault L3 just closed for give-ups. Wrap it the same way at merge.
- 246b changes the give-up condition to `!swapped && failed.count >= limit`; combine with HARDEN-1's catch.
- 246b makes upgrade discovery depend on the owner's setting; its default is `automatic`
  (`0194_staff_activation_settings.sql:73-77` on that branch), so HARDEN-1's forged-upgrade step and its
  control still reach the publisher after merge.
- 246b's `main().catch` prints only `CompiledReleaseRefusal`; B2's fix must be added to that list.
- STAFF-DRAFTS-1 logs `JSON.stringify(describeRefusal(error))` for review requests; after merge that is the
  fixed sentence plus redacted detail, which is fine.
- `CLASSIFIED` and the pinned list must be recounted after each merge (B1 shows the number alone is not
  enough); `package.json` unit list order follows `reachability-producers.ts`.
- `customization-service.ts` and `staff-services.ts` merge cleanly; none of the three branches touches the
  `self_approved` query or the supervisor's check.

## Not checked

- No test was run. B1 is from counting, the rest from reading.
- The two minimatch advisories' version ranges, and that 3.1.5 is outside them (taken from the record).
- The code-scanning alert list (the record could not read it either); test-file alerts.
- That the reuse path is reachable through the product screens (only that the code permits it).
- Hosted CI for this SHA; `scripts/check-records.sh`; the record-claim head is `d9717a48b`, one commit
  behind the record commit itself.
- Migration 0190 beyond the statements the three controls mutate (covered by POST-MERGE-PR1).

## Owner rulings

1. M2: ship now with the worker-only refusal and schedule the migration, or hold upgrades
   (`STAFF_WORKER_UPGRADES=hold` does not help, since `staff activate` is the open path) until the database
   rule lands. Recommended: ship, schedule the migration next, narrow the claim meanwhile.
2. Whether `scanner` may share an account with the worker. Recommended: no; add it to the exposed list.
3. Whether the worker log may keep file paths and identifier names (L2). Recommended: yes; redact
   addresses and secrets only.
