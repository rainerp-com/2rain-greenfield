You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/PUBLISH-RETRY-1 from origin/packet/PUBLISH-SPEED-3-CLEANUP (a844ebafc, accepted). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: PUBLISH-RETRY-1. TOPIC: an interrupted or failed publish can always be tried again. Critical: release verification and activation. Record: docs/execution/packets/PUBLISH-RETRY-1.md.

PROBLEM (review below, M1 and M3). The release id is tied to its content, so the same change gets the same release id. If a verification is killed half way (a deploy, a restart, a power cut) or its cleanup fails, its probe records stay live. The next approval of that same change is refused for good, by the name check or by colliding probe values; a first-party release then never starts on that database again without a repair by hand.

FIRST prove it on the base with PostgreSQL: kill a verification (a) during the scenarios, (b) between evidence and cleanup, (c) during cleanup, then approve the same change again; and the same for a first-party release at start-up. Write down what a person sees in each case.

BUILD:
 1. Before a verification starts its scenarios, under the same release scope lock, the probe records that an EARLIER, UNFINISHED verification OF THIS RELEASE left live are archived by the same dependency-ordered cleanup and through the same write path, and named in its report. Only if that fails is the approval refused, with a sentence that says what to do next. Scenarios start only after the leftovers are verifiably gone.
 2. Never touch a record that a person made. A leftover is recognised by proof, not by a name pattern or by age: the first change document written by this release's verification identity while the release had neither admission nor evidence, with no later change by anyone else. If any other change touched it, refuse by name and change nothing. A test for each way a real record could look like a leftover.
 3. Leftovers of an abandoned draft (another release id) are found and cleaned by the same rule, at the next verification of that application or in the worker; choose the smaller one and say why.
 4. Two verifications of one release at once (two processes starting on one database): one works, the other waits or is refused plainly; neither admits a release while probe records are live. Prove with two sessions.
 5. The page in Customize and the start-up log map every code of this family to a plain sentence.
 6. Check what the review could not: does any scenario make verification write a first change document that the cleanup never archives (docgen, postings, bookings, stock)? Enumerate by reading and prove on the combined business's definition. If there is one, fix the cleanup.
 7. The re-pointed SALES-PARITY control (review M2) lost its old meaning: add a control that proves that a record unreadable only at cleanup refuses the release.
Never weaken the evidence rule: no evidence is written before a successful cleanup. No time limit raised, no verification scenario skipped.

===== REVIEW =====
VERDICT: ACCEPT a844ebafc

# PUBLISH-SPEED-3-CLEANUP — second independent Critical read (confirm)

