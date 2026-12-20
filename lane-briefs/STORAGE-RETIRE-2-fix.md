FIX LANE STORAGE-RETIRE-2. Continue branch packet/STORAGE-RETIRE-2 from its current tip (git fetch origin; git switch packet/STORAGE-RETIRE-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/STORAGE-RETIRE-2.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS:
1. First merge origin/packet/BATCH-248B (newest) and do the ports (migration to 0210 or the next free number, snapshot regenerated); then make sure that origin/packet/BATCH-247 at 5ff507414 is in (merge it if it is not). F2 can only be seen on that tree.
2. F1: act on a retired plan (converge, treat options as abandoned) only when EVERY generation of it is EXPIRED; take ACCESS EXCLUSIVE on the table with the existing lock timeout and read the emptiness again under that lock, before any ALTER. Test with two companies in that window; a control.
3. F3: after 'Paused' is live, write 'On hold' through the gateway and assert the interpreter's own refusal; point the control there.
4. F2 is the packet's purpose, so it belongs here. Reproduce it through the staff worker: a design that was prepared and then (a) lapsed, (b) withdrawn, then the revised one is sent. If it is refused, a preparation that can never go live any more must stop being a live root: re-create the reader from its NEWEST body with one clause, proven from recorded facts only (lapsed past its own expiry, or withdrawn, and no activation ever swapped it in), never from age alone. An approved, pending, or in-flight preparation stays a root. Race: an approval against a lapse in two sessions. Controls for each. If a preparation has no recorded expiry, say so in the record and use the withdrawal and lapse events that staff review writes.
5. F5, F6, F7, F9: fix with a test each. F4: say the true waiter budget, measure the first uncached prepare, and make the cache evict the least recently used entry with a bound on its size; do not raise a limit. F8: the staff path shows the plain next step and no other company's identifiers.
6. addField key: APPROVED by the orchestrator, but NOT here. It becomes its own packet, FIELD-ID-CHOICE, with the reviewer's conditions (no key = today's ID byte for byte; explicit, validated, fixed once released; both builders can set it; no automatic <slug>_2). Write that in the record.
Storage reviews stay off by default.

===== REVIEW =====
VERDICT: REVISE d0cea224f

# STORAGE-RETIRE-2 — independent Critical review

Subject `origin/packet/STORAGE-RETIRE-2` at `d0cea224f` (code head `1ab382520`), base `origin/packet/STORAGE-RETIRE-1` `dbb09d3b3`. Port target `origin/packet/BATCH-248B` at `3f1ca0002`. Read-only (`git show/diff/grep/merge-tree`). **Nothing was executed**: every statement is by reading. `mat` = `packages/postgres-provider/src/module-storage-materializer.ts` at the subject.

## Summary

The union for choice options never narrows, the accepted check is exact, the definer function is sound, the cache cannot serve another company's plan, and four of five controls are genuine for the line they name. No path drops or retypes data.

Two things stop an ACCEPT:

1. **F1** — the packet turned "retired" from "accept what is there" into "run DDL on it", but "retired" still includes a design another company staged seconds ago and has not yet handed to its approver. Converging over it can leave that company's later go-live green and its saves refused for good.
2. **F2** — on the real review path (BATCH-248B) an approver's "No" does not produce the state the tests model. By reading, the ordinary case is not healed by this packet. This does not need a code change here, but the claim must be cut down or shown.

Required before ACCEPT: F1 (about 15 lines) and F3 (one test assertion). Everything else can ride the integration or a follow-up.

## Findings, worst first

### F1 (Medium-High, blocks) — convergence runs DDL over a design that can still go live

