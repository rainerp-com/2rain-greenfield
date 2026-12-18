FIX LANE POSTING-RULES-1. Continue branch packet/POSTING-RULES-1 from its current tip (git fetch origin; git switch packet/POSTING-RULES-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L30.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (these replace the earlier fix brief where they differ). (1) CORRECTION: the earlier brief's reversal-date ruling is withdrawn. A reversal is always dated as the original entry, and is refused by the kernel's closed-books rule when that period is closed (docs/architecture/posting-kernel-guarantees.md reversal row). Remove the 'else today' branch in SQL and its TypeScript twin, fix tests, add one control, and mark record ruling 2 as corrected. (2) After a rule has posted for a document, the fields the rule reads are locked: an edit is refused with a readable message until the posting is reversed, and leaving the posted step by any step other than its reverse step is refused. (3) D2/D4 must hold on first press, not only on a re-press. (4) posting_rule_step must check the release is the active one. (5) Replace the three unit controls that mutate an uncalled TypeScript planner with controls on the code the product runs, and add the missing kernel controls the review names. Migration number: keep your current number; integration renumbers.

===== REVIEW =====
VERDICT: REVISE a7962d6cb33ae2205bcecca33c2102e18244d5ce

Re-review of the fix round. Reviewed: origin/packet/POSTING-RULES-1 at a7962d6cb33ae2205bcecca33c2102e18244d5ce (as expected), diff 6b8f6d602cc59791e675c8c19c347102ac0780eb..a7962d6cb, merge-base with main 3071170a5. Read-only: code read at the tip with `git show`, nothing run. The record-claim names head 9205ed31a; the only commit after it (a7962d6cb) touches the record alone, so the code is the same.

You (the fix lane) have not seen this review; everything below is an instruction to you. Continue the branch from its tip; never rebase or force-push. Line numbers are at the tip above. Claimed numbers, renumbered at integration: migration 0184, query reader rung 22.

## Why REVISE: one required change (R1). Everything else is low.

### R1 (required) — a reversal in a closed period is moved to today; it must stay on the original day and be refused

The fix brief you were given said "a reversal is dated on the original day when that period is open, otherwise on the reversal day in the current open period". That sentence in the brief was WRONG and is withdrawn. The governing rule is the posting kernel's existing one (docs/architecture/posting-kernel-guarantees.md, the scheduled-reversal row, line 19): a reversal is the exact mirror dated as the original; when that day is closed it is refused (or held), and a reopen releases it. It never moves to another day.

What the tip implements (the withdrawn rule), exactly:
- `db/migrations/0184_posting_rule_step.sql:337-339`: `day := CASE WHEN period.closed_through IS NULL OR held.accounting_date > period.closed_through THEN held.accounting_date ELSE today END;` (header comment `:23-25` says the same).
- The TypeScript twin: `packages/canonical-model/src/posting-rule.ts:891-897` (`date = ... ? held.posted.date : books.today`), module comment `:719`.
- Proved as intended behaviour by `test/postgres/posting-rule-step.test.ts:385-402` (asserts the reversal's day is today) and the unit test of the planner.
- Stated in the guarantees row this round added to `docs/architecture/posting-kernel-guarantees.md` ("original day while open, else today"), in record ruling 2, and in the record's "Test it yourself" text ("today's date once that month is closed").

Failing scenario: a deposit is forfeited on 2026-11-28 (Dr other current liability 150 / Cr other income 150, November). November is closed. In December someone presses Restore. Today the mirror is written in December: November's reported income stays 150 too high for good, December shows -150 that nothing in December caused, and the closed month and the document disagree, with no refusal and no notice. The period close exists to stop exactly this.

Fix expected:
1. `0184:338-339` becomes `day := held.accounting_date;` always. Do not add a new check: the writer's own line (`0184:119`, `ledger.closedBooks`) then refuses, the reverse step rolls back, and the record stays where it was. Refuse; do not build a hold queue (a step transaction has nowhere to hold). A reopen of the period lets the same step succeed.
2. `posting-rule.ts:894-897` becomes `date = held.posted.date;` (the existing `closedPeriod` refusal at `:909-910` then covers it). Fix the comments at `:719` and `:891-892`.
3. `packages/postgres-provider/src/posting-rule-step.ts:59`: the sentence for `ledger.closedBooks` says "Reopen that period or change the date before taking this step". For a reverse step "change the date" is wrong advice. Give the reverse step its own plain sentence, for example: "This record was posted on a day in a period that is closed through <date>. Reopen that period before reversing it." (the kernel can raise a distinct reason for the reverse step, or the caller can pass which step it took).
4. Tests: in the PostgreSQL test, step 6 must assert that Restore on the closed day is refused with that sentence, that the deposit is still Forfeited, that the entry count is unchanged, and that after `closed_through` is set back to NULL the same Restore succeeds dated 2026-12-10 (the original day). Change the unit test the same way.
5. One new expected-red control, PostgreSQL, named for the rule (for example `posting-rule-reversal-moved-out-of-closed-period`): the mutation puts the `ELSE today` fallback back at `0184:338-339`; the kill is the step-6 assertion. Keep `$n` parameters referenced; commit before measuring.
6. Words: the migration header (`:23-25`), the guarantees row, record ruling 2 and the "Test it yourself" paragraph must all say "dated as the original; refused while that period is closed; never moved". Mark ruling 2 in the record as corrected by the orchestrator, with the withdrawn wording named.

## Earlier review items, checked in code at the tip

- D1 (nothing posts): FIXED. `module-runtime-interpreter.ts:2665-2693` calls `postRuleStep` after the step's UPDATE in the step's transaction; `platform.posting_rule_step` (`0184:295-452`) reads the rule from the release's query catalog, the amounts from the stored rows, the accounts from `ledger_account_bindings` for the stored company, and calls `ledger_write_entry`, which is still the only writer. The catalog is re-derived and compared at admission (`document-posting-admission.ts:419-429`). `ledger_write_entry` in 0184 differs from 0155's body by exactly three hunks (the two reason lists and the new guard at `:87-91`); nothing else in the writer moved. Open-item posting coexists again (`open-item.ts:777`, `apply/open-item-posting.ts:230`); `endPostingRule` and `replace` exist.
- D2 (key): FIXED for what can happen now. A second post is only possible after a reversal and takes the next ordinal (unique index `0184:38-40`); a repeat with the same content writes nothing (`:433-440`). See L2: the request key itself is stored nowhere and the edit-without-re-press case is now a ruling.
- D3 (party and dimension scope): FIXED. No party and no subledger role exist any more (strict schema; the writer refuses control accounts, `0184:165-170`). Dimension links: `posting-rule.ts:398-403`; the writer re-reads every member in the entry company (`0184:193-213`).
- D4 (date edited while posted): FIXED only on a re-press (`0184:436-439`). See L1.
- D5: implemented as the withdrawn rule. This is R1.
- D6 (negative): FIXED in the kernel (`0184:375, 391, 408`) and the planner (`posting-rule.ts:766, 836`).
- D7 (roles): FIXED (`posting-rule.ts:77-104`): no retained earnings, no subledger, clearing, rounding, stock, tax or opening role; cash and undeposited funds allowed and named on their own line in the approver's change text (`render.ts`, `postingRuleCashNotice`).
- Announce-themselves items: legs on the review card, drafter targets (`targets.ts:1348, 1694`), the 200-line cap gone, `amountInvalid`, rulings and the merge line in the record: all done. Still open and already filed by you: no per-document journal preview before the step, no Customize screen form.

## Low items (fix in the same round; none blocks alone)

- L1 (needs a ruling, do not build without one): with posting per named step (ruling 4), two things leave the books and the document apart with no refusal. (a) An amount, date or line edited after the post step, with no step taken: Kept 150 posted, edited to 160, the books say 150 until someone reverses and re-posts. (b) Leaving the posted state by a step that is not the reverse step (your own test's "recheck", `posting-rule-step.test.ts:271-276`) keeps the entry on the books. Add both, in these plain words, to the record under "Rulings for the owner" as OPEN ruling 5, with the recommended answer: refuse edits to the fields and lines a rule reads while the rule holds an un-mirrored entry for that record ("This record is posted. Take its reverse step before changing it."), and say on the approver's change text when a step other than the reverse step leaves the posted state.
- L2: three unit controls certify the TypeScript planner, which nothing in packages/ or apps/ calls (`planPostingRuleEntry`, `postingRequestKey`, `postingRulePreview` have no caller outside tests). See Controls. Either wire the planner (the filed preview) or say in the record that it is a test twin.
- L3: `platform.posting_rule_step` trusts the `released` it is handed; `db/migrations/0183_open_item_target_issue.sql:60-61` checks the active release pointer and raises `ledger.staleRelease`. Add the same check (or show in the record which fence of the press already refuses a superseded release) so an in-flight request cannot post under an ended or replaced rule.
- L4: only the generic transition press calls the kernel. The other state writers in the census (`test/architecture/record-state-writers.test.ts`: fulfilment, purchasing, settlement, stock, open-item capabilities) move records along lifecycle edges without it. `genericStep` (`posting-rule.ts:182-212`) excludes only open-item steps. Refuse at compile a rule whose post or reverse step is an edge a capability of the type declares it moves (`capability-moves.ts`), with one refused case in the compile test.
- L5: the mirror row stores no link to its original (`reverses_entry_id` is set only for kind `reversal`, `0184:74, 246`); `originalEntryId` rides only in the digest. Record this, or store it.
- L6: a replacement that drops `reverseStep` while records are posted leaves them with no way back. Refuse it in `addPostingRule` (replace) or say it on the change text.
- L7 (integration note, no action in lane): 0184 re-creates `ledger_write_entry` from 0155's body. If another packet re-creates the writer in a later-numbered migration, the later one silently drops the other's lines. Say so in the record's integration notes.

## Controls

Genuine (each removes the protection it names, in the code the product runs): `posting-rule-step-posts-nothing`, `posting-rule-replay-posts-twice`, `posting-rule-reversal-not-mirror`, `posting-rule-closed-period-posted`, `posting-rule-kernel-foreign-designation`, `posting-rule-date-change-left-behind`, `posting-rule-unbalanced-admitted`, `posting-rule-system-role-admitted`, `posting-rule-dimension-crosses-company`. The 45 writer controls re-pointed from 0155 to 0184 keep their text (one `original` follows the changed civil-date line); nothing was weakened, and no existing test or limit was relaxed (the changed assertion in `test/compiler/document-posting.test.ts` follows the brief's coexistence instruction).

Not genuine for the product, replace or pair each with a kernel control:
- `posting-rule-negative-flipped`: mutates the planner. Add one that removes `0184:408` (and `:375`), killed by step 7 of the PostgreSQL test.
- `posting-rule-key-ignores-lines`: mutates a key function the runtime never calls. The protection that runs is the comparison at `0184:438` (`alreadyPosted`); add a control that removes it, killed by step 3.
- `posting-rule-foreign-company-account`: planner only; its kernel sibling exists, so keep it but say so in its claim.

Missing: the R1 control; the writer's new guard (`0184:87-91`: a `postingRule.post` with an original, or a reverse without one); the ended-rule stop (`0184:352`, and no PostgreSQL case ends or replaces a rule at all); the admission compare (`document-posting-admission.ts:422-429`); the step and same-transaction check (`0184:316, 321`).

## Migration lines (checked exactly)

`platform.posting_rule_step`, `north_star_internal.posting_rule_entry_text`: SECURITY DEFINER, `SET search_path = pg_catalog, pg_temp`. `posting_rule_key`: IMMUTABLE, same search_path, not definer. `ledger_write_entry`: unchanged header. REVOKE ALL FROM PUBLIC on all four (`:454-457`); one grant, `EXECUTE ON platform.posting_rule_step TO north_star_runtime` (`:458`). Every dynamic statement names tenant, environment and the stored company. No table, no role, no policy changed.

## Generic?

Yes. Any owner-built company-owned type, roles never accounts, one member for the structured change and the AI drafter, nothing industry-specific.

## Reachable from the product today?

Yes, partly: an owner can get a rule through the Customize assistant (drafter kind `addPostingRule`, then the normal approval) and the ordinary step button then posts; there is no Customize form for it and no journal preview before the step.

## Framing

The review question did not steer the verdict. The one required change comes from the orchestrator's correction of its own brief; the lane built what it was told.
