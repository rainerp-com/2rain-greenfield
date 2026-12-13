# TRAIN-11 — Configurable document operations, time totals and scheduling

Status: Evidence ready at 3fdb554e1 on top of a1197d507. PR and queue checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

## What changed

- [Purchase](RECEIVE-ROLES-1.md) and [sales](SHIP-ROLES-1.md) readers follow released relationships. Tests cover renamed orders and incorrect links. Owner selection of a complete operation, posting and historical retry are still open.
- [Pricing](PRICE-SOURCE-2.md), [quantity limits](PROGRESS-CUSTOMIZE-1.md), [line billing](LINE-BILL-FORM-1.md) and [posting](POSTING-BATCH-1.md) support configurable documents. A billing draft still needs issue and payment.
- [Time](TIME-TOTALS-1.md), [the combined query](TIME-TOTALS-1-JOIN.md), [stage totals](STAGE-TOTAL-FORM.md) and [discovery tests](FAB-GAPS-3-S1.md) show what can be totaled. Hours can include unapproved time.
- [Location](PKG-CHAIN-1.md) uses shared declarations. [Signed-in preview](BUILDER-PREVIEW-1.md) shows one optional field and leaves stored data unchanged.
- [Scheduler](SCHED-2b.md) separates exhausted schedules from an owner's explicit stop. Worker registration remains separate.

## Evidence and limits

The full candidate run passed after [a failed run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49044852747). The pricing browser fixture loads the sandbox through an ESM subprocess. Approval activation and two-tenant persistence each retain a five-minute test limit. Both run in the full suite. [Quantity controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49044762970) also passed.

Migrations 0161 and 0162 follow TRAIN-9. Astra confirmed the scheduler fixes at 3fdb554e1 for run-out, catch-up creation, waiting order and stale retry. The foreign-company and tenant cases do not isolate every scope predicate independently.

Astra also checked migration 0161 and release verification at 3fdb554e1. The gateway pins the Time permission before reading seconds. The SQL function trusts the permission supplied by that runtime. Direct SQL with another held permission on that resource is outside the gateway proof. Neither static read reran the suites.

## Test it yourself

Use the [rehearsal guide](../audits/RENTAL-CUSTOMIZE-GAPS.md) to follow the linked inspection, repair, part withdrawal and two separate draft invoices in the prepared demo. Check the [owner dashboard](../owner-dashboard.md) for the boundaries of that proof. Signed-in publishing and a complete custom purchase or sale from blank remain unverified.
