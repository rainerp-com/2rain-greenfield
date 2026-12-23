You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-248B from origin/packet/BATCH-248A (newest). Lane BATCH-248A is still finishing its gates: merge its tip again before your final push. Shared-file conflicts: take the batch side, then node scripts/regen-shared.mjs --after-merge <sha>. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-248B. TOPIC: integrate the next accepted packets on top of batch 248A. Critical (approval authority, money). You are the integrator: you renumber migrations, shards and rungs to the next free ones and regenerate what is generated. One merge commit each, by meaning:
1. packet/SOLE-OWNER-APPROVAL-1 (newest). Its r2 review below: the product code is sound; fix the two controls it names (author-reviews-own-design, role-self-approval-accepted) by narrowing the mutation as it says, the ADR sentence ("default until the owner rules", NOT an owner ruling), and the stale record lines. Its migration is based on STAFF-APPROVAL-MERGE-1's bodies: keep the newest body of every function re-created by both and move the manifests with the file. Run the 14 controls it lists and the 7 recorded ones on your final tree.
2. packet/CODE-SCAN-CLEAN-1 (fb2bfbe00 and its record, accepted; built on HARDEN-1).
3. packet/POSTED-FREEZE-1 (612054721, accepted). Shard 153 has three claimants: give posted-freeze its own next free shard in all five files. Re-run its unit classification test, posted-freeze and its 16 controls.
4. STAFF-APPROVAL-MERGE-1 r3 (below): check that BATCH-248A took its integration items I1 to I3; do what it did not.
NOT in this batch: TASKS-SURVIVE-1, -2, -3, OWNER-JOURNEYS-4 and -5, PUBLISH-RETRY-1.
Local gates on the pushed SHA: typecheck, lint, ALL of test/architecture, every unit and PostgreSQL file that the merges touched, expected-red validate, regen-shared --check, and the controls of every entry you re-pointed.
Record docs/execution/packets/BATCH-248B.md: at most 80 lines, Status on line 3, "CI tier: pending full" on line 4; each hand-merged function; the exact files and controls that are to run on GitHub; what is not proven. Push after every merge.

===== SOLE-OWNER-APPROVAL-1 r2 =====
VERDICT: REVISE 5bf6eae41

# SOLE-OWNER-APPROVAL-1 — second read

Subject `origin/packet/SOLE-OWNER-APPROVAL-1` at `5bf6eae41`. The packet's own change is
`git diff c8f238434..5bf6eae41` (`c8f238434` is the STAFF-APPROVAL-MERGE-1 commit merged last, in `e5d4bd89b`).
Read-only: nothing was run. Every "will red" or "will not red" below is from reading.

Short version: no production defect. Everything the first read asked for is done and I judge it right, with one
exception: two of the ten re-pointed controls will go red for a different reason than the one they declare, so
the controls run will fail them. That is a two-line fix. If the fix lane runs those two and they do red as
declared, I am wrong and this is an ACCEPT with nothing else open.

## Blocking

### B1 (remainder). Two re-pointed controls red at the wrong assertion

The runner requires each kill's `expected` to match the failure message of the killed test
(`test/helpers/expected-red.mjs:17-26`). The adapted tests put a new, unlabelled "alone" check in front of the
labelled refusal:

- `test/postgres/staff-owner-activation.test.ts:171-177`: `assert.equal(alone.terms.targets[0]!.ownApproval?.reason, 'sole-owner')`
- `test/postgres/staff-published-assignment.test.ts:1560-1567`: the same line.

| Manifest | Control | Mutation (0206 `staff_release_target`) | Declared `expected` |
|---|---|---|---|
| OWNER-ACTIVATION-1 | `author-reviews-own-design` | `IF item->>'maker'=p::text OR EXISTS` -> `IF false AND EXISTS` | `self-approved: the author reviewed their own design` |
| ROLE-PUBLISH-SIGNED-1 | `role-self-approval-accepted` | the whole `IF … THEN` -> `IF false THEN` | `the owner reviewed their own role` |

Both mutations skip the whole maker block, so the reader returns the design with no `ownApproval`. The "alone"
check then fails first with node's default `undefined !== 'sole-owner'`, and the labelled rejection is never
reached. The mutation is caught, but not for the declared reason, so the runner reports a wrong-reason red.
Neither control was re-run (record: "validated, not re-run here").

