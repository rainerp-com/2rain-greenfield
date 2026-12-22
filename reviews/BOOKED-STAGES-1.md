Verdict: REVISE
5f4bc243d11e6a01b8c4810047a72c2c1f1add77

Round 2. Read: the packet's own commits after 568d3c78a, and the code they rest on. In a folder of my own I drafted this design with its price rule by the pure functions and read every action it writes. No test, control, browser or database was run.
In short: B1 is closed. A contracted hire whose hours differ can be corrected and billed. But the way back opens a new hole beside it: the corrected hire can be billed while it is only a Quote again, with no approval and no signature, although three texts say it cannot. The fix is small.

## Blocking
**B2. After "Change the contract" the hire is billed on dates and prices nobody approved or signed.**
- Where: `customization/src/apply/billing-binding.ts:638` (`delete generate.precondition`): Generate charges has no stage condition. In the drafted design it has none, while Edit, Publish, Override and Assign price each have "Quote". The runtime does not ask for the stage either (`billing-generate.ts` checks revision, company, archive). Until this fix that was harmless: a record at Quote had never had a unit out. `BOOKED_STAGES.transitions` now takes a used record there.
- Case: day price 45.00, "charge until the agreed end", signed for 4 to 6 May. The booking is moved to 8 May and the unit is back on 7 May. While Contracted, Generate is refused. Staff press Change the contract, set the end to 8 May and press Generate charges at once: CAD 180.00 (4 days) is drafted and can be issued. Signed were two days, 90.00. The record can stay a Quote, or be pressed "Cancel quote", for good.
- Price too: at Quote the price form is open again. A new day price that reaches back to 4 May is charged on this returned, unbilled hire. (The same right could do that before, from another Quote; new is only that it is offered on the hire itself.)
- Customer too: as long as nothing is issued, another customer can be chosen and billed.
- It is silent. The review of Generate says nothing about the stage. And people are told the opposite: "These hours can be billed only after the contract is changed and signed again" (`booking-billing-hours.ts:94`), and "it is a Quote again and has to be approved and signed again" (preview and approver).
- Fix expected, one of these (orchestrator to rule):
  (a) refuse Generate, on every route, while the record is in a stage before the one that books. The design already states those stages: the booking limit on Hold. Allowed: those stages and Closed. Not Cancelled: "Cancel quote" leads there from Quote, which would be the same hole; the confirmation of Cancel contract must then say that time not billed is lost. The refusal names the next action. A record type without such a limit keeps today's behaviour, byte for byte. Mind "Approved": it is locked too, but not signed yet, so "locked" is not the right test.
  (b) at the least: the Generate review and the closing sentence say "This record is a Quote: what it says now is not approved or signed", and the three texts above are made true.
- Test: in `booked-stages-billing.test.ts`, in both cases, press Generate after the edit and before `contract(...)`: refused (or the sentence), nothing drafted; after it, billed once, 45.00 and 180.00. Today that press gives `succeeded`. One control that removes the condition.

## B1 of round 1: closed at the cause
- `Change the contract` (Contracted to Quote) is an ordinary move with a right of its own. The two hires of round 1 are both tested with figures (45.00; 180.00).
- Shorter, late: never refused; the amount follows the use. Longer: only "until the agreed end" refuses, and now has its way out. Early: refused, then corrected.
- Deposit held: it stays on the record, the move says what is held, nothing is posted.
- Partly billed: moving the start past issued charges is refused ("change its start back"), another customer too ("void them first"); both can now be followed because the record can be opened. Voided: released, billed anew.
- Several prices: the refusals do not look at the prices, so the same way out works for RATE-CARD-1's rules. Which window they count from is RATE-START-1.
- **Limit that stays, as ruled:** while the unit is out the contract cannot be changed. A five-month hire picked up an hour early cannot be billed at all until it is back, so the owner's "bill at least every 28 days" fails for it. It is said at Hand over, but not that nothing can be billed meanwhile. Put it under "Owner may change"; BILL-AT-CAP-1's list will show such hires as refused each time.

## What I looked for and found sound
- **Unit freed, booked twice, out unsigned:** no. The move and Hold take the same lock on the record. A live hold, a confirmed booking or a unit out refuses the move on every route (tested while out). At Quote and Approved nothing can be held, confirmed or moved, and Hand over needs a confirmed booking. A booking already returned stays as it was; a second one with use is refused.
- **Approval and signature for Contract:** both really asked again (new test, with an edit to 1,200). The signature is compared with the record's exact version. An old document can still be sent by hand, but not signed; a signature that arrives after the move is refused in the same way. The old signed one stays readable as signed for an earlier version; a person voids it.
- **Two people at once:** each move and edit names the version it was read at; the later one is refused. A draft made before the move cannot be issued until charges are generated again.
- **Who:** whoever has the action's own right. The approver's text now names the ways back with their stages.
- **Other routes** (lines, assistant, direct request, import, linked action): unchanged since round 1; nothing in these commits touches the lock.
- `wayToEdit` reads the released actions only and gives no right. `withWayToEdit` keeps the code and the facts of a refusal, in Generate and in the quote.
- Points 4 to 6 of the ruling: done. `NAMED_APPROVER_WAITS` moved. The hint about an approval that asks for values: done.

