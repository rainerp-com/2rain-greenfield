You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-249 from origin/packet/BATCH-248 (1ca9e937d or newer). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-249. TOPIC: the final integration of batch 249. You are the integrator. Critical (publishing, posting rules, approvals, migrations).
Merge, one merge commit each, by meaning:
1. origin/packet/PUBLISH-RETRY-1 (c9925e920, accepted; review below).
2. origin/packet/BATCH-249A (65325f046, accepted; review below).
3. origin/packet/BATCH-249B (TASKS-SURVIVE-3) and 4. origin/packet/BATCH-249C (POSTING-RULES-3 + INTERCOMPANY-REVERSAL-ASSET-1): their lanes are still working. Take each when its record's status line says BUILT; poll with git fetch every few minutes while you run gates on 1 and 2. If one is not BUILT 90 minutes after you start, finish without it and say so.
Merge origin/packet/BATCH-248 again before your final push: its CI may add fixes.
Owed fixes to do here: from the 249A review N1 (log the swallowed notice error, rethrow a cancellation) and N2 (the stronger I3 case); one spelling of the evidence-download pattern in ci.yml and both CI-EVIDENCE manifests (batch 248's).
Shards: let scripts/pack-postgres-shards.mjs place every file (171-176 are claimed twice), then node scripts/regen-shared.mjs. Migration numbers: next free after batch 248's 0209; renumber on collision and fix every reference.

LESSONS from batch 248's first CI run. Each of these cost a 35-minute run; do them before you say BUILT:
- `git diff --check origin/main HEAD` is clean (trailing blanks, blank line at the end of a file).
- The schema snapshot: your sandbox sorts text differently from CI's postgres image and swaps the two attest_booking_approval overloads. Use a cluster with the locale en_US.UTF-8, prove it by `check:schema` PASS on the unchanged base first, and only then regenerate. Never commit a snapshot whose diff shows moved but unchanged objects.
- When one packet changes a sentence, a refusal code or what a page shows, OTHER packets' tests still expect the old one. For every code or sentence that this batch changes or adds, git grep the old one in test/postgres, test/helpers and test/integration, and run each file that meets it.
- Run the long journeys on the merged tree: from-blank-sale, from-blank-purchase, staff-return-refund, staff-fresh-inflow, staff-booked-inflow, document-stock-issue, module-storage-transition, staff-approver-raise, fixed-assets-product, plus every PostgreSQL file that a hand-merged function serves. Two at a time at most.
Then all of: typecheck, lint, format check, ALL of test/architecture, the WHOLE unit suite, test:compiler, test:integration, expected-red validate, regen-shared --check, pack-postgres-shards --check, the union proof (scripts/dev/merge-test-union.mjs: no test lost or doubled). A test that is red only because of the sandbox is named with its reason and shown red on the base too.
Every record that comes in uncited says "CI tier: pending full" exactly; list them.
Record docs/execution/packets/BATCH-249.md: at most 80 lines, Status on line 3, "CI tier: pending full" on line 4; write BUILT only when the gates are done and their numbers are in the record (no placeholders). Push after every step.

===== REVIEW OF PUBLISH-RETRY-1 (ACCEPT) =====
VERDICT: ACCEPT c9925e920

# PUBLISH-RETRY-1 — round 3, delta only (r1 a3db42d13 and r2 1a4777600 kept as .r1.md / .r2.md)

Read `1a4777600..c9925e920` (code head 1ebed3bbd; the fix commit ea25d0665, the two merges, the two
control commits, the record) and a trial `git merge-tree` onto origin/packet/BATCH-248 (1ca9e937d).
Nothing was run. RVS = release-verification-service.ts, VL = verification-leftovers.ts,
CS = customization-service.ts, DVA = derived-value-admission.ts, CAR = composed-application-runtime.ts
(packages/postgres-provider/src), line numbers at c9925e920.

Nothing blocks. H3 is closed the way r2 asked, and I still find no way a person's record is archived.

## 1. H3: the new order is sound
The revision rule is gone. Per leftover (`#archiveProbeRecord`): read the row (revision r), read its
change documents again and compare with the proof string, then clear/archive at expected revision r.
- Edit committed before the row read, or between the two reads: its change document is in the second
  read (row and document commit together), proof differs, `VERIFICATION_PROBE_RECORDS_TOUCHED`.
- Edit committed after the second read: the row is no longer at r, the archive answers a conflict,
  `moved` re-reads and refuses as touched. An edit still in flight blocks the archive on the row lock
  and then fails its revision predicate the same way.
- A write with no change document before the row read (a header total refreshed by a line): archived
  at the revision just read, which is the point of H3. After the read: conflict, refused as touched for
  this try only; the next try reads the new revision.
- Header total refreshed by a PERSON's line edit: the probe header gets no document, so it is still
  archived. The person's line is not a leftover and is never archived; it stays live under an archived
  test header (r1 L5, unchanged). A person's line fill on a probe header writes a header document and
  is touched.
- The proof string (`changeDocumentsProof`, VL:113-123) has one entry per document, so any added
  document changes it; documents cannot be removed (insert-only table).
- A person's record archived: no. The archive list is still only records whose first document is the
  verifier's under a never-live release, with every document accounted for at archive time.

## 2. Stored-computation exclusion (`ownLeftoverRecordIds`)
- It leaves out, by record id, only this release's own proven leftovers (VL: `others` false, filtered
  to `releaseId`), built by the same `classifyLeftovers`. A person's row, a touched probe record, and
  another draft's leftovers are not in the list and still refuse. It is empty once the release has
  evidence or admission.
