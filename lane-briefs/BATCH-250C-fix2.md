You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/BATCH-250C (git switch packet/BATCH-250C; its tip is 4086f0b6f), and FIRST merge origin/packet/BATCH-250 into it, following section 5 of the review below. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-250C, fix round 2. Critical: storage materializer and migrations. The round 2 review below (REVISE) is binding and written for you. The round 1 review is in the packet record's history; you do not need it. Do, in this order:
1. JOIN: merge origin/packet/BATCH-250 (it holds main with batch 249, 250A, 250B, FIELD-ID-CHOICE-1, TIME-ZONE-DATA-1) and resolve every conflict and silent trap exactly as section 5 says: only ONE new migration remains and becomes 0219; re-point the nine controls; regenerate shards, CLASSIFIED and the schema snapshot (en_US.UTF-8 cluster). Push that join as its own commit before you change behaviour. If packet/BATCH-250 moves while you work, merge it again once, before your final gates. Never push to packet/BATCH-250.
2. D1 (must fix): decide by OBJECT, the first form in "Fix expected". Tests (a) to (e) and the new control with its own kill string.
3. D2, all four points, including the author's line on the request list. If staff_review_request_status must change, re-create it in 0219 from its 0209 body with its grant unchanged. For point 4 choose the smaller honest fix: say on the page what works; do not build a re-send path.
4. D3: read the generation state again after the pointer lock and treat "not ready" as the existing outcome; a PostgreSQL test for the order the review describes. D4: the 5 s lock limit; no existing limit is raised.
5. D5: refuse a target that names a column with a checkpoint from a failed release, if that is under about 40 lines; else record it as a named follow-up.
6. Section 3, each line: fix it or answer it in the record in one line. A test must read the words the owner sees, not only the query result.
7. RECORD: bring it up to date (controls count, snapshot locale, the longer "Ready to switch on by default: no, because ..." list including failed upgrade go-lives left at ANOTHER_REVIEW_PENDING). Do NOT change that default. Add a short "Fix round 2" section; stay within 80 lines.
Never drop a column or table that ever held a record. No new or wider grant: if one is needed, STOP and say why. After the join, run what the last paragraph of section 5 lists.
HANDOVER FROM ROUND 1 (branch tip 4086f0b6f; last code commit a1466dbed; the record says STOP, your work finishes it):
- Control in-flight-tables-never-converged failed on GitHub run 50906046807 only because its mutation also stops "no choice option is abandoned while an in-flight plan cannot be read (S4)" in test/postgres/module-storage-in-flight-guard.test.ts. Not confirmed yet: run it, confirm the extra kill comes from the mutation itself, then declare it with its real failure text. The other 18 of 19 passed there.
- settle-waits-for-switch: its unmutated settle test went red once on a loaded laptop after about 65 minutes, cause not captured; it passed on GitHub. Look for a real timing hole (D3 and D4 touch the same code) and say what you found. Do not just re-run it.
- Never run after round 1, so run them: expected-red-live-target, staff-revise-after-lapse, staff-field-preview, staff-storage-refusal, staff-review-requests, module-storage-retired-generation, module-storage-retired-cost-first-party, module-storage-revise-after-refusal, and the unit, compiler and architecture suites.

===== REVIEW BATCH-250C, ROUND 2 =====
VERDICT: REVISE a1466dbedad791693f2fce3847b0f7e501d19d49

# BATCH-250C — critical re-read, round 2, written for a fix lane that has not seen this review

Subject `origin/packet/BATCH-250C` at `a1466dbedad791693f2fce3847b0f7e501d19d49`, which was still the branch tip
when I finished (no later commit). Fix diff `2d741e863..a1466dbed`, 15 files. Read-only (`git show/diff/grep/merge-tree`);
**no test, control or container was run by me**. *Traced* = I followed the code line by line; *inferred* = one
link not read. The packet record was not updated yet and is not judged.

Short names: `mat` = `packages/postgres-provider/src/module-storage-materializer.ts`, `cs` =
`customization-service.ts`, `ras` = `release-activation-service.ts` (same folder), `0216` =
`db/migrations/0216_staff_settle_failed_go_live.sql`, all at the subject.

On the framing: the task names "sibling release" as a route to try, so I was steered to D1. The trace stands by
itself, and it is the same harm round 1 rated MEDIUM, reached by a neighbouring path the round 1 fix does not
cover. Round 1's own fix text ("decide per target release") was too narrow; the lane did what it was asked.

One small fix decides the verdict (D1). Everything else is LOW.

