You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/PUBLISH-SPEED-2-DESIGN from origin/packet/PUBLISH-SPEED-1 at 2ed329b85. Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: PUBLISH-SPEED-2-DESIGN. DESIGN ONLY, no runtime code. TOPIC: make publishing an owner's changes much faster without weakening release verification. Today verification (1,193 scenarios on the combined business, run one after another) is about 80% of publish time, and a combined business needs about fifteen reviewed releases of about a minute each (gap G02).
DELIVER docs/execution/designs/PUBLISH-SPEED-2.md (at most 250 lines) and a packet record with `Status: BUILT (design only)`, covering three options separately, each with measured evidence, expected gain, risk and build packets:
 A. Cleanup first: 31-34 s per verification, the lower-risk slice. What makes it slow, and the safe change.
 B. Concurrent scenarios. Settle how reads are scoped first (all reads share one candidate view holding read-snapshot state). Then: snapshot isolation, scenarios touching the same or related entities (exclusion and uniqueness probes read every live row), the three unsynchronised executor caches, the token counter, the document-number sentinel, evidence order, cleanup order, lock order and timeouts (a timeout is a failure, never a retry), connection limits. Measure whether the trust evidence inserts serialise.
 C. Publish a reviewed SET of changes as one release: what the preview, the independent approval and the verification must cover so that nothing is approved unseen, and what happens when one member is refused.
Also consider, and reject with reasons if unsafe, verifying only what a change can affect. No option may skip a scenario without a proof that it cannot change. You may write and run throwaway measurement probes in your sandbox PostgreSQL; commit none. End with a recommended order and the questions only the owner can decide.

=== BACKGROUND: review of PUBLISH-SPEED-1 (verbatim) ===
VERDICT: REVISE 2ed329b85ad46fdbb4885da87426ba43054e8310

# PUBLISH-SPEED-1 — independent Critical review (merge the safe part alone?)

Reviewed: `origin/packet/PUBLISH-SPEED-1` at `2ed329b85`, base `b8c587ad3` (`origin/claude/fix-245`), 4 commits, 7 files.
Method: read-only code trace (`git show` / `git diff`). Nothing was run. The lane's own gate numbers are taken from its record, not re-measured.

## Short answer

The four speed-ups do not change what release verification checks, and no stale or cross-release result can make a bad release pass. One thing blocks merging as-is: the change quietly loosens the page statement budget (M1). It is a small fix. Everything else is Low.

## Answers to the five questions

**1. Does verification still run everything, same inputs, isolation and refusals? Yes.**
- `release-verification-service.ts` and `release-activation.ts` are not in the diff. The scenario loop, the probes and the cleanup are byte-identical.
- Nothing about verification results is cached, skipped or reordered. The only caches are three derived lookups, each keyed by object identity (WeakMap) and stored only for a frozen input:
  - `datedBindings` (`module-runtime-interpreter.ts:3932-3949`) is keyed on the parsed catalog array. That array already comes from the existing by-content parse cache (`semantic-operation-gateway.ts:2563-2594`), so a different release content gives a different key.
  - `parentGuardsFromCatalog` (`semantic-operation-gateway.ts:2690-2704`) uses the same key.
  - `frozenLineStockBindings` (`line-stock-guard.ts:253-271`) is keyed on the request view's payload object, which the existing parse cache already treats as a deep-frozen clone made per view (comment at `semantic-operation-gateway.ts:2566-2572`; `cloneImmutableJson` at `request-runtime-view.ts:1079`, whose body I did not read). An unfrozen input is recomputed every time, so safety does not rest on this.
- All three values are pure functions of the catalog content. They hold no tenant, transaction or database state, so there is nothing to invalidate and no cross-tenant or cross-transaction path.
- The batched dependents check (`module-runtime-interpreter.ts:8331-8400`) asks the same relations, in the same order, with the same predicate, under the same role and row lock. It refuses with the first live relation by name, as before. Any answer that is not exactly `false`, or an array of the wrong length, refuses (fails closed).
- The role switch and its read now share one simple query (`:15257-15273`, `:15306-15337`). The read is still the second statement, and both checks still run before and after the DML. A result that is not exactly two answers refuses (`:15331`).