- Both approval-time callers pass it (CS:4423-4431 staff worker, CS:5010-5015); both run under the
  scope lock, as the verification context.
- The swap check is unchanged and leaves nothing out (DVA:390-401,
  `module_table_holds_live_rows`): a leftover still live at the swap refuses. Between the two, the
  release's check archives the leftovers before its scenarios or refuses, so no admission exists with
  them live.

## 3. Silent misses and parameter order
- `VERIFICATION_PROBE_LEFTOVER_CODES` is built from `Object.keys(VERIFICATION_REFUSAL_SENTENCES)`
  (CS:7094-7095); control `staff-codes-from-sentences`.
- `leadWithVerificationSentence` is on every admission call: the worker's
  `ensureReleaseAdmitted`/`admitReleaseVerifiedHere` (CS:4492-4524), approval (CS:5023-5040), upgrade
  staging `admitReleaseVerifiedHere` (CS:5133-5158); controls `staff-worker-sentence`,
  `upgrade-staging-sentence`.
- RVS:378-379 keeps `leftovers` then `beforePersist`; recovery runs first (RVS:392); the witness is
  called inside the returned persist step (RVS:442-451), so only after a successful cleanup and just
  before the evidence. That is 248B's own placement and is stricter than what r2 asked.
- One copy of the lock key string (VL:40); CAR:1663 takes it for both lock branches.

## 4. Controls and tests
- `m1-proven-revision` (re-pointed): disables the proof compare; the test edits a leftover as someone
  else (document plus revision) through the awaited fault hook after the proof and asserts it was not
  archived and the edit happened. Genuine.
- `two-starts-wait` (re-pointed): removes the lock on the no-timeout branch, the one start-up takes.
  Genuine. The lane saw its restored run fail once with three PostgreSQL runs on 4 CPUs.
- `h3-header-total-refreshed` puts the old revision rule back and is killed by the new combined-business
  kill test; `h3-proof-covers-every-document` and `stored-computation-leftovers-left-out` mutate the
  claimed lines. Read, not run red.
- No test is weaker: the docless-bump case became an edit-after-proof case with two added asserts.

## 5. Port onto origin/packet/BATCH-248 (1ca9e937d)
- BATCH-248 already contains the BATCH-247 and 248B tips this branch merged. Product code merges with
  no conflict, and the merged RVS, CS, CAR and DVA are byte-identical to this branch's. Nothing to
  port by hand in product code.
- By hand, list files only: ci.yml, package.json, run-matrix.sh,
  test/architecture/test-lock-observability.test.ts, test/helpers/reachability-producers.ts. This
  packet's six shards sit at 171-176 here; BATCH-249A takes numbers up to 172 and more of that range.
  Give the six the next free numbers after every merged batch, then `node scripts/regen-shared.mjs`
  (producer order, never appended by hand).

## Low, no action needed for this packet
- Only the "edit before the row read" timing is tested; the other two are by reading (section 1).
- No test shows a person's live row in the same table still refuses the stored-computation check on a
  retry (it does by reading: the exclusion is by id).
