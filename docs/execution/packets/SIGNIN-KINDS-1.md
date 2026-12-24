# SIGNIN-KINDS-1 — Which changes a signed-in person may send for review: one empty list, two walls

Status: BUILT (joined by batch 265; its first full CI had one red, cured there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51507990495
Branch `packet/SIGNIN-KINDS-1` from `packet/BATCH-263` `088454c48`. Critical: permissions, one migration. No workflow dispatched, no PR, no model call.
**Owner's limit:** "Build meanwhile; switch nothing on until I say yes." After this merge a signed-in company can do what it could do before: the table is empty, and nothing but the installer's command writes it.

## Start (what exists, what was missing, the slice)
- Exists: the worker's TypeScript list of four kinds and five form matchers; SQL looked at the kind only for changes WITHOUT storage.
- Missing: a way to open one kind for one customer; any SQL check of a change WITH storage; the owner-seat rule inside a set; a check of a set no ready form writes.
- Slice: S1 (table, two readers, command, SQL wall, owner seat in sets), then S2 (a stored set is drafted once more and compared).

## Claims
1. **Empty means today.** `staff_change_admitted` (migration 0277) answers for all 75 kinds, alone and in a set, exactly the list written out by hand in the test. The worker's list is unchanged.
2. **Two walls, one list.** The worker and the ERP (`staff-review-kinds.ts`) and SQL read the same rows. SQL asks before storage is staged, when the review is inserted, when it is shown, when it is signed, and the worker asks SQL again at go-live.
3. **Only the installer opens.** `staff open-kinds --ruling "<whose yes>" <kind>...` refuses without a ruling, for an unknown kind and for a closed kind, and prints what it opened. No service login can read or write the table; it is append-only, per customer and environment. `close-kinds` is the way back.
4. **The owner's Q4 stays closed even to the command**, in the command, in a trigger on the table and in the SQL reader: posting rules, tax, customer links and signatures, the rest of access, calculations, automations (also a button that starts a workflow). A new kind is on none of the lists, and a new field inside a kind has no answer, until somebody decides; a unit test asks for both. Parts of an openable kind stay closed in both walls whatever is opened (customer links, tax codes, signature boxes, received or returned stock, priced lines, one press that makes a document for each of many records).
5. **Inside a set** an approval has the exact shape of the single change, and taking a live one off, or naming who approves, needs an author with the owner seat. A type the set itself creates has no approval to loosen, so the booked record form works as before for every author.
6. **S2.** A set no form writes is prepared only when every kind in it is open; the worker removes the IDs the server derives, runs every draft-time check again as its author, records it again and compares the bytes. A hand-written ID, a sharing report or a staff role in a set is refused.

## Where the design was wrong [I]
- Its base list lacked five things the ready forms do send: `setTimeClockRules`, `addDocumentTemplateRevision`, `declareCustomerLink`, and `addBookingSlotTasks` in two shapes (exchange; hand-over moves stock). `owner-clicks-booked-stages` went red on the last one before it was added.
- "Asked when applied" is not go-live: once an approval is stored, `staff_release_terms` is not asked again. The go-live check of claim 2 is new.
- Derived IDs do replay to the same bytes: proved for the four kinds that carry them, and on PostgreSQL for three (not `bindRatePlan`, see Gaps).

## Decisions I made (one line each)
- The migration is 0277 (numbered at the join, BATCH-265). No reader rung taken.
- Two new functions are executable: `staff_review_open_kinds` (ERP login, only behind a verified staff session) and `staff_worker_open_kinds` (worker login). They return kind names only.
- The page with the owner's question rows is not in the repository, so I read Q1 to Q4 from the brief. In doubt a kind is closed: `declareOpenItemPosting`, `amendSignatureConsent`, `retireSignatureSlot`. The ready forms still use the first.
- Q3 kinds (money, stock, booking) cannot be opened: the command refuses each until its own full review is done and the slice that did it moves the kind to the open list. Signature boxes stay closed too, stricter than the owner's answer: a later step.

## Gaps
1. Residual, not new: the worker's publishing login owns the schema and could write the table.
2. `bindRatePlan` in an opened set is proved by unit test only; no set of posting members can be opened (`declareOpenItemPosting` is closed).
3. `extendLifecycle` on a type whose actions, or whose edits (BATCH-265), need an approval asks for the owner seat, in both walls.
4. Decisions words per kind belong to S4. SIGNIN-PAGE-1 reads the list through `staffOpenedKinds(actor)`.
5. COMPANY-RULES-1 slice 4: take `saveLogicBlock` off `staff_kind_never_opened` and `STAFF_KINDS_NEVER_OPENED`, and put its one shape in `staff_member_opened`.

## Controls (`test/evidence/SIGNIN-KINDS-1.expected-red.json`)
24. Red and restored at the join (BATCH-265): `kinds-way-round-approval-of-edits`, `kinds-way-round-approval-of-edits-worker`, `kinds-mixed-set`. The other 21 have not been seen red on the joined tree; they run on GitHub with the batch.

## Gates
At the join (BATCH-265, sandbox PostgreSQL 16, Node 22.22.2): `staff-open-kinds` 1, `staff-open-sets` 1, unit `staff-review-kinds` 9 and `stored-set-replay` 4: green. **Empty means today:** 21 of the 31 `owner-clicks-*` journeys are green on the joined tree and none is red; the ten not run are named in BATCH-265.md and run in the full CI.

## Test it yourself
1. On an installed sign-in deployment run `staff open-kinds saveListView`: it refuses and asks for the ruling. With `addPostingRule` and a ruling it says the kind stays closed.
2. Sign in as the owner, open Customize on a Location and send a new field for review: it works as before.
3. Run `staff open-kinds --ruling "my yes, today" saveListView`: it prints what it opened. `staff close-kinds` with the same words closes it again.
