You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/STORAGE-RETIRE-1 from origin/claude/batch-246b (newest). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: STORAGE-RETIRE-1. TOPIC: storage that was prepared for a change that never went live can never block another change. Critical: module-storage-materializer, migrations, release activation. Record: docs/execution/packets/STORAGE-RETIRE-1.md.

PROBLEM (review below, B1; scenarios and file lines there are at packet/STAFF-APPROVAL-MERGE-1 7c49eda02, but the mechanism is in your base too). Preparing a change adds its columns or tables for real. If that change is then refused, abandoned, lapses, or its worker is killed, only the generation row is marked EXPIRED: the columns stay, and the catalog check (surplus managed column, CATALOG_DRIFT) then refuses every other storage change of the company, for good in some cases.

FIRST prove it on your base with PostgreSQL, without the STAFF-APPROVAL packet: prepare a field, expire or refuse it, then prepare and take live a different one. Also two abandoned ones, an abandoned new record type (tables, indexes, constraints, policies, triggers), and one that was abandoned and is then proposed again unchanged.

DESIGN, decide and justify in the record (one page, at most three options), then build it:
 a. ACCOUNT for it: the checker recomputes the expected shape of a retired generation from its own stored plan and accepts exactly those objects as inert leftovers; or
 b. REMOVE it: a narrow, verifier-only cleanup drops exactly the objects that the retired generation's own plan added, only when proven never live and empty.
Recommended: (a) as the safety that always holds, with (b) only if it can be proven safe; (a) alone is acceptable. Must hold:
 1. The check gets no weaker for anything else: an object that no stored plan explains, a changed type, a missing constraint, policy or privilege is still refused. Never ignore by name pattern, never turn the surplus check off.
 2. Nothing that was ever live, or holds one value that a person entered, is dropped or reinterpreted. An inert column is never readable or writable through any operation.
 3. Proposing the same field again later works (reuse the inert objects or a new name, proven); so does a different field with the same label and another type.
 4. The expected shape comes from stored, digest-bound plans, never from what is found in the catalog.
 5. Concurrency: cleanup or accounting beside a prepare, a go-live and a retry; locks in the existing order.
 6. The cost of the check does not grow without bound: say what 100 abandoned changes cost, and measure it.
 7. Databases that already hold such leftovers heal without a DBA.
 8. Amend ADR-0011 where it states the rule (line 301).
A control for each of 1, 2 and 4. No time limit raised. If (b) needs a destructive statement that the materializer refuses by design, do not weaken that refusal: choose (a).

===== REVIEW =====
VERDICT: REVISE 7c49eda026dcb069810205ad2a393ef3639a291e

# STAFF-APPROVAL-MERGE-1 — independent Critical review

Subject: `origin/packet/STAFF-APPROVAL-MERGE-1` at `7c49eda02` (re-fetched at the end: still the tip).
Base: `816ec676e`. `origin/claude/batch-246b` has since moved to `f835d1172` (two record-only commits, no migration).
Method: read-only in `~/2rain-fix242` (`git fetch`, `git show`, `git diff`, `git log`, `git grep`). **Nothing was executed.** Every statement is from reading. Independent of the writer.

Line references are at `7c49eda02`:
- `0203` = `db/migrations/0203_staff_review_requests.sql`
- `cs` = `packages/postgres-provider/src/customization-service.ts`
- `rt` = `packages/postgres-provider/src/composed-application-runtime.ts`
- `rvs` = `packages/postgres-provider/src/release-verification-service.ts`
- `mat` = `packages/postgres-provider/src/module-storage-materializer.ts`

## Summary

The authority work is sound. I found no way for the web runtime login to get a release live without a separate approver approving the worker-computed content: not through the evidence witness, a forged admission, the upgrade inserter, the grants, self-approval or a re-sent request. (An approver who loses the right between signing and go-live is outside this diff; I did not re-trace it.) The two hand merges lost nothing from either side. Every review finding is closed in code except the two below. No test was weakened, no limit raised, and `ci.yml` only gains shards 153 to 155.

One thing blocks:
- **B1.** Storage that is staged and then refused is only marked expired. Its column stays in the table, and the storage checker then refuses every other storage change in the company. On this branch ordinary events cause it: a platform deploy while a field waits for a decision, an upgrade that is refused after its storage was staged, an author who signs out while the worker prepares. The record lists it as a "pre-existing follow-up".

