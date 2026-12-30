Verdict: ACCEPT
eb97c080cba73f652197412f581aae5c738bb507

Read with git only: the difference from 1674b1d40a, and what it touches. Nothing was run.

## Musts

None.

**The three of the first read, each cured at its cause:**
1. **Clocks.** `record-finish.ts:476-485`: a clock rule with `askedWhen` no longer sends the built-in check away. It stands in the one place every move goes through, so a person's press, a workflow, the clock, the assistant, many at once and a linked step meet it alike. Tested on PostgreSQL at CAD 500 and CAD 1,500 with a clock running, and by itself. Control `aw-clock-of-the-others` takes just that line away.
2. **"Nothing has it" beside "not booked".** `guard-move.ts:1452-1485`: asked only of some, the wider rule stands beside the older one, whether it refuses or warns. Asked of every record it takes the older one's place, as before. `move-condition.ts:238-242` lets both stand on one action. Tested with a pump of 20,000 (booked: not sold; free: sold; in a repair: sold) and one of 60,000 (in a repair: not sold). Control `aw-older-rule-stays`.
3. **Closed inside a set.** All four locks are there: `STAFF_PARTS_CLOSED` and `onNoForm` in the program, `staff_member_closed_part` and `staff_part_waits` in the database. Each is asked with a condition and with `null`; the same set without `askedWhen` still goes through. Three controls beside the older `aw-closed`, one for each lock. The change of `staff_part_waits` checks that the text it was written for is there, exactly once, and stops otherwise.

**Found by the lane itself, same kind, cured:** our own word on who waits for a thing (`record-hold.ts:164`), with a control.

**The shoulds of the first read:** work behind a bill is kept for the records that were asked (`billed-stands.ts`, `bookOfRecord`, by the same reader; what cannot be told counts as asked; control `aw-behind-a-bill`). The sentence on the credit limit says that later changes are held to it. An action added later is refused in words. A paper is signed on PostgreSQL only above CAD 1,000. Many records with one yes are tried. The hint before the press, and the missing tests of a workflow and the clock, stand under Limits.

**For a company that uses none of it nothing changes.** `applyGuardMove` leaves at once without `askedWhen`. `bookOfRecord` gives back the same book. The clock check, the word on who waits and the order of two booking rules answer as before. No byte is added to a design.

**Controls:** all 9,030 texts in `test/evidence` are found exactly once at this SHA, the fifteen of this piece included. The moved text of `sh-warning-replaces-refusal` still breaks what it claims.

**The owner's list:** no table, login, role, right, grant or new function. Two existing functions get one line each. Nothing opens. The record says so.

## Shoulds

None holds up the join.

1. `guard-move.ts:1471-1482`, the other order. "Nothing has it, only above CAD 50,000" stands first; then the owner asks for "not booked" of every record. He is refused with "already looks at this", which is not true of a machine of CAD 20,000. Nothing is lost in silence, but he cannot say what he wants. Cure: let the plain rule in where the one that stands carries `askedWhen` and is the wider one.
2. "The actions that lead ... do not all ask this" (`guard-move.ts:782-785`) names no way out, and no change takes a rule off an action. Name the actions that ask it and those that do not, so that the owner sees what is open.
3. `null` on the wider rule beside the older one leaves two booking rules, both of every record: right, but a held machine is refused twice in one message. The wider one could then take the older one's place, as it does when it is said of all at once.
4. Work behind a bill is judged by the record as it stands. A section billed at CAD 5,000 whose project is later written down to CAD 900 lets its work be called off. The record says "as it stands"; the approver's sentence does not. One half sentence there is enough.

## What I could not check

- I ran nothing: neither that the tests pass, nor that a control reddens or for its own reason. The record says all were run red and restored; the texts fit that.
- A record that is billed and whose rule goes by a total of lines: by reading it is the same reader; the test goes by a field of the linked record.
- The joins come from `git merge-tree` of this SHA with each branch singly, as they stood today: BATCH-296 f93358135c, BATCH-297 77042b902d, A2 a581498c28, A4 25343f1d34 (its note 2cdc72d740 on top), A6 c0c08666eb. 296 and 297 are not on top of each other yet; A2 and A4 stand on 1674b1d40a, not on this SHA; A6 stands on A5.

