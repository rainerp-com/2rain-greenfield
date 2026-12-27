Verdict: ACCEPT
73291ac9107719c7a7aee4187b3dbf367abcd425

Read at the head, one commit after a8dc62c4c (the plan for made parts asks the person's rights before it asks for stages). Read only; no test was run by the reviewer. `@@RED@@` and `@@GATES@@` are still placeholders; no code the record names is missing.
No blocking point.

## What was traced
- **One rule.** Every new place asks `isCalledOff`, through `cancelledStagesOf` and the first stage from storage. `first-stage.ts` adds two helpers and no second rule. Only the built-in sales and purchase orders name their cancelled stage, because they carry no mark. Without the owner's mark nothing changes, and a test holds that.
- **What must still be done stays said.** Taken, put back, billed, credited, held and "still to come" are untouched. Goods that are out read "0 (3 to put back)". Where no button bills a cancelled record, the page says to bill by hand.
- **Taken out of cancelled again.** Nothing is stored; every figure is worked out from the stage at each read, so all come back (16 and 4 in the test).
- **What decides something, and changed:**
  1. Take is refused on a cancelled record. The stage is read under the lock of the press (`line-stock-draft.ts`, `draftTake`). Putting back is untouched.
  2. Committed, On order and To buy leave a cancelled record out, also where a way back exists. The buying list and the plan for made parts order that much less.
  3. The read behind "reserve for an order" refuses it.
  4. "Due again" no longer lists it, so no follow-up is made from there.
  5. An owner's order taken back to its first stage by a cancelling action counts as a draft, no longer as closed.
  Not changed: billing buttons, holds, postings, rights. No hold and no booking is let go by this piece.
- **The customer's page (0353).** Both functions were compared with their last texts (0295, 0130): one new answer each. "over" is said only where `contact_decide` refuses already and no answer is stored; "changed" is worked out by the same check as `contact_sign`. An answer or signature that was given stays. Nothing about the record is told that was not told before.
- **Rights and companies.** Whoever may not read a built-in order keeps the old figure and learns nothing. No company filter was changed.

## Tests owed (no round)
1. A record cancelled with goods out and not billed: "3 to put back" together with "billed by hand".
2. Take named by the owner for the cancelled stage itself: it is refused now, and no test says so.

## Join notes
- **280, READ-LINK-90-1 (signing, the one to watch):** it also states `platform.contact_task` whole, with other words for `asks`. Whichever migration runs second silently removes the other. ONE text: start from READ-LINK-90-1's and add `WHEN stands IS NULL AND no decision is stored for this version THEN 'over'` to its last CASE. The stored decision must be looked up there, because its `given` is filled only for links that stay readable. Keep both lists of sentences in `contact-http.ts`, and let its `answerable()` count 'over' as not answerable. Joined test: a 90-day link of a cancelled quote says "over", can still be read, and offers no button. `x14-task-address` then follows the joined text.
- **278:** states neither function; renumber 0353.
- **279, SHOP-PLAN-2:** its branch does not change `made-plan-read.ts`, so those two lines join by themselves; its own new readers in `work-plan-read.ts` should ask `askingStagesIn`.
- **279, LINES-MOVE-1:** no shared rule; a moved line follows the record it lies on. STAGE-BILLS-1 changes `unbilled-lines-read.ts` too: keep `cancelled` in `shares`.
- **280, ONE-SHOP-ROLE-1:** composition files only. ROLE-PDF-1 and 281's FILE-OFF-1 share `document-attachments.ts`: keep `standsCancelled` and `cancelled` on the signature line.
- **281:** the test of TASKS-MAKING, task 12, must turn from "16 EA still to order" to nothing.

## Filed
- "The other 10,000.00 is not to be billed" is too strong where part of the work was done. Better: no button bills the other 10,000.00; bill by hand what is still owed.
- "What is still out is to be put back" also stands where the customer was billed for it and keeps it.
- A slip made ready before the cancelling can still be confirmed after it (the record says so; as before).
- The owner's question about time prices with no stage limit is rightly left open.
- `@@RED@@`, `@@GATES@@` and the status line.