Two things must be fixed before merge but do not carry the verdict:
- **R1.** The packet record is unfinished (`GATES_PENDING`, `NOT_VERIFIED_PENDING`, `RECORD_CLAIM_PENDING`).
- **M1.** No test or control proves the witness refuses well-formed foreign evidence. The code is right by reading; a mutant that deletes the comparison survives.

## Blocking

### B1 — storage staged and then refused poisons every other storage change; this branch makes it routine

What the code does:
- `prepare` commits the inert part of the plan (for an added field, `ADD COLUMN`) together with the generation row, in one transaction (`mat:286-484`, DDL at `:417`).
- "Retiring" a generation only sets `state='EXPIRED'` (`cs:3823-3831`). Nothing drops the column; the materializer refuses destructive statements by design.
- Every later `prepare` and every go-live verifies the whole managed schema (`mat:441-463`, `:686-697`). What it expects comes from the live release, the two releases of the current plan, and the target of every preparation row that is unapproved or still in flight (`mat:5659`, `0033:376` `module_storage_read_kernel_live_roots`). A column nothing in that set names is `surplus managed column` (`mat:4206`) and the call fails `CATALOG_DRIFT`.
- So a generation that was staged but never got a preparation row leaves a column that no other change accounts for. Only re-preparing that same candidate clears it.
- The compare covers every column of the managed schema (`mat:3322-3385`), not one table. ADR-0011 states the rule: "A managed surplus object is accounted only when expected shape is recomputed from … a persisted release or receipt chain" (`docs/decisions/ADR-0011-compiled-module-storage-transitions.md:301`).
- `prepare` has no guard against a second prepared generation (`mat:286-484` read in full): that is why both inserters carry their own "another review pending" test, after staging.

The record says so itself, under follow-ups: "an expired generation's inert column drifts the catalog for every other storage change until a lineage reset (seen in the new test, pre-existing)". A pilot has no lineage reset. The new test avoids it by making every later step a role (`staff-review-recovery.test.ts:65-66` and steps 4 to 6).

The mechanism is older than this branch. What is new is how often it happens. Before, it needed a crash between staging and the insert. Now staging comes first and the refusals come after. Scenario 2 is the common one.

Scenario 1 (one author, no attacker; the window is the time the worker needs to prepare, seconds to a few minutes):
1. An author sends an added field for review and signs out before the worker has finished.
2. The worker stages the column (`cs:4032-4062`), verifies the candidate, then calls the inserter, which answers `SESSION_ENDED` (`0203:368-369`). The same holds for `GRANT_LOST`, `ACCOUNT_INACTIVE` and `EXPIRED` (`0203:361-370`), and for `NOT_REPRODUCIBLE` (`cs:4084-4094`), which B2's fix moved to after staging. (A moved base is caught before staging, `cs:3923-3931`.)
3. The next pass "retires" the generation. The column stays.
4. Every other author's added field is now `REFUSED(STORAGE_REFUSED)`, with the sentence "its storage could not be prepared (for example, a calculated value on a record type that already holds records)" (`cs:1188-1189`, `:532-533`). A storage-changing platform upgrade cannot be staged either.
5. It clears only if the first author sends the same change again and it is prepared. If anything without storage goes live first (a role), that patch is stale for good, a redraft makes a different candidate, and the company can never add a field or take a storage upgrade again without a DBA dropping the column by hand.

Scenario 2 (the two merged packets against each other; needs only a deploy while a field waits):
1. A field addition is prepared and waits for a decision (up to 23 h).
2. A new platform release is deployed. The worker stages the upgrade's storage with no check for a competing plan (`cs:4733-4757`; the review path has that check at `cs:4001-4009`), verifies the candidate, and only then the inserter raises `STAFF_UPGRADE_ANOTHER_REVIEW_PENDING` (`0203:518-522`). The catch "retires" the generation (`cs:4821-4827`).
3. The upgrade's columns are now surplus for everyone else. If the waiting field is approved, its go-live fails `CATALOG_DRIFT` at `mat:686-697`. The upgrade is retried every 30 minutes and re-stages and re-retires each time, until the field's generation is no longer pending.

Scenario 3 (an upgrade that cannot be staged): verification needs the storage, so staging comes first (`cs:4745-4756`). An upgrade refused after that (a calculation that fails its examples, a failed verification) leaves its columns behind on every try. Until that upgrade is staged, or a newer release that includes the same columns is, no staff field addition can be prepared. This was already so in OWNER-SEAT-3 alone.