Read `816ec676e..a844ebafc` (the packet's own changes against the batch-246b merge parent) with
git show/diff only. Nothing was run. Line numbers are at a844ebafc.
RVS = `packages/postgres-provider/src/release-verification-service.ts`,
VCO = `packages/postgres-provider/src/verification-cleanup-order.ts`,
CAR = `packages/postgres-provider/src/composed-application-runtime.ts`.

No finding blocks. Every first-round item is closed in code. The controls are genuine. The one thing
the owner should know before a first customer is M1: the new refusal is permanent for that release and
there is no way out built yet. It fails closed and by name, and the base already behaved the same way
in the commonest case (see M1), so it is a required follow-up, not a reason to hold this packet.

## 1. First-review items: closed in code

| Item | Closed by | Evidence |
|---|---|---|
| H1 | Evidence is written only after cleanup returned; leftovers of an earlier attempt are refused by name | RVS:360-425 (`#executeForPersist` returns the persist step), RVS:616-631 (`persist()` after `#executeSemanticCandidateWithExecutor`, i.e. after `runThenCleanup` at RVS:701-707), RVS:427-479 (`#persistEvidence`, re-checks the staged root), RVS:488-525 (`#refuseLiveProbeRecords`). PostgreSQL proof: test/postgres/verification-cleanup-order.test.ts:308-361 |
| H2 | Subject, unit, conversion, owner of every quantity entry are one group; unproven fixture goes serial | VCO:387-392, VCO:488-495, VCO:519; facts from the definition RVS:1857-1867 and from each witness RVS:1935-1944; PostgreSQL case test:379-452 asserts `fixtureClears > 0`, scheduled, nothing live |
| M1 | Claim corrected; retry is told, logged, counted | request-context.ts:89 and :94-101; VCO:16-23; RVS:2120-2126. One stale sentence left, see L3 |
| M2 | Workers sized from free connections; a wait ends by name after 10 s | VCO:546-553, VCO:564-601; RVS:2092-2095, RVS:2114, RVS:2137-2140 |
| M3 | Lines sharing a header with a two-header line are one group | VCO:415-454; RVS:2202-2231 reads `inputContract.totalledRelations`, the same key `lockTotalledParents` reads (module-runtime-interpreter.ts:6285; compiled at compiler/src/projections.ts:3847-3850) |
| M4 | Serial arm asserted serial; count checks in production | test:224-241; VCO:268-274; RVS:2173-2178 |
| M5 | Every company-owned entity has an edge to the legal-entity master | VCO:457-469; RVS:2076-2082 |
| L0 | Recorded (shard added by hand as 6b81ebfd did) | record only; package.json word-diff shows additions only |
| L1 | Recorded | record only; `#token` RVS:4328-4342 unchanged |
| L2 | Reverted | SALES-PARITY diff against 816ec676e touches only the two re-pointed entries |
| L3 | Record says Node 22.22.2 for final runs | record only, not checkable by reading |

## Medium

### M1. The by-name refusal is permanent for that release, and nothing lets the owner out
- Where: RVS:376-377 and RVS:488-525 (refusal); CAR:1885-1925 (`ensurePersistedRelease` returns the
  already-staged release for the same content hash, so the same content always gets the same release
  id); customization-service.ts:2709-2731 (a re-draft of the same change on the same parent returns the
  same patch and release id); CAR:685-694, :801, :831, :937, :981 (first-party releases at start-up go
  through the same admission).
- Scenario A (Customize): an approval passes its scenarios, then one archive fails for a passing
  reason (the new 10 s connection wait on a busy pool, a second deadlock, a dropped connection). Approve
  again: `VERIFICATION_PROBE_RECORDS_LEFT_LIVE ... cannot be approved again`, every time. Drafting the
  same change again returns the same release. The only way through is to draft a *different* change
  (any difference gives a new content hash), and then the old probe rows stay live and are never
  reported again (the record's "Not verified" says this).
- Scenario B (start-up or upgrade): the process is stopped (Ctrl-C, restart, power-off) while a
  first-party release is being verified. Its probe rows are live under that release id. Every later
  start refuses that release by name. There is no "different draft" here; it needs the database fixed
  by hand or wiped.
- Scenario C (start-up, Scenario A's other form): a first-party release passes its scenarios at
  start-up and one archive fails. The base wrote evidence first, so the second start admitted it (H1).
  Now that build never starts on that database again without a repair by hand.
- Why this does not block: (1) it is the fail-closed half of H1; the only alternative that exists in
  the code today is admitting the release with the rows live. (2) Scenario B is very likely not new:
  probe tokens are derived from release id + content hash + ordinal (RVS:4328-4342), so a re-run of the
  same release repeats the same values and collides with its own leftovers; the lane's own test note
  says the leftovers "also make a scenario fail" without the check (test:344-345). So the base was
  already stuck after a kill on any application with unique probe values, with a worse message. I
  inferred that from code and the lane's note; I did not run it. (3) What is new is Scenario A, which
  used to be admitted wrongly.
- Can a real person's record reach it: no path found. The check runs only when the release has no
  admission (`getTenantRelease` joins `tenant_release_admissions`, release-repository.ts:536-556;
  `ensureReleaseAdmitted` returns first, CAR:2093) and no evidence (RVS:376). A release nobody has
  admitted is not live, so only verification writes under its id. Scoped by tenant and environment.
- Does it fire on archived rows: the shape matches the writer (`archiveStatus` /
  `valueState(true)` -> `{state:'VALUE',value:true}`, module-runtime-interpreter.ts:7016-7020, :17385)
  and the proof's own query uses the same literal over every record written in the window and is green
  on both applications (test:58, :132-149, :267-276, :440-444). So after a clean cleanup the check finds
  nothing there. Not proven on an application with docgen, stock holds or postings (see Not checked).
- Smallest fix (follow-up packet, before the first customer): on a retry, archive the named leftovers
  first through the same cleanup and refuse only if that fails; until then change the message to say
  what to do ("change the draft, or ask support to clear the listed records") and put the code in the
  Customize refusal mapping (today only the logic-block refusal is mapped, customization-service.ts:3443-3450).

### M2. Re-pointed SALES-PARITY control 2 proves less than before (forced by batch 246, not false)
- Where: test/evidence/SALES-PARITY.expected-red.json:298-313; test/postgres/document-numbering.test.ts:777-837;
  RVS:3159-3186 (batch 246's `#currentRevision` throws the same code `VERIFICATION_PROBE_RECORD_UNREADABLE`
  during the scenarios).
- On the merged tree the release in that test is refused by the batch's revision read whether or not
  the cleanup refuses. The mutant (cleanup refusal removed) is still killed, by the assert that the
  refusal names every record left live (the names come only from the cleanup's error, appended by
  `runThenCleanup`). So the control still proves "the cleanup names what it leaves live"; it no longer
  proves "a record unreadable only at cleanup refuses the release". The new count check does not cover
  that either: `archived++` runs for unreadable records too (RVS:2141-2143).
- Smallest fix (follow-up): one case where the get fails only at cleanup time (answer `unsupported`
  after the scenarios), asserting the release is refused.
- Control 1 (`verification-reads-records-through-a-plain-get`): still the same claim. The mutation
  deletes the read-model exclusion at its new home (RVS:1843); only the kill message changed.

### M3. Two verifications of one release at the same time, outside Customize
- Where: RVS:376 (existing evidence returns before the leftover check). Customize approvals are
  serialised by `withReleaseScopeLock` (`approve` -> `#approveOrStage` -> `#locked`, customization-service.ts:3337-3370, :3980), so this needs two
  processes starting on one database.
- Scenario: both start with no evidence and no rows; A finishes and writes evidence; B's cleanup fails
  and leaves rows live; the next start finds A's evidence and admits the release with B's rows live.
  If B starts while A is mid-run instead, B is refused by name for A's in-flight rows (wrong message,
  fails closed, passes on the next try).
- Pre-existing in kind (the base had no guard at all). Smallest fix: a per-release advisory lock around
  verification, or run the leftover check on the existing-evidence branch once M1's recovery exists.

## Low
- L1. A connection-wait failure does not wait for archives in flight: `Promise.race` (RVS:2137-2140)
  rejects every worker at once while the real archives keep running, against the header's "archives
  already in flight settle" (VCO:22-23). Rejections are handled (race subscribes to both). Effect: a
  few more records are archived after the refusal is reported.
- L2. `watchConnectionWaits` fires on the whole pool: waiters at every 250 ms poll and no connection
  handed to anyone for 10 s (VCO:576-594). A healthy slow cleanup hands out a connection per archive,
  so I found no way it cancels one; it needs every connection held for 10 s straight. The pool is shared
  with other requests (max 4 or 6), so the trigger can be somebody else's long transaction, and then M1
  makes that publish permanent.
- L3. RVS:2061 still says "Nothing is retried" beside the corrected header (VCO:16-21).
- L4. The service count check (RVS:2173-2178) cannot fail when the scheduler resolves (a second counter of the same
  events; VCO:268-274 already checked). Harmless. Neither check fails on records verification archived itself:
  a `not-found` answer returns null and is counted (RVS:2271-2278, RVS:2141-2143).
- L5. `deadlock-retry-logged` proves the notice is called (request-context.ts:89), not that the
  cleanup logs and counts it (RVS:2120-2126).
- L6. The leftover query scans change documents by release id with no index (record says so).

## 2-7. Answers
2. Blocked for good: yes, for that exact content (M1). Real person's record: no. Way out: none built;
   a different draft only. `watchConnectionWaits`: no cancel of a healthy run found (L2). Count check on
   self-archived records: does not fail (L4).
3. Evidence only after cleanup: yes (RVS:616-631); a failing leftover check or scenario throws inside the
   body, cleanup still runs, nothing is persisted. `registerTenantRelease` is reached only after the
   evidence read back (RVS:467-478, CAR:2102-2120). Stale evidence: `read` binds to the release root;
   `#persistEvidence` re-checks the staged root. Concurrent approvals: M3.
4. Graph: nothing undeclared found on the statements the cleanup runs (readability get, fixture-clear
   update, archive). An undeclared coupling would be an archive refusal or a second deadlock: loud, the
   release is refused, no evidence. Stock holds: archive and line-archive lock the host and read live
   reservations (line-stock-hold.ts:806-830, :389-413); host, line and reservation are one group
   (VCO:395-407, RVS:2182-2199), resolved through the same `fulfillmentBinding` the hold code uses
   (line-stock-hold.ts:103-104). A probe that leaves a live hold makes the archive refuse in any order,
   serial too. HOLD-WRITERS-1 (92f918adc): its new `applyLineStockHold` call is on line transitions only
   (module-runtime-interpreter.ts diff, `kind === 'transitionStateEffect'`); the cleanup runs no
   transition; migration 0203 adds no trigger on module tables. No new coupling from it.
5. request-context.ts: one line, `deadlockRetryNotice.getStore()?.(error)`, after the 40P01 test and
   before the unchanged retry. Outside a cleanup the store is undefined: no behaviour change.
6. Controls: all 14 mutate the line they claim, and each `kills[].expected` is the message of the
   assertion its claim names (checked one by one against both test files); no test weakened, no limit
   raised (the 10 s wait is new, where there was none). Re-pointed anchors: M2.
7. ci.yml: one matrix entry (153) and one step, nothing else. Shard 153 is also wired by
   origin/packet/HOLD-EDIT-1, HOLD-WRITERS-1, LABOUR-COST-1, OWNER-JOURNEYS-4 and STAFF-APPROVAL-MERGE-1
   (none of them contains this packet).

## Not checked
- Nothing executed: no test, control, timing or hosted run. All findings are from reading.
- Whether any application makes verification write a revision-1 change document that cleanup never
  archives (docgen-created documents, postings at inventory-posting-service.ts:10473). If one does, any
  retry after any failed first attempt is refused for good, cleanup clean or not. The proof shows none
  on `distributor` and the measured-entry fixture only.
- That the base really sticks after a kill mid-verification (M1 point 2): inferred, not run.
- Whether the previous build still starts on a database where a newer first-party release was refused
  by name (M1 Scenarios B and C).
- Whether another test on the merged tree still shows a cleanup-only refusal of an unreadable record
  (M2): not searched.
- `refreshStoredTotals` with two line entities under one header at once: taken from the first review.
- The batch's own code, per the brief. Architecture tests the lane could not run green in its sandbox.
- Hosted time of shard 153 (240-273 s locally against a 420 s estimate).
