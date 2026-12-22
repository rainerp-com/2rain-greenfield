Verdict: ACCEPT
b0e757d4c756ac2fbc332d3e6e536ecdfaabcdc6

Read: the packet's six commits f351c09c6..b0e757d4c on UNIT-STOCK-2 dca943ee2 (no merges), the decided design (NEXT-GAPS-1), migrations 0221 and 0222, the posting kernel's unit transfer, the booking executor, and a trial merge into BATCH-253 64b706de5 made in a private object folder. By reading only; nothing was run.

No silent defect of medium or higher severity: no wrong quantity or value, no repeated or lost movement, no crossed company, no wider right. N1 and N2 are owed at the join.

## Blocking
None.

## Owed at the join (loud, but they contradict what the packet says it built)
### N1. The assistant is still told that the links must be required
`packages/customization/src/ai-draft-kinds.ts` (guidance of `addBookingSlotTasks`; line 306 on BATCH-253): "item (its listed required link to an Item) ... The links must be required, so make them (addLink with required true) in the change that creates the booked record type." The packet changed only the catalog line in `ai-draft.ts`, so one prompt says both things.
Scenario: Tool exists with 20 records and three optional links; the owner asks the assistant to move its stock. The form offers it. The assistant is told to make required links with a new record type, and a required link on an existing type is refused. Nothing wrong is stored, but claim 6 is only half true, and the brief asks that the assistant can draft whatever the form can.
Fix: say that a listed link may be one a record leaves empty, that such a record cannot be handed over, and that a link added to an existing type must be optional. Test: the prompt over a type with optional links no longer contains "must be required".

### N2. The approval does not say that existing records stop going out, and that nobody can fill the links
The form and the reviewer read "A Tool with an empty ... cannot be handed over until it is filled in"; the refusals say "once its link ... is filled in". No Customize change makes the "Set link" operation and no page offers it, on this branch or on BATCH-253 (`setRelationEffect` appears only in the compiler). `apply/link.ts` tells the same owner that existing records "cannot be given it yet".
Scenario: 20 Tools, 5 confirmed for tomorrow. The owner adds the links, links the stock and approves. None of the 20 can be handed over. The ways out are to unlink again (works while no unit is out with its stock) or to make every Tool again and book it again.
It is loud and nothing is lost, and the record lists it honestly as its first follow-up. Fix now: one more sentence for the owner and the reviewer (existing records have these links empty, and no page fills them yet). Real fix: LINK-SET-LATER slice 3. Do not record gap row 10 as closed for an owner.

## Your questions
- One unit counted twice: linking writes no movement, so it cannot add stock. A hand-over is one pair, minus 1 and plus 1, allowed once per booking and phase (`inventory_custody_terminal_source`). Two unit records may name the same Item, by design: stock is counted per item and place, not per unit. With 1 in stock and 2 such records the second hand-over is refused as short; it does not go below zero.
- One record on two roles: every role that hands the same record over is linked together, and the compiler refuses a release where one is left out.
- Out at the moment of linking: it comes back and moves no stock. Stock counts it at its old place meanwhile, and the form and the reviewer both say so. If somebody moved that stock by hand earlier, it stays there until moved by hand.
- Booked for later: with all three links filled it goes out with its stock; with one empty it is refused by name and the booking stays confirmed. The person also needs the new "Move ... stock" permission, which the text says.
- Already received as stock: nothing changes at linking. Units whose item has no stock at their place are refused at hand-over. The text does not tell the owner to receive them first (N3).
- Two people linking at once: nothing new here. The second change is refused as unchanged or overtaken by the existing release path. A hand-over holds the live pointer FOR SHARE, so it is wholly before or wholly after the go-live, and the pairing check uses the release that wrote it. By reading; not tested.
- A link cleared between review and press, or while the press waits: read again before the press and again under the unit's row lock. Behind both, `inventory_custody_declared` answers false for an empty link and `booking_stock_paired` refuses a hand-over without its transfer.
- Quantity, value, books: the transfer is `quantityOnly` with no cost; in a company with stock accounting it is one `neutralTransfer` and no journal. The packet changes none of it, so no cost is invented.
- Undoing: `booking_stock_stranded` counts units out by their consumed hand-over, not by their links, so emptying a link afterwards cannot hide one. A return reads the stored hand-over. `#refuseStrandedUnits` is byte for byte the same here, on BATCH-252 and on BATCH-253, and the pointer trigger asks again for rollback.
- Grants, permissions, migrations: none added, none changed. No table, role, change kind or new assistant exception. As before, the owner's own change makes one permission, "Move <type> stock with <role>".
- Other stock engines: only the transfer's three roles are relaxed; take, return and receipt still require filled links.
- An older runtime: the release loader makes the same check (`request-runtime-view-service.ts`), so it refuses such a release and does not misread it. No reader rung is right.
- Generic: yes. Any company-owned record type with one to-one link to an Item and two to Locations, through the existing change kind. No industry word in runtime code. No owner ruling taken.

## Non-blocking
- N3. The form could say that linking adds no stock: receive units that are not in stock yet.
- N4. The record says 0222 for the books migration; on BATCH-253 that file is 0224.
- N5. Not tested: a unit that left before the change with its links still empty (the test fills them first; by reading it returns the same way), a company with stock accounting, two roles on one type, a hand-over dated before the link went live.
- N6. The record gives no peak database size, which the brief asks for above 200 MB. The test installs an application and publishes two more releases.

## Controls
All three really remove what they name, and each `original` occurs once on the packet and on the trial merge. The first two prove the name of the refusal, not the safety, as the record says; the safety stays with `unit-stock-pairing`.
The claim of `unit-link-empty-named` is inexact: without the item check a unit with all three empty is told that its place is empty, not that "the booking is gone". Still red for the right reason.
Two older test cases changed because the behaviour changed as designed. Older controls aimed at the touched files still find their text and their tests.

## Join notes for BATCH-253
1. Migrations: none to renumber. BATCH-253 ends at 0228. The numbers from 0226 reserved in the brief are unused.
2. Text conflicts only in `ci.yml`, `package.json` and `scripts/run-matrix.sh`. Take the batch's side and run `regen-shared`. Shard 187 is taken there (booking-times, linked-step) and 199 is the highest: use the next free one, or repack.
3. `ai-draft.ts`, `render.ts`, `refusal-sentences.ts`, `unit-stock-fixture.ts` and `unit-stock-customize.test.ts` merge by themselves. Check that `costedUnitStock` keeps both the batch's `books` function and this packet's returned `app`.
4. `booking-slot-stock.ts`, `document-stock-custody.ts` and `inventory-document-posting.ts` are unchanged on BATCH-253, so the relaxed rule meets no other edit there.
5. BOOKING-TIMES-1 lets a hand-over be dated back. A unit handed over late, after the link went live, moves stock at the stated time from the places it names today. Refusals for short stock, closed periods and books not started are in place; no test joins the two.
6. Run again after the join: `unit-link-later`, `unit-stock-custody`, `unit-stock-books`, `unit-stock-publish`, `booking-times`, `unit-stock-compile`, `unit-stock-customize`, `ai-builder-parity`, `customization-ai-draft`, and the three controls plus `unit-stock-pairing` and `unit-stock-return-destination`.

## Not verified
Any run: the lane's counts, the three red controls, types and lint on the merged tree. The signed-in pages by clicking (the page does turn the new refusals into their sentences, by reading `surface-composition.ts`). Peak database size.
