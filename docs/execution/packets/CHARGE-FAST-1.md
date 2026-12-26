# CHARGE-FAST-1 — the charge so far of 25 rows in less than half the time

Status: BUILDING
CI tier: pending full
Branch `packet/CHARGE-FAST-1` from 610cd3762 (`packet/BATCH-274`). Critical: a migration, and money is read (nothing is written). No permission, role, ledger account, tax rule or dependency. No question for the owner.

## Measured first (25 rows, a unit handed over and taken back; sandbox, 4 cores, PostgreSQL 16, Node 22.22.2)
Old code: 772, 691, 644, 693 ms. One row by itself: 140 ms.
| Part | Per page |
|---|---|
| the use of each row, `platform.booking_owner_usage`, 25 questions | 311 ms: each reads the release's query list and storage plan anew (about 12 of its 12.5 ms) |
| the prices, one question for the page | 59 ms |
| 50 record reads through the gateway, two for each row | 41 ms |
| counting in the program | about 300 ms, of which a rule compiled and its fingerprint made again for every review |

## What exists and is reused
`readPageRows` / `pageBatchedRead` / `rowRead` (`charge-page.ts`): rows wait for each other and a shared read is made once. The prices already come this way (`billing_quote_terms_page`, 0227 and 0290). The check of the release, the record, its company and the person's two rights stays `booking_usage_owner` (0325) and `booking_endpoint`.

## What changes
1. **Migration 0327.** `booking_usage_owner` is split in its two halves: what is the same for all records of a question (release, fence, the two queries, the storage plan), and what is asked for EACH record (it is there, its company, both rights, its cursor). The answers of `booking_owner_usage` (0062) and `booking_owner_live` (0293) move unchanged into one internal text each; the two public functions keep name, arguments, grants and every refusal.
2. **New `platform.booking_owner_page`**: at most 50 records of one query, one check of the first half, then the second half and the answer record by record. A record that is refused comes back as its own refusal and never stops the others. Same grant as the two it stands beside (`north_star_runtime`), same rights asked for each record.
3. **`booking-owner-usage.ts`**: on a page of charges the question waits for the other rows (`pageBatchedRead`); everywhere else, Generate among them, it is the one question as before.
4. **The program**: a rule is compiled, and its fingerprint made, once for each release's rule, not once for each review.

Not changed: every figure, `PAGE_MS`, the test's 3 seconds, what a page asks about rights, the words of a refusal.