Scenario 4: the same after a worker kill whose request then lapses instead of being recovered.

Claims 1 and 5 of the record say the storage is "retired". That is true of the row and not of the table.

Smallest fix (three parts, the first two remove the routine cases):
1. Upgrade staging: run the review path's `competing` query before `#prepareStorage` and refuse without staging. About five lines at `cs:4735`.
2. Requested reviews: before `staff_record_review_generation`, call one new verifier-only `STABLE` function that runs the inserter's own refusal checks (account, session family, author grant, patch and alias, live base, role delegation) and return its code without staging. The inserter keeps its checks; this is only an early answer.
3. For what remains (a kill, forged evidence, a failed verification after staging), either let catalog verification account for the targets of this scope's generations whose inert elements were applied, or state the residual in the record with a named recovery step. This is the owner ruling below.

Add one test, which also settles whether my reading is right: refuse a storage request after staging (end the session), then send a different added field on another record type and expect `PREPARED`. If it passes without a code change, B1 falls and the follow-up line in the record should go.

Confidence: high on the mechanism (the code path is short, ADR-0011 states it and the record confirms it). Medium on two steps I did not prove: that the upgrade's `prepare` passes its own catalog check beside a waiting field (the two targets must merge), and scenario 2's go-live failure (I read `mat:686-697` but not all of `executeApprovedAttempt`).

## Fix before merge (not blocking the verdict)

### R1 — the record is a draft
`docs/execution/packets/STAFF-APPROVAL-MERGE-1.md:42` is `GATES_PENDING`, `:50` `NOT_VERIFIED_PENDING`, `:53` `RECORD_CLAIM_PENDING`; line 3 says "gates green in lane". No run of the three test files, the nine controls, the re-pointed controls, typecheck, `check:schema`, `regen-shared --check` or `CLASSIFIED = 1388` is recorded. Record-claim fidelity will red in CI as it stands. A newer tip that only fills these is fine.

Unknown until run: `staff-second-approver` keeps "estimate 440 s" in shard 152 but now verifies the candidate in the worker and asserts more; its time against the shard budget is not recorded.

### M1 — the witness's refusal is not under test
- The forgery in `staff-review-recovery.test.ts` step 3, and the same one in `staff-review-requests.test.ts:514-562` (step 9), copies another release's evidence header and changes only the id, root and author. It copies no result rows. `readDurableVerificationEvidence` in `rvs` first compares the header's result count with the rows, then runs `validateExecutedVerificationPlan`, which requires `resultSetDigest === digestResultSet(payload)` over a payload that includes the root (`packages/compiler/src/verification.ts:245-330`). Either stops the read before the witness is compared (`rt:2205-2212`). `cs:4085-4094` maps that to `NOT_REPRODUCIBLE`.
- So step 3 proves "an admission row is not trusted" (control `worker-verifies-forged-admission`, genuine) and "malformed evidence is refused". It does not prove "well-formed evidence that the worker did not produce is refused", which is what the witness exists for. A compromised ERP has the compiled candidate and the digest function, so well-formed evidence is what it would write.
- `stored-evidence-must-reproduce` (`!==` to `===`) is genuine as declared: it is killed in step 4. But a mutant that removes the comparison at `rt:2211-2212` survives every test.
- Smallest fix: one more step. After the cut in step 4 for a second candidate, change the witness digest as the installer (`UPDATE platform.staff_worker_evidence_witness …`), run a pass, expect `NOT_REPRODUCIBLE`. Add a control that replaces the comparison with `false`.

## Medium

### M2 — with the worker stopped, the author is told "in a moment" for ever, then hits a limit they cannot clear
- A `REQUESTED` row expires only inside the worker's claim call (`0203:254-256`). With no worker it stays open (`0203:68`) and reads "Sent. The staff worker prepares the review in a moment." (`cs:552`).
- Three such rows give `STAFF_REVIEW_AUTHOR_LIMIT`, ten give the company-wide limit (`0203:160-166`). The sentence says "Withdraw one" (`cs:628`), but no screen calls `withdrawStaffReview` (only `staff-drafting.ts:110` exposes it).
- Smallest fix: `staff_review_request_status` reports a `REQUESTED`/`PREPARING` row older than 15 minutes as lapsed, with a sentence that says the staff worker has not picked it up; `staff_request_customize_review` closes such rows before counting (extend the update at `0203:169-171`); drop "Withdraw one" until a button exists.

