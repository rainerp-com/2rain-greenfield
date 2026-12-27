# APPROVED-AMOUNT-1 — an approved amount changes only after the approval is taken back

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/APPROVED-AMOUNT-1` from `packet/BATCH-277` 13bc904ac. Critical: money, permissions, one migration. Names and amounts are invented. No new role, right, ledger role, account or tax rule. No question is open; the choices the owner may change stand under "Choices". **Joined in BATCH-281: 0353 is `0367_approved_amount`.**
Review (`reviews/APPROVED-AMOUNT-1.md` on `claude/review-APPROVED-AMOUNT-1`, read from the code, nothing run): REVISE at 0e79f79b0 (one point, B1, answered below); ACCEPT at 87a80b355.

## Before
- An estimate without lines, approved at 980.00 by somebody whose limit is 999.99, stayed open for editing: 1,020.00 was saved and it stayed Approved. The approval was used up by the move and nothing looked at it again.
- The same hole, further on: a record that went through at 500.00, where nobody had to approve, could be changed to 1,020.00; a button that asks for a value could write the amount; an amendment of a line took a released order from 900.00 to 1,800.00.
- **Another record changes** (a rate, a linked price): nothing moved by itself. A stored formula keeps what its last save read. But the next save of ANY field of the approved record read the rate again, so a note turned 980.00 into 1,020.00 without a word.

## Now
1. **When an approval stands.** A record went through a move that is approved by amount and has not been back since in the stage that move starts from. Only the design's own move decides it; no stage is guessed from its name or place. A move back, by whichever action, ends it; the next press asks again.
2. **The rule**, asked by the writers themselves before and after each write, in its transaction: while such an approval stands, a write that changes the amount (or its currency) is refused and rolled back whole, up or down. "Approved at 980.00 by Priya Holt. Take the approval back to change the amount. “Reopen” does that." Where the design has no action that leads back, it says so.
3. Went through where nobody had to approve: a new amount that needs nobody either is saved; one that needs somebody is refused, in its own words.
4. Whoever may not read the amount is refused without the figure.
5. **Another record changed:** a save of another field keeps the amount as approved: what it was worked out from is not read again while the approval stands. Changing the record's own link that it is worked out through is refused.
6. **Changed before this version:** such a record keeps its approval; its page says "Approved at 980.00, now 1,020.00", and the buttons that make a record or an order from it, bill its lines or collect it ask for a new approval first. Writing back what was approved is open.

## Review round 1
- **B1, an order closed short.** 10 at 90.00 approved at 900.00, 6 came, the rest closed: 540.00. Every button that makes a record from it was refused for good. Red first. Cured in `amountsChangedSince`: an order's own total at or below the approved one, in the same currency, is not "changed" (`insideApproved`). The guard on the writes is as it was: 8 of them (720.00) is refused, 10 (900.00) is saved. 900.01, and 540.00 in USD, are refused.
- The refusal no longer offers "add one in Customize" where Customize cannot: "No action of this record takes the approval back, so its amount stays."

## Doors and functions
- `approved-amount.ts` (new): the question. `module-runtime-interpreter.ts`: `updateRecord`, `insertRecord`, `setRecordLink`, `setArchiveState`, `transitionRecordState` ask it themselves, so the page, the assistant, linked steps, automations, a calculation, a totals refresh and an undo cannot go round it; an import only makes new records. `deriveStoredDecimals` and `keepIssuedCalculatedValues` for point 5. `purchasing-order-lifecycle.ts`: an amended quantity.
- `docgen-capability-executor.ts`, `docgen-bill.ts`, `docgen-collect.ts`: point 6. `serving-gateways.ts`: the figure, by the person's own read of the record. `move-approval-service.ts`, `record-approvals.ts`, `surface-composition.ts`: what the page says.
- Migration 0353 (provisional): `move_approval_standing` (reads only, in the trusted tenant and the named company), an order number and an index on `record_creation_occurrences`. No table, no grant to a person, nothing new in the sign-in: `approvalAmount` stays closed there as it was.
- Lock order as ADR-0094 point 9: the line, then its record FOR SHARE, both held already by the writer.

## Choices (the owner may change them)
- Closing an order's line at what was received stays free: nothing more is bought than was approved. Any other change of a released order's total is refused; an order has no way back to its draft, so the way out is another order, or cancelling this one.
- Point 5 keeps the approved amount instead of showing a new one: the rate is read again once the approval is taken back.
- A record of before that nobody approved is not stopped from being billed.

## Meets
- **LINK-SET-LATER-S3:** a changed link goes through `setRecordLink` (which gets the view as its second argument here) and `refillRecord`, whose `updateRecord` asks. The join keeps both signatures.
- **STAGE-BILLS-1:** a bill prepared by a stage uses `docgen-bill.ts`; the one call beside its source lock stays.
- The review's join notes name the two joined tests.

## Controls (`test/evidence/APPROVED-AMOUNT-1.expected-red.json`, 13)
All 13 run red for their declared reason and restored on the final code e13b0c5be. Writers: `apa-written-value`, `apa-move-writes`, `apa-order-amend`, `apa-line-changes`, `apa-line-joins`. What stands: `apa-last-passage`, `apa-below-limit`. The next step: `apa-next-raise`, `apa-next-bill`, `apa-next-collect`, `apa-inside-bound`, `apa-inside-currency`. Who is told: `apa-figure-told`.
Older ones pointed at the new text, same claims, not run again here: `bom1-all-or-nothing`, `header-write-whole-or-nothing`, `link-start-address-of-before`, `freeze-refusal-reaches-page`, `one-linked-snapshot-per-save`.

## Gates
Node 22.22.2, PostgreSQL 16 of the sandbox (en_US.UTF-8), vendored zone data.
- PostgreSQL: `approved-amount` 10 of 10 and `approved-amount-billing` 3 of 3, on the code of e13b0c5be. Before the cure of B1, on the product code of a8ae505f1 (the same until 0e79f79b0), 30 neighbours, all green: approve-by-amount and -people, x30-approval-block and -validation, approval-composes, approved-linked-step, step-posting-approval, named-approver, purchase-approvals, purchase-order-ending, posted-freeze, universal-calculations-2, calculations-joint, g16-linked-reads-s2, link-start, link-set-later, line-fill-member, docgen-raise, docgen-bill, billable-sources, logic-block-move and -rederive, linked-step-move, start-undo, merge-records, record-import, workflow-record-transitioned, workflow-consumer, batch-277-item-fills, migrations. At 43c39eddb, also before the cure: linked-step and linked-step-move, 14 of 14 each. Run again after the cure, on e13b0c5be: only purchase-order-ending (2) and docgen-raise (27), green; the other neighbours were not repeated.
- Unit, before the cure: the 76 files that read a changed module: 1,065 of 1,066; the red one (`steps-that-stay`: a linked step did not know the new refusal) is cured and green with the files of the linked step. After the cure: approved-amount, approve-by-amount and steps-that-stay, 18 of 18. Integration, before the cure, 483 of 483. Schema check: 353 migrations, no drift.
- Architecture, before the cure: all 47 files. Found and cured: the census of approval transactions, and a unit test that pulled in the database helper. Red only here, for the orchestrator to run: in `dependency-boundaries`, `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, and in `repository-hygiene` `matrix lock and legacy-process waits fail busy at their bounded deadline` (a real Docker); in `test-lock-observability`, `the matrix refuses to run when it cannot record its lease` and `the wrapper refuses when it cannot record its own lease` (a user who is not root).
- Preflight on e13b0c5be with this record not yet committed: 16 of 18 steps green. Red: `expected-red`, which refuses a tree that is not committed (by itself on the committed e13b0c5be: OK, 8,088 entries), and `lock-observability` with the two root-only tests above. Typecheck, lint, format and `regen-shared --check` are green.
- Not run: full CI, the browser specs, every other file; no page was clicked, the words are read from the page's own functions.

## Filed
- New lines, archived lines and lines that move to another record are refused by the first-stage rule already; the question in those three writers is a second lock, tested directly and not through a page.
- A proposed change of an order's line is refused when it is applied, not yet when it is asked for.
- An order that an amendment raised before this version (900.00 to 1,800.00) has no way back: its buttons stay refused.
- Collect with a price read through a link, and Bill time and Generate, bill by their own rates and not by the approved amount.
- A record type shared by all companies names no moves: there the stage it stands in decides.
- No live automation was run: an automation's write is the interpreter's, as every other.
- The approval goes by the amount, not by the quantities: of two lines approved at 1,000.00, one closed short and the other amended to give exactly 1,000.00 again is saved (review, round 2). The approval of changes holds quantities.
- The neighbour tests ran before the cure of B1, except two files; the batch's full run covers the rest.

## Test it yourself
1. As the owner, on a record type without lines, let “Approve” go by its amount: above 500.00 a role, above 999.99 the owner; add an action back to the first stage.
2. Approve one at 980.00, then edit it: 1,020.00 and 900.00 are refused in words, a note is saved.
3. Press the action back, write 1,020.00, press Approve: the owner is asked.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/approved-amount.test.ts` (about 2 minutes).
