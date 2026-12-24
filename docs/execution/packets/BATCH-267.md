# BATCH-267 — the shop and its tools: a document by email, one plan for all the work, and parts that go together in either order

Status: IN PROGRESS (all seven pieces joined, code final; the long gates are running)
CI tier: pending full
Branch `packet/BATCH-267` from `origin/packet/BATCH-265` `4422a191a`, merged again at `0697430fc`. Integrator lane: no new feature. Critical by content: six migrations, the sign-in's wall of kinds, one workflow file. No workflow dispatched, no PR, no model call, no email.

## Merges, each its own commit
1. SEND-MAIL-1 `ae92ef6a1`. 2. SHOP-PLAN-1 `8dc19b0c1` (slice 1). 3. PAIRS-1 `0a8c70cf6`. 4. PROOF-1 `da8335625`. 5. PAIRS-FIX-1 `df73609e1`. 6. MAKE-STOCK-1 `7f3bbc8b4`. 7. COMPANY-RULES-1 `1eaa41d8e`, slices 1 and 2.
**Not in:** JOB-RIGHT-1 (next batch); HIRE-RIGHT-1 goes with or after 266.

## Numbers
- **Migrations:** 0280 document_emails, 0281 time_seconds_by_company, 0282 booking_window_whole_plan, 0283 staff_review_approval_with_stock, 0284 stock_finish (0272, 0272, 0273, 0272 and 0276 in their lanes), 0285 staff_ready_form_parts (this lane's own). 0285 restates `staff_kind_never_opened` and `staff_change_admitted` from 0277; no other two replace one function. Next free: 0286. **Readers:** 201 and 202 (finished goods), 203 (email), 207 (work plan), 208 (company rule), as in their lanes; no clash on this tip.
- **Shards:** 757 files in 330; a full `--repack` gives as many and moves nearly every file, so it was not taken. Every evidence download is now two, by the digit before the last, as 264 and 265 did for 2 and 1: room up to 639 shards. The bound of 32 and its test stand; four controls on that part of ci.yml follow their lines.
- Tables 343, CLASSIFIED 1954. The schema picture was made anew on 285 migrations. Ubuntu's `en_US.utf8` sorts the two `attest_booking_approval` the other way than GitHub's image; the picture is made on a cluster that sorts bytes and has main's order.

## Binding notes, answered
- **PAIRS-FIX-1 with SIGNIN-KINDS-1 (not in the notes, please read it):** the wall of 0277 refused the pair "an approval, and in which stages Take works", because stock stays closed in sets. The pair was reviewed as a form of its own, so 0285 admits exactly that shape as one more ready form; any other set with `extendLifecycle` stays refused. One rule became stricter for it: where the record type already has an approval, only the owner may send the pair. To close it again, take one clause out of `staff_change_admitted`.
- **PAIRS-FIX-1 with SIGNIN-PAGE-1 (found here):** its refusals name record types, and the signed-in page showed them as they came. One that names a type this person may not read is now one general sentence (`refusedWithoutNames`, test and control). The page is still switched off.
- **New kinds where people sign in:** `declareDocumentEmail` and `addWorkPlan` wait for their own review, so no command opens them. A plan sent as a timeline or a calendar is refused (test).
- **MAKE-STOCK-1 with SIGNIN-KINDS-1: CLOSED, as ruled.** The box "What it makes goes into stock" stands on a form the wall admits without the list. It waits for a row of its own now, `finishedGoods`, that `staff open-kinds` writes with a ruling: asked by the worker (`partWaits`), by SQL (0285, at review, signing and when applied) and by the form, which says a sentence instead of the box.
- **Other money and stock parts of "Add to a record type" that pass without the list, all accepted before 265 with a journey of their own, NOT changed:** goods back to a supplier (**it holds `sendStockBack`, which 265's list calls closed**; journey `supplier-credit-design-clicks`), recording the cost of taken stock, part of a slip back, ordering what lines are short of, the drafted credit note, the customer invoice with payments. Clocked time also passes; it moves no money. The new-record, booked-record and price-rule forms are the same kind of door. For the join review.
- **COMPANY-RULES-1, the five points:** (1) `raisedStanding` asks the once-store as the button does, with its own line table; when the rule asks for nothing, a record is named only where no other button could have made it (the store does not tell which one did). (2) `removeCompanyRule` is never opened, in both lists. (3) The sentences of PAIRS-FIX-1 and the step form read the merged list. (4) Both sides kept. **Customer B's pins:** B's release is the same bytes. The offered words and schemas differ from the lane's, and are the same to the byte on this branch with and without COMPANY-RULES-1: the difference is the parts of 264 to 267. Pins taken again. (5) `linked-doc-admission` finds its text.
- **SHOP-PLAN-1:** both sides kept in `link-set-dependents.ts` and `surface-runtime-seam.ts`; its form now names the person on the draft (compile error of the join); 0282 found its two places unchanged.
- **PAIRS-FIX-1:** its version of `pairs-lost-connection-named`; the two APPROVAL-FORM-2 controls and three of SIGNIN-KINDS-1 follow 0283 and 0285.
- **PAIRS-1's list:** two new parts, "an agreed order is sent by email" and "jobs are planned on their unit". Every order with them was tried: 4 new refusals, each both ways and in a clear sentence; no answer of the list was taken away.
- **General rule (nothing stricter for a recorded change), each piece looked at:** SEND-MAIL-1 and SHOP-PLAN-1 add blocks of their own; PAIRS-1 and PROOF-1 change no product; PAIRS-FIX-1 makes the compiler accept more, and its new refusal stands in the approval form only; MAKE-STOCK-1 and COMPANY-RULES-1 check only their own blocks.

## Gates (Node 22.22.2, PostgreSQL 16, Chromium of the machine)
@@GATES@@

## Controls for GitHub
@@CONTROLS@@

## Listed
- Options that came with 264 and 265 and with MAKE-STOCK-1 (one document for each linked record, a customer's own rate, percentages at the reached price, finished goods) are no parts of the pair list yet.
- PAIRS-FIX-1's open points stand: Take also works in an end stage; the silent posting gap of the list (3.1).
- PROOF-1 names what is wrong today, each as a test TODAY WRONG that turns red with its cure.

## Not verified
@@NOTVERIFIED@@

## For the owner, two sentences each
- **Email.** An invoice, a quote or a statement can be sent to the customer from the app, after a person has read it and said yes. Nothing leaves yet: no mail service is chosen, and the page says so.
- **What a job makes.** A finished frame or pump goes into stock at what its job cost: the parts taken and the bills that name it, never the hours of your own people. It can be taken out again to the cent, and until it is finished the cost stands in the month's result.
- **Your own rule.** A rule of one customer is asked when a person presses an action, for example: more than 250 hours, then service and a cleaning charge. The person reads what it asks for and decides; nobody else's app changes, and only we can put a rule in.
- **Shop plan.** One page shows day by day what each machine or person does, when each job ends and what is late. It is worked out from hours, bookings and days off, and changes nothing by itself.
- **Parts together.** Things you add in Customize now go together whichever you add first, for example stock first and stages later. Where two cannot, the sentence says which two and what to do.
- **What we tried.** Every two parts were tried in both orders, and days of hire, workshop and repair were run on a real database. What came out wrong is written down as a list, with the amounts.

## Test it yourself
1. Customize, "Send by email" on an invoice; approve, go live; open an issued invoice, press *Send by email*, read it, say yes. It says "Not sent: no mail service is set up".
2. Customize, Add view, "Work plan" on jobs that name a machine with working hours. Open the plan, book the machine for a morning, and look again.
3. Make Orders with lines, let the lines take stock, then add stages. It was refused before; it works now.