- A stuck other draft is visible only in the server log (the record's Ruling 4 defers the page).
- r1 L1-L3, L5-L8 stand.

## Not checked
- Nothing executed; no control run red by me.
- Whether a concurrent worker in the recovery can archive a line between a header's read and its
  archive (it would refuse as touched for that try); the plan groups totalled headers with their
  lines and the combined-business kill test is reported green.
- BATCH-249A's product code against this branch; hosted time of the six shards.


===== REVIEW OF BATCH-249A (ACCEPT) =====
ACCEPT 65325f046

Delta confirm of origin/packet/BATCH-249A at 65325f046: HOLD-EDIT-1 (b554085e1, my r3 ACCEPT) merged in 98adfeadc onto batch 248 (248B + 248A), with the owed fixes. Read: `git show --remerge-diff 98adfeadc`, `git diff 98adfeadc..65325f046` for the eight own commits, the record, and a trial merge with origin/packet/BATCH-247 (80fd6713b). Read-only; nothing was run, so every "holds" is by reading. Line numbers are at 65325f046.

Nothing blocks. Three Low notes (N1 to N3) and one clash for whoever joins 247 (C1), none from this packet's own code.

## 1. I1 to I9 in the merged code
- I1 shards: `hold-edit` is `postgres-171` (565 s), `hold-edit-customer-decide` is `postgres-172` (616 s); 154/155 keep only the batch's files. ci.yml has both run steps, package.json names 171 and 172 three times each (script + two aggregates). Done.
- I2 rung: `LINE_STOCK_HOLD_HISTORY_OPERATION_READER = 140` (`canonical-model/src/line-stock.ts:47`); both readers declared in `document-posting-engines.ts:218,221` and listed in `reader-rungs.ts:402-403`. No other reader at 140. Done.
- I3: `apply/lifecycle.ts:108-117`. The early `if (patch.stock) return null` is gone; only the hold re-derivation is skipped when `stock` is carried, and `cancelMarkProblem` runs on every path of the meanings branch before it returns. No return sits between `declareMeanings` and the booking check except the hold refusal on the no-stock path (the batch's own order). Done, correctly.
- I4: `apply/lifecycle.ts:289-292`. No `rederiveHoldsForMeanings` (the hold is derived once by `redeclareLineStock` afterwards), `cancelMarkProblem` kept under the `cancels` condition. Done, correctly.
- I5: one `customerDecisionStaffOnly`. I6: `move-meaning.ts` has this packet's "say so in the same change" sentence and the batch's `limitNamesCancelled`. I7: the drafter string carries both tails ("...open booking. On a record type whose lines take stock..."). I8: one 0203 classification (two mentions: map key and list). Done.
- I9: `change-member.ts:217-236,263-278`: a member with no states or actions is titled by what it carries; `stock` is added to the effects when carried; `change-set-preview.ts` uses the member-aware function for shown and unshown sections. A change with states or actions and `stock` keeps "Adds a stage" but lists Stock. Done.

## 2. M1 and M2
- M1 (`postgres-provider/src/line-stock-guard.ts:497-616`): candidates are built for every decide link of the record type and both choices; each carries the move's from-step and state field from the compiled effect (`compiler/src/projections.ts:1553-1556` writes `fromStateId` and `stateFieldId` on every transition effect). The record's stored step is read once and a move is noticed only when the record stands at its from-step. A move whose step cannot be read gets no notice (the door stays strict). Step changing in between: the read runs inside the transaction that holds the record row FOR SHARE (`document-attachments.ts`, `withRecord`), so the step and the slip read agree. PostgreSQL case added: record at Parts used with a slip put back to Ready reads no notice. Right.
- M2 cost: `customerDecisionCandidates` decides from the release with no database call; with none, no storage load, no role switch, no read (`document-attachments.ts:236-243`). Right.
- M2 savepoint (`noticeOrNothing`, `document-attachments.ts:1475-1493`): sound.
  - Role: the `SET LOCAL ROLE` happens after the savepoint, so ROLLBACK TO SAVEPOINT undoes it; on success the helper's own RESET ROLE ran before RELEASE.
  - Nothing lost or committed: the savepoint covers only the notice read; what the transaction did before (the row lock, events, commands) stands.
  - An aborted transaction never continues: after an error the code must complete ROLLBACK TO and RELEASE before returning; if either fails it throws the original error and the page fails.
  - The door: no migration changed by this packet's commits; `contact_decide` is declared only in 0127 and 0203; `contact_decision_edge` is 0205's. Unchanged.
- N1 (Low) what the savepoint hides: every error, with no log line. That includes a cancelled statement when the request deadline passes during the notice read (the page then answers after its deadline instead of 408) and the role-assumption assertions inside `withModuleRuntimeRole`. Neither can let anything through: the same role assertion already ran for the record read a few lines earlier in the same transaction, and the read writes nothing. Smallest improvement: log the swallowed error, and rethrow a cancellation.

## 3. L1
`newlyStaffOnly` (`apply/line-stock-edit.ts:182-197`): a decided move already on `leaveMoves` counts as joining when its from-step is in the new take steps and was not in the old ones, then goes through the same shared predicate. It can refuse only what compile would refuse anyway, so no ordinary change is newly refused. Unit case added (Decline from Asked; Asked becomes a take step). Closed.

## 4. Files not read in the merged tree last time
Read as the merge's change over the batch parent (`git diff 377c47e17 98adfeadc`); none had a hand edit except `line-stock.ts` (rung 140).
- `component-registry.ts`: only the notices field and panel lines. `patch.ts`: the `stock` member and the widened "at least one" refine; the batch's set schema is untouched. `index.ts`: two exports. `repository-hygiene.test.ts`: one unit file listed. `customize-screen.ts` (+143) and `line-stock.ts` (+301): this packet's additions only, no batch line removed (not re-read line by line; they are the text r2/r3 reviewed).
- `hold-writers.test.ts`: f7dacdf2's stricter assertion (refused when the hold is saved). `MOVE-KIND-1.expected-red.json`: one control re-pointed from the removed `rederiveHoldsForMeanings` call to `releasesWithCancels` in `redeclareLineStock`, same claim, same kind of mutant. Not weaker.

## 5. Re-pins and the language decision
- Reversibility census 190 to 194, none/outward 47 to 51; section-blocks golden: the only token that changes is one content hash, 14 times. origin/packet/BATCH-247 at 80fd6713b pins the same 194, 51 and the same hash (`fb5e5e34...`), and names the cause (FIXED-ASSETS-WIRING-1's four Tasks). Justified; the batch's own pins arriving by another road.
- `decisions/HOLD-EDIT-1.json`: one obligation kind, `...lineStock.host.hold.inFlight.$presence`, marked unobserved with the unit and PostgreSQL files that cover it. Same form as MOVE-KIND-1's decision. It is the standard record for an authored field outside the G2 corpus, not a relaxed check.

## 6. Controls
- `BATCH-249A.expected-red.json` (2): each `original` occurs once; the I4 mutant makes the change apply where the test asserts refused: genuine.
- N2 (Low): the I3 victim uses Visit, whose lines take no stock. Under the mutant the change is still refused, by "Choose lines of Visit that take stock" instead of the booking sentence, which is the declared red. The control is true to its clause, but the test never shows the dangerous outcome (a stock-taking type with a booking limit where the mutant applies the change). Worth one stronger case later.
- `hold-edit-decided-newly` re-pointed at the L1-edited line: same mutant (`beforeHost !== null`), original occurs once. The two controls that now also list the L1 case (`hold-edit-customer-decision`, `hold-edit-decided-from-step`) do kill it by reading: without the predicate's 'stock', or without a from-step, the edit applies. The I9 case added as a victim of the unnamed-hold control was not traced.
- N3 (Low): the M1 PostgreSQL addition sets the slip back to Ready by direct UPDATE. Fine for what it proves; it is not a state the app reaches by that road.

## BATCH-247 at 80fd6713b
- Its three product fixes (`capability-inserts.ts`, `verification-cleanup-order.ts`, `order-entry-fixture.ts`) touch nothing of HOLD-EDIT-1 or of these fixes. No clash in meaning.
- C1 (for whoever joins them): the trial merge conflicts in four files, none from this packet's code. `reversibility-census.test.ts`: comment only, same numbers; take 247's comment. `ci.yml` and the two CI-EVIDENCE manifests: 247 writes the download pattern `reachability-*[0]-...`, the 248 line writes `reachability-*0-...`; pick one form in all three files so the controls' `original` strings still match.

## Not checked
- Nothing was run; counts and timings are the record's. The record itself says the final-tree architecture re-run and the two PostgreSQL controls are "see the last commit".
- The Customer access panel on the full staff page in a browser.
- The 248A/248B content that arrived through the later merges (fc9592053, 9978a24ab).
- `customize-screen.ts` and `line-stock.ts` line by line in the merged tree.
