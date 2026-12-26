# CHARGE-FAST-1 — the charge so far of 25 rows in less than half the time

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/CHARGE-FAST-1` from 610cd3762 (`packet/BATCH-274`). Critical: migration 0327, and money is read (nothing is written). No permission, role, ledger account, tax rule or dependency. No question for the owner.
Review: ACCEPT at e6caa86d3, no blocking point (`origin/claude/review-CHARGE-FAST-1`). After it: a pause between two rows and an archived record in the test (the second session, 83bf1444d), and the register of settled plans moved out of the billing domain, for `module-press-law` refused a new import of it.

## Measured first, then cured (25 rows billed from hand-over to return; sandbox, 4 cores, PostgreSQL 16, Node 22.22.2)
| Part of one page | Before | Now |
|---|---|---|
| the use of the rows | 25 questions, 311 ms: each read the release's query list and storage plan anew | 1 question, 43 ms |
| the prices, one question | 59 ms: the right was asked for all 237 queries of the release, the page design read twice | 17 ms |
| a price rule compiled and its fingerprint made | again for every review | once for each page |
| statements | 626 | 319 |

Four runs each, one after the other on the same quiet sandbox, `charge-so-far-possession` "25 rows read within 3 seconds":
- old code 715, 697, 682, 682 ms; now 375, 367, 375, 370 ms: 54 %, so **well under the goal of 800 ms, but not quite "less than half"** in this test. A page of 25 mixed rows in a warm process: about 690 to 317 ms (46 %).
- `charge-so-far-periods`: 1,166, 1,151, 1,136 to 793, 750, 765 ms. Its longest wait of another request (limit 250 ms): 58, 53, 52 to 45, 42, 42 ms. The pause between rows costs no time that can be measured.
- One record by itself (its page): about 140 to 90 ms. Generate was not timed; the questions it shares do less work than before.
- On GitHub's machines (1,165 to 2,152 ms for the old code) nothing was measured yet.

## What changed
1. **Migration 0327, bookings.** `booking_usage_owner` is split: what is the same for all records of a question (release, fence, the two queries, the storage plan) and what is asked of EACH record (it is there, its company, both rights of the person, its cursor). The answers of `booking_owner_usage` (0062) and `booking_owner_live` (0293) are one internal text each, for one record and for a page; the public functions keep name, arguments, grants and every refusal. The five parts of the live answer take the operations instead of reading them five times.
2. **New `platform.booking_owner_page`**: up to 50 records of one query. A record that is refused comes back as its own refusal, in the same words, and stops no other. Granted to `north_star_runtime` like the two it stands beside.
3. **Migration 0327, prices.** `billing_quote_terms`, `_page` and `_for` (0290) ask the right for the rule's own two queries only: the same two rights, the same refusal. `billing_projection` (0291) gives the price rules without putting the whole page design together again; every reader wanted the rules alone. `booking_usage_terms` (0126) keeps its plan.
4. **`booking-owner-usage.ts`**: on a page of charges the question waits for the other rows (`pageBatchedRead`, as the prices do). Everywhere else, Generate among them, it is the one question as before.
5. **`settled-plan.ts`, `terms.ts`, `billing-quote.ts`**: a plan frozen through and through is compiled once. It is remembered by itself, never by its ID; a plan that may still change is compiled each time.

Not changed: every figure, `PAGE_MS`, the test's 3 seconds, which rights a page asks, the words of a refusal.

## Proof
- `test/postgres/charge-fast.test.ts`: eight rows on one page (not handed over, out, back, exchanged, down two days, drafted, issued, returned later than drafted), each its amount worked out by hand; one question for all; the page and both single reads equal the texts before 0327, which the test installs beside them; a record of another company and an archived one and one that is not there are refused alone; without the bookings right nobody is answered.
- `test/unit/settled-plan.test.ts`: the compiled rule is the fresh one, another plan under the same ID is another plan, an open plan is never remembered.
- 25 mixed rows, old code and new on one database: the same cells.

## Controls (`test/evidence/CHARGE-FAST-1.expected-red.json`, 4, each run red for its named reason and restored)
`cf1-use-of-its-own-row`, `cf1-company-of-each-record`, `cf1-right-of-a-page`, `cf1-plan-of-its-own-release`.
Nine older ones name 0327 now, which holds their text; not run again here: pinned-report, incremental-page, recovery-snapshot-window, usage-owner-permission, usage-usage-permission (BOOKING-1), booking-live-owner-check, hf2-marked-stock-said, rb1-prices-lost-in-sql, dispatch-resource-detail. `booking-slot-ui.test.ts` names 0327 as the source of the two texts it pins, and pins the shared answer too.

## Other timed tests within 40 % of their limit (three green full runs of 25 and 26 December: 51879185880, 51762402260, 51698736310)
- `charge-so-far-periods` "25 such records: within 3 seconds": 2,520, 2,496 and 1,935 ms of 3,000 (84 %). The page stops itself at `PAGE_MS`, so it always lies near 2 s.
- `charge-so-far-possession`, the one cured here: 1,987, 1,634 and 1,974 ms of 3,000 (66 %).
- Everything else that prints its time is under 60 %; next is `work-plan`, 900 ms of 2,000 (45 %). Print no time, so not known: `item-flow` (2,000 ms), `credit-limit-again` (2,500 ms), `staff-housekeeping-work` (500 ms). Not in these shard logs, for they are newer: `several-units-sixty`, `record-follows-people`. None was changed.

## Gates
Sandbox, on the final tree unless said:
- Types, the production build, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate` (7,759): clean.
- PostgreSQL, final tree, all green: charge-fast 6, charge-so-far 8, -possession 6, -periods 3, booking-slot-ui 3, dispatch-exact-set 14, billing-terms-quote-gateways 1, prepared-bills-safety 10.
- PostgreSQL, before the register moved and the pause came, 35 more files, all green: several-units (3 files), hire-corrections (6), hire-faults, pause-rent (3), price-kind (2), prepared-bills-release, ready-to-bill (2), booking-commitments, booking-class-reservation, billing-exchange, billing possession (2), rate-card, early-out, credit-ahead-amounts, charges-together, generate-pool, whole-shops (2), batch-274-units-due, rental-invoice-journey, proof2-hire-money, record-invoiced, charge-so-far-at-end. `hire-faults` was once ended for want of memory with four suites beside it; alone 13 of 13.
- 194 unit, integration and compiler files that touch billing or booking, with the register moved: 3,186 passed. `charge-page` and `settled-plan` again on the final tree.
- Architecture: 449 passed, 6 red here and on the base (no Docker, user is root). For the orchestrator: `dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` "the matrix refuses to run when it cannot record its lease" and "the wrapper refuses when it cannot record its own lease".
- Schema snapshot made anew here; two overloads of `attest_booking_approval` sort the other way in this sandbox, so the committed order was kept and `check:schema` itself is for CI.
- Not run: browser tests, the other unit files, `check:demo-release`, `check:app-release`, `page-budget`, the nine re-pointed controls.

## Test it yourself
1. Customize: show "Charge so far" on the list of a record type that is billed from hand-over to return.
2. Open the list with 25 such records: every row has its amount, and none says "take too long to work out together".
3. Open one record: the same amount. Press "Generate charges": the draft has it to the cent.

## Filed
- An error in one record that is no named refusal (a time-out) now fails the use of the whole page, loudly; before, that row alone (review, 2).
- The time that is kept for each query now holds, for the bookings of a page, the wait for the other rows, as for the prices since RUNNING-CHARGE-2.
- Every request copies the release's design once (about 30 ms of a page here); it is already unchangeable. Not touched: it is the way of every page.
