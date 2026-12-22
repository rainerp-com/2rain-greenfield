# OWNER-DEPOSIT-1 — An owner alone holds a customer's money for a record, gives it back and uses it by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Base `packet/DEPOSIT-HOLD-1`, merged again at `45e4ef55e` (its review round 1). No migration of its own (0219 is the base's), no permission or grant, no Critical-list file, no dependency, no workflow dispatched. Shards 189 and 200 (`board-held-money`) are provisional.

## Start (what exists, what is missing, the slice)

- Exists, checked on the base: the hold design ("Hold it for a ...", `component-registry.ts` `refundForm`), its posting Dr receivable / Cr other current liability, release on the receipt, void on the hold, the Held money section on the record (`heldMoneyDetails`), and `staff-held-money.test.ts`. That test posts forms and uses fixtures; nobody had clicked it from a blank company.
- The gap was real, and small: every step of the journey can be clicked today. Missing were the journey itself, and a warning where a person closes or cancels: the record page said it, the confirmation page said nothing.
- Release and void stay two confirmations. `openItem.unapply/v1` and `openItem.void/v1` are separate bindings, each under its own grant, and none does both (listed below).
- **Slice:** the clicked journey, and the warning on the confirmation of a move, from the record's page or a board. Any owner-built record type that money can be held for gets both; nothing names an industry.

## Claims

1. **The journey** (`test/postgres/owner-clicks-deposit.test.ts`): an automated test, acting as the owner in a real browser, from a blank company. The hosting steps come first as in the sale (install, invitation, storage drafting on); home and the invitation are opened by address. By clicking it: designs an order type with an invoice, a receipt, a hold and a refund (four designs, each sent, approved by the sole owner, live); starts the books; receives CAD 300; holds 300 for an order; is refused a second hold of the same receipt and a refund of it; releases and voids; applies 80.05 to an invoice; refunds 219.95; closes the order.
2. **Pages first.** While held: the order says CAD 300.00 still held, the trial balance shows 2500 Other current liabilities 300.00 credit. Released but not voided: the order says it is still booked as held and the trial balance has not moved. At the end the receipt has 0.00 left and the trial balance has only Bank -219.95, Undeposited funds 300.00 and Revenue 80.05. Then the database: receivable and liability net 0, receipt, invoice and refund settled, hold void, the refused second hold still a draft.
3. **The warning.** Confirming a move of a record says "Still booked as held for this record and owed back: CAD 300.00. If this closes or cancels it, first release ... You can still confirm." It is read under the person's own access; if the holds cannot be read it says that. It never refuses. Released but not voided, it says to void the hold. Clicked on the record page: Cancel (warned, went back) and Close at the end (no warning). On a board's own review page: `test/postgres/board-held-money.test.ts`, by posting the board's forms.
4. **Honesty rules** as in `owner-clicks-sale`: debts exactly the two hosting steps, a clean browser, the page's request log equal to the ERP listener's one for one.

## Review round 1 (REVISE at `9f646aab2`)

- **B1, right.** A board draws its own review page, so closing from a card said nothing. Both the page and this record claimed otherwise. The board now shows the same sentence from the same reader, above Confirm. `board-held-money` takes CAD 300, holds it for Order 1 and moves its card: Close and Cancel warn while held, Close warns after release, and after void Close says nothing and goes through. On the reviewed code (`9f646aab2`) it fails: "the board closes a record without a word about the money it holds".
- **Reach of B1, corrected.** A signed-in owner cannot publish a board today: the staff review refuses that kind of change (`KIND_NOT_ADMITTED`, found by trying). Boards go live through the local application's Customize service, so the test runs there, with books and accounts put in as fixture rows. The fix is ready for when the signed-in review takes boards.
- N1: a move with its own capability review (`showIssue`) now makes the same call; no test reaches it. A line's row buttons need nothing: money cannot be held for a line (`staffLineReferenceTargets` leaves line types out).
- N3: after release the sentence says "first void the hold". N7 and the rest are listed below.
- Looked for every other way to move a record. List rows and Today only link to pages. **No sentence yet:** the second record a linked move also moves; the approver's page of a move that needs approval; the assistant's plan; archiving (N2).

## Controls (`test/evidence/OWNER-DEPOSIT-1.expected-red.json`)

Six; run them all on GitHub. The first five ran red and restored at `a53489774`; `board-hides-held-money` and, again, `close-hides-held-money` at `79a84f3e1`.
Journey: `held-shown-not-in-books` (a hold booked as other income), `receipt-held-twice`, `refund-of-held-money` (each review offered when it must be refused), `deposit-request-beside-browser`. Unit: `close-hides-held-money` (the warning dropped). Board: `board-hides-held-money` (dropped from the board's page).
The two review controls remove the review step's checks; posting checks again under the receipt's lock, which this packet did not change.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)