## For the joiner

**Order.** 296 and 297 first (296 brings A5 with it), then A1, then A2 and A4, then A6. A2 and A4 must first take this SHA in: until then they carry the three faults.

1. **Migrations.** 296 goes to 0440 and 297 to 0438, and the two overlap from 0434. A1's 0420, A2's 0421, A4's 0421 and A6's 0421 get the first free numbers after both, in the order A1, A2, A4, A6.
2. **`staff_member_closed_part` is restated whole by A1 and by A4.** Never carry either text over: it would take away the rows of 294, A5, BANK-RULES-1, TOGETHER-1 and 297. Write it again from the last text (`0440_line_customer_closed.sql` of 296 together with `0438_try_it_closed.sql` of 297) plus `('guardMove','$.**.askedWhen')`, and in A4's also `('guardMove','$.**.kind ? (@ == "wordsAgreed")')`. One restatement with both rows is simplest. A6 changes it in place by a text it looks for: see that this text still stands there once.
3. **`staff_part_waits`.** A1's change in place looks for the line on `addRatePlanVersion` with `prepared`. That line stands once in 0416 and in A5's whole text, which 296 has as `0434_button_lists_closed.sql`, so it should go through unchanged after 296 and 297. If it stops, look at the text; never loosen the check. A5's whole text must come before the changes in place of 297 (`0437_program_door.sql`, `0438_try_it_closed.sql`), or it takes theirs away.
4. **Controls that name the closed parts.** A row's control must break the LAST file that states it. Once A4 restates the function after A1, `aw-row-in-the-database` on A1's file breaks nothing: point it to the last one, with the 21 older ones (BATCH-266, 268, 271, BILL-PRICE-1, BUDGET-CHARTS-1, BUTTON-ACTS-1, FACTS-OF-DATES-1, FEE-AT-28-1, GOING-OUT-1, JOB-GAPS-276, LINES-FOLLOW-1, MADE-PLAN-1, MOVE-IN-BOOKS-1, PAPER-NAMES-1, PAPERS-LINKED-1, PARTS-BY-SECTION-1, PRICE-LIST-ANY-1, RECORD-PARTS-1, REPORT-OPENS-1, SELL-HOME-1, SMALL-GAPS-275) and those of 294, 296, 297, A4 and A6. SELL-HOME-1 also carries A1's new text for `sh-warning-replaces-refusal`: keep both. Then count every text once over the whole folder.
5. **A5's walker, `test/helpers/closed-in-sets.ts`.** Its shape for `guardMove` is `requires: { kind: 'notBooked', ...part }`, with the words "What waits for a signature has room for nothing else". No longer true. For `askedWhen` it must build `{ kind, requires: { kind: 'signed', field: 'x' }, askedWhen: {} }`, or it stays green without looking. `askedWhen` belongs neither in `OPEN_IN_A_SET` nor in `OPENS_BY_NAME`; the same for A4's `wordsAgreed`. In `staff-review-kinds.ts` keep both comments above `onNoForm` and every branch.
6. **Reader number.** 296 uses up to 322, 297 up to 317. `ASKED_WHEN_OPERATION_READER` (`asked-when-schema.ts:16`, now 309) must be ABOVE 321, not only free: 296's two new questions of a condition (`hasWords`, `dayOfMonth`, reader 321) are declared only for pages, and `askedWhen` takes them too. A4's 310 and A6's 310 follow. In `reader-rungs.ts` keep all.
7. **Shards.** 878 to 880 are taken: 296 goes to 891, 297 to 902. Renumber A1's three, A2's (881, 882), A4's (881 to 883) and A6's in `package.json`, `ci.yml`, `run-matrix.sh`, and in the first line of each PostgreSQL test. A1 now has `asked-when-kept` and `asked-when-signed` on 878 and `asked-when-booked` on 880.
8. **`move-condition.ts`, by hand.** A1 moved the shapes to `move-condition-schema.ts`.
   - Carry 294's `bankMatched` and `unchangedFor`, with `STANDS_ON_ISSUE`, `MOST_DAYS_UNCHANGED` and the issue conditions, there: authored with `...asked`, compiled with `...compiledAsked`, and `compile` in `record-fact.ts` through `whatItAsks`.
   - `MAX_MOVE_CONDITIONS` stays 12.
   - In the "each thing once" key keep every branch: `bankMatched`, `unchangedFor`, A4's `wordsAgreed`, `hasLine`, and A1's `nobodyHas`. The same in `askedOf` of `guard-move.ts`.