### M3 — any unclassified refusal now waits instead of ending (N4's fix is wider than its claim)
`staffReviewWaits` (`cs:1198-1205`) treats every `CustomizationServiceRefusal` that `staffReviewRefusalFor` does not name as a waiting condition. A deterministic one (for example `CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED`, or a compile refusal out of `#reproduce`) is retried on every pass under the release-scope lock, spends no attempt, and ends after 15 minutes as "Lapsed: nobody prepared or decided it in time", which is not why. Bounded and fail-closed. Smallest fix: list the codes that wait (unverified pointer, waiting swap) and let the rest spend attempts as before.

### M4 — a staged upgrade whose insert committed but whose reply was lost is retired
`cs:4821-4827` expires the generation on any error from the insert call, including a dropped connection after commit. The preparation then exists, is returned as "existing" for that pointer and fence (`cs:4544-4563`), is offered on Decisions, and names expired storage. Narrow. Smallest fix: before retiring, check that no preparation names the generation (the predicate `#retireOrphanUpgradeStorage` already uses, `cs:3879-3880`).

## Low

- L1. The upgrade inserter accepts any admission row (`0203:506-507`) and neither inserter reads the witness. The TypeScript is the only gate. It is correct, and the verifier login is trusted, so this is depth only: compare `pr.verification_evidence_digest` with the witness in both inserters.
- L2. An operator who runs the in-process `approve` against a pilot database admits the candidate on the runtime login (`cs:4594-4611`) and then fails on the revoked insert. That candidate has evidence and no witness, so the worker refuses it for good (`CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`, retried at most every 30 minutes). Refuse `approve` early in pilot mode.
- L3. `comparePackageVersions` (`cs:911-929`) ranks `1.0.0-rc1` above `1.0.0`. A release candidate worker would stage over the final release; an approver still decides.
- L4. The orphan list is 16 rows by oldest `updated_at` (`0203:321-324`) and a failed release does not move a row back. Sixteen rows that can never be released would hide all later ones. I found no way to create one (see check 4), so this is a guard to add, not a live fault.
- L5. A transient staging error throws out of the loop (`cs:4356`), so later upgrades in the same pass wait a pass. Requested reviews still run (`staff-decisions.ts:680-699`).
- L6. Stale comment: `staff-main.ts:210-212` still says a refused upgrade waits for a live change or a restart.
- L7. The status line is composed only into the field preview (`pilot-composition-root.ts:170`); the refund and role blocks pass `write` and `submit` only. The record says the three screens share the banner. Not traced to the rendered pages.

## The seven checks

### 1. The two hand merges

Read with `git show --remerge-diff` and by comparing the bodies at the tip.

- **`#admitChange`** (`cs:3189-3335`): its body is line-for-line the block batch had inside `#draft` (130 lines, diffed: identical), including the sandbox build, and it returns the rebuilt change. `#draft` calls it and records `admitted.change`. The worker refuses stored bytes that admission would rebuild (`cs:3975-3976`). Nothing lost.
- **`#approveOrStage`** (`cs:4498-4889`): batch's calculation re-check (`:4614-4625`), use re-check (`:4628-4641`) and `LogicBlockReleaseRefusal` mapping (`:4604-4611`, `:4708-4712`) are kept. OWNER-SEAT-3's one-preparation lookup (`:4544-4563`) and `afterStagedStorage` (`:4755`) are kept in the stage branch. The approve branch is unchanged from batch.
- **`runStaffWorkerPass`** (`staff-decisions.ts:668-700`): decisions, repair, activations, staging, then requested reviews; returns all four. A staging failure does not stop reviews.
- **`openStaffPublisher`** (`staff-publisher.ts:56-65`, `:150-177`): both methods and all seams; the verifier is passed to staging; the storage login is checked before both.
- **`staff-main.ts`**: staging memory, verifier pool of 3, the LISTEN client, both stderr loops.
- **SQL**: no function is defined by both packets. `0204` is byte-identical to OWNER-SEAT-3's `0201`.
- Duplicated: nothing. Deliberately different, not lost: the review path does not run batch's `logicBlockUseIssues` re-check; no reviewable kind (`cs:489-493`) can add a calculation. Port it before vertical B widens kinds (I4's note stands).