Smallest fix (keeps each control's meaning and its declared message): narrow both mutations so only the refusal
goes and the sole-owner grant stays. The two `RAISE` statements are adjacent, so one `original` covers them:
from `RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL=…` through the block's final
`RAISE EXCEPTION 'decision requires a separate approver'; END IF;`, replaced by `NULL; END IF; END IF;` and
`END IF;`. Then the owner alone is still offered the design with its record (the "alone" check passes), and with a
second approver the owner is offered it too, so the labelled rejection fails as declared. The alternative
(label the "alone" assertion and declare that message) is smaller but changes what the two controls certify.

Then run both red.

Scope of this finding, checked across every manifest at this head: no other control points at a definition 0206
replaces, every `original` occurs exactly once, and of the 33 controls that kill one of the three adapted tests
only these two have a mutant that changes what the owner alone is offered. (`role-without-storage-not-reviewable`
makes the role unreviewable for everyone, but its declared assertion at `staff-published-assignment.test.ts:1529`
comes before the new check.)

## The other eight re-pointed controls: live, same meaning

- OWNER-JOURNEYS-2 `purchase-author-reviews-own-design`: file moved to 0206, text matches once. Its test
  (`from-blank-purchase`, through `test/helpers/staff-passkey-review.ts:303-315`) has no "alone" check in front,
  so the declared rejection message is the first failure. Sound.
- OWNER-SEAT-2 `second-approver-authored-patch-refused`: `original` and `replacement` rewritten to the line that
  now ends `THEN`; the exemption it injects is the same one. Sound.
- OWNER-SEAT-3 `refused-decision-shown-not-applied`, `owner-seat-changed-terms-not-applied`; X42-S0
  `staff-registry-consume-kind`; X42-S2 `x42-s2-post-lock-expiry`: file moved from 0205 to 0206 only. The 0206
  `staff_apply_decision` body differs from 0205's by one declared variable and the one `ELSIF kind='customize'`
  branch (diffed), so the mutated lines mean what they meant. Sound.
- OWNER-ACTIVATION-1 `worker-picks-up-self-approved-row`: now removes the whole
  `AND (approving <> initiating OR (staff_own_approval IS NOT NULL …))` clause. Same meaning. Sound.
- OWNER-ACTIVATION-2 `publisher-activates-author-approved`: now removes the new four-line `if … throw`. Sound.

Every `original` occurs exactly once in its file at this head. `CLASSIFIED` is 1403 (1394 on the merged base plus
9 SQL entries of this manifest), consistent.

## M3: done

`publisher-own-approval-record` replaces `a.staff_own_approval IS NOT NULL` with `true` in
`customization-service.ts`. The killed test forges approver = author on attempt G after `undoG()`
(`staff-owner-activation-recovery.test.ts:438, 462-472`), so G is a design (no upgrade id, review patch set, no
own-approval record) and discovery picks it up because approver <> initiator. Under the mutant it is accepted
and the assertion `author-approved change went live` fails. Genuine by reading. Not run.

## The three newer controls, judged by reading: all genuine

- `sole-owner-recovery-counts` (`'pending' AND (` -> `false AND (`): step 10b builds a pending, eligible person
  with a live `recover` invitation; under the mutant the owner is offered the design and
  `assert.equal(recoveryRefusal, WAITS, 'a person re-enrolling a lost passkey did not count as the second person')`
  fails first. No earlier step depends on a pending person counting.
- `sole-owner-departures-named` (`staff_approver_departures(t,e,p)` -> `'[]'::jsonb`): the first affected
  assertion is the `removed as approver` loop iteration, message
  `the own approval does not name a person removed as approver`. Earlier comparisons strip `departures`
  (helper at test line 48-53), so nothing reds sooner.
- `sole-owner-history-shown` (`AND approval.staff_own_approval IS NOT NULL` -> `AND false` in
  `staff-field-preview.ts`): the blank-company test's last assertion on the served Builder page fails with
  `the Customize history does not say the change was self-approved`; the assertions before it do not read that list.

## Recovery counts, departures named, history shown: correct

- Recovery (`staff_design_approver_rows`, 0206): a `pending` account counts when it has an unretired `recover`
  invitation or any credential row, and passes the same authority call. Recover keeps memberships and
  eligibility, so the person keeps counting until they enrol or the owner removes them (`remove` is offered for a
  non-active person, 0205 `staff_reviewer_target`). Never-enrolled invitees still do not count. The owner is told
  why and what to do (HINT on the refusal, shown by the 409 handler and on the request line; names only reach
  an owner). Default is the safe side.
- Departures (`staff_approver_departures`): eligibility withdrawals of people with an account in this
  environment, and `deactivate`/`recover` audit rows for people eligible at that time, last 30 days, with who
  and when. Column names checked against 0004:40-49 and 0045:83-89. They are computed inside
  `staff_sole_owner`, so they are in the signed terms, copied to `staff_own_approval` by the trigger, and shown
  on the Decisions review. No wait is enforced, as instructed.
- History: `ownApprovedChanges` (last 5, on every drafting screen) and a mark on each line of Customize's change
  history, both read from the immutable column on the runtime login (table-level SELECT, existing policy).

## L items

Done: L1 (closed form `(…) IS NOT TRUE`), L2 (only `decision authority refused` means "cannot approve", anything
else re-raised), L6 (button "Approve, including my own change" for a mixed batch), L8 (help line: invite on
Staff, then name on Decisions), L4 and the no-wait default written into ADR-0006, L5 (history above).
L7 (the direct-insert check now requires `permission denied`, test line 528-535). Still open, all Low:

- L3. Lock order is unchanged (first read): epoch then account rows here, account row then epoch in deactivate/recover; the
  status read on the runtime login still takes these locks. Fails closed.
- N1. ADR-0006 heads the paragraph "No wait (owner, 2026-12-20)". The owner has not answered that question.
  Say "default until the owner rules".
- N2. Departures use a moving 30-day window and sit inside the signed terms. A departure recorded, or one ageing
  out, between the press and the verifier changes the digest; for `customize` that is `reviewed decision
  changed`, which is retried until the five-minute proof expires rather than recorded as not applied. The owner
  just presses again. Harmless, but untested.
- N3. The migration comment says revoking a company role "cannot remove an all-companies membership … so it is
  not a way". Checked and true: `staff_consume_membership` (0118:153-168) matches `legal_entity_id =
  proof.company_id`, which never matches an all-companies row. Not checked: whether a role itself can be revoked
  (`current_policy_roles.revoked_at`) by an owner action, which would stop a person counting without a departure.
- N4. The record is stale in places: claim 6 omits `departures`; Decisions still says "two more columns … 0203
  grant … 0204's body" (it is three columns, 0204 grant, 0205's body); the Controls section says 10 and lists 7
  names while the manifest has 11 (`publisher-own-approval-record` is not mentioned); the record-claim head is
  `e5d4bd89b`.
- N5. The plain 409 (now with the recovery hint) still has no test through HTTP.

## Merges: nothing lost, nothing doubled

- `5831f54a2` (fix lane `55d6932b8` + record lane `cbecc2987`) differs from the fix lane's side only in
  `db/schema.snapshot.json`; the fix lane regenerated it again in `f958fc53e`.
- `e5d4bd89b` (base merge) changes none of the packet's migration, manifest, test or service files.
- 0206 defines each of its 10 functions and its trigger once; each manifest name is unique; the new unit test is
  registered once in `package.json`, `reachability-producers.ts` and `repository-hygiene.test.ts`.
- 0206 is built on the current bodies: the status read equals 0204's (with `UNATTENDED` and `refusal_detail`)
  except the reviewer expression and three appended columns; `staff_apply_decision` equals 0205's plus the one
  branch. Shard is now `postgres-160`, free on this tree.

## Controls still to run (14; none of these has been run on this head)

New: `sole-owner-recovery-counts`, `sole-owner-departures-named`, `sole-owner-history-shown`,
`publisher-own-approval-record`.
Re-pointed: `author-reviews-own-design` and `role-self-approval-accepted` (after the B1 fix),
`purchase-author-reviews-own-design`, `second-approver-authored-patch-refused`,
`refused-decision-shown-not-applied`, `owner-seat-changed-terms-not-applied`, `staff-registry-consume-kind`,
`x42-s2-post-lock-expiry`, `worker-picks-up-self-approved-row`, `publisher-activates-author-approved`.
The record says the first seven `sole-owner-*` controls ran red 7/7; `sole-owner-recorded-reason` and
`sole-owner-seat`/`-nobody-else` had their text changed by the fix lane, so confirm that run was on the final text.
Also run `test/architecture/expected-red-live-target.test.ts` (the record notes a base-branch failure there).

## Integration items

1. STAFF-APPROVAL-MERGE-1 is two commits past what is merged here (`2ce03dcb2`, `210aaed12`): a record edit and
   `test/architecture/record-creation-writers.test.ts`. No migration or service change; merge once more.
2. Migration number 0206 and shard 160 are provisional: `claude/batch-247` already has
   `0204_bank_completion_review` and `0205_booking_move_open`. On renumbering, the eight manifests that name
   `0206_staff_sole_owner_approval.sql` move with it, and so do the "0204/0205" references in its comments.
3. Land after STAFF-APPROVAL-MERGE-1, never before: the migration replaces that packet's `staff_apply_decision`
   and drops and re-creates its status function.
4. Any later packet that re-creates `staff_release_target`, `staff_apply_decision` or
   `staff_review_request_status` must start from 0206's bodies, and takes these 13 SQL controls with it.
5. `CLASSIFIED` (1403 here) and `db/schema.snapshot.json`: regenerate, do not merge by hand.

## Not checked

Nothing was executed. Not read: the unit tests' contents, `staff-second-approver.test.ts` under the OWNER-SEAT-2
mutant beyond the mutated line, the schema snapshot, STAFF-APPROVAL-MERGE-1's own changes. The open owner
question (a wait after removing the only other approver) stays open; the code keeps no wait, recorded and shown.
The branch head was still `5bf6eae41` when I fetched again at the end.


===== STAFF-APPROVAL-MERGE-1 r3 =====
VERDICT: ACCEPT 210aaed12

# STAFF-APPROVAL-MERGE-1, third read (final)

Reviewed: `origin/packet/STAFF-APPROVAL-MERGE-1` at 210aaed120a04c8c8a30d076dc9f96f2aafe74a3, only what changed since d1633bd9c (22 files, +443/-89). Independent reader; I did not write this code. Read-only in `~/2rain-fix242` (fetch, show, diff, log). One thing beyond reading: I extracted `db/migrations`, `test/evidence` and `expected-red-live-target.test.ts` with `git archive` into the scratchpad and ran that one architecture test with plain `node` (no pnpm, no database), to answer the "unclassified" question with a measurement instead of a count.

No production defect found. The three false or dead controls from r2 are fixed. One sibling control (STAFF-DRAFTS-1's copy of the admission control) is now dead because of this packet's round-2 witness check; it is a two-line fix and is integration item I1, not a block.

## 1. The two merges (c8f238434, 210aaed12): nothing lost, nothing doubled

Two sessions worked from f29b5e702:
- Session A: c5f5fa90c, record only (3 lines: gates, 15/15, record claim).
- Session B: dca2fd850, 34fd51964, 6bb9fdb9d, 5bb986ed5 (R2, R3, R4, doc), then 2ce03dcb2 (record + `record-creation-writers.test.ts`).

Checks:
- `git show --remerge-diff` is empty for both merges: git merged them without a conflict and nobody hand-edited the result.
- c8f238434 differs from 5bb986ed5 by exactly session A's 3 record lines; from c5f5fa90c by exactly session B's 19 files (same stat as f29b5e702..5bb986ed5).
- 210aaed12 differs from 2ce03dcb2 by exactly session A's 3 record lines; from c8f238434 by exactly 2ce03dcb2's two files.
- The record has no repeated line or section. Each manifest entry's `original` still occurs exactly once (291 entries that target files this packet changed, 0 bad, at 210aaed12; 709, 0 bad, on BATCH-248A).

## 2. r2 items

**R1 (control did not parse): fixed.** `witness-comparison-required` now replaces `if (existing.resultSetDigest !== (await witness.read()))` + `throw` with `if (false)` + `throw`. That parses and removes only the comparison. Kill unchanged ("the worker accepted well-formed evidence it did not produce"), which is the path I traced in r2. Lane ran it red.

**R2 (dead control, duplicate check): fixed.** The TypeScript competing-plan query is gone; the SQL pre-check (`platform.staff_preparation_refusal`) now runs at the place the duplicate stood, before the stored-computation check and before any generation is recorded. Same states, same live release, so the author gets the same ANOTHER_REVIEW_PENDING at the same point. `builder-pending-competing` now mutates the SQL clause (drops the "before staging" half, `0204:432`). I could not run it; by reading, the mutant lets the worker go on to stage storage for the second field, and the test's `assert.rejects(..., {code:'CUSTOMIZE_DRAFT_STALE'}, 'a competing field reached storage')` reds with its declared sentence if the outcome is anything but ANOTHER_REVIEW_PENDING/STALE. Whether it is something else depends on the materializer refusing a second plan (STORAGE_REFUSED); the lane says it measured the kill, and that is consistent. `CLASSIFIED` moved 1393 -> 1394 for it, correctly (see 4).

**R3 (dead control): fixed, and my r2 reading was wrong on one detail.** I said the second pass should report an empty list; the lane measured that it reports the one staged decision as `prepared`. The test now captures the second pass and asserts `['prepared']` and that its preparation id is the staged one. The mutant (lookup removed) reports a refusal instead, so the control reds with "the second pass did not find the one staged decision of this upgrade". Genuine.

**R4 (error page at the default setting): fixed.**
- With `no-storage`, a saved change that adds storage is no longer offered "Send for review"; the saved notice is followed by the sentence (`data-review-withheld`). One private check (`#storageReviewWithheld`) serves both the offer and the press, so they cannot disagree.
- A press from an old page gets the normal page with status 409, "Not sent for review", the sentence, "Nothing was sent; the saved draft is kept." No request row is written (test asserts 0).
- The same mapping (`staffReviewNotSent`) covers the two limits, already-sent and unavailable, on the field, refund and role screens. I checked the role and refund screens do show it: their slot renderers return `undefined` for `draftBanner`, so the shared banner renders the sentence.
- Text is HTML-escaped (contract test covers it). A stale draft keeps its 409 page; a role no longer delegable keeps its 403.
- The lane reports the old behaviour as 403 "Access denied", not the 500 I read in r2. Either way the author got no sentence, and now does. (The new test's comment still says "generic error page"; the record says 403. Wording only.)

Small things, none blocking:
- `staffReviewWithheld` runs after the draft is saved. If its release read fails (database blip), the save answers with an error although the draft was kept; saving again returns "reused". Acceptable.
- `test/architecture/record-creation-writers.test.ts` now lists `composed-application-runtime.ts` (1 insert, 0 records, platform rows). Correct classification.

**Doc:** `staff-signin.md` now names the two ways into the leftover-column state that `no-storage` does not cover (an upgrade staged whose verification then fails or whose worker is killed; Withdraw while the worker prepares, with `on`). That was my r2 L-b.

## 3. Are the claims and the 15 controls genuine now?

Yes for the 15 in `STAFF-APPROVAL-MERGE-1.expected-red.json`, by reading:
- All 15 `original` strings are live and single. The three touched since r2 are right: `witness-comparison-required` (above); `worker-verifies-forged-admission` (kill re-declared: a worker that skips its own verification writes no witness, so the inserter refuses the very first review; claim reworded to say that; the forged-evidence case itself is carried by `witness-comparison-required`); `storage-reviews-off-by-default` (now mutates the shared check, two kills: "sent" in the service test, "offered" in the screen test; both tests are in the one file the control runs).
- The two re-pointed sibling controls (`builder-pending-competing`, `upgrade-staged-once`) are genuine as described in 2.

What the record does not show: the 15/15 run is at f29b5e70, before R2 to R4 landed. The record says R2 and R3 were measured and that the storage-off control "also kills on the screen test", but gives no run at the final code. See I3.

**One control is now dead, in a sibling manifest (I1).** `worker-trusts-runtime-admission` in `STAFF-DRAFTS-1.expected-red.json` is the same mutation as `worker-verifies-forged-admission` (always `ensureReleaseAdmitted`). `ensureReleaseAdmitted` never writes the worker's witness, so since round 2 the inserter's witness check refuses every preparation under that mutant. In `staff-review-requests.test.ts` the first worker pass is at line 177 and its assertion (178-182) fails with `JSON.stringify(prepared)` as the message, long before line 552 where the declared sentence "the worker trusted a candidate the runtime login admitted" lives. The lane fixed exactly this for its own copy at f29b5e702 and did not touch the sibling (its record says STAFF-DRAFTS-1's controls were not re-run). The control still goes red, but not for the declared reason, so the expected-red runner will report FAIL when it runs it. Not run by me; read from the code and from the lane's own measurement of the same mutant.

## 4. `upgrade-inserter-verifier-only` "unclassified"

Not so at 210aaed12. The pin is there (`expected-red-live-target.test.ts:844`, in sorted position), `CLASSIFIED = 1394`, 27 pins, 1421 migration-targeted entries (1394 + 27). I ran the test from an extracted copy: "every migration-targeted expected-red control mutates the live definition" passes at 210aaed12, and also at SOLE-OWNER-APPROVAL-1's tip 5bf6eae41 (pin present, 1403 + 27 = 1430). BATCH-248A has it too (line 846, renamed to 0207, 1432 + 30 = 1462).

So that lane's note is stale or was taken on an older tree: the merge cfb4fef1c had dropped the pin and 542fa153d put it back. If any tree still shows it, the one-line fix is to add this line to `PINNED_UNCLASSIFIED`, between `tax-no-table-grant` and `work-log-read-not-for-customers`, leaving `CLASSIFIED` alone:

`'upgrade-inserter-verifier-only', // GRANT (0204 upgrade inserter, pre-check and evidence witness to the verifier only; nothing later grants them)`

(On a batch that renumbers, the comment says 0207.)

## 5. What BATCH-248A must still take

Nothing. `origin/packet/BATCH-248A` at 7d5fecbbd already contains 210aaed12 (the merge base of the two is 210aaed12 itself; its tip is "Merge packet/STAFF-APPROVAL-MERGE-1 (210aaed12) into batch 248A"). Every commit is an ancestor: 12c246ba3, f29b5e702, c5f5fa90c, dca2fd850, 34fd51964, 6bb9fdb9d, 5bb986ed5, 2ce03dcb2, c8f238434, 210aaed12. In the batch the packet's files differ from 210aaed12 only by the batch's own work (migrations renamed 0207/0208, shards 165 to 168, other packets); the manifests differ only in the migration file name.

For reference, SOLE-OWNER-APPROVAL-1 (5bf6eae41) has everything up to c8f238434 and lacks 2ce03dcb2 and 210aaed12 (the `record-creation-writers` classification and 3 record lines). It gets them through the batch.

## Integration items (for the 248A integrator; none blocks)

- **I1. Dead sibling control, two lines.** `test/evidence/STAFF-DRAFTS-1.expected-red.json`, entry `worker-trusts-runtime-admission`: set the kill's `expected` to "the worker did not verify the candidate itself, so the inserting function found no witness for its evidence", and in `test/postgres/staff-review-requests.test.ts:181` replace the message `JSON.stringify(prepared)` with that same sentence (reword the claim to match, as the lane did for its own copy). Run that one control once. If STAFF-DRAFTS-1's manifest is new against main, the batch PR's on-demand job will select this entry and fail on it, so fix it before opening the PR.
- **I2. Record claim is one step behind.** The record claim's head is f29b5e702 and its `changedPaths` lacks three files changed after it: `apps/web/src/staff-refund-screen.ts`, `apps/web/src/staff-role-screen.ts`, `test/architecture/record-creation-writers.test.ts`. Point the claim at the final code head and add the three paths (or let the batch record carry it). The "Gates" heading also still says "code head f29b5e70".
- **I3. Run the controls at the final code.** The 15, plus `builder-pending-competing`, `upgrade-staged-once` and the rest of OWNER-SEAT-3's and STAFF-DRAFTS-1's manifests, have no recorded run at 210aaed12. The batch PR's on-demand expected-red job is the place; no separate run needed beforehand.
- **I4. Wording.** The R4 test comment says the old press ended in the generic error page; the record says 403. Make them agree. r2's small items still open: no control for the upgrade pre-check (L-c), stale "migration 0201" in OWNER-SEAT-2.md (L-e).
- Unchanged from r2: the integration notes for PUBLISH-RETRY-1 and BATCH-247A. I did not re-read how 248A resolved them; that belongs to the batch's own review.

## Not checked

- No PostgreSQL or browser test was run by me. Every "kills as declared" above is by reading plus the lane's stated measurements, except the live-target test in 4.
- Hosted CI for this branch (none dispatched, per the record).
- The batch's own resolution of this packet against STORAGE-RETIRE-1, HARDEN-1 and the 247 packets.


===== POSTED-FREEZE-1 r2, section 3 =====
 batch-247 and LABOUR-COST-1

origin/claude/batch-247 is now at cac1fd58e (one commit past 87fbf8cc0). `git merge-tree`:
- With batch-247: conflicts in `.github/workflows/ci.yml`, `package.json`, `scripts/run-matrix.sh`, `test/architecture/test-lock-observability.test.ts`, `test/helpers/reachability-producers.ts` - all shard and test lists. MRI, `ai-draft-kinds.ts` and the rest merge cleanly.
- Shard 153 collides: batch-247 puts `hold-writers.test.ts` on postgres-153 (386 s) and uses 153-164. posted-freeze must move to the next free shard (165 today) in all five files and its header line; do not share 153 (386 + 300..581 s is over the 480 s budget).
- By meaning: batch-247's linked move now re-derives lines and totals through `prepareMutationOnClient`, so it meets the freeze and M1; a calculation value M1 dropped is not in the prepared patch, so nothing is re-derived from it. Its new hold checks sit in the transition branch before the freeze call; order does not matter (both refuse). 0203 replaces `platform.contact_decide`: still a state-only UPDATE through a declared edge, as 0127. It does not touch the posting, open-item or tax schemas, `posted-amounts.ts`, `plain-refusals.ts` or the `plainSentence` lines.
- Controls in the merged tree: all 15 POSTED-FREEZE-1 originals and the REVERSE-1 one still occur exactly once; all 269 other manifest entries on the files this packet touches still occur exactly once; no other manifest uses a `freeze-` name.
- With LABOUR-COST-1 (c310df656): conflicts in `package.json`, `test/helpers/reachability-producers.ts` (lists) and in `test/helpers/builder-fulfillment.ts` and `test/postgres/stock-issue-cost-object.test.ts`, which are not this packet's files: they came in with batch-246b / UI-GAPS-1, so that port is LABOUR-COST-1's against the batch. LABOUR-COST-1 also moves `stock-issue-cost-object` to postgres-153 (third claimant) and adds migrations 0203/0204, which collide by number with batch-247's 0203/0204. It does not touch any freeze file or schema; its `line-totals.ts` change is a permission predicate, not a total's shape. Merged-tree control check: 0 drift of 267 + 16.
- After either merge: re-run the unit classification test, `posted-freeze` on its new shard, and the 16 controls.

## 4. Owner ruling wanted

- M-a: after a calculation is revised, may a field it no longer reads change on a document issued under the old version? Recommended: accept as a known limit now, record it, close it in the hardening week.
- M-b: should a revised calculation's non-posted outputs also stand on an issued document? Recommended: yes (three lines), so one record never shows two versions.

## 5. What I did not check

- Anything by running. M-a and M-b are read, not seen.
- The five executors r1 did not read statement by statement (only that no new one appeared and the list is complete by grep).
- `applyLogicBlockUses` itself (whether a calculation's value always replaces a submitted one); the gateway side of import, workflow and AI; whether an application type can also be an item's line type.
- The parent guard r1 relied on for links (L-b) beyond seeing the call sites; lock order of the extra `documentIsPosted` read inside M1; typecheck; shard times; the fixture file beyond the names the test uses.
- The settlement document family and stock documents' own rules; POSTING-RULES-1 (r1's port notes stand).
- Whether the lane's "run red and restored" claims are true: I checked the mutations and kills are well-formed and unique, not that they red.
