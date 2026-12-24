# BATCH-267 — the shop and its tools: a document by email, one plan for all the work, and parts that go together in either order

Status: IN PROGRESS (all seven pieces joined, code final; the long gates are running)
CI tier: pending full
Branch `packet/BATCH-267` from `origin/packet/BATCH-265` `4422a191a`, merged again with `origin/packet/BATCH-266` `4d1e237a9` (it holds BATCH-265 `01089c465`). Integrator lane: no new feature. Critical by content: six migrations, the sign-in's wall of kinds, one workflow file. No workflow dispatched, no PR, no model call, no email.

## Merges, each its own commit
1. SEND-MAIL-1 `ae92ef6a1`. 2. SHOP-PLAN-1 `8dc19b0c1` (slice 1). 3. PAIRS-1 `0a8c70cf6`. 4. PROOF-1 `da8335625`. 5. PAIRS-FIX-1 `df73609e1`. 6. MAKE-STOCK-1 `6f251a993`. 7. COMPANY-RULES-1 `1eaa41d8e`, slices 1 and 2. 8. BATCH-266 `4d1e237a9`.
**Not in:** JOB-RIGHT-1 and HIRE-RIGHT-1 (next batch).

## Numbers
- **Migrations:** 0284 document_emails, 0285 time_seconds_by_company, 0286 booking_window_whole_plan, 0287 staff_review_approval_with_stock, 0288 stock_finish, 0289 staff_ready_form_parts (this lane's own). 0289 restates `staff_kind_never_opened` and `staff_change_admitted` from 0277; no other two replace one function. Next free: 0290. **Readers:** 201 and 202 (finished goods), 203 (email), 207 (work plan), 208 (company rule), as in their lanes; no clash on this tip.
- **Shards:** 789 files in 342; a full `--repack` saves one and moves nearly every file, so it was not taken. Every evidence download is two, by the digit before the last: room up to 639 shards. The bound of 32 and its test stand.
- Tables 343, CLASSIFIED 1972. The schema picture was made anew on 289 migrations. Ubuntu's `en_US.utf8` sorts the two `attest_booking_approval` the other way than GitHub's image; the picture is made on a cluster that sorts bytes and has main's order.

## Binding notes, answered
- **Stock parts on ready forms, CLOSED as ruled (D1, D2 and the question).** The wall of 0277 admits the forms' shapes without the list, and three stock parts came in that way. Each waits now for a row of its own that `staff open-kinds` writes with a ruling: `finishedGoods` (it brings its undo and, where missing, the cost of taken stock), `goodsBack`, `approvalStock` (an approval with the stages where Take works). Asked by the worker (`partWaits`), by SQL (0289: review, signing, going live) and by the form, which says a sentence instead of the box. Their journeys run closed first, then opened by name. An approval without that question stays as in 265.
- **After the acceptance at `2b5dbb23b`, one line of product code:** `staffOpenedKinds` joins the page's read snapshot (`withTrustedRequestRead`), as the 05:20Z note asks; pushed before the note "no product code any more" was read. It checks the session without a lock and writes nothing.
- **What no form writes** (`perLinked`, shares, credit for unused time, down time, an early stop of the charge) no name opens inside a set.
- **Left, for the owner:** these forms still carry money, stock or bookings without a row, as before 265, each with an accepted journey: new record with lines (receives and takes stock, invoice, payments, supplier settlement), the cost of taken stock, part of a slip back, ordering what lines are short of, the drafted credit note, the invoice of "Add to a record type", booked record, price rule, customer credit refund, the starter apps.
- **A change closed again while it waits:** the author reads that, not that a reviewer is missing.
- **PAIRS-FIX-1 with SIGNIN-PAGE-1 (found here):** its refusals name record types, and the signed-in page showed them as they came. One that names a type this person may not read is now one general sentence (`refusedWithoutNames`, test and control). The page is still switched off.
- **New kinds where people sign in:** `declareDocumentEmail` and `addWorkPlan` wait for their own review, so no command opens them. A plan sent as a timeline or a calendar is refused (test).
- **BATCH-266 by hand:** a rule stands on no action whose own Hand over or Return moves a unit's stock or opens a record (test, control); `linkedOpeningProblem` and `declaresStockStep` read the merged steps; the stated time and the rules' answers both travel, and never meet on one action.
- **COMPANY-RULES-1, the five points:** (1) `raisedStanding` asks the once-store as the button does, with its own line table; when the rule asks for nothing, a record is named only where no other button could have made it (the store does not tell which one did). (2) `removeCompanyRule` is never opened, in both lists. (3) The sentences of PAIRS-FIX-1 and the step form read the merged list. (4) Both sides kept. **Customer B's pins:** B's release is the same bytes. The digests of offered words and schemas were the same with and without COMPANY-RULES-1; they moved with the parts of 264 to 267 and again with 266's, which holds no rule. Tried and taken again after 266 joined. (5) `linked-doc-admission` finds its text.
- **SHOP-PLAN-1:** both sides kept in `link-set-dependents.ts` and `surface-runtime-seam.ts`; its form now names the person on the draft (compile error of the join); 0286 found its two places unchanged.
- **PAIRS-FIX-1:** its version of `pairs-lost-connection-named`; the two APPROVAL-FORM-2 controls and three of SIGNIN-KINDS-1 follow 0287 and 0289.
- **PAIRS-1's list:** two new parts, "an agreed order is sent by email" and "jobs are planned on their unit". Every order with them was tried: 4 new refusals, each both ways and in a clear sentence; no answer of the list was taken away. **Tried again after 266** (every part that worked, all 347 refusals): four orders that were refused work now, because a step hands over or takes back a unit that is stock (DELIVER-UNIT-1); nothing that worked is refused.
- **General rule (nothing stricter for a recorded change), each piece looked at:** SEND-MAIL-1 and SHOP-PLAN-1 add blocks of their own; PAIRS-1 and PROOF-1 change no product; PAIRS-FIX-1 makes the compiler accept more, and its new refusal stands in the approval form only; MAKE-STOCK-1 and COMPANY-RULES-1 check only their own blocks.

## Gates (Node 22.22.2, PostgreSQL 16, Chromium of the machine)
Counts are passed/failed. Known reds of this sandbox only (no Docker, root): three "matrix" cases of `dependency-boundaries`, one of the matrix lock, `lock-observability` 8 and 20.
- **On the last code** (`72a8f2349` or later): typecheck 0; production build 0; expected-red validate 6,665 entries in 563 manifests; regen-shared current; the 29 integration files green (`semantic-gateways` 52/0; `document-pdf` hit its own time limit beside other suites and passed alone, 6/0). PostgreSQL: `company-rule-press` 15/0, `staff-finished-goods-closed` 1/0, `staff-open-kinds` 1/0, `staff-open-sets` 1/0, `staff-customize-page` 3/0, `linked-step` 14/0, `linked-step-move` 14/0, `delivered-unit` 24/0, `part-pairs` 43/0, `part-pairs-order` 5/0, `owner-clicks-finish` @@FINISH@@. Unit: `part-pairs` 100/0 and its six shares 510/0, `merged-steps` 3/0, `staff-review-kinds` 9/0.
- **Page budget, green, no ceiling touched** (transactions, statements; measured/ceiling): home 4/4, 42/43; order list 2/2, 33/35; order 2/2, 36/38; new order 2/2, 23/23; stock by item 2/2, 27/28; sales order 2/2, 56/56; confirm 19/21, 275/302.
- **With 266** (`5bbc6e63c`): `unit-stock-compile` 12/0, `company-rule` 18/0, `line-host` 8/0. **Before it, parts closed** (`da467462c`): `supplier-credit-design-clicks` 1/0, `pairs-fix-approval` 1/0.
- **At `3ef4878eb`:** 22 PostgreSQL files, none red: finished goods (11 files), `document-emails` 13/0, `document-email-kinds` 8/0, the company rule's six, `mirror-undo-made` 4/0, `customize-link-later-item` 3/0; and 101 unit and architecture files with the known reds only. Earlier: `document-email-reminders` 9/0, `dispatch-window` 16/0, `dispatch-exact-set` 2/0, `pairs-fix` 5/0, `pairs-fix-rollback` 1/0.
- **Red once and why.** `owner-clicks-finish`: its new step followed a link on a page that was loaded while the part was closed (the test loads it again now); then one click ran into its time limit beside other suites.

## Controls for GitHub
- **New, 109:** all of COMPANY-RULES-1 (31), MAKE-STOCK-1 (24), SEND-MAIL-1 (20), SHOP-PLAN-1 (19), PAIRS-FIX-1 (8), PAIRS-1 (2) and BATCH-267 (5: `b267-refusal-names-hidden-type`, `b267-finished-goods-wait-worker`, `b267-finished-goods-wait-sql`, `b267-rule-asks-its-own-button`, `b267-rule-on-stock-hand-over`).
- **Changed or re-pointed, 27:** `admit-only-listed-kinds`, `admit-approval-shape-sql`, `taken-line-total-listed`, `executed-file-prior-attempt`, `evidence-download-gap`, `-twice`, `-unbounded`, `line-host-counted-once`, `line-host-time-right`, `storage-change-prepared-without-storage`, `logic-block-review-quoting`, `kinds-empty-is-today`, `kinds-empty-sets-are-today`, `kinds-mixed-set`, `unit-stock-books-company`, `unit-stock-books-transfer-only`, `receipt-books-expense`, `x9-return-scope`, and nine of TIME-TOTALS-1: `time-totals-company-predicate`, `-open-entries`, `-permission`, `-round-once-entries`, `-self-link-sql`, `-delegated-requester`, `-delegated-company`, `-parent-ceiling`, `-parent-uncounted`. The review's list also asks for the walls of SIGNIN-KINDS-1 and `linked-doc-admission`.
- No declared text names a number or words from before the join (searched in all 6,665). **Red and restored here:** @@CTL@@.

## Listed
- Options that came with 264 and 265 and with MAKE-STOCK-1 (one document for each linked record, a customer's own rate, percentages at the reached price, finished goods) are no parts of the pair list yet.
- PAIRS-FIX-1's open points stand: Take also works in an end stage; the silent posting gap of the list (3.1).
- The assistant still offers the closed stock parts in its list (`ai-draft.ts`); the form and the review refuse them (join review, small).
- PROOF-1 names what is wrong today, each as a test TODAY WRONG that turns red with its cure.

## Not verified
Full CI. The controls not named as run. About 300 unit files and the piece files of the second and third line of Gates on the tree with 266. The PROOF-1 files, `shop-plan`'s own PostgreSQL files and `company-rule-two-buttons` after 266. That closing `goodsBack` or `approvalStock` stops a change already prepared is the same SQL as for `finishedGoods`, tested only there. No email service, no real model.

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
