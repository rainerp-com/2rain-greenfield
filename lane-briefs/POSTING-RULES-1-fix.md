FIX LANE POSTING-RULES-1. Continue branch packet/POSTING-RULES-1 from its current tip (git fetch origin; git switch packet/POSTING-RULES-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L30.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (third round; change ONLY R1 and the ruling below, nothing else). (1) R1: enforce the posted-record lock at the ONE place every field write of a record passes through (the shared mutation preparation that create, update, move, line fill, template/raised lines, progress source lines, line archive and header archive all use), evaluated against the row as it will be written, not at a single caller. Enumerate the writers yourself with grep and add one PostgreSQL test per writer plus one control that removes the choke-point check. Line fill onto a posted record is refused (compile-time where other posting kinds already refuse, and at write). (2) The lock starts when the record passes its post step, whether or not any amount posted: a post step with zero amounts still locks the fields the rule reads until its reverse step. Test: Kept 0, Forfeit, edit to 150 -> refused. Leave the seven lows; list them in the record as known.

===== REVIEW =====
VERDICT: REVISE 90e576e556e5f8c63e04658742fbbb225c72c533

Third review, after two fix rounds. Reviewed: origin/packet/POSTING-RULES-1 at 90e576e556e5f8c63e04658742fbbb225c72c533 (as expected; the record-claim names 128ae1f13, and the one commit after it touches the record alone). Diff read: a7962d6cb..tip. Merge-base with main 3071170a5. Read-only: code read at the tip with `git show`, nothing run. The 26 controls were checked by script (each `original` occurs exactly once at the tip; each kill message is present in the named test file, one of them as a template string, `system-controlled role ${name} admitted`) and the new ones by reading; they were not executed.

Ruling numbers: the fix brief's "ruling (2), the lock" is the record's ruling 5; the fix brief's "ruling (1), the reversal date" is the record's ruling 2. Below, "the lock" always means record ruling 5.

You (the fix lane) have not seen this review; everything below is an instruction to you. Continue the branch from its tip; never rebase or force-push. Line numbers are at the tip above. Claimed numbers, renumbered at integration: migration 0184, query reader rung 22.

## Why REVISE: one required change (R1). It is narrow. Everything else is low.

The kernel, the reversal date, the active-release check and the controls are all right (see "Checked" below). The one thing wrong is that the posted-record lock (record ruling 5: after a rule posts, what it reads is locked until reversed) is called from one place only, `packages/postgres-provider/src/module-runtime-interpreter.ts:2671-2701`, and two writers of the same press never reach it with the written row. Both were found by reading; your tests must show them.

### R1 (required) — two writers change a posted record without meeting the guard

(a) Progress source edits: the guard reads the row BEFORE the write.
For an operation whose `definition.progress.action === 'floor'`, the real UPDATE is not made in the main body: `:2318-2327` stores it in `writeSource` and returns a projected row; the real write runs later in `afterReceipt` (`:2759-2781`, `withModuleRuntimeRole(connection, writeSource!)`). The guard at `:2685` has already run, against the unchanged row, and answered "unchanged". Which operations are floor operations: every active update and archive of a progress measure's source line type, and the archive of that line type's parent (`packages/canonical-model/src/progress.ts:176-195`). Nothing refuses a posting rule on such a type.

Failing scenario: an owner-built Sales order has lines with a progress measure (quantity delivered against ordered) and a posting rule that sums the line amounts on Approve. Approve posts 1,000. Someone edits a line amount to 400, archives a line, or archives the whole order. Each goes through: no refusal, no notice. The books say 1,000; the order says 400, or is archived holding a live entry (an archived record cannot take its reverse step until someone restores it; the kernel reads only unarchived rows, `0184:353`). This is exactly what the lock forbids. Reachable by an owner: progress is declared on record types the owner built (`packages/customization/src/apply/progress.ts`, `declareLifecycle.progress`).

(b) Line fill never calls the guard.
`executeLineFill` (`module-runtime-interpreter.ts:1593-1745`) inserts lines into an existing header (`insertRecord`, `:1722`) and bumps the header revision (`:1736`) on its own path; it does not pass `:2671`. A line fill is allowed in the header states the owner lists (`packages/customization/src/apply/line-fill.ts`, `allowedStates`), and nothing stops that list naming the rule's posted state. The sibling posting kinds already pin this at compile: `packages/canonical-model/src/line-fill.ts:215-231` refuses `frozenState` when the filled type has a document-posting engine or an open item and the fill names any state but the first. A posting rule has no such line. `declareLineFill` targets "a company-owned record type you built", so an owner can build it.

Failing scenario: a Cost transfer posts its line sum on Approve; its line fill ("append lines from a source") lists Approved among its states. After Approve, a fill appends three lines. The books keep the old total; the document shows more.

Fix expected:
1. Floor operations: call the guard AFTER the deferred write, on the same connection, outside the module role, in the same transaction: in `afterReceipt`, after `writeSource` has run and its result is compared (`:2770-2781`), call `postRuleStep(connection, releaseId, currentEntity.entityId, null, parsedInput.recordId, 'edit')` when `postingRuleWriteOf(...)` is not null, with the same `MODULE_POSTING_RULE_REFUSED` translation as `:2692-2701`. A refusal must roll the whole write back (confirm `afterReceipt` runs inside the receipt's transaction; if it does not, move the real write or the guard so they share one). Keep or drop the early call for floor operations as you prefer; the late one is the one that counts.
2. Line fill: after the lines are inserted and the revision is bumped, once the module-role scope has closed, call the guard for the header (`binding.targetEntity`, transition `null`, `recordId`) when a rule of `view.projections.query.payload` reads that type or its line table. A refusal becomes the fill's refusal with the plain sentence ("This record is posted. Take its reverse step before changing it."). In addition, or instead if you can show it is exact, add the compile line beside the two `frozenState` checks: a fill on a ruled type whose line table the rule reads may not name the rule's posted state.
3. Tests, PostgreSQL, through the real press (not the kernel called directly): (i) a ruled type whose line table carries a progress measure: after the post step, a line amount edit, a line archive and a header archive are each refused with the sentence, the stored row is unchanged, the entry count is unchanged; (ii) a ruled type with a line fill allowed in the posted state: the fill is refused, no line is added, the revision does not move. Add one case where a line edit of a posted record goes through the press and is refused by the kernel (today's only press-level line case, `test/postgres/posting-rule-step.test.ts:706-712`, passes on the fixture's own line guard and never reaches the kernel).
4. Two expected-red controls on product code, one per writer: each removes the new guard call; the kill is the matching assertion in 3. Commit before measuring; keep `$n` parameters referenced.
5. So this cannot recur: say in the record which writers of `north_star_module` rows inside `module-runtime-interpreter.ts` exist (the census in `test/architecture/record-state-writers.test.ts` names them: the press, `executeLineFill`, `setRecordLink`, the deferred progress write) and that each now reaches the guard with the written row; `raised.afterCreates` (`:2664`) was not traced by this review, trace it and say what it writes.
6. Words: the guarantees row and the migration header say "every write"; make them true, and update record ruling 5 and the control count.

## Checked at the tip and found built

- Reversal date (fix brief 1, record ruling 2): `db/migrations/0184_posting_rule_step.sql:385` is `day := held.accounting_date;` with no fallback; the writer's closed-books line (`:125`) refuses; the twin `posting-rule.ts` is `date = held.posted.date`. The reverse step has its own sentence (`posting-rule-step.ts:74-76`). PostgreSQL step 6 (`posting-rule-step.test.ts:639-678`) asserts the refusal sentence, the unchanged revision and entry count, and after a reopen the mirror dated 2026-12-10. A reopen exists in the product (0152 Close/Reopen), so a closed period holds a record, it does not strand it.
- The lock (fix brief 2, record ruling 5), main path: `0184:339-349, 368-375, 486-498`. Edit mode re-plans the stored record and compares roles, sides, amounts, members, date and currency with the held entry (never the account, so re-designating an account does not freeze records); an archive and any step out of the posted state but the reverse step refuse; a line write runs it for its parent (`:326-336`). Create, update, archive, restore, set-link, every transition and workflow writes all pass `interpreter:2671`. The state field is not caller-writable and no record is hard-deleted, so nothing else on that path leaves the posted state.
- First press (fix brief 3): `test:456-489` refuses the amount edit, the date edit and the Recheck step on the first press through the real press; a rename succeeds.
- Active release (fix brief 4): `0184:314-316`, the same check as 0183:60-61; test `:542-557`.
- Controls on product code (fix brief 5): the three planner controls are gone; kernel controls replace them; every missing control the second review named exists. The negative control's kill is the missing refusal sentence at test step 7.
- Second review L2, L5, L7: recorded as asked. L4: `posting-rule.ts:208-233` and `:329-354`, with unit cases for the step, the reverse step and a move out of the posted state. L6: `apply/posting-rule.ts:68-72`.
- Stranding: a posted record always has its reverse step while the rule names one (ended rules still mirror, `0184:380-396` runs before the `ended` return; a replacement keeps a reverse step; rule ID is derived from the type and survives replace and end). The remaining loud cases are L1 and L2 below.
- Double or lost posting: none found. One entry per (document, rule, ordinal) by unique index; the ordinal comes from the last held entry under the header lock; a repeat with the same content writes nothing; the writer's one-entry-per-transaction tripwire is unchanged. The writer body is untouched this round (the diff's hunks are the header comment and `posting_rule_step` only).
- Cross-company: the held lookup, line reads, balance reads and designations all carry the stored company; the two new statements that do not (`:333-334` the line's parent id, `:342-348` the header row) read by tenant, environment and record id and return only that record's own company and state.

## Low items (fix in the same round; none blocks alone)

- L1: compile does not require the reverse step to start in the post step's to-state (`posting-rule.ts:322-331` checks only that both are generic steps and differ; no other line of the file compares the reverse step's from-state). A rule whose reverse step starts elsewhere posts records that can never be reversed and, since this round, can take no other step either (`leftPosted`). Loud, and a replacement fixes it, but refuse it at compile: reverse step's from-state must equal the post step's to-state. One refused unit case.
- L2: a replacement that changes the post step's to-state or the reverse step leaves records posted under the old version refusing every step (the kernel knows only the current rule's posted state and reverse step, `0184:322-324, 374`). Say it on the approver's change text for a replacement ("records already posted under the old rule must be reversed first"), or refuse a replacement that changes either.
- L3: see "Open ruling" below; do not build it without one.
- L4: `0184:317-320` picks one rule per entity (`LIMIT 1`, header first). If a type could be both a ruled header and another rule's line table, its line-side guard would be skipped. Refuse that pairing at compile if it is not already refused, with one unit case.
- L5: the header comment `0184:40-42` ("every dynamic statement names ... the document's stored company") is no longer literally true for `:333-334` and `:342-348`; correct the words.
- L6: the active-release check holds no lock on the pointer (as 0183), so an activation committing between the check and this commit is not seen. Same as the precedent; say so in the record.
- L7: `test/unit` control `posting-rule-line-write-unrouted` proves the routing function only; after R1 item 3 a press-level case exists, name it in the control's claim.

