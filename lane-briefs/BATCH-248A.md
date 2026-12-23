You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: two branches, see the two parts. git fetch origin --tags before every push and merge what you find; another session may still be writing records. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-248A. TOPIC: finish the staff approval packet, then integrate three accepted packets. Critical throughout. REPOSITORY: https://github.com/arpabove/arp.

PART 1, on branch packet/STAFF-APPROVAL-MERGE-1 (newest tip). Review r2 below, verdict REVISE. Fix R1, R2, R3 and R4 exactly as it says.
 - R2 deletes the duplicate check only after you showed that every caller reaches the SQL clause first; keep the sentence that the author reads.
 - R4: first reproduce it by one press on a default-configured fixture. The button is then not offered for a change that adds storage (the sentence stands in its place), and a forged or old press gets the same sentence on the normal page, never the 500 page. Check every other refusal of "Send for review" the same way.
 - One sentence in the record and in staff-signin.md about upgrades that stage and then fail, and about a Withdraw during preparation.
 - Fill in CONTROL_RESULTS. Run all 15 controls of this packet and the three corrected ones red and restored. Push. Write in the record: "Status: BUILT (r2 fixes done)". This push is reviewed while you go on.
PART 2, on a new branch packet/BATCH-248A from origin/claude/batch-247 (newest; if it does not exist yet, from origin/packet/BATCH-247A and merge claude/batch-247 as soon as it appears). One merge commit each, by meaning:
 1. packet/STAFF-APPROVAL-MERGE-1, your new tip. The port list for BATCH-247A is in r2, point 5. A sharing change set sent to the worker: bind its report through one shared helper, with a test; if that is large, refuse it explicitly with a sentence and a test.
 2. packet/HARDEN-1 (67c0fd38d). Its port list and three owed fixes are in HARDEN-1.r2 below: B1 (the false control), M1 (say at start, in the log and on Customize, that nothing goes live while no worker runs), M2 (~/.pgpass and ~/.pg_service.conf).
 3. packet/STORAGE-RETIRE-1 (dbb09d3b3). The residual case of staff-storage-refusal turns from STORAGE_REFUSED into PREPARED; its later steps then really run. Keep storage reviews off by default: STORAGE-RETIRE-2 is still being built. Narrow the Customize guard "An interrupted review needs recovery" to the same candidate.
 You are the integrator: you renumber migrations, shards and rungs to the next free ones and regenerate what is generated. Check that package.json has no doubled key.
 Local gates on the pushed SHA: typecheck, lint, ALL of test/architecture (the hosted preflight does not run it), every unit and PostgreSQL file that the merges touched, expected-red validate, and the controls of every entry you re-pointed.
 Record docs/execution/packets/BATCH-248A.md: at most 80 lines, Status on line 3, CI tier: pending full on line 4; each hand-merged function; the exact files and controls that are to run on GitHub; what is not proven.
Push after every step.

===== STAFF-APPROVAL-MERGE-1 r2 =====
VERDICT: REVISE 542fa153d

# STAFF-APPROVAL-MERGE-1 — confirm read of the fix round (r2)

Subject: `origin/packet/STAFF-APPROVAL-MERGE-1`, code head `542fa153d`, record `d1633bd9c` (record only on top: one file, `docs/execution/packets/STAFF-APPROVAL-MERGE-1.md`).
Read: the merge `cfb4fef1c` (how it was resolved) and the packet's own changes `cfb4fef1c..542fa153d`. `8e8f0bb07` itself was not re-read.
Method: read-only in `~/2rain-fix242` (`git fetch`, `show`, `diff`, `log`, `grep`). Nothing in the repository was run. One scratch `node --check` on a five-line copy of a mutated snippet, outside the repository, to confirm finding R1.

Line references: `0204` = `db/migrations/0204_staff_review_requests.sql`, `cs` = `packages/postgres-provider/src/customization-service.ts`, `car` = `packages/postgres-provider/src/composed-application-runtime.ts`, all at `542fa153d`.

## Summary

The authority code is right. B1's routine cases are closed and measured, M1 to M4, L1 and L3 are closed in code, the Withdraw route is safe, and the merge with HOLD-WRITERS-1 lost nothing. I found no way for the web login to get anything live.

