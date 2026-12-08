# RENTAL-INVOICE-JOURNEY-1 · One rental, booked to billed to posted

Status: FIXED AND INTEGRATED · test-only; no product code changed. Tier: Mechanical (test-only).

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47614406835 (green on e5a96f0ba; fix-round evidence https://github.com/rainerp-com/2rain-greenfield/actions/runs/47613941907 green, four existing PG callers green on the same fix)

## What the journey proves

`test/postgres/rental-invoice-journey.test.ts` (shard 57), one released definition built as data (the billing-drafts agreement, now also a tracked Booking slot, `arrearsSource` = service-use `evidenceQuery` over `booking.ownerUsage/v1`, a receivable fee-note draft binding with the revenue posting role):

1. Hold, Confirm, Start, Return on Booking's production clock. Quote: one 24 h period per day from the stored agreed start through the day of the return, service end = the stored return; Generate drafts the 7 agreed days at 30.00 under the revenue role on one note. The late subtest backdates possession to the agreed start (steward correctActuals) so the unit is held 3 days past the agreed end: those days draft 30.00 each, the last part-day prorated. Issue posts one balanced entry (receivable D 21000, revenue C 21000). A second Generate adds nothing. Void, Generate: the same 7 lines on a new note; a re-run adds nothing.
2. Early return under `actualEnd` drafts only the days kept (4 of 7 agreed).
3. A steward correction of the return (cursor moves, hire record does not) makes Issue refuse `openItem.lineSourceChanged`; Generate withdraws and re-drafts the lines, which then issue.
4. `agreedEnd` and a minimum term hold the service end at the agreed end / start + 6 days; only the days already opened are drafted.

Harness added: `booking` option in `billing-drafts-fixture.ts` (usage query, hold/confirm/start/return/correctActuals operations, plan source); booking, quote, publish and re-activation helpers in `billing-drafts-world.ts`.

## Product gaps found

None that stop the join: Generate consumes the evidenceQuery plan, lines and posting are right. Observations for the owner:
- Late-return billing works (`quote.ts:542-548`, `:769-772`; `billing-rules.test.ts:511-517`): advanceCoverage = agreed interval + time possessed. The earlier zero was a test-clock artefact (possession of milliseconds); Start cannot precede its Hold, but steward correctActuals backdates `start` (≤ maxBackdateDays), which the late subtest now uses.
- A second Booking on the same hire makes the quote refuse "one identifiable actual engagement" (by design; one unit per hire).
- A usage-cursor race inside one Generate cannot be interleaved from a test; the cursor fence is proven at Issue (`lineSourceChanged`) and the re-draft.

## Fix round 1

Review FIX (defect 1, notes 2-5), all test-only. Defect 1: first rate publication keeps 'Rate Holder'/'a' (existing callers as on main). Late subtest: steward correctActuals backdates the use leg `start` to the agreed start; the unit is held 3 days past the agreed end and those days draft 30.00 each, the last part-day prorated (28.19); issue, void and re-draft over those 11 lines. Note 4: `activateLines` builds from `{ ...active, lines }`. Main merged: shards 54 + 57, browser split kept. Shard 56 stays X14-CUSTOMER-LINKS-S3's; 55 stays reserved as the gap (main ends at 54, the no-gap test needs it). Note 3 not closable: a held `agreedEnd`/minimum term bills only days not yet elapsed, so its money effect stays covered by `billing-rules`, the quote's `serviceEnd` being the assertion here.

## Test it yourself

`corepack pnpm test:postgres:57` (needs Docker; about 2 min).

Notes: shards 55 and 56 are reserved (`RESERVED_POSTGRES_SHARDS` in test-reachability). Locally lock-observability, records, expected-red and surface preflight steps fail in this sandbox, and lock-observability also fails on unmodified main.
