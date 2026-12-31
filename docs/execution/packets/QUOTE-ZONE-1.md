# QUOTE-ZONE-1 — a stored quote digest is tested under one zone data label

Status: BUILT
CI tier: pull request

Branch from `main` b8ffbb94cf. Test files only, no program file changed. RULE ZERO: no page, nothing to ask.

A quote records the version of the time zone data it was worked out under (`calendar.zoneData`, from `process.versions.tz`), and its result digest covers that. This is meant, and stays.

1. Test 20 of `test/unit/pause-rent-amounts.test.ts` held two result digests taken under 2026f. It was red wherever the machine has another version, and would have turned red on GitHub on the day of the next one.
2. It now compares the quote with the label put back to 2025c, by the helper the integration tests use (`quoteUnder2025c`, TIME-ZONE-DATA-1). The helper checks the program's own digest before it puts the label back.
3. The helper now knows the five words `quote.ts` adds after it took the digest (`timeWindows`, `timeShares`, `keptAhead`, `priceSources`, `pricedAt`). Without that it could not read a quote with a pause.

**The same bytes are proved.** With only the label set to 2026f, both quotes give the two digests that stood in the test before (5c392d45…, b64417d8…).

**Gates, on a laptop with 2025c**, each run three times with the version given as 2025c, 2026f and 2027a:

| Test file | before | after |
| --- | --- | --- |
| `pause-rent-amounts` | red, green, red | 20 of 20, three times |
| `billing-rules` | not run | 72 of 72, three times |
| `billing-booking-possession` | not run | 11 of 11, three times |

Lint, format, and types of these three files with all they import. No control names this test.

**Limit:** if a later version moves a clock in one of the tested spans, a test turns red, and then rightly.
**Not run:** the whole suite. **Not read** by a second person yet.
