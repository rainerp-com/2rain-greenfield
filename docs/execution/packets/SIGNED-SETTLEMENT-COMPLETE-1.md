# SIGNED-SETTLEMENT-COMPLETE-1 — Settle purchase and sale payments on the signed-in pages

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/SIGNED-SETTLEMENT-COMPLETE-1` from `claude/batch-239` at `357561176`. Test helpers and one evidence manifest only. No engine, web, permission, grant or migration change.

## Remaining service steps found (before this packet)

| Journey (helper) | Step done by a direct service call |
| --- | --- |
| Supplier settlement (`staff-supplier-settlement.ts`) | Issue of 2 bills and 2 payments; the second (remainder) application |
| Payable against a receipt (`staff-receipt-payment.ts`) | Confirm of the bill and payment issue after the form review; release; payment void |
| Returned sale with refund (`staff-applied-receipt.ts`, `staff-return-refund.ts`) | Release of the receipt (refund path only); invoice void; the refund issue that settles from the receipt |
| Refund and deposit settlement (`staff-refund-settlement.ts`) | Issue of the credit (and neighbour credit); the refund issue that settles from the credit |
| Same-named credits (`staff-target-choice.ts`) | Issue of both credits |

## Closed

All of the above now go through the existing signed-in forms with their preview, review and confirm path: the detail issue and void controls (`checkStaffPostingReview`, `checkStaffVoidReview`), the payment's open-balance application form (`checkOpenBalances`), the applied-amounts release form (new shared `releaseOnStaffPaymentPage`, which the purchase journey uses), and the refund's choose-credit issue page (new shared `issueOnStaffTargetPage`). Customer and supplier use the same helpers. After each step and each retry the journeys check balances, live and archived applications, one consumed approval and an unchanged journal.

## Left as they are (and why)

- Negative engine checks stay as direct service calls on purpose: over-application, void while applied, release of an already released line, reapply to a voided invoice, a second refund. New ones in supplier settlement: more than the payment holds, another supplier's bill, a second release.
- Unapply and reapply of a refund application (`staff-refund-settlement.ts`) stay service calls. The payment form deliberately does not offer applications that belong to a refund issue (`paymentUnapplyFor` and the `paired` exclusion in `apps/web/src/surface-contract.ts`). Offering them needs a design decision, not reuse.
- The installed-stock journey (`staff-stock-planning.test.ts`, not in this brief) keeps its service issue, apply, release and void as the replay control the plan asks for.
- Publishing, grants, stock account assignment and activation are unchanged and still fixture or service steps.

## Controls

`test/evidence/signed-settlement-complete-1.expected-red.json`, all killed by `test/postgres/staff-supplier-settlement.test.ts`:
over-application accepted by the form, and by the engine; cross-party application accepted by the form, and by the engine; a resent release confirmation not replaying (retry key not the verified grant).

## Gates (lane)

Typecheck passed. ESLint and Prettier are clean on the 7 touched helpers and the manifest. `regen-shared --check` is current. Local PostgreSQL 16 runs, all passing: supplier settlement 1/1, receipt payable 1/1, return with refund 1/1, refund settlement 1/1, deposit settlement 1/1, stock cycle 1/1, stock planning 2/2 (shares the customer helper). Expected-red: 5 of 5 reproduced and restored.

## Test it yourself

With PostgreSQL available (`scripts/dev/fake-docker.sh` on PATH as `docker`), run each:

```
node --import tsx --test test/postgres/staff-supplier-settlement.test.ts
node --import tsx --test test/postgres/staff-receipt-payable.test.ts
node --import tsx --test test/postgres/staff-return-refund.test.ts
node --import tsx --test test/postgres/staff-refund-settlement.test.ts
node --import tsx --test test/postgres/staff-deposit-settlement.test.ts
```

In plain terms: open a posted supplier payment, choose "Show open balances", pick the bill, enter an amount, review, confirm. Then "Show applied amounts", "Release", review, confirm. The balances go back and nothing new is posted. A customer receipt works the same way.
