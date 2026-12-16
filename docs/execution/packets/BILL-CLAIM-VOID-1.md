# BILL-CLAIM-VOID-1 — Reverse the original stock bill and release receipt allocations

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

Staff voided a two-line bill through a published operation. The writer mirrored the posted lines with the original accounts. Each negative settlement points to one original allocation. All five units and CAD 20 became available for billing again. The reconciliation excludes claimed entries from separate pair netting.

## Decisions

Only approved, exact stock bills are covered. Applied payments still prevent reversal. The claim and writer sample the business day separately, so crossing midnight can cause a safe refusal. The declared range includes payment, form, interruption and preflight changes. Both schema outputs were [compared](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836067607). Only the database snapshot changed.

## Slices

[Implementation at `182bb398a`](https://github.com/rainerp-com/2rain-greenfield/commit/182bb398a2b858e5e14e720711d67e757cb77c64). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49846131157/job/153592676276).

## Controls

The [four independent changes](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49853228906) target routing, claim digest, allocation sign and duplicate reconciliation. For the first three, the test observes the failed confirmation through the form. It cannot distinguish private database errors from the rendered message alone. The fourth checks the stored reconciliation.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLAIM-VOID-1","base":"640d8d98e73374ee79c2a5b06cb268f575cec478","head":"182bb398a2b858e5e14e720711d67e757cb77c64","changedPaths":["apps/web/src/surface-runtime.ts","db/migrations/0182_bill_void_exact.sql","db/schema.snapshot.json","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/preflight.mjs","test/architecture/expected-red-live-target.test.ts","test/architecture/preflight.test.ts","test/evidence/BILL-CLAIM-VOID-1.expected-red.json","test/evidence/BUILDER-VOID-FORM-1.expected-red.json","test/evidence/CI-PREFLIGHT-DECLARATIONS-1.expected-red.json","test/helpers/staff-receipt-payment.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