**2. Errors, rollback, timeouts, partial failure: same, with two narrow differences (L1, L2).**
- A failing `SET LOCAL ROLE`, `RESET ROLE` or `RESET ALL` still fails the call. The connection is still destroyed on a failed reset (`request-context.ts:1047-1056`).
- PostgreSQL 13+ documents that `statement_timeout` applies to each statement of a multi-statement query separately, so timeouts should be unchanged on PostgreSQL 16. This is from the documentation, not traced or run here.
- Not swept: query wrappers outside `packages/postgres-provider/src`. Inside it, the meter (`request-work-meter.ts:105-128`) and both client proxies (`request-context.ts:597`, `module-runtime-interpreter.ts:8582`) pass the merged texts through unchanged. No test fake answers the module role read by text.
- No retry, savepoint or rollback path was touched.

**3. Controls: genuine, but one half is uncovered and a limit was weakened.**
- All four manifest entries mutate the real line, and their kill tests exist under the exact names given. The red reasons are the right ones (the role-check refusal, the reset refusal, the leaked setting, the verifier's own negative probe).
- Existing tests already pin the relation named by the batched check (`catalog-extras.test.ts:434-448`, `module-runtime.test.ts:3073`), so a wrong index would go red.
- Weakened: the page statement budget (M1). Uncovered: the `RESET ROLE` half of the merged cleanup (L3) and the three memos (L4).
- No existing test, pin, control or ceiling was edited. The new test is tagged for `postgres-3` on line 1, which is all that registration needs.

**4. Is the STOP part fully absent? Yes.**
- The diff has no concurrency, no flag, no environment switch and no dormant branch. The only "unused" path is the per-relation fallback in the dependents check (L5), which is the old code kept for a case the compiler cannot produce today.

**5. Concurrency: see the last section.**

## Findings

### M1 (Medium, blocks) — The page statement budget is loosened without a real saving
- Where: `request-work-meter.ts:40` adds one per `client.query` call, and `:55` returns early for a `SET`/`RESET` head. The merged texts at `request-context.ts:1051` and `module-runtime-interpreter.ts:15257-15273` each send two statements in one call.
- Effect: the meter now reports 1 fewer statement per connection release and 2 fewer per `withModuleRuntimeRole`, while the server still runs the same statements. This is a weakened test instrument, not a runtime defect. The meter's own contract says it counts "as the server's statement log counts them" (`request-work-meter.ts:11-12`).
- Scenario: `task: confirm` is capped at 302 statements over 21 transactions (`test/performance/page-budgets.ts:94`). After this merge its measured count drops by one per connection release (`request-context.ts:279`, `:691`, `:770`, `:791`) and two per module role switch on its write path. A later change that adds that many real statements passes `page-budget.test.ts:235` unnoticed. Read-only pages move less: their snapshot uses `MODULE_RUNTIME_READ_ROLE`, which the packet left alone. `page-budgets.ts:8` says a ceiling is lowered in the commit that earns it, and here nothing was earned.
- Not measured: the drop per page. I traced the counting rule only and did not run the budget test, so I give no number.
- Smallest fix (either one):
  - Count the merged envelope texts as the server does. In `RequestWorkMeter.observe`, add the extra statement for the two known shapes (`RESET ROLE; RESET ALL`, and a role statement followed by the role read). Update `envelope()` in `test/unit/request-work-meter.test.ts:21-29` to send what `request-context.ts` now sends.
  - Or re-pin every `PAGE_BUDGETS` statement ceiling from one CI run, with the reason, and correct the meter's doc line.
- The first is preferable: it keeps the pins comparable with every earlier measurement.

### L1 (Low) — A broken later relation now hides an honest refusal on an earlier one
- Where: `module-runtime-interpreter.ts:8373-8392`.
- Scenario: relation A has a live dependent and relation B's source table is unreadable. Before: `MODULE_ARCHIVE_RESTRICTED` naming A. Now: the one statement fails with the raw PostgreSQL error and aborts the transaction. The archive is refused either way, and without a dependent on A both versions fail on B.
- Fix: none needed. One sentence in the record is enough.

### L2 (Low) — The dependents check reads one snapshot instead of one per relation
- Where: same block. Under READ COMMITTED the old loop took a fresh snapshot per relation. Both versions run after the same parent row lock (`FOR NO KEY UPDATE`, `:8317-8328`), so whatever that lock guarantees against a concurrent child insert is unchanged. One snapshot is, if anything, the more consistent read.

### L3 (Low) — The `RESET ROLE` half of the merged cleanup has no control
- Where: `test/postgres/publish-speed-envelope.test.ts:93` asserts the next borrower's role, but nothing sets a session-level role first, so that half of the assertion cannot fail. `RESET ALL` does not reset the role.
- Scenario: a later edit drops `RESET ROLE` from the merged string. Every test in this packet stays green.
- This gap predates the packet (no control covered it before either).
- Fix: after the `after` read, send a session-level `SET ROLE north_star_module_runtime`, and add a fifth manifest entry replacing the string with `'RESET ALL'`.

### L4 (Low) — The three memos have no test
- Where: `module-runtime-interpreter.ts:3932`, `semantic-operation-gateway.ts:2690`, `line-stock-guard.ts:253`.
- By construction they are sound (question 1). The harm if one ever went wrong is silent: an empty line-stock binding list makes `requireNothingWaiting` return at `line-stock-guard.ts:285` without checking.
- `Object.isFrozen` is shallow. Production payloads are deep-frozen; a hand-built fixture frozen only at the top and mutated in place would read a stale answer. The existing parse cache carries the same assumption.
- Fix: one unit test. Two frozen catalogs with different content give two different answers, and the same frozen catalog gives the same object.

### L5 (Low) — Fallback path cannot run today
- Where: `module-runtime-interpreter.ts:8393-8398`. `relationColumn.postgresqlType` is the literal type `'uuid'` (`packages/compiler/src/storage.ts:624`), so the per-relation loop runs only for a single restricting relation. Harmless. Keep it or say so in the comment.

### Note — Record
- The record-claim `head` is `d832e4943`; the branch tip is the docs-only commit `2ed329b85`. No code differs.
- "Critical paths: none edited" is correct against the pathspecs in `AGENTS.md`.
- The lane did not run full CI, the full unit and architecture suites, or the page budget test. `release-activation` ran 13/15 and preflight 14/16, both explained as sandbox limits. I could not confirm those explanations.

## 5. Running the scenarios concurrently

Sound in principle, with conditions. I recommend a design packet, not a build.

Why it can work here:
- Probe writes go through the operation gateway one invocation at a time (`release-verification-service.ts:3658`), and probe rows are committed, since later scenarios and the cleanup read them. I saw no savepoint in the verifier.
- The policy epoch lock is `FOR SHARE` (`db/migrations/0033_definer_search_paths.sql:723-727`), so write transactions do not queue behind one another on it.

Not established: how reads are scoped. All reads share one candidate view (`:3765-3822`), and the lane's record says that view carries request-scoped read-snapshot state. A read snapshot is one connection, serialised, with identical reads answered from a memo (`request-context.ts:560-640`, `module-runtime-interpreter.ts:8560-8582`). The design must settle this first.

What a design must keep:
- **Transaction snapshot.** A read must never be answered from another scenario's memo or from a snapshot opened before its own writes committed. Either each worker gets its own view and snapshot state, or reads stay serial.
- **Committed-row visibility.** Probe rows are real committed rows. Searchable-exclusion and uniqueness probes read every live record of an entity, so they see other scenarios' rows. Scenarios must be grouped so that no two that read or write the same entity (or a related one) overlap, or such probes stay serial.
- **Executor state.** `#createdRecords`, `#observedFixtures`, `#sharedArrangements` (`:1659-1682`), the token counter and the document-number sentinel are unsynchronised. Arrangement creation must happen once per key.
- **Evidence order.** Results and digests must be assembled in plan order, whatever order scenarios finish in.
- **Cleanup order.** `archiveProbeRecords` (`:1898`) archives in reverse creation order so children go before parents. That order must hold per dependency chain.
- **Locks.** Dated-source writes take a per-field exclusive advisory lock (`module-runtime-interpreter.ts:4171`), and archives take the parent row lock. A design needs a fixed lock order or a deadlock rule, with `lock_timeout` treated as a verification failure, never a pass or a retry-until-green.
- **Still to check.** Whether the trust evidence inserts (five per operation) take a serialising lock or chain. If they do, the gain is small.
- **Resources.** A bounded worker count below the pool maximum (4 in the test helper, `test/helpers/postgres.ts:168`) and below `max_connections`, leaving the workflow verifier its own connection.
- **Failure.** The first failure still fails the release, and cleanup still runs after in-flight scenarios settle.

Cleanup (31-34 s of each verification) is separable from the scenarios and is the lower-risk first slice.