### 2. Findings closed

| Finding | Closed by | State |
| --- | --- | --- |
| B1 dead claim | `0203:269`; sweep lists the returned row (`0203:80-86`, `:318-325`); real-kill test | closed (but see B1 above for what "retired" leaves) |
| B2 admission | `rt:2178-2243`, `cs:4070-4107`, witness `0203:446-474` | closed in code; M1 |
| I1 upgrade inserter | `0203:487-531`, `cs:4669-4829`; grant stays revoked (`0203:601`) | closed |
| N1 status | `cs:544-573`, `:3633-3680`, `staff-field-preview.ts:429-436`, `component-registry.ts:2582-2595` | closed while the worker runs; M2 |
| N2 withdraw/approve | `0203:215-217`, `:542-544` | closed |
| N3 sweep | `cs:3732-3747`, `0203:328-338` | closed |
| N4 attempts | `0203:284-289`, `cs:1198-1205` | closed; M3 |
| N5 LISTEN | `staff-main.ts:253-306`, `:347`, `:356-368` | closed |
| N6 wording and author control | `inserter-checks-author`; claim reworded | closed |
| N7 re-send | `0203:91-98`, `:158-159`, `:169-171`, `:718-722` | closed |
| OWNER-SEAT-3 R1, R2 | `docs/execution/packets/OWNER-SEAT-3.md:52-58`, `:66` (gates filled, head `78feef458`) | closed |
| M1 back-off | `cs:895-906`, `:4286-4300`, `:4376-4385` | closed |
| M2 version | `cs:4434-4473`; refusal recorded `:4261-4283` | closed; L3 |
| M3 storage growth | `cs:3869-3890`, `:4821-4827`, `:4338-4358` | bounded; B1 and M4 |

### 3. The trust boundary

**The witness** (`0203:446-474`).
- Who can write: only `platform.staff_record_evidence_witness`, EXECUTE to the verifier alone (`0203:556-558`, `:584-585`). The table has RLS on, no policy, and every login revoked (`0203:455-457`). No function deletes from it.
- Replay: it can be rewritten only while the release has no stored evidence (`0203:462-465`). Evidence and admission rows cannot be updated or deleted by anyone (`0013:142-176`). So once evidence exists the witness is fixed.
- What it holds: the digest of a result set the worker executed and that passed conformance (`rvs:387-399`). A witness therefore always means "this worker verified this candidate".
- Another release or tenant: the key is tenant, environment and release (`0203:452`), and the read uses the candidate's own id (`cs:4082`, `:4706`). The candidate's content is fixed by its patch row, which the runtime login cannot write in pilot.
- Evidence altered after the witness: not possible (immutable). Evidence written by the runtime first: the worker finds it, the witness is empty or different, refused (`rt:2210-2212`). Evidence written between the worker's read and its persist: the persist returns the foreign row without calling back, or the witness call raises `STAFF_EVIDENCE_ALREADY_STORED`; both refuse (`rvs:348-353`, `rt:2227-2230`).
- Two workers: recording and persisting run under the release-scope lock (`cs:3922`, `:4509`), so they cannot overwrite each other.
- The flag path: `ensureReleaseAdmitted` is used only when a worker already recorded its own admission for the candidate (`cs:4072`, `0203:273-275`), and that evidence cannot change afterwards.
- Not proven by a test: M1.

**Forged admission.** Refused on both paths: an admission row is never read as proof (`rt:2166-2176`); the review needs the worker's flag (`0203:393-394`).

**The upgrade inserter** (`0203:487-531`). Verifier only. It re-checks the upgrade row, the live base, the rows against the live pointer and the candidate, the staged storage, one staged decision per pointer and fence, and forces the staff patch id to NULL. It takes no lock for the "already staged" test; the TypeScript scope lock covers it. A forged upgrade row must name exactly the live release's patch chain and the worker's own base, and its candidate must equal what the worker recompiles (`cs:5482-5530`, `:5988-6001`), so only the real upgrade passes. An author of any replayed patch cannot approve (unchanged, `0092`). L1.

**Grants.**
- Pilot: the runtime login has no INSERT on preparations or receipts (`0203:601`, asserted in `staff-second-approver.test.ts:438-455` and `application-grants-by-mode.tsv:39-40`) and none of the worker's functions.
- Local: `0203:593` returns early, so the runtime keeps INSERT and nothing is lost. The worker and `prepareUpgradeReview` run only in pilot (`assertPilotDatabase`; the only caller is `staff-publisher.ts:165`).
- `staff_configure_store_writers` is 0058's body plus the one revoke (diffed). It is re-applied at migration time (`0203:629`) and by any later switch to pilot.

