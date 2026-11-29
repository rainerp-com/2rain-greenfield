# BILLING-G8 · Time and metered use on one billing plan

Status: built in build mode (rule 24). It is Critical because it touches money (billing). Branch `packet/BILLING-G8` @ d91265a53, cut from `origin/main` c682adf1e (TRAIN-AC), integrated in TRAIN-AF onto d53d55e38 (after G1-ENGINE-ROLE-BINDING). Surface reader rung 64 (`BILLING_METER_READINGS_READER`, claimed in NUMBER-RESERVATIONS.md; 61-63 are LINE-ROWS-1's, gaps are allowed). No migration. No calculation-version bump.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46218320103

Design and rulings: `docs/design-notes/BILLING-G8.md`.

**Reviews (Mythos 5.2).** Design read: BUILD WITH CHANGES, findings applied (`/home/rvham/2rain-missions/BILLING-G8-design-read.result.txt`). Pre-merge silent-harm review of cb1aec8f1: FIX, four findings (`BILLING-G8-review.result.txt`). One fix round, then the targeted check of 16ac5ecd6: MERGE, one non-blocking note N1 (`BILLING-G8-check.result.txt`). N1 was fixed after it by narrowing (`met.length !== 1` restored in `periodUsage`, so a segment met by more than one possession piece pends; `BILLING-G8-n1.result.txt`).

**What changed.** A plan's interval or service-use source can declare `bindings.meterReadings`: cumulative reading/instant field pairs on the billed record, per stream. The domain (`packages/domain/src/billing/meter-readings.ts`, `quote.ts`) attributes readings to meter periods by possession; a segment that meets anything but exactly one piece of possession inside one period leaves its periods pending (`pendingReadings`), never split pro rata. Time and fee lines are unchanged byte for byte. The allowance follows billed time. The compiler admits the binding only with distinct, selected quantity/date-time fields in the stream's unit (`BILLING_METER_SOURCE_REQUIRED`).

**Rule 16/17.** (a) The general form is cumulative counter readings beside any interval or service-use source, attributed by possession. (b) Unchanged users: rent plus engine hours (rentals), copier page counts (office services), vehicle kilometres (fleet), generator run hours (field service), storage kWh (logistics). (c) Narrower: readings come from fields on the billed record (a reading log needs a list that attests completeness); `periodMeter` keeps refusing time.

**Integration (TRAIN-AF).** G8 was built before G1. In the merge: the meter-readings reader joins G1's `billingPlanFloor` ladder at the top (the role-source rung stays the max over it); reader lists union 60 and 64; the runtime surface maximum and its pins are 64. Controls re-pointed at the ladder: BILLING-G8 `billing-meter-readings-reader`, BILLING-1 `billing-pricing-reader` and `billing-advance-time-reader` (same mutation, same kill).

**Controls.** `test/evidence/BILLING-G8.expected-red.json`, 12 silent-harm entries. All killed in evidence run 46210012930 on d91265a; re-dispatched on the merged main SHA.

**Rule 21(c).** No preceding-binary proof was built. FIRST-TENANT-OWED.md has its row.

**Test it yourself.** Read the `BILLING-G8:` tests in `test/integration/billing-rules.test.ts`: CAD 30 a day, agreed 10 days, returned on day 8, readings 1000/1060/1075 h. Advance time with a 56 h-per-cycle allowance bills 300.00 time plus 48.00 overage (348.00); without the day-7 reading both meter cycles are pending and time is still 300.00.