- **Where.** `mat:4406` (`RETIRED_GENERATION_STATES = ['PREPARED','EXPIRED']`), `mat:1759-1826` (`planInertPreparation`), `mat:1898-1969` (`convergeInertTable`).
- **Why it is reachable.** A generation is `PREPARED` when `prepare` commits. Its target becomes a root only when the preparation row is written, after verification (`customization-service.ts:2973` then the row; on BATCH-248B `staff_record_review_generation` → `#prepareStorage` → admission → `staff_insert_review_preparation`). In between it satisfies the retired predicate (`mat:4420-4444`, `:4484`). STORAGE-RETIRE-1's review noted this and it was harmless then: retired only meant "accept". The same-company guard (`CUSTOMIZE_DRAFT_STALE` / `ANOTHER_REVIEW_PENDING`) does not cover another company, and tables are shared.
- **Scenario (silent, then permanent).** Company B stages record type T {Memo}; its worker is verifying. Company A sends T {Memo, Region required}. A's prepare reads B's plan as retired, finds T empty and unclaimed, and converges: `ADD COLUMN region ... NOT NULL` (`mat:1932`). B's preparation row lands, B is approved. B's final check merges roots A and B: Region NOT NULL is expected (A is a pending root), so it is green. B goes live. Every save of T by B fails with 23502, because B's release never names Region. Nothing reports drift.
- **Reach.** It needs a second company proposing the same record-type or field ID while the first company's worker pass is between staging and its preparation row. With one company it cannot happen.
- **Scenario (loud, global).** Same window, but A's design drops B's required Code: `DROP NOT NULL` (`mat:1961`). When B becomes a root the catalog shows `altered managed column` for every company's prepare and go-live. If F2 holds, B stays a root even after its review lapses, so this does not clear by itself. With choice options the same window gives `LIVE_SET_SHAPE_CONFLICT` for everyone (union {A,B,C,D} written while both {A,B,C} and {A,B,D} become roots).
- **Honest limit.** The sequential form (A's T live first, then B adds T {Memo}) already ends in the same 23502 by reading (`mergeCompatibleEntity` unions columns, `mat:6868-6955`); I did not run it. What is new is that a design nobody approved can do it to a design already staged.
- **The emptiness test has no lock.** `pg_relation_size = 0` is read at `mat:1801` before any DDL, with no table lock, and never read again before `SET/DROP NOT NULL`, `ADD COLUMN NOT NULL` and the key rebuild. Today no writer can exist (a release naming T is a root, or waits on the storage lock), so this is an argument, not a lock. The test itself is conservative: it is zero only if the heap never held a tuple since the last truncate, so deleted-but-unvacuumed and rolled-back rows refuse; partitioned tables are `relkind 'p'` and refuse; toast cannot hold data when the heap is empty; row-level security cannot hide it.
- **Smallest fix.** (a) Act (converge, and treat options as abandoned at `mat:1774-1777`) only on retired plans whose every generation is `EXPIRED`; keep `PREPARED` for accepting only. `EXPIRED` can never enter an attempt (`loadGeneration`), so it is a proof for that generation; `PREPARED` without a row is not. The same design can be sent again later, but then under the storage lock, as the sequential case. `loadRetiredStorage` returns the subset; the tests already call `expire`. (b) In `convergeInertTable`, `LOCK TABLE ... IN ACCESS EXCLUSIVE MODE` first and re-read `pg_relation_size` under it; refuse if not zero. (c) One test: a `PREPARED` (not expired) leftover is not converged, with a control on the new condition.

### F2 (Medium, claim not shown) — a real "No" leaves the target a live root, so nothing is "abandoned"

- **Where.** `module_storage_read_kernel_live_roots` (`db/migrations/0033_definer_search_paths.sql:376-448`): a preparation with no approval is a root, with no expiry term, and preparations cannot be deleted (`0004:801`). `loadRetiredStorage` skips roots (`mat:4484`).
- **On BATCH-248B** there is no decline outcome (`0055:18`, `approve|retry`). "No" is a review that lapses or is withdrawn. `staff_review_request_spent` (`0207:92-97`) then has the worker set the generation `EXPIRED`, but the preparation row stays, so the target stays a root.
- **Consequence, by reading.** Review prepared, shown to the approver, lapses. The author renames "On hold" to "Paused" and resends. "On hold" is admitted by an accounted root, so it is not abandoned (`mat:1774-1777`), and the prepare is refused `ENUM_DOMAIN_NARROWING_REJECTED`, now with the sentence "an option that no released or refused design names" (`mat:8121`), which is false here. The revised record type is refused "a live release already stores this record type with another layout" (`mat:1811`), also false. The safe direction, but the packet's headline is shown only for a generation that never got its preparation row (a cut worker, `SESSION_ENDED`), which is what `expire()` in the harness models.
- **Smallest fix.** Not in this packet's files. One run on the merged tree first (prepare through the staff worker, let it lapse, resend revised) to confirm. If confirmed: a follow-up packet makes a spent preparation stop being a root (the reader, a Critical migration), and until then the record says claims 1 and 2 cover interrupted reviews only. Correct the two sentences now ("...or another change to this field is still listed for review").

### F3 (Medium, required) — "the application is the guard" is not tested where the guard matters

- Control `application-refuses-undeclared-option` mutates `module-runtime-interpreter.ts:17057` and reds on `sqlstate=23514` in a test that existed before. That is the database check catching it: the very guard that is gone once the check holds an abandoned option. No test writes "On hold" through the gateway after "Paused" is live; `insertAsApplication` in the revise test is raw SQL.
- Writers by reading: `validateFieldValue` (`:17057`) and `:12586` refuse; docgen refuses choice copies at compile time (`canonical-model/src/document-generation.ts:180`). Imports, workflows, AI tools, linked moves and definer writers were not traced by me and are traced in the record by reading only. Option IDs in the test fixture are `namespace:option.<slug>`, not per field (how Customize mints them was not read); if that holds in general, "choices are not copied" is what keeps one field's option out of another's column; keep that refusal pinned.
- **Smallest fix.** In `module-storage-revise-after-refusal.test.ts` test 1, create a record with the abandoned option through the gateway and assert the interpreter's refusal; point the control at that assertion (the mutant then stores the row silently, which is the real harm).

### F4 (Medium) — cost: cold start, eviction cliff, memory

- **What a waiter can wait.** `beginLocked` (`mat:7335-7366`) tries the lock, and gives up after `maximumRetries: 5` x `retryDelayMilliseconds: 50` (`platform-runtime/src/module-storage-transition.ts:28-35`): about a quarter of a second, not 5 s. So every millisecond a prepare holds the lock is time in which any other company's prepare or go-live is refused `MIGRATION_LOCK_TIMEOUT` ("send the change again"). At 100 abandoned changes that window grew from 0.46 s to 1.9 s (record's numbers).
- **Cold process.** The cache is per process. The first prepare after every restart re-reads, hashes and canonicalises every retired plan inside the lock. Not measured: somewhere between the warm 1.9 s and the old 8.7 s at 100. The cost test reports `Math.min` of several runs, so it never shows this. Smallest fix: report the first (cold) run as well, and warm the cache outside the lock at start-up or before `beginLocked`.
- **Still linear.** About 14 ms per abandoned change warm. The record says "not constant"; the brief asked near constant.
- **Eviction.** `mat:4580-4583` is first-in-first-out and a hit does not refresh. Plans are walked in one stable order, so at 513 entries every lookup misses from the second check on: a cliff back to uncached cost. Fix: delete-and-set on hit, and evict nothing during one check.
- **Memory.** 512 whole verified first-party plans (target and transition) are held for the life of the process; size not measured.
- **Test bound.** `hundred.prepare < 10_000` and its comment "5 s x 5 retries" (`module-storage-retired-cost-first-party.test.ts:171-173`) describe a budget that does not exist (see above). State the real one.
- No product limit was raised. Work added under the lock per prepare: one query per scope (history), one small query, one or two per `createTable`: negligible. Live roots are still read uncached (unchanged).
- `retiredPlanAdditions` (`mat:4811`): I checked the function, function-grant and trigger builders: they depend on `tables.size`, the stock pair and the legal-entity master, all handled. An error here mostly fails closed (the real object reads as altered) but can also accept a subset-shaped object that only out-of-band DDL could create. The equivalence is argued, and tested with one plan copied 99 times. Add a differential assertion (subset result equals full result) over a few different plans.