- PostgreSQL, sandbox, at `a53489774`: `owner-clicks-deposit` green four times (the restored half of its controls), after one plain run on the same journey before the base was merged again (455 s, 239 MB of database, 336 MB of log); `staff-held-money` 1/1; `owner-clicks-sale` 1/1 (it uses the changed confirmation page).
- Unit `customer-credit-hold` 8/8; the 12 other files that import `surface-runtime` 108/108. Integration `surface-data-binding` 169/169. Contract `surface-runtime-contract` 86/86.
- Architecture `repository-hygiene` 12 of 13: the red one ("matrix lock and legacy-process waits") needs a real Docker, as in earlier lanes. `expected-red-live-target` 13/13.
- `tsc --noEmit` 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red `validate` OK (4811 entries).

- Round 1, at `79a84f3e1`: PostgreSQL `board-held-money` 1/1 (about 4 minutes, 252 MB of files, 1024 MB asked for), `staff-held-money` 1/1, `owner-clicks-deposit` 1/1 (402 s, 241 MB); `board-policy` 6/6 with the same product code. Unit: the 11 files that import these pages 188/188. Integration 169/169, contract 86/86, `repository-hygiene` and `expected-red-live-target` 25 of 26 (the same Docker one). `tsc` 0 errors, eslint and prettier clean, `regen-shared --check` current, expected-red `validate` OK (4812). `owner-clicks-sale` not run again. After that commit only a comment and this record changed.

## Not verified

Full CI, hosted runners and every PostgreSQL file not named above. The board's sentence was not clicked in a browser. The warning on a move with a linked step or its own capability review uses the same reader and has no test. An order type whose move needs an approval was not tried.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-deposit.test.ts` (about 8 minutes, 7 of them the four designs): `ok 1` and the two hosting debts.
2. By hand: Customize, "New customer refund", "What to do with the credit": "Hold it for a ...". Preview, save, send, approve on Decisions. Do it once more with "Pay it back in cash".
3. Company page: Set books start, Set up chart, then Put account to switch off one of the two cash accounts (1000 or 1010); a refund is refused while both are active.
4. Issue a CAD 300 receipt. New Held money for 300, Held for your record, Issue, pick the receipt. The record says CAD 300.00 still held; Trial balance shows 2500 at 300.00.
5. Press Cancel on the record: the warning is there. Go back. Receipt, Show held amounts, Release, confirm; hold, Void, confirm. The record says nothing is held. Apply 80.05 to an invoice, refund 219.95.

## Decisions

- The warning shows on every move confirmed on the record page or a board, not only Close and Cancel: the owner names the moves, so guessing which one closes could miss one. On an Open it reads a little early.
- On that page the way back reads "Back to record", because "Cancel" beside "Confirm Cancel" said two things.
- The money held in the journey equals the whole receipt, so "held twice" and "refunded while held" are both refused by what the receipt has left.
- The refusal after release and before void is an error page (422); the journey's rules fail on any error page, so it is tested in `staff-held-money`, not clicked here.
- Edits near other topics: `surface-runtime.ts` (confirmation page, held money section) and `saveAndSend` exported from `owner-clicks-designs.ts`, as OWNER-DISTRIBUTION-1 also does: expect a small join.

## Follow-ups

- One confirmed step that releases and voids: needs a new binding in the open-item engine.
- The held-money sentence in the four places named under Review round 1. It is read when the review page is drawn, not again at Confirm (N4).
- Refusing (not warning) a close while money is held, as the owner's choice in Customize: not offered today.
- The hold is found under "New customer refund"; a person looking for "hold" or "deposit" has to know that.
- The starter chart's two cash accounts, and the bare 422 pages without a link back (OWNER-DISTRIBUTION-1 lists both).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-DEPOSIT-1", "base": "45e4ef55eef2501354481e00142f8dfa0bd228d4", "head": "79a84f3e1d4661ebd4eb2f371cc6ae1f2a1391dd", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/board.ts", "apps/web/src/surface-runtime.ts", "package.json", "scripts/run-matrix.sh", "test/evidence/OWNER-DEPOSIT-1.expected-red.json", "test/helpers/owner-clicks-deposit.ts", "test/helpers/owner-clicks-designs.ts", "test/postgres/board-held-money.test.ts", "test/postgres/owner-clicks-deposit.test.ts", "test/unit/customer-credit-hold.test.ts"], "symbols": [{"path": "apps/web/src/surface-runtime.ts", "name": "heldMoneyWarning"}, {"path": "test/helpers/owner-clicks-deposit.ts", "name": "clickCreditUseDesign"}, {"path": "apps/web/src/board.ts", "name": "boardTask"}]}
```
