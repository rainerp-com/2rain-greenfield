# HISTORY-1 — a record's page lists its changes: who, when, which field, from what to what

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/HISTORY-1` from `origin/main` 28e63b0b0. Map part 3 (EVERYDAY-MAP). Critical by content: one migration with a column and a function that gives names. No table, role, permission, table grant, ledger role or account kind. One EXECUTE grant, named below. Reads only: it posts, sends and stores nothing.

## Start (exists / missing / slice / follow-ups)
- **Exists.** Every accepted change leaves its change document (migration 0006): record, field, old and new value, person, time, in the same transaction, never changed afterwards. No block and no unmerged branch showed them.
- **Missing.** A page, the names of colleagues, one order for changes told by two clocks. An index by record was there (0097); round 1 added a second one by mistake, and it is gone.
- **Slice.** A part an owner adds to one record type (Customize kind `declareChangeHistory`, form and assistant). Its page then has "Changes": newest first, the record and its lines, in the company's own time.
- **Follow-ups.** See "Not in it".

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
- **Order.** A new column `stored_order`, given by the database while the record is locked. Neither clock decides, and neither does `revision`, which for a unit counts the posting's own document.
- **The plan.** One record is found by 0097's index. With 301 records asked for in a small table (3,800 changes) PostgreSQL reads the table whole; on a large table that is not measured.
- **Shared records.** Somebody the reader shares no company with is "Somebody at Second company". Today a shared record is read through a role held in every company, so such a role alone does not make two people colleagues: the companies their other roles name decide. The owner, and a person with no role in one company, share a company with everybody.
- Also taken: 5 (an action without a label is told by its name), 6, 9, 10 (this record's sentence), 11 (below), and an item's ID is no longer shown as a line's name.
- Not taken: 7 (a workflow's step a person approved reads "Automatic"; a customer's link "Name not known") and 8 (a merged record reads "Archived").

## Claims
1. 85.00 to 90.00 on 3 March and back on 5 March: two rows, Ben Example 90.00 to 85.00 above Anna Example 85.00 to 90.00 (PostgreSQL, and clicked by two people).
2. A person sees only the fields their own read of the record answers with. Anything else is absent from the answer, not only from the page, and the page says something is left out. Without the right to the lines, the lines' changes are left out.
3. A cost never reaches somebody without the cost right: an item's standard cost follows COST-HIDDEN-1's rule, and what an action posted beside its record is named by the action alone, never by a figure.
4. Names: `platform.record_change_people` (0294) checks in SQL that the person holds the type's own read right in that company, and gives a name only: no address, sign-in or role. It does not check that the changes asked about are of that company; only the reading login can call it, with changes it has just read.
5. An old amount is shown with the currency it had then. A value worked out from others when it changed is not listed; the page says so.
6. Company B gets nothing unless it adds the part. In the real sign-in the kind is closed: it stands in `STAFF_KINDS_AFTER_OWN_REVIEW`, so the installer's command refuses it until its own review.

## Customer B's pins, both texts compared with origin/main
B's release, the prompt and the approver's text are the same bytes. Three digests moved, by additions only: the offers gained `changeHistoryOffers`; the schemas gained the kind `declareChangeHistory`; the words gained its line, and the line of `changeSet` its name. Nothing gone, no other line changed.

## Numbers for the join
- **Migration 0294** in the lane: the stream refuses a gap (0293 is the last on this base). 0297 is the one reserved for it: renumber at the join, also in the control that names the file. No function is replaced. The schema picture was made on a cluster that sorts bytes (BATCH-268's way) and differs only by the column, its sequence, the function and its EXECUTE to `north_star_runtime`.
- **Reader** `CHANGE_HISTORY_OPERATION_READER` 219, provisional; `line-host.test.ts` lists it. **Shards** 356 and 357, five files.
- `part-pairs.json`: the new part goes together with every other one, in both orders; no refusal.

## Decisions, one line each
- A part of one record type, not a setting and not on every page (owner, 23 December: customizations, not settings).
- Built-in types with a page of their own can have it too (customers, items); it writes nothing on them.
- 25 accepted changes on the page, "Show older changes" up to 200; beyond that the page says there are older ones.
- A line is called by its name and its own line number. A linked record the person may not open is "a record you cannot open".
- A change by an automation reads "Automatic"; one a person made with the assistant says so.

## For the owner, before it is opened in the real sign-in
Whoever may open a record will read there **which colleague** changed it, and that somebody of another company did, without the name. The approver's text says this. The list also shows a field the company took off the page but left readable. Recommended: yes.

## Not in it
- Files, photos, bookings, clocked time and emails have records of their own and are not in the list. An export of the list, and a search over all records, are not built.
- The page budget is unmoved, as no shipped page has the part.

## Controls (each run red and restored in the lane)
`history-unreadable-field-left-out`, `history-item-cost-withheld`, `history-lines-need-their-right`, `history-names-ask-the-right`, `history-unrecorded-change-said`, `history-amount-in-its-currency`, `history-only-where-asked`.

## Gates (PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- **Static:** typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `check:schema` passes on 294 migrations; `expected-red validate` OK.
- **PostgreSQL:** `change-history` 8/0 and `change-history-clicks` 1/0 on the last product code; `application-grants` 4/0, `engine-grants-explicit` 6/0, `staff-open-kinds` 1/0.
- **Unit and integration:** the 209 files that touch Customize, the compiler's catalogs or the pages, and all of `test/integration`: 3,047 passed; one red, put right (next line). `part-pairs` 105/0 and its six shares 723/0.
- **One hand-kept guard changed, on purpose:** `g16-linked-reads-s2`, "no reader of a change document reads its values", knows this reader now and asserts that it asks for the right before it takes a value out; 30/0 after it.
- **Architecture,** the whole folder: red only what this sandbox cannot do, as in BATCH-268: `dependency-boundaries` 3 and `repository-hygiene` 1 (a real Docker), `test-lock-observability` 2 (user root).
- **Not verified:** the full CI; the Customize form clicked in a browser (its form and the assistant's draft are compared in a unit test); a record with hundreds of lines, timed.

## Test it yourself
1. In the local demo open Customize, "Changes on the page", choose an item: "list its changes on its page"; approve and publish.
2. Change an item's price, save, open the item: "Changes" says your name, the time, the old and the new price.
3. Open the same item as somebody without the cost rights: a changed standard cost is not there, and the page says something is left out.
4. `node --import tsx --test test/unit/record-changes.test.ts`: the 3 and 5 March example, without a database.
