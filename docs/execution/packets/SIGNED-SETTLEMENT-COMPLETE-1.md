# SIGNED-SETTLEMENT-COMPLETE-1 — Settle purchase and sale payments on the signed-in pages

Status: Built; integrated branch verification in progress. Tier: Behavioral (test and helper files only).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177
Branch `packet/SIGNED-SETTLEMENT-COMPLETE-1` from `claude/batch-239` at `357561176`. No engine, web, permission, grant or migration change.

## Claims

Every payment apply, release, issue and void step in the five journeys below goes through the signed-in forms; the direct service calls that remain are listed under "Left as they are".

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

## Gates

[Integrated full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50227968177) at the batch head. Typecheck, eslint and prettier on touched files and `regen-shared --check` passed in the lane.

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

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SIGNED-SETTLEMENT-COMPLETE-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"aa6c7d3d50d4857784cc810cfe8ad64c94102f9f","changedPaths":["test/evidence/signed-settlement-complete-1.expected-red.json","test/helpers/staff-applied-receipt.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-receipt-payment.ts","test/helpers/staff-refund-settlement.ts","test/helpers/staff-return-refund.ts","test/helpers/staff-supplier-settlement.ts","test/helpers/staff-target-choice.ts"],"symbols":[]}
```