### F5 (Low-Medium) — L2 is not healed in effect

An unreadable retired plan no longer throws, but its leftovers are `surplus`, so every company's prepare still ends `CATALOG_DRIFT` (`mat:4353-4360` only adds a name). The brief asked "refuses nothing but itself". Also, a process that cached the plan keeps accepting while a restarted one refuses. The record states the mechanism honestly. Decide at the first renderer bump; say so in the record.

### F6 (Low) — never-live proof: small gaps

- `0204:17-29` reads `to_release_id` only. A `SWAPPED` row's `from_release_id` also proves a release was the pointer; add it to the union (covers a pointer set without its own history row).
- In-flight activation is covered: a non-terminal approval keeps the target a root, and history plus pointer commit together. `AMBIGUOUS` is treated as live. Good.
- Failed attempts are named for the caller's own scope only (`mat:4531-4543`) and only when something is surplus; another company's failed attempt is not named. Not accounted, as the record says.
- Re-baselining (ADR-0066) was not traced: if it clears history, "never live" must be re-read there.

### F7 (Low) — convergence: claims slightly wider than the code or the test

- "Nothing is dropped": the search-key rebuild is `DROP COLUMN IF EXISTS` + `ADD` of the generated column (`mat:1967` → `:7737-7741`). No data (empty table, generated), but it is a drop, and dropped columns count toward the 1600 limit.
- Smallest fix for this group: correct the record's wording, add one field that changes requiredness to the test, and give the cases below the "another label" sentence.
- Not converged, so it ends as generic `CATALOG_DRIFT` with "an operator compares" as the way out: a changed default, a unique key or index redefined under the same name, a changed date-time capture check.
- The test title says "more, fewer and changed fields"; no field changes. `SET NOT NULL` and `DROP NOT NULL` on a kept column (`mat:1934-1938`) never run in a test.
- `mat:1821` says "the stored table is not empty" for a partitioned table.
- `mat:4766-4779` accepts any retired-only NOT NULL column as nullable on every table, converged or not: a small loosening, out-of-band only.

### F8 (Low) — sentences and what they reveal

