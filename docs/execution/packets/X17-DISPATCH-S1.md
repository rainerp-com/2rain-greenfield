# X17-DISPATCH-S1 · Read the dispatch day

Status BUILT · Full CI tier · Critical change to the Booking read and grants in migration 0098.

## What the dispatcher can do

1. Open a company day and follow any assigned unit, truck or crew bar to the same job Record. Two slots can name the same resource type. Record IDs are scoped by type.
2. Open an ordinary resource timeline over a declared relation and interval. The Booking view adds a bounded Q2 resource-window read through the Semantic Query gateway. Both work with scripts disabled.
3. Read full agreed endpoints and separate occupied hours against the company calendar. Job and slot filters preserve private occupancy. A shared diary shows anonymous coalesced Busy spans. Blocked units and unassigned class demand can make an otherwise empty row unavailable.

## Evidence and controls

- Five unrelated releases exercise Hold → Confirm → timeline → Record for rental, distribution, fabrication, logistics and field service. The served pages check the 2-transaction, 40-statement, 3-authorization-read ceilings.
- The PostgreSQL cases cover equal UUIDs across resource types, an independently granted B job on a shared truck, same-company detail denial, expiry equality, overdue possession, class promises, adjacent private spans on page 2 of 101, company DST overlap, spring gap and overnight hours.
- The actual predecessor at `aee8e3f21` compares a feature-free tenant release byte for byte and refuses the opt-in release. Migration 0098, Surface 76/77 and Query 13 follow the branch base.
- The expected-red manifest removes detail, owner, company or typed identity checks separately. Other entries erase occupancy under job/slot filters, expose a private page boundary, drop a block or class promise, miss expiry or overdue possession, or use the wrong company day or read instant. SQL mutations preserve their bind parameters.
- Targeted [PostgreSQL and Chromium files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46508139973), [expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46507647021) and [CI-generated schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46504373552).
- CI checked the [language obligations](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46506802776/job/142159246265), [test inventory](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46506802776/job/142159246214) and [mutation inventory](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46506802776/job/142159246263). A [separate check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46507647002) covers canonical predicate ownership.
- The timeline loads its own hashed stylesheet. CI exercises the [unchanged order-page goldens and semantic gateway boundary](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46508140847).
- Local gates are TypeScript, ESLint and the five touched unit cases. The [packet’s full CI](https://github.com/rainerp-com/2rain-greenfield/actions/workflows/ci.yml?query=branch%3Apacket%2FX17-DISPATCH-S1+event%3Aworkflow_dispatch) runs on its final documentation tip.

## Test it yourself

1. Start `node --import tsx test/helpers/dispatch-journey.ts --serve-dispatch`. Open the printed URL as the demo manager. The fixture supplies two units, a truck and two technicians. Open R-204 on each row, then use Back. At 390 px, select one resource and move to the next day.
2. In that URL replace the `surface` parameter with the printed `ordinary` ID to see the same job’s ordinary Station relationship and dates.
3. Run `node --import tsx --test --test-name-pattern='a readable job' test/postgres/dispatch-window.test.ts` to read the Booking gateway before and after revoking only booking detail. The private response contains one Busy span.

## Owed items and review focus

- My jobs and its X6 worker resolver belong to slice 2. Company-calendar pinning for new exact sets, atomic mutations, assistant confirmation and the financial independence journey belong to slice 3. Both Customize checkpoints belong to slice 4.
- The lane's read-only UX skill requires the [grammar patch](X17-DISPATCH-S1-ux-grammar.patch) on the packet branch. The plan and executable grammar already name Resource timeline. The grammar pin gate remains owed until the skill is updated.
- Review the independent detail and owner checks in the definer, the partition by typed diary, the order of coalescing and paging, and the incomplete-coverage treatment. The files evidence workflow now also accepts named Chromium specs.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-DISPATCH-S1",
  "base": "aee8e3f216b12cf2fe289d0fc78549f6dec518f8",
  "head": "95231e0c83dceba7239fbe593e2a3d570bbcce57",
  "changedPaths": [
    ".github/workflows/evidence.yml", "apps/web/src/component-registry.ts", "apps/web/src/ledger-styles.ts",
    "apps/web/src/resource-timeline.ts", "apps/web/src/surface-contract.ts", "apps/web/src/surface-runtime.ts",
    "apps/web/src/workspace-entry.ts", "apps/web/test/browser/dispatch-day.spec.ts", "apps/web/test/browser/surface-grammar.spec.ts",
    "db/migrations/0098_booking_resource_window.sql", "db/schema.snapshot.json", "docs/design-notes/X17-DISPATCH.md",
    "docs/execution/packets/X17-DISPATCH-S1-ux-grammar.patch", "docs/execution/packets/X17-DISPATCH-S1.md", "docs/greenfield-north-star-erp-platform-plan.md",
    "package.json", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/booking.ts",
    "packages/canonical-model/src/constants.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/reader-rungs.ts",
    "packages/canonical-model/src/resource-timeline-schema.ts", "packages/canonical-model/src/resource-timeline.ts", "packages/canonical-model/src/resource-window.ts",
    "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-workspace.ts", "packages/compiler/src/compiler.ts",
    "packages/compiler/src/projections.ts", "packages/dev-tooling/src/surface-grammar-conformance/index.ts", "packages/dev-tooling/src/surface-runtime-seam.ts",
    "packages/postgres-provider/src/booking-window.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/release-repository.ts",
    "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/timeline-admission.ts", "packages/runtime/src/semantic-query-gateway.ts",
    "packages/runtime/src/timeline-read.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts",
    "test/architecture/ux-grammar-skill.test.ts", "test/evidence/X17-DISPATCH-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/X17-DISPATCH-S1.json",
    "test/helpers/dispatch-definition.ts", "test/helpers/dispatch-journey.ts", "test/helpers/reachability-producers.ts",
    "test/postgres/dispatch-day.test.ts", "test/postgres/dispatch-window.test.ts", "test/unit/dispatch-timeline.test.ts"
  ],
  "symbols": [
    {"path": "apps/web/src/resource-timeline.ts", "name": "timelineSlots"},
    {"path": "packages/canonical-model/src/resource-timeline.ts", "name": "timelineProblem"},
    {"path": "packages/runtime/src/timeline-read.ts", "name": "readDispatchPage"},
    {"path": "packages/postgres-provider/src/booking-window.ts", "name": "readBookingWindow"}
  ]
}
```