**Self-approval.** No route. The request needs the session's own patch (`0203:142`), the inserter checks it again (`0203:376`, now under control), and `0092`'s target check still refuses the maker and every patch author.

**An approver who lost the right in between.** Unchanged by this diff: 0204 is byte-identical to the file accepted in OWNER-SEAT-3 round 3, and the control `removed-approver-stored-approval` (target `0200_staff_second_approver.sql`) is still in place with its text found once. Not re-traced here.

**Re-sent after the base moved.** Refused three times: at the request (`0203:148-153`), in the worker (`cs:3923-3931`) and in the inserter (`0203:381-384`). On an unchanged base the re-send prepares a new review from a fresh reproduction; the old one leaves Decisions (`0203:716-722`). An approved candidate cannot be sent again (`0203:91-98`: its request is not "spent").

### 4. Crash and concurrency

**A worker killed at each step of a requested review.**
- After the claim: returned after 5 minutes and claimed in the same call (`0203:257-270`).
- After the generation id is recorded, before the storage transaction commits: `prepare` is one transaction (`mat:286-484`), so no generation row exists; the sweep releases it (`0203:334-336`) and the next pass claims it.
- After staging: the tested path. One pass gives the claim back, the next retires and re-prepares.
- After the witness, before the evidence: the worker verifies again and replaces the witness.
- After the evidence or the admission, before the flag: the witness matches, accepted.
- After the insert: the row is `PREPARED`.
- Each kill costs one of three attempts and five minutes; the 15-minute age ends it as lapsed, and the author may send again.

**An upgrade staging.** Killed after storage: the next attempt retires the unnamed generation first (`cs:4739-4744`). Killed after the insert: the lookup returns it.

**Two workers.** The scope lock serialises preparation and staging; the claim uses `SKIP LOCKED` and a fresh token. If one worker's claim is returned while it is still working, the other may expire its generation, and the slow worker's insert then answers `UNCLAIMED`: wasted work, nothing wrong inserted.

**Retiring storage another process uses.** The sweep runs outside the scope lock but lists only rows that are not being prepared. An approved review is never "spent" (`0203:84-85`), so its storage is not retired. A review cannot be approved after it lapses, because lapse is permanent and the terms exclude it.

**Withdraw against approve.** Both lock the request rows first, in `request_id` order; the second reads the first's result. One wins.

**Retry limits.** Three attempts for a review; waiting conditions spend none (M3). Upgrades: 30 s doubling to 30 minutes, 30 minutes after storage, the third transient error in a row remembered.

**Stuck for good.** None found for a request row: every state has an exit within 15 minutes or 23 hours. What does get stuck is other people's storage changes (B1).

**Lock order.**

| Path | Order |
| --- | --- |
| Request (`0203:129-178`) | author account (share), author session, policy epoch, per-tenant advisory, live pointer (share), request rows |
| Withdraw (`0203:208-223`) | author account (share), author session, request rows |
| Review inserter (`0203:348-438`) | its own request row, policy epoch, author account (share), live pointer (share) |
| Approval trigger (`0203:536-549`) | the approver's session and whatever the consume holds, then the request rows that name the preparation |
| Claim, mark, record | request rows only |

The inserter is the one path that takes a request row before the policy epoch. Its row is `PREPARING` with no preparation id, so the approval trigger never wants it, the request function returns before touching it, and a withdraw that waits on it holds only share locks the inserter also takes in share mode. I found no cycle on the common paths. One possible deadlock: a re-send closing a lapsed row (`0203:169-171`) against an approval of that same lapsed preparation, which is refused anyway. PostgreSQL would abort one and both fail closed. I did not confirm whether the consume takes the policy epoch after the approval insert.

### 5. Migrations

