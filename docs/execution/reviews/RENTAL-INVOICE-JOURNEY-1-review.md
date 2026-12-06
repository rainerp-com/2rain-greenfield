# RENTAL-INVOICE-JOURNEY-1 review (Mythos, 2026-12-06)

```
VERDICT: FIX
One small defect against check (b); everything else passes. If the owner accepts the label change in DEFECT 1, this is a MERGE as it stands.
Reviewed ec5e1a62b..f2e246c82 (2 commits, 11 files).

1. DEFECT (b, helpers not byte-equal for existing callers) test/helpers/billing-drafts-world.ts:393,396.
   Scenario: every existing caller (billing-supply-posting, billing-supply-tax, open-item-taxed-posting, open-item-issue-confirmation), with no `booking` option, now publishes its rate table as version 'v1' instead of 'a', under an account named 'Rate Holder 1' instead of 'Rate Holder'. The version is copied into each quote line as rateVersion (packages/domain/src/billing/quote.ts:846), so what those tests store changes. No test asserts either value and CI is green, so nothing fails today.
   Smallest fix: the first publication keeps 'Rate Holder' and 'a'; only later ones use the counter.
   The rest of (b) holds: addBooking is gated (billing-drafts-fixture.ts:232), agreement dates fall back to the old expressions, the plan digest comes from the same options (only computed later), `service` only gains fields.

(a) No product code changed: CONFIRMED. Only ci.yml, package.json, run-matrix.sh, the record, test/architecture (3), test/helpers (3), the new test. Nothing under packages/ or db/.

(d) Late-return billing is NOT a product gap. The zero is a test-clock artefact.
   quote.ts:542-548: advanceCoverage = agreed interval UNION time actually possessed. quote.ts:769-772: "an overrun past the agreed end is billed on top". quote.ts:829-842 rates each day on that coverage; quote.ts:1076-1081 prorates by milliseconds.
   Existing green proof: test/integration/billing-rules.test.ts:511-517 (possession to day 9 on a 7-day agreement bills 270.00 under both rules) and :1253-1275.
   So a customer who keeps the unit 3 days late is billed 3 more days (last part-day prorated). In the journey the unit is held for milliseconds, so late days round to 0.00: correct.
   Walkthrough: someone who picks up and returns within a minute on a past-dated hire WILL see late days at 0.00 and only the agreed days drafted. To show late billing the pickup must be recorded in the past.

2. NOTE (record overstates) docs/execution/packets/RENTAL-INVOICE-JOURNEY-1.md "Product gaps" bullet 1; journey test:11-15.
   "Not provable without elapsed wall time" is true only for the route the test chose. Booking has backdating: steward correctActuals takes a past `start` (db/migrations/0059_booking_fulfilment.sql:494-496, 90 days here); recordExisting imports past use legs (0059:645-665); start/return take `effectiveAt` with a reason (0059:1009). test/postgres/booking-commitments.test.ts:1774-1822 and :1841-1871 already use these, on a settable test clock.
   Smallest fix (follow-up, test-only): in the late subtest correct the leg `start` back 5 days (the test already calls correctActuals at :323) and assert the late days draft 30.00 each; if Booking refuses, record the refusal code.

3. NOTE (weaker than it reads) journey test:354-401, record item 4. agreedEnd and minimum term are proven only by the quote's `serviceEnd`. The drafted lines (4 x 30.00) equal plain actualEnd, so the money effect of the held term is unproven here (billing-rules covers it in memory). The record words it honestly. Same fix as item 2.

4. NOTE (latent trap) billing-drafts-world.ts:432-434. activateLines builds from the original `options`, not `active`; after activateOptions it silently drops those options. No caller mixes them. Fix: `{ ...active, lines }`.

5. NOTE (low flake risk) journey test:203-209. Late days pinned to exactly '0'. If Start-to-Return takes about 14 s, the return day becomes 1 cent and an 8th line is drafted. Fixed by item 2.

(c) Otherwise assertions match the record: 7 x 3000 quoted, 7 x 30.00 revenue lines on one note; one issue entry, receivable D 21000 / revenue C 21000; re-Generate stays 7; void, 7 new lines, re-run stays 7; early return = days kept (independently computed); Issue refused openItem.lineSourceChanged, new line ids, then issues. Not asserted and not claimed: the void's reversal entry; that the 7 re-drafted lines share one note.

(e) Shard 57 wired everywhere: ci.yml matrix + step, package.json (script, `test`, `test:postgres`), run-matrix.sh, reachability-producers.ts, hygiene and lock-observability pins, file header. 55/56 reserved in test-reachability and skipped in repository-hygiene:405-407.
   CI 47608954489: success; 81 jobs green, 2 skipped (control jobs), 55 shard jobs. Shard 57 log shows the journey and its 4 subtests ran: 5 pass, 0 fail, 0 skipped. Run was on b1ccc2b91; the tip changes one record line only.

Could not verify: nothing run locally (read-only). Whether a past `start` correction on a USE leg is accepted for this fixture (existing test corrects a pause; later Booking migrations not read). Whether walkthrough screens offer a backdated pickup. Whether 55/56 are really held by in-flight packets. Run 47608952475 not opened. Rounding at the half-cent boundary.
```

Orchestrator ruling: fix DEFECT 1 (keep 'Rate Holder'/'a' for the first publication), NOTE 2 (backdate the late subtest via correctActuals and assert late days bill 30.00 each; this also closes NOTE 3's money proof and NOTE 5's flake), NOTE 4 ({ ...active, lines }), and correct the record's product-gaps bullet: late-return billing works (quote.ts:542-548, 769-772).
