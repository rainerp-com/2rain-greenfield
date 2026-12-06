# X17-DISPATCH-S2 — a linked worker's My jobs lists only the jobs they are booked on

Status: BUILT · tier Critical (read authorization; `db/migrations/0127_booking_worker_jobs.sql`) · no stop taken · no PR (orchestrator integrates)

Branch `packet/X17-DISPATCH-S2` from main `ec5e1a62b` (includes X17-S3 #194, migration 0126).

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47606271488

## Claims

1. A saved List view may declare `membership` (the person slots' released resource-window Q2 and its slot IDs). The compiler refuses a window whose owner is not the List's record type, a worker type that is not the account link target, a slot that is not a unit person position of this job type, or a booked-on view with a derived or viewer-operand condition. Surface reader rung 85 (provisional; main top 84 + 1) gates it.
2. The gateway admits the membership only for that Q2 in the List's one company and authorizes the job read (deny refuses the List) and the booking-detail read (deny keeps the rows, withholds hours, orders by job). No request member names a person, principal or worker record.
3. In the page's read-only snapshot, `north_star_internal.booking_worker_day` reads the company calendar and the live link assignment without locks; `booking_worker_jobs` matches confirmed, in-use, completed or returned members in the named slots on the viewer's own typed diary (shared worker, `company_id IS NULL`) overlapping the company day, owned by a job of this company, and groups one row per job before the List's count, order (first start, then job) and page.
4. The List continuation carries a digest of the live link assignment; after an unlink or relink the provider refuses it (`LIST_CURSOR_INVALID`) and the served page restarts at page one and says so. A booked-on cursor without a binding is refused at parse.
5. The served My jobs page (compact cards) shows the company day and zone, a keyboard day selector, every one of the viewer's times on one card with offsets (repeated hour told apart; overnight end dated), "Filtered to you", the unlinked explanation, and a link-bound Next.

## Decisions

- Membership reuses the slot's resource-window Q2 as its declared collection read (no new query binding or query rung): it already names the typed worker, the owner read and the booking-detail read.
- Booking detail has one authority, the gateway's current-policy decision; the SQL trusts its `permit_detail` (so a control can kill it). The job read is the List's own query.
- My jobs shows no anonymous Busy spans; A6 (occupancy before filters, coalescing across continuations) stays the desk's, unchanged from slice 1. Written in the design note.
- A1 runs in `dispatch-day.test.ts` (five businesses, unrelated IDs): the person type becomes the shared link target there and the linked manager's My jobs lists R-204 once with that position's hours. The company-owned person cases stay in `dispatch-window.test.ts`.
- Two local demo principals stand in for Bea (manager) and Ivo (buyer); both hold the same ordinary roles so only membership differs.
- Design note updated for A1/A2/A6/A7 before the code.

## Controls (`test/evidence/X17-DISPATCH-S2.expected-red.json`)

- `x17-s2-linked-record` (required): drops only `d.record_id = link.record_id`; both people hold the same job reads; kills "Ivo's My jobs listed a job he is not booked on".
- `x17-s2-allowed-states` kills "a held booking was listed as work"; `x17-s2-detail-decision` kills "a denied-detail job showed its hours"; `x17-s2-continuation-link` kills "an old cursor continued after the link changed".
- Dropped, not claimed: removing the SQL job-company equality stayed green (run below) because the List's own company read scope excludes company B's job before the join. It is a redundant guard; the test still asserts the B job is absent.

## Gates

- Snapshots: [evidence run 47605408270](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47605408270) reported `db/schema.snapshot.json` DIFFERS (+74 −0) and the fresh-tenant replay IDENTICAL; the artifact host is unreachable from this sandbox, so the file was regenerated locally with the same generator against PostgreSQL 16 (Docker) and matches that count.
- Files: [evidence run 47605423891](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47605423891) (`my-jobs`, `dispatch-day`, PG and unit `viewer-filters`).
- Controls: [run 47606273799](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47606273799) at 673a0e97b: all four killed as declared. Earlier [run 47605425555](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47605425555): `x17-s2-company` survived and was dropped. Full CI green at 673a0e97b.
- Local: tsc, eslint, prettier; unit `viewer-filters` 7/7 and 97/97 across dispatch, rung, surface-list and customization files; architecture 365/368 (the 3 root-sandbox lease cases, as on main); app-release check; PostgreSQL `my-jobs` 2/2 (235 s) and `dispatch-day` 5/5. Preflight fails only records (historical `git ls-tree` fetch refused here) and lock-observability (root sandbox).
- Numbering: migration 0127 = main top 0126 + 1; surface rung 85 = 84 + 1; the orchestrator renumbers. `my-jobs.test.ts` in postgres-52 (240 + 200 s ≤ 480). No browser spec added.

## Test it yourself

1. `node --import tsx --test test/postgres/my-jobs.test.ts` (needs Docker). It serves one URL to Bea and Ivo: Ivo sees only the shared job; Bea sees four jobs in start order, two times on the two-role job (01:30 GMT-4 and 01:30 GMT-5), an overnight job dated 2030-11-04, and "Hours not shown" after booking detail is revoked.
2. The second test unlinks and relinks Bea: the old Next link reopens page one with "Your sign-in link changed, so the list starts again."
3. `node --import tsx --test test/postgres/dispatch-day.test.ts` runs Hold → Confirm → timeline → My jobs for all five businesses.
4. No served demo host yet links a sign-in to a worker with a My jobs view; that arrives with slice 4a (Customize publishes the view).

## Owed

- (a) Customize/drafter authoring of the booked-on view (slice 4a). (b) X6 W5 viewer-operand filters still mint offset cursors without the link binding; only booked-on views are bound. (c) A served demo fixture for a tech to try My jobs by hand. (d) Slot role labels on the card (the List does not carry them yet).

## Review focus

- `0127`: the two definer functions, their grants (module role only), the typed match (entity, record, `company_id IS NULL`), the job-company equality, and the absence of locks.
- `semantic-query-gateway.ts` membership admission; `module-runtime-interpreter.ts` `membershipPlan` (day, link digest, cursor check, join, order); `list-behavior` parse/echo/cursor.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-DISPATCH-S2",
  "base": "ec5e1a62bd729cd4cd0e47b651659ae2b9013fbd",
  "head": "fe68cb754ea2c79f715c3cb3bf4787516551a256",
  "changedPaths": [
    "apps/web/src/component-registry.ts", "apps/web/src/list-declaration.ts", "apps/web/src/surface-runtime.ts",
    "db/migrations/0127_booking_worker_jobs.sql", "db/schema.snapshot.json", "docs/design-notes/X17-DISPATCH.md",
    "packages/canonical-model/src/constants.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/reader-rungs.ts",
    "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-list.ts", "packages/canonical-model/src/surface-presentation-schema.ts",
    "packages/compiler/src/projections.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/release-repository.ts",
    "packages/runtime/src/list-behavior/cursor.ts", "packages/runtime/src/list-behavior/index.ts", "packages/runtime/src/semantic-query-gateway.ts",
    "test/architecture/expected-red-live-target.test.ts", "test/evidence/X17-DISPATCH-S2.expected-red.json", "test/fixtures/g2/language-conformance/decisions/X17-DISPATCH-S2.json",
    "test/helpers/dispatch-definition.ts", "test/helpers/dispatch-journey.ts", "test/helpers/my-jobs-journey.ts",
    "test/postgres/dispatch-day.test.ts", "test/postgres/my-jobs.test.ts", "test/unit/viewer-filters.test.ts"
  ],
  "symbols": [
    {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts","name": "membershipPlan"},
    {"path": "packages/runtime/src/list-behavior/cursor.ts","name": "decodeSharedListCursorBinding"},
    {"path": "packages/canonical-model/src/constants.ts","name": "MEMBERSHIP_VIEW_SURFACE_READER"},
    {"path": "test/helpers/dispatch-definition.ts","name": "myJobsDefinition"}
  ]
}
```
