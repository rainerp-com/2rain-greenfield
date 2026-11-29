# LEAD-C-SUITES-X4 — full unit + integration suites, X4 tip vs main

Status: BUILT (test runs only; no code edits). Docker present but no PostgreSQL suites were run (only test/unit and test/integration).

| SHA | suite | tests | pass | fail | skip |
|---|---|---|---|---|---|
| 0c5e7b6 (packet/X4-DATE-TRIGGERS tip) | unit | 709 | 709 | 0 | 0 |
| 0c5e7b6 | integration | 430 | 425 | 3 | 2 |
| d8350ec (origin/main tip) | unit | 717 | 717 | 0 | 0 |
| d8350ec | integration | 432 | 427 | 3 | 2 |

Failing integration tests (identical on both SHAs; only TAP index shifts by 1 on main):
- the service-use protocol reproduces the Booking-adapter review byte for byte
- s3a-ii-b leaves v4 quotes and slice-a v5 reviews byte for byte
- s3a-ii-c leaves s3a-ii-b discount, percentage and term reviews byte for byte

First error lines (both SHAs): "overrun" / "Expected values to be strictly equal" (byte-for-byte review comparisons).

HEAD-ONLY FAILURES: none