9. **`askedWhen` where the books issue a document.** `unchangedFor` may stand on an Issue; `unmetOnIssue` (`field-changed.ts`) knows no `askedWhen` and would ask it of every record without a word. Refuse it in words in two places: in `applyGuardMove` (not only in `applyRequirement`, which is not called when the rule stands already), and in `moveConditionProblem`. One test: "bank details unchanged for 30 days, only above CAD 5,000" on an Issue is refused.
10. **`condition.ts` and `condition-sql.ts`, by hand.** Keep `someLine`, `hasWords` and `dayOfMonth`, in the schema at every depth (also within `someLine`), in `conditionReads`, `some`, `conditionTruth`, `conditionProblem`, `conditionWords`, `needsDays` and `conditionSql`; keep `joinedTruth` and `plainWords`. Every other `switch` over a condition that A1 widened needs the two new leaves, and every one that 296 widened needs `someLine`: let the type check find them. `record-known.ts` needs nothing: a leaf goes on to `conditionTruth`, and a text that is empty or cannot be read is not known, so it is asked. Add one case to `asked-when.test.ts`: "asked only when Note has the words ...", with the words, without them, and empty.
11. **Batch 295** (`listEmpty`, `CompiledFact` in `move-conditions.ts` and `record-facts.ts`), which neither 296 nor 297 holds today: joins by text; see that `askedWhen` is judged before `unmetFacts` for actions still.
12. **A2** reads what an action still needs and asks `rulesAsked`; no text conflict but `ci.yml`. Its record says that the built-in checks (a clock on a finishing action among them) are not listed there. With must 1 cured, a record that a clock rule leaves out is refused by just that check, so A2's page shows nothing while the press refuses: a limit it states, not a fault of the join.
13. **A4** conflicts in `move-condition.ts` (point 8), the picture of the database and `ci.yml`. Its words can carry `askedWhen`; that is for its own read.
14. **A6** conflicts where A5 does: `reader-rungs.ts`, `staff-review-kinds.ts`, the controls of point 4, the pins, the producers, `package.json`, `run-matrix.sh`, `ci.yml`, the picture of the database, `expected-red-live-target`.
15. **`expected-red-live-target.test.ts`.** `CLASSIFIED` is 2,823 here, 2,934 in 296 and 2,981 in 297: count it anew. Keep `aw-set-in-the-database` on the list of those looked at by hand, beside what the others add. When its migration gets a new number, its file name in the control follows.
16. **Further text conflicts** with 296 and 297: `packages/compiler/src/projections.ts` (imports only; keep both), `repository-hygiene.test.ts`, `reachability-producers.ts` (order of `unit-10`), `company-rule-pins.json`, `staff-kind-fields.json`.
17. **Make anew, never by hand:** `db/schema.snapshot.json`, the pins of `customerBWords`, `staff-kind-fields.json`, the release lineage.
18. **After the join, run at least:** the six `asked-when*` PostgreSQL files, `closed-parts-in-sets`, `closed-parts-kept`, `sell-home`, `record-finish-lists`, `hire-right`, billed work, approvals in steps, migrations and grants, and the fifteen controls of this piece.
