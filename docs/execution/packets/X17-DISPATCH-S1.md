# X17-DISPATCH-S1 · Read the dispatch day

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46600599403/attempts/2
PR: #181 https://github.com/rainerp-com/2rain-greenfield/pull/181

Status BUILT · Critical change to the Booking read and grants in migration 0110.

## What the dispatcher can do

1. Open a company day and follow any assigned unit, truck or crew bar to the same job Record. Two slots can name the same resource type. Record IDs are scoped by type.
2. Open a Calendar grouped by resource over a declared relation and interval. The Booking view adds a bounded Q2 resource-window read through the Semantic Query gateway. Both work with scripts disabled.
3. Read full agreed endpoints and separate occupied hours against the company calendar. Job and slot filters preserve private occupancy. A shared diary shows anonymous coalesced Busy spans. Blocked units and unassigned class demand can make an otherwise empty row unavailable.

Rework (no new archetype): The dispatch day and ordinary related intervals use the existing Calendar slots. The released `calendarResourceRows` declaration groups `calendarEntries` by typed resource.

Fix round (X17-S1 review): Company-scoped diaries and blocks, actual finished occupancy, checked type-boundary cursors, one snapshot for direct dispatch reads, overlap before the related-job limit, Calendar endpoint checks, named refusal of Q1 dispatch collections, and exact sub-minute labels. The five-role journey checks distinct hours on each typed row.

Fix round 2 (X17-S1 check): Unit and pool diaries retain their company-scoped keys. The selected slot shows the pooled job, filtering it out leaves its Busy span, and the same-ID unit in the other company shows only its own job. [PostgreSQL and browser tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46563411017) · [pooled-diary and company controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46563421267) · [schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46563400728).

## Evidence and controls