## 1. Round 1 findings

| Item | State | Where |
| --- | --- | --- |
| S1 sibling **generation** of one release | Fixed | `mat:4576-4596` joins on `target_release_id`; skip at `mat:4698-4720`; harness test and staff-path test; control `sibling-generation-never-accounts` |
| S1's harm through a sibling **release** | **Not fixed** | D1 below |
| S2 cut backfill counted as attempted | Fixed as asked | `mat:4664-4682`, read after the company scope is set (the checkpoint table is under forced row security, 0025); test and control are real. D1 reopens it, and see D5 |
| S3 settle against a switch | Partly | `0216:268-273` takes the pointer `FOR SHARE`: a switch that holds the pointer first is now read. The other order is still open, D3 |
| S4 unreadable in-flight plan | Fixed | `mat:1822-1825` abandons no option while any in-flight plan is unreadable; wider than asked, and it fails closed |
| S5 settle tells the owner | Partly | `0216:295-314` writes the row for every settled approval. The screen shows it only while the fence is unchanged, and other sentences beside it are untrue, D2 |
| S6 own company only | Fixed | `0216:251-253` and `0216:263-267`; an unset scope answers nothing; two controls. The guard has the same strength as the sibling readers (it trusts the session setting) |
| J2 go-live half | Fixed | `apps/api/src/staff-decisions.ts:657` (`WAITING_CODES`); checked before the refusal class; the wait is shown to the owner after the usual number of passes; test with retry limit 1; control |
| Controls: AMBIGUOUS / switched attempt | Fixed | `settle-never-a-switched-attempt` (uses `SWAPPED`; the same clause covers `AMBIGUOUS`). The receipt, history and pointer clauses still have no control of their own; the "went live is left alone" assertion was added |
| Controls: shared kill string | Fixed | `settled-go-live-no-root` now asserts the reader itself |
| Ruling: snapshot from en_US.UTF-8 | Claimed in the commit; the diff touches only the two changed functions, consistent with it. CI's `check:schema` decides |
| Ruling: failed upgrade go-lives and the longer "no" list | Not yet in the record. Must be there before the join |

## 2. Defects to fix

### D1 (MEDIUM, traced) — a failed go-live that tightened a live table is still accounted, through another release that names the same field

**What is wrong.** A retired plan explains *everything* its design expects, not only what it could have built.
`buildInertCatalog` (`mat:5138`) merges the plan's record type and accepts every constraint, index, trigger and
column that design expects (`retiredPlanAdditions`, `mat:5296-5397`; accepted in `compareCatalogCollection`,
`mat:5671-5688`). A plan that never entered go-live cannot have added a check, a foreign key or an index to an
existing table: those steps run only inside the approved attempt (`inAttemptOnly` / `deferredOnlineFamily`,
`mat:8321-8326`). So when such a check exists, some other release put it there, and the never-attempted plan
must not explain it. The new per-release rule (`mat:4698`) leaves out only the release that failed. Any other
retired release with the same field still explains what it left.

Physical names are digests of the field ID (`compiler/src/storage.ts:3477`), and the field ID comes from the
label (`customization/src/apply/field.ts:181-189`), so the same label is the same column, check and index in
every draft and in every company.

**Failing scenario (staff path, change kinds drafted today).**
1. An author sends a choice field "Latch state" (Up, Down) on Location. The review lapses or is withdrawn. The
   worker expires it. Release C1: never attempted.
2. Any other change goes live. "Latch state" must be drafted again on the new base, so it is a new release C2.
   (An unchanged redraft on the same base reuses the first release, `cs:3293-3328`; that is the S1 case.)
3. C2 is approved. Its go-live adds the check to the live, shared table and then fails for good. The worker
   settles it.
4. The next storage check: C2 is named and skipped. C1 is an ordinary refused plan, goes into `targets`, and
   expects the same column and the same check. Nothing is surplus, so the sentence about C2 is never printed
   (`mat:4441-4447`). Every company's preparation passes over a tightened table no live design declares.

It works in the other order too (C2 fails first; a later draft that names the same field is prepared, which is
right because that draft explains the check itself, and then lapses: from then on it explains C2's leftovers
for good), and with C1 belonging to **another company** (the retired plans of all companies are read).

