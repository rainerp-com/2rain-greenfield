# FEE-AT-28-1 — a fee charged once, billed with the first bill of the time it belongs to

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/FEE-AT-28-1` from `packet/BATCH-277` 13bc904ac. Critical: money. Finding F3 of TASKS-RENTAL. **Joined in BATCH-281: 0353 is `0372_fee_with_time`, surface reader 262.**
Trades: equipment hire (delivery), storage and leasing (a set-up fee with the first month), lending out tools. No trade word is in the code.

## What was missing
Rent whose 28-day price is reached is billed at once; a fee charged once beside it waited for the end. The way round (periods of 15 days) fits one set of prices only.

## What is new: one more answer to "When it is billed" on a fee rule
"With the first bill of the time it belongs to": `schedule: {kind: "onServiceEnd", orWith: "firstTimeBill"}`, for amounts charged once at the start. Without the word a rule keeps its bytes, digest, reader and bills.
- **The time it belongs to:** every rule for time, or for an amount that repeats, that the same Generate bills for the same record. Fee on an order billed with its lines: those of any line. Fee on a line: that line only. Metered use, percentages and other such fees do not count.
- **When:** with the first period this press bills such a charge above 0.00 for, whatever made that bill; else, while that time goes on, not at all, also when the fee's own agreed end has passed; else (the time is over, none was billed) by itself.
- **On a draft:** when the time comes off a draft, the fee comes off with it and returns with the next bill.
- **Once:** the coverage that exists. One occurrence for each record and rule; a credit leaves it billed, a void releases it with the time. A rule made after the first bill: the fee goes with the next one.

## Where
- `canonical-model/billing.ts` (the word, its refusals, surface reader 261, provisional), `billing-evidence.ts` (`owed: "withTime"`), `domain/billing/quote.ts`, `arrears.ts`.
- New `postgres-provider/billing-with-time.ts`: the one place that says when. Generate, its preview and the daily run (`billing-generate.ts`), the charge so far and "Ready to bill" (`charge-so-far.ts`) ask it.
- `booked-record-draft.ts`, the approver's text, the assistant's guidance and schema. ADR-0083, one paragraph.
- Migration 0353: `staff_member_closed_part` and `staff_part_waits` (0352's texts, one line more each). **Closed in the real sign-in**; its price rule form does not offer the answer, a typed one is refused in words. No table, grant, permission, role, account or tax rule.

## Claims (exact amounts, PostgreSQL)
1. 120.00 / 480.00 / 1,200.00 and 30.00: day 16 nothing, day 17 1,230.00 on one invoice, day 28 and the end nothing more. 100.00 / 300.00 / 1,000.00 and 45.00: day 17 nothing, day 22 1,045.00.
2. Back on day 2: 270.00 with the bill of the end. The second period: 240.00, no fee.
3. Two people at one moment: once. Voided and run again: both, once. The fee credited: never again by itself.
4. Hand-over put right after the invoice: billed once. While it is a draft: both off, both back when the price is reached again. Three days down: three days later. Exchanged: once.
5. By calendar month: 250.00 and 80.00 on 1 February, then 250.00. Billed 28 days ahead: at the hand-over. Nobody ran the daily run for three months: three drafts, the fee on January's only.
6. Rent of 0.00: no bill while it runs, 25.00 at the end.
7. An order of two units (30.00 for the order, 12.00 a unit): nothing while both are out, though the order's own dates are over; 402.00 with the first unit back; 912.00 for the second. The first unit's hand-over taken back: the 30.00 leaves the draft too.
8. A fee for each unit of a quantity: two units 60.00 with the first month; three, then one: nothing more, nothing back. 30.00 agreed at 40.00 while January is a draft and February is billed too: 40.00 once.
9. Releases without it are the same bytes (`company-rule` pins of two customers, unchanged).

## Where it meets its neighbours
- RENT-STOPS-1: only through what the time rules bill; when the rent ends earlier the fee follows. Both touch `arrears.ts` and `charge-so-far.ts` in other places.
- STAGE-BILLS-1: bills through Generate, which gives it the fee.
- Both state the staff functions again and take a reader rung: the join renumbers and keeps every line.

## Review (`origin/claude/review-FEE-AT-28-1`, a8c7aede4)
ACCEPT at 717dd4a67, no blocking finding. Its two owed tests are `fee-with-time-prices.test.ts`. Program code since then: the type `FeeTurn` moved from `arrears.ts` to `billing-evidence.ts` (a guard on imports), nothing else.
Join notes: another migration and surface reader number; one last text of the two staff functions with every row of all lanes; a joined test with RENT-STOPS-1 (rent stops on day 18: one bill, the fee once); STAGE-BILLS-1's lock stays before the coverage locks.

## Controls (`test/evidence/FEE-AT-28-1.expected-red.json`, 7, all red and restored)
`fat-fee-billed-again`, `fat-fee-makes-a-bill`, `fat-last-period`, `fat-order-before-its-units`, `fat-alone-on-a-draft`, `fat-closed-in-sign-in`, `fat-set-waits-in-sql`. 26 older ones that name the last text of the two staff functions point at 0353.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16 en_US.UTF-8. No workflow was dispatched.
- PostgreSQL: the packet's four files, 25 passed, 0 failed (`fee-with-time` 12, `-rhythms` 5, `-units` 5, `-prices` 3; largest database 133 MB). 25 neighbours and `staff-finished-goods-closed`: 0 failed in the end; `credit-ahead-by-hand` lost a race of two issues once on a loaded machine and passed alone, here and on the base.
- Unit: all 543 files. Three tests were red because of this packet and are cured (two pins and a missing decision of the language); two files were red only under load or without the zone data and pass by themselves.
- Integration 483 passed. Compiler 248: its two time budgets pass on a quiet machine only. Architecture: 47 files; two of mine cured (the type's place, the decision).
- Types, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check`, `check:schema`, boundaries, app and demo release: green. 8,082 controls name live text.
- **Not possible here, for the orchestrator:** `dependency-boundaries` 12 to 15, `repository-hygiene` "matrix lock and legacy-process waits ...", `tenant-completeness` 8 (a real Docker); `test-lock-observability` 8 and 20 (a user who is not root).
- **Not verified:** hosted CI; `check:reachability`, `check:language-coverage`; clicking; the fresh-tenant snapshot was written anew before the last commits and did not differ (no migration changed since).

## Decisions
- The fee follows any rule for time of the record, not one named rule: a record with two of them has one first bill.
- Only what is charged once at the start: an amount at the end is not known before it, so it is refused in words.

## Filed
- A live fee rule is changed as today: rolled back, or made again. Made again under another name beside its own invoiced fee, it bills that record again, as every fee rule does today.
- The review's four: with only the fee stale on January's draft while the run bills February, it moves to February's (right amount, once, on the later bill); a fee without a price refuses the first bill in words, no longer only the last; a fee in another Generate than its time waits for the end; an order's fee whose units were all left out, its own dates over, is billed alone.
- The page says “Delivery” goes with the first bill of the time it belongs to; the preview of Generate does not repeat it.

## Test it yourself
1. Ask the assistant for a price rule: 120 a day, 480 a week, 1,200 for 28 days, billed as soon as the 28-day price is reached; and a delivery of 30, once, on the first invoice of the rent. Approve, publish both prices.
2. Hand something over 17 days ago, press Generate charges: 1,230.00 on one draft. Press again: nothing. Return it: nothing more.
