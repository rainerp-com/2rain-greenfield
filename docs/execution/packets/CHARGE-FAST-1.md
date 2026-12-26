# CHARGE-FAST-1 — the charge so far of 25 rows in less than half the time

Status: BUILDING
CI tier: pending full
Branch `packet/CHARGE-FAST-1` from 610cd3762 (`packet/BATCH-274`). Critical: migration 0327, and money is read (nothing is written). No permission, role, ledger account, tax rule or dependency. No question for the owner.

## Measured first, then cured (25 rows billed from hand-over to return; sandbox, 4 cores, PostgreSQL 16, Node 22.22.2)
| Part of one page | Before | Now |
|---|---|---|
| the use of the rows | 25 questions, 311 ms: each read the release's query list and storage plan anew | 1 question, 43 ms |
| the prices, one question | 59 ms: the right was asked for all 237 queries of the release, the page design read twice | 17 ms |
| a price rule compiled and its fingerprint made | again for every review | once for each page |
| statements | 626 | 319 |

Old code (610cd3762) and new (87c0b6a6d) one after the other on the same quiet machine, one database each, nothing beside it, 26 December. All in ms:
| Reading | Before | Now |
|---|---|---|
| 25 rows (`charge-so-far-possession`), four runs | 613, 664, 572, 624 | 337, 325, 320, 326 |
| 25 records of 26 weeks (`charge-so-far-periods`), three runs | 1,045, 1,025, 1,042 | 659, 647, 622 |
| the longest wait of another request there (limit 250) | 51, 47, 46 | 35, 36, 34 |
| one record's charge alone, median of 36 | 144 | 97 |
| Generate for one record, median of 12 | 560 | 379 |

The goal of 800 ms is met. The time is 53 % of the old one (median 325 of 618), so a little over the half the title names. In both versions 5 of the 25 long records are worked out whole.

## What changed
1. **Migration 0327, bookings.** `booking_usage_owner` is split: what is the same for all records of a question (release, fence, the two queries, the storage plan) and what is asked of EACH record (it is there, its company, both rights of the person, its cursor). The answers of `booking_owner_usage` (0062) and `booking_owner_live` (0293) are one internal text each, for one record and for a page; the public functions keep name, arguments, grants and every refusal. The five parts of the live answer take the operations instead of reading them five times.
2. **New `platform.booking_owner_page`**: up to 50 records of one query. A record that is refused comes back as its own refusal, in the same words, and stops no other. Granted to `north_star_runtime` like the two it stands beside.
3. **Migration 0327, prices.** `billing_quote_terms`, `_page` and `_for` (0290) ask the right for the rule's own two queries only: the same two rights, the same refusal. `billing_projection` (0291) gives the price rules without putting the whole page design together again; every reader wanted the rules alone. `booking_usage_terms` (0126) keeps its plan.
4. **`booking-owner-usage.ts`**: on a page of charges the question waits for the other rows (`pageBatchedRead`, as the prices do). Everywhere else, Generate among them, it is the one question as before.
5. **`settled-plan.ts`, `terms.ts`, `billing-quote.ts`**: a plan frozen through and through is compiled once. It is remembered by itself, never by its ID; a plan that may still change is compiled each time.

Not changed: every figure, `PAGE_MS`, the test's 3 seconds, which rights a page asks, the words of a refusal.

## Proof
- `test/postgres/charge-fast.test.ts`: eight rows on one page (not handed over, out, back, exchanged, down two days, drafted, issued, returned later than drafted), each its amount worked out by hand; one question for all; the page and both single reads equal the texts before 0327, which the test installs beside them; a record of another company and one that is not there are refused alone; without the bookings right nobody is answered.
- `test/unit/settled-plan.test.ts`: the compiled rule is the fresh one, another plan under the same ID is another plan, an open plan is never remembered.
- 25 mixed rows, old code and new on one database: the same cells.

## Controls (`test/evidence/CHARGE-FAST-1.expected-red.json`, 4, each run red for its named reason and restored)
`cf1-use-of-its-own-row`, `cf1-company-of-each-record`, `cf1-right-of-a-page`, `cf1-plan-of-its-own-release`.
Nine older ones name 0327 now, which holds their text; not run again here: pinned-report, incremental-page, recovery-snapshot-window, usage-owner-permission, usage-usage-permission (BOOKING-1), booking-live-owner-check, hf2-marked-stock-said, rb1-prices-lost-in-sql, dispatch-resource-detail. `booking-slot-ui.test.ts` names 0327 as the source of the two texts it pins, and pins the shared answer too.

## Other timed tests within 40 % of their limit (three green full runs of 25 and 26 December: 51879185880, 51762402260, 51698736310)
- `charge-so-far-periods` "25 such records: within 3 seconds": 2,520, 2,496 and 1,935 ms of 3,000 (84 %). The page stops itself at `PAGE_MS`, so it always lies near 2 s.
- `charge-so-far-possession`, the one cured here: 1,987, 1,634 and 1,974 ms of 3,000 (66 %).
- Everything else that prints its time is under 60 %; next is `work-plan`, 900 ms of 2,000 (45 %). Print no time, so not known: `item-flow` (2,000 ms), `credit-limit-again` (2,500 ms), `staff-housekeeping-work` (500 ms). Not in a shard log yet: `several-units-sixty`, `record-follows-people`. None was changed.

## Gates
@@GATES@@

## Test it yourself
1. Customize: show "Charge so far" on the list of a record type that is billed from hand-over to return.
2. Open the list with 25 such records: every row has its amount, and none says "take too long to work out together".
3. Open one record: the same amount. Press "Generate charges": the draft has it to the cent.

## Filed
- The time that is kept for each query now holds, for the bookings of a page, the wait for the other rows, as for the prices since RUNNING-CHARGE-2.
- Every request copies the release's design once (about 30 ms of a page here); it is already unchangeable. Not touched: it is the way of every page.