Three controls are false, and one default-path defect needs fixing:
- **R1.** The new control `witness-comparison-required` (M1's control) leaves a syntax error, so the test file never loads and the declared red cannot appear. Manifest only.
- **R2.** `builder-pending-competing` (BUILDER-PENDING-1) is dead since this round: the new pre-check returns the same refusal as the line it mutates, so the mutant changes nothing.
- **R3.** `upgrade-staged-once` (OWNER-SEAT-3) is dead since the merge, and I missed it in r1: the SQL now refuses the second staging, and the test does not look at what the pass reported.
- **R4.** With the new default, "Send for review" on a new field ends in the generic error page ("Your app could not be opened just now"), not the sentence the record and the operations note promise. By reading; one click in a browser settles it.

R1 to R3 block by the stated rule (false controls). R4 I count as a production defect of the default path; if the coordinator rules it a follow-up, R1 to R3 still stand.

## Blocking

### R1 — `witness-comparison-required` is a syntax error, not a mutant

`test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json`, entry `witness-comparison-required`:
- `original`: `"      throw notReproduced();\n  } else {\n"`
- `replacement`: `"  } else {\n"`

Applied to `car:2210-2213` it leaves:

```
  if (existing) {
    if (existing.resultSetDigest !== (await witness.read()))
  } else {
```

`node --check` on that shape: `SyntaxError: Unexpected token '}'`. The module does not load, the named test never runs, and the declared message ("the worker accepted well-formed evidence it did not produce") cannot appear. The lane's control run will show this entry failing; `expected-red validate` only checks that the text is live, which is why it reads OK today.

Smallest fix: mutate the condition, keep the statement.
- `original`: `"    if (existing.resultSetDigest !== (await witness.read()))\n"`
- `replacement`: `"    if (false)\n"`
- Check the new `original` occurs once (it does at `542fa153d`: `car:2211`).

The test step itself (recovery 4b) is genuine: a real run's evidence, the witness changed by the installer, `NOT_REPRODUCIBLE` expected. Traced with the corrected mutant: the pass reaches the inserter, the new L1 check raises `STAFF_REVIEW_ROWS_MISMATCH`, `staffReviewRefusalFor` has no code for that error (`cs:1259-1285`), so the pass reports `RETRY` and the step fails with the declared message. The corrected control reds as declared, and it shows L1 standing behind M1.

### R2 — `builder-pending-competing` no longer reds (shadowed by this round)

`test/evidence/BUILDER-PENDING-1.expected-red.json` mutates `cs:4129` (`if (!withoutStorage && competing.rowCount)` to `if (false)`). Its declared kill is `staff-field-preview.test.ts:1681-1685`: preparing a second field while the first waits must reject with `CUSTOMIZE_DRAFT_STALE`.
- With the line gone, the new pre-check 25 lines later asks the same question with the same predicate (`0204:432-436`, called at `cs:4154`) and returns the same code, `ANOTHER_REVIEW_PENDING`, before anything is staged.
- Both ways `#prepareRequest` returns that code, the caller marks the row, and the fixture maps it to `CUSTOMIZE_DRAFT_STALE` (`staff-browser-fixture.ts:673-674`). Nothing between the two lines writes. The mutant is equivalent; the test stays green.
- Before this round the mutant staged storage and was caught. This round made the TypeScript check a duplicate.

Smallest fix: delete the duplicate check (`cs:4121-4130`), point the control at the SQL clause (`0204:432`, drop `OR (receipt IS NULL AND coalesce(storage,false))`), and declare the message the test then really fails with (the lane measures it: either the rejection's code changes, or "competing review changed stored data"). While both checks exist, no single mutation can red.

### R3 — `upgrade-staged-once` no longer reds (since the merge; missed in r1)

`test/evidence/OWNER-SEAT-3.expected-red.json` mutates `cs:4699` (the lookup that returns the one existing staged decision). Its declared kill is `staff-second-approver.test.ts:470-474`: exactly one preparation after two passes.
- With the lookup gone, the second pass is now refused by `STAFF_UPGRADE_ALREADY_STAGED` (pre-check `cs:4888`; at `7c49eda02` the inserter raised it). No second preparation is written, the count stays 1, the test stays green.
- The test's two passes read only the activation outcomes (`staff-browser-fixture.ts:629-631`); the refusal the mutant produces lands in `pass.staged`, which nobody asserts.
- The lookup still earns its place: without it the owner reads "A platform upgrade is not ready for a decision" about an upgrade that is staged, and every pass verifies the candidate again. That is what a test can see.
- I traced the nine new controls in r1 and took the older ones as path-only moves. That was wrong for this one.

Smallest fix: in `staff-second-approver.test.ts` pass `staged: secondPass` to the second `review.activations({ release })` and assert it is empty with the declared message. Under the mutant it holds one refused row.

### R4 — at the default, sending a new field for review ends in the generic error page

- The field screen still offers "Send for review" after a save: the token is issued whenever a submit function exists (`staff-field-preview.ts:893-902`), storage or not.
- The click calls `requestStaffReview`, which throws `CUSTOMIZE_STORAGE_REVIEWS_OFF` (`cs:3643-3652`). The screen's submit rethrows everything but a stale draft (`staff-field-preview.ts:939-947`). `surface-runtime.ts:2563` awaits it with no catch. The page handler's last branch answers 500 `REQUEST_RUNTIME_VIEW_UNAVAILABLE`: "Your app could not be opened just now." (`app-server.ts:1412-1440`).
- So in an ordinary pilot every author who adds a field and sends it reads that the app could not be opened. Nothing is sent (fail closed), but the sentence `STAFF_STORAGE_REVIEWS_OFF` never reaches a person, and the record ("plain sentence") and `staff-signin.md` ("refuses … with a sentence that says so") claim it does. The test proves only that the service throws it.
- The limit sentence, reworded this round to point at the Withdraw button, takes the same path and is not shown either (older gap; the refund and role screens turn their refusals into the 403 page).
- Confidence: by reading; I did not find a catch between the throw and the page handler. One click on a default-configured fixture confirms or refutes it.

Smallest fix: let the three screen submits return the refusal's sentence for `CUSTOMIZE_STORAGE_REVIEWS_OFF` and `CUSTOMIZE_REVIEW_LIMIT`, and render it in the draft banner. Better for the default: tell the preview that storage reviews are off, say so beside Save, and do not offer the button for a change that adds storage. One contract test on the rendered banner.

## The five checks

### 1. B1

**The pre-check asks every refusal knowable before staging, in both paths.**
- Requested reviews: `cs:4150-4168` calls `platform.staff_preparation_refusal` after every TypeScript refusal and before `staff_record_review_generation` and `prepare`. It returns `UNCLAIMED`, `EXPIRED`, `ACCOUNT_INACTIVE`, `SESSION_ENDED`, `GRANT_LOST`, `STALE`, `ROLE_NOT_DELEGABLE`, `ANOTHER_REVIEW_PENDING` (`0204:369-437`, `:551-559`). A refusal is recorded by the caller's `mark` (`cs:3886-3895`); `EXPIRED` is closed by the next claim (`0204:275-277`).
- Upgrades: `preCheck` runs before `admitHere` for a plan without storage and before `#prepareStorage` for one with (`cs:4873-4900`), after the earlier orphan is retired. It returns `UNAVAILABLE`, `STALE`, `ALREADY_STAGED`, `ANOTHER_REVIEW_PENDING` (`0204:527-545`).
- Left after staging, because they cannot be known before: the verification run and its evidence check, a kill, a session ended or a Withdraw clicked while the worker stages, and the 15-minute age passing during a long preparation.

**The inserters keep every check.** Compared clause by clause with `cfb4fef1c`:
- `staff_insert_review_preparation` (`0204:447-482`) still locks the request row, the policy epoch, the account and the pointer, then calls the shared `staff_review_refusal` with the rows. Same clauses, same order, the row checks still raise. One addition (L1).
- `staff_insert_upgrade_preparation` (`0204:572-615`) keeps its own unavailable, stale and row checks and calls `staff_upgrade_refusal` for the last two. Same names raised.
- The shared functions are `STABLE` and take no locks; the inserters take the locks before calling them, so the reads are of locked rows.

**No oracle, no new authority.** `staff_preparation_refusal` is `STABLE`, writes nothing, is revoked from PUBLIC and granted to the verifier login only (`0204:644-647`, `:673`). For a request it answers only to the holder of the current claim token; otherwise `UNCLAIMED`. For an upgrade it returns what the inserter would raise. The verifier could already learn all of it from the inserters. The two internal functions are not granted to anyone.

**What stays open is stated truthfully, with one gap.**
- The record's "B1 residual" and test step 3 state the review-path residual exactly, and the test asserts it (`STORAGE_REFUSED`, then the hand recovery `PREPARED`).
- The record also corrects my r1 scenario 2: measured on the unchanged code, an upgrade beside a waiting field was refused at its own `prepare` and staged nothing. I had marked that step unproven; the measurement stands over my reading.
- Gap (record and `docs/operations/staff-signin.md`, wording only): neither says the upgrade path keeps the residual at the default. See the next point.

**Does the default make it unreachable for an ordinary pilot?** For staff changes, yes.
- `staff-main.ts:445-470` defaults `STAFF_ERP_DRAFTING` to `no-storage`; `requestStaffReview` then refuses a candidate with storage elements before the request row is written (`cs:3643-3652`). It is the only caller of the request function (grepped), so the field, role and refund screens and the AI channel all pass through it.
- The refusal is in the ERP process, not the worker. A compromised ERP login could call the SQL function directly and send a storage request. That is a denial of storage changes, not an approval. Low: let the worker refuse too (L-a).
- Side effect to know: with the default, the guided refund draft is also not sendable if it adds a record type, and a change set without storage is refused later by the worker as `KIND_NOT_ADMITTED` (older rule, `cs:4117-4119`). In practice the default sends staff roles.

**Can a platform upgrade still poison storage with that default? Yes, narrowly.**
- How: the upgrade's storage is staged, then its verification fails or errors, or the worker is killed before the insert. The generation is retired; the columns stay.
- Why it usually heals: the worker stages the same release again (30 s to 30 minutes), and a plan for the same target accounts for the columns. The same holds when the pointer moves and the upgrade is drafted again.
- When it lasts: the operator rolls back to the old release, or ships a different release without those columns. Every later storage plan that does not name them is refused (`CATALOG_DRIFT`), and so is every staff storage review once someone sets `on`.
- Who is affected meanwhile at the default: nobody else. No staff storage review exists, and roles do not touch storage.
- Not a regression of this round; OWNER-SEAT-3 alone behaves the same. It belongs to STORAGE-RETIRE-1, and the record should say so in one sentence.

### 2. M1 to M4, L1, L3

| Item | Closed by | Control |
| --- | --- | --- |
| M1 | recovery step 4b | **malformed (R1)**; the corrected mutant traced to the declared message |
| M2 | `0204:83-86` unattended predicate; request closes such rows before counting (`:166-171`); status reads `UNATTENDED` (`:206`); sentence `cs:604-608`; Withdraw button | `unattended-requests-stop-counting`: genuine (`AND false` leaves the rows open, the next request hits the limit, declared message) |
| M3 | `cs:1293-1301` only three named codes and lock timeouts wait; `refusal_detail` column and sentence | `unclassified-refusal-spends-attempts`: genuine (the mutant waits, the third pass reports `RETRY` where `INTERNAL` is expected) |
| M4 | `cs:4966-4986` retire only when no preparation carries this id; unreadable answer keeps the storage | `lost-reply-keeps-storage`: genuine (the generation reads `EXPIRED` where `PREPARED` is expected) |
| L1 | both inserters compare the preparation's digest with the witness (`0204:405-407`, `:594-596`); both sides are the same 64 hex characters | none claimed; the corrected M1 control exercises it |
| L3 | `cs:966-976`; five new unit assertions | unit test |
| B1 | above | `review-precheck-before-staging`: genuine (all five parameters stay referenced; the row carries a generation id) |
| ruling 4 | above | `storage-reviews-off-by-default`: genuine (the missing rejection carries the declared text) |

Scripted over `git show`: of 4,385 control entries in 386 manifests, the 291 that target a file changed since `8e8f0bb07` each have an `original` that occurs exactly once at `542fa153d`. That proves the text is live, not that the mutant still reds.

Older controls near the new pre-checks, traced by hand this time (every entry whose `original` is in `prepareRequestedReviews`, `#prepareRequest`, `stageDraftedUpgrades`, `#approveOrStage`, or `0204`):
- Dead: `builder-pending-competing` (R2), `upgrade-staged-once` (R3).
- Still red as declared: `worker-verifies-forged-admission` and `worker-trusts-runtime-admission` (the mutant now stops at L1 and reports `RETRY` where `NOT_REPRODUCIBLE` is expected); `failed-staging-retires-storage` (its refusal comes from a seam after staging; the re-pointed two-line removal parses); `storage-change-prepared-without-storage`; `linked-doc-admission`; `staging-refusal-remembered`; `transient-staging-bounded`; `downgrade-judged-by-version`.
- The SQL controls on the session, grant, author and role clauses (`0204:378`, `:380`, `:386`, `:416`) mutate the shared function, so the pre-check and the inserter change together: not shadowed.
- Not traced: `builder-pending-interrupted`, `builder-review-interruption`, `older-worker-no-downgrade`, `staging-refusal-shown`, the two logic-block controls, and the controls on `staff_release_terms`; nothing in this round sits in front of them.

**"Unattended rows are closed before the limits count."**
- *Dodge the limits?* No. A row is closed only when it is `REQUESTED` or `PREPARING` and 15 minutes old. Closed means `EXPIRED`: it will never be prepared, so it is not a fourth live request. The worker's own claim applies the same rule to the same rows (`0204:275-277`).
- *Close another author's request?* Yes, by design, and only one the worker would close at its next pass: the update is tenant-wide (`0204:169-171`). No author can make another's row older. One edge: a request the worker claimed late and is still preparing at minute 15 can be closed under it; its inserter then answers `UNCLAIMED`. Before this round the inserter answered `EXPIRED` in the same case. With storage on, that is one more way into the STORAGE-RETIRE-1 residual.
- *Locks.* The update runs after the policy epoch (shared), the per-tenant advisory lock and the pointer (shared). The inserter is the only path that holds a request row and then asks for the epoch, and the epoch lock is `FOR SHARE` (`0033:723-727`), so the two cannot wait on each other. No new cycle.
- Wording (low): a request that waited 15 minutes on a real waiting condition (a held lock, a waiting swap) also reads "the staff worker … is probably not running".

### 3. The Withdraw route

`apps/web/src/app-server.ts:448-488`, `staff-field-preview.ts:329-337`, `0204:229-244`.
- **Session.** The handler runs inside `entry.run`; no session gives the 403 page. The gateway refuses a non-staff context. The SQL function derives the person from the session handle (`staff_review_session(..., true)`).
- **Origin.** POST only, `sameOriginRequest`, exactly one form field, a UUID. Same shape as the accepted go-live settings route directly above it.
- **Own requests only.** The page sends a patch id; the SQL matches `(patch_id, principal_id)` to the session's person. Another person's patch id changes nothing and reads "Nothing was withdrawn". The status line lists only the viewer's own requests.
- **Race with an approver.** Unchanged from r1 (N2): withdraw locks the request rows first, the approval trigger locks the same rows; the second reads the first's result. A withdrawn review leaves Decisions (`staff_release_terms`).
- **Race with the worker.** Withdraw while `REQUESTED`: the claim skips it. While `PREPARING`: the pre-check or the inserter answers `UNCLAIMED` and nothing is offered to reviewers. If storage was already staged it is retired and its column stays: reachable only with `on`, and it is the residual above. The button is shown for `PREPARING`, so with `on` an author can cause it with one click. Say so in the STORAGE-RETIRE-1 note (L-b).
- **Markup.** The button's form sits in the `draftBanner` slot, which has no outer form (other slots open their own), so it is not nested.
- Not verified by anyone: the POST through the ERP server in a browser. The record says so.

### 4. The merge with HOLD-WRITERS-1 and the renumbering

- `cfb4fef1c` against the batch tip changes exactly the file set the packet changed against its own base (60 files; two renamed).
- For every production file the patch is identical before and after the merge (hash of the changed lines per file). The only files whose patch differs are the expected ones: `ci.yml`, `package.json`, `run-matrix.sh`, the two architecture tests, `reachability-producers.ts`, three shard headers, eight manifests (path only), three records.
- The two migrations are pure renames (100% similar). No reference to the old names remains outside records.
- Conflicts resolved correctly: `test:unit:core` and the producers list keep both unit files in the same order; shards 153 to 155 stay the batch's, 156 to 159 are this packet's; `CLASSIFIED` 1393.
- `0203_customer_decision_stock_moves.sql` defines only `contact_decision_*` functions; nothing this packet replaces.
- `ci.yml` in this round: one matrix number and one run step (159). Nothing else.
- Low: `docs/execution/packets/OWNER-SEAT-2.md` kept the packet's wording, which still says "until migration 0201"; the raise is now 0205. `staff-second-approver` says 200 s in its header and 236 s measured.

### 5. Integration: what to port by meaning

**packet/PUBLISH-RETRY-1 (`a3db42d13`, from `816ec676e`).**

1. `release-verification-service.ts`, certain conflict. It splits `#executeAndPersist` into `#executeForPersist` (returns a step that persists) and `#persistEvidence`, and persists only after the probe cleanup succeeded. This packet added `beforePersist` at the old persist point.
   - Keep the parameter on `executeSemanticCandidateAndPersist`, `#executeSemanticCandidate…` and `#executeForPersist`, beside the new leftover hooks.
   - Call it inside the returned step, immediately before `#persistEvidence`: `return async () => { await beforePersist?.(executed); return this.#persistEvidence(…); }`. The witness is then written only for a run whose cleanup succeeded and whose evidence is about to be stored.
   - When evidence already exists the step returns it and does not call `beforePersist`. `admitReleaseVerifiedHere` relies on that (`car:2222-2230`).
   - Placing the call before the cleanup is also safe (a witness without evidence is overwritten by the next run, `0204:508-513`), but it is not the meaning.
2. The lock key function. `withReleaseScopeLock` takes its key from `releaseScopeLockKey`; this packet does not touch that line, so it merges as text. The worker verifies inside `#locked`, so the new leftover recovery sees the lock held and runs. Three tests here spell the key as a literal (`staff-review-requests.test.ts:624`, `:637`); same string, optional to switch.
3. `customization-service.ts`: PUBLISH-RETRY-1 adds `leadWithVerificationSentence` at the three admission calls of its base. Two of those calls no longer exist here. At the merged tree the three are `cs:4212` (requested review), `cs:4735` (approve), `cs:4837` (`admitHere`). Wrap all three.
4. **One real port, not a wrap.** `cs:4227` records any `ReleaseVerificationIntegrityError` as `NOT_REPRODUCIBLE`. PUBLISH-RETRY-1's new refusals (`VERIFICATION_PROBE_RECORDS_TOUCHED`, `VERIFICATION_LEFTOVER_CLEANUP_FAILED`, `VERIFICATION_PROBE_RECORDS_LEFT_LIVE`) are that class. Unported, an author whose check hit leftover test records reads "not reproducible", which is false and hides the "try again / ask support" sentence. Narrow the catch to the evidence codes (`VERIFICATION_EVIDENCE_NOT_REPRODUCED` and the evidence-read failures) and let the leftover family through as a retry that carries its sentence; `cs:4854` already narrows by code. Add one test.
5. Know: the worker verifies a requested review as its author (`cs:4036`) and an upgrade as the system. The leftover finder looks for records made by the verifying principal, so a retry of the same request finds its own; leftovers of another author's abandoned request are not this run's to clear.
6. Shards: PUBLISH-RETRY-1 uses 154 to 156; the batch holds 153 to 155 and this packet 156 to 159. Renumber, keep producer order, re-derive `CLASSIFIED`.

**packet/BATCH-247A (`4c841848e`, from `f835d1172`).**

1. `#draft` was split here: the draft-time checks now live in `#admitChange` (`cs:3289`), which the worker runs again on the stored patch (`cs:4091`).
   - Into `#draft`, before the `#admitChange` call (`cs:2984`): `let parsed`, the `memberNamed` spreads, the "a sharing report sent with a change is refused" check, and the reuse resolution (`resolveRecordTypeReuse`, re-parse, `reuse = resolved.report`).
   - **Do not put the "report sent with a change" refusal inside `#admitChange`.** A stored sharing change legitimately carries its report; the worker would refuse every one.
   - Into `#admitChange`: the five `memberWhere` spreads, on the posting-shape, billing, line-stock, line-fill and document-generation refusals.
   - Back in `#draft` after it: `oversizedChange(provisional)` before the compile; the compile's three new trailing arguments (`undefined, undefined, true`; this packet passes seven, so they line up); `memberWhere` on the posting conflict; `pinnedTooLarge`; `withReuseReport(withWorkflowReview(…).renderedText, reuse)`; `changeSet` and `reuse` on the outcome.
2. `#reproduce` (fourth parameter, returned `changeSet`) and `#compile` (tenth parameter): this packet changed neither signature. Its callers pass two or three arguments and keep working. `reviewChange` and `proposeRecordTypeReuse` are new and read-only; they are safe on the ERP's drafting-only service.
3. `#approveOrStage`: BATCH-247A binds the stored sharing report into the reviewed text right after `let binding = releaseDiffBinding(parent, candidate)`. That line is intact at `cs:4782`, before the workflow case; the insert goes there and applies only to a record with a kind (not an upgrade).
4. **Change sets with sharing reports and the staff worker.** The worker builds its own reviewed text (`cs:4144`) and does not add the report. Today it would not get that far: a stored change set is admitted only if it equals a refund or linked document rebuilt from the parent (`cs:4080-4088`, deep equality in the two matchers), and a set carrying a report does not. I read the first branches of `matchesLinkedDocument`, not all. Make it explicit when integrating: either refuse `stored.kind === 'changeSet' && stored.reuseReport` as `KIND_NOT_ADMITTED` with a test, or add the same `withReuseReport` binding at `cs:4144` through one helper shared with `#approveOrStage` and `reviewChange`. Otherwise a later widening of the matchers would put a text before the second approver that lacks the report the author saw.
5. `customize-screen.ts`, `pilot-composition-root.ts`, `composed-application-runtime.ts`: different regions (sharing and member rendering, task reviews); text merges.
6. Migration `0204_bank_completion_review.sql` moves to 0206 (or this packet's two move after it, kept in order). It defines none of this packet's functions (r1). Regenerate the schema snapshot, re-derive `CLASSIFIED` and the table count, move the shard numbers (BATCH-247A uses 154 to 158 and others).

## Low, not blocking

- L-a. The storage-off rule lives in the ERP process only; let the worker refuse a storage request too while the setting is `no-storage`.
- L-b. STORAGE-RETIRE-1's note should list the three new ways into the residual when storage is `on`: Withdraw while preparing, a late-claimed request closed at minute 15, and a session ended while staging (the last is already there). And the upgrade case at the default (check 1).
- L-c. The upgrade pre-check has no control. The record says so and why (the unchanged code failed closed there); accepted.
- L-d. `storage-reviews-off-by-default` mutates the service check, not `staff-main`'s default. A change of the default to `on` would not red anything.
- L-e. Stale "migration 0201" in `OWNER-SEAT-2.md`; `UNATTENDED` wording for a request that was waiting, not unattended.
- Still open by the record's own statement: L2, L4, L5.

## What I did not check

- Anything by execution: the gates and times are the lane's; `CONTROL_RESULTS` is not filled.
- `db/schema.snapshot.json`, the browser suites, the Withdraw POST in a browser, R4 in a browser.
- Which message the re-pointed R2 control really fails with (the lane measures it).
- All branches of `matchesLinkedDocument` and `matchesCustomerCreditRefund` on BATCH-247A.
- PUBLISH-RETRY-1's and BATCH-247A's own correctness; only where they meet this packet.
- Whether the three waiting codes are the only ones the preparation path can raise for a condition that clears by itself (the N4 test passes in the lane).
- An approver who loses the right between signing and go-live: unchanged code, not re-traced (as in r1).

## Owner rulings

None new. Ruling 1 of r1 (STORAGE-RETIRE-1 before the first tenant) now also covers the upgrade path at the default.


===== HARDEN-1 r2 =====
VERDICT: REVISE 22bab337f

Independent Critical confirm of origin/packet/HARDEN-1 at 67c0fd38d (code head 22bab337f), against the
first review (REVISE at 3cb347154) and the packet record. Read-only in ~/2rain-fix242: `git fetch`, then
`git show/diff/log/grep` pinned to SHAs. No test, pnpm, checkout or hosted run. Scope: the packet's own
changes (`git diff f835d1172..22bab337f`, 30 files) and how the batch-246b merge was resolved in them.
The advisor call timed out; this verdict is mine alone.

One thing blocks, and it is one manifest entry, not production code: a control that goes red for the
wrong reason. No production defect found. Everything the first review asked for is closed in code. If the
orchestrator fixes B1 in the integration commit, nothing else here needs another read.

## Blocking

### B1. Control `give-up-for-verified-attempt` is false after it was re-pointed at 0194
- Where: `test/evidence/HARDEN-1.expected-red.json:78-99`; `db/migrations/0194_staff_activation_settings.sql:144-161`;
  `db/migrations/0005_release_activation_kernel.sql:325-331`; `test/postgres/staff-owner-activation-recovery.test.ts:782-794`.
- Evidence: the mutation removes only the `OR EXISTS (... status = 'SWAPPED_VERIFIED')` clause (0194:152-155).
  0194 added a second check right behind it: any attempt with a swap receipt raises
  `staffActivation.giveUpSwapped` (0194:157-160). A verification receipt cannot exist without its swap
  receipt (foreign key, 0005:325-331). So with the mutation applied, the give-up for the verified attempt E
  is still refused, now as `giveUpSwapped`. The test goes red only because line 792 pins the name
  `giveUpNotStaffAttempt`; its message "a verified attempt was given up" is untrue under the mutant.
- Why it blocks: the claim ("a verified go-live can never be marked given up") holds with the mutation in
  place, so the control certifies nothing. It was genuine at 3cb347154 (0190 had no swap check); commit
  69d833bfc re-pointed the text without re-checking the reason for the red. The record's "12/12 reproduced
  red" is true and does not show this.
- Smallest fix (either):
  a. Replace the entry with one whose `original` spans both refusals (0194:152-160, the verified clause
     and the `giveUpSwapped` IF) and whose kill is the K assertion at journey lines 372-381 (a swapped,
     unverified attempt), declaring node's missing-rejection message (it is an `assert.rejects`). Claim:
     "a give-up is never written for an attempt whose switch committed, verified or not". Then let line 792
     accept either refusal name.
  b. Drop the entry (11 controls), let line 792 accept either name, and say in the record that the
     verified clause is a second guard behind `giveUpSwapped`.
- Read, not run.

## Medium (not blocking)

### M1. With the new default nobody is told that nothing will go live
- Where: `apps/api/src/staff-services.ts:115` (default `identity,erp`), `:191` (only
  `STAFF_SERVICES_STARTED ["identity","erp"]`); every Customize notice about a go-live is written by the
  worker itself (`staff-decisions.ts:544-600`), so with no worker there is none.
- Scenario: an operator with a clean environment runs the documented `staff services`. Identity and ERP
  start. An owner's change is approved and then sits for ever: no log line, nothing on Customize. The doc
  (`docs/operations/staff-signin.md:52`) gives the recommended shape but never says "the default starts no
  worker; approved designs do not go live until one runs".
- The other case is fine: an operator whose environment still holds the worker's logins (the old shape,
  and OWNER-ACTIVATION-2's own "Test it yourself" line 47) is refused with a sentence naming the settings
  and both ways out (`staff-services.ts:97-110`, printed by `staff-main.ts:505-513`).
- Nothing in the tree relied on the old default: no compose file, image, unit or script starts
  `staff services`; the two helpers that do set `STAFF_SERVICES=worker` themselves
  (`test/helpers/staff-worker-process.ts:33`, journey `:181`).
- Smallest fix: when `worker` is not listed, one stderr line at start ("no staff worker in this
  composition: approved designs go live only while `STAFF_SERVICES=worker` runs under its own account"),
  and the same sentence in the doc. Gets more important after STAFF-APPROVAL-MERGE-1, where review
  requests also wait on the worker.

### M2. A privileged login in a default libpq file is not seen
- Where: `staff-services.ts:59-60, 86-93` (environment names only).
- Covered: every `*DATABASE_URL` name and every `PG[A-Z]+` name in the supervisor's whole inherited
  environment, including `PGPASSFILE`, `PGSERVICEFILE`, an empty value, a new name, and another service's
  login. Every database login the code reads is a `*_DATABASE_URL` (checked across `apps`, `packages`,
  `scripts`); none is read from a file setting. No env-file loading exists. Only the exact acceptance
  value passes.
- Not covered: `~/.pgpass` and `~/.pg_service.conf` in the account's home (node-postgres reads `.pgpass`
  when a URL has no password, which is how the worker's derived logins work without their own settings).
  An operator who once ran psql or the installer from the internet-facing account leaves the installer
  password where a file-read bug in ERP finds it. Same reach as the first review's M1, different carrier.
- Smallest fix: beside an internet-facing service, refuse when either file exists in `$HOME` (same
  sentence, names the file), or one doc sentence. Also not detectable, already in the doc: two units or
  two supervisors under one account. An owned setting whose URL carries a privileged login is left to each
  service's own role check.

## Low

L1. Redaction keeps a quoted single word. `staff-decisions.ts:723-729` keeps any quoted value shaped like
an identifier, so `invalid input value for enum ...: "Shipped"`, a one-word customer name, or a one-word
token in quotes stays in the worker log (log only, never stored or shown). `Authorization: Bearer x` is
not in the keyword list (`:671`), and `password=a b` drops only `a`. Accepted by owner ruling 5 as
written; say "one-word quoted values are kept" in the doc.

L2. `STAFF_ACTIVATION_WAITING` reasons stay raw (`:738-743`), by design; they can name a host or login,
never a password. Not stored: the stored waiting reason is the fixed sentence from `waitingReason`.

L3. For a PostgreSQL error the first kept frame is the driver's (`node_modules/.../pg/lib/client.js`),
because only `node:` frames are dropped (`:705-708`), leaving one product frame. PL/pgSQL `where` is not
logged. Enough to find a fault (message with identifiers and paths, code, table, constraint, column,
routine, name, a call site, the attempt id); better if `node_modules` frames were skipped too.

L4. Give-up rows written before this change keep their raw text and are still shown while their fence is
live. No such rows exist outside test databases.

L5. Other `/0+$/u` trims remain (`calendar.ts:318`, `component-registry.ts:5353`, `control-semantics.ts:138`,
`list-declaration.ts:768`, `surface-composition.ts:1786`, `calculated-display.ts:85`, `clearing-relief.ts:88`,
`document-generation.ts:1953`, `line-stock.ts:1116`). Not in the brief's list; same shape.

L6. `PGDATA`, `PGHOST` or `PGPORT` in the environment now refuse the start as "a privileged database
login". Fails closed and names the setting; the wording is slightly off.

## Answers

1. First review, all closed. B1: `runtime-writes-give-up` pinned (`expected-red-live-target.test.ts:836`);
   counted from git objects, 1399 migration-targeted entries = 1372 (`:814`) + 27 pinned. B2:
   `StaffServicesRefusal` printed (`staff-main.ts:505-513`), spawned-command test
   (`staff-services.test.ts:168-190`). M1: one list for refusal and child filter (`staff-services.ts:59-60`).
   M2: claim narrowed, follow-up named. L1: notice names change and attempt
   (`staff-field-preview.ts:142-190`, `component-registry.ts:2586-2603`, escaped). L2/L3: `workerLogDetail`
   (`staff-decisions.ts:659-719`). L4/L5: doc and ledger row.
2. See M1, M2. Otherwise no route found.
3. Stored reason and Customize: no. An unexpected error stores only the fixed sentence
   (`:752-757`, `:476-479`, `:596`); in-pass reasons are fixed strings (`:462-468`); refusals keep their
   coded sentence, written for people (the merge added two such wrappers, both design-level sentences:
   `customization-service.ts:3444-3449, 5199-5205`). `STAFF_WORKER_PASS_FAILED` is redacted
   (`staff-main.ts:265`). Log: L1, L2. Enough to find a fault: yes, L3.
4. Holds. Give-up write: caught, reported, count kept, retried next pass (`:418-441`). Wait write: caught,
   reported, not counted, `waits` already advanced so the next pass retries (`:484-513`). No retry inside
   a pass; passes are at least 1 s apart with back-off (`staff-main.ts:248-279`). A wait-write failure
   makes a one-shot `staff activations` exit 1 instead of 75; fine.
5. Unchanged since the first review (no diff in the helpers, callers, test or lockfile since 3cb347154);
   its equivalence argument stands. Lockfile: four minimatch hunks only; integrity not re-fetched.
6. 11 of 12 genuine; B1 is not. Re-pointed: `supervisor-passes-other-credentials` and
   `worker-never-records-waiting` are the same mutation on new text; `give-up-shows-internal-text` now
   mutates `describeRefusal`'s owner and reds on the page showing raw text, genuine. No test weakened:
   the changed assertions follow the fixed sentence and add checks; the default and `scanner,worker`
   assertions flipped on purpose.
7. Below.

## For the integrator: what to port by meaning

Both branches sit on batch-246b and still carry its worker code (`INTERNAL_FAILURE`, raw `reason: message`,
bare `recordWait`, default `identity,erp,worker`). Take HARDEN-1's side for all of that.

STAFF-APPROVAL-MERGE-1 (542fa153d), 12 shared files:
- `staff-decisions.ts`: keep HARDEN-1's pass body. Its new staging catch builds
  `{status:'FAILED', reason: describeRefusal(error).reason}`; after the merge that is the fixed sentence
  with the cause lost. Carry `detail` too. `STAFF_REVIEW_REQUESTS_WAITING` then logs sentence plus
  redacted detail, fine.
- New raw log lines that should use the same redaction: `STAFF_WORKER_CONNECTION_LOST` and
  `STAFF_REVIEW_LISTEN_LOST` in `staff-main.ts`; `STAFF_REVIEW_ORPHAN_NOT_RETIRED`,
  `STAFF_REVIEW_REQUEST_FAILED`, `STAFF_UPGRADE_STORAGE_LOGIN` and the staged outcome's
  `reason: error.message` in `customization-service.ts`. `workerLogDetail` lives in `apps/api`; move it to
  a package or log from the api layer. What it stores for people is already fixed sentences.
- `staff-main.ts`: keep both the `workerLogDetail` import and its LISTEN loop; keep `StaffServicesRefusal`
  in `main().catch`. Its early wake (3 s) means a lasting give-up or wait write failure logs every 3 s
  under a notify flood.
- `staff-services.ts` untouched there. It adds no database setting (ERP drafting reuses
  `STAFF_RUNTIME_DATABASE_URL`), so the refusal list needs no change.
- `component-registry.ts`: it re-filters `stopped` (excludes staging and requests) directly above
  HARDEN-1's renamed give-up line; keep both, and keep `const named = entry.attempt` verbatim (a control
  targets it). `surface-runtime.ts` and `staff-field-preview.ts`: both add fields to the same entry type
  and list; union them.
- `customization-service.ts`: the `self_approved` query is unchanged there, so the upgrade-author clause
  ports as is. Its new staging path and 0205 (approver raise) should be read against UPGRADE-AUTHOR-RULE.
- `staff-signin.md`: both edit the same one-line paragraph; merge by hand.
- Recovery journey: its header estimate (350 s) against HARDEN-1's added steps; re-measure the shard.

BATCH-247A (4c841848e), 5 shared files, lists only: `package.json` unit list and
`reachability-producers.ts` (follow producer order), `repository-hygiene.test.ts`,
`expected-red-live-target.test.ts`, and `customization-service.ts` (no overlap with the `self_approved`
hunk). Neither branch touches the give-up or wait tables or their guards.

Both: recount `CLASSIFIED` and the pinned list after each merge (1372 here, 1393 and 1385 there; each adds
one pin). Outside HARDEN-1: the two branches both add migration 0204 and shards 154-158.

## Not checked

- No test was run; everything is from reading. B1 in particular is read, not reproduced.
- minimatch integrity and advisory ranges (taken from the first review); the code-scanning alert list.
- The merge's non-packet files (the batch's own 500+ files) and every refusal sentence for embedded values.
- `git merge-tree` trial merges (outside this brief); the clash list is from per-file diffs.
- Hosted CI, `scripts/check-records.sh`, the lane's reported gate results.
- That the runtime login's row security lets the notice query read the change's label in every case (the
  journey asserts it for one).