- Five unrelated releases exercise Hold → Confirm → timeline → Record for rental, distribution, fabrication, logistics and field service. The served pages check the 2-transaction, 40-statement, 3-authorization-read ceilings.
- The PostgreSQL cases cover equal UUIDs across resource types, an independently granted B job on a shared truck, same-company detail denial, expiry equality, overdue possession, class promises, adjacent private spans on page 2 of 101, company DST overlap, spring gap and overnight hours.
- The actual predecessor at `aee8e3f21` compares a feature-free tenant release byte for byte and refuses the opt-in release. On combine/DB-4, `0110_booking_resource_window.sql` accompanies Surface 79/80 and Query 17.
- The expected-red manifest removes detail, owner, company or typed identity checks separately. Other entries erase occupancy under job/slot filters, expose a private page boundary, drop a block or class promise, miss expiry or overdue possession, or use the wrong company day or read instant. SQL mutations preserve their bind parameters.
- Fix-round evidence covers the [PostgreSQL and browser files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46558366552), [21 expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46556466552), and [CI-generated schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46555206027).
- Rework [dispatch and grammar browser specs and PostgreSQL day/window tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46512709535), [expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46507647021) and [CI-generated schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46504373552).
- CI checked the [language obligations](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46506802776/job/142159246265), [test inventory](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46506802776/job/142159246214) and [mutation inventory](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46506802776/job/142159246263). A [separate check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46507647002) covers canonical predicate ownership.
- The timeline loads its own hashed stylesheet. CI exercises the [unchanged order-page goldens and semantic gateway boundary](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46508140847).
- Full CI passed on `aaa3547d6` before main advanced. TypeScript, ESLint and all 13 live-target checks passed after the second merge at `a7fd788ab`. Full CI runs again on the PR-linked head.
- Both downloaded schema snapshots matched the committed files byte for byte. Renumbering moved the 16 SQL control paths to migration 0110 and retained each mutation. [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46571365914) · [Relocated controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46571366563).
- The archived-reader refusal assertion now uses the exact named Surface and Query rungs. [CI finding](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46572270868/job/142386224170) · [PostgreSQL recheck](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46573875565).
- The on-demand browser job installs Chromium directly so files tested from selected commits stay outside the shared CI cache. [CodeQL finding](https://github.com/rainerp-com/2rain-greenfield/runs/142393186669).
- The dispatch-window file moves from shard 27 to 26 after main adds measured-template-lines to 27. Shards 26, 27, 28 and 30 total 296 s, 452 s, 430 s and 401 s against the 480 s budget.
- The archived predecessor test uses the reviewed dispatch-only base to isolate the dispatch reader floors. The dispatch suite also exercises the current combined release. [Hosted dispatch file](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46599227628)

## Test it yourself

1. Start `node --import tsx test/helpers/dispatch-journey.ts --serve-dispatch`. Open the printed URL as the demo manager. The fixture supplies two units, a truck and two technicians. Open R-204 on each row, then use Back. At 390 px, select one resource and move to the next day.
2. In that URL replace the `surface` parameter with the printed `ordinary` ID to see the same job’s ordinary Station relationship and dates.
3. Run `node --import tsx --test --test-name-pattern='a readable job' test/postgres/dispatch-window.test.ts` to read the Booking gateway before and after revoking only booking detail. The private response contains one Busy span.

## Owed items and review focus

- My jobs and its X6 worker resolver belong to slice 2. Company-calendar pinning for new exact sets, atomic mutations, assistant confirmation and the financial independence journey belong to slice 3. Both Customize checkpoints belong to slice 4.
- Review the independent detail and owner checks in the definer, the partition by typed diary, the order of coalescing and paging, and the incomplete-coverage treatment. The files evidence workflow now also accepts named Chromium specs.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-DISPATCH-S1",
  "base": "b3b23c0ccf2c637c86d1d32c068e31a8a893ea2d",
  "head": "854bf127ec65a21fbc0ae8b02d4db21900e5b98f",
  "changedPaths": [
    ".github/workflows/evidence.yml", "apps/web/src/calendar.ts", "apps/web/src/component-registry.ts",
    "apps/web/src/ledger-styles.ts", "apps/web/src/surface-contract.ts", "apps/web/src/surface-runtime.ts",
    "apps/web/test/browser/dispatch-day.spec.ts", "db/migrations/0110_booking_resource_window.sql", "db/schema.snapshot.json",
    "docs/design-notes/X17-DISPATCH.md", "docs/execution/packets/X17-DISPATCH-S1.md", "package.json",
    "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/booking.ts", "packages/canonical-model/src/calendar-view.ts", "packages/canonical-model/src/index.ts",
    "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/resource-timeline-schema.ts", "packages/canonical-model/src/resource-timeline.ts",
    "packages/canonical-model/src/resource-window.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-workspace.ts",
    "packages/compiler/src/compiler.ts", "packages/compiler/src/projections.ts", "packages/postgres-provider/src/booking-window.ts",
    "packages/postgres-provider/src/calendar-admission.ts", "packages/postgres-provider/src/calendar-page.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/request-context.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/postgres-provider/src/timeline-admission.ts",
    "packages/runtime/src/semantic-query-gateway.ts", "packages/runtime/src/timeline-read.ts", "test/architecture/expected-red-live-target.test.ts",
    "test/architecture/repository-hygiene.test.ts", "test/evidence/X17-DISPATCH-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/X17-DISPATCH-S1.json",
    "test/helpers/dispatch-definition.ts", "test/helpers/dispatch-journey.ts", "test/helpers/reachability-producers.ts",
    "test/postgres/address-connector.test.ts", "test/postgres/dispatch-day.test.ts", "test/postgres/dispatch-window.test.ts", "test/unit/dispatch-timeline.test.ts"
  ],
  "symbols": [
    {"path": "apps/web/src/calendar.ts", "name": "resourceRowSlots"},
    {"path": "packages/canonical-model/src/resource-timeline.ts", "name": "timelineProblem"},
    {"path": "packages/runtime/src/timeline-read.ts", "name": "readDispatchPage"},
    {"path": "packages/postgres-provider/src/booking-window.ts", "name": "readBookingWindow"}
  ]
}
```
