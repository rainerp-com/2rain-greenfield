# HISTORY-1 — a record's page lists its changes: who, when, which field, from what to what

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/HISTORY-1` from `origin/main` 28e63b0b0. Map part 3 (EVERYDAY-MAP). Critical by content: one migration with a column and a function that gives names. No table, role, permission, table grant, ledger role or account kind. One EXECUTE grant, named below. Reads only: it posts, sends and stores nothing.

## Start (exists / missing / slice / follow-ups)
- **Exists.** Every accepted change leaves its change document (migration 0006): record, field, old and new value, person, time, in the same transaction, never changed afterwards. No block and no unmerged branch showed them.
- **Missing.** A page, the names of colleagues, one order for changes told by two clocks. An index by record was there (0097); round 1 added a second one by mistake, and it is gone.
- **Slice.** A part an owner adds to one record type (Customize kind `declareChangeHistory`, form and assistant). Its page then has "Changes": newest first, the record and its lines, in the company's own time.
- **Follow-ups.** First: a workflow's step that a person approved reads "Automatic" and keeps back who approved it (`approving_human_id` is stored). Then see "Not in it".

## From which day it is complete
**From the first day of the platform for everything that goes through its actions**, so also for changes made before the part was added. Three limits, each said on the page where it applies:
- A record without its own "Created" document (loaded another way) says before which moment nothing is recorded.
- A value some engines write beside their action (held quantities, some totals and stages) has no document of its own on that record. Where the stored values do not follow on from each other the list shows a row "Not recorded", with both values and "After" or "Before" a time; it never passes over the gap. It cannot see a gap in a value that no document names at all.
- A field this app no longer has is left out, and the page says that something is.

## Review round 1 (REVISE on 42a09ea5a), answered; each blocking point was seen red first
- **B1, true.** A line's link to its own record is no change. The tests compare the notes too: somebody who may read everything reads none.
- **B2, true, and wider than the review saw.** A posting is one row, "Handed over", "Returned" or "Posted", with the person and the time of its document. The postings of goods receipts, shipments, counts and adjustments were never found at all: they are filed under the name of the capability that posted them (`northstar.purchasing:record.goods_receipt`), which the first round did not ask for. The step of a unit comes from its reviewed stock grant, through the one function this packet has.
- **B3, true.** Text by its bytes; numbers and money by value.
- **B4, true.** Each change is judged by the release it was made in. A typed field can become a calculated one only while no record of its type is in use, so the test puts the records away first and brings one back.
- **Lines.** Every line is asked for in the person's own list, a hundred in one read, and judged by itself: 300 lines are 3 reads and 1 for the record, 137 and 229 ms in two runs in the sandbox. One read for each line, at the review's 40 to 55 ms and four at a time, would be 3 to 4 seconds. At most 2,000 lines of one kind; past that the page says something is left out.
- **Order.** A new column `stored_order`, given by the database alone (GENERATED ALWAYS) while the record is locked. Documents from before the column are numbered as they lie on disk: mostly, not always, the order they were stored in, so two old changes of one record can change places. No customer has a database yet; in a new one the table is empty then. Neither clock decides, and neither does `revision`, which for a unit counts the posting's own document.
- **The plan.** One record is found by 0097's index. So are 301 together among 30,000 other changes (the test checks both plans; 4 ms); in a small table (3,800) PostgreSQL reads it whole.
- **Shared records.** Somebody the reader shares no company with is "Somebody at Second company". Today a shared record is read through a role held in every company, so such a role alone does not make two people colleagues: the companies their other roles name decide. The owner, and a person with no role in one company, share a company with everybody.
- Also taken: 5 (an action without a label is told by its name), 6, 9, 10 (this record's sentence), 11 (below), and an item's ID is no longer shown as a line's name.
- Not taken: 7 (the first follow-up; a customer's link reads "Name not known") and 8 (a merged record reads "Archived").

## Claims
1. 85.00 to 90.00 on 3 March and back on 5 March: two rows, Ben Example 90.00 to 85.00 above Anna Example 85.00 to 90.00 (PostgreSQL, and clicked by two people).
2. A person sees only the fields their own read of the record answers with. Anything else is absent from the answer, not only from the page, and the page says something is left out. Without the right to the lines, the lines' changes are left out.
3. A cost never reaches somebody without the cost right: an item's standard cost follows COST-HIDDEN-1's rule, and what an action posted beside its record is named by the action alone, never by a figure.
4. Names: `platform.record_change_people` (0294) checks in SQL that the person holds the type's own read right in that company, and gives a name only: no address, sign-in or role. It does not check that the changes asked about are of that company; only the reading login can call it, with changes it has just read.
5. An old amount is shown with the currency it had then. A value worked out from others when it changed is not listed; the page says so.
6. Company B gets nothing unless it adds the part. In the real sign-in the kind is closed: it stands in `STAFF_KINDS_AFTER_OWN_REVIEW`, so the installer's command refuses it until its own review.

## Customer B's pins, both texts compared with origin/main
B's release, the prompt and the approver's text are the same bytes. Three digests moved, by additions only: the offers gained `changeHistoryOffers`; the schemas gained the kind `declareChangeHistory`; the words gained its line, and the line of `changeSet` its name. Nothing gone, no other line changed.

## For the integrator
- **A line from outside the record's own versions** (CREDIT-LIMIT-2: a limit of 0.00 that became empty once). One place: `recordChangesRead` in `record-changes-read.ts`, where `documents` is made from `shownRows`. Add one `ChangeDocument` there, by its time (the list is newest first; leave it out when it is older than the last one shown and `older` is true): the customer's own ID, `changes` with the limit's field by `auditFieldId`, 0.00 to `CLEARED`, the live release's ID, `channel: 'SYSTEM'`. `changesFrom` then tells it as one row, asks the reader's right to the field, and shows no "Not recorded" row for the same step. Never add it to the finished list: there both would stand, and no right would be asked. The row says "Automatic"; to name the change that did it, give `ChangeDocument` a name for it, used in `author` and in `whoWords`. Not built here.
- **Migration 0294** in the lane: the stream refuses a gap (0293 is the last on this base). 0297 is the one reserved for it: renumber at the join, also in the control that names the file. No function is replaced. The schema picture was made on a cluster that sorts bytes (BATCH-268's way) and differs only by the column, its sequence, the function and its EXECUTE to `north_star_runtime`.
- **Reader** `CHANGE_HISTORY_OPERATION_READER` 219, provisional; `line-host.test.ts` lists it. **Shards** 356 and 357, five files.
- **An item's own cost, beside this packet:** a design can work out a STORED field of an item from its standard cost (`addDerivedValue`; the test for N1 publishes one), while the comment in `item-costs.ts` says Customize offers none, and by reading, COST-HIDDEN-1 withholds only calculated DISPLAY fields. So while such a rule is on, the price itself may be shown to somebody without the cost right. Not changed here; COST-HIDDEN-1's to check.
- `part-pairs.json`: the new part goes together with every other one, in both orders; no refusal.

## Decisions, one line each
- A part of one record type, not a setting and not on every page (owner, 23 December: customizations, not settings).
- Built-in types with a page of their own can have it too (customers, items); it writes nothing on them.
- 25 accepted changes on the page, "Show older changes" up to 200; beyond that the page says there are older ones.
- A line is called by its name and its own line number. A linked record the person may not open is "a record you cannot open".
- A change by an automation reads "Automatic"; one a person made with the assistant says so.

## For the owner, before it is opened in the real sign-in
Whoever may open a record will read there **which colleague** changed it, and that somebody of another company did, without the name. The approver's text says this, and that the list also shows a field that was taken off the page but may still be read. Recommended: yes.

## Not in it
- Files, photos, bookings, clocked time and emails have records of their own and are not in the list. An export of the list, and a search over all records, are not built.
- The page budget is unmoved, as no shipped page has the part.

## Controls (19; the first 17 run red and restored on round 2, the two new ones and the five whose test or file changed run again after the review)
- Round 1: `history-unreadable-field-left-out`, `history-item-cost-withheld`, `history-lines-need-their-right`, `history-names-ask-the-right`, `history-unrecorded-change-said`, `history-amount-in-its-currency`, `history-only-where-asked`.
- B1 `history-nothing-left-out-not-said`; B2 `history-posting-is-no-stage`, `history-posting-moves-its-choice`, `history-posting-is-found`; B3 `history-text-is-text`; B4 `history-typed-before-it-was-worked-out`; order `history-in-the-order-stored`; lines `history-each-line-judged`, `history-lines-in-bounded-reads`; names `history-another-company-not-named`. After the review: `history-rule-taken-off` (N1), `history-order-given-by-the-database` (N2).

## Gates, round 2 (PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- **Static:** typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check`, shard packing and `expected-red validate` current; the schema picture was regenerated from 294 migrations.
- **PostgreSQL, this packet:** `change-history` 8/0, `-postings` 6/0, `-later` 6/0, `-clicks` 1/0, `-form-clicks` 1/0. Only a comment changed in the product after them.
- **PostgreSQL, neighbours of the new column and the function:** `application-grants` 4/0, `engine-grants-explicit` 6/0, `staff-open-kinds` 1/0, `bill-taken-credits` 12/0, `billed-shares` 14/0, `ai-employee` 11/0, `g16-linked-reads-s2` 13/0, `verification-retry-2` 3/0, `verification-retry-3` 2/0, `verification-cleanup-order` 2/0, `catalog-runtime` 2/0.
- **Unit:** the six files that name this packet's parts 227/0; `company-rule` (customer B's pins, unmoved in this round) with `part-pairs` and its six shares 846/0. The wide unit run of round 1 was not repeated.
- **Architecture,** the whole folder: red only what this sandbox cannot do: `dependency-boundaries` 3 and `repository-hygiene` 1 (a real Docker), `test-lock-observability` 2 (user root). It found one real fault, a module's name in a comment; `module-press-law` is 75/0 after it.
- **Clicked:** the Customize form too, from the choice through Approve and Activate to the list on a record made before (`change-history-form-clicks`).
- **Not verified:** the full CI; a corrected hand-over or an exchange on PostgreSQL (the words "Hand-over or return corrected", one row for each press, only in a unit test); the design under the production database owner.

## Test it yourself
1. In the local demo open Customize, "Changes on the page", choose an item: "list its changes on its page"; approve and publish.
2. Change an item's price, save, open the item: "Changes" says your name, the time, the old and the new price.
3. Open the same item as somebody without the cost rights: a changed standard cost is not there, and the page says something is left out.
4. `node --import tsx --test test/unit/record-changes.test.ts`: the 3 and 5 March example, without a database.