## Controls

All 26 are genuine: each removes the protection it names in code the product runs (or, for the eight unit controls, in the compile and apply code the product runs), and each kill is an assertion in the named test. None certifies nothing. No existing test, control or limit was weakened this round. Missing: the two R1 controls.

## Migration lines (checked exactly)

Unchanged by this round: `north_star_internal.ledger_write_entry`, `platform.posting_rule_step`, `north_star_internal.posting_rule_entry_text`: SECURITY DEFINER, `SET search_path = pg_catalog, pg_temp`. `posting_rule_key`: IMMUTABLE, same search_path, not definer. REVOKE ALL FROM PUBLIC on all four (`0184:521-524`); one grant, `EXECUTE ON FUNCTION platform.posting_rule_step(uuid,text,text,uuid) TO north_star_runtime` (`:525`). No new function, table, role, policy or grant; the guard is a mode of the same function.

## Generic?

Yes, unchanged: any owner-built company-owned type, roles never accounts, one member for the structured change and the AI drafter.

## Open ruling (add to the record as OPEN ruling 6; do not build without an answer)

A post step that plans nothing writes no entry (`0184:508`, status `nothing`), so the lock never starts. With the packet's own Deposit: Kept is 0, Forfeit succeeds and posts nothing, then Kept is edited to 150 with no refusal. The deposit now reads "Forfeited, kept 150" and the books hold nothing, until someone takes Restore and Forfeit again. The same happens when a transfer is approved with no lines and lines are added after (where the line table allows it), and for records that reached the posted state before the rule existed. Record ruling 4 (posting is per named step) allows the last case on purpose; the first two are the same drift the lock was built to stop, and nothing tells anyone.

Recommended answer to put to the owner, in these words: "While a record stands in its rule's posted state with nothing posted for it, an edit that would give the rule something to post is refused: take the reverse step, change it, then post again." Side effect to state with it: records that reached the posted state before the rule existed are held to the same sentence.

## Rulings that look wrong

None of rulings 1-5 is wrong, and each is built as ruled on the main path. R1 is two side doors in the lock; the open ruling above is a gap the rulings did not cover.

## Framing

The review question did not steer the verdict. The second review graded "no lock at all" as low pending a ruling; the ruling then required the lock, so a lock with two unguarded writers in owner-buildable setups (one of them archiving a posted record for good) is graded medium here.