## Not blocking
- **Closing can bring B1 back.** Closed has no way out. If the hours differ, the confirmation gives the refusal ("press Change the contract first") and then "You can still confirm": add "after that these hours can never be billed". A person who may not see charges is told nothing (`surface-runtime.ts`, `if (!charge) return undefined`): a neutral sentence gives no figure away.
- **Hold's warning gives the later way, not the better one.** It says "press Change the contract once it is back". Before Hold nothing is out: say "change it now, or, once it is out, when it is back". The same at Hand over: cancel the booking first.
- A quote with no published price is told on every cancel "What is not billed yet could not be worked out: no price is published". True, but noise.
- "Change the contract" does not say in its own confirmation that approval and signature are lost.

## The control that stood still for half an hour
Not proved by reading. What I found:
- Every step in the browser has a limit (20 s; saving a design 60 s; going live 120 s). Neither journey has a limit of its own, and the closing steps of the fixture (`closeInOrder`: browser, second computer, processes, database) have none. This control ends in an expected failure in the middle of a page, so it is the closing that most likely hung: an idle database fits. **A person could not meet that.** Give both journeys a `timeout` and each closing step a limit with its name, and the next one explains itself.
- The other candidate a person could meet, older than this packet: Generate holds one database connection and reads the quote on a second. The staff program has six and waits for one without a limit. Six people pressing Generate in the same moment would wait for each other for ever, with an idle database. One clicking owner cannot cause it. Worth a small packet: a waiting limit on the pool.
- It is not the known self-wait of RENTAL-FORMS-1: that read runs inside `withinHeldStaffSession`.

## The two journeys on GitHub
- The branch moved to 8a1be164c while I read: one line of the record, new times, each journey alone: 595 and 637 s (687 to 758 s beside other suites). Other lanes saw GitHub take 1.7 to 2 times the sandbox: 1,010 to 1,275 s. The job itself stops at 30 minutes, so they would probably end, but at or over the 1,100 s ceiling for a file alone in its shard. The tags (690, 760) are sandbox seconds in a list that holds GitHub seconds, so the packing check passes on wrong figures.
- First run both once on GitHub on the joined tree: batches 254 to 256 made Customize faster. If one is over 1,100 s, the smallest honest split is by design, not by cutting assertions:
  signing: the form with the document only (one design), quote to signed Contract, Close; stock: the form with stock and the two supply designs, booked, out, back, value unmoved;
  billing: the form and the two price rules, out and back, 70.00 once, "Not billed yet"; deposit: the form, the receipt, the held money, the refund: held, given back, closing sentence.
  The record then says which company shows what. What is lost: signed document with stock in one company, and the deposit paying the invoice (`owner-clicks-deposit` shows that one).
- Also at risk there: first opening of Customize after a go-live has 20 s; it went red twice on GitHub in batch 254.

## Tests and controls
- 22 controls, each `original` occurs once at this tip; the four new ones remove what they name. `bs1-refusal-names-no-way` and `bs1-hours-not-warned` are about words, and genuine.
- No control for "not while the unit is out" by name; `bs1-booking-given-back` removes that same protection. Let it name `booked-stages-billing` too.
- The new lock test edits before the second approval. Missing: approve again with no edit.
- No clicked journey presses Change the contract. The page test does not press it either (it is invoked). Add it to the billing journey when it is split.

## Join notes for BATCH-256 (764254f71)
- **Migrations: this packet now brings none.** All five are there: 0231 is 0232, 0232 receipt_names is 0237, 0233 is 0235, 0234 is 0236, 0235 is 0233 (same text; two comment lines differ). Drop this branch's files, keep 256's evidence paths. The record's note that receipt_names takes a new number is out of date.
- Rung: `LOCKED_STAGE_OPERATION_READER` 145 becomes 153 or the next free. Shards from 252; 196 would hold 470 s of this packet's alone.
- `billing-quote.ts`: in 256 `billingAnswer` words more refusals OUTSIDE the place where this packet adds the way back, so "Correct its quantity" or "Check its start and end" on a locked record names no way. Add the way after `billingAnswer`, and choose by code, not by the words "Change its" or "Put back".
- `booked-record-draft.ts`: keep 256's several prices and this packet's stages; `priceRuleSentences` needs both endings ("publish all its prices together on one of the records that is still Quote"). `document-posting-engines.ts`: keep both floors. `staff-design-screen.ts`: accept both lists of boxes. `surface-composition.ts`: one line, keep both warnings.
- **BOOKED-STOCK-1** (in 256): run both stock files and the signing journey again; a booked unit's stock is now held.
- **BOOKING-EDGES-1:** search for `settleSignedTerms` after the join (`guard-move.ts:665`), typecheck. Its Hold starts from the record's dates, so the few-minutes case goes away. `Change the contract` leads into Quote: rules it keeps on every move into a stage apply to it.
- **GREEN-TAG-1:** both it and BOOKING-EDGES-1 replace `booking_move_open`; its 0238 must come last and carry both. Its `editableIn` and this packet's `locked` both say where a record is edited: refuse a stage that is in both, and let `settleEditLimits` be the one writer.
- **RATE-START-1, BILL-AT-CAP-1:** clash in the draft file, `render.ts`, `staff-design-screen.ts`. "Ready to bill" presses Generate for many records: B2's condition must hold there too, with its reason per row.
- **SCHED-3A:** `render.ts` and `surface-composition.ts`; its 0237 needs a new number.
- After the join run: `booked-stages`, `-lock`, `-billing`, both journeys, `billing-binding-possession`, `charge-so-far*`, `rate-card*`, `owner-clicks-deposit`, `signed-move`, `contract-draft`, `test/unit/booked-record-draft`, `locked-stages`.

## Not verified
Every PostgreSQL and browser result, all controls red and restored, the times, the build, full CI. B2 was read from the drafted design and the code, not pressed.