**What it can cost.** With a unique field: C1 unique, lapsed; C2 unique, its go-live builds the unique index and
fails; C3 the same label and type, **not** unique. C3 is prepared and goes live green, because C1 "explains"
the index. A person then saves a second record with the same value and the save is refused by a rule their
design does not have. Without C1, C3 is refused and names C2, which is what the packet promises. (The last
step, the index refusing the save, is PostgreSQL's own behaviour; I read the plan side, I did not run it.)

**Fix expected.** Decide by object, not only by release. While reading retired storage, collect the exact
physical names of what every never-live, non-root release applied **inside an attempt** other than a generated
column (`module_storage_element_applications` with `attempt_id IS NOT NULL` joined to `module_storage_elements`,
kind not `addColumn`), plus the column of any backfill that has a checkpoint. Hand that set to
`buildInertCatalog` and never add one of those objects to `accepted` (both places: the merged path and the
"plan alone" path for conflicting tables). An object an accounted live root claims is compared with that root
as today and is not affected. A narrower alternative with the same effect: let a never-attempted plan explain
only what its own `preApprovalInert` steps build. Do not simply drop every plan that shares a table with a
failed release; that would refuse ordinary leftovers.

**Tests** in `module-storage-in-flight-guard.test.ts`, each asserting "changed stored tables before it failed":
(a) C1 = Gate and Memo, prepared and expired; C2 = Gate alone, through `goLiveThroughAttempt(..., {
failBeforeSwap: true })`, failed for good; (b) the reverse order; (c) C1 in `harness.otherCompany`;
(d) the unique field above, where C3 without `unique` must be refused; (e) the cut backfill of S2 with a
never-attempted sibling release. Add one expected-red control that removes the new exclusion, killed by (a),
with its own kill string. Keep `sibling-generation-never-accounts`.

### D2 (LOW, traced) — the owner's notice is missing in one case and untrue in others

1. **Another change went live first: nothing is shown.** The settle writes "Another change went live before
   it, so the staff worker closed it." (`0216:307`), but the screen reads only give-ups whose approval still
   names the live fence (`staff-field-preview.ts:210`, `approval.expected_fence = $3`). In that case the fence has
   moved by definition, so that sentence can never appear. The lapse notice also disappears as soon as anything
   else goes live. Scenario: two changes are approved on one base, one goes live, the other is closed and
   nobody is told.
2. **The author's own line keeps saying it will go live.** `staff_review_request_status` (0209:317) answers
   `APPROVED` for ever once an approval exists, so the list says "Approved. The staff worker makes it live; ... if
   it stays here, ask whoever runs the staff worker to start it" (`cs:630-634`), beside or instead of the notice.
3. **"It was refused 1 times".** When the go-live ended with a recorded outcome before the approval expired
   (approver no longer allowed, rejected binding), the settle row has `failures = 1` and `lapsed` is false, so
   the screen shows the refusal sentence (`component-registry.ts:2695-2699`).
4. **"Fix the cause, then send the change for review again" cannot be done for a lapsed approval** on the same
   base: the request is refused as already sent (`staff_review_candidate_offered`, 0207, because an approval
   exists), and drafting the same change again returns the same saved change (`cs:3320-3328`).

Fix expected: show a row the worker wrote while settling for a bounded time whatever the fence (for example the
last 7 days), and mark "closed by the worker" from the row itself (its fixed sentence), not from comparing
times. Make the author's line say "Approved, but it did not go live: <reason>" when a give-up row exists; if
that needs `staff_review_request_status`, re-create it with its 0209 body and grant unchanged. For a closed change say
what works: draft it again after the application changed, or with a difference; or let a request whose
approval was settled without storage running be sent again. Tests: one for the moved-fence case, one for the
outcome case, both on the rendered text.

### D3 (LOW, traced) — a settle that takes the pointer first can still be followed by the switch

`ras:702` reads the generation's state (`readiness_valid`, `ras:1814`) **before** the switch locks the pointer
(`ras:738`), and uses that stored answer afterwards (`ras:856-871`). If the settle holds the pointer between the two,
the switch waits, gets the lock and swaps a generation that is now `EXPIRED`. Expiry and fence are read again
after the lock, so only the give-up case remains: two staff workers on one company, one recording a give-up
while the other is inside the switch. I found nothing that misbehaves afterwards (it is the live release, so a
root). But `0216:17-19` and `:208-209` state "an EXPIRED generation can never swap", and the settle's proof rests on it.

Fix expected: after `lockPointerForReconciliation`, read again that the generation is `READY_TO_SWAP`, and treat
"no" as the existing not-ready outcome. If you leave it, correct the header comment and file it by name.

### D4 (LOW, traced) — the settle waits for the pointer with no time limit

`0216:273` is `FOR SHARE` with no `lock_timeout`, and the settle runs before the worker claims reviews. A session that
hangs while holding the pointer stops that worker's whole pass, and only the server knows. A healthy switch is
short, so this is unlikely. Fix expected: `set_config('lock_timeout','5s',true)` before it, as the switch does
(`ras:2697`); the error is already caught and logged per request (`cs:4143-4154`) and the next pass retries.

### D5 (LOW today, traced) — values a cut backfill wrote are reused by the next design with the same field

S2's fix names the failed release only when an object is left unexplained. If the owner sends the same field
again, the new design explains the column itself, nothing is surplus, and it goes live over rows that hold the
old default as if a person had entered it. No Customize drafter emits a backfill today, so nobody is exposed.
Fix expected: refuse a target that names a column with a checkpoint from a failed release, or write this in the
record as a named follow-up that must close before a "required with a default" block exists.

## 3. Low issues, one line each

- `0216:283-288`: the comment says the UPDATE waits for a storage step that holds the generation row; a step only takes a key-share lock through its foreign key, which this UPDATE does not wait for. The conclusion (steps are read later, under the storage lock) is still right.
- `leftByUnreadablePlan` (`mat:4946-4959`) removes every surplus on a table an unreadable plan created, also one another company's failed go-live added after that table went live; exclude D1's names there too.
- A failed go-live that altered an object, not added one, still refuses everybody without the plain sentence (`mat:4441-4447`; round 1 issue 3, unchanged).
- Once any in-flight plan is unreadable, no choice field can drop an abandoned option anywhere; loud and safe, but say so in the record.
- The S5 test reads the query's result, not the page; no test shows the words the owner sees.
- `loadInFlightTables` still reads every go-live that ever succeeded, for every company, under the storage lock (round 1 issue 7, not measured).
- The record still says 10 controls, C.UTF-8 snapshots and the short "no" list; bring all three up to date and repeat that nothing here was run in full CI.

## 4. The new code on its own: the questions asked

- **Lose or orphan stored data; drop or swap a table or column that held a record:** no. No DROP, retype or DELETE in the diff.
- **Account a tightened failure:** sibling generation no; cut backfill no, by itself; unreadable plan no (the skip is before the plan is read); two workers no (steps are read under the storage lock, and an `EXPIRED` generation cannot become ready, `mat:783-797`); **sibling release yes (D1)**.
- **Settle a go-live that could still switch:** only D3's narrow order.
- **Leave a company stuck:** no new way. A tightened failure still stops every company's storage changes until an operator acts; that is loud and already on the "no" list. One approved change that lapsed cannot be sent again unchanged (D2.4).
- **Wait for ever on a busy lock with nobody told:** the storage lock no (bounded, a notice, then the approval's own expiry); the pointer lock in the settle, D4.
- **Cross a company or widen a grant:** no. 0216 has one `REVOKE ... FROM PUBLIC` and no GRANT; the two definer functions keep their signatures (so 0207's grants), `SECURITY DEFINER` and `SET search_path=pg_catalog,pg_temp`; the helper runs with invoker rights and is granted to nobody. The live-root reader is unchanged in this round.
- **Skip an audit row:** no. A review's approval always carries a staff proof (0207's trigger), so the `staff_proof_id` filter drops nothing; an earlier give-up keeps its own reason; the table stays append-only.
- **Lock order:** pointer, request row, generation row. An approval takes pointer then request; withdraw takes the request row only; the switch takes the pointer and never a request row. No cycle found. The worker's transaction is READ COMMITTED, so each statement after the wait reads what the switch committed.
- **Controls:** all 19 name text that exists once and remove the protection they claim; the assertion each one names is the first to fail, by reading. The new or re-pointed ones are real, including `in-flight-tables-never-converged` and `tightened-attempt-never-accounted`.
- **Weakened tests or limits:** none. `staff-review-lapse-race` now calls the release step in its company's scope with the same assertions; the settle test's removed lines are re-ordered, not dropped; no limit changed.

## 5. Joining onto packet/BATCH-250

Checked against `origin/packet/BATCH-250` at `eab3c87c6` (it now exists and holds 250A, 250B, FIELD-ID-CHOICE-1 and
TIME-ZONE-DATA-1) with `git merge-tree`. Nine files conflict; the traps below them merge without a word.

**Migrations.**
- **Only one file is new.** This branch's `0215_storage_ever_active_releases.sql` is byte for byte the file FIELD-ID-CHOICE-1 brought, already on BATCH-250 as **0218**. Do not add it again (it would fail: the function exists). Git detects the rename; check that no `0215_storage_...` file is left.
- `0216_staff_settle_failed_go_live.sql` becomes **0219**. It must stay after 0218 (it re-creates three functions, two of which 0218 defines) and after 0207. If D2 re-creates `staff_review_request_status`, that must come after 0209.
- "0215" and "0216" also stand in the comments of 0216, one of them (`0216:208`) inside a function body, so changing them changes the snapshot. Do the renumber first, the snapshot after it.

**Conflicts to resolve by meaning.**
1. `test/evidence/STORAGE-RETIRE-2.expected-red.json`: `lapsed-preparation-not-a-root`, `withdrawn-preparation-not-a-root` and `lapse-waits-for-approval` take **this branch's side** (text and claim), file -> 0219. BATCH-250's side points at 0218, whose bodies 0219 replaces, so those controls would mutate dead code. `swapped-from-was-live` stays on **0218** (0219 does not redefine that function).
2. `test/evidence/BUILDER-PENDING-1.expected-red.json`: `builder-pending-interrupted` takes this branch's side, file -> 0219. The longer `original` is needed: the short one matches twice there.
3. `docs/execution/packets/STORAGE-RETIRE-2.md`: the record-claim. Keep BATCH-250's version (0218), and check the frozen `changedPaths` afterwards; the renumber script has rewritten it before.
4. `test/architecture/expected-red-live-target.test.ts`: `CLASSIFIED` 1499 here, 1502 there; neither is right. Regenerate.
5. `test/postgres/staff-review-lapse-race.test.ts`, `staff-revise-after-lapse.test.ts`: only the shard line conflicts; keep this branch's bodies.
6. `.github/workflows/ci.yml`, `package.json`, `scripts/run-matrix.sh`: BATCH-250 runs shards up to 179, this branch up to 172. Keep BATCH-250's list, then re-tag and pack. `staff-settle-failed-go-live` (500 s) and `staff-sole-owner-approval` (480 s) must not share a shard, nor may the latter share 171 with the lapse tests and `field-id-choice-shared`.

**Re-point.**
- `test/evidence/BATCH-250C.expected-red.json`: nine entries name 0216 -> 0219: `settle-failed-go-live`, `settle-only-dead-approvals`, `settled-go-live-no-root`, `released-request-stays-closed`, `settle-waits-for-switch`, `settle-tells-the-owner`, `settle-list-own-company`, `settle-own-company`, `settle-never-a-switched-attempt`. The claim text of `released-request-stays-closed` also says "0207/0215" -> 0207/0218.
- `docs/execution/packets/BATCH-250C.md`: prose and record-claim (paths, and `head`, which is several commits old).
- Comments: `module-storage-in-flight-guard.test.ts:110` and `:310` ("0215").

**Merges without a conflict and must be looked at.**
- `db/schema.snapshot.json` merges as text. Regenerate it on an en_US.UTF-8 cluster; never keep the merged text.
- `component-registry.ts`: 250B adds, for an approved request, "waiting for the staff worker to make it live. This list changes by itself" and keeps re-reading the page while it stands. With D2.2 open, a closed approval waits and re-reads for ever. Fix D2.2 before or at the join.
- `customization-service.ts` (all lanes), `staff-field-preview.ts` and `surface-runtime.ts` (250B, FIELD-ID-CHOICE-1): keep both `storageLockBusy` sites and the `lapsed` member in both interface copies.
- `module-storage-materializer.ts`: FIELD-ID-CHOICE-1 exports `catalogType`; keep the export. Its numbered keys apply only when the type differs, so the same label with the same type still shares one column and D1 stays reachable after the join.
- 250A's 0217 re-creates `staff_release_terms`; it keeps the "`PREPARED` and unexpired generation" line (0217:141) the settle and lapse rules rely on.
- `docs/operations/staff-signin.md` (250B, TIME-ZONE-DATA-1): keep this packet's sentences.

**Run after the join:** `expected-red validate`, `regen-shared --check`, `pack-postgres-shards --check`, `check:schema`; the four re-pointed STORAGE-RETIRE-2 / BUILDER-PENDING-1 controls and all nine 0219 ones red then restored; then `module-storage-in-flight-guard`, `-revise-after-refusal`, `-retired-generation`, `staff-settle-failed-go-live`, `staff-review-lapse-race`, `staff-revise-after-lapse`, `field-id-choice-shared` and `staff-label-key-review`, one at a time.