- **Owners, search_path, revokes.** Every new function sets `search_path=pg_catalog,pg_temp`; all are revoked from PUBLIC (`0203:551-571`) and granted to exactly one login (`:572-585`). Helpers in `north_star_internal` are not definer and not granted. Both new tables: RLS enabled, no policy, all logins revoked, read and written only by owner functions. Both are in the tenant manifest.
- **Latest bodies.** Checked with `git grep` over every migration at the tip: `staff_configure_store_writers` was last defined in 0058, `staff_release_terms` in 0195, `staff_review_claim` in 0163. The three copies in 0203 differ from those only by the stated additions (diffed). 0204 replaces `staff_reviewer_target` (last in batch's 0200), `staff_review_choices` (0092), `staff_apply_decision` and `staff_read_decision_receipt` (0118), `assign_release_approver_policy_version` (0005). Batch's 0200 to 0202 touch none of 0203's three.
- **FORCE RLS.** The definer functions read forced tables whose policies name the service logins, so the installer must be a superuser. Documented in `docs/operations/staff-signin.md` and the fail-closed case is tested (step 7).
- **Data in flight at upgrade.**
  - Reviews prepared by the old in-process path have no request row; the new predicates do not touch them, so they stay approvable.
  - A candidate that any earlier code admitted on the runtime login has evidence and no witness. If it has to be prepared again, the worker refuses it for good. For a staff review that matches the old behaviour. For an upgrade staged by batch-246b's OWNER-SEAT-2 path it matters only if the fence changed while the same release stayed live. No pilot database has run that code, so no backfill is needed; say so in the record.
  - A pilot database loses the two INSERT grants when 0203 runs. Any process still on the old code that stages on the runtime login fails `permission denied` until it is redeployed: migrate and deploy together.
- **Renumbering.** HOLD-WRITERS-1 holds `0203_customer_decision_stock_moves`; LABOUR-COST-1 holds `0203_record_parts_put_back` and `0204_permission_by_name_only`; BATCH-247A holds `0204_bank_completion_review`. None of the four defines or replaces any of the eight functions above, the two tables, the store-writer grants or the storage tables (grepped), so order among them is free. This packet's two must stay in order: reviews before the raise. What moves with the numbers:
  - `file` fields naming `0203_staff_review_requests.sql` (18): 4 in this packet's manifest, 5 in STAFF-DRAFTS-1, 4 in BUILDER-REVIEW-1, 4 in ROLE-PUBLISH-SIGNED-1, 1 in OWNER-SEAT-2. Naming `0204_staff_approver_raise.sql` (10): 6 in OWNER-SEAT-3, 1 in OWNER-SEAT-2, 1 in X42-S0, 2 in X42-S2. Counted with `git grep -c` over `test/evidence`. Plus the record texts, the ADR and the design note.
  - The `PINNED_UNCLASSIFIED` comment for `upgrade-inserter-verifier-only` names 0203.
  - `CLASSIFIED`: 1388 here, 1385 in BATCH-247A, 1374 in HOLD-WRITERS-1, 1372 in LABOUR-COST-1. Re-derive with `regen-shared`.
  - Shards: this packet uses 153, 154, 155. HOLD-WRITERS-1 and LABOUR-COST-1 each use 153; BATCH-247A uses 154 to 158. `package.json` lists must follow producer order.
  - `db/schema.snapshot.json` (regenerate on CI) and `expectedTableCount` 306.
  - BATCH-247A also edits `customization-service.ts` (+273) in the draft pre-checks that now live in `#admitChange`, and `composed-application-runtime.ts`, `pilot-composition-root.ts`. That is a port by meaning, not a text merge.

### 6. Can a person still work

- **The author sees the true state** while the worker runs: sent, being prepared, ready (or ready but nobody else can approve), approved, refused with a plain reason, withdrawn, lapsed, each with how to send again. Not true when the worker is stopped (M2), for an unclassified refusal (M3: reads "lapsed"), and for B1's victims (they read "its storage could not be prepared (for example, a calculated value…)", which is not the cause and gives nothing to do).
- **An owner who is alone**: can draft and send; reads "nobody else can approve changes yet: the owner names a reviewer first" (`cs:557-559`, and the submit message). Nothing goes live until a second person is named. That is the rule, stated plainly.
- **One approver**: the approver's own changes wait for a second person, with the same sentence; everyone else's go through. `reviewer_available` (`0203:193-201`) counts an active person with an all-companies role and eligible standing, other than the author; it is still the eligibility-event predicate, not OWNER-SEAT-2's `staff_reviewer_authority` (I4's note). For a Customize review I found no case where the two disagree, but I did not prove it.
- **Worker not running**: decisions can still be signed; nothing is applied, staged or prepared; the author is told "in a moment" (M2). Upgrade notices on Customize stay as last written.