- `mat:498` appends the whole drift list, and `mat:4508` names generation IDs of other companies. Drift entries carry physical names, column shapes and option IDs, and in the fixture option IDs contain the label's slug (`ns:option.on_hold`). On BATCH-248B every `ModuleStorageMaterializationError` maps to the closed code `STORAGE_REFUSED` (`customization-service.ts:1338-1339` and `:4460-4468` there) and the text goes to the worker log, so nothing leaks on the staff review path. It also means **none of claim 5's sentences reach a person on that path** after the port (the `composed-application-runtime.ts:972` caller was not read). When they are wired, show a sentence chosen by code, never the raw message.

### F9 (Low) — the docgen change has no test and no control

`docgen-bill.ts:219-237,597-610` is a billing-path change. Read in context: the cell key `copy<k>` matches where the cells are read (`:299`) and written (`:619`), and `fieldContract` is already read unguarded in this file (`:261`). One behaviour change: a blank used to fail the whole bill on NOT NULL (everything rolled back); now it is a named refusal, nothing is drafted and the withdrawals still commit, like the other per-line refusals (`:628`). The record says it is untested. Add one copy scenario before it is relied on.

## Question by question

1. **Data loss.** None found. The union only adds (`mat:3310-3321`). Convergence touches only tables no root claims, and never retypes. The one harm is F1 (writes refused, not rows lost). Lock and emptiness: F1.
2. **Refused, never live.** Proven for `EXPIRED`; assumed for `PREPARED` (F1). History reader: F6. Real "No": F2. Another company's activation of the same design: releases are per company, each with its own generations and history; the other company's release is a root while pending or live, so its tables are claimed and its options are not abandoned. The gap is only F1's window.
3. **Union check.** Exact: every expected option present, every extra one named by a retired plan, definition re-rendered and compared whole (`mat:3866-3906`); a parse slip fails closed. Writers: F3.
4. **Cache.** Key is company, environment, release and recorded root; stored only after full verification with that root; no code mutates a cached plan (grep). No stale or wrong-company plan. Eviction and memory: F4.
5. **Definer function.** `search_path = pg_catalog, pg_temp`, same scope guards as the existing reader, schema-qualified, EXECUTE to the materializer only, returns release IDs of the caller's own scope. Sound. Sentences: F8.
6. **Performance.** F4.
7. **Controls.** `abandoned-option-union-exact`, `widening-never-narrows`, `converge-only-empty-tables`, `was-live-never-inert`: genuine by reading. Claim 7's control: F3. The STORAGE-RETIRE-1 controls now run one named test and kill on distinct messages; assertion count is unchanged (29 before, 25 + 4 in the harness). No existing test is weaker.
8. **Ports onto BATCH-248B.**
   - `0204_storage_ever_active_releases.sql` and `0204_bank_completion_review.sql` have different names, so git keeps both silently. Renumber to 0210 (`scripts/renumber-migrations.mjs`) and regenerate the schema snapshot from CI.
   - `git merge-tree` is clean. BATCH-248B does not touch the materializer, `docgen-bill.ts`, ADR-0011 or `module-storage-transition.test.ts` since `dbb09d3b3`, so no function is changed on both sides. The reader count 5 → 6 applies cleanly.
   - The control's interpreter line exists verbatim there (`:17339`). No test there asserts the whole text or the end of the four lengthened messages (grep over `test/`); the two controls that match `managed catalog is not attributable: altered managed column` match a prefix.
   - Shard tags `postgres-135` and `postgres-composed` are provisional; check the shard time budget after the merge.
   - The semantic items are F2 and F8.

## `addField` with an optional field key

Yes, allow it. The column name is pinned to the field ID (`document-posting-admission.ts:602`, verified), so a fresh name needs a fresh ID, and a hidden suffix would break that pin. Conditions:

- Absent key means today's ID, byte for byte, so no existing digest moves.
- Explicit and validated (slug characters, unique in the record type, fixed once released); both builders can set it, no AI exception.
- Do not auto-propose `<slug>_2`: it is deterministic, so the next company (or the next refusal) collides again, and probing `_2`, `_3` shows what others abandoned. Propose a suffix from the patch's own ID.
- It is the machine form of "another label" that BATCH-248B's reuse path already asks for; the label a person sees stays.
- It gives a way out; it does not fix shared names between companies (L3). Record types need the same (follow-up 2).

## Not checked

Anything by execution. Import, workflow, AI-tool, linked-move and definer writers of choice fields. Re-baselining. The pre-existing sequential 23502 case in F1. F2 on a running system. Memory of the cache. The harness move line by line (counted assertions only). ADR-0011 beyond the amended paragraph. `AGENTS.md` was read for sections 4 and 5 by heading and key lines only. The advisor model was consulted after orientation and after writing.
