# CONTROLS-270 — the wrong expected-red controls of batch 270, and one real fault behind one of them

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199

**A real fault, repaired (point 2).** The credit limit added up built-in orders by order id alone, and an id is unique only inside a legal company. Where another company has an order with the same id, its invoice took 300.00 off the agreed work here (0.00: too much room) and its lines were added here (9,400.00 for 400.00). `settlementOrderTotals` and `settlementExposure` (settlement-capability-executor.ts) now go by company and id; the test was red before the repair. **How likely:** very unlikely. Ids are random (UUID), so two companies would need the same one; the test writes the rows by hand. While two such rows stand, a press on that id is refused ("not found"), so the order left out while it is confirmed (by id alone) can do no harm. The customer's page is not affected: `credit-read-model.ts` asks company by company, and `module-runtime-interpreter.ts:23131` (`appendLegalEntityReadScopePredicate`) puts the company in the statement and refuses a read without one.

## Each control: cause, cure
All were run red for the declared text and restored, in the sandbox, unless it says otherwise.
- **1 credit-limit-no-lock.** The presses did not overlap. A third connection now holds the table both write after their check (`trust_business_change_documents`), until each has answered or stands waiting. Both pair tests use it. Red 6 of 6. `own-apart` lost "built-in and own at once" (the lock now answers first there) and is killed by "share one limit" and the new built-in test.
- **2 credit-limit-same-id-lines.** No other guard keeps the lines out: the statement returned both. The test's other line had the same id as the line here, and `ownAmount` keeps one amount for each id, whichever came last. The test now has a second line with its own id and asks both readers (`ownAmount`, `ownCredit`): without the line 16,060.00 and 7,050.00 for 60.00 and 50.00. `same-id-record`, `other-customer` name their figures; new: `built-in-same-id-lines`, `built-in-same-id-invoice`.
- **3 credit-limit-history-of-everybody.** The other tests were not red for the claim: the first stopped before the rule was live. It now asks early and tells after the going live: one kill, the claim's own. `page-writes-zero-back` for the same reason: its five other kills were only the rule that never went live.
- **4 second-action-free, page-too-much-room.** Declared text corrected, action and figure named.
- **5, 8 the six history controls.** Run after 0d5716f21: as declared, nothing changed.
- **6 clock-fix-removed-counts-nowhere.** Its suite was red by the hour: the invoice was dated in New York, the company's calendar is Denver, so from 05:00 to 07:00 UTC it was dated tomorrow. `time-billing-world.ts` now asks the company's calendar. Shown green and red at 06:40 UTC.
- **9 role-choices-reading-is-not-pressing.** Cured by 89f3d5f9e. A random id with the digits 2839 made the suite red once here: the pattern now wants a figure.
- **10 read-scope-own-rows-in-sql.** "3 !== 1" IS the claim (the count covers everybody's); which row came first was chance, so all is asked in one answer, and the count is declared. **read-scope-no-yes-to-the-unseen** was answered by another guard (`semantic-operation-gateway.ts:5005`: nobody saves a field hidden from their role). It now runs on the clerk who may change a price and does not see it (`starting-values-agreed.test.ts`), the one guard there: `'decided'` for `'valueHidden'`.
- **11 start-fills-what-is-billed.** The second red did not come back: 4 of 4 as declared. Not declared, its message on GitHub is not in the log, cause NOT found.
- **12 proof2-finish-undone-while-out.** As declared.
- **13** READ-SCOPE-1's lane finished its own record (8bc192818).
- **14 x22-refuse-valued.** Breaks the whole first branch now. That alone stayed green: the booking refuses later with the same code. So the test also asks `stock_check_fresh` itself. New `x22-refuse-uncosted-issue` for line 784, with a test (shipment without a cost of sales account, supplier return).

## Gates (sandbox: Node 22.22.2, PostgreSQL 16)
- 45 controls red as declared and restored: all that were touched, and every other one that runs `credit-limit-together` or `credit-limit-again`. Some ran on an earlier commit of this branch, before later changes to texts of other controls.
- PostgreSQL files whole and green: credit-limit-together 11 and -again 9 subtests, stock-accounting-rails, clock-corrections 15, role-reads 12, role-choices-stock 10, receivables, customer-credit; with the changed clock helper also time-billing, time-billing-invoice-type, bill-stages, customer-own-rate, merge-clocked-time, bill-taken-drafts.
- typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate`, unit credit-limit, commercial-amounts, stock-difference-live-bodies: green.
- NOT verified: full CI, any run on GitHub, the cause of the second red in point 11. After the note "no more test changes" came four test or evidence commits, each because a control was wrong (x22, other-customer, own-apart, page-writes-zero-back); no product change.

## Test it yourself
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node test/helpers/expected-red.mjs run credit-limit-built-in-same-id-invoice` (about 5 minutes): it takes the repair out, sees the wrong 0.00, and puts it back.