### 7. Controls, tests, CI

- Scripted over `git show`: across all 384 manifests (4,364 entries), the 274 entries whose `file` is one of the 60 changed files each have an `original` that occurs exactly once at the tip. This includes the untouched SANDBOXED-LOGIC-2 manifest, whose `logic-block-release-admission` now mutates the one shared helper (`rt:2119-2128`) that both admissions call.
- **The nine new controls**, each traced to its declared assertion:
  - `claim-waits-for-retired-storage`: the returned claim is claimed at once and meets its own storage; the pass returns a refusal where `[]` is expected. Genuine.
  - `worker-verifies-forged-admission`: `ensureReleaseAdmitted` returns on the forged admission. Genuine.
  - `stored-evidence-must-reproduce`: genuine for the direction it declares (own evidence refused, step 4). The other direction has no control (M1).
  - `inserter-checks-author`: the smuggled row for another author is prepared. Genuine, provided the worker's own reads let the other author's request reach the inserter; the test grants that person the role's permission for this reason. Not confirmed without a run.
  - `lapsed-review-leaves-decisions`: the role review is still inside its 23 hours by `created_at`, so only the new predicate hides it. Genuine.
  - `upgrade-inserter-verifier-only`: a grant assertion (`has_function_privilege`). Genuine; pinned unclassified with a reason.
  - `downgrade-judged-by-version`: the older worker stages; the preparation count moves. Genuine if that staging succeeds (plausible; the same caveat as OWNER-SEAT-3's `older-worker-no-downgrade`).
  - `failed-staging-retires-storage`: one prepared generation remains. Genuine.
  - `transient-staging-bounded`: five timeouts where three are expected. Genuine.
- **Re-pointed**: `worker-trusts-runtime-admission` and `staging-refusal-remembered` mutate the line that now carries the claim; the path-only moves (0200 to 0203, 0201 to 0204, 0195 to 0203 for the terms) keep their text.
- **Tests**: against each parent, the three older test files change only in paths, the shard header, an injected clock and added assertions. Nothing removed or loosened. `staff-review-requests` keeps its 600 s estimate from STAFF-DRAFTS-1; no ceiling changed.
- **`ci.yml` (Critical read)**: against `816ec676e` the whole change is 12 added lines: `153, 154, 155` in the PostgreSQL shard matrix and three `Run PostgreSQL shard N` steps shaped like 152's. No trigger, permission, secret, action or timeout changed. The first merge kept batch's 141 to 152.
- `test-lock-observability`, `repository-hygiene`, `reachability-producers`, `run-matrix.sh`, `package.json`: only the three shards and the new unit file are added.

## What I did not check

- Anything by execution. In particular B1 rests on reading the materializer and on the record's own follow-up line; the test I ask for decides it.
- `executeApprovedAttempt` beyond `mat:686-697`; whether activation of a no-remaining-elements plan reaches that verification.
- Whether a second verification run after a kill between executing and persisting passes (the record says a second run "cannot find its arranged record" when evidence exists; I did not trace the no-evidence case).
- `#patch`, `#identity`, `#state`, `#repair`, `#loadRelease` and `#compile` bodies (`#reproduce` read for the upgrade case only).
- The approval and consume functions (0092, 0118, 0200, 0204) beyond which locks they name; loss of approver standing between signing and applying.
- The rendered pages and the browser suites; `apps/web/test/surface-runtime-contract.test.ts`.
- `db/schema.snapshot.json`, `staff-browser-fixture.ts` (165 changed lines) and `staff-identity*.ts` beyond what the merges show.
- Shard times.
- The advisor model was consulted once before the read and once after writing this file.

## Owner rulings

1. **Storage that was staged and then abandoned (B1, part 3).** Recommended: after the two pre-checks, let the storage checker account for columns of this company's own expired generations, as its own small Critical packet with a design read, before the first tenant. Until then the record states the residual and the hand recovery.
2. **Turn ERP drafting on in a pilot before B1 is fixed?** Recommended: no. Keep `STAFF_ERP_DRAFTING=off` for storage changes until the pre-checks land; role changes (no storage) are unaffected.
3. **A stopped worker (M2).** Recommended: show a lapsed line after 15 minutes that names the staff worker, and stop counting those rows against the limits.
4. **The witness inside the inserters (L1).** Recommended: add it with the next migration that touches these functions; not worth its own.
