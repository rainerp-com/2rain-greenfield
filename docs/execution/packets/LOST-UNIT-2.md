# LOST-UNIT-2 — "Report lost" on today's code, and what the trial found

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/LOST-UNIT-2` from `packet/BATCH-274` 610cd3762, with `packet/LOST-UNIT-1B` 4ff70084d merged. Critical: money, stock, bookings, rights. No new role, permission, ledger role, account or tax rule. No question is open. First read of the review: REVISE at 0b8c985c7 (B1, B2), both repaired; second read, step 3 included: **ACCEPT at d760933ce**; third read, of what that one filed: **ACCEPT at 59b1c0318**.

## The join
Migration 0294 is **0327**: its seven booking functions stood unchanged since 0293, 0254 and 0292; `staff_member_closed_part` is 0325's text plus nine rows. Readers 219 and 220 are **240 and 241**. Generate charges keeps SEVERAL-UNITS-1's members; the step of an action is one more way to press it.

## The repairs
1. **Number.** The step takes exactly the serial or lot number that the hand-over moved; it is read before the yes; the undo puts the same one back. A unit whose number nobody knows is refused by name, with what to set. The database asks for the same number in the same transaction.
2. **Tax.** Rent, delivery and replacement each take the tax code of the company's own setting; a line without one is refused by its name and amount, with the setting to fill in. Nothing chooses a tax treatment.
3. **Refusals.** A list of steps says the refusal's own sentence: stock closed for the day, missing costs, a missing right by its button, and the roles that hold every right of the press (`platform.roles_holding`, told only to who holds the press's own right). No figure, no right's name, no person.
4. **Two at once, every action.** The second reads who did it and when, or that it changed meanwhile (`press-told.ts`, under the reader's own right to the record); both halves of a double click read the answer of the first; "Access denied" stands for a missing right alone.
5. **0.00.** A line the action adds at 0.00 stands on the invoice beside charges or another line, and posts nothing. Alone it makes no invoice. Generated charges of nothing stay out.
6. **Billed too much:** "INV-3, 8 to 14 June 2027, 100.00 too much", in the review and in the refusal of the undo. Two older tests (`hire-corrections-bills`, `-dates`) ask for this longer sentence of Generate, the sum and the credit as before.
7. **History.** "Changes" has one row for the press: day, reason, who, and the records it made by number, each only to who may read it. So for every action with a step of the new kinds.
8. **R3-1.** A booking nobody hands over keeps its hours once it is 'completed': 800.00, not 500.00.

## The review's two points
- **B1, rights.** The invoice, credit or payment that stops an undo is named, with amount and days, only to who may read all of those types; anybody else reads that something stands in the way and whom to ask. Also "Invoice … is made void". Control `lu2-numbers-told-to-who-may-read`.
- **B2.** A credit counts from its issue, not from its last change: one given before the loss and used afterwards stops no undo.
- Filed points done: the 0.00 line beside any other line; history and the refusal of an unknown cost hold for every list with the new steps. Not widened to the older lists: they go on today with a cost that is not final, and would stop.
- **After the second read.** (1) An undo takes the stock and customer keys of the press it takes back before its first row (`keysOfTakeBack`), as a report does; before, undoing unit 1 beside a report of unit 2 of one order could end in a deadlock. One that is new since is never waited for with rows in hand: "try again". (2) `lu2-coverage-before-the-rows` no longer depends on a race: another connection holds the charges, and the report may hold no row while it waits. (3) A unit booked in a set: the report says before the yes that it cannot be taken back in one press; the undo says why, before the engine refuses. Tests: `lost-of-several-locks`, and in `lost-of-several` a set, a unit exchanged on its line and then lost, a line with a price of its own.
- Older tests that knew neither: `shop-stock` (a closed time now has words) and `several-units-twice` (the list of steps; a step that generates charges takes their coverage with the keys, as that test asks).
- `loser-at-the-invoice` (LEDGER-ENTRIES-1) guarded a wording and is deleted; its test stays.

## Step 3: one unit of several, and what follows it
**In Customize:** a step of a line may act on the record the line belongs to, and only there: add a line to a table of it, make its slip, bill its lines, generate its charges. The change says so by a word of its own (`above`), closed in the real sign-in. The stage a line is lost in joins the stages its price bills.
**Doors:** the ordinary button of each step, with its right, checks and receipt. The guard on the record's stage yields to the one line the action adds, as in 1B. A company rule proposes no such step.
**Locks, one order:** the keys; the coverage of the record, then of its lines by ID and plan (`step-charges-lock.ts`, the order Generate takes); the diaries; the company and series; the rows, every billed line before its record (ADR-0094 point 9). The same where the press has followers (`lockFollows`). Before this a list held the record and then waited for the coverage, against the button.
**On PostgreSQL, 90.00 a day:** three units out, one back after 2 days, one lost on the third: one invoice of 180.00 + 270.00 + 9,400.00; the third goes on and is billed 360.00 alone. The undo voids that invoice, the unit is out again with its price, and all that is owed is billed once. Two lost one after the other, the first taken back alone. Exchanged, then lost: the second pump is lost at its own 8,800.00, the days run on. A price of 120.00 on the line: 360.00 beside 180.00 at the list. Two people and a Generate, or an undo beside a report: PostgreSQL ends nobody, each is done once.
**What follows (RECORD-FOLLOWS-1):** a visit planned for the lost unit is named before the yes and called off in the same press, the others keep theirs, the undo takes it up again; one that has started stays and is named.

## Test it yourself
1. Report a rented unit lost, as in LOST-UNIT-1B, in two browser windows at once: one is done, the other says who did it and when.
2. Open the order's "Changes": one row with the day, the reason and the numbers. Take it back: a second row.
3. Take "see costs" from a role and let that person report a loss: the page says costs are the reason, and which role may.
4. On an order with several units, put "Report lost" on the line (Customize, linked steps: choose the steps "on the Orders it belongs to"). Report one lost: one bill, the others go on.

## Controls (`test/evidence/LOST-UNIT-2.expected-red.json`, 12)
`lu2-`: the-booked-number-leaves, an-unknown-number-is-refused, a-finished-booking-counts, a-chosen-nothing-is-billed, costs-are-the-reason-only-alone, roles-told-to-who-may-press, who-was-first-under-own-read, a-lost-line-is-billed, a-line-does-four-steps-above, coverage-before-the-rows, numbers-told-to-who-may-read, steps-above-closed-in-sign-in.

## Gates
Run in the lane, each file by itself; product code last changed at d77fdef72, tests at a40c19760. One full run of the quick suites at 72828dd6a; what was red there was repaired and run again.
- Types, ESLint and Prettier over the whole tree: clean. `regen-shared --check` current. `expected-red validate`: OK, 7802 entries. Schema picture: 327 migrations, no drift.
- Unit 489 files, compiler 20, integration 30, architecture 46, `surface-runtime-contract`: 586 files, 8297 tests green, 12 red. Of the 12, four were ours and are green now (`shop-stock`, `several-units-twice`, two of `test-lock-observability`), two are the compile budget, green on an idle machine (7 of 7). **Six this sandbox cannot run:** three of `dependency-boundaries` (real Docker), one of `repository-hygiene` and two of `test-lock-observability` (they need a user that is not root).
- PostgreSQL, own files: `lost-unit` 11, `lost-unit-pages` 11, `lost-unit-bare` 12, `lost-of-several` 9, `lost-unit-taxed` 1, `lost-unit-dates` 8, `lost-unit-ahead` 2, `migrations` 10, `lost-unit-clicks` 1, `lost-of-several-locks` 3. Neighbours (steps, followers, several units, stock, bookings, corrections, bills, tax, rules, history): 57 files, and six more that say what is billed too much, all green in the end. Red first: `line-stock` (out of memory, green alone) and `hire-corrections-bills` and `-dates` (the longer sentence).
- Browser: `message-catalog` 19 of 19 and `composed-application` 20 of 20, on the installed Chromium instead of the pinned build.
- Controls: all 12 and the two of LOST-UNIT-1B with a new text (`lu1b-payment-unnamed`, `lu1b-credit-on-earlier-invoice-forgotten`) red and restored; the three of unit tests at e0214280c, before the last change of code, which touches none of their files.
- **Not run:** the other PostgreSQL files and browser specs, walkthroughs, and the older controls (their text is checked). They ride the batch.

## Decisions
- The undo's own reads of numbers go by type, as Generate's words do, not by single record.
- A press that comes second is never carried out: it says who was first, also where doing it again would be harmless.
- One given up lock is tried once more, as every list does.

## Filed
- After an undo a return cannot be written down for a day between the loss and the undo: stock was not there then. It is refused in words; write it for today.
- The undo's lock order is not whole yet (third read): the added loss line is locked after its order, and the unit's diary after the unit's row. With two different products on one order, or a later booking of the unit changed at that moment, PostgreSQL may end one of the two: "Nothing was undone … try again", never wrong money or stock. Cure: `keysOfTakeBack` also names the unit and the line, for the list's one `lockStepRecords`.
- The undo of one unit voids an invoice that may carry the rent of others; Generate finds that rent again, the page does not say so.
- A number that moved elsewhere since: the review says it is not in stock, the yes is refused. A named role may be limited to some records. "A step" is said of a step without a label.
